import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { expect, test as pwTest } from '@playwright/test';
import { createBdd } from 'playwright-bdd';
import {
  CleanupFailed,
  ConfigurationError,
  Credentials,
  LogonCooldownError,
  LogonGuard,
  LogonRejectedError,
  PolicyViolation,
  PreflightFailed,
  clearRegisteredSecrets,
  findOrphans,
  isHostAllowed,
  loadEnvironments,
  parseEnvironments,
  readAudit,
  registerSecret,
} from '../../src/core';
import {
  BridgeTamperedError,
  DesktopSession,
  DesktopTransportError,
  FAKE_EG_PATH,
  FAKE_PROJECT_PATH,
  FAKE_SMC_PATH,
  LogonRejected,
  SAMPLE_PROJECT,
  SasEnterpriseGuide,
  SasEnterpriseGuideUi,
  SasManagementConsole,
  assertBridgeVerified,
  clearRejectedLogons,
  permissiveGuard,
  startFakeDesktop,
  type DesktopCommand,
  type DesktopTransport,
  type FakeSasDesktopOptions,
  type JournalEntry,
} from '../../src/desktop';
import {
  CredentialSource,
  FixtureCleanup,
  LogonHelper,
  RAW_UI_OPERATIONS,
  SAMPLE_PROGRAMS,
  TestEvidence,
  assertSingleWorker,
  canRunDesktop,
  classifyLogonFailure,
  credentialChecks,
  desktopHealthChecks,
  desktopWorkerPlan,
  journalText,
  overlay,
  preflightChecks,
  publishStandInEnvironment,
  realDesktopReachable,
  registerSampleProject,
  resolveSettings,
  runDesktopPreflight,
  sampleProgramName,
  sampleProject,
  sampleProjectPath,
  standInIdentity,
  surfaceCleanupFailures,
  testFailed,
  verifyBridgeForRun,
  type EvidenceTestInfo,
} from '../../src/fixtures';
import { ConfigReader } from '@automation/referenced-automation-utils';
import { captureLogs } from '../../tests/desktop/support';
import { RUN_ID, makeAdapter, makeRun, reader, settingsFor, tempDir } from '../../tests/fixtures/support';
import { test } from './fixtures';

// Category B conversion of the tests/fixtures specs (Phase 2b, FIXTURES group).
//
// Two kinds of step live here:
//  - Direct checks: the original spec called fixture-adjacent functions (resolveSettings, FixtureCleanup,
//    PolicyGuardAdapter, LogonHelper, TestEvidence, the preflight gate ...) directly and asserted on the
//    results. Each original test is one named check below, with its assertions transcribed; a scenario runs
//    exactly one check, after clearing the SAS_* environment exactly as the specs' useCleanSasEnv() did.
//  - Nested runs: the original spec exercised the fixtures THEMSELVES under worker options this BDD project
//    cannot change mid-project (SAS_CLEANUP_FAILURE=warn, SAS_EVIDENCE=on/off/steps, the desktop gate with
//    the stand-in off, a wrong password, sasTest's tools file ...). Those become small specs written into
//    tests/fixtures/ (so their relative imports are the originals'), run with this repo's own Playwright
//    config and the JSON reporter, and the scenario asserts on each nested test's reported status. Nested
//    runs are serialised across workers with a lock file, because they share test-results/ state dirs.
const { Given, When, Then } = createBdd(test);

// ---------------------------------------------------------------------------------------------------------------- clean SAS env

let savedEnv: Record<string, string | undefined> | undefined;

function restoreSasEnv(): void {
  if (!savedEnv) return;
  for (const key of Object.keys(process.env)) if (key.startsWith('SAS_') && !(key in savedEnv)) delete process.env[key];
  for (const [key, value] of Object.entries(savedEnv)) if (value !== undefined) process.env[key] = value;
  savedEnv = undefined;
  clearRegisteredSecrets();
}

function cleanSasEnv(): void {
  restoreSasEnv();
  savedEnv = {};
  for (const key of Object.keys(process.env)) {
    if (key.startsWith('SAS_')) {
      savedEnv[key] = process.env[key];
      delete process.env[key];
    }
  }
  clearRegisteredSecrets();
}

Given('a clean SAS environment for the fixture checks', () => {
  cleanSasEnv();
});

// ---------------------------------------------------------------------------------------------------------------- check registry

type Check = () => void | Promise<void>;
const checks: Record<string, Record<string, Check>> = {};

function group(name: string, entries: Record<string, Check>): void {
  checks[name] = entries;
}

async function runCheck(groupName: string, id: string): Promise<void> {
  const fn = checks[groupName]?.[id];
  if (!fn) throw new Error(`No ${groupName} check called "${id}". Known: ${Object.keys(checks[groupName] ?? {}).join(' | ')}`);
  await fn();
}

Then('the cleanup check {string} passes', async ({}, id: string) => runCheck('cleanup', id));
Then('the environments file check {string} passes', async ({}, id: string) => runCheck('environments-file', id));
Then('the evidence check {string} passes', async ({}, id: string) => runCheck('evidence', id));
Then('the guard adapter check {string} passes', async ({}, id: string) => runCheck('guard-adapter', id));
Then('the logon check {string} passes', async ({}, id: string) => runCheck('logon', id));
Then('the parallelism check {string} passes', async ({}, id: string) => runCheck('parallelism', id));
Then('the sample check {string} passes', async ({}, id: string) => runCheck('sample', id));
Then('the settings check {string} passes', async ({}, id: string) => runCheck('settings', id));
Then('the stand-in check {string} passes', async ({}, id: string) => runCheck('stand-in', id));
Then('the preflight check {string} passes', async ({}, id: string) => runCheck('preflight', id));

// ---------------------------------------------------------------------------------------------------------------- nested runs

const repoRoot = path.resolve(__dirname, '..', '..');
const nestedSpecs: Record<string, string> = {};
let nestedResults: Map<string, { status: string; errors: string[] }> | undefined;

function acquireNestedLock(): () => void {
  const lockPath = path.join(os.tmpdir(), 'sas-fixtures-nested.lock');
  const start = Date.now();
  for (;;) {
    try {
      const fd = fs.openSync(lockPath, 'wx');
      fs.writeFileSync(fd, String(process.pid));
      return () => {
        fs.closeSync(fd);
        fs.rmSync(lockPath, { force: true });
      };
    } catch {
      try {
        if (Date.now() - fs.statSync(lockPath).mtimeMs > 20 * 60 * 1000) fs.rmSync(lockPath, { force: true });
      } catch {
        /* the holder released it meanwhile */
      }
      if (Date.now() - start > 15 * 60 * 1000) throw new Error('Timed out waiting for the nested-run lock');
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 250);
    }
  }
}

