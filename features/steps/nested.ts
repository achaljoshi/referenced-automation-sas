import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { test as pwTest } from '@playwright/test';
import { createBdd } from 'playwright-bdd';
import { runPlaywright, type NestedResult } from '../../tests/support/runPlaywright';
import { test } from './fixtures';

// The nested-run harness (Category B, self-referential specs): some framework behaviour is only visible in how a
// FAILING test reports (a masked secret in a step title, a soft assertion collecting failures, a fixture failing a
// test at teardown), so it cannot be asserted from inside the test that exercises it. These steps write a small
// spec to a temp folder and run a real, nested Playwright run on it through tests/support/runPlaywright.ts (which
// stays infrastructure), then assert on what that run reported: each nested test's status, errors, step titles,
// stdout and attachments.
//
// The vocabulary is deliberately generic - no word in it belongs to any one spec - so the sap / sas conversions
// can copy this file and drive their own nested specs with it. Spec-specific Givens (a spec whose source needs
// runtime-built values substituted, say) live in that spec's own step file and reuse the exported state/helpers
// below; every run/assert step is defined here, once. (Copied from the ui repo's harness, as its header invites;
// the SAS support runner additionally substitutes __UTILS__, __PW__ and __ROOT__ for this repo's nested specs.)
const { Given, When, Then } = createBdd(test);

export interface NestedState {
  /** File name -> spec source, as registered by the Given steps (the source's `__FRAMEWORK__` placeholder is
   *  replaced with the built framework's path by runPlaywright, exactly as the old specs relied on). */
  specs: Record<string, string>;
  /** Extra fragment for the nested run's generated config (the text after `outputDir` in runPlaywright's config). */
  config: string;
  /** Environment variables the nested run must see, applied to process.env for the run and removed afterwards. */
  env: Record<string, string>;
  /** Env var name -> a path inside a fresh temp folder that does NOT exist yet (for marker-file assertions). */
  envFiles: Record<string, string>;
  results?: Map<string, NestedResult>;
}

export const nestedState: NestedState = { specs: {}, config: '', env: {}, envFiles: {} };

export function resetNested(): void {
  nestedState.specs = {};
  nestedState.config = '';
  nestedState.env = {};
  nestedState.envFiles = {};
  nestedState.results = undefined;
}

export function registerNestedSpec(name: string, source: string): void {
  nestedState.specs[name] = source;
}

export function nestedResult(title: string): NestedResult {
  if (!nestedState.results) throw new Error('No nested run yet: a "When I run the nested specs" step must come first');
  const result = nestedState.results.get(title);
  if (!result)
    throw new Error(
      `The nested run reported no test titled "${title}". It reported: ${[...nestedState.results.keys()].join(' | ') || '(none)'}`,
    );
  return result;
}

/** Everything a reporter could show for one nested test: step titles, stdout and errors, joined. */
export const everythingSeen = (result: NestedResult): string => [...result.steps, result.stdout, ...result.errors].join('\n');

function check(condition: boolean, message: string): void {
  if (!condition) throw new Error(message);
}

// ---- Given: building the nested run ----

Given('a new nested run', () => {
  resetNested();
});

Given('a nested spec {string}:', ({}, name: string, source: string) => {
  registerNestedSpec(name, source);
});

Given('the nested run config fragment is {string}', ({}, fragment: string) => {
  nestedState.config = fragment;
});

Given('the nested environment variable {string} is {string}', ({}, name: string, value: string) => {
  nestedState.env[name] = value;
});

Given('the nested environment variable {string} points at a file that does not exist yet', ({}, name: string) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nested-marker-'));
  const file = path.join(dir, name.toLowerCase().replace(/[^a-z0-9]+/g, '-'));
  nestedState.env[name] = file;
  nestedState.envFiles[name] = file;
});

// ---- When: running it ----

When('I run the nested specs', () => {
  // A nested run starts its own Playwright + browser; give this scenario room beyond the project default.
  pwTest.setTimeout(10 * 60 * 1000);
  const saved: Record<string, string | undefined> = {};
  for (const [name, value] of Object.entries(nestedState.env)) {
    saved[name] = process.env[name];
    process.env[name] = value;
  }
  try {
    const results = runPlaywright(nestedState.specs, nestedState.config);
    nestedState.results = new Map(results.map((r) => [r.title, r]));
  } finally {
    for (const [name, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  }
});

// ---- Then: asserting on what the nested run reported ----

Then('the nested test {string} passed', ({}, title: string) => {
  const result = nestedResult(title);
  check(result.status === 'passed', `Expected the nested test "${title}" to pass, but it was ${result.status}:\n${result.errors.join('\n')}`);
});

Then('the nested test {string} failed', ({}, title: string) => {
  const result = nestedResult(title);
  check(result.status === 'failed', `Expected the nested test "${title}" to fail, but it was ${result.status}`);
});

Then('the nested test {string} failed with {int} error(s)', ({}, title: string, count: number) => {
  const result = nestedResult(title);
  check(result.status === 'failed', `Expected the nested test "${title}" to fail, but it was ${result.status}`);
  check(
    result.errors.length === count,
    `Expected the nested test "${title}" to report ${count} error(s), but it reported ${result.errors.length}:\n${result.errors.join('\n---\n')}`,
  );
});

Then('the nested test {string} errors match {string}', ({}, title: string, pattern: string) => {
  const errors = nestedResult(title).errors.join('\n');
  check(new RegExp(pattern).test(errors), `Expected the nested test "${title}" errors to match /${pattern}/, but they were:\n${errors}`);
});

Then('the nested test {string} errors contain {string}', ({}, title: string, text: string) => {
  const errors = nestedResult(title).errors.join('\n');
  check(errors.includes(text), `Expected the nested test "${title}" errors to contain "${text}", but they were:\n${errors}`);
});

Then('the nested test {string} step titles contain {string}', ({}, title: string, text: string) => {
  const steps = nestedResult(title).steps.join('\n');
  check(steps.includes(text), `Expected the nested test "${title}" step titles to contain "${text}", but they were:\n${steps}`);
});

Then('the nested test {string} stdout contains {string}', ({}, title: string, text: string) => {
  const stdout = nestedResult(title).stdout;
  check(stdout.includes(text), `Expected the nested test "${title}" stdout to contain "${text}", but it was:\n${stdout}`);
});

Then('the nested test {string} has the attachment {string}', ({}, title: string, name: string) => {
  const result = nestedResult(title);
  check(
    result.attachments.includes(name),
    `Expected the nested test "${title}" to have the attachment "${name}", but it had: ${result.attachments.join(', ') || '(none)'}`,
  );
});

Then('the file for the nested environment variable {string} exists', ({}, name: string) => {
  const file = nestedState.envFiles[name];
  check(file !== undefined, `No marker file was registered for the nested environment variable "${name}"`);
  check(fs.existsSync(file as string), `Expected the marker file for ${name} (${file}) to exist after the nested run`);
});

Then('the file for the nested environment variable {string} does not exist', ({}, name: string) => {
  const file = nestedState.envFiles[name];
  check(file !== undefined, `No marker file was registered for the nested environment variable "${name}"`);
  check(!fs.existsSync(file as string), `Expected the marker file for ${name} (${file}) NOT to exist after the nested run`);
});
