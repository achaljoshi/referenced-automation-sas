import { spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { CucumberExpression, ParameterTypeRegistry } from '@cucumber/cucumber-expressions';
import { ConfigReader } from '@automation/referenced-automation-utils';
import { createBdd } from 'playwright-bdd';
import {
  assertBridgeVerified,
  BRIDGE_SHA256,
  bridgeHash,
  BridgeTamperedError,
  bridgeInvocation,
  bridgeScriptPath,
  normalizeBridgeText,
  PowerShellTransport,
  readBridgeScript,
  verifyBridge,
  APPROVED_SCRIPT_NAME,
} from '../../src/desktop';
import { CONVERT_USAGE } from '../../src/recorder/cli/convert';
import { IMPORT_USAGE } from '../../src/recorder/cli/importScript';
import { RECORD_USAGE } from '../../src/recorder/cli/record';
import { DEFAULT_POLL_MS, DEFAULT_RECORDER_DIR, DEFAULT_STOP_KEY, recorderConfig, SECRET_ENV_VAR } from '../../src/recorder';
import { recordDataSteps, recordProjectSteps, recordSteps } from '../../tests/bdd/stepRig';
import { checkBalanced, dispatchedOps, functionBody, scriptBytes, scriptText } from '../../tests/desktop/bridgeScript';
import { repoRoot, runNode, tempDir } from '../../tests/desktop/support';
import { REAL_TESTS_OPT_IN, realTestsSkipReason } from '../../tests/support/realOptIn';
import { test } from './fixtures';

// Framework compliance (Category C, decision D1): the meta/guard specs, moved into steps. Each scenario in
// features/framework-compliance.feature runs one of the old tests' checks against the repository files as
// committed; the negative controls run the same helpers on synthetic input, as before. Sources, one section
// each: tests/bdd/vocabulary.spec.ts, tests/desktop/bridgeHash.spec.ts, tests/desktop/bridgeScript.spec.ts
// (the SUT is the shipped .ps1 artifact - a repo file - so it is Category C, as Phase 0 decided),
// tests/envDocs.spec.ts, tests/optInForRealTests.spec.ts, tests/portability.spec.ts, tests/recorder/docs.spec.ts,
// tests/recorder/envDocs.spec.ts and tests/scripts.spec.ts. Helper logic is copied unchanged where possible;
// the few adaptations the BDD conversion forces are commented where they sit.
const { Given, Then } = createBdd(test);

Given('the repository files as committed', () => {});

// ---- a small expect shim (the subset of Playwright's matchers the old specs used), throwing plain errors ----

function deepEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== typeof b || a === null || b === null) return false;
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    return a.every((item, i) => deepEqual(item, b[i]));
  }
  if (typeof a === 'object') {
    const keysA = Object.keys(a as object).filter((k) => (a as Record<string, unknown>)[k] !== undefined);
    const keysB = Object.keys(b as object).filter((k) => (b as Record<string, unknown>)[k] !== undefined);
    if (keysA.length !== keysB.length) return false;
    return keysA.every((k) => deepEqual((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]));
  }
  return false;
}
const show = (value: unknown): string => {
  try {
    return JSON.stringify(value) ?? String(value);
  } catch {
    return String(value);
  }
};
function expect(actual: unknown, message?: string) {
  const fail = (text: string): never => {
    throw new Error(message ? `${message}: ${text}` : text);
  };
  const contains = (item: unknown): boolean => {
    if (typeof actual === 'string') return actual.includes(String(item));
    if (Array.isArray(actual)) return actual.some((entry) => deepEqual(entry, item) || entry === item);
    return false;
  };
  const matches = (pattern: string | RegExp): boolean => (typeof pattern === 'string' ? String(actual).includes(pattern) : pattern.test(String(actual)));
  const api = {
    toBe: (expected: unknown) => (Object.is(actual, expected) ? api : fail(`expected ${show(actual)} to be ${show(expected)}`)),
    toEqual: (expected: unknown) => (deepEqual(actual, expected) ? api : fail(`expected ${show(actual)} to equal ${show(expected)}`)),
    toContain: (item: unknown) => (contains(item) ? api : fail(`expected ${show(actual)} to contain ${show(item)}`)),
    toMatch: (pattern: string | RegExp) => (matches(pattern) ? api : fail(`expected ${show(actual)} to match ${String(pattern)}`)),
    toBeGreaterThan: (n: number) => ((actual as number) > n ? api : fail(`expected ${show(actual)} to be greater than ${n}`)),
    toBeGreaterThanOrEqual: (n: number) => ((actual as number) >= n ? api : fail(`expected ${show(actual)} to be at least ${n}`)),
    toBeLessThan: (n: number) => ((actual as number) < n ? api : fail(`expected ${show(actual)} to be less than ${n}`)),
    toBeUndefined: () => (actual === undefined ? api : fail(`expected ${show(actual)} to be undefined`)),
    toBeTruthy: () => (actual ? api : fail(`expected ${show(actual)} to be truthy`)),
    toHaveLength: (n: number) => ((actual as { length: number }).length === n ? api : fail(`expected length ${(actual as { length: number }).length} to be ${n}`)),
    toBeInstanceOf: (ctor: new (...args: never[]) => unknown) => (actual instanceof ctor ? api : fail(`expected ${show(actual)} to be an instance of ${ctor.name}`)),
    toThrow: (pattern?: string | RegExp | (new (...args: never[]) => unknown)) => {
      if (typeof actual !== 'function') return fail('toThrow needs a function');
      try {
        (actual as () => unknown)();
      } catch (error) {
        const text = error instanceof Error ? error.message : String(error);
        if (pattern === undefined) return api;
        if (typeof pattern === 'function') return error instanceof pattern ? api : fail(`thrown error is not an instance of ${pattern.name}: ${text}`);
        if (typeof pattern === 'string' ? text.includes(pattern) : pattern.test(text)) return api;
        return fail(`thrown error "${text}" does not match ${String(pattern)}`);
      }
      return fail('expected the function to throw, but it did not');
    },
    not: {
      toMatch: (pattern: string | RegExp) => (!matches(pattern) ? api : fail(`expected ${show(actual)} NOT to match ${String(pattern)}`)),
      toContain: (item: unknown) => (!contains(item) ? api : fail(`expected ${show(actual)} NOT to contain ${show(item)}`)),
      toBe: (expected: unknown) => (!Object.is(actual, expected) ? api : fail(`expected ${show(actual)} NOT to be ${show(expected)}`)),
    },
  };
  return api;
}

// ============================================================================================================
// tests/bdd/vocabulary.spec.ts - the step vocabulary is a public contract
// ============================================================================================================

const VOCABULARY = [
  'Given SAS Enterprise Guide is available through its automation interface',
  'Given SAS Enterprise Guide is open',
  'Given SAS Enterprise Guide is open and I am logged on',
  'Given SAS Management Console is open',
  'Given SAS Management Console is open and I am logged on',
  'Given I make up the test object name {string} as {string}',
  'When I click the button named {string}',
  'When I click the control named {string}',
  'When I click the control with the automation id {string}',
  'When I enter {string} in the field named {string}',
  'When I enter {string} in the field with the automation id {string}',
  'When I enter the secret {string} in the field named {string}',
  'When I expand the item named {string}',
  'When I export the log of the program {string} to the file {string}',
  'When I export the results of the program {string} to the folder {string}',
  'When I log on to SAS Enterprise Guide',
  'When I log on to SAS Management Console',
  'When I open the {string} plug-in',
  'When I open the Enterprise Guide project {string}',
  'When I press the keys {string}',
  'When I remember the status of the program {string} as {string}',
  'When I remember the text of the control named {string} as {string}',
  'When I remember the title of the window as {string}',
  'When I run the process flow {string}',
  'When I run the program {string}',
  'When I run the project',
  'When I select the item named {string}',
  'When I switch back to the main window',
  'When I switch to the window {string}',
  'When I try to log on to SAS Management Console with a wrong password',
  'Then the control named {string} contains the text {string}',
  'Then the control named {string} is enabled',
  'Then the control named {string} is not shown',
  'Then the control named {string} is shown',
  'Then the group {string} is listed',
  'Then the library {string} is listed',
  'Then the log of the program {string} contains {string}',
  'Then the logon is rejected',
  'Then the program {string} finished with the status {string}',
  'Then the program {string} finished without errors',
  'Then the same logon is not attempted again',
  'Then the server {string} has the status {string}',
  'Then the user {string} is listed',
  'Then the user {string} is not listed',
  'Then the window {string} is not open',
  'Then the window {string} is open',
  'Then the window title contains {string}',
].sort();

const registry = new ParameterTypeRegistry();
const expression = (pattern: string) => new CucumberExpression(pattern, registry);
const matches = (pattern: string, text: string): boolean => expression(pattern).match(text) !== null;
/** A step text that matches the pattern: every {string} becomes "x", every {int} 7. */
const sample = (pattern: string): string => pattern.replace(/\{string\}/g, '"x"').replace(/\{int\}/g, '7');

const ours = recordSteps();
const dataSteps = recordDataSteps();
/** This repository's own steps (features/support), which every folder of features/ may use next to the vocabulary; `real` only features/real. */
const projectSteps = recordProjectSteps();
const projectAll = [...projectSteps.shared, ...projectSteps.real];

/**
 * ADAPTED for the BDD-only repo: the steps this repository registers in features/steps/*.ts and
 * features/real/steps/*.ts (the compliance, nested-run and conformance steps) are part of what bddgen
 * resolves feature lines against, so the feature scan below includes their patterns, read from the step
 * files' Given/When/Then('...') literals. The old spec only knew the recorded sets because no other
 * step files existed.
 */
function localStepPatterns(): Array<{ keyword: string; pattern: string; implementation: () => unknown }> {
  const found: Array<{ keyword: string; pattern: string; implementation: () => unknown }> = [];
  for (const dir of ['features/steps', 'features/real/steps']) {
    const absolute = path.join(repoRoot, dir);
    if (!fs.existsSync(absolute)) continue;
    for (const file of fs.readdirSync(absolute).filter((f) => f.endsWith('.ts'))) {
      const source = fs.readFileSync(path.join(absolute, file), 'utf8');
      const unescape = (raw: string) => raw.replace(/\\\\/g, '\\').replace(/\\'/g, "'").replace(/\\"/g, '"');
      for (const m of source.matchAll(/\b(Given|When|Then)\(\s*'((?:[^'\\]|\\.)*)'/g))
        found.push({ keyword: m[1] as string, pattern: unescape(m[2] as string), implementation: () => undefined });
      for (const m of source.matchAll(/\b(Given|When|Then)\(\s*"((?:[^"\\]|\\.)*)"/g))
        found.push({ keyword: m[1] as string, pattern: unescape(m[2] as string), implementation: () => undefined });
    }
  }
  return found;
}

Then('exactly these vocabulary steps exist', () => {
  expect(ours.map((s) => `${s.keyword} ${s.pattern}`).sort()).toEqual(VOCABULARY);
});

Then('a vocabulary step text is registered once', () => {
  const texts = ours.map((s) => s.pattern);
  expect(texts.filter((t, i) => texts.indexOf(t) !== i)).toEqual([]);
});

Then('no step is ambiguous with another registered step', () => {
  const all = [...ours, ...dataSteps, ...projectAll].filter((s) => !s.pattern.startsWith('/'));
  for (const step of all) {
    const text = sample(step.pattern);
    const hits = all.filter((other) => matches(other.pattern, text)).map((other) => other.pattern);
    expect(hits, `"${text}" must match exactly one step`).toEqual([step.pattern]);
  }
});