When('I run the nested fixture spec {string}', ({}, key: string) => {
  pwTest.setTimeout(10 * 60 * 1000);
  const source = nestedSpecs[key];
  if (!source) throw new Error(`No nested fixture spec called "${key}". Known: ${Object.keys(nestedSpecs).join(' | ')}`);
  restoreSasEnv();
  const release = acquireNestedLock();
  const file = path.join(repoRoot, 'tests', 'fixtures', `.nested-${key}-${process.pid}.spec.ts`);
  try {
    fs.writeFileSync(file, source);
    const cli = path.join(repoRoot, 'node_modules', 'playwright', 'cli.js');
    const run = spawnSync(process.execPath, [cli, 'test', path.relative(repoRoot, file), '--config', 'tests/support/nested-fixtures.config.ts', '--project=chromium', '--reporter=json'], {
      cwd: repoRoot,
      encoding: 'utf8',
      env: { ...process.env, CI: '' },
      maxBuffer: 64 * 1024 * 1024,
    });
    let report: { suites: unknown[] };
    try {
      report = JSON.parse(run.stdout) as { suites: unknown[] };
    } catch {
      throw new Error(`Nested run of "${key}" produced no JSON report.\nstdout: ${(run.stdout ?? '').slice(0, 1500)}\nstderr: ${(run.stderr ?? '').slice(0, 1500)}`);
    }
    nestedResults = new Map();
    const walk = (suite: any): void => {
      for (const spec of suite.specs ?? []) {
        for (const t of spec.tests ?? []) {
          const last = t.results[t.results.length - 1];
          // The JSON reporter's per-TEST status is the outcome: 'expected' covers both a plain pass and a
          // test.fail() test that failed as declared; 'skipped' is a skip; anything else is a real failure.
          const outcome = (t as { status?: string }).status;
          const status = outcome === 'expected' || outcome === 'flaky' ? 'passed' : outcome === 'skipped' ? 'skipped' : last.status;
          nestedResults?.set(spec.title, {
            status,
            // eslint-disable-next-line no-control-regex
            errors: (last.errors ?? []).map((e: { message: string }) => e.message.replace(/\u001b\[[0-9;]*m/g, '')),
          });
        }
      }
      for (const child of suite.suites ?? []) walk(child);
    };
    for (const suite of report.suites as any[]) walk(suite);
  } finally {
    fs.rmSync(file, { force: true });
    release();
  }
});

function nestedResult(title: string): { status: string; errors: string[] } {
  if (!nestedResults) throw new Error('No nested run yet: a "When I run the nested fixture spec ..." step must come first');
  const result = nestedResults.get(title);
  if (!result) throw new Error(`The nested run reported no test titled "${title}". It reported: ${[...nestedResults.keys()].join(' | ') || '(none)'}`);
  return result;
}

Then('the nested fixture test {string} passed', ({}, title: string) => {
  const result = nestedResult(title);
  if (result.status !== 'passed') throw new Error(`Expected the nested test "${title}" to pass, but it was ${result.status}:\n${result.errors.join('\n')}`);
});

Then('the nested fixture test {string} was skipped', ({}, title: string) => {
  const result = nestedResult(title);
  if (result.status !== 'skipped') throw new Error(`Expected the nested test "${title}" to be skipped, but it was ${result.status}:\n${result.errors.join('\n')}`);
});

Then('the nested fixture run reported exactly {int} test(s)', ({}, count: number) => {
  if (!nestedResults) throw new Error('No nested run yet');
  if (nestedResults.size !== count) throw new Error(`Expected the nested run to report ${count} test(s), but it reported ${nestedResults.size}: ${[...nestedResults.keys()].join(' | ')}`);
});

// ---------------------------------------------------------------------------------------------------------------- cleanup.spec.ts

const makeFixtureCleanup = (dir: string) => new FixtureCleanup({ environment: 'simulator', driver: 'sas-desktop', run: makeRun(), stateDir: dir, testName: 'a test' });
const failedCleanupReport = { ok: false, results: [], failed: [{ type: 'group', name: 'AUTO_x_group', status: 'failed' as const, error: 'in use', durationMs: 3 }] };

group('cleanup', {
  'flush-once': async () => {
    const dir = tempDir();
    const cleanup = makeFixtureCleanup(dir);
    const order: string[] = [];
    cleanup.register({ type: 'folder', name: 'AUTO_x_one', undo: () => void order.push('one') });
    cleanup.register({ type: 'folder', name: 'AUTO_x_two', undo: () => void order.push('two') });
    const [a, b] = await Promise.all([cleanup.flush(), cleanup.flush()]);
    expect(order).toEqual(['two', 'one']);
    expect(a).toBe(b);
    expect(await cleanup.flush()).toBe(a);
    expect(order).toHaveLength(2);
    expect(findOrphans(0, { dir })).toEqual([]);
  },
  'failed-undo': async () => {
    const dir = tempDir();
    const cleanup = makeFixtureCleanup(dir);
    const ran: string[] = [];
    cleanup.register({ type: 'user', name: 'AUTO_x_user', undo: () => void ran.push('user') });
    cleanup.register({
      type: 'group',
      name: 'AUTO_x_group',
      undo: () => {
        throw new Error('the group is in use');
      },
    });
    const report = await cleanup.flush();
    expect(report.ok).toBe(false);
    expect(ran).toEqual(['user']);
    expect(report.failed.map((r) => `${r.type}:${r.status}`)).toEqual(['group:failed']);
    expect(findOrphans(0, { dir }).map((o) => o.name)).toEqual(['AUTO_x_group']);
  },
  'surface-fail': () => {
    const testInfo = { annotations: [] as Array<{ type: string; description?: string }> };
    expect(() => surfaceCleanupFailures(failedCleanupReport, testInfo, 'fail', 'run123')).toThrow(CleanupFailed);
    expect(() => surfaceCleanupFailures(failedCleanupReport, testInfo, 'fail', 'run123')).toThrow(/AUTO_x_group[\s\S]*run123/);
    expect(testInfo.annotations[0]).toMatchObject({ type: 'sas-cleanup-failed', description: expect.stringContaining('AUTO_x_group') });
  },
  'surface-warn': () => {
    const testInfo = { annotations: [] as Array<{ type: string; description?: string }> };
    expect(() => surfaceCleanupFailures(failedCleanupReport, testInfo, 'warn', 'run123')).not.toThrow();
    expect(testInfo.annotations).toHaveLength(1);
  },
  'surface-clean': () => {
    const testInfo = { annotations: [] as Array<{ type: string; description?: string }> };
    surfaceCleanupFailures({ ok: true, results: [], failed: [] }, testInfo, 'fail', 'run123');
    expect(testInfo.annotations).toEqual([]);
  },
  'orphan-record-location': async () => {
    const dir = tempDir();
    const cleanup = makeFixtureCleanup(path.join(dir, 'state'));
    cleanup.register({ type: 'folder', name: 'AUTO_x_f', undo: () => undefined });
    expect(fs.existsSync(path.join(dir, 'state', 'created-objects.jsonl'))).toBe(true);
    await cleanup.flush();
  },
});

// ---------------------------------------------------------------------------------------------------------------- environmentsFile.spec.ts

const repoRootForEnvFiles = path.resolve(__dirname, '..', '..');
const parseEnvFile = (file: string) => parseEnvironments(JSON.parse(fs.readFileSync(path.join(repoRootForEnvFiles, file), 'utf8')), file);

group('environments-file', {
  'committed-file': () => {
    const environments = parseEnvFile('env/sas-environments.json');
    expect(environments.map((e) => `${e.name}:${e.kind}`)).toEqual(['simulator:nonprod']);
    const [simulator] = environments;
    expect(simulator?.hosts).toEqual(['localhost']);
    expect(isHostAllowed(simulator as never, 'http://localhost:8080')).toBe(true);
    expect(isHostAllowed(simulator as never, 'sasmeta.example.com')).toBe(false);
  },
  'default-file': () => {
    const previous = process.cwd();
    process.chdir(repoRootForEnvFiles);
    try {
      expect(loadEnvironments(new ConfigReader({ ENV: 'qa' })).names).toEqual(['simulator']);
    } finally {
      process.chdir(previous);
    }
  },
  'example-file': () => {
    const environments = parseEnvFile('env/sas-environments.json.example');
    expect(environments.map((e) => `${e.name}:${e.kind}`)).toEqual(['dev:nonprod', 'qa:nonprod', 'stage:nonprod', 'prod:prod']);
    const dev = environments.find((e) => e.name === 'dev');
    expect(isHostAllowed(dev as never, 'sasmeta.dev.example.com')).toBe(true);
    expect(isHostAllowed(dev as never, 'app1.dev.example.com:8561')).toBe(true);
    expect(isHostAllowed(dev as never, 'sasmeta.qa.example.com')).toBe(false);
    expect(isHostAllowed(environments.find((e) => e.name === 'prod') as never, 'sasmeta.dev.example.com')).toBe(false);
  },
  'kind-has-no-default': () => {
    expect(() => parseEnvironments({ environments: { prod: { hosts: ['sasmeta.example.com'] } } })).toThrow(ConfigurationError);
    expect(() => parseEnvironments({ environments: { dev: { kind: 'nonprod', hosts: ['*'] } } })).toThrow(/too broad/);
  },
});

// ---------------------------------------------------------------------------------------------------------------- evidence.spec.ts

function evidenceRig(evidence: string, status: string, expectedStatus = 'passed') {
  const dir = tempDir();
  const settings = settingsFor({ SAS_EVIDENCE: evidence, SAS_EVIDENCE_DIR: dir });
  const fake = startFakeDesktop();
  const session = fake.session({ evidenceDir: settings.run.evidenceDir, timeoutMs: 400 });
  const attached: Array<{ name: string; body?: string; path?: string }> = [];
  const testInfo: EvidenceTestInfo = {
    title: 'logs on and looks',
    status,
    expectedStatus,
    attach: async (name, options) => void attached.push({ name, ...options }),
  };
  return { dir, settings, fake, session, attached, testInfo, evidence: new TestEvidence({ session, run: settings.run, testInfo, startedAt: 0 }) };
}

const journalEntry = (label: string, ms: number, ok: boolean, error?: string, at = 100): JournalEntry => ({ at, label, target: `window "X" > ${label}`, ms, ok, ...(error ? { error } : {}) });

group('evidence', {
  'failure-mode': async () => {
    const failed = evidenceRig('failure', 'failed');
    const smc = await SasManagementConsole.launch(failed.session, { path: FAKE_SMC_PATH });
    await expect(smc.mainWindow.getByName('Nothing Like This').click()).rejects.toThrow(/no control matched/);
    const files = await failed.evidence.capture();
    expect(files).toHaveLength(1);
    expect(files[0]?.startsWith(failed.settings.run.evidenceDir)).toBe(true);
    expect(files[0]).toContain('FAILED');
    expect(fs.readFileSync(files[0] as string).subarray(1, 4).toString()).toBe('PNG');
    expect(failed.attached.map((a) => a.name)).toContain('desktop-steps');
    expect(failed.attached.find((a) => a.name === 'desktop-steps')?.body).toContain('FAILED');
    const passed = evidenceRig('failure', 'passed');
    expect(await passed.evidence.capture()).toEqual([]);
    expect(passed.attached).toEqual([]);
    expect(fs.existsSync(passed.settings.run.evidenceDir)).toBe(false);
  },
  'on-mode': async () => {
    const r = evidenceRig('on', 'passed');
    expect(await r.evidence.capture()).toHaveLength(1);
    expect(r.attached.find((a) => a.name === 'desktop-steps')).toBeUndefined();
  },
  'off-mode': async () => {
    const r = evidenceRig('off', 'failed');
    expect(await r.evidence.capture()).toEqual([]);
    expect(r.attached).toEqual([]);
  },
  'skipped-and-expected-failure': async () => {
    expect(await evidenceRig('on', 'skipped').evidence.capture()).toEqual([]);
    expect(await evidenceRig('failure', 'failed', 'failed').evidence.capture()).toEqual([]);
    expect(testFailed({ status: 'timedOut', expectedStatus: 'passed' })).toBe(true);
    expect(testFailed({ status: 'interrupted', expectedStatus: 'passed' })).toBe(true);
    expect(testFailed({ status: undefined, expectedStatus: 'passed' })).toBe(false);
  },
  'capture-twice': async () => {
    const r = evidenceRig('on', 'passed');
    const first = await r.evidence.capture();
    const second = await r.evidence.capture();
    expect(second).toEqual(first);
    expect(fs.readdirSync(r.settings.run.evidenceDir)).toHaveLength(1);
  },
  'capture-never-throws': async () => {
    const transport: DesktopTransport = {
      request: async (c: DesktopCommand) => {
        throw new DesktopTransportError(`no ${c.op}`, 'BRIDGE_EXITED');
      },
      close: async () => undefined,
    };
    const settings = settingsFor({ SAS_EVIDENCE: 'on', SAS_EVIDENCE_DIR: tempDir() });
    const evidence = new TestEvidence({ session: new DesktopSession(transport), run: settings.run, testInfo: { title: 't', status: 'failed', expectedStatus: 'passed', attach: async () => undefined } });
    await expect(evidence.capture()).resolves.toEqual([]);
  },
  'journal-text': () => {
    const text = journalText([journalEntry('click', 5, true, undefined, 10), journalEntry('fill', 12, true, undefined, 200), journalEntry('click', 30000, false, 'no control matched Button "OK"', 300)], 150);
    expect(text).not.toContain('window "X" > click  \n');
    expect(text.split('\n')).toHaveLength(3);
    expect(text).toContain('FAILED');
    expect(text).toContain('no control matched Button "OK"');
  },
  'journal-secret-masked': () => {
    clearRegisteredSecrets();
    registerSecret('Zx9-journal-secret');
    expect(journalText([journalEntry('fill', 1, false, 'could not type Zx9-journal-secret')], 0)).not.toContain('Zx9-journal-secret');
    clearRegisteredSecrets();
  },
});

// ---------------------------------------------------------------------------------------------------------------- guardAdapter.spec.ts

const GA_NS = `AUTO_${RUN_ID}`;
const gaClick = { driver: 'desktop-ui', operation: 'click', kind: 'update' as const, target: 'window "X" > Button name="OK"', local: true };

group('guard-adapter', {
  'supplies-environment': () => {
    const { adapter } = makeAdapter(tempDir(), 'dev');
    expect(adapter.toOperation({ driver: 'sas-eg', operation: 'runProject', kind: 'update', target: 'C:\\x.egp' })).toEqual({ driver: 'sas-eg', operation: 'runProject', kind: 'update', target: 'C:\\x.egp', environment: 'dev', local: true });
  },
  'host-checked': () => {
    const { adapter } = makeAdapter(tempDir(), 'dev');
    const op = adapter.toOperation({ driver: 'sas-x', operation: 'read-thing', kind: 'read', host: 'sasmeta.dev.example.com' });
    expect(op.host).toBe('sasmeta.dev.example.com');
    expect(op.local).toBeUndefined();
    expect(() => adapter.authorize({ driver: 'sas-x', operation: 'read-thing', kind: 'read', host: 'evil.example.net' })).toThrow(/host-not-allowed|not on the allow-list/);
  },
  'unknown-environment': () => {
    const dir = tempDir();
    const { adapter, audit } = makeAdapter(dir, 'dev');
    const stranger = Object.assign(Object.create(Object.getPrototypeOf(adapter)), adapter, { environment: 'nowhere' }) as typeof adapter;
    expect(() => stranger.authorize({ driver: 'sas-eg', operation: 'connect', kind: 'read', target: 'x' })).toThrow(PolicyViolation);
    expect(readAudit(audit.file).map((r) => [r.outcome, r.reason])).toEqual([['denied', 'unknown-environment']]);
  },
  'raw-ui-nonprod': () => {
    const { adapter } = makeAdapter(tempDir(), 'dev');
    expect(() => adapter.authorize(gaClick)).not.toThrow();
    expect(() => adapter.authorize({ ...gaClick, operation: 'fill', target: 'Edit "a/../b" *' })).not.toThrow();
    expect(() => adapter.authorize({ ...gaClick, target: undefined })).not.toThrow();
  },
  'raw-ui-prod': () => {
    const dir = tempDir();
    const { adapter, audit } = makeAdapter(dir, 'prod');
    const refusal = ((): PolicyViolation | undefined => {
      try {
        adapter.authorize(gaClick);
      } catch (error) {
        return error as PolicyViolation;
      }
      return undefined;
    })();
    expect(refusal).toBeInstanceOf(PolicyViolation);
    expect(refusal?.rule).toBe('prod-read-only');
    expect(() => adapter.authorize({ ...gaClick, operation: 'select', kind: 'read' })).toThrow(/prod-reads-disabled|reads there are switched off/);
    const allowed = makeAdapter(tempDir(), 'prod', { SAS_ALLOW_PROD_READS: 'true' }).adapter;
    expect(() => allowed.authorize({ ...gaClick, operation: 'select', kind: 'read' })).not.toThrow();
    expect(() => allowed.authorize(gaClick)).toThrow(/prod-read-only/);
    expect(readAudit(audit.file).map((r) => [r.operation, r.outcome, r.reason])).toEqual([
      ['click', 'denied', 'prod-read-only'],
      ['select', 'denied', 'prod-reads-disabled'],
    ]);
  },
  'only-raw-ui-exempt': () => {
    const { adapter } = makeAdapter(tempDir(), 'dev');
    expect(() => adapter.authorize({ ...gaClick, operation: 'deleteEverything', kind: 'destructive' })).toThrow(/outside-namespace/);
    expect(() => adapter.authorize({ ...gaClick, driver: 'sas-eg', operation: 'click' })).toThrow(/outside-namespace/);
    expect([...RAW_UI_OPERATIONS].sort()).toEqual(['check', 'click', 'closeWindow', 'collapse', 'doubleClick', 'expand', 'fill', 'focus', 'kill', 'press', 'rightClick', 'scrollIntoView', 'select', 'uncheck']);
  },
  'object-update-namespace': () => {
    const dir = tempDir();
    const { adapter, audit } = makeAdapter(dir, 'dev');
    const outside = { driver: 'sas-eg', operation: 'runProject', kind: 'update' as const, target: 'C:\\Projects\\Sales.egp' };
    const refusal = ((): PolicyViolation | undefined => {
      try {
        adapter.authorize(outside);
      } catch (error) {
        return error as PolicyViolation;
      }
      return undefined;
    })();
    expect(refusal?.rule).toBe('outside-namespace');
    expect(refusal?.message).toContain('How to proceed');
    expect(() => adapter.authorize({ ...outside, target: `C:\\Projects\\${GA_NS}_Sales.egp` })).not.toThrow();
    expect(readAudit(audit.file, { outcome: 'denied' })).toHaveLength(1);
  },
  'outside-namespace-override': () => {
    const op = { driver: 'sas-eg', operation: 'runProject', kind: 'update' as const, target: 'C:\\Projects\\Sales.egp' };
    expect(() => makeAdapter(tempDir(), 'dev', { SAS_ALLOW_OUTSIDE_NAMESPACE: 'true' }).adapter.authorize(op)).toThrow(/override-reason-missing|REASON/);
    const { adapter, audit } = makeAdapter(tempDir(), 'dev', { SAS_ALLOW_OUTSIDE_NAMESPACE: 'true', SAS_ALLOW_OUTSIDE_NAMESPACE_REASON: 'ticket SAS-123: run the nightly project' });
    expect(() => adapter.authorize(op)).not.toThrow();
    adapter.record({ operation: 'runProject', outcome: 'ok', durationMs: 5, op });
    expect(readAudit(audit.file)[0]).toMatchObject({ outcome: 'ok', override: 'outside-namespace', reason: expect.stringContaining('SAS-123') });
    const prod = makeAdapter(tempDir(), 'prod', { SAS_ALLOW_OUTSIDE_NAMESPACE: 'true', SAS_ALLOW_OUTSIDE_NAMESPACE_REASON: 'ticket SAS-123: run the nightly project' }).adapter;
    expect(() => prod.authorize(op)).toThrow(/prod-read-only/);
  },
  'raw-com-not-exempt': () => {
    const { adapter } = makeAdapter(tempDir(), 'dev');
    expect(() => adapter.authorize({ driver: 'desktop-com', operation: 'com.call', kind: 'update', target: 'SASObjectManager.ObjectFactoryMulti2.Delete' })).toThrow(/outside-namespace/);
    expect(() => adapter.authorize({ driver: 'desktop-com', operation: 'com.get', kind: 'read', target: 'SASObjectManager.ObjectFactoryMulti2.Version' })).not.toThrow();
  },
  'record-results': () => {
    const { adapter, audit } = makeAdapter(tempDir(), 'dev');
    const op = { ...gaClick, target: 'a control' };
    adapter.record({ operation: 'click', outcome: 'ok', durationMs: 12, op });
    adapter.record({ operation: 'click', outcome: 'error', durationMs: 34, op });
    adapter.record({ operation: 'click', outcome: 'denied', durationMs: 1, op });
    adapter.record({ operation: 'click', outcome: 'ok', durationMs: 1 });
    const records = readAudit(audit.file);
    expect(records.map((r) => [r.operation, r.outcome, r.durationMs, r.kind, r.environment, r.driver])).toEqual([
      ['click', 'ok', 12, 'update', 'dev', 'desktop-ui'],
      ['click', 'error', 34, 'update', 'dev', 'desktop-ui'],
    ]);
  },
  'audit-no-secret': () => {
    const { adapter, audit } = makeAdapter(tempDir(), 'dev');
    adapter.record({ operation: 'fill', outcome: 'ok', durationMs: 1, op: { ...gaClick, operation: 'fill', target: 'field password=Hunter2Hunter2' } });
    expect(JSON.stringify(readAudit(audit.file))).not.toContain('Hunter2Hunter2');
  },
  'housekeeping-prod': async () => {
    const close = { driver: 'desktop-ui', operation: 'closeWindow', kind: 'update' as const, target: 'SAS Management Console' };
    const kill = { driver: 'desktop-ui', operation: 'kill', kind: 'destructive' as const, target: 'sasmc (1234)' };
    const dir = tempDir();
    const { adapter, audit } = makeAdapter(dir, 'prod', { SAS_ALLOW_PROD_READS: 'true' });
    expect(() => adapter.authorize(close)).toThrow(/prod-read-only/);
    expect(() => adapter.authorize(kill)).toThrow(/prod-read-only/);
    await adapter.housekeeping(async () => {
      expect(() => adapter.authorize(close)).not.toThrow();
      expect(() => adapter.authorize(kill)).not.toThrow();
      adapter.record({ operation: 'closeWindow', outcome: 'ok', durationMs: 3, op: close });
      expect(() => adapter.authorize(gaClick)).toThrow(/prod-read-only/);
      expect(() => adapter.authorize({ driver: 'sas-eg', operation: 'runProject', kind: 'update', target: 'x' })).toThrow(/prod-read-only/);
    });
    expect(() => adapter.authorize(close)).toThrow(/prod-read-only/);
    const ok = readAudit(audit.file, { outcome: 'ok' });
    expect(ok).toHaveLength(1);
    expect(ok[0]).toMatchObject({ kind: 'read', detail: { housekeeping: true, requestedKind: 'update' } });
  },
  'housekeeping-desktop-ui-only': async () => {
    const close = { driver: 'desktop-ui', operation: 'closeWindow', kind: 'update' as const, target: 'SAS Management Console' };
    const { adapter } = makeAdapter(tempDir(), 'prod');
    await adapter.housekeeping(async () => {
      expect(() => adapter.authorize({ ...close, driver: 'sas-eg' })).toThrow(/prod-read-only/);
    });
  },
  'real-desktop-prod': async () => {
    const dir = tempDir();
    const { adapter, audit } = makeAdapter(dir, 'prod', { SAS_ALLOW_PROD_READS: 'true' });
    const fake = startFakeDesktop();
    const session = fake.session({ guard: adapter });
    const smc = await SasManagementConsole.launch(session, { path: FAKE_SMC_PATH });
    const login = fake.smc.options.accounts[0];
    if (!login) throw new Error('the stand-in has no account');
    await smc.logon(login, { profile: 'Dev Metadata Server' });
    await smc.openPlugin('User Manager');
    const clicksBefore = fake.desktop.calls.filter((c) => c.op === 'click' || c.op === 'invoke').length;
    const refusal = (await smc.mainWindow.getByRole('TabItem', { name: 'Groups' }).click().catch((e: unknown) => e)) as PolicyViolation;
    expect(refusal).toBeInstanceOf(PolicyViolation);
    expect(refusal.rule).toBe('prod-read-only');
    expect(fake.desktop.calls.filter((c) => c.op === 'click' || c.op === 'invoke').length).toBe(clicksBefore);
    await expect(smc.dispose()).resolves.toBeUndefined();
    expect(fake.desktop.processes.find((p) => p.name === 'sasmc')?.alive).toBe(false);
    await adapter.housekeeping(() => smc.dispose());
    expect(fake.desktop.processes.find((p) => p.name === 'sasmc')?.alive).toBe(false);
    const denied = readAudit(audit.file, { outcome: 'denied' }).map((r) => r.operation);
    expect(denied).toContain('click');
    expect(denied).toContain('closeWindow');
  },
  'negative-control-permissive': async () => {
    const fake = startFakeDesktop();
    const session = fake.session({ guard: permissiveGuard });
    const smc = await SasManagementConsole.launch(session, { path: FAKE_SMC_PATH });
    const login = fake.smc.options.accounts[0];
    if (!login) throw new Error('the stand-in has no account');
    await smc.logon(login, { profile: 'Dev Metadata Server' });
    await smc.openPlugin('User Manager');
    await expect(smc.mainWindow.getByRole('TabItem', { name: 'Groups' }).click()).resolves.toBeUndefined();
  },
  'eg-com-namespace': async () => {
    const dir = tempDir();
    const { adapter, audit } = makeAdapter(dir, 'dev');
    const fake = startFakeDesktop();
    const session = fake.session({ guard: adapter });
    const eg = await SasEnterpriseGuide.connect(session, {});
    await eg.openProject(FAKE_PROJECT_PATH);
    await expect(eg.runProject()).rejects.toMatchObject({ rule: 'outside-namespace' });
    expect(fake.eg.ran).toEqual([]);
    const inside = `C:\\Projects\\${GA_NS}_Sales.egp`;
    fake.eg.options.projects[inside] = fake.eg.options.projects[FAKE_PROJECT_PATH] as never;
    await eg.openProject(inside);
    expect((await eg.runProject()).length).toBe(2);
    expect(fake.eg.ran).toContain(`project:${inside}`);
    expect(readAudit(audit.file).filter((r) => r.operation === 'runProject').map((r) => r.outcome)).toEqual(['denied', 'ok']);
    await eg.quit();
  },
  'eg-ui-run-program': async () => {
    const { adapter } = makeAdapter(tempDir(), 'dev');
    const fake = startFakeDesktop();
    const session = fake.session({ guard: adapter });
    const eg = await SasEnterpriseGuideUi.launch(session, { path: FAKE_EG_PATH });
    const login = fake.eg.options.accounts[0];
    if (!login) throw new Error('the stand-in has no account');
    await eg.connect(login, { profile: 'Dev SAS Server' });
    await eg.openProject(FAKE_PROJECT_PATH);
    await expect(eg.runProgram('Summary')).rejects.toMatchObject({ rule: 'outside-namespace' });
    expect(fake.eg.ran).toEqual([]);
  },
  'audit-file-location': () => {
    const dir = tempDir();
    const { audit } = makeAdapter(dir, 'dev');
    expect(audit.file).toBe(path.join(dir, 'audit.jsonl'));
  },
});

// ---------------------------------------------------------------------------------------------------------------- logon.spec.ts

function logonRig(options: FakeSasDesktopOptions = {}, values: Record<string, string> = {}) {
  clearRejectedLogons(); // the spec's test.beforeEach
  const dir = tempDir();
  const env = reader({ SAS_STATE_DIR: dir, ...values });
  const fake = startFakeDesktop(options);
  const guard = new LogonGuard({ env });
  const credentials = new CredentialSource(env, fake);
  const helper = new LogonHelper({ guard, credentials, environment: 'simulator', defaultProfiles: { smc: 'Dev Metadata Server', eg: 'Dev SAS Server' } });
  const wrong = (application: 'smc' | 'eg') => new Credentials({ application, user: helper.credentialsFor(application).user, password: `wrong-${Math.random().toString(36).slice(2)}-Zx9` });
  const launchSmc = () => SasManagementConsole.launch(fake.session(), { path: FAKE_SMC_PATH });
  return { dir, env, fake, guard, helper, wrong, launchSmc };
}

group('logon', {
  'correct-logon': async () => {
    const { fake, helper, guard, launchSmc } = logonRig();
    const smc = await launchSmc();
    await helper.smc(smc);
    expect(fake.smc.attempts).toEqual([{ user: 'sasdemo', accepted: true }]);
    expect(fs.existsSync(guard.markerFile)).toBe(false);
    await expect(smc.mainWindow.getByRole('Tree').resolve()).resolves.toMatchObject({ controlType: 'Tree' });
  },
  'rejected-logon': async () => {
    const { fake, helper, guard, wrong, launchSmc } = logonRig();
    const smc = await launchSmc();
    const bad = wrong('smc');
    const captured = await captureLogs(() => helper.smc(smc, bad));
    expect(captured.error).toBeInstanceOf(LogonRejectedError);
    expect((captured.error as LogonRejectedError).cause).toBeInstanceOf(LogonRejected);
    expect((captured.error as Error).message).toContain('Do NOT run the tests again');
    expect(fake.smc.attempts).toEqual([{ user: 'sasdemo', accepted: false }]);
    const marker = JSON.parse(fs.readFileSync(guard.markerFile, 'utf8')) as { failures: Array<{ user: string; application: string; environment: string }> };
    expect(marker.failures).toMatchObject([{ user: 'sasdemo', application: 'smc', environment: 'simulator' }]);
    const everything = `${(captured.error as Error).message}\n${captured.lines.join('\n')}\n${fs.readFileSync(guard.markerFile, 'utf8')}`;
    expect(everything).not.toContain(bad.reveal());
  },
  'refused-without-typing': async () => {
    const { fake, helper, wrong, launchSmc } = logonRig();
    const smc = await launchSmc();
    const bad = wrong('smc');
    await expect(helper.smc(smc, bad)).rejects.toBeInstanceOf(LogonRejectedError);
    const typed = fake.desktop.calls.filter((c) => c.op === 'setText').length;
    clearRejectedLogons();
    const again = await launchSmc();
    const refusal = (await helper.smc(again, bad).catch((e: unknown) => e)) as LogonCooldownError;
    expect(refusal).toBeInstanceOf(LogonCooldownError);
    expect(refusal.message).toContain('logon NOT attempted');
    expect(fake.desktop.calls.filter((c) => c.op === 'setText').length).toBe(typed);
    expect(fake.smc.attempts).toHaveLength(1);
  },
  'fixed-credentials-clear-stop': async () => {
    const { fake, helper, wrong, launchSmc, guard } = logonRig();
    const smc = await launchSmc();
    await expect(helper.smc(smc, wrong('smc'))).rejects.toBeInstanceOf(LogonRejectedError);
    clearRejectedLogons();
    const fresh = await launchSmc();
    await helper.smc(fresh);
    expect(fake.smc.attempts.map((a) => a.accepted)).toEqual([false, true]);
    expect(guard.activeCooldown('simulator', helper.credentialsFor('smc'))).toBeUndefined();
  },
  'non-rejection-failure': async () => {
    const { fake, helper, guard } = logonRig({ smc: { logonDelayMs: 3_000 } });
    const smc = await SasManagementConsole.launch(fake.session({ timeoutMs: 600 }), { path: FAKE_SMC_PATH });
    const error = (await helper.smc(smc).catch((e: unknown) => e)) as Error;
    expect(error).toBeInstanceOf(Error);
    expect(error).not.toBeInstanceOf(LogonRejectedError);
    expect(error).not.toBeInstanceOf(LogonCooldownError);
    expect(fs.existsSync(guard.markerFile)).toBe(false);
  },
  'cooldown-off': async () => {
    const { helper, guard, wrong, launchSmc } = logonRig({}, { SAS_LOGON_FAILURE_COOLDOWN_MIN: '0' });
    const smc = await launchSmc();
    await expect(helper.smc(smc, wrong('smc'))).rejects.toBeInstanceOf(LogonRejectedError);
    expect(fs.existsSync(guard.markerFile)).toBe(false);
  },
  'eg-through-guard': async () => {
    const { fake, helper, wrong, guard } = logonRig();
    const eg = await SasEnterpriseGuideUi.launch(fake.session(), { path: FAKE_EG_PATH });
    const bad = wrong('eg');
    await expect(helper.eg(eg, bad)).rejects.toBeInstanceOf(LogonRejectedError);
    expect(fake.eg.attempts).toHaveLength(1);
    expect(guard.activeCooldown('simulator', bad)?.marker.application).toBe('eg');
    clearRejectedLogons();
    const again = await SasEnterpriseGuideUi.launch(fake.session(), { path: FAKE_EG_PATH });
    await expect(helper.eg(again, bad)).rejects.toBeInstanceOf(LogonCooldownError);
    expect(fake.eg.attempts).toHaveLength(1);
    const fresh = await SasEnterpriseGuideUi.launch(fake.session(), { path: FAKE_EG_PATH });
    await helper.eg(fresh);
    expect(fake.eg.attempts.map((a) => a.accepted)).toEqual([false, true]);
  },
  'classify-logon-failure': () => {
    expect(classifyLogonFailure(new LogonRejected('smc', 'u', undefined, 'Invalid user ID or password.'))).toBe('rejected-credentials');
    expect(classifyLogonFailure(new Error('timed out'))).toBe('other');
    expect(classifyLogonFailure('Invalid user ID or password')).toBe('other');
  },
  'profile-source': async () => {
    const { fake, env, guard } = logonRig();
    const noProfile = new LogonHelper({ guard, credentials: new CredentialSource(env, fake), environment: 'simulator' });
    const smc = await SasManagementConsole.launch(fake.session(), { path: FAKE_SMC_PATH });
    const error = (await noProfile.smc(smc).catch((e: unknown) => e)) as Error;
    expect(error.message).toContain('SAS_SMC_PROFILE');
    expect(path.basename(guard.markerFile)).toBe('logon-failed.json');
    expect(fs.existsSync(guard.markerFile)).toBe(false);
  },
});

// ---------------------------------------------------------------------------------------------------------------- parallelism.spec.ts

group('parallelism', {
  'real-desktop-reachable': () => {
    expect(realDesktopReachable(reader({}), 'win32')).toBe(true);
    expect(realDesktopReachable(reader({ SAS_DESKTOP_SIMULATOR: 'true' }), 'win32')).toBe(false);
    expect(realDesktopReachable(reader({ SAS_DESKTOP_TRANSPORT: 'remote' }), 'darwin')).toBe(true);
    expect(realDesktopReachable(reader({ SAS_DESKTOP_TRANSPORT: 'remote', SAS_DESKTOP_SIMULATOR: 'true' }), 'darwin')).toBe(false);
    expect(realDesktopReachable(reader({}), 'linux')).toBe(false);
    expect(realDesktopReachable(reader({}), 'darwin')).toBe(false);
  },
  'plan-real-desktop': () => {
    expect(desktopWorkerPlan(reader({}), 'win32')).toEqual({ oneWorker: true });
    expect(desktopWorkerPlan(reader({ WORKERS: '1' }), 'win32')).toEqual({ oneWorker: true });
    const plan = desktopWorkerPlan(reader({ WORKERS: '4' }), 'win32');
    expect(plan.oneWorker).toBe(true);
    expect(plan.ignored).toContain('WORKERS=4 ignored');
    expect(plan.ignored).toContain('SAS_DESKTOP_SIMULATOR=true');
  },
  'plan-stand-in': () => {
    expect(desktopWorkerPlan(reader({ SAS_DESKTOP_SIMULATOR: 'true', WORKERS: '4' }), 'win32')).toEqual({ oneWorker: false });
    expect(desktopWorkerPlan(reader({ WORKERS: '4' }), 'linux')).toEqual({ oneWorker: false });
  },
  'single-worker-refused': () => {
    expect(() => assertSingleWorker({ simulated: false, workers: 4 })).toThrow(/4 workers with a real SAS desktop[\s\S]*--workers=1[\s\S]*SAS_DESKTOP_SIMULATOR=true/);
    expect(() => assertSingleWorker({ simulated: false, workers: 2, transport: 'remote' })).toThrow(/remote desktop/);
  },
  'single-worker-ok': () => {
    expect(() => assertSingleWorker({ simulated: false, workers: 1 })).not.toThrow();
    expect(() => assertSingleWorker({ simulated: true, workers: 8 })).not.toThrow();
  },
  'bridge-verified': () => {
    const real = { simulated: false, desktop: { transport: 'powershell' } } as never;
    expect(verifyBridgeForRun(real)).toMatchObject({ checked: true });
    expect(verifyBridgeForRun({ simulated: false, desktop: { transport: 'remote' } } as never)).toMatchObject({ checked: true });
    expect(assertBridgeVerified().ok).toBe(true);
  },
  'bridge-tampered': () => {
    const real = { simulated: false, desktop: { transport: 'powershell' } } as never;
    const tampered = () => assertBridgeVerified(undefined, '0'.repeat(64));
    expect(() => verifyBridgeForRun(real, tampered)).toThrow(BridgeTamperedError);
    expect(() => verifyBridgeForRun(real, tampered)).toThrow(/not the bridge script this version of the framework ships/);
  },
  'bridge-not-checked': () => {
    let calls = 0;
    const counting = () => {
      calls++;
      return assertBridgeVerified();
    };
    expect(verifyBridgeForRun({ simulated: true, desktop: { transport: 'powershell' } } as never, counting).checked).toBe(false);
    expect(verifyBridgeForRun({ simulated: false, desktop: { transport: 'remote', remoteBridgeFile: 'C:\\approved\\sas-desktop-bridge.ps1' } } as never, counting).checked).toBe(false);
    expect(calls).toBe(0);
  },
});

// ---------------------------------------------------------------------------------------------------------------- sample.spec.ts

group('sample', {
  'namespaced-names': () => {
    const run = makeRun();
    expect(sampleProjectPath(run)).toBe(`C:\\Projects\\AUTO_${RUN_ID}_Sales.egp`);
    expect(sampleProgramName(run, 'Summary')).toBe(`AUTO_${RUN_ID}_Summary`);
    for (const target of [sampleProjectPath(run), ...SAMPLE_PROGRAMS.map((p) => sampleProgramName(run, p))]) expect(run.isInNamespace(target), target).toBe(true);
    expect(run.isInNamespace('C:\\Projects\\Sales.egp')).toBe(false);
  },
  'programs-renamed': () => {
    const run = makeRun();
    const project = sampleProject(run);
    expect(project.programs.map((p) => p.name)).toEqual(SAMPLE_PROGRAMS.map((p) => `AUTO_${RUN_ID}_${p}`));
    expect(project.flows[0]?.programs).toEqual(project.programs.map((p) => p.name));
    expect(project.programs.map((p) => p.log)).toEqual(SAMPLE_PROJECT.programs.map((p) => p.log));
  },
  'register-sample-project': () => {
    const run = makeRun();
    const fake = startFakeDesktop();
    const file = registerSampleProject(fake, run);
    expect(Object.keys(fake.eg.options.projects).sort()).toEqual(['C:\\Projects\\Sales.egp', file].sort());
  },
});

// ---------------------------------------------------------------------------------------------------------------- settings.spec.ts

group('settings', {
  'simulator-environment': () => {
    expect(settingsFor({ SAS_DESKTOP_SIMULATOR: 'true' }).environmentName).toBe('simulator');
    expect(settingsFor({}, { simulator: true }).environmentName).toBe('simulator');
    const real = {
      SAS_ENVIRONMENT: 'prod-sim',
      SAS_SMC_PATH: 'C:\\Real\\sasmc.exe',
      SAS_SMC_PROFILE: 'Prod Metadata Server',
      SAS_EG_PATH: 'C:\\Real\\SEGuide.exe',
      SAS_EG_PROFILE: 'Prod SAS Server',
      SAS_EG_PROGID: 'SASEGObjectModel.Application.9.9',
    };
    const ignored = settingsFor({ SAS_DESKTOP_SIMULATOR: 'true', ...real });
    expect(ignored.environmentName).toBe('simulator');
    expect(ignored.desktop).toMatchObject({ smcPath: undefined, smcProfile: undefined, egPath: undefined, egProfile: undefined, egProgId: undefined });
    const chosen = settingsFor({ SAS_DESKTOP_SIMULATOR: 'true' }, { overrides: { SAS_ENVIRONMENT: 'prod-sim', SAS_SMC_PROFILE: 'QA Metadata Server' } });
    expect(chosen.environmentName).toBe('prod-sim');
    expect(chosen.desktop.smcProfile).toBe('QA Metadata Server');
    expect(chosen.desktop.egProfile).toBeUndefined();
    expect([...chosen.explicit].sort()).toEqual(['SAS_ENVIRONMENT', 'SAS_SMC_PROFILE']);
    expect(settingsFor(real).desktop).toMatchObject({ smcPath: 'C:\\Real\\sasmc.exe', smcProfile: 'Prod Metadata Server', egProgId: 'SASEGObjectModel.Application.9.9' });
    expect(settingsFor(real).environmentName).toBe('prod-sim');
  },
  'simulator-option-wins': () => {
    expect(settingsFor({ SAS_DESKTOP_SIMULATOR: 'false' }, { simulator: true }).simulated).toBe(true);
    expect(settingsFor({ SAS_DESKTOP_SIMULATOR: 'true' }, { simulator: false }).simulated).toBe(false);
    expect(settingsFor({ SAS_DESKTOP_SIMULATOR: 'true' }).desktop.simulator).toBe(true);
    expect(settingsFor({}).simulated).toBe(false);
  },
  'overrides-win': () => {
    const settings = settingsFor({ SAS_EVIDENCE: 'off' }, { overrides: { SAS_EVIDENCE: 'on', SAS_CLEANUP_FAILURE: 'warn' } });
    expect(settings.evidence).toBe('on');
    expect(settings.cleanupFailure).toBe('warn');
    expect(process.env.SAS_EVIDENCE).toBeUndefined();
    expect(overlay(reader({ SAS_STATE_DIR: 'a' }), { SAS_STATE_DIR: 'b' }).get('SAS_STATE_DIR')).toBe('b');
    expect(overlay(reader({ SAS_STATE_DIR: 'a' }), { SAS_OTHER: 'x' }).get('SAS_STATE_DIR')).toBe('a');
  },
  'preflight-setting': () => {
    expect(settingsFor().preflight).toBe(true);
    expect(settingsFor({ SAS_PREFLIGHT: 'false' }).preflight).toBe(false);
    expect(() => settingsFor({ SAS_PREFLIGHT: 'ture' })).toThrow(/SAS_PREFLIGHT/);
  },
  'cleanup-failure-setting': () => {
    expect(settingsFor().cleanupFailure).toBe('fail');
    expect(settingsFor({ SAS_CLEANUP_FAILURE: 'WARN' }).cleanupFailure).toBe('warn');
    expect(() => settingsFor({ SAS_CLEANUP_FAILURE: 'ignore' })).toThrow(/SAS_CLEANUP_FAILURE must be one of "fail", "warn"/);
  },
  'app-mode-setting': () => {
    expect(settingsFor().appMode).toBe('auto');
    expect(settingsFor({ SAS_APP_MODE: 'attach' }).appMode).toBe('attach');
    expect(settingsFor({ SAS_APP_MODE: 'attach' }, { simulator: true }).appMode).toBe('launch');
    expect(() => settingsFor({ SAS_APP_MODE: 'open' }, { simulator: true })).toThrow(/SAS_APP_MODE/);
  },
  'evidence-setting': () => {
    expect(settingsFor()).toMatchObject({ evidence: 'failure', evidenceSteps: false });
    expect(settingsFor({ SAS_EVIDENCE: 'steps' })).toMatchObject({ evidence: 'failure', evidenceSteps: true });
    expect(settingsFor({ SAS_EVIDENCE: 'on' })).toMatchObject({ evidence: 'on', evidenceSteps: false });
    expect(settingsFor({ SAS_DESKTOP_EVIDENCE: 'steps' })).toMatchObject({ evidence: 'failure', evidenceSteps: true });
    expect(settingsFor({ SAS_EVIDENCE: 'off', SAS_DESKTOP_EVIDENCE: 'steps' })).toMatchObject({ evidence: 'off', evidenceSteps: false });
    expect(() => settingsFor({ SAS_EVIDENCE: 'always' })).toThrow(ConfigurationError);
    expect(settingsFor({ SAS_EVIDENCE: 'steps' }).run.shouldCaptureEvidence(true)).toBe(true);
    expect(settingsFor({ SAS_EVIDENCE: 'steps' }).run.shouldCaptureEvidence(false)).toBe(false);
    expect(settingsFor({ SAS_EVIDENCE: 'on' }).run.shouldCaptureEvidence(false)).toBe(true);
    expect(settingsFor({ SAS_EVIDENCE: 'off' }).run.shouldCaptureEvidence(true)).toBe(false);
  },
  'run-namespace': () => {
    const settings = settingsFor();
    expect(settings.run.runId).toBe(RUN_ID);
    expect(settings.run.namespacePrefix).toBe(`AUTO_${RUN_ID}`);
    expect(resolveSettings({ env: reader({ SAS_NAMESPACE_PATTERN: 'TST_{runId}' }), runId: RUN_ID }).run.ns('x')).toBe(`TST_${RUN_ID}_x`);
  },
  'desktop-setting-errors': () => {
    expect(() => settingsFor({ SAS_DESKTOP_TRANSPORT: 'telepathy' })).toThrow(/SAS_DESKTOP_TRANSPORT/);
    expect(() => settingsFor({ SAS_DESKTOP_TIMEOUT_MS: '0' })).toThrow(/SAS_DESKTOP_TIMEOUT_MS/);
  },
  'can-run-desktop-yes': () => {
    const real = { simulated: false, desktop: { transport: 'powershell' } } as never;
    expect(canRunDesktop(real, 'win32')).toEqual({ ok: true });
    expect(canRunDesktop({ simulated: true, desktop: { transport: 'powershell' } } as never, 'linux')).toEqual({ ok: true });
    expect(canRunDesktop({ simulated: false, desktop: { transport: 'remote' } } as never, 'darwin')).toEqual({ ok: true });
  },
  'can-run-desktop-no': () => {
    const real = { simulated: false, desktop: { transport: 'powershell' } } as never;
    for (const platform of ['linux', 'darwin'] as const) {
      const answer = canRunDesktop(real, platform);
      expect(answer.ok).toBe(false);
      if (!answer.ok) for (const hint of ['Windows', 'SAS_DESKTOP_TRANSPORT=remote', 'SAS_DESKTOP_SIMULATOR=true', 'skipped, not run']) expect(answer.reason).toContain(hint);
    }
  },
});

// ---------------------------------------------------------------------------------------------------------------- standIn.spec.ts (function-level tests)

group('stand-in', {
  'publishes-and-restores': () => {
    const who = standInIdentity();
    const target: NodeJS.ProcessEnv = { SAS_USER: 'real.person', SAS_SMC_PROFILE: 'Prod Metadata Server', UNRELATED: 'x' };
    const restore = publishStandInEnvironment(target);
    expect(target).toMatchObject({ SAS_USER: who.user, SAS_PASSWORD: who.password, SAS_SMC_PROFILE: who.smcProfile, SAS_EG_PROFILE: who.egProfile, UNRELATED: 'x' });
    restore();
    expect(target).toEqual({ SAS_USER: 'real.person', SAS_SMC_PROFILE: 'Prod Metadata Server', UNRELATED: 'x' });
  },
  'explicit-setting-left-alone': () => {
    const target: NodeJS.ProcessEnv = { SAS_SMC_PROFILE: 'Chosen By The Test' };
    const restore = publishStandInEnvironment(target, new Set(['SAS_SMC_PROFILE']));
    expect(target.SAS_SMC_PROFILE).toBe('Chosen By The Test');
    expect(target.SAS_USER).toBe(standInIdentity().user);
    restore();
    expect(target).toEqual({ SAS_SMC_PROFILE: 'Chosen By The Test' });
  },
  'identity-is-stand-ins-own': () => {
    const fake = startFakeDesktop();
    expect(standInIdentity()).toEqual({ user: fake.smc.options.accounts[0]?.user, password: fake.smc.options.accounts[0]?.password, smcProfile: fake.smc.options.profiles[0], egProfile: fake.eg.options.profiles[0] });
  },
  // The fourth standIn test runs inside desktopTest, whose worker options this project fixes differently;
  // it is covered by the nested spec "stand-in-desktop" in fixture-behaviour.feature.
});

// ---------------------------------------------------------------------------------------------------------------- preflight.spec.ts

function preflightInput(values: Record<string, string> = {}, simulated = true, overrides: Record<string, string> = {}) {
  const dir = tempDir();
  const fake = startFakeDesktop();
  const settings = settingsFor({ SAS_STATE_DIR: path.join(dir, 'state'), SAS_AUDIT_FILE: path.join(dir, 'audit.jsonl'), ...values }, { simulator: simulated, overrides });
  return { dir, fake, settings, session: fake.session(), credentials: new CredentialSource(settings.env, simulated ? fake : undefined, settings.explicit), guard: new LogonGuard({ env: settings.env }) };
}

function preflightStub(answers: Record<string, unknown | Error>): DesktopTransport {
  return {
    request: async (command: DesktopCommand) => {
      const answer = answers[command.op];
      if (answer instanceof Error) throw answer;
      return answer ?? null;
    },
    close: async () => undefined,
  };
}

group('preflight', {
  'green-gate': async () => {
    const report = await runDesktopPreflight(preflightInput());
    expect(report?.ok).toBe(true);
    expect(report?.rows.map((r) => r.name)).toEqual(['environment', 'state-dir', 'audit-log', 'credentials:smc', 'credentials:eg', 'desktop-bridge', 'desktop-session']);
    expect(report?.rows.every((r) => r.status === 'ok')).toBe(true);
    expect(report?.table).toContain('CHECK');
  },
  'gate-off': async () => {
    const i = preflightInput({ SAS_PREFLIGHT: 'false', SAS_ENVIRONMENT: 'nowhere-at-all' }, false);
    expect(await runDesktopPreflight(i)).toBeUndefined();
  },
  'red-gate-reports-all': async () => {
    const dir = tempDir();
    const blocker = path.join(dir, 'a-file');
    fs.writeFileSync(blocker, 'x');
    const i = preflightInput({ SAS_STATE_DIR: path.join(blocker, 'state') }, true, { SAS_ENVIRONMENT: 'nowhere' });
    const error = (await runDesktopPreflight(i).catch((e: unknown) => e)) as PreflightFailed;
    expect(error).toBeInstanceOf(PreflightFailed);
    expect(error.report.rows.filter((r) => r.status === 'FAILED').map((r) => r.name).sort()).toEqual(['environment', 'state-dir']);
    expect(error.message).toContain('2 of ');
    expect(error.message).toContain('declare the environment in the environments file');
    expect(error.message).toContain('SAS_STATE_DIR');
    expect(error.message).toContain('no test was started');
    expect(error.report.rows.find((r) => r.name === 'desktop-bridge')?.status).toBe('ok');
  },
  'red-gate-cooldown': async () => {
    const i = preflightInput();
    const login = i.credentials.for('smc');
    new LogonGuard({ env: i.settings.env }).recordRejection(i.settings.environmentName, login, 'Invalid user ID or password');
    const error = (await runDesktopPreflight(i).catch((e: unknown) => e)) as PreflightFailed;
    expect(error).toBeInstanceOf(PreflightFailed);
    const row = error.report.rows.find((r) => r.name === 'credentials:smc');
    expect(row?.status).toBe('FAILED');
    expect(row?.detail).toContain('logon NOT attempted');
    expect(error.message).toContain('SAS_SMC_USER');
    expect(error.report.rows.find((r) => r.name === 'credentials:eg')?.status).toBe('ok');
  },
  'red-gate-half-login': async () => {
    const i = preflightInput({}, true, { SAS_SMC_USER: 'someone' });
    const error = (await runDesktopPreflight(i).catch((e: unknown) => e)) as PreflightFailed;
    const row = error.report.rows.find((r) => r.name === 'credentials:smc');
    expect(row?.status).toBe('FAILED');
    expect(row?.detail).toContain('SAS_SMC_PASSWORD');
    expect(error.message).not.toContain('someone-secret');
  },
  'dead-bridge': async () => {
    const session = new DesktopSession(preflightStub({ ping: new DesktopTransportError('the bridge process exited', 'BRIDGE_EXITED') }));
    const [bridge] = desktopHealthChecks(session, false);
    await expect(Promise.resolve(bridge?.run())).rejects.toThrow(/bridge process exited/);
    expect(bridge?.hint).toContain('npm run doctor');
  },
  'locked-desktop': async () => {
    const info = { os: 'Windows', sessionName: 'RDP-Tcp#1', userInteractive: true, desktopAccessible: false, uiaAvailable: true, topLevelWindows: 0 };
    const session = new DesktopSession(preflightStub({ ping: { bridge: 'b', version: 1 }, environment: info }));
    const [, desktop] = desktopHealthChecks(session, false);
    expect(await desktop?.run()).toMatchObject({ ok: false, detail: 'the desktop is locked or disconnected' });
    const service = new DesktopSession(preflightStub({ environment: { ...info, desktopAccessible: true, userInteractive: false, uiaAvailable: false } }));
    const [, bad] = desktopHealthChecks(service, false);
    expect(await bad?.run()).toMatchObject({ ok: false, detail: 'not an interactive session; UI Automation is not available' });
    expect(desktop?.hint).toContain('unlock');
  },
  'login-not-configured': () => {
    const i = preflightInput({}, false);
    const [smc] = credentialChecks(['smc'], i.credentials, i.guard, i.settings.environmentName);
    expect(smc?.skip?.()).toContain('no login configured');
    expect(i.credentials.available('smc')).toBe(false);
    expect(() => i.credentials.for('smc')).toThrow(/no user name for smc/);
  },
  'login-sources': () => {
    const real = preflightInput({ SAS_USER: 'real.person', SAS_PASSWORD: ['Zx9', 'real', 'login'].join('-') }, false);
    expect(real.credentials.for('eg').user).toBe('real.person');
    expect(real.credentials.for('eg').source).toBe('SAS_USER / SAS_PASSWORD');
    const ignored = preflightInput({ SAS_USER: 'real.person', SAS_PASSWORD: ['Zx9', 'real', 'login'].join('-') });
    expect(ignored.credentials.for('eg').user).toBe('sasdemo');
    expect(ignored.credentials.for('eg').source).toContain('stand-in');
    const own = preflightInput({}, true, { SAS_EG_USER: 'e', SAS_EG_PASSWORD: ['Zx9', 'eg', 'login'].join('-') });
    expect(own.credentials.for('eg').user).toBe('e');
    expect(own.credentials.for('smc').source).toContain('stand-in');
    expect(preflightChecks(preflightInput()).map((c) => c.name)).toContain('credentials:smc');
  },
  'login-never-printed': () => {
    const secret = ['Zx9', randomUUID()].join('-');
    const login = new Credentials({ application: 'smc', user: 'u', password: secret });
    expect(JSON.stringify(login)).not.toContain(secret);
    expect(String(login)).not.toContain(secret);
    expect(reader({}).has('SAS_PASSWORD')).toBe(false);
  },
});

// ---------------------------------------------------------------------------------------------------------------- nested spec sources
// Each source is the corresponding tests/fixtures spec, transcribed with the same fixtures, settings and
// assertions; it is written into tests/fixtures/ so its relative imports resolve exactly as the original's did.

nestedSpecs['cleanup-warn'] = `
import { desktopTest as test } from '../../src/fixtures';
import { settings } from './desktopSupport';
test.use({ desktopSimulator: true, sasSettings: settings({ SAS_CLEANUP_FAILURE: 'warn' }) });
test('the same failing undo only warns, so the test passes @sas-desktop', async ({ cleanup }) => {
  cleanup.register({ type: 'group', name: 'stuck-too', undo: () => { throw new Error('the group is in use'); } });
});
`;

nestedSpecs['evidence-off'] = `
import { desktopExpect as expect, desktopTest as test } from '../../src/fixtures';
import { evidenceFiles, settings, slug } from './desktopSupport';
test.use({ desktopSimulator: true, sasSettings: settings({ SAS_EVIDENCE: 'off', SAS_DESKTOP_EVIDENCE: 'steps' }) });
test.describe.configure({ mode: 'serial' });
test('leaves nothing automatic @sas-desktop', async ({ eg, desktopSession }) => {
  await eg.mainWindow.getByName('Connect').click();
  expect(desktopSession.evidenceFiles.filter((f) => f.label === 'click')).toEqual([]);
});
test('nothing was kept for the previous test @sas-desktop', async ({ runContext }) => {
  expect(evidenceFiles(runContext.runId).filter((f) => f.includes(slug('leaves nothing automatic @sas-desktop')))).toEqual([]);
});
`;

nestedSpecs['evidence-on'] = `
import { desktopExpect as expect, desktopTest as test } from '../../src/fixtures';
import { evidenceFiles, settings, slug } from './desktopSupport';
test.use({ desktopSimulator: true, sasSettings: settings({ SAS_EVIDENCE: 'on' }) });
test.describe.configure({ mode: 'serial' });
test('keeps a screenshot of a passed test @sas-desktop', async ({ smcApp }) => {
  await expect(smcApp.window(/Connection Profile/i)).toExist();
});
test('the screenshot was taken while the program was still open (before it was closed) @sas-desktop', async ({ fakeDesktop }) => {
  const ops = (fakeDesktop?.desktop.calls ?? []).map((c) => c.op);
  const shot = ops.indexOf('screenshot');
  const close = ops.indexOf('close');
  expect(shot, 'a screenshot was taken').toBeGreaterThanOrEqual(0);
  expect(close, 'the program was closed').toBeGreaterThanOrEqual(0);
  expect(shot, 'the screenshot comes first: it shows the screen as the test left it').toBeLessThan(close);
});
test('the screenshot is there, under the run folder @sas-desktop', async ({ runContext }) => {
  const mine = evidenceFiles(runContext.runId).filter((f) => f.includes(slug('keeps a screenshot of a passed test @sas-desktop')));
  expect(mine).toHaveLength(1);
  expect(mine[0]).toMatch(/\\.png$/);
});
`;

nestedSpecs['evidence-steps'] = `
import { desktopExpect as expect, desktopTest as test } from '../../src/fixtures';
import { settings } from './desktopSupport';
test.use({ desktopSimulator: true, sasSettings: settings({ SAS_EVIDENCE: 'steps' }) });
test('a screenshot is taken after a step that may change something, not after a read @sas-desktop', async ({ eg, desktopSession }) => {
  const before = desktopSession.evidenceFiles.length;
  await expect(eg.mainWindow.getByName('Connect')).toBeEnabled();
  await eg.mainWindow.getByName('Connect').resolve();
  expect(desktopSession.evidenceFiles.length).toBe(before);
  await eg.mainWindow.getByName('Connect').click();
  expect(desktopSession.evidenceFiles.length).toBe(before + 1);
});
`;

nestedSpecs['fixtures-worker'] = `
import { readAudit } from '../../src/core';
import { desktopExpect as expect, desktopTest as test, sampleProjectPath } from '../../src/fixtures';
import { settings } from './desktopSupport';
test.use({ desktopSimulator: true, sasSettings: settings({ SAS_EVIDENCE: 'failure' }) });
test('the environment is the declared "simulator" one, the run has a namespace, and the session answers', async ({ environment, runContext, desktopSession, desktopSettings, vars, fakeDesktop }) => {
  expect(environment).toMatchObject({ name: 'simulator', kind: 'nonprod' });
  expect(desktopSettings.simulated).toBe(true);
  expect(runContext.runId).toMatch(/^[A-Za-z0-9]{3,24}$/);
  expect(runContext.runId).toBe(process.env.SAS_RUN_ID);
  expect(vars.get('runId')).toBe(runContext.runId);
  expect(vars.interpolate('{{namespace}}_x')).toBe(runContext.namespacePrefix + '_x');
  expect((await desktopSession.ping()).bridge).toBeTruthy();
  expect(fakeDesktop).toBeDefined();
  expect(Object.keys(fakeDesktop?.eg.options.projects ?? {})).toContain(sampleProjectPath(runContext));
});
test('every step passes the safety policy and is audited under this run', async ({ smcLoggedOn, smc, safetyPolicy, runContext }) => {
  void smcLoggedOn;
  await smc.openPlugin('User Manager');
  const records = readAudit(safetyPolicy.audit.file, { runId: runContext.runId, environment: 'simulator' });
  expect(records.some((r) => r.driver === 'sas-smc' && r.operation === 'logon' && r.outcome === 'ok')).toBe(true);
  expect(records.some((r) => r.driver === 'sas-smc' && r.operation === 'openPlugin' && r.target === 'User Manager')).toBe(true);
  expect(JSON.stringify(records)).not.toMatch(/password"\\s*:\\s*"[^*]/i);
});
`;

nestedSpecs['fixtures-app'] = `
import { desktopExpect as expect, desktopTest as test, sampleProgramName, sampleProjectPath } from '../../src/fixtures';
import { alive, settings } from './desktopSupport';
test.use({ desktopSimulator: true, sasSettings: settings({ SAS_EVIDENCE: 'failure' }) });
test('smcApp is launched but NOT logged on; smc is the wrapper around the same program', async ({ smcApp, smc, fakeDesktop }) => {
  expect(smc.app).toBe(smcApp);
  await expect(smcApp.window(/Connection Profile/i)).toExist();
  expect(fakeDesktop?.smc.attempts).toEqual([]);
  expect(smcApp.launched).toBe(true);
});
test('smcLoggedOn is logged on through the logon guard: the navigation tree is there and one accepted attempt was made', async ({ smcLoggedOn, smc, fakeDesktop }) => {
  expect(smc.app).toBe(smcLoggedOn);
  await expect(smc.mainWindow.getByRole('Tree')).toExist();
  expect(fakeDesktop?.smc.attempts.at(-1)).toEqual({ user: 'sasdemo', accepted: true });
  expect(await smc.findUser('sasdemo')).toBe('sasdemo');
});
test('egApp is NOT connected; egLoggedOn is; eg is the wrapper', async ({ egApp, eg }) => {
  await expect(eg.mainWindow.getByName('Connect')).toBeEnabled();
  await expect(eg.mainWindow.getByName(/^Connected to/)).not.toExist();
  expect(eg.app).toBe(egApp);
});
test('egLoggedOn connects and can open a project of this run', async ({ egLoggedOn, eg, runContext }) => {
  await expect(eg.mainWindow.getByName(/^Connected to/)).toExist();
  expect(eg.app).toBe(egLoggedOn);
  await eg.openProject(sampleProjectPath(runContext));
  await expect(eg.mainWindow).toHaveTitle(/Sales/);
});
test('egCom is connected through the automation object model', async ({ egCom, runContext }) => {
  expect(egCom.progId).toBe('SASEGObjectModel.Application.8.3');
  expect(await egCom.openProject(sampleProjectPath(runContext))).toBe(runContext.ns('Sales') + '.egp');
  expect((await egCom.programStatus(sampleProgramName(runContext, 'Program'))).status).toBe('NotRun');
});
test.describe('the programs a test started are closed at its end', () => {
  test.describe.configure({ mode: 'serial' });
  test('start both programs and the COM driver', async ({ smcLoggedOn, egLoggedOn, egCom, fakeDesktop }) => {
    void smcLoggedOn;
    void egLoggedOn;
    void egCom;
    expect(alive(fakeDesktop, 'sasmc')).toBe(true);
    expect(alive(fakeDesktop, 'SEGuide')).toBe(true);
  });
  test('none is left running by the previous test', async ({ fakeDesktop }) => {
    expect(alive(fakeDesktop, 'sasmc')).toBe(false);
    expect(alive(fakeDesktop, 'SEGuide')).toBe(false);
    expect(fakeDesktop?.eg.com.quitCalls).toBeGreaterThanOrEqual(1);
  });
});
`;

nestedSpecs['fixtures-cleanup'] = `
import * as path from 'node:path';
import { readCreatedEvents } from '../../src/core';
import { desktopExpect as expect, desktopTest as test } from '../../src/fixtures';
import { STATE, alive, settings } from './desktopSupport';
test.use({ desktopSimulator: true, sasSettings: settings({ SAS_EVIDENCE: 'failure' }) });
const undonePassing: string[] = [];
test.describe('after a passing test', () => {
  test.describe.configure({ mode: 'serial' });
  test('registers what it created', async ({ cleanup, runContext }) => {
    cleanup.register({ type: 'folder', name: runContext.ns('made-by-a-test'), undo: () => void undonePassing.push('made-by-a-test') });
    expect(undonePassing).toEqual([]);
  });
  test('it was undone, and the orphan record was closed', async ({ runContext }) => {
    expect(undonePassing).toEqual(['made-by-a-test']);
    const mine = readCreatedEvents(path.resolve(STATE)).filter((e) => e.name === runContext.ns('made-by-a-test'));
    expect(mine.map((e) => e.event)).toEqual(['created', 'removed']);
  });
});
const undoneFailing: string[] = [];
test.describe('after a failing test', () => {
  test.describe.configure({ mode: 'serial' });
  test('fails on purpose after registering a clean-up', async ({ cleanup }) => {
    test.fail(true, 'the test body fails; its clean-up must still run');
    cleanup.register({ type: 'user', name: 'x', undo: () => void undoneFailing.push('after-failure') });
    expect(1, 'the failure').toBe(2);
  });
  test('the clean-up ran anyway', async () => {
    expect(undoneFailing).toEqual(['after-failure']);
  });
});
const seenOpen: boolean[] = [];
test.describe('while the program is still open', () => {
  test.describe.configure({ mode: 'serial' });
  test('an undo can still use the program', async ({ smcLoggedOn, cleanup, fakeDesktop }) => {
    void smcLoggedOn;
    cleanup.register({ type: 'user', name: 'y', undo: () => void seenOpen.push(alive(fakeDesktop, 'sasmc')) });
  });
  test('it found the program open, and the program is closed now', async ({ fakeDesktop }) => {
    expect(seenOpen).toEqual([true]);
    expect(alive(fakeDesktop, 'sasmc')).toBe(false);
  });
});
test('a clean-up that fails FAILS its test (SAS_CLEANUP_FAILURE=fail, the default)', async ({ cleanup }) => {
  test.fail(true, 'the undo throws, so the test must fail in its teardown');
  cleanup.register({ type: 'group', name: 'stuck', undo: () => { throw new Error('the group is in use'); } });
});
`;

nestedSpecs['fixtures-evidence'] = `
import { desktopExpect as expect, desktopTest as test } from '../../src/fixtures';
import { evidenceFiles, settings, slug } from './desktopSupport';
test.use({ desktopSimulator: true, sasSettings: settings({ SAS_EVIDENCE: 'failure' }) });
test.describe.configure({ mode: 'serial' });
test('passes and leaves nothing', async ({ smcApp }) => {
  await expect(smcApp.window(/Connection Profile/i)).toExist();
});
test('what the passing test left', async ({ runContext }) => {
  expect(evidenceFiles(runContext.runId).filter((f) => f.includes(slug('passes and leaves nothing')))).toEqual([]);
});
`;

nestedSpecs['gate'] = `
import { desktopTest as test } from '../../src/fixtures';
import { settings } from './desktopSupport';
test.skip(process.platform === 'win32', 'on Windows a real desktop can be reached, so there is nothing to skip');
test.use({ desktopSimulator: false, sasSettings: settings({ SAS_DESKTOP_TRANSPORT: 'powershell' }) });
test('this body must never run on a machine that cannot host the programs @sas-desktop', async ({ smcApp }) => {
  void smcApp;
  throw new Error('the gate should have skipped this test before any fixture started');
});
`;

nestedSpecs['wrong-password'] = `
import * as fs from 'node:fs';
import * as path from 'node:path';
import { desktopExpect as expect, desktopTest as test } from '../../src/fixtures';
import { settings } from './desktopSupport';
const wrong = 'wrong-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2) + '-Zx9';
const state = path.join('test-results', 'sas-state-wrong-' + process.pid);
test.use({ desktopSimulator: true, sasSettings: settings({ SAS_STATE_DIR: state, SAS_SMC_USER: 'sasdemo', SAS_SMC_PASSWORD: wrong }) });
test.describe.configure({ mode: 'serial' });
test.fail('the first test fails: the logon is rejected, once @sas-desktop', async ({ smcLoggedOn }) => {
  void smcLoggedOn;
});
test.fail('the next one fails too, and the logon guard stops it before anything is typed @sas-desktop', async ({ smcLoggedOn }) => {
  void smcLoggedOn;
});
test('at most one logon was ever typed, a marker was written, and no password is in it @sas-desktop', async ({ fakeDesktop, desktopSession }) => {
  expect(fakeDesktop?.smc.attempts.length ?? 0).toBeLessThanOrEqual(1);
  const marker = fs.readFileSync(path.resolve(state, 'logon-failed.json'), 'utf8');
  expect(marker).toContain('sasdemo');
  expect(marker).not.toContain(wrong);
  expect(await desktopSession.listWindows(), 'no window of the console is left on the screen').toEqual([]);
});
`;

nestedSpecs['sas-test'] = `
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { expect } from '@playwright/test';
import { PolicyViolation, readAudit } from '../../src/core';
import { sasTest as test } from '../../src/fixtures';
import { FAKE_TOOL_SOURCE } from '../process/helpers';
import { settings } from './desktopSupport';
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sas-tools-file-'));
const toolsFile = path.join(dir, 'tools.json');
fs.writeFileSync(toolsFile, JSON.stringify({ tools: { 'print-two-lines': { command: process.execPath, kind: 'read', fixedArgs: [FAKE_TOOL_SOURCE, 'out=first', 'out=second'], options: {}, exitCodes: { '0': { meaning: 'success', ok: true } }, parse: 'lines' } } }));
test.use({ desktopSimulator: false, sasSettings: settings({ SAS_ENVIRONMENT: 'simulator', SAS_BATCH_TOOLS_FILE: toolsFile, SAS_TOOL_DIRS: path.dirname(process.execPath) }) });
test('it is not skipped where no desktop can be reached, and it has no desktop in it', async ({ environment, desktopSettings, runContext }, testInfo) => {
  expect(testInfo.status).not.toBe('skipped');
  expect(desktopSettings.simulated).toBe(false);
  expect(environment).toMatchObject({ name: 'simulator', kind: 'nonprod' });
  expect(runContext.ns('X')).toMatch(/^AUTO_/);
});
test('sasProcess runs a program through the policy and writes one audit record, with the arguments as an array', async ({ sasProcess, safetyPolicy, runContext }) => {
  const result = await sasProcess.run({ command: process.execPath, args: [FAKE_TOOL_SOURCE, 'out=hello; echo not-a-shell'], kind: 'read', local: true, operation: 'fixture:read' });
  expect(result.exitCode).toBe(0);
  expect(result.stdout).toBe('hello; echo not-a-shell\\n');
  const records = readAudit(safetyPolicy.audit.file, { runId: runContext.runId }).filter((r) => r.operation === 'fixture:read');
  expect(records).toHaveLength(1);
  expect(records[0]).toMatchObject({ driver: 'sas-process', environment: 'simulator', kind: 'read', outcome: 'ok' });
});
test("sasProcess refuses a change outside the run's namespace before the program starts; inside it the policy lets it through", async ({ sasProcess, runContext }) => {
  const marker = path.join(dir, 'ran');
  const run = (target: string) => sasProcess.run({ command: process.execPath, args: [FAKE_TOOL_SOURCE, 'child=' + marker, 'exit=0'], kind: 'update', target, local: true });
  await expect(run('Somebody Else')).rejects.toBeInstanceOf(PolicyViolation);
  expect(fs.existsSync(marker)).toBe(false);
  const allowed = await sasProcess.run({ command: process.execPath, args: [FAKE_TOOL_SOURCE, 'out=ok'], kind: 'update', target: runContext.ns('Mine'), local: true });
  expect(allowed.exitCode).toBe(0);
});
test('sasTools holds a BatchToolRunner for every table in SAS_BATCH_TOOLS_FILE, and it runs on the same policy', async ({ sasTools, safetyPolicy, runContext }) => {
  expect(Object.keys(sasTools)).toEqual(['print-two-lines']);
  const result = await sasTools['print-two-lines']!.runOrThrow();
  expect(result).toMatchObject({ ok: true, exitCode: 0, data: ['first', 'second'], verified: false });
  const record = readAudit(safetyPolicy.audit.file, { runId: runContext.runId }).find((r) => r.operation.includes('print-two-lines'));
  expect(record).toMatchObject({ driver: 'sas-process', outcome: 'ok' });
});
test('sasProcess finds a bare tool name only in SAS_TOOL_DIRS', async ({ sasProcess }) => {
  expect(sasProcess.toolDirs).toEqual([path.dirname(process.execPath)]);
  const missing = sasProcess.run({ command: 'no-such-sas-tool', kind: 'read', local: true });
  await expect(missing).rejects.toMatchObject({ code: 'tool-not-found' });
});
`;

nestedSpecs['sas-test-desktop'] = `
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { expect } from '@playwright/test';
import { readAudit } from '../../src/core';
import { desktopTest as test } from '../../src/fixtures';
import { FAKE_TOOL_SOURCE } from '../process/helpers';
import { settings } from './desktopSupport';
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sas-tools-file-'));
const toolsFile = path.join(dir, 'tools.json');
fs.writeFileSync(toolsFile, JSON.stringify({ tools: { 'print-one': { command: process.execPath, kind: 'read', fixedArgs: [FAKE_TOOL_SOURCE, 'out=one'], options: {}, exitCodes: { '0': { meaning: 'success', ok: true } }, parse: 'lines' } } }));
test.use({ desktopSimulator: true, sasSettings: settings({ SAS_BATCH_TOOLS_FILE: toolsFile }) });
test('the command-line fixtures are there too, next to the desktop @sas-cli @sas-desktop', async ({ sasProcess, sasTools, safetyPolicy, desktopSession, fakeDesktop }) => {
  expect((await desktopSession.ping()).bridge).toBeTruthy();
  expect(fakeDesktop).toBeDefined();
  const result = await sasProcess.run({ command: process.execPath, args: [FAKE_TOOL_SOURCE, 'out=both'], kind: 'read', local: true, operation: 'fixture:both' });
  expect(result.stdout).toBe('both\\n');
  expect(Object.keys(sasTools)).toEqual(['print-one']);
  expect(readAudit(safetyPolicy.audit.file).some((r) => r.operation === 'fixture:both')).toBe(true);
});
`;

nestedSpecs['stand-in-desktop'] = `
import { desktopExpect as expect, desktopTest as test } from '../../src/fixtures';
import { settings } from './desktopSupport';
test.use({ desktopSimulator: true, sasSettings: settings() });
test("in a desktopTest the environment carries the stand-in's values for the test: a converted recording that reads them works unchanged", async ({ fakeDesktop }) => {
  expect(process.env.SAS_USER).toBe(fakeDesktop?.smc.options.accounts[0]?.user);
  expect(process.env.SAS_PASSWORD).toBe(fakeDesktop?.smc.options.accounts[0]?.password);
  expect(process.env.SAS_SMC_PROFILE).toBe(fakeDesktop?.smc.options.profiles[0]);
  expect(process.env.SAS_EG_PROFILE).toBe(fakeDesktop?.eg.options.profiles[0]);
});
`;