Then('every step of every feature matches exactly one registered step', () => {
  const all = [...ours, ...dataSteps, ...projectAll, ...localStepPatterns()];
  const dir = path.resolve(__dirname, '..', '..', 'features');
  const features = fs.readdirSync(dir, { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.feature'));
  expect(features.length).toBeGreaterThanOrEqual(12);
  let checked = 0;
  let inDocstring = false;
  for (const file of features) {
    for (const line of fs.readFileSync(path.join(dir, file), 'utf8').split('\n')) {
      // ADAPTED: docstrings (the nested-run specs of features/step-vocabulary.feature) are not feature
      // steps - their Given/When/Then-looking lines are the nested spec's own source, not Gherkin.
      if (line.trim() === '"""') {
        inDocstring = !inDocstring;
        continue;
      }
      if (inDocstring) continue;
      const m = /^\s*(?:Given|When|Then|And|But)\s+(.*\S)\s*$/.exec(line);
      if (!m) continue;
      const raw = m[1] as string;
      const text = raw.replace(/<[a-zA-Z]+>/g, 'x');
      const hitsFor = (t: string) => all.filter((s) => (s.pattern.startsWith('/') ? new RegExp(s.pattern.slice(1, s.pattern.lastIndexOf('/'))).test(t) : matches(s.pattern, t)));
      // A step whose text literally contains <PLACEHOLDER> (e.g. .env.<ENV>.local) matches its registered
      // pattern as written; outline placeholders are matched after the <...> -> x substitution.
      const rawHits = hitsFor(raw);
      const hits = rawHits.length > 0 ? rawHits : hitsFor(text);
      expect(hits.length, `${file}: "${text}" matches ${hits.length} steps`).toBe(1);
      checked++;
    }
  }
  expect(checked).toBeGreaterThan(100); // a scan that found nothing would pass everything
});

Then("this repository's own steps are registered once each, never repeat the vocabulary, and ask only for fixtures the test provides", () => {
  const ownTexts = projectAll.map((s) => s.pattern);
  expect(ownTexts.filter((t, i) => ownTexts.indexOf(t) !== i)).toEqual([]);
  const vocabulary = new Set(ours.map((s) => s.pattern));
  expect(ownTexts.filter((t) => vocabulary.has(t))).toEqual([]);
  const provided = new Set(['smc', 'smcLoggedOn', 'eg', 'egLoggedOn', 'egCom', 'desktopScenario', 'logon', 'desktopSettings', 'runContext', 'vars', 'world', 'environment', 'safetyPolicy', 'fakeDesktop', 'cleanup', 'sasProcess', '$testInfo']);
  for (const step of projectAll) {
    const header = /^(?:async\s*)?(?:function\s*)?\(?\s*\{([^}]*)\}/.exec(step.implementation.toString());
    const names = (header?.[1] ?? '').split(',').map((n) => n.trim().split(':')[0]?.trim() ?? '').filter(Boolean);
    for (const name of names) expect(provided.has(name), `${step.pattern} asks for the fixture "${name}"`).toBe(true);
    expect(step.pattern, step.pattern).not.toMatch(/\bwait\b|\bsleep\b|\bseconds?\b/i);
    expect(step.implementation.toString(), step.pattern).not.toMatch(/setTimeout|waitForTimeout/);
  }
  expect(projectAll.length).toBeGreaterThan(30);
});

Then('every vocabulary step asks only for fixtures that desktopTest provides', () => {
  const provided = new Set(['smc', 'smcLoggedOn', 'eg', 'egLoggedOn', 'egCom', 'desktopScenario', 'logon', 'desktopSettings', 'runContext', 'vars']);
  for (const step of ours) {
    const source = step.implementation.toString();
    const header = /^(?:async\s*)?(?:function\s*)?\(?\s*\{([^}]*)\}/.exec(source);
    const names = (header?.[1] ?? '').split(',').map((n) => n.trim().split(':')[0]?.trim() ?? '').filter(Boolean);
    for (const name of names) expect(provided.has(name), `${step.pattern} asks for the fixture "${name}"`).toBe(true);
  }
});

Then('there is deliberately no vocabulary step that waits a fixed time', () => {
  expect(ours.filter((s) => /\bwait\b|\bsleep\b|\bseconds?\b/i.test(s.pattern))).toEqual([]);
  for (const step of ours) expect(step.implementation.toString(), step.pattern).not.toMatch(/setTimeout|waitForTimeout/);
});

Then('the matcher can tell: a text that is not in the vocabulary matches nothing', () => {
  const all = [...ours, ...dataSteps];
  expect(all.filter((s) => !s.pattern.startsWith('/') && matches(s.pattern, 'I wait 5 seconds'))).toEqual([]);
  expect(all.filter((s) => !s.pattern.startsWith('/') && matches(s.pattern, 'the user "a" is listed'))).toHaveLength(1);
});

// ============================================================================================================
// tests/desktop/bridgeHash.spec.ts - bridge script hash (build-time SHA-256)
// ============================================================================================================

const sign = (text: string) => `${text}\r\n# SIG # Begin signature block\r\n# MIIFakeSignatureBytes==\r\n# SIG # End signature block\r\n`;

Then('the generated bridge hash constant is the hash of the shipped script', () => {
  expect(BRIDGE_SHA256).toMatch(/^[0-9a-f]{64}$/);
  expect(bridgeHash(readBridgeScript())).toBe(BRIDGE_SHA256);
});

Then('the bridge verification passes and assertBridgeVerified is ok', () => {
  const result = verifyBridge();
  expect(result.ok).toBe(true);
  expect(result.file).toBe(bridgeScriptPath());
  expect(result.expected).toBe(BRIDGE_SHA256);
  expect(result.actual).toBe(BRIDGE_SHA256);
  expect(assertBridgeVerified().ok).toBe(true);
});

Then('the bridge hash build step agrees: --check passes and --print prints the same hash', () => {
  const check = runNode(['bridge/generate-hash.js', '--check']);
  expect(check.status, check.stderr).toBe(0);
  expect(check.stdout).toContain(BRIDGE_SHA256);
  expect(runNode(['bridge/generate-hash.js', '--print']).stdout.trim()).toBe(BRIDGE_SHA256);
});

Then('a one-character bridge edit changes the hash and is refused with the expected and the found hash', () => {
  const dir = tempDir();
  const copy = path.join(dir, APPROVED_SCRIPT_NAME);
  fs.writeFileSync(copy, readBridgeScript().replace("'ping' { Op-Ping $cmd }", "'ping' { Op-Ping  $cmd }"));
  const result = verifyBridge(copy);
  expect(result.ok).toBe(false);
  expect(result.actual).not.toBe(BRIDGE_SHA256);
  const error = (() => {
    try {
      assertBridgeVerified(copy);
    } catch (e) {
      return e as BridgeTamperedError;
    }
    return undefined;
  })();
  expect(error).toBeInstanceOf(BridgeTamperedError);
  expect(error?.message).toContain(BRIDGE_SHA256);
  expect(error?.message).toContain(result.actual);
  expect(error?.message).toMatch(/Refusing to run a modified or outdated copy/);
});

Then('a changed copy of the bridge script is not run: neither from the packaged file nor from an approved folder', () => {
  const tmp = tempDir();
  expect(() => bridgeInvocation({ expectedHash: '0'.repeat(64), tmpDir: tmp })).toThrow(BridgeTamperedError);
  expect(fs.readdirSync(tmp)).toEqual([]); // nothing was written to run
  const dir = tempDir();
  fs.writeFileSync(path.join(dir, APPROVED_SCRIPT_NAME), `${readBridgeScript()}\nStart-Process calc\n`);
  expect(() => bridgeInvocation({ scriptDir: dir })).toThrow(BridgeTamperedError);
});

Then('line endings, the byte order mark and an Authenticode signature do not change the bridge hash', () => {
  const text = readBridgeScript();
  expect(bridgeHash(text.replace(/\n/g, '\r\n'))).toBe(BRIDGE_SHA256);
  expect(bridgeHash(`\uFEFF${text}`)).toBe(BRIDGE_SHA256);
  expect(bridgeHash(sign(text))).toBe(BRIDGE_SHA256);
  const dir = tempDir();
  fs.writeFileSync(path.join(dir, APPROVED_SCRIPT_NAME), sign(`\uFEFF${text}`));
  expect(verifyBridge(path.join(dir, APPROVED_SCRIPT_NAME)).ok).toBe(true);
  expect(bridgeInvocation({ scriptDir: dir }).args).toContain(path.join(dir, APPROVED_SCRIPT_NAME));
});

Then('code hidden behind a fake signature marker is NOT ignored by the bridge hash', () => {
  const text = readBridgeScript();
  const hidden = `${text}\n# SIG # Begin signature block\nStart-Process calc\n# SIG # End signature block\n`;
  expect(bridgeHash(hidden)).not.toBe(BRIDGE_SHA256);
  const dir = tempDir();
  fs.writeFileSync(path.join(dir, APPROVED_SCRIPT_NAME), hidden);
  expect(() => bridgeInvocation({ scriptDir: dir })).toThrow(BridgeTamperedError);
  expect(normalizeBridgeText(sign(text))).toBe(normalizeBridgeText(text)); // a real block (comment lines only) is cut
});

Then('the TypeScript normalisation and the build script compute the same bridge hash for the same text', () => {
  const dir = tempDir();
  const odd = readBridgeScript().replace(/\n/g, '\r\n');
  const file = path.join(dir, 'x.ps1');
  fs.writeFileSync(file, `\uFEFF${odd}  \n\n`);
  // run the generator's normalise+hash on this file by pointing a copy of it at the file
  const generator = fs.readFileSync(path.join(repoRoot, 'bridge', 'generate-hash.js'), 'utf8').replace("path.resolve(__dirname, 'sas-desktop-bridge.ps1')", JSON.stringify(file)).replace("path.resolve(__dirname, '..', 'src', 'desktop', 'bridgeHash.generated.ts')", JSON.stringify(path.join(dir, 'out.ts')));
  const script = path.join(dir, 'gen.js');
  fs.writeFileSync(script, generator);
  expect(runNode([script, '--print']).stdout.trim()).toBe(bridgeHash(fs.readFileSync(file, 'utf8')));
});

Then('the shipped bridge is delivered as a private temporary copy of the verified bytes, with ExecutionPolicy Bypass, and cleaned up', () => {
  const tmp = tempDir();
  const inv = bridgeInvocation({ tmpDir: tmp, allowProgIds: ['SASEGObjectModel.Application.*', 'SASObjectManager.*'] });
  expect(inv.args.slice(0, 3)).toEqual(['-NoLogo', '-NoProfile', '-NonInteractive']);
  expect(inv.args).toContain('-ExecutionPolicy');
  expect(inv.args[inv.args.indexOf('-ExecutionPolicy') + 1]).toBe('Bypass');
  expect(inv.args[inv.args.indexOf('-File') + 1]).toBe(inv.scriptFile);
  expect(path.dirname(inv.scriptFile)).toBe(tmp);
  expect(fs.readFileSync(inv.scriptFile).equals(fs.readFileSync(bridgeScriptPath()))).toBe(true); // byte for byte, BOM included
  expect(inv.args.slice(-2)).toEqual(['-AllowProgIds', 'SASEGObjectModel.Application.*,SASObjectManager.*']);
  inv.cleanup();
  expect(fs.existsSync(inv.scriptFile)).toBe(false);
});

Then('an approved bridge folder is run in place WITHOUT ExecutionPolicy Bypass; a missing file says how to create it', () => {
  const dir = tempDir();
  fs.copyFileSync(bridgeScriptPath(), path.join(dir, APPROVED_SCRIPT_NAME));
  const inv = bridgeInvocation({ scriptDir: dir });
  expect(inv.args).not.toContain('Bypass');
  expect(inv.args).not.toContain('-ExecutionPolicy');
  expect(inv.scriptFile).toBe(path.join(dir, APPROVED_SCRIPT_NAME));
  expect(() => bridgeInvocation({ scriptDir: path.join(dir, 'nowhere') })).toThrow(/does not exist.*copy/s);
});

Then('PowerShellTransport refuses to start on a platform that is not Windows, saying what to use instead', async () => {
  const error = (await PowerShellTransport.start({ platform: 'darwin' }).catch((e: unknown) => e)) as Error;
  expect(error.message).toMatch(/Windows-only/);
  expect(error.message).toMatch(/SAS_DESKTOP_TRANSPORT=remote/);
  expect(error.message).toMatch(/SAS_DESKTOP_SIMULATOR=true/);
});

// ============================================================================================================
// tests/desktop/bridgeScript.spec.ts - the PowerShell bridge script, statically
// (Category C confirmed: the SUT is the shipped bridge/sas-desktop-bridge.ps1 artifact, a repo file.)
// ============================================================================================================

Then('the bridge script is ASCII text behind a UTF-8 byte order mark', () => {
  const bytes = scriptBytes();
  expect([...bytes.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
  const body = bytes.subarray(3);
  const bad = [...body].findIndex((b) => b > 0x7f || (b < 0x20 && b !== 0x0a && b !== 0x0d && b !== 0x09));
  expect(bad, `non-ASCII or control byte at ${bad}`).toBe(-1);
});

Then('the bridge script braces, parentheses, brackets and quotes balance \\(also in the embedded C#\\)', () => {
  const result = checkBalanced(scriptText());
  expect(result.problem).toBeUndefined();
  expect(result.hereStrings.length).toBe(3); // the two C# helpers and the recorder's (compiled on first use)
  for (const csharp of result.hereStrings) {
    // C# has no # comments or PowerShell quoting: count only braces and parentheses outside string literals
    const stripped = csharp.replace(/"(?:[^"\\]|\\.)*"/g, '""').replace(/\/\/[^\n]*/g, '');
    let braces = 0;
    let parens = 0;
    for (const ch of stripped) {
      braces += ch === '{' ? 1 : ch === '}' ? -1 : 0;
      parens += ch === '(' ? 1 : ch === ')' ? -1 : 0;
      expect(braces).toBeGreaterThanOrEqual(0);
    }
    expect({ braces, parens }).toEqual({ braces: 0, parens: 0 });
  }
});

Then('the bridge balance checker itself can fail: it catches a missing brace, an unterminated quote and a here-string left open', () => {
  expect(checkBalanced('function A { if ($x) { 1 }').ok).toBe(false);
  expect(checkBalanced("$x = 'abc").ok).toBe(false);
  expect(checkBalanced("$x = @'\nabc\n").ok).toBe(false);
  expect(checkBalanced('function A { "a { b" ; # } \n }').ok).toBe(true); // braces in strings and comments do not count
  expect(checkBalanced('function A { ( ] }').ok).toBe(false);
});

Then('bridge param\\(\\) comes first and the script stops on errors and keeps stdout for the protocol only', () => {
  const text = scriptText();
  const firstCode = text.split('\n').find((l) => l.trim() !== '' && !l.trim().startsWith('#'));
  expect(firstCode).toMatch(/^param\(/);
  expect(text).toMatch(/\$ErrorActionPreference = 'Stop'/);
  expect(text).not.toMatch(/Write-Host|Write-Output|Write-Verbose|Write-Information|Out-Host/); // any of those would put non-protocol text on stdout
  expect((text.match(/\[Console\]::Out\.WriteLine/g) ?? []).length).toBe(1); // exactly one place writes to stdout
  expect(text).toMatch(/\$null = Invoke-Op/); // stray return values of an operation cannot leak onto stdout
});

Then('the bridge script does nothing else: no network, no downloads, no registry writes, no policy changes, no dynamic code', () => {
  const text = scriptText();
  const forbidden = [
    /Invoke-Expression|\biex\b/i,
    /Invoke-WebRequest|Invoke-RestMethod|\bcurl\b|\bwget\b|WebClient|DownloadString|DownloadFile|Start-BitsTransfer|HttpClient|System\.Net\.Sockets/i,
    /Set-ItemProperty|New-ItemProperty|Remove-ItemProperty|\breg(\.exe)?\s+(add|delete)/i,
    /Set-ExecutionPolicy|Add-MpPreference|Set-MpPreference/i,
    /Out-File|Set-Content|Add-Content|WriteAllText|WriteAllBytes|\[System\.IO\.File\]::Create/i,
    /Import-Module|Install-Module|Install-Package/i,
    /-EncodedCommand|FromBase64String|Add-Type\s+-Path|LoadFrom|LoadFile/i,
  ];
  for (const pattern of forbidden) expect(text, String(pattern)).not.toMatch(pattern);
});

Then('the bridge allow-list is checked BEFORE a COM object is created, and only the argument given at start can set it', () => {
  const text = scriptText();
  const create = functionBody(text, 'Op-ComCreate');
  expect(create.indexOf('Test-ProgIdAllowed')).toBeGreaterThan(-1);
  expect(create.indexOf('Test-ProgIdAllowed')).toBeLessThan(create.indexOf('CreateInstance'));
  expect(create.indexOf('Test-ProgIdAllowed')).toBeLessThan(create.indexOf('GetTypeFromProgID'));
  expect(create).toMatch(/Fail 'DENIED'/);
  expect(text).toMatch(/param\(\s*\[string\]\$AllowProgIds = ''\s*\)/);
  // the pattern list is read once at start, from the parameter, not from a command
  expect(text.match(/\$script:allowPatterns =/g)?.length).toBe(2); // the initial empty list and Read-AllowList
  expect(functionBody(text, 'Read-AllowList')).toContain('$AllowProgIds');
  expect(create).not.toMatch(/\$cmd\.allow|Get-Prop \$cmd 'allow/i); // a command field never widens it
  // a ProgID can only be letters, digits, underscore and dots: no CLSID, moniker or path
  expect(functionBody(text, 'Test-ProgIdAllowed')).toContain("'^[A-Za-z0-9_]+(\\.[A-Za-z0-9_]+)*$'");
  // the default allow-list
  expect(text).toContain('SASEGObjectModel.Application.*,SASObjectManager.*');
});

Then('typed text is never echoed by the bridge: no error or reply built from it, and a password field reads as empty', () => {
  const text = scriptText();
  for (const name of ['Op-SetText', 'Op-SendKeys']) {
    const body = functionBody(text, name);
    expect(body, name).not.toMatch(/Fail[^\n]*\$(text|keys)\b/);
    expect(body, name).not.toMatch(/Set-Result[^\n]*\$(text|keys)\b/);
  }
  expect(functionBody(text, 'Get-ElementText')).toMatch(/if \(Test-IsPassword \$el\) \{ return '' \}/);
  const convert = functionBody(text, 'Convert-Element');
  expect(convert).toMatch(/if \(\$isPwd\) \{ \$o\['value'\] = '' \}/);
  expect(functionBody(text, 'Op-Screenshot')).toContain('IsPasswordProperty'); // password fields are painted black in screenshots
});

Then('bridge kill only touches processes the bridge launched or attached to, and never itself', () => {
  const kill = functionBody(scriptText(), 'Op-Kill');
  expect(kill).toContain('$script:ownedPids.ContainsKey');
  expect(kill).toMatch(/Fail 'DENIED'/);
  expect(kill).toContain('$PID');
});

Then('the bridge dispatch has no duplicate and no unknown label, and ends with a default that reports an unknown operation', () => {
  const ops = dispatchedOps(scriptText());
  expect(ops.length).toBeGreaterThan(30);
  expect(new Set(ops).size).toBe(ops.length);
  expect(scriptText()).toMatch(/default \{ Fail 'ERROR' \('unknown operation/);
});

Then('the bridge header says NOT VERIFIED and names the 32-bit PowerShell and the interactive-session requirement', () => {
  const header = scriptText().split('param(')[0] as string;
  expect(header).toMatch(/NOT VERIFIED on a real Windows host with the real SAS applications/);
  expect(header).toMatch(/32-bit/);
  expect(header).toMatch(/interactive desktop/);
});

// ============================================================================================================
// tests/envDocs.spec.ts - .env.example is the one authoritative reference and never drifts from the code
// ============================================================================================================

const envRoot = path.resolve(__dirname, '..', '..');
const utilsDist = path.join(envRoot, 'node_modules/@automation/referenced-automation-utils/dist');
const envRead = (file: string) => fs.readFileSync(path.join(envRoot, file), 'utf8');
const envExists = (file: string) => fs.existsSync(path.join(envRoot, file));

const READ_NAME = '[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+|[A-Z]{2,}';
/** Quoted names that are error codes, not settings. */
const NOT_SETTINGS = new Set(['BRIDGE_EXITED']);

/** The environment variables a piece of source code reads. `SAS_${app}_USER` is the template `SAS_<APP>_USER`. */
export function namesRead(source: string): string[] {
  const found = new Set<string>();
  for (const m of source.matchAll(new RegExp(`\\.(?:get|getOptional|getBoolean|getInt|getList|has)\\(\\s*(['"\`])(${READ_NAME})\\1`, 'g'))) found.add(m[2] as string);
  for (const m of source.matchAll(/(['"`])((?:SAS|BRIDGE)_[A-Z0-9_]+)\1/g)) if (!NOT_SETTINGS.has(m[2] as string)) found.add(m[2] as string); // a quoted name, e.g. { user: 'SAS_USER' }
  for (const m of source.matchAll(new RegExp(`process\\.env\\.(${READ_NAME})\\b`, 'g'))) found.add(m[1] as string);
  for (const m of source.matchAll(new RegExp(`process\\.env\\[\\s*(['"])(${READ_NAME})\\1\\s*\\]`, 'g'))) found.add(m[2] as string);
  for (const m of source.matchAll(new RegExp(`baseUrlKey:\\s*'(${READ_NAME})'`, 'g'))) found.add(m[1] as string);
  if (/\.envName\b/.test(source)) found.add('ENV');
  if (/prefix\s*=\s*`SAS_\$\{[^}]*\}`/.test(source)) {
    found.add('SAS_<APP>_USER');
    found.add('SAS_<APP>_PASSWORD');
  }
  return [...found];
}

const LISTED_NAME = '[A-Z][A-Z0-9_<>]*';

/** The variables an env example file lists, active or commented out (`NAME=...` / `# NAME=...`), with the comment block above each. */
export function listed(text: string): Array<{ name: string; line: number; block: string[]; value: string }> {
  const lines = text.split(/\r?\n/);
  const variable = new RegExp(`^#?\\s?(${LISTED_NAME})=(.*)$`);
  const out: Array<{ name: string; line: number; block: string[]; value: string }> = [];
  lines.forEach((line, index) => {
    const m = variable.exec(line);
    if (!m) return;
    const block: string[] = [];
    for (let i = index - 1; i >= 0; i--) {
      const above = lines[i] as string;
      if (!above.startsWith('#') || variable.test(above)) break;
      block.unshift(above);
    }
    out.push({ name: m[1] as string, line: index + 1, block, value: (m[2] as string).trim() });
  });
  return out;
}

/** What is wrong between the names the code reads, the names the example lists and the allowed pass-through names. */
export function drift(input: { readByCode: string[]; listed: string[]; readAnywhere: string[]; passThrough: string[]; ignore?: string[] }): { missing: string[]; unused: string[] } {
  const listedSet = new Set(input.listed);
  const ignore = new Set(input.ignore ?? []);
  const known = new Set([...input.readAnywhere, ...input.passThrough]);
  return {
    missing: [...new Set(input.readByCode)].filter((n) => !listedSet.has(n) && !ignore.has(n)).sort(),
    unused: [...listedSet].filter((n) => !known.has(n)).sort(),
  };
}

function envWalk(dir: string, accept: (file: string) => boolean): string[] {
  if (!envExists(dir)) return [];
  const out: string[] = [];
  for (const entry of fs.readdirSync(path.join(envRoot, dir), { withFileTypes: true })) {
    const rel = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...envWalk(rel, accept));
    else if (accept(rel)) out.push(rel);
  }
  return out;
}

const isCodeFile = (file: string) => /\.(ts|js)$/.test(file) && !/\.d\.ts$/.test(file);
const scanFiles = (files: string[]) => files.flatMap((file) => namesRead(envRead(file)));

/** Set by Playwright or by the CI system, never by a person: read by the code, never listed. */
const SET_BY_THE_TOOLS = ['TEST_WORKER_INDEX', 'CI'];

/** What the code of this repo (the package, the shared Playwright config call) reads - the part nobody may leave out of .env.example. */
const srcFiles = envWalk('src', isCodeFile);
const readByCode = [...new Set(scanFiles([...srcFiles, 'playwright.config.ts']))];
/** Everything this repo reads, tests, examples, features and scripts included. */
const readAnywhere = [...new Set([...readByCode, ...scanFiles([...envWalk('tests', isCodeFile).filter((f) => !f.endsWith('envDocs.spec.ts')), ...envWalk('features', isCodeFile), ...envWalk('scripts', isCodeFile)])])];

/**
 * Names that are read by something this repo uses, not by this repo's own code - each with where, and checked against that source
 * below (when it is installed), so a name the library stops reading shows up here too.
 */
const ENV_PASS_THROUGH: Record<string, { file: string; reason: string }> = {};
for (const name of ['RETRIES', 'MAX_FAILURES', 'TEST_TIMEOUT_MS', 'EXPECT_TIMEOUT_MS', 'GLOBAL_TIMEOUT_MS'])
  ENV_PASS_THROUGH[name] = { file: 'playwright/config.js', reason: 'the shared Playwright config (createPlaywrightConfig in referenced-automation-utils)' };
for (const name of ['LOG_LEVEL', 'LOG_TO_FILE', 'LOG_FILE', 'LOG_FILE_PER_WORKER']) ENV_PASS_THROUGH[name] = { file: 'logger/logger.js', reason: 'the shared logger in referenced-automation-utils' };
for (const name of ['REMOTE_ENABLED', 'REMOTE_RDP_HOST', 'REMOTE_RDP_PORT', 'REMOTE_RDP_USER', 'REMOTE_RDP_PASSWORD', 'REMOTE_RDP_DOMAIN', 'REMOTE_SHARE_DIR', 'REMOTE_AGENT_START', 'REMOTE_ALLOW'])
  ENV_PASS_THROUGH[name] = { file: 'remote/config.js', reason: 'SAS_DESKTOP_TRANSPORT=remote: the remote client in referenced-automation-utils (remoteConfigFromEnv)' };
/** The setup scripts read these from the shell (scripts/setup.sh and setup.bat). */
const SETUP_SCRIPTS = ['NPM_REGISTRY_URL', 'USE_LOCAL_PACKAGES'];

const exampleVars = listed(envRead('.env.example'));
const exampleNames = exampleVars.map((v) => v.name);
const envPassThrough = [...Object.keys(ENV_PASS_THROUGH), ...SETUP_SCRIPTS];
const blockOf = (name: string) => (exampleVars.find((v) => v.name === name)?.block ?? []).join('\n');
const isSecretVar = (variable: { block: string[] }) => variable.block.some((line) => /^# Secret:\s+YES/.test(line));

Then('the env scanner finds the settings the code is known to read', () => {
  for (const name of [
    'ENV', 'SAS_ENVIRONMENT', 'SAS_ENVIRONMENTS_FILE', 'SAS_ALLOW_PROD_READS', 'SAS_USER', 'SAS_PASSWORD', 'SAS_<APP>_USER', 'SAS_<APP>_PASSWORD', 'SAS_LOGON_FAILURE_COOLDOWN_MIN',
    'SAS_TOOL_DIRS', 'SAS_AUDIT_FILE', 'SAS_STATE_DIR', 'SAS_RUN_ID', 'SAS_DESKTOP_TRANSPORT', 'SAS_DESKTOP_SIMULATOR', 'SAS_SMC_PATH', 'SAS_EG_PROGID', 'SAS_PREFLIGHT', 'SAS_CLEANUP_FAILURE',
    'SAS_APP_MODE', 'SAS_ASSERT_TIMEOUT_MS', 'WORKERS', 'BRIDGE_JUNK', 'SAS_EVIDENCE',
  ])
    expect(readByCode, name).toContain(name);
  // ADAPTED: the old spec used expect.arrayContaining; the shim compares the sorted intersection instead.
  for (const name of ['MIN_EXECUTED']) expect(readAnywhere, name).toContain(name);
  expect(readByCode.length).toBeGreaterThan(50);
  expect(srcFiles.length).toBeGreaterThan(40);
});

Then('every variable read by src\\/ or playwright.config.ts is listed in .env.example', () => {
  const { missing } = drift({ readByCode, listed: exampleNames, readAnywhere, passThrough: envPassThrough, ignore: SET_BY_THE_TOOLS });
  expect(missing, `read by the code but missing from .env.example: ${missing.join(', ')}`).toEqual([]);
});

Then('every variable listed in .env.example is read by something \\(this repo, or a documented pass-through\\)', () => {
  const { unused } = drift({ readByCode, listed: exampleNames, readAnywhere, passThrough: envPassThrough });
  expect(unused, `listed in .env.example but nothing reads it: ${unused.join(', ')} - remove it, or add it to PASS_THROUGH with where it is read`).toEqual([]);
});

Then('a name is listed once in .env.example', () => {
  expect(exampleNames.filter((name, i) => exampleNames.indexOf(name) !== i)).toEqual([]);
});

Then('each pass-through name is still read by the library it comes from \\(when that library is installed\\)', () => {
  // the old test skipped when utils was not installed; it is installed in this repo, so the check runs
  expect(fs.existsSync(utilsDist)).toBe(true);
  for (const [name, { file }] of Object.entries(ENV_PASS_THROUGH)) {
    const source = fs.readFileSync(path.join(utilsDist, file), 'utf8');
    expect(source, `${name} is no longer read by ${file}`).toMatch(new RegExp(`['"\`]${name}['"\`]|process\\.env\\.${name}\\b`));
  }
  const setup = envRead('scripts/setup.sh') + envRead('scripts/setup.bat');
  for (const name of SETUP_SCRIPTS) expect(setup, `${name} is no longer read by the setup scripts`).toContain(name);
});

Then('the code reads settings only through the shared config: no source file touches process.env beyond the allowed exceptions', () => {
  // src/fixtures/index.ts: the stand-in's own login and profile names are published for the duration of a test (and put back) - see src/fixtures/standIn.ts
  const allowed: Record<string, number> = { 'src/core/runContext.ts': 1, 'src/process/processDriver.ts': 3, 'src/fixtures/index.ts': 1 };
  for (const file of srcFiles.filter((f) => f.endsWith('.ts'))) {
    const direct = [...envRead(file).matchAll(/process\.env\b/g)].length;
    expect(direct, `${file}: process.env used directly ${direct} time(s)`).toBe(allowed[file.replace(/\\/g, '/')] ?? 0);
  }
});

Then('the committed environment files use only settings that exist, and hold no secret', () => {
  for (const file of ['.env.dev', '.env.qa', '.env.stage', '.env.simulator']) {
    const names = listed(envRead(file)).map((v) => v.name);
    expect(names.length, file).toBeGreaterThan(0);
    for (const name of names) expect(exampleNames, `${file}: ${name} is not a setting this repo reads`).toContain(name);
    expect(envRead(file), `${file} is committed: no secret in it`).not.toMatch(/^(?:#\s*)?[A-Z_]*(PASSWORD|SECRET|TOKEN|API_KEY|PIN)\s*=\s*\S/m);
  }
});

Then('the per-layer env fragments are gone: .env.example is the only list, and nothing points at them', () => {
  expect(envExists('env/core.example')).toBe(false);
  expect(envExists('env/desktop.example')).toBe(false);
  const mentions: string[] = [];
  // (the recorder's own files - src/recorder, tests/recorder, docs/RECORD_AND_PLAY.md - have another owner: a stale pointer there is reported to them)
  const files = [...envWalk('src', isCodeFile), ...envWalk('tests', isCodeFile), ...envWalk('docs', (f) => f.endsWith('.md')), 'README.md', 'CONTRIBUTING.md', 'CHANGELOG.md', 'examples/README.md', '.env.example'].filter(envExists);
  for (const file of files) {
    if (file.endsWith('envDocs.spec.ts') || /(^|[\\/])(recorder|RECORD_AND_PLAY)/.test(file)) continue;
    if (/env\/(core|desktop)\.example/.test(envRead(file)) && file !== 'CHANGELOG.md') mentions.push(file);
  }
  expect(mentions, 'files that still point at a removed fragment').toEqual([]);
  // a fragment another layer keeps (the recorder's) may only list what .env.example lists as well
  for (const fragment of envWalk('env', (f) => /\.example$/.test(f))) for (const variable of listed(envRead(fragment))) expect(exampleNames, `${fragment}: ${variable.name} is not in .env.example`).toContain(variable.name);
});

Then('the comment block above every .env.example variable says what, values, default, required, secret, and where to find it - in this order', () => {
  const FIELDS = ['What:', 'Values:', 'Default:', 'Required:', 'Secret:', 'Find it:'];
  expect(exampleVars.length).toBeGreaterThan(70);
  for (const variable of exampleVars) {
    const block = variable.block.join('\n');
    const at = FIELDS.map((field) => block.indexOf(`# ${field}`));
    for (const [i, field] of FIELDS.entries()) expect(at[i], `.env.example line ${variable.line} (${variable.name}): no "${field}" above it`).toBeGreaterThanOrEqual(0);
    expect([...at].sort((a, b) => a - b), `${variable.name}: the fields are out of order`).toEqual(at);
  }
});

Then('secrets are marked "Secret: YES" in .env.example, say where they belong, and carry no value; nothing else is marked as one', () => {
  const secretNames = /(^|_)(PASSWORD|SECRET|TOKEN|PIN|OTP|API_KEY)(_|$)/;
  for (const variable of exampleVars) {
    const marked = isSecretVar(variable);
    expect(marked, `${variable.name}: Secret marking`).toBe(secretNames.test(variable.name) && !/_PATTERNS$/.test(variable.name)); // SAS_RECORDER_SECRET_PATTERNS names secrets, it is not one
    if (marked) {
      expect(variable.block.join('\n'), `${variable.name}: say where a secret belongs`).toMatch(/\.env\.<ENV>\.local|masked CI variable/);
      expect(variable.value, `${variable.name}: a secret has no value in a committed file`).toBe('');
    }
  }
  for (const name of ['SAS_PASSWORD', 'SAS_<APP>_PASSWORD', 'REMOTE_RDP_PASSWORD', 'SAS_PIN', 'SAS_API_KEY'])
    expect(exampleVars.find((v) => v.name === name)?.block.some((line) => /^# Secret:\s+YES/.test(line)), name).toBe(true);
});

Then('optional variables in .env.example are commented out: none is active with an empty value', () => {
  for (const variable of exampleVars) {
    const line = envRead('.env.example').split(/\r?\n/)[variable.line - 1] as string;
    if (!line.startsWith('#')) expect(variable.value, `${variable.name} is active with an empty value`).not.toBe('');
  }
});

Then('every numeric .env.example variable says its unit; every boolean says true | false', () => {
  for (const name of exampleNames.filter((n) => /_MS$/.test(n))) expect(blockOf(name), name).toMatch(/milliseconds/i);
  for (const name of ['SAS_ALLOW_PROD_READS', 'SAS_ALLOW_OUTSIDE_NAMESPACE', 'SAS_PREFLIGHT', 'SAS_DESKTOP_SIMULATOR', 'BRIDGE_JUNK', 'REMOTE_ENABLED']) expect(blockOf(name), name).toContain('true | false');
});

Then('the defaults .env.example states are the defaults in the code', () => {
  const code = srcFiles.map(envRead).join('\n');
  const defaults: Array<{ name: string; shown: string; code: string }> = [
    { name: 'SAS_LOGON_FAILURE_COOLDOWN_MIN', shown: '15', code: 'DEFAULT_LOGON_COOLDOWN_MIN = 15' },
    { name: 'SAS_PROCESS_TIMEOUT_MS', shown: '120000', code: 'DEFAULT_PROCESS_TIMEOUT_MS = 120_000' },
    { name: 'SAS_PROCESS_MAX_OUTPUT_BYTES', shown: '1048576', code: 'DEFAULT_MAX_OUTPUT_BYTES = 1_048_576' },
    { name: 'SAS_CLEANUP_TIMEOUT_MS', shown: '60000', code: 'DEFAULT_CLEANUP_TIMEOUT_MS = 60_000' },
    { name: 'SAS_CLEANUP_GRACE_MS', shown: '10000', code: 'DEFAULT_CLEANUP_GRACE_MS = 10_000' },
    { name: 'SAS_PREFLIGHT_TIMEOUT_MS', shown: '10000', code: "'SAS_PREFLIGHT_TIMEOUT_MS', 10_000" },
    { name: 'SAS_AUDIT_KEEP_RUNS', shown: '20', code: 'DEFAULT_AUDIT_KEEP_RUNS = 20' },
    { name: 'SAS_EVIDENCE_RETENTION_DAYS', shown: '7', code: 'DEFAULT_EVIDENCE_RETENTION_DAYS = 7' },
    { name: 'SAS_STATE_DIR', shown: '.sas-state', code: "DEFAULT_STATE_DIR = '.sas-state'" },
    { name: 'SAS_NAMESPACE_PATTERN', shown: 'AUTO_{runId}', code: "DEFAULT_NAMESPACE_PATTERN = 'AUTO_{runId}'" },
    { name: 'SAS_EVIDENCE', shown: 'failure', code: "'SAS_EVIDENCE', 'failure'" },
    { name: 'SAS_EVIDENCE_DIR', shown: 'test-results/sas-evidence', code: "DEFAULT_EVIDENCE_DIR = 'test-results/sas-evidence'" },
    { name: 'SAS_DESKTOP_TIMEOUT_MS', shown: '30000', code: 'DEFAULT_TIMEOUT_MS = 30_000' },
    { name: 'SAS_DESKTOP_REQUEST_TIMEOUT_MS', shown: '60000', code: 'DEFAULT_REQUEST_TIMEOUT_MS = 60_000' },
    { name: 'SAS_DESKTOP_EVIDENCE_DIR', shown: 'test-results/sas-desktop-evidence', code: "DEFAULT_EVIDENCE_DIR = 'test-results/sas-desktop-evidence'" },
    { name: 'SAS_DESKTOP_EVIDENCE', shown: 'off', code: "['off', 'failure', 'steps'], 'off'" },
    { name: 'SAS_DESKTOP_TRANSPORT', shown: 'powershell', code: "['powershell', 'remote'], 'powershell'" },
    { name: 'SAS_COM_PROGIDS', shown: 'SASEGObjectModel.Application.*,SASObjectManager.*', code: "DEFAULT_COM_PROGIDS = ['SASEGObjectModel.Application.*', 'SASObjectManager.*']" },
    { name: 'SAS_PREFLIGHT', shown: 'true', code: "'SAS_PREFLIGHT', true" },
    { name: 'SAS_CLEANUP_FAILURE', shown: 'fail', code: "'SAS_CLEANUP_FAILURE', ['fail', 'warn'], 'fail'" },
    { name: 'SAS_APP_MODE', shown: 'auto', code: "'SAS_APP_MODE', ['auto', 'launch', 'attach'], 'auto'" },
    { name: 'SAS_ASSERT_TIMEOUT_MS', shown: '5000', code: 'DEFAULT_ASSERT_TIMEOUT_MS = 5_000' },
    { name: 'SAS_RECORDER_DIR', shown: 'recordings', code: "DEFAULT_RECORDER_DIR = 'recordings'" },
    { name: 'SAS_RECORDER_STOP_KEY', shown: 'Ctrl+Alt+Q', code: "DEFAULT_STOP_KEY = 'Ctrl+Alt+Q'" },
    { name: 'SAS_RECORDER_POLL_MS', shown: '200', code: 'DEFAULT_POLL_MS = 200' },
    { name: 'SAS_RECORDER_MAX_QUEUE', shown: '5000', code: 'DEFAULT_MAX_QUEUE = 5000' },
    { name: 'SAS_RECORDER_MODE', shown: 'full', code: "'SAS_RECORDER_MODE', 'full'" },
  ];
  for (const d of defaults) {
    expect(exampleVars.find((v) => v.name === d.name)?.block.find((line) => line.startsWith('# Default:')), `${d.name}: Default line`).toContain(d.shown);
    expect(code, `${d.name}: the default ${d.shown} is not in the code as "${d.code}"`).toContain(d.code);
  }
});

Then('the .env.example sections the reader looks for exist, in order, with the transport sub-headings', () => {
  const text = envRead('.env.example');
  const titles = [
    '1. FIRST THINGS TO FILL IN', '2. ENVIRONMENTS AND SAFETY', '3. CREDENTIALS AND LOGON PROTECTION', '4. SAS MANAGEMENT CONSOLE', '5. SAS ENTERPRISE GUIDE',
    '6. COMMAND-LINE TOOLS', '7. TRANSPORT', '8. EVIDENCE AND TIMING', '9. TEST DATA AND CLEANUP', '10. RECORDER', '11. SIMULATOR AND CI',
  ];
  let at = -1;
  for (const title of titles) {
    const found = text.indexOf(title, at + 1);
    expect(found, `section "${title}"`).toBeGreaterThan(at);
    at = found;
  }
  for (const sub of ['--- PowerShell (this machine) ---', '--- Remote desktop host']) expect(text).toContain(sub);
});

Then('the first .env.example section holds what a first run needs', () => {
  const text = envRead('.env.example');
  const first = text.slice(text.indexOf('1. FIRST THINGS TO FILL IN'), text.indexOf('2. ENVIRONMENTS AND SAFETY'));
  for (const name of ['ENV', 'SAS_ENVIRONMENT', 'SAS_SMC_PATH', 'SAS_SMC_PROFILE', 'SAS_EG_PATH', 'SAS_EG_PROFILE', 'SAS_USER', 'SAS_PASSWORD']) expect(first, name).toMatch(new RegExp(`^#? ?${name}=`, 'm'));
});

Then('where to find a value in the SAS programs is said for the program settings, and the guesses are labelled NOT VERIFIED', () => {
  expect(blockOf('SAS_SMC_PROFILE')).toContain('Connection Profile');
  expect(blockOf('SAS_EG_PROGID')).toContain('Help > About');
  expect(blockOf('SAS_SMC_PATH')).toContain('NOT VERIFIED');
  expect(envRead('.env.example')).toMatch(/NOT VERIFIED: nothing in this file has been checked/);
});

Then('.env.local.example lists every secret of .env.example, as a placeholder, and no live value', () => {
  const template = listed(envRead('.env.local.example'));
  const secrets = exampleVars.filter(isSecretVar).map((v) => v.name);
  expect(secrets.length).toBeGreaterThanOrEqual(8);
  for (const name of secrets) expect(template.map((v) => v.name), `.env.local.example is missing ${name}`).toContain(name);
  for (const variable of template) expect(variable.value, `${variable.name} in the template must be a placeholder`).toMatch(/^"change-me"$/);
  expect(template.map((v) => v.name).filter((n) => !secrets.includes(n))).toEqual([]); // nothing but secrets in it
});

Then('.env.local.example says to copy it to .env.<ENV>.local, and the file that holds the secrets stays out of git', () => {
  const text = envRead('.env.local.example');
  expect(text).toContain('Copy it to .env.<ENV>.local');
  expect(text).toMatch(/\.env\.local is NOT read/);
  expect(text).toContain('Copy-Item .env.local.example .env.qa.local');
  expect(envRead('.gitignore')).toMatch(/^\.env\.\*\.local$/m);
});

// ---- tests/envDocs.spec.ts, continued: the README table, the guides, the worked examples, the pipeline ----

const readmeText = envRead('README.md');
const readmeStart = readmeText.indexOf('## Configuration reference');
const readmeSection = readmeText.slice(readmeStart, readmeText.indexOf('\n## ', readmeStart + 1)); // up to the next top-level heading
const readmeRows = [...readmeSection.matchAll(/^\|\s*`([A-Z][A-Z0-9_<>]*)`\s*\|(.*)\|\s*$/gm)];
const tableNames = readmeRows.map((m) => m[1] as string);

Then('the README has a "Configuration reference" section with the columns name | purpose | default | required | secret', () => {
  expect(readmeStart).toBeGreaterThan(0);
  expect(readmeSection).toMatch(/\|\s*Name\s*\|\s*Purpose\s*\|\s*Default\s*\|\s*Required\s*\|\s*Secret\s*\|/);
  expect(readmeSection).toContain('.env.example');
});

Then('the README table lists every variable of .env.example, and only those', () => {
  const missing = exampleNames.filter((n) => !tableNames.includes(n));
  const extra = tableNames.filter((n) => !exampleNames.includes(n));
  expect(missing, `in .env.example but not in the README table: ${missing.join(', ')}`).toEqual([]);
  expect(extra, `in the README table but not in .env.example: ${extra.join(', ')}`).toEqual([]);
  expect(tableNames.filter((n, i) => tableNames.indexOf(n) !== i)).toEqual([]);
});

Then('the README table secret column agrees with .env.example', () => {
  for (const variable of exampleVars) {
    const row = readmeRows.find((m) => m[1] === variable.name);
    const cells = (row?.[2] ?? '').split('|').map((c) => c.trim());
    expect(/^yes/i.test((cells[cells.length - 1] ?? '').replace(/\*/g, '')), `${variable.name}: secret column`).toBe(isSecretVar(variable));
  }
});

Then('the README table default column agrees with the example for the settings the code gives a number to', () => {
  for (const name of ['SAS_LOGON_FAILURE_COOLDOWN_MIN', 'SAS_DESKTOP_TIMEOUT_MS', 'SAS_PREFLIGHT_TIMEOUT_MS', 'SAS_CLEANUP_TIMEOUT_MS', 'SAS_AUDIT_KEEP_RUNS', 'SAS_ASSERT_TIMEOUT_MS']) {
    const row = readmeRows.find((m) => m[1] === name);
    const shown = (blockOf(name).match(/# Default:\s+(\S+)/) ?? [])[1];
    expect(row?.[2], name).toContain(String(shown));
  }
});

Then('the README and guides say what the repo is for and not for: SAS Viya is out of scope and the order of preference is command line > COM > screens', () => {
  const readme = envRead('README.md');
  for (const needle of ['SAS Viya', 'Not for', 'referenced-automation-api', 'referenced-automation-ui', 'command line', 'COM', 'Screens', 'The order of preference', 'NOT VERIFIED']) expect(readme, needle).toContain(needle);
  expect(readme.indexOf('| 1 | **Command line**')).toBeLessThan(readme.indexOf('| 2 | **COM**'));
  expect(readme.indexOf('| 2 | **COM**')).toBeLessThan(readme.indexOf('| 3 | **Screens**'));
});

Then('the Windows first run guide is in PowerShell syntax and walks through every step', () => {
  const readme = envRead('README.md');
  const firstRun = envRead('docs/WINDOWS_FIRST_RUN.md');
  for (const [file, text] of Object.entries({ 'README.md': readme, 'docs/WINDOWS_FIRST_RUN.md': firstRun })) {
    for (const needle of [
      '.\\scripts\\setup.bat', '--local', '$env:', 'Remove-Item Env:', 'npm run build', 'npm run doctor', 'npm run inspect -- --app smc', 'npm run try:simulator', 'forward slashes',
      'Java Access Bridge', 'jabswitch -enable', 'restart', 'interactive', 'Copy-Item .env.local.example .env.qa.local', 'npx playwright test -g', 'show-report', 'features/real/conformance.feature',
      'npm run test:real-smoke', 'npm run test:conformance', 'npm run test:real-samples', 'SAS_REAL_TESTS', 'sas-environments.json', 'SAS_LOGON_FAILURE_COOLDOWN_MIN', 'NOT VERIFIED',
    ])
      expect(text, `${file}: ${needle}`).toContain(needle);
  }
  expect(readme).toContain('Windows first run');
});

Then('the troubleshooting tables carry the exact messages people saw', () => {
  const readme = envRead('README.md');
  const firstRun = envRead('docs/WINDOWS_FIRST_RUN.md');
  for (const message of ["'tsc' is not recognized", 'Cannot find module', 'Illegal characters in path', '*.tgz', 'No tests found', 'TS5108', 'moduleResolution', 'logon NOT attempted', 'LogonRejected', 'The SAS desktop programs run on Windows', 'pre-flight check(s) are red', 'outside-namespace', 'prod-read-only', 'unknown-environment'])
    expect(readme, `README.md: ${message}`).toContain(message);
  for (const message of ["'tsc' is not recognized", 'Cannot find module', 'Illegal characters in path', '*.tgz', 'No tests found', 'TS5108', 'moduleResolution', 'logon NOT attempted', 'rejected the logon'])
    expect(firstRun, `docs/WINDOWS_FIRST_RUN.md: ${message}`).toContain(message);
});

Then("the messages quoted for the framework's own errors are really what the code says", () => {
  const code = srcFiles.map(envRead).join('\n');
  for (const fragment of [
    'logon NOT attempted - it would have repeated a logon that',
    'REFUSED by safety policy rule',
    'pre-flight check(s) are red; no test was started',
    'The SAS desktop programs run on Windows: this test was skipped, not run',
    'asks for a profile but none is configured',
    'is not the bridge script this version of the framework ships',
    'workers with a real SAS desktop',
    'the desktop is locked or the session is disconnected',
    'On the screen now',
    'a Java window whose UI Automation tree is empty',
  ])
    expect(code, fragment).toContain(fragment);
});

Then('every setting the documents name is a documented one', () => {
  const docs = ['README.md', 'docs/ARCHITECTURE.md', 'docs/WINDOWS_FIRST_RUN.md', 'docs/SECURITY.md', 'docs/DESKTOP_SAS.md', 'examples/README.md', 'CONTRIBUTING.md', '.env.dev', '.env.qa', '.env.stage', '.env.simulator'].filter(envExists);
  const known = new Set([...exampleNames, ...SET_BY_THE_TOOLS, 'SAS_SMC_USER', 'SAS_SMC_PASSWORD', 'SAS_EG_USER', 'SAS_EG_PASSWORD', 'SAS_<APP>_USER', 'SAS_<APP>_PASSWORD', 'SAS_RUN_ID']);
  for (const file of docs) {
    const named = [...new Set([...envRead(file).matchAll(/\b(SAS_[A-Z0-9_<>]*[A-Z0-9>])\b/g)].map((m) => m[1] as string))];
    for (const name of named) expect(known.has(name), `${file} names ${name}, which is not documented in .env.example`).toBe(true);
  }
});

Then('every file a guide points at exists \\(links and `code` paths\\)', () => {
  for (const file of ['README.md', 'docs/ARCHITECTURE.md', 'docs/WINDOWS_FIRST_RUN.md', 'docs/adr/README.md', 'examples/README.md', 'CONTRIBUTING.md']) {
    const dir = path.dirname(file);
    for (const m of envRead(file).matchAll(/\]\(([^)#\s]+)(?:#[^)]*)?\)/g)) {
      const target = m[1] as string;
      if (/^(https?:|mailto:)/.test(target) || target.startsWith('../../..') || (file === 'README.md' && target.startsWith('../')) || target.startsWith('../referenced-')) continue; // sibling repos
      if (target.endsWith('RECORD_AND_PLAY.md') && !envExists('docs/RECORD_AND_PLAY.md')) continue; // written by the recorder's author (ADR 0002); a link to it is checked once it exists
      expect(fs.existsSync(path.join(envRoot, dir, target)), `${file} links to ${target}`).toBe(true);
    }
  }
  const generated = new Set(['docs/RECORD_AND_PLAY.md']); // written by the recorder's author; checked below when present
  for (const file of ['README.md', 'docs/ARCHITECTURE.md']) {
    for (const m of envRead(file).matchAll(/`((?:src|bridge|env|tests|features|examples|scripts|docs)\/[A-Za-z0-9_./-]+\.(?:ts|ps1|js|md|json|example|feature))`/g)) {
      const target = m[1] as string;
      if (generated.has(target)) continue;
      expect(envExists(target) || envExists(`${target}`.replace(/\.json$/, '.json.example')), `${file} names ${target}`).toBe(true);
    }
  }
});

Then('the architecture page maps every layer to folders that exist, and the ADR index lists both ADRs with their files', () => {
  const architecture = envRead('docs/ARCHITECTURE.md');
  for (const folder of ['src/core', 'src/process', 'src/desktop', 'src/fixtures', 'src/bdd', 'features', 'bridge']) {
    expect(architecture, folder).toContain(folder);
    expect(envExists(folder), folder).toBe(true);
  }
  const index = envRead('docs/adr/README.md');
  for (const adr of ['0001-sas-automation-architecture.md', '0002-record-and-play-for-sas-desktop-apps.md']) {
    expect(index, adr).toContain(adr);
    expect(envExists(`docs/adr/${adr}`), adr).toBe(true);
  }
  expect(architecture).toContain('SAS Viya is out of scope');
});

Then('the safety rules are in one README table, naming every rule of the policy that a test can meet', () => {
  const readme = envRead('README.md');
  const from = readme.indexOf('## Safety rules');
  const table = readme.slice(from, readme.indexOf('\n## ', from + 1)); // up to the next section, wherever it is
  for (const needle of ['unknown-environment', 'host-not-allowed', 'prod-read-only', 'prod-reads-disabled', 'outside-namespace', 'SAS_ALLOW_OUTSIDE_NAMESPACE_REASON', 'SAS_LOGON_FAILURE_COOLDOWN_MIN', 'One desktop, one worker', 'bridge script is verified']) expect(table, needle).toContain(needle);
});

Then('the CHANGELOG records it under Unreleased, flagged NOT VERIFIED', () => {
  const changelog = envRead('CHANGELOG.md');
  const from = changelog.indexOf('## Unreleased');
  const unreleased = changelog.slice(from, changelog.indexOf('\n## ', from + 1) === -1 ? undefined : changelog.indexOf('\n## ', from + 1));
  for (const needle of ['NOT VERIFIED', '### Added', 'desktopTest', 'guardAdapter', 'Pre-flight', 'SAS_EVIDENCE', 'registerDesktopSteps', 'try:simulator', 'test:conformance', '.env.example', 'tests/envDocs.spec.ts', 'sas-desktop-smoke', 'SAS Viya', 'Known issues'])
    expect(unreleased, needle).toContain(needle);
});

Then('the contributing guide states the rules of this repo', () => {
  const contributing = envRead('CONTRIBUTING.md');
  for (const needle of ['SAS Viya is out of scope', 'command line > COM > screens', 'policy gate', '.env.example', 'features/framework-compliance.feature', 'bridge:hash', 'NOT VERIFIED', 'automation-framework-audit']) expect(contributing, needle).toContain(needle);
});

Then('SECURITY.md covers every section a security reviewer looks for and names every rule of the safety policy', () => {
  const security = envRead('docs/SECURITY.md');
  for (const heading of ['Credentials', 'Lockout protection', 'Environment allow-list', 'Safety policy', 'Process hygiene', 'Audit log', 'Evidence hygiene', 'Supply chain', 'NOT VERIFIED']) expect(security, heading).toContain(heading);
  for (const rule of ['unknown-environment', 'invalid-operation', 'host-not-allowed', 'host-required', 'prod-read-only', 'prod-reads-disabled', 'target-required', 'invalid-target', 'outside-namespace', 'override-reason-missing'])
    expect(security, rule).toContain(rule);
});

Then('SECURITY.md says the command-line and COM routes come first and the UI layer exists only for GUI tests or tasks with no API', () => {
  const security = envRead('docs/SECURITY.md');
  expect(security).toMatch(/command-line and COM routes come first/i);
  expect(security).toMatch(/only for tests about the GUI itself or tasks with no API/);
});

const exampleFiles = envWalk('features', (f) => /^example_\d+_.*\.feature$/.test(path.basename(f)));

Then('there is one worked example per program, and the examples README explains each', () => {
  expect(exampleFiles.map((f) => path.basename(f))).toEqual(['example_01_management_console.feature', 'example_02_enterprise_guide_com.feature', 'example_03_enterprise_guide_screens.feature', 'example_04_safety_policy.feature']);
  const guide = envRead('examples/README.md');
  for (const file of exampleFiles) expect(guide, file).toContain(path.basename(file));
  for (const needle of ['npm run try:simulator', 'stand-in', 'SAS_ALLOW_OUTSIDE_NAMESPACE', 'NOT VERIFIED', '.env.example']) expect(guide, needle).toContain(needle);
});

Then('each worked example runs on the stand-in, is tagged, and names the settings it relies on in its header \\(every one documented\\)', () => {
  for (const file of exampleFiles) {
    const text = envRead(file);
    const header = text.slice(0, text.search(/^@/m));
    expect(header, `${file}: how to run it`).toContain('npm run try:simulator');
    expect(text, `${file}: tagged`).toMatch(/^@sas-desktop .*@example/m);
    expect(file, `${file} is in the folder of the stand-in project, not of the production or real ones`).toMatch(/^features[\\/][^\\/]+$/);
    const named = [...new Set([...header.matchAll(/\b(SAS_[A-Z0-9_]+)\b/g)].map((m) => m[1] as string))];
    expect(named.length, `${file}: names its settings`).toBeGreaterThanOrEqual(3);
    for (const name of named) expect(exampleNames.includes(name) || ['SAS_SMC_USER', 'SAS_SMC_PASSWORD', 'SAS_EG_USER', 'SAS_EG_PASSWORD'].includes(name), `${file} names ${name}, not documented in .env.example`).toBe(true);
  }
});

Then("the features' shared test forces the stand-in and says how to run against the real programs", () => {
  const support = envRead('features/steps/fixtures.ts');
  expect(support).toContain('desktopSimulator');
  expect(support).toContain('real programs');
  expect(support).toMatch(/await use\(true\)/);
});

Then('the pipeline has the family shape: build, test with the minimum-executed gate, security, audit, pages', () => {
  const ci = envRead('.gitlab-ci.yml');
  for (const needle of ['build:', 'test:', 'security:', 'audit:', 'pages:', 'npm run typecheck', 'npm run lint', 'bridge:hash:check', 'npm run test:ci', 'SAS_DESKTOP_SIMULATOR=true npm run test:real-smoke', 'automation-scan-secrets']) expect(ci, needle).toContain(needle);
});

Then('the pipeline Windows-runner templates are manual, may fail, have a placeholder runner tag and are labelled NOT VERIFIED', () => {
  const ci = envRead('.gitlab-ci.yml');
  for (const job of ['sas-desktop-conformance', 'sas-desktop-smoke']) {
    const start = ci.indexOf(`\n${job}:`);
    expect(start, job).toBeGreaterThan(0);
    const body = ci.slice(start, ci.indexOf('\n\n', ci.indexOf('script:', start)));
    expect(body, `${job}: manual`).toContain('when: manual');
    expect(body, `${job}: may fail`).toContain('allow_failure: true');
    expect(body, `${job}: placeholder tag`).toContain('PLACEHOLDER');
    expect(body, `${job}: runs the doctor`).toContain('npm run doctor');
  }
  expect(ci).toContain('NOT VERIFIED');
  expect(ci).toContain('npm run test:conformance');
  expect(ci).toContain('npm run test:real-smoke');
});

Then('every npm script the pipeline and the guides use exists in package.json', () => {
  const scripts = Object.keys((JSON.parse(envRead('package.json')) as { scripts: Record<string, string> }).scripts);
  const used = new Set<string>();
  for (const file of ['.gitlab-ci.yml', 'README.md', 'CONTRIBUTING.md', 'docs/WINDOWS_FIRST_RUN.md', 'examples/README.md'])
    for (const m of envRead(file).matchAll(/npm run ([a-z][a-z:-]*)/g)) used.add(m[1] as string);
  for (const script of used) expect(scripts, `npm run ${script}`).toContain(script);
  expect(used.size).toBeGreaterThan(10);
});

// ---- envDocs negative controls: the scanner can fail (made-up sources) ----

Then('the env scanner finds each way the code reads a variable \\(negative control\\)', () => {
  const source = `
      env.get('A_ONE'); loadEnv().getOptional("B_TWO"); env.getBoolean('C_THREE', false); env.getInt('D_FOUR', 1); env.getList('E_FIVE');
      process.env.F_SIX; process.env['G_SEVEN']; const general = { user: 'SAS_H_EIGHT' }; env.envName; baseUrlKey: 'L_TWELVE';
      const prefix = \`SAS_\${application.toUpperCase()}\`; const code = 'BRIDGE_EXITED'; const j = 'BRIDGE_JUNK';
      env.get('lower_case'); env.get(variable); const text = 'M_NOT_READ'; const sentence = 'SAS_SMC_PATH is not set';`;
  expect(namesRead(source).sort()).toEqual(['A_ONE', 'B_TWO', 'BRIDGE_JUNK', 'C_THREE', 'D_FOUR', 'E_FIVE', 'ENV', 'F_SIX', 'G_SEVEN', 'L_TWELVE', 'SAS_<APP>_PASSWORD', 'SAS_<APP>_USER', 'SAS_H_EIGHT'].sort());
});

Then('the env drift check reports a missing variable and an unused one \\(negative control\\)', () => {
  const result = drift({ readByCode: ['SAS_USER', 'SAS_NEW_SETTING', 'CI'], listed: ['SAS_USER', 'SAS_OLD_SETTING', 'LOG_LEVEL'], readAnywhere: ['SAS_USER', 'SAS_NEW_SETTING'], passThrough: ['LOG_LEVEL'], ignore: ['CI'] });
  expect(result).toEqual({ missing: ['SAS_NEW_SETTING'], unused: ['SAS_OLD_SETTING'] });
  expect(drift({ readByCode: ['SAS_USER'], listed: ['SAS_USER'], readAnywhere: ['SAS_USER'], passThrough: [] })).toEqual({ missing: [], unused: [] });
});

Then('the env example parser takes active and commented variables, with the comment block above each, and ignores prose \\(negative control\\)', () => {
  const text = ['# Quoting: write NAME="x" in quotes', '', '# What:     one', '# Secret:   NO', 'A_ONE=1', '', '# What:     two', '# SAS_<APP>_USER=', '#   not_a=variable', '#           powershell = a value line', 'B_TWO='].join('\n');
  const result = listed(text);
  expect(result.map((v) => v.name)).toEqual(['A_ONE', 'SAS_<APP>_USER', 'B_TWO']);
  expect(result[0]?.block).toEqual(['# What:     one', '# Secret:   NO']);
  expect(result[1]?.block).toEqual(['# What:     two']);
  expect(result[2]?.block).toEqual(['#   not_a=variable', '#           powershell = a value line']);
});

Then('the README table row pattern takes names with placeholders and ignores other tables \\(negative control\\)', () => {
  const rows = [...'| `SAS_<APP>_USER` | x | y | z | no |\n| Name | Purpose |\n| `lower` | x |\n| `ENV` | a | b | c | no |'.matchAll(/^\|\s*`([A-Z][A-Z0-9_<>]*)`\s*\|(.*)\|\s*$/gm)].map((m) => m[1]);
  expect(rows).toEqual(['SAS_<APP>_USER', 'ENV']);
});

// ============================================================================================================
// tests/optInForRealTests.spec.ts - the tests of the real SAS programs are opt-in
// ============================================================================================================

Then('without the opt-in and without the stand-in the real tests are skipped, and the reason says how to run them', () => {
  for (const realTests of [undefined, '', 'false', '0', 'no']) expect(realTestsSkipReason({ realTests, simulated: false }), String(realTests)).toBe(REAL_TESTS_OPT_IN);
  expect(REAL_TESTS_OPT_IN).toContain('npm run test:conformance');
  expect(REAL_TESTS_OPT_IN).toContain('npm run test:real-samples');
  expect(REAL_TESTS_OPT_IN).toContain('npm run test:real-smoke');
});

Then('SAS_REAL_TESTS=true \\(1, yes\\) runs the real tests; so does the stand-in desktop', () => {
  for (const realTests of ['true', 'TRUE', '1', 'yes', ' true ']) expect(realTestsSkipReason({ realTests, simulated: false }), realTests).toBeUndefined();
  expect(realTestsSkipReason({ realTests: undefined, simulated: true })).toBeUndefined();
});

Then('every spec file under tests\\/real asks the opt-in first', () => {
  const dir = path.join(__dirname, '..', '..', 'tests', 'real');
  // ADAPTED: the only spec that lived here (conformance) is now features/real/conformance.feature, guarded
  // by the automatic fixture checked in the next scenario. Any spec file that (re)appears here must still
  // ask the opt-in first, exactly as the old test demanded of every file present.
  const specs = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith('.spec.ts')) : [];
  for (const file of specs) {
    const text = fs.readFileSync(path.join(dir, file), 'utf8');
    expect(text, `${file} must call realTestsSkipReason and test.skip before its tests`).toMatch(/realTestsSkipReason\([^)]*\)[\s\S]*test\.skip\(skipReason !== undefined/);
  }
  expect(fs.existsSync(path.join(__dirname, '..', '..', 'features', 'real', 'conformance.feature'))).toBe(true);
});

Then("every scenario of features\\/real asks the opt-in first: the guard is an automatic fixture of that folder's own test", () => {
  const root = path.join(__dirname, '..', '..');
  const fixtures = fs.readFileSync(path.join(root, 'features', 'real', 'steps', 'fixtures.ts'), 'utf8');
  // realTestsSkipReason decides, an AUTOMATIC fixture applies it to every scenario, and the desktop gate waits for it (so the opt-in is the reason shown)
  expect(fixtures).toMatch(/realOptIn: \[[\s\S]*realTestsSkipReason\([^)]*\)[\s\S]*testInfo\.skip\(skipReason !== undefined[\s\S]*\{ auto: true \}/);
  expect(fixtures).toMatch(/desktopGate: \[\s*async \(\{ realOptIn,/);
  const steps = fs.readFileSync(path.join(root, 'features', 'real', 'steps', 'steps.ts'), 'utf8');
  expect(steps, "the steps of features/real are registered on that folder's own test").toContain("from './fixtures'");
  // the feature files of the real folder are generated into the project that uses that test, and into no other
  const config = fs.readFileSync(path.join(root, 'playwright.config.ts'), 'utf8');
  expect(config).toMatch(/features: 'features\/real\/\*\.feature',\s*steps: 'features\/real\/steps\/\*\.ts'/);
  // and no feature of another folder carries a real-program tag, which would run it without the guard
  for (const folder of ['features', path.join('features', 'production')])
    for (const file of fs.readdirSync(path.join(root, folder)).filter((f) => f.endsWith('.feature')))
      expect(fs.readFileSync(path.join(root, folder, file), 'utf8'), `${folder}/${file} must not carry a @real-* tag`).not.toMatch(/^\s*@.*@real-/m);
  const real = fs.readdirSync(path.join(root, 'features', 'real')).filter((f) => f.endsWith('.feature'));
  expect(real.length).toBeGreaterThan(0);
});

Then('the npm scripts that run the real tests go through the launcher that sets SAS_REAL_TESTS, the same way on every shell', () => {
  const root = path.join(__dirname, '..', '..');
  const scripts = (JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')) as { scripts: Record<string, string> }).scripts;
  expect(scripts['test:conformance']).toBe('node scripts/run-real.js @real-conformance');
  expect(scripts['test:real-smoke']).toBe('node scripts/run-real.js @real-smoke');
  expect(scripts['test:real-samples']).toBe('node scripts/run-real.js @real-sample');
  const launcher = fs.readFileSync(path.join(root, 'scripts', 'run-real.js'), 'utf8');
  expect(launcher).toContain("SAS_REAL_TESTS: 'true'");
  // a launcher pointed at a folder that moved finds no tests: every tag it takes must be on a feature of the project it runs
  expect(launcher).toContain("'--project=bdd-real'");
  const tags = /const TAGS = \[([^\]]+)\]/.exec(launcher)?.[1]?.match(/@[\w-]+/g) ?? [];
  expect(tags).toEqual(['@real-conformance', '@real-smoke', '@real-sample']);
  const realDir = path.join(root, 'features', 'real');
  const features = fs.readdirSync(realDir).filter((f) => f.endsWith('.feature')).map((f) => fs.readFileSync(path.join(realDir, f), 'utf8'));
  for (const tag of tags) expect(features.some((text) => new RegExp(`${tag}(?![\\w-])`).test(text)), `a feature in features/real is tagged ${tag}`).toBe(true);
  expect(launcher).not.toMatch(/shell:\s*true/);
});

Then('the real-tests launcher refuses anything but the allowed tags, with the usage', () => {
  const run = spawnSync(process.execPath, [path.join(__dirname, '..', '..', 'scripts', 'run-real.js'), '@something-else'], { encoding: 'utf8' });
  expect(run.status).toBe(2);
  expect(run.stderr).toContain('usage: node scripts/run-real.js @real-conformance | @real-smoke');
});

// ============================================================================================================
// tests/portability.spec.ts - the portability rules of docs/PLATFORMS.md, checked on src/
// ============================================================================================================

const PORTABILITY_RULES: { name: string; pattern: RegExp; why: string }[] = [
  { name: 'a shell', pattern: /\bshell\s*:\s*true\b/, why: 'a shell string is an injection risk and differs between cmd, PowerShell and sh: pass an argument array' },
  { name: 'child_process.exec / execSync', pattern: /(?<![.\w])(?:exec|execSync)\s*\(/, why: 'exec runs a shell: use spawn with an argument array (the process driver)' },
  { name: 'a hard-coded /tmp', pattern: /['"`]\/tmp\b/, why: 'use os.tmpdir()' },
  { name: 'a hard-coded shell path', pattern: /['"`]\/bin\/(?:ba|z)?sh\b/, why: 'there is no /bin/sh on Windows: do not depend on a shell' },
  { name: 'the home folder from the environment', pattern: /process\.env\.(?:HOME|USERPROFILE|HOMEPATH)\b/, why: 'use os.homedir()' },
  { name: 'a Unix command by name', pattern: /spawn(?:Sync)?\(\s*['"`](?:rm|ls|cp|mv|cat|grep|sh|bash|kill|ps)['"`]/, why: 'these do not exist on Windows: use fs, or the process driver' },
];

/** file (relative to the repo, forward slashes) -> rule name -> the reason it is acceptable there. */
const PORTABILITY_ALLOWED: Record<string, Record<string, string>> = {};

function portabilitySources(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? portabilitySources(path.join(dir, e.name)) : /\.(ts|js)$/.test(e.name) && !e.name.endsWith('.d.ts') ? [path.join(dir, e.name)] : []));
}

/** The rules a text breaks (comments are not code: a rule may be explained in one). */
function portabilityViolations(text: string): string[] {
  const code = text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  return PORTABILITY_RULES.filter((rule) => rule.pattern.test(code)).map((rule) => rule.name);
}

Then('the portability checker finds what it is meant to find \\(a check that finds nothing would pass everything\\)', () => {
  expect(portabilityViolations("spawn('x', [], { shell: true })")).toEqual(['a shell']);
  expect(portabilityViolations("execSync('dir')")).toEqual(['child_process.exec / execSync']);
  expect(portabilityViolations('const re = /a/.exec(text); fs.exec(1)')).toEqual([]);
  expect(portabilityViolations("const dir = '/tmp/x';")).toEqual(['a hard-coded /tmp']);
  expect(portabilityViolations("spawn('/bin/sh', ['-c', 'ls'])")).toEqual(['a hard-coded shell path']);
  expect(portabilityViolations('const home = process.env.HOME;')).toEqual(['the home folder from the environment']);
  expect(portabilityViolations("spawnSync('rm', ['-rf', dir])")).toEqual(['a Unix command by name']);
  expect(portabilityViolations('// shell: true is refused here\n/* execSync( */ const ok = 1;')).toEqual([]);
});

Then('src\\/ breaks none of the portability rules \\(an exception is listed with its reason\\)', () => {
  const root = path.resolve(__dirname, '..', '..');
  const files = portabilitySources(path.join(root, 'src'));
  expect(files.length).toBeGreaterThan(40);
  const found: string[] = [];
  for (const file of files) {
    const relative = path.relative(root, file).replace(/\\/g, '/');
    for (const rule of portabilityViolations(fs.readFileSync(file, 'utf8'))) {
      if (PORTABILITY_ALLOWED[relative]?.[rule]) continue;
      found.push(`${relative}: ${rule} - ${PORTABILITY_RULES.find((r) => r.name === rule)?.why}`);
    }
  }
  expect(found, found.join('\n')).toEqual([]);
});

Then('every portability exception names a rule that exists and gives a reason', () => {
  const names = new Set(PORTABILITY_RULES.map((r) => r.name));
  for (const [file, rules] of Object.entries(PORTABILITY_ALLOWED))
    for (const [rule, reason] of Object.entries(rules)) {
      expect(names.has(rule), `${file}: unknown rule "${rule}"`).toBe(true);
      expect(reason.trim().length, `${file}: "${rule}" needs a reason`).toBeGreaterThan(10);
    }
});

// ============================================================================================================
// tests/recorder/docs.spec.ts - docs/RECORD_AND_PLAY.md and the hygiene of what the recorder owns
// ============================================================================================================

// built from pieces so that this file does not contain the words itself
const KEPT_OUT = new RegExp(['cla' + 'ude', 'anthro' + 'pic', 'ai-gener' + 'ated'].join('|'), 'i');
const recorderDocs = fs.readFileSync(path.join(repoRoot, 'docs', 'RECORD_AND_PLAY.md'), 'utf8');
const allFilesUnder = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? allFilesUnder(path.join(dir, e.name)) : [path.join(dir, e.name)]));

Then('RECORD_AND_PLAY.md says what it must: the three workflows, NOT VERIFIED, passwords, both programs, troubleshooting, and protocol capture PLANNED', () => {
  for (const needle of [
    'NOT VERIFIED',
    'Workflow 1: record, convert, run',
    'Workflow 2: import a schedule script',
    'Workflow 3: protocol-level capture (PLANNED, NOT IMPLEMENTED)',
    'Nothing in this section exists yet',
    'App.OMI',
    'Audit.Meta.Updates',
    'JNLLINEMAX',
    'server administrator',
    'non-production',
    'Passwords and other secrets',
    'nothing typed into a password field was kept',
    'Java Access Bridge',
    'Management Console and Enterprise Guide are not the same',
    'Review what was generated',
    'Troubleshooting',
    'sas-desktop-record',
    'sas-desktop-to-playwright',
    'sas-eg-import-script',
    'node dist/recorder/cli/record.js',
    'npx sas-desktop-record',
    'npm run record --',
    'TODO(manual, event N)',
    'What is assumed about Windows',
    'ASSUMED, not checked',
  ]) {
    expect(recorderDocs, needle).toContain(needle);
  }
});

Then('RECORD_AND_PLAY.md is honest about workflow 3: it is not claimed anywhere to be available', () => {
  const section = recorderDocs.slice(recorderDocs.indexOf('## Workflow 3'), recorderDocs.indexOf('## How the recorder works'));
  expect(section).toMatch(/NOT IMPLEMENTED|does not exist|not written/);
  expect(section).toContain('MetadataAdmin` is not written');
  expect(section).not.toMatch(/npx sas-metadata-capture|node dist\/[^\s]*metadataCapture/);
  expect(recorderDocs).not.toMatch(/sas-metadata-capture start.*implemented/);
});

Then('every command-line option of the three recorder commands is documented, and the docs name no option the commands do not have', () => {
  const usage = `${RECORD_USAGE}\n${CONVERT_USAGE}\n${IMPORT_USAGE}`;
  const flags = (text: string) => new Set([...text.matchAll(/(?<![\w-])(--[a-z][a-z-]+)/g)].map((m) => m[1] as string));
  const real = flags(usage);
  const documented = flags(recorderDocs);
  // Playwright's own options and the environment-variable example appear in commands
  const foreign = new Set(['--workers', '--grep', '--min', '--help', '--project']);
  expect([...real].filter((f) => !documented.has(f) && f !== '--help').sort(), 'in the usage text but not in the docs').toEqual([]);
  expect([...documented].filter((f) => !real.has(f) && !foreign.has(f)).sort(), 'in the docs but not in the usage text').toEqual([]);
});

Then('every file RECORD_AND_PLAY.md points at exists, and Playwright test paths use forward slashes', () => {
  for (const m of recorderDocs.matchAll(/`((?:src|bridge|docs|tests|examples|scripts)\/[A-Za-z0-9_./-]+\.(?:ts|ps1|js|md|json))`/g)) expect(fs.existsSync(path.join(repoRoot, m[1] as string)), m[1]).toBe(true);
  for (const m of recorderDocs.matchAll(/\]\((\.\.?\/[A-Za-z0-9_./-]+(?:\.md|\.json)?)\)/g)) expect(fs.existsSync(path.resolve(repoRoot, 'docs', m[1] as string)), m[1]).toBe(true);
  for (const line of recorderDocs.split('\n').filter((l) => /playwright test /.test(l))) expect(line, line).not.toMatch(/playwright test [^\n]*\\[A-Za-z]/);
  for (const m of recorderDocs.matchAll(/playwright test ([^\s`]+)/g)) expect(m[1], m[0]).not.toContain('\\');
});

Then('the recorder commands the docs show are the ones wired in this repository', () => {
  for (const file of ['record', 'convert', 'importScript']) {
    expect(recorderDocs).toContain(`dist/recorder/cli/${file}.js`);
    expect(fs.existsSync(path.join(repoRoot, 'src', 'recorder', 'cli', `${file}.ts`))).toBe(true);
    expect(fs.readFileSync(path.join(repoRoot, 'src', 'recorder', 'cli', `${file}.ts`), 'utf8').startsWith('#!/usr/bin/env node')).toBe(true);
  }
});

const recorderOwned = [
  ...allFilesUnder(path.join(repoRoot, 'src', 'recorder')),
  ...allFilesUnder(path.join(repoRoot, 'tests', 'recorder')),
  path.join(repoRoot, 'docs', 'RECORD_AND_PLAY.md'),
  path.join(repoRoot, 'src', 'desktop', 'recording.ts'),
  ...allFilesUnder(path.join(repoRoot, 'features', 'generated')),
  ...allFilesUnder(path.join(repoRoot, 'examples')).filter((f) => f.endsWith('.sasrec.json')),
].filter((f) => !f.includes('__virtual__') && !f.includes(`${path.sep}.`));

Then('no recorder-owned source mentions the words the project keeps out of files, and none holds a password literal', () => {
  expect(recorderOwned.length).toBeGreaterThan(30);
  for (const file of recorderOwned) {
    const text = fs.readFileSync(file, 'utf8');
    expect(text, file).not.toMatch(KEPT_OUT);
    expect(text, file).not.toMatch(/(?<!['"\w])password\s*[:=]\s*'(?!\$\{)(?![A-Z][A-Z0-9_]+')[^'\n]{3,}'/i); // (the NAME of an environment variable, or a template reference, is not a password)
  }
});

Then('no committed recorder-generated test has a sleep or a fixed wait', () => {
  // Phase 2b: the generated output is now the features under features/generated (the converter emits .feature, not specs).
  for (const file of recorderOwned.filter((f) => /features[/\\]generated/.test(f) && f.endsWith('.feature'))) expect(fs.readFileSync(file, 'utf8'), file).not.toMatch(/waitForTimeout|networkidle|Thread\.Sleep|Start-Sleep/);
});

// ============================================================================================================
// tests/recorder/envDocs.spec.ts - .env.example section RECORDER documents every recorder setting
// ============================================================================================================

const recorderRead = (file: string) => fs.readFileSync(path.join(repoRoot, file), 'utf8');

/** The recorder's settings are documented in section "RECORDER" of .env.example; everything else documented there is "elsewhere". */
function envSections(text: string): string[] {
  return text.split(/^# -{20,}\n(?=# \d+\. )/m);
}
const mergedSections = envSections(recorderRead('.env.example'));
const mergedRecorder = mergedSections.find((s) => /^# \d+\. RECORDER/.test(s)) as string;
const recorderExample = mergedRecorder;
const otherSections = mergedSections.filter((s) => s !== mergedRecorder).join('\n');

function recorderSources(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? recorderSources(path.join(dir, e.name)) : e.name.endsWith('.ts') ? [path.join(dir, e.name)] : []));
}
const recorderFiles = recorderSources(path.join(repoRoot, 'src', 'recorder'));

/** The keys the code asks the shared config for: `.get('KEY'...)`, `.getInt`, ... in src/recorder. */
const readByRecorderConfig = (): Set<string> =>
  new Set(recorderFiles.flatMap((f) => [...fs.readFileSync(f, 'utf8').matchAll(/\.(?:get|getOptional|getInt|getBoolean|getList|has)\(\s*'([A-Z][A-Z0-9_]+)'/g)].map((m) => m[1] as string)));

/** Every SAS_* name written in the code that is not a setting of the recorder: what converted tests read. */
const emittedByRecorder = (): Set<string> =>
  new Set(
    recorderFiles
      .filter((f) => !f.endsWith(path.join('recorder', 'config.ts')))
      .flatMap((f) => [...fs.readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').matchAll(/'(SAS_[A-Z0-9_]+)'/g)].map((m) => m[1] as string)),
  );

function recorderDocumented(text: string): Array<{ key: string; block: string[]; active: boolean; value: string }> {
  const lines = text.split('\n');
  const out: Array<{ key: string; block: string[]; active: boolean; value: string }> = [];
  let block: string[] = [];
  for (const line of lines) {
    const assignment = /^(#?)\s?(SAS_[A-Z0-9_]+)=(.*)$/.exec(line);
    if (assignment && !/^#\s+(What|Values|Default|Required|Secret|Example|Find it):/.test(line)) {
      out.push({ key: assignment[2] as string, block, active: assignment[1] === '', value: (assignment[3] as string).trim() });
      block = [];
    } else if (line.startsWith('#') && !/^#\s*[-=]{5,}/.test(line)) block.push(line);
    else block = [];
  }
  return out;
}

const recorderListed = recorderDocumented(recorderExample);
const recorderNames = new Set(recorderListed.map((d) => d.key));

Then('the RECORDER section documents every key the recorder reads, and every variable a converted test reads', () => {
  const settings = readByRecorderConfig();
  expect([...settings].filter((k) => !recorderNames.has(k)).sort(), 'read by the code but not documented').toEqual([]);
  const converted = [...emittedByRecorder()].filter((k) => !settings.has(k));
  const elsewhere = new Set(recorderDocumented(otherSections).map((d) => d.key));
  const missing = converted.filter((k) => !recorderNames.has(k) && !elsewhere.has(k));
  expect(missing.sort(), 'written into converted tests but documented nowhere').toEqual([]);
  expect(settings.size).toBe(6);
  expect(Object.values(SECRET_ENV_VAR).filter((k) => k !== 'SAS_PASSWORD').every((k) => recorderNames.has(k))).toBe(true);
});

Then('the RECORDER section lists nothing that nothing reads or writes, and repeats nothing another section documents', () => {
  const known = new Set([...readByRecorderConfig(), ...emittedByRecorder()]);
  expect([...recorderNames].filter((k) => !known.has(k)).sort(), 'documented but read by nothing').toEqual([]);
  const elsewhere = new Set(recorderDocumented(otherSections).map((d) => d.key));
  expect([...recorderNames].filter((k) => elsewhere.has(k)).sort(), 'documented twice').toEqual([]);
});

Then('every RECORDER variable has the comment lines the family format asks for, directly above it, in order; Secret is NO or YES', () => {
  expect(recorderListed.length).toBeGreaterThanOrEqual(11);
  for (const { key, block } of recorderListed) {
    const labels = block.map((l) => /^#\s+(What|Values|Default|Required|Secret|Example|Find it):/.exec(l)?.[1]).filter(Boolean);
    expect(labels.slice(0, 5), key).toEqual(['What', 'Values', 'Default', 'Required', 'Secret']);
    expect(['Example', 'Find it'], key).toContain(labels[5]);
    expect(labels, key).toHaveLength(6);
    expect(block.find((l) => /^#\s+Secret:/.test(l)), key).toMatch(/Secret:\s+(NO|YES)\b/);
    const example_ = block.find((l) => /^#\s+Example:/.test(l));
    if (example_) expect(example_.replace(/^#\s+Example:\s+/, '').startsWith(`${key}=`), `${key}: the Example line is a value that can be pasted`).toBe(true);
  }
});

Then('RECORDER optional variables are commented out and none is active with an empty value; secrets are shipped empty', () => {
  expect(recorderListed.filter((d) => d.active)).toEqual([]);
  for (const line of recorderExample.split('\n').filter((l) => /^SAS_[A-Z0-9_]+=/.test(l))) expect(line, line).not.toMatch(/=\s*$/);
  const secrets = recorderListed.filter((d) => d.block.some((l) => /^#\s+Secret:\s+YES/.test(l)));
  expect(secrets.map((s) => s.key).sort()).toEqual(['SAS_API_KEY', 'SAS_OTP', 'SAS_PIN', 'SAS_SECRET', 'SAS_TOKEN']);
  for (const s of secrets) expect(s.value, `${s.key} is shipped empty`).toBe('');
  expect(recorderListed.filter((d) => !secrets.includes(d)).map((d) => d.key).sort(), 'everything else is a plain setting of the recorder').toEqual(['SAS_RECORDER_DIR', 'SAS_RECORDER_MAX_QUEUE', 'SAS_RECORDER_MODE', 'SAS_RECORDER_POLL_MS', 'SAS_RECORDER_SECRET_PATTERNS', 'SAS_RECORDER_STOP_KEY']);
});

Then('the RECORDER section says that nothing secret is recorded', () => {
  expect(recorderExample).toContain('A recording NEVER contains a password');
});

Then('no file of src\\/recorder touches process.env; config.ts is the only one that asks for a setting by name', () => {
  for (const file of recorderFiles) expect(fs.readFileSync(file, 'utf8'), file).not.toMatch(/process\.env\b/);
  const askers = recorderFiles.filter((f) => /\.(?:get|getOptional|getInt|getBoolean|getList)\(\s*'SAS_RECORDER_/.test(fs.readFileSync(f, 'utf8')));
  expect(askers.map((f) => path.relative(repoRoot, f))).toEqual(['src/recorder/config.ts']);
});

const makeRecorderConfig = (values: Record<string, string> = {}) => recorderConfig(new ConfigReader({ ENV: 'qa', ...values }));

Then('recorderConfig defaults are the shipped constants', () => {
  expect(makeRecorderConfig()).toEqual({ dir: DEFAULT_RECORDER_DIR, stopKey: 'Ctrl+Alt+Q', pollMs: 200, maxQueue: 5000, mode: 'full', secretPatterns: [] });
  expect(DEFAULT_STOP_KEY).toBe('Ctrl+Alt+Q');
  expect(DEFAULT_POLL_MS).toBe(200);
});

Then('recorderConfig values are read and normalised', () => {
  expect(makeRecorderConfig({ SAS_RECORDER_DIR: 'rec', SAS_RECORDER_STOP_KEY: 'ctrl+shift+f12', SAS_RECORDER_POLL_MS: '50', SAS_RECORDER_MAX_QUEUE: '1000', SAS_RECORDER_MODE: 'UIA', SAS_RECORDER_SECRET_PATTERNS: 'account code, ^cvv$' })).toEqual({
    dir: 'rec',
    stopKey: 'Ctrl+Shift+F12',
    pollMs: 50,
    maxQueue: 1000,
    mode: 'uia',
    secretPatterns: ['account code', '^cvv$'],
  });
});

Then('a wrong recorderConfig value is refused with the name of the variable and what is valid', () => {
  expect(() => makeRecorderConfig({ SAS_RECORDER_STOP_KEY: 'Hyper+Q' })).toThrow(/SAS_RECORDER_STOP_KEY must be a key chord such as Ctrl\+Alt\+Q \(found "Hyper\+Q"\)/);
  expect(() => makeRecorderConfig({ SAS_RECORDER_STOP_KEY: 'Ctrl+Alt+Home' })).toThrow(/SAS_RECORDER_STOP_KEY/);
  expect(() => makeRecorderConfig({ SAS_RECORDER_POLL_MS: '5' })).toThrow(/SAS_RECORDER_POLL_MS must be between 20 and 5000 milliseconds \(found 5\)/);
  expect(() => makeRecorderConfig({ SAS_RECORDER_MAX_QUEUE: '10' })).toThrow(/SAS_RECORDER_MAX_QUEUE must be between 100 and 200000/);
  expect(() => makeRecorderConfig({ SAS_RECORDER_MODE: 'hooks' })).toThrow(/SAS_RECORDER_MODE must be one of "full", "uia" \(found "hooks"\)/);
  expect(() => makeRecorderConfig({ SAS_RECORDER_SECRET_PATTERNS: 'ok,(' })).toThrow(/SAS_RECORDER_SECRET_PATTERNS entry "\(" is not a valid regular expression/);
});

// ============================================================================================================
// tests/scripts.spec.ts - the minimum-executed gate and the simulator runner
// (No assertion in the old spec named the gate's literal minimum; the gate values it exercised were
//  passed as --min arguments / the MIN_EXECUTED env var, and are kept exactly as they were.)
// ============================================================================================================

const scriptsRoot = path.resolve(__dirname, '..', '..');

function runScript(script: string, args: string[], env: Record<string, string> = {}) {
  const result = spawnSync(process.execPath, [path.join(scriptsRoot, 'scripts', script), ...args], { encoding: 'utf8', cwd: scriptsRoot, env: { ...process.env, LOG_TO_FILE: 'false', ...env } });
  return { status: result.status, out: result.stdout, err: result.stderr };
}

type ScriptOutcome = 'expected' | 'unexpected' | 'flaky' | 'skipped';
function scriptReport(outcomes: Array<{ status: ScriptOutcome; skip?: string }>): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sas-min-'));
  const file = path.join(dir, 'results.json');
  const specs = outcomes.map((o, i) => ({
    title: `t${i}`,
    tests: [{ status: o.status, annotations: o.skip ? [{ type: 'skip', description: o.skip }] : [], results: [{ status: o.status === 'skipped' ? 'skipped' : o.status === 'unexpected' ? 'failed' : 'passed' }] }],
  }));
  fs.writeFileSync(file, JSON.stringify({ suites: [{ title: 'a.spec.ts', specs: specs.slice(0, 2), suites: [{ title: 'nested', specs: specs.slice(2) }] }] }));
  return file;
}

Then('min-executed: enough tests executed gives exit 0, with the counts', () => {
  const input = scriptReport([{ status: 'expected' }, { status: 'expected' }, { status: 'flaky' }]);
  const r = runScript('min-executed.js', ['--min', '3', '--input', input]);
  expect(r.status).toBe(0);
  expect(r.out).toContain('3 executed, 0 skipped, 0 failed');
});

Then('min-executed: too few executed gives exit 1, and the skip reasons are printed with their counts', () => {
  const input = scriptReport([{ status: 'skipped', skip: 'The SAS desktop programs run on Windows' }, { status: 'skipped', skip: 'The SAS desktop programs run on Windows' }, { status: 'expected' }]);
  const r = runScript('min-executed.js', ['--min', '2', '--input', input]);
  expect(r.status).toBe(1);
  expect(r.out).toContain('skipped 2x: The SAS desktop programs run on Windows');
  expect(r.err).toContain('only 1 test(s) executed, expected at least 2');
});

Then('min-executed: a failed test fails the gate whatever the count; a skip with no reason says so', () => {
  const failed = runScript('min-executed.js', ['--min', '1', '--input', scriptReport([{ status: 'expected' }, { status: 'unexpected' }])]);
  expect(failed.status).toBe(1);
  expect(failed.out).toContain('1 failed');
  const noReason = runScript('min-executed.js', ['--min', '1', '--input', scriptReport([{ status: 'expected' }, { status: 'skipped' }])]);
  expect(noReason.status).toBe(0);
  expect(noReason.out).toContain('skipped 1x: no reason given');
});

Then('min-executed: no readable report is exit 2, and MIN_EXECUTED is the default for --min', () => {
  const missing = runScript('min-executed.js', ['--input', path.join(os.tmpdir(), 'sas-no-such-report.json')]);
  expect(missing.status).toBe(2);
  expect(missing.err).toContain('no readable report');
  const input = scriptReport([{ status: 'expected' }]);
  expect(runScript('min-executed.js', ['--input', input], { MIN_EXECUTED: '1' }).status).toBe(0);
  expect(runScript('min-executed.js', ['--input', input], { MIN_EXECUTED: '5' }).status).toBe(1);
});

Then('try-simulator prints what each worked example does BEFORE it runs, with the settings it explains', () => {
  const r = runScript('try-simulator.js', ['--list']); // Playwright's --list: shows the tests without running them
  expect(r.status).toBe(0);
  for (const needle of ['example_01_management_console.feature', 'example_02_enterprise_guide_com.feature', 'example_03_enterprise_guide_screens.feature', 'example_04_safety_policy.feature', 'EXAMPLE 2 - SAS Enterprise Guide by COM', 'settings it explains:', 'SAS_EG_PROGID', 'SAS_DESKTOP_SIMULATOR'])
    expect(r.out, needle).toContain(needle);
  expect(r.out.indexOf('EXAMPLE 1')).toBeLessThan(r.out.indexOf('Listing tests'));
  expect(r.out).not.toMatch(/\d+ passed/);
});

Then('try-simulator: a bare word filters the examples by file name instead of running more than them', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- a plain CommonJS script, loaded at run time
  const { testTargets, describeExamples } = require(path.join(scriptsRoot, 'scripts', 'try-simulator.js')) as { testTargets(argv: string[]): string[]; describeExamples(dir: string): Array<{ name: string; title: string; settings: string[] }> };
  expect(testTargets([])).toEqual([]); // the @example tag selects them all
  expect(testTargets(['02_', '--workers=1'])).toEqual(['example_02_']);
  expect(testTargets(['example_04_safety_policy'])).toEqual(['example_04_safety_policy']);
  expect(describeExamples(path.join(scriptsRoot, 'features')).map((e) => e.name)).toHaveLength(4);
  expect(describeExamples(path.join(scriptsRoot, 'features')).every((e) => e.title.startsWith('EXAMPLE ') && e.settings.length >= 3)).toBe(true);
});

Then('playwright.config.ts shares one run id with every worker, defines the bdd projects and sets one worker where a real desktop is in reach', () => {
  const config = fs.readFileSync(path.join(scriptsRoot, 'playwright.config.ts'), 'utf8');
  expect(config).toContain('initRunContext()');
  expect(config).toContain("name: 'bdd'");
  expect(config).toContain("name: 'bdd-production'");
  expect(config).toContain("name: 'bdd-real'");
  expect(config).toContain('features/*.feature');
  expect(config).toContain('features/production/*.feature');
  expect(config).toContain('features/real/*.feature');
  expect(config).toContain('desktopWorkerPlan');
  expect(config).toMatch(/workers: 1, fullyParallel: false/);
  expect(config).toContain('createPlaywrightConfig');
});
