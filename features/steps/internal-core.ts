import * as fs from 'node:fs';
import * as path from 'node:path';
import { inspect } from 'node:util';
import { expect } from '@playwright/test';
import { createBdd } from 'playwright-bdd';
import { getCorrelationId, withCorrelationId } from '@automation/referenced-automation-utils';
import {
  AuditLog,
  AuditUnavailable,
  BaseDriver,
  CleanupFailed,
  CleanupRegistry,
  ConfigurationError,
  CREATED_OBJECTS_FILE,
  Credentials,
  LogonCooldownError,
  LogonGuard,
  LogonRejectedError,
  PolicyViolation,
  PreflightFailed,
  RunContext,
  activeLogonCooldown,
  assertHostAllowed,
  checkOfDriver,
  clearRegisteredSecrets,
  coreHealthChecks,
  createdObjectsPath,
  credentialVariables,
  credentialsFor,
  defaultAuditFile,
  findOrphans,
  formatPreflightTable,
  generateRunId,
  getRunContext,
  guardedOperation,
  hasCredentials,
  hostOf,
  initRunContext,
  isHostAllowed,
  loadEnvironments,
  logonCooldownMinutes,
  logonMarkerPath,
  maskSecrets,
  namespacePrefix,
  orphansByRun,
  parseEnvironments,
  parseLocation,
  readAudit,
  readCreatedEvents,
  readLogonFailures,
  recordClosed,
  recordCreated,
  resetRunContext,
  runIdTime,
  runPreflight,
  selectedEnvironment,
  selectedEnvironmentName,
  stateDir,
  targetInNamespace,
  writeLogonFailure,
  type AuditEntry,
  type HealthCheck,
  type HealthResult,
  type LogonFailureClass,
  type Operation,
} from '../../src/core';
import { describePlatform, formatPlatform } from '../../src/desktop';
import {
  BatchToolFailed,
  BatchToolRunner,
  ProcessDriver,
  ProcessError,
  describeCommand,
  killProcessTree,
  loadBatchToolSpecs,
  parseBatchToolSpecs,
  parseOutput,
  resolveTool,
  windowsTreeKill,
  type BatchToolSpec,
} from '../../src/process';
import { ENVIRONMENTS, RUN_ID, config, makePolicy, makeRun, registry, tempDir } from '../../tests/core/support';
import { BARE_NAME_NEEDS_UNIX, FAKE_TOOL_SOURCE, LAUNCH_BY_NODE, RecordingGuard, driver, isAlive, realPolicy, toolDir, waitUntil } from '../../tests/process/helpers';
import { test } from './fixtures';

// Internal steps for the CORE + PROCESS slice of the BDD-only conversion (Phase 2b), converted from
// tests/core/{audit,cleanup,runContext,credentials,environments,logonGuard,platform,safetyPolicy,health}.spec.ts and
// tests/process/{batchToolRunner,processDriver}.spec.ts. These call src/core and src/process directly because what they
// check is the library's own guard rails (audit record, clean-up registry, run namespace, credential containment,
// environment/host allow-list, logon cooldown, safety policy, pre-flight, process driver), not a desktop flow a person
// would write. State lives in the module-level world below, reset before every scenario.

const { Given, When, Then, Before, After } = createBdd(test);

interface World {
  dir: string;
  error: unknown;
  text: string;
  texts: string[];
  value: unknown;
  flag: boolean;
  data: Record<string, unknown>;
}

const W: World = { dir: '', error: undefined, text: '', texts: [], value: undefined, flag: false, data: {} };

// The plain specs ran under useCleanSasEnv(): ConfigReader falls back to process.env, and the bdd fixtures publish
// stand-in SAS_* values (SAS_USER/SAS_PASSWORD, the run's SAS_RUN_ID), which would silently change these results.
// Scoped to this group's features (@internal-core): an unscoped hook would also clear the fixture-published
// SAS_* values for every OTHER feature in the project (the generated features interpolate {{env:SAS_*_PROFILE}}).
let savedEnv: Record<string, string | undefined> = {};
Before({ tags: '@internal-core' }, async () => {
  savedEnv = {};
  for (const key of Object.keys(process.env)) {
    if (key.startsWith('SAS_')) {
      savedEnv[key] = process.env[key];
      delete process.env[key];
    }
  }
  clearRegisteredSecrets();
  W.dir = tempDir('sas-bdd-core-');
  W.error = undefined;
  W.text = '';
  W.texts = [];
  W.value = undefined;
  W.flag = false;
  W.data = {};
});
After({ tags: '@internal-core' }, async () => {
  for (const key of Object.keys(process.env)) if (key.startsWith('SAS_') && !(key in savedEnv)) delete process.env[key];
  for (const [key, value] of Object.entries(savedEnv)) if (value !== undefined) process.env[key] = value;
  clearRegisteredSecrets();
  resetRunContext();
});

const err = (): Error => W.error as Error;
const capture = (fn: () => unknown): unknown => {
  try {
    return fn();
  } catch (e) {
    W.error = e;
    return undefined;
  }
};
const captureAsync = async (fn: () => Promise<unknown>): Promise<unknown> => {
  try {
    return await fn();
  } catch (e) {
    W.error = e;
    return undefined;
  }
};

// ---- shared assertions ----

Then('the last internal call failed with a message containing {string}', ({}, part: string) => {
  expect(W.error, 'expected the call to fail').toBeInstanceOf(Error);
  expect(err().message).toContain(part);
});
Then('the last internal call failed matching {string}', ({}, pattern: string) => {
  expect(W.error, 'expected the call to fail').toBeInstanceOf(Error);
  expect(err().message).toMatch(new RegExp(pattern));
});
Then('the last internal call succeeded', () => {
  expect(W.error).toBeUndefined();
});

// ================= audit.spec.ts -> run-lifecycle.feature =================

const auditEntry = (over: Partial<AuditEntry> = {}): AuditEntry => ({
  driver: 'sas-process',
  environment: 'dev',
  operation: 'export-package',
  kind: 'read',
  outcome: 'ok',
  ...over,
});
const auditLogIn = (dir: string, over: ConstructorParameters<typeof AuditLog>[0] = {} as never) =>
  new AuditLog({ file: path.join(dir, 'a.jsonl'), run: makeRun(), env: config(), ...over });

When('I append two audit entries with a fixed clock, one ok with target and duration and one denied', () => {
  const run = makeRun();
  W.data.run = run;
  const log = new AuditLog({ file: path.join(W.dir, 'a.jsonl'), run, env: config(), now: () => new Date('2026-10-23T10:00:00Z') });
  W.data.log = log;
  log.append(auditEntry({ target: '/Shared Data/AUTO_x', durationMs: 42, host: 'h.example.com' }));
  log.append(auditEntry({ outcome: 'denied', reason: 'outside-namespace' }));
});
Then('the audit file has one JSON object per line with time, run id, correlation id, driver, environment, operation, kind, target, outcome and duration', () => {
  const log = W.data.log as AuditLog;
  const run = W.data.run as RunContext;
  const lines = fs.readFileSync(log.file, 'utf8').trimEnd().split('\n');
  expect(lines).toHaveLength(2);
  expect(JSON.parse(lines[0] as string)).toEqual({
    time: '2026-10-23T10:00:00.000Z',
    runId: run.runId,
    correlationId: run.correlationId,
    driver: 'sas-process',
    environment: 'dev',
    operation: 'export-package',
    kind: 'read',
    outcome: 'ok',
    target: '/Shared Data/AUTO_x',
    durationMs: 42,
    host: 'h.example.com',
  });
  expect(readAudit(log.file)).toHaveLength(2);
});

When('I append one audit entry to a fresh log', () => {
  const log = auditLogIn(W.dir);
  W.data.log = log;
  log.append(auditEntry());
});
Then('the audit file is written with mode 0600, owner only', () => {
  if (process.platform === 'win32') return; // POSIX file modes (the spec skips this on Windows)
  const log = W.data.log as AuditLog;
  expect(fs.statSync(log.file).mode & 0o777).toBe(0o600);
});

When('I append an audit entry carrying secrets in its operation, reason, target and detail', () => {
  const credentials = new Credentials({ application: 'smc', user: 'ajoshi', password: 'S3cr3t-Pa55word' });
  const log = auditLogIn(W.dir);
  W.data.log = log;
  log.append(
    auditEntry({
      operation: 'logon with password=<redacted>',
      reason: `failed: bad password ${credentials.reveal()} for user`,
      target: 'https://admin:Sup3rPass@h.example.com/x',
      detail: { password: 'abc12345', nested: { apiKey: 'k-123456', note: `echo ${credentials.reveal()}` }, token: 'tok', exitCode: 1 },
    }),
  );
});
Then('the audit file contains none of the secret values', () => {
  const log = W.data.log as AuditLog;
  const text = fs.readFileSync(log.file, 'utf8');
  for (const secret of ['S3cr3t-Pa55word', 'hunter2hunter2', 'Sup3rPass', 'abc12345', 'k-123456', '"tok"']) expect(text, secret).not.toContain(secret);
});
Then('the recorded detail has the password redacted and keeps the exit code, and the reason has the password masked', () => {
  const log = W.data.log as AuditLog;
  const record = readAudit(log.file)[0];
  expect(record?.detail).toMatchObject({ password: '[REDACTED]', exitCode: 1 });
  expect(record?.reason).toBe('failed: bad password *** for user');
});

Then('the default audit file is test-results\\/sas-audit\\/audit-<runId>.jsonl and SAS_AUDIT_FILE overrides it', () => {
  const run = makeRun();
  expect(path.relative(process.cwd(), defaultAuditFile(run, config()))).toBe(path.join('test-results', 'sas-audit', `audit-${run.runId}.jsonl`));
  const fixed = path.join(tempDir(), 'x', 'audit.jsonl');
  expect(defaultAuditFile(run, config({ SAS_AUDIT_FILE: fixed }))).toBe(fixed);
  const log = new AuditLog({ run, env: config({ SAS_AUDIT_FILE: fixed }) });
  log.append(auditEntry());
  expect(fs.existsSync(fixed)).toBe(true);
});

When('five old audit files exist and I append with keepRuns 3, then append to a fixed file with keepRuns 1', () => {
  const cwd = process.cwd();
  const work = tempDir();
  W.data.work = work;
  process.chdir(work);
  try {
    const folder = path.join(work, 'test-results', 'sas-audit');
    fs.mkdirSync(folder, { recursive: true });
    for (let i = 0; i < 5; i++) {
      const file = path.join(folder, `audit-old${i}.jsonl`);
      fs.writeFileSync(file, '');
      const t = new Date(Date.now() - (10 - i) * 3_600_000);
      fs.utimesSync(file, t, t);
    }
    fs.writeFileSync(path.join(folder, 'notes.txt'), 'not an audit file');
    const run = makeRun();
    W.data.run = run;
    new AuditLog({ run, env: config(), keepRuns: 3 }).append(auditEntry());
    const fixedDir = tempDir();
    W.data.fixedDir = fixedDir;
    for (let i = 0; i < 5; i++) fs.writeFileSync(path.join(fixedDir, `audit-old${i}.jsonl`), '');
    new AuditLog({ file: path.join(fixedDir, 'mine.jsonl'), run, env: config(), keepRuns: 1 }).append(auditEntry());
  } finally {
    process.chdir(cwd);
  }
});
Then('rotation keeps the newest old files, the current file and the notes file, and the fixed file is never rotated', () => {
  const work = W.data.work as string;
  const run = W.data.run as RunContext;
  const left = fs.readdirSync(path.join(work, 'test-results', 'sas-audit')).sort();
  expect(left).toEqual(['audit-old3.jsonl', 'audit-old4.jsonl', `audit-${run.runId}.jsonl`, 'notes.txt'].sort());
  expect(fs.readdirSync(W.data.fixedDir as string)).toHaveLength(6);
});

When('I try to create an audit log with SAS_AUDIT_KEEP_RUNS set to {string}', ({}, value: string) => {
  capture(() => new AuditLog({ run: makeRun(), env: config({ SAS_AUDIT_KEEP_RUNS: value }) }));
});

When('I try to append to an audit log whose path is blocked by a file', () => {
  fs.writeFileSync(path.join(W.dir, 'blocker'), 'x');
  const log = new AuditLog({ file: path.join(W.dir, 'blocker', 'a.jsonl'), run: makeRun(), env: config() });
  capture(() => log.append(auditEntry()));
});
Then('the error is AuditUnavailable and says no privileged action runs without an audit record and to set SAS_AUDIT_FILE', () => {
  expect(W.error).toBeInstanceOf(AuditUnavailable);
  expect(err().message).toContain('No privileged action runs without an audit record');
  expect(err().message).toContain('SAS_AUDIT_FILE');
});

When('I append one ok and one denied audit entry from another driver, then damage the file', () => {
  const log = auditLogIn(W.dir);
  W.data.log = log;
  log.append(auditEntry());
  log.append(auditEntry({ outcome: 'denied', driver: 'sas-com', kind: 'create' }));
});
Then('readAudit filters by outcome, driver and kind and run id, and returns [] for a missing file', () => {
  const log = W.data.log as AuditLog;
  expect(readAudit(log.file, { outcome: 'denied' })).toHaveLength(1);
  expect(readAudit(log.file, { driver: 'sas-process', kind: 'read' })).toHaveLength(1);
  expect(readAudit(log.file, { runId: 'other' })).toHaveLength(0);
  expect(readAudit(path.join(W.dir, 'missing.jsonl'))).toEqual([]);
});
Then('readAudit names the line of the damaged record', () => {
  const log = W.data.log as AuditLog;
  fs.appendFileSync(log.file, '{ broken\n');
  expect(() => readAudit(log.file)).toThrow(/a\.jsonl line 3 is not valid JSON/);
});

// ================= cleanup.spec.ts -> run-lifecycle.feature =================

const cleanupRegistry = (dir: string, over: Partial<ConstructorParameters<typeof CleanupRegistry>[0]> = {}) =>
  new CleanupRegistry({ environment: 'dev', driver: 'sas-process', run: makeRun(), env: config(), stateDir: dir, timeoutMs: 200, graceMs: 100, testName: 'a test', ...over });

When('I register three clean-ups that record their order and run the clean-up', async () => {
  const reg = cleanupRegistry(W.dir);
  W.data.reg = reg;
  const order: string[] = [];
  let running = 0;
  let maxRunning = 0;
  for (const name of ['first', 'second', 'third']) {
    reg.register({
      type: 'group',
      name,
      undo: async () => {
        running++;
        maxRunning = Math.max(maxRunning, running);
        await new Promise((r) => setTimeout(r, 15));
        order.push(name);
        running--;
      },
    });
  }
  W.data.order = order;
  W.data.maxRunning = () => maxRunning;
  W.value = await reg.run();
});
Then('the clean-up undoes newest first, one at a time, reports ok and leaves nothing pending', () => {
  const report = W.value as { ok: boolean; results: { status: string }[] };
  expect(W.data.order).toEqual(['third', 'second', 'first']);
  expect((W.data.maxRunning as () => number)()).toBe(1);
  expect(report.ok).toBe(true);
  expect(report.results.map((r) => r.status)).toEqual(['removed', 'removed', 'removed']);
  expect((W.data.reg as CleanupRegistry).pending).toEqual([]);
});

When('I register a failing clean-up between two working ones and run runAndThrow', async () => {
  const reg = cleanupRegistry(tempDir());
  const done: string[] = [];
  W.data.done = done;
  reg.register({ type: 'folder', name: 'AUTO_x_folder', undo: () => void done.push('folder') });
  reg.register({
    type: 'group',
    name: 'AUTO_x_group',
    undo: () => {
      throw new Error('delete refused: object in use password=<redacted>');
    },
  });
  reg.register({ type: 'library', name: 'AUTO_x_lib', undo: () => void done.push('library') });
  W.error = await reg.runAndThrow().catch((e: unknown) => e);
});
Then('the other clean-ups still ran and the CleanupFailed lists each failure without the password', () => {
  expect(W.data.done).toEqual(['library', 'folder']);
  expect(W.error).toBeInstanceOf(CleanupFailed);
  const error = W.error as CleanupFailed;
  expect(error.report.failed).toHaveLength(1);
  expect(error.message).toContain('1 object(s) could not be removed');
  expect(error.message).toContain('group "AUTO_x_group": failed - delete refused: object in use');
  expect(error.message).not.toContain('hunter2');
  expect(error.message).toContain(RUN_ID);
});

When('I register one clean-up and run the clean-up concurrently and then again', async () => {
  const reg = cleanupRegistry(tempDir());
  let calls = 0;
  reg.register({ type: 'folder', name: 'AUTO_x', undo: () => void calls++ });
  await Promise.all([reg.run(), reg.run()]);
  await reg.run();
  W.data.calls = calls;
});
Then('the undo ran exactly once', () => {
  expect(W.data.calls).toBe(1);
});

When('I register a slow clean-up that stops when aborted, behind a working one, and run the clean-up', async () => {
  const reg = cleanupRegistry(tempDir());
  let aborted = false;
  W.data.aborted = () => aborted;
  const done: string[] = [];
  reg.register({ type: 'folder', name: 'AUTO_x_ok', undo: () => void done.push('ok') });
  reg.register({
    type: 'group',
    name: 'AUTO_x_slow',
    undo: ({ signal }) =>
      new Promise<void>((resolve) => {
        signal.addEventListener('abort', () => {
          aborted = true;
          resolve();
        });
      }),
  });
  W.value = await reg.run();
});
Then('the slow undo was asked to stop, is marked timeout, and the rest continued', () => {
  const report = W.value as { results: { name: string; status: string }[]; failed: { error?: string }[] };
  expect((W.data.aborted as () => boolean)()).toBe(true);
  expect(report.results.map((r) => `${r.name}:${r.status}`)).toEqual(['AUTO_x_slow:timeout', 'AUTO_x_ok:removed']);
  expect(report.failed[0]?.error).toContain('ran out of time after 200 ms');
  expect(report.failed[0]?.error).not.toContain('did not stop');
});

When('I register a clean-up that ignores the abort signal behind one that never starts, and run the clean-up', async () => {
  const reg = cleanupRegistry(tempDir());
  const started: string[] = [];
  W.data.started = started;
  reg.register({ type: 'folder', name: 'AUTO_x_never', undo: () => void started.push('never') });
  reg.register({ type: 'group', name: 'AUTO_x_stuck', undo: () => new Promise<void>(() => undefined) });
  const began = Date.now();
  W.value = await reg.run();
  W.data.elapsed = Date.now() - began;
});
Then('the run waited only the grace time, the remaining undo was not started and is marked not-attempted', () => {
  const report = W.value as { results: { name: string; status: string }[]; failed: { error?: string }[] };
  expect(W.data.elapsed as number).toBeLessThan(2_000);
  expect(W.data.started).toEqual([]);
  expect(report.results.map((r) => `${r.name}:${r.status}`)).toEqual(['AUTO_x_stuck:timeout', 'AUTO_x_never:not-attempted']);
  expect(report.failed[0]?.error).toContain('did not stop when asked');
  expect(report.failed[1]?.error).toContain('still running in SAS');
});

When('a clean-up registry is configured from SAS_CLEANUP_TIMEOUT_MS 60 and SAS_CLEANUP_GRACE_MS 10 with a stuck undo', async () => {
  const reg = new CleanupRegistry({ environment: 'dev', run: makeRun(), env: config({ SAS_CLEANUP_TIMEOUT_MS: '60', SAS_CLEANUP_GRACE_MS: '10' }), stateDir: false });
  reg.register({ type: 'x', name: 'AUTO_x', undo: () => new Promise<void>(() => undefined) });
  const began = Date.now();
  await reg.run();
  W.data.elapsed = Date.now() - began;
});
Then('the clean-up finished within the configured limits', () => {
  expect(W.data.elapsed as number).toBeLessThan(1_000);
});
Then('a clean-up timeout of 0 is refused', () => {
  expect(() => new CleanupRegistry({ environment: 'dev', env: config({ SAS_CLEANUP_TIMEOUT_MS: '0' }), stateDir: false })).toThrow(/SAS_CLEANUP_TIMEOUT_MS/);
});

When('I register a created object with an id in the orphan record', () => {
  cleanupRegistry(W.dir).register({ type: 'group', name: 'AUTO_x_Users', id: 'A5ABC.123', undo: () => undefined });
});
Then('a created line is written at once with run id, environment, driver, type, name, id and test', () => {
  const [event] = readCreatedEvents(W.dir);
  expect(event).toMatchObject({ event: 'created', runId: RUN_ID, environment: 'dev', driver: 'sas-process', type: 'group', name: 'AUTO_x_Users', id: 'A5ABC.123', test: 'a test' });
  expect(Date.parse(event?.at ?? '')).not.toBeNaN();
  expect(createdObjectsPath(W.dir).endsWith(CREATED_OBJECTS_FILE)).toBe(true);
});

When('I register one removable and one failing object and run the clean-up', async () => {
  const reg = cleanupRegistry(W.dir);
  reg.register({ type: 'folder', name: 'AUTO_ok', undo: () => undefined });
  reg.register({
    type: 'group',
    name: 'AUTO_bad',
    undo: () => {
      throw new Error('no');
    },
  });
  await reg.run();
});
Then('the failed object stays an orphan and the event log shows created, created, removed', () => {
  expect(findOrphans(0, { dir: W.dir }).map((o) => o.name)).toEqual(['AUTO_bad']);
  expect(readCreatedEvents(W.dir).map((e) => `${e.event}:${e.name}`)).toEqual(['created:AUTO_ok', 'created:AUTO_bad', 'removed:AUTO_ok']);
});

When('I record created objects of different ages and close one as removed and one as kept', () => {
  const now = Date.parse('2026-10-23T12:00:00Z');
  W.data.now = now;
  const id = (name: string, runId = RUN_ID) => ({ runId, environment: 'dev', driver: 'd', type: 'group', name });
  recordCreated(id('AUTO_new'), W.dir, now - 5 * 60_000);
  recordCreated(id('AUTO_old2', 'r2'), W.dir, now - 3 * 3_600_000);
  recordCreated(id('AUTO_old1'), W.dir, now - 5 * 3_600_000);
  recordCreated(id('AUTO_gone'), W.dir, now - 6 * 3_600_000);
  recordClosed(id('AUTO_gone'), 'removed', W.dir, now - 5 * 3_600_000);
  recordCreated(id('AUTO_kept'), W.dir, now - 6 * 3_600_000);
  recordClosed(id('AUTO_kept'), 'kept', W.dir, now - 5 * 3_600_000);
});
Then('findOrphans returns only those older than the limit, oldest first, with their age, grouped by run', () => {
  const now = W.data.now as number;
  const orphans = findOrphans(3_600_000, { dir: W.dir, now });
  expect(orphans.map((o) => o.name)).toEqual(['AUTO_old1', 'AUTO_old2']);
  expect(orphans[0]?.ageMs).toBe(5 * 3_600_000);
  expect([...orphansByRun(orphans).keys()].sort()).toEqual([RUN_ID, 'r2'].sort());
});
Then('closing an orphan with recordClosed removes it from the list', () => {
  const now = W.data.now as number;
  const orphans = findOrphans(3_600_000, { dir: W.dir, now });
  recordClosed(orphans[0] as never, 'removed', W.dir, now);
  expect(findOrphans(3_600_000, { dir: W.dir, now }).map((o) => o.name)).toEqual(['AUTO_old2']);
  expect(findOrphans(0, { dir: W.dir, now }).map((o) => o.name)).toEqual(['AUTO_old2', 'AUTO_new']);
});

When('I record the same name in another run, environment and type and close only one of them', () => {
  const base = { driver: 'd', type: 'group', name: 'AUTO_same' };
  recordCreated({ ...base, runId: 'r1', environment: 'dev' }, W.dir);
  recordCreated({ ...base, runId: 'r2', environment: 'dev' }, W.dir);
  recordCreated({ ...base, runId: 'r1', environment: 'qa' }, W.dir);
  recordClosed({ ...base, runId: 'r1', environment: 'dev' }, 'removed', W.dir);
});
Then('the same name in another run, environment or type counts as a different orphan', () => {
  expect(findOrphans(0, { dir: W.dir }).map((o) => `${o.runId}/${o.environment}`).sort()).toEqual(['r1/qa', 'r2/dev']);
});

Then('a state folder with no orphan file has no orphans', () => {
  expect(findOrphans(0, { dir: W.dir })).toEqual([]);
});
When('I register an object and then damage the orphan record', () => {
  cleanupRegistry(W.dir).register({ type: 'x', name: 'AUTO_x', undo: () => undefined });
  fs.appendFileSync(createdObjectsPath(W.dir), '{ torn\n');
});
Then('findOrphans fails naming the damaged line', () => {
  expect(() => findOrphans(0, { dir: W.dir })).toThrow(/created-objects\.jsonl line 2 is not valid JSON.*damaged/);
});

When('I record a created object whose name carries credential-looking text', () => {
  recordCreated({ runId: 'r1', environment: 'dev', driver: 'd', type: 'library', name: 'AUTO_lib password=<redacted>' }, W.dir);
});
Then('the orphan record is scrubbed of the password, is owner-only, and its default folder is .sas-state', () => {
  expect(fs.readFileSync(createdObjectsPath(W.dir), 'utf8')).not.toContain('hunter2');
  if (process.platform !== 'win32') expect(fs.statSync(createdObjectsPath(W.dir)).mode & 0o777).toBe(0o600);
  expect(createdObjectsPath().endsWith('.sas-state/created-objects.jsonl') || createdObjectsPath().endsWith('.sas-state\\created-objects.jsonl')).toBe(true);
});

When('I register an object on a registry with stateDir disabled and run the clean-up', async () => {
  const reg = cleanupRegistry(tempDir(), { stateDir: false });
  reg.register({ type: 'x', name: 'AUTO_x', undo: () => undefined });
  W.value = await reg.run();
});
Then('the clean-up report is ok and no orphan record was needed', () => {
  expect((W.value as { ok: boolean }).ok).toBe(true);
});

// ================= runContext.spec.ts -> run-lifecycle.feature =================

Then('a run id generated for 2026-10-23 21:45:01 UTC with bytes a3 f9 is 261023214501a3f9 and its time reads back', () => {
  const id = generateRunId(new Date(Date.UTC(2026, 9, 23, 21, 45, 1)), Buffer.from([0xa3, 0xf9]));
  expect(id).toBe('261023214501a3f9');
  expect(runIdTime(id)?.toISOString()).toBe('2026-10-23T21:45:01.000Z');
  expect(generateRunId()).toMatch(/^\d{12}[0-9a-f]{4}$/);
  expect(generateRunId()).not.toBe(generateRunId());
  expect(runIdTime('pipeline123')).toBeUndefined();
});
Then('SAS_RUN_ID ci4711 is honoured as the run id', () => {
  expect(new RunContext({ env: config({ SAS_RUN_ID: 'ci4711' }) }).runId).toBe('ci4711');
});
Then('run ids with an underscore, dash, space, too short, too long or a path are refused', () => {
  for (const bad of ['a_b', 'a-b', 'a b', 'ab', '', 'x'.repeat(25), '../x']) expect(() => new RunContext({ env: config({ SAS_RUN_ID: bad }) }), bad).toThrow(/SAS_RUN_ID/);
});
Then('initRunContext exports SAS_RUN_ID, getRunContext returns the same context, and a new context re-reads the exported id', () => {
  resetRunContext();
  try {
    const first = initRunContext({ env: config() });
    expect(process.env.SAS_RUN_ID).toBe(first.runId);
    expect(getRunContext()).toBe(first);
    resetRunContext();
    expect(new RunContext({ env: config({ SAS_RUN_ID: process.env.SAS_RUN_ID as string }) }).runId).toBe(first.runId);
  } finally {
    resetRunContext();
  }
});
Then('ns of Users is AUTO_<runId>_Users and ns with no name is the namespace prefix', () => {
  const run = makeRun();
  expect(run.ns('Users')).toBe('AUTO_261023120000abcd_Users');
  expect(run.ns()).toBe('AUTO_261023120000abcd');
  expect(run.namespacePrefix).toBe('AUTO_261023120000abcd');
});
Then('namespace names with separators, dot-dot or a bad first character are refused, and a name with spaces, dots, dashes and underscores is kept', () => {
  const run = makeRun();
  for (const bad of ['a/b', 'a\\b', '..', 'a..b', '_x', ' x', 'a;b', 'a*']) expect(() => run.ns(bad), bad).toThrow(/ns\(/);
  expect(run.ns('Group 1.a-b_c')).toContain('Group 1.a-b_c');
});
Then('SAS_NAMESPACE_PATTERN TST_\\{runId} changes the namespace, and patterns without \\{runId} once or a literal start of 3+ characters are refused', () => {
  expect(makeRun({ SAS_NAMESPACE_PATTERN: 'TST_{runId}' }).ns('X')).toBe('TST_261023120000abcd_X');
  for (const bad of ['{runId}', 'A_{runId}', 'AUTO_', 'AUTO_{runId}{runId}', 'AUTO/{runId}', 'AUTO_{runId}*'])
    expect(() => makeRun({ SAS_NAMESPACE_PATTERN: bad }), bad).toThrow(/SAS_NAMESPACE_PATTERN/);
  expect(namespacePrefix('r1', 'AUTO_{runId}')).toBe('AUTO_r1');
});
Then('targetInNamespace matches any path segment at an underscore or end boundary, case-insensitively, and never dot-dot or empty targets', () => {
  const p = 'AUTO_r1';
  expect(targetInNamespace('AUTO_r1_Users', p)).toBe(true);
  expect(targetInNamespace('AUTO_r1', p)).toBe(true);
  expect(targetInNamespace('/Shared Data/AUTO_r1_Users/Group', p)).toBe(true);
  expect(targetInNamespace('auto_R1_x', p)).toBe(true);
  expect(targetInNamespace('AUTO_r12_Users', p)).toBe(false);
  expect(targetInNamespace('AUTO_r1x', p)).toBe(false);
  expect(targetInNamespace('/Shared Data/Users', p)).toBe(false);
  expect(targetInNamespace('xAUTO_r1_Users', p)).toBe(false);
  expect(targetInNamespace('/AUTO_r1_Users/../Other', p)).toBe(false);
  expect(targetInNamespace('', p)).toBe(false);
  expect(targetInNamespace('///', p)).toBe(false);
});
Then('inside a correlation scope the run reports the active correlation id, and outside it reports its own', async () => {
  const run = makeRun();
  // The spec also asserts getCorrelationId() is undefined OUTSIDE a test; a scenario always runs inside one (the
  // fixtures wrap it in a correlation scope), so here the run must report the active id - see the TODO in the feature.
  expect(run.correlationId).toBe(getCorrelationId() ?? run.runCorrelationId);
  await withCorrelationId('11111111-1111-4111-8111-111111111111', () => {
    expect(run.correlationId).toBe('11111111-1111-4111-8111-111111111111');
  });
  expect(run.correlationId).toBe(getCorrelationId() ?? run.runCorrelationId);
});
Then('the evidence mode defaults to failure, on always captures, off never captures, and another value is an error', () => {
  expect(makeRun().evidenceMode).toBe('failure');
  expect(makeRun().shouldCaptureEvidence(true)).toBe(true);
  expect(makeRun().shouldCaptureEvidence(false)).toBe(false);
  expect(makeRun({ SAS_EVIDENCE: 'on' }).shouldCaptureEvidence(false)).toBe(true);
  expect(makeRun({ SAS_EVIDENCE: 'off' }).shouldCaptureEvidence(true)).toBe(false);
  expect(() => makeRun({ SAS_EVIDENCE: 'sometimes' }).evidenceMode).toThrow(/must be off, failure or on/);
});
When('I ask the run for evidence paths with climbing labels', () => {
  const run = makeRun({ SAS_EVIDENCE_DIR: W.dir });
  W.data.run = run;
  W.data.files = ['../../etc/passwd', '..\\..\\x', '/abs/path', 'a/b c*d', '....'].map((label) => run.evidencePath(label, 'png', new Date(0)));
});
Then('every evidence file stays inside the run evidence folder with a timestamped safe name, and the folder exists', () => {
  const run = W.data.run as RunContext;
  expect(run.evidenceDir).toBe(path.join(W.dir, run.runId));
  for (const file of W.data.files as string[]) {
    expect(path.dirname(file)).toBe(run.evidenceDir);
    expect(path.basename(file)).toMatch(/^19700101T000000000Z-[A-Za-z0-9._-]+\.png$/);
  }
  expect(fs.existsSync(run.evidenceDir)).toBe(true);
});
Then('an evidence extension that climbs out or is too long is refused', () => {
  const run = W.data.run as RunContext;
  expect(() => run.evidencePath('x', '../png')).toThrow(/extension/);
  expect(() => run.evidencePath('x', 'toolongext')).toThrow(/extension/);
});
When('old, recent, current and foreign evidence folders exist and I prune with a retention of 2 days', () => {
  const run = makeRun({ SAS_EVIDENCE_DIR: W.dir, SAS_EVIDENCE_RETENTION_DAYS: '2' });
  W.data.run = run;
  const make = (name: string, ageDays: number) => {
    const dir = path.join(W.dir, name);
    fs.mkdirSync(dir, { recursive: true });
    const t = new Date(Date.now() - ageDays * 86_400_000);
    fs.utimesSync(dir, t, t);
    return dir;
  };
  W.data.oldRun = make('260101000000aaaa', 5);
  W.data.kept = [make('261022000000bbbb', 1), make(run.runId, 9), make('not a run id', 9)];
  W.value = run.pruneEvidence();
});
Then('only the old run folder is pruned; the recent, current and foreign folders remain', () => {
  expect(W.value).toEqual([W.data.oldRun]);
  expect(fs.existsSync(W.data.oldRun as string)).toBe(false);
  for (const kept of W.data.kept as string[]) expect(fs.existsSync(kept), kept).toBe(true);
});
Then('a retention of 0 keeps everything and a negative retention is refused', () => {
  const keep = makeRun({ SAS_EVIDENCE_DIR: W.dir, SAS_EVIDENCE_RETENTION_DAYS: '0' });
  const dir = path.join(W.dir, '250101000000cccc');
  fs.mkdirSync(dir, { recursive: true });
  const t = new Date(Date.now() - 400 * 86_400_000);
  fs.utimesSync(dir, t, t);
  expect(keep.pruneEvidence()).toEqual([]);
  expect(() => makeRun({ SAS_EVIDENCE_RETENTION_DAYS: '-1' }).evidenceRetentionDays).toThrow(/SAS_EVIDENCE_RETENTION_DAYS/);
});

// ================= credentials.spec.ts -> policy-and-safety.feature =================

const CRED_PW = 'Wr0ng-pa55#word';

Then('credentialsFor smc from SAS_USER and SAS_PASSWORD gives the user, application, password and source', () => {
  const credentials = credentialsFor('smc', config({ SAS_USER: 'ajoshi', SAS_PASSWORD: CRED_PW }));
  expect(credentials.user).toBe('ajoshi');
  expect(credentials.application).toBe('smc');
  expect(credentials.reveal()).toBe(CRED_PW);
  expect(credentials.source).toBe('SAS_USER / SAS_PASSWORD');
});
Then('the application-specific SAS_SMC variables win for smc only, and SAS_EG variables give the eg user', () => {
  const env = config({ SAS_USER: 'general', SAS_PASSWORD: 'general-pw', SAS_SMC_USER: 'smcadmin', SAS_SMC_PASSWORD: 'smc-pw' });
  expect(credentialsFor('smc', env).user).toBe('smcadmin');
  expect(credentialsFor('smc', env).reveal()).toBe('smc-pw');
  expect(credentialsFor('smc', env).source).toBe('SAS_SMC_USER / SAS_SMC_PASSWORD');
  expect(credentialsFor('eg', env).user).toBe('general');
  expect(credentialsFor('eg', config({ SAS_EG_USER: 'egu', SAS_EG_PASSWORD: 'egp' })).user).toBe('egu');
});
Then('a half-set application override is an error saying the pair must be set together, never a mixed pair', () => {
  const general = { SAS_USER: 'general', SAS_PASSWORD: 'general-pw' };
  expect(() => credentialsFor('smc', config({ ...general, SAS_SMC_USER: 'smcadmin' }))).toThrow(/no password for smc: set SAS_SMC_PASSWORD.*must be set together/s);
  expect(() => credentialsFor('smc', config({ ...general, SAS_SMC_PASSWORD: 'smc-pw' }))).toThrow(/no user name for smc: set SAS_SMC_USER.*must be set together/s);
});
Then('missing or empty credential values say which setting to set and where, as a ConfigurationError, without printing a value', () => {
  expect(() => credentialsFor('eg', config())).toThrow(/no user name for eg: set SAS_USER \(and SAS_PASSWORD\) in \.env\.qa\.local or a masked CI variable/);
  const error = capture(() => credentialsFor('eg', config({ SAS_USER: 'ajoshi' }))) as undefined;
  void error;
  expect(W.error).toBeInstanceOf(ConfigurationError);
  expect(err().message).toMatch(/no password for eg: set SAS_PASSWORD/);
  expect(() => credentialsFor('eg', config({ SAS_USER: 'ajoshi', SAS_PASSWORD: '' }))).toThrow(/no password/);
  expect(() => credentialsFor('eg', config({ SAS_USER: '  ', SAS_PASSWORD: 'x' }))).toThrow(/no user name/);
});
Then('credentialVariables turns smc into SAS_SMC_USER and SAS_SMC_PASSWORD, and invalid application names are refused', () => {
  expect(credentialVariables('smc')).toEqual({ user: 'SAS_SMC_USER', password: 'SAS_SMC_PASSWORD' });
  for (const bad of ['SMC', 'a_b', '', 'x y', '../x']) expect(() => credentialVariables(bad), bad).toThrow(/application/);
});
Then('hasCredentials is false with nothing set and true with a pair set, and never throws', () => {
  expect(hasCredentials('smc', config())).toBe(false);
  expect(hasCredentials('smc', config({ SAS_USER: 'a', SAS_PASSWORD: 'b' }))).toBe(true);
});
Then('a password is taken exactly as written including # and spaces, while the user name is trimmed', () => {
  expect(credentialsFor('smc', config({ SAS_USER: ' u ', SAS_PASSWORD: ' my#pass word ' })).reveal()).toBe(' my#pass word ');
  expect(credentialsFor('smc', config({ SAS_USER: ' u ', SAS_PASSWORD: 'x' })).user).toBe('u');
});

const credObj = () => new Credentials({ application: 'smc', user: 'ajoshi', password: CRED_PW, source: 'test' });
Then('JSON, string conversion, inspect, spread, keys and structuredClone of a Credentials never show the password', () => {
  const credentials = credObj();
  const shown = [
    JSON.stringify(credentials),
    JSON.stringify({ wrapped: credentials }),
    String(credentials),
    `${credentials}`,
    inspect(credentials),
    inspect({ deep: { credentials } }, { depth: 5, showHidden: true }),
    JSON.stringify({ ...credentials }),
    JSON.stringify(Object.keys(credentials)),
    JSON.stringify(Object.getOwnPropertyNames(credentials)),
    JSON.stringify(structuredClone({ ...credentials })),
    credentials.describe(),
  ];
  for (const text of shown) {
    expect(text).not.toContain(CRED_PW);
    expect(text).not.toContain('pa55');
  }
  expect(JSON.parse(JSON.stringify(credentials))).toEqual({ application: 'smc', user: 'ajoshi', password: '***' });
  expect(String(credentials)).toBe('Credentials(smc, ajoshi, ***)');
});
Then('reveal is the only way the password comes out of a Credentials', () => {
  expect(credObj().reveal()).toBe(CRED_PW);
});
Then('a constructed password is registered as a secret and removed by the masker, including url-encoded and JSON forms', () => {
  new Credentials({ application: 'smc', user: 'ajoshi', password: CRED_PW });
  expect(maskSecrets(`the tool said: bad password ${CRED_PW} for ajoshi`)).toBe('the tool said: bad password *** for ajoshi');
  expect(maskSecrets(`url-encoded: ${encodeURIComponent(CRED_PW)}`)).toBe('url-encoded: ***');
  expect(maskSecrets(`json: ${JSON.stringify(CRED_PW)}`)).toBe('json: "***"');
});
Then('the fingerprint is stable per salt, differs per password and per salt, is 48 hex characters and does not contain the password', () => {
  const credentials = credObj();
  const other = new Credentials({ application: 'smc', user: 'ajoshi', password: 'another-password' });
  expect(credentials.fingerprint('s1')).toBe(credentials.fingerprint('s1'));
  expect(credentials.fingerprint('s1')).not.toBe(credentials.fingerprint('s2'));
  expect(credentials.fingerprint('s1')).not.toBe(other.fingerprint('s1'));
  expect(credentials.fingerprint()).toMatch(/^[0-9a-f]{48}$/);
  expect(credentials.fingerprint()).toBe(new Credentials({ application: 'eg', user: 'AJOSHI', password: CRED_PW }).fingerprint());
});
Then('a Credentials with an empty user or an empty password cannot be constructed', () => {
  expect(() => new Credentials({ application: 'smc', user: '', password: 'x' })).toThrow(/user name is empty/);
  expect(() => new Credentials({ application: 'smc', user: 'u', password: '' })).toThrow(/password is empty/);
});

// ================= environments.spec.ts -> policy-and-safety.feature =================

const devEnv = ENVIRONMENTS[0]!;

Then('the selected environment name is the ENV name, SAS_ENVIRONMENT wins over it, and names are lower-cased', () => {
  expect(selectedEnvironmentName(config({ ENV: 'qa' }))).toBe('qa');
  expect(selectedEnvironmentName(config({ ENV: 'qa', SAS_ENVIRONMENT: ' DEV ' }))).toBe('dev');
});
When('I try to select the environment name {string}', ({}, name: string) => {
  capture(() => selectedEnvironmentName(config({ SAS_ENVIRONMENT: name })));
});
When('I try to select the undeclared environment stage', () => {
  capture(() => selectedEnvironment(config({ SAS_ENVIRONMENT: 'stage' }), registry()));
});
Then('the error is a PolicyViolation with rule unknown-environment naming the declared environments and how to declare it', () => {
  expect(W.error).toBeInstanceOf(PolicyViolation);
  const error = W.error as PolicyViolation;
  expect(error.rule).toBe('unknown-environment');
  expect(error.message).toContain('"stage" is not declared (declared: dev, prod, qa)');
  expect(error.message).toContain('How to proceed: add "stage" to the environments file');
});

const envsValid = { environments: { Dev: { kind: 'nonprod', hosts: ['sasmeta.dev.example.com'], description: 'Development' }, prod: { kind: 'prod', hosts: ['*.sas.example.com'] } } };
When('I write a valid environments file and load it through SAS_ENVIRONMENTS_FILE', () => {
  const file = path.join(W.dir, 'envs.json');
  fs.writeFileSync(file, JSON.stringify(envsValid));
  W.value = loadEnvironments(config({ SAS_ENVIRONMENTS_FILE: file }));
});
Then('the loaded names are lower-cased and kind, hosts and description are kept', () => {
  const loaded = W.value as ReturnType<typeof loadEnvironments>;
  expect(loaded.names).toEqual(['dev', 'prod']);
  expect(loaded.get('DEV')).toEqual({ name: 'dev', kind: 'nonprod', hosts: ['sasmeta.dev.example.com'], description: 'Development' });
  expect(loaded.get('prod')?.kind).toBe('prod');
});
Then('a configured environments file that does not exist is an error, and a missing default file means no environment is known', () => {
  expect(() => loadEnvironments(config({ SAS_ENVIRONMENTS_FILE: path.join(tempDir(), 'nope.json') }))).toThrow(/does not exist/);
  const cwd = process.cwd();
  process.chdir(tempDir());
  try {
    expect(loadEnvironments(config()).names).toEqual([]);
  } finally {
    process.chdir(cwd);
  }
});
Then('invalid JSON in the environments file is reported with the file name', () => {
  const file = path.join(W.dir, 'bad.json');
  fs.writeFileSync(file, '{ nope');
  expect(() => loadEnvironments(config({ SAS_ENVIRONMENTS_FILE: file }))).toThrow(/bad\.json is not valid JSON/);
});
Then('a missing or unknown environment kind is refused with no default', () => {
  expect(() => parseEnvironments({ environments: { x1: { hosts: ['a.example.com'] } } })).toThrow(/"kind" must be exactly "nonprod" or "prod"/);
  expect(() => parseEnvironments({ environments: { x1: { kind: 'Prod', hosts: ['a.example.com'] } } })).toThrow(/"kind" must be exactly/);
  expect(() => parseEnvironments({ environments: { x1: { kind: 'test', hosts: ['a.example.com'] } } })).toThrow(/"kind" must be exactly/);
});
Then('environments with no hosts, a duplicate name, unknown entries or secrets are refused', () => {
  expect(() => parseEnvironments({ environments: { x1: { kind: 'nonprod', hosts: [] } } })).toThrow(/non-empty list/);
  expect(() => parseEnvironments({ environments: { x1: { kind: 'nonprod', hosts: ['a.example.com'] }, X1: { kind: 'nonprod', hosts: ['b.example.com'] } } })).toThrow(/declared twice/);
  expect(() => parseEnvironments({ environments: { x1: { kind: 'nonprod', hosts: ['a.example.com'], owner: 'me' } } })).toThrow(/unknown entries "owner"/);
  expect(() => parseEnvironments({ environments: { x1: { kind: 'nonprod', hosts: ['a.example.com'], password: 'x' } } })).toThrow(/"password" entry: this file is committed and holds no secrets/);
  expect(() => parseEnvironments([])).toThrow(/expected an object/);
});
Then('host patterns that would allow too much are refused and tight patterns are accepted', () => {
  for (const bad of ['*', '**', '**.com', '*.corp', '*.*', 'ab', '.example.com', 'a..example.com', 'sas meta.example.com', '*.example.*', 'host:99999x', '10.20.*.*'])
    expect(() => parseEnvironments({ environments: { x1: { kind: 'nonprod', hosts: [bad] } } }), bad).toThrow(/host pattern/);
  for (const good of ['sasmeta', 'sasmeta*', '*.sas.corp', '**.dev.example.com', 'meta-*.example.com:8561', '10.20.1.5'])
    expect(() => parseEnvironments({ environments: { x1: { kind: 'nonprod', hosts: [good] } } }), good).not.toThrow();
});
Then('parseLocation reads URLs, host:port, UNC paths and plain hosts, lower-cased with the trailing dot removed', () => {
  expect(parseLocation('https://SASMeta.Dev.Example.com:8561/SASLogon/login')).toEqual({ host: 'sasmeta.dev.example.com', port: 8561 });
  expect(parseLocation('sasmeta.dev.example.com:8561')).toEqual({ host: 'sasmeta.dev.example.com', port: 8561 });
  expect(parseLocation('sasmeta.dev.example.com')).toEqual({ host: 'sasmeta.dev.example.com' });
  expect(parseLocation('\\\\fileserver.dev.example.com\\share\\folder')).toEqual({ host: 'fileserver.dev.example.com' });
  expect(parseLocation('//fileserver.dev.example.com/share')).toEqual({ host: 'fileserver.dev.example.com' });
  expect(parseLocation('sasmeta.dev.example.com.')).toEqual({ host: 'sasmeta.dev.example.com' });
});
Then('a user-info trick names the host the URL really goes to', () => {
  expect(hostOf('https://sasmeta.dev.example.com@evil.example.net/')).toBe('evil.example.net');
  expect(hostOf('https://sasmeta.dev.example.com:pw@evil.example.net:8443/')).toBe('evil.example.net');
});
Then('a drive path, an empty string and text with spaces or control characters have no host', () => {
  for (const text of ['C:\\SAS\\tools', '', '   ', 'host with space', 'host\u0000name', 'host\nname']) expect(parseLocation(text), JSON.stringify(text)).toBeUndefined();
});
Then('an exact host is allowed case-insensitively and a single-label wildcard does not cross dots', () => {
  expect(isHostAllowed(devEnv, 'sasmeta.dev.example.com')).toBe(true);
  expect(isHostAllowed(devEnv, 'SASMETA.DEV.EXAMPLE.COM')).toBe(true);
  expect(isHostAllowed(devEnv, 'sasmeta.qa.example.com')).toBe(false);
  const env: typeof devEnv = { name: 'x', kind: 'nonprod', hosts: ['meta-*.dev.example.com'] };
  expect(isHostAllowed(env, 'meta-1.dev.example.com')).toBe(true);
  expect(isHostAllowed(env, 'meta-1.sub.dev.example.com')).toBe(false);
  expect(isHostAllowed(env, 'meta-.dev.example.com')).toBe(true);
  expect(isHostAllowed(env, 'meta-1.dev.example.com.evil.net')).toBe(false);
  expect(isHostAllowed(env, 'xmeta-1.dev.example.com')).toBe(false);
});
Then('a double-star pattern crosses dots but the domain must still match at the end', () => {
  expect(isHostAllowed({ ...devEnv, hosts: ['**.dev.example.com'] }, 'a.b.dev.example.com')).toBe(true);
  expect(isHostAllowed({ ...devEnv, hosts: ['**.dev.example.com'] }, 'dev.example.com')).toBe(false);
  expect(isHostAllowed({ ...devEnv, hosts: ['**.dev.example.com'] }, 'a.dev.example.com.evil.net')).toBe(false);
  expect(isHostAllowed({ ...devEnv, hosts: ['**.dev.example.com'] }, 'a.dev-example.com')).toBe(false);
});
Then('a dot in a host pattern is a dot, not any character', () => {
  expect(isHostAllowed({ ...devEnv, hosts: ['sasmeta.dev.example.com'] }, 'sasmetaXdev.example.com')).toBe(false);
});
Then('a host pattern with a port needs that port, and one without accepts any port', () => {
  expect(isHostAllowed(devEnv, 'https://a.dev.example.com:8561/x')).toBe(true);
  expect(isHostAllowed(devEnv, 'a.dev.example.com:9999')).toBe(false);
  expect(isHostAllowed(devEnv, 'a.dev.example.com')).toBe(false);
  expect(isHostAllowed(devEnv, 'sasmeta.dev.example.com:9999')).toBe(true);
});
Then('UNC paths and URLs are checked by their host and the user-info trick is refused', () => {
  expect(isHostAllowed(devEnv, '\\\\sasmeta.dev.example.com\\share')).toBe(true);
  expect(isHostAllowed(devEnv, '\\\\other.example.com\\share')).toBe(false);
  expect(isHostAllowed(devEnv, 'https://sasmeta.dev.example.com@evil.example.net/')).toBe(false);
});
When('I assert the host of a prodmeta URL for a sas-process export', () => {
  capture(() => assertHostAllowed(devEnv, 'https://prodmeta.example.com:8561', { driver: 'sas-process', operation: 'export' }));
});
Then('an allowed host does not throw', () => {
  expect(() => assertHostAllowed(devEnv, 'sasmeta.dev.example.com')).not.toThrow();
});
Then('the refusal is a host-not-allowed PolicyViolation naming the host, the environment, the allowed patterns and how to proceed', () => {
  expect(W.error).toBeInstanceOf(PolicyViolation);
  const error = W.error as PolicyViolation;
  expect(error.rule).toBe('host-not-allowed');
  expect(error.message).toContain('host "prodmeta.example.com:8561" is not on the allow-list of environment "dev" (nonprod)');
  expect(error.message).toContain('sasmeta.dev.example.com');
  expect(error.message).toContain('How to proceed');
  expect(error.message).toMatch(/^\[sas-process\] export failed:/);
});
Then('a location with no determinable host is refused as not a network location', () => {
  expect(() => assertHostAllowed(devEnv, 'C:\\SAS')).toThrow(/not a network location/);
});
Then('the environment registry looks names up case-insensitively and trims them', () => {
  expect(registry().get(' QA ')?.name).toBe('qa');
});

// ================= platform.spec.ts -> policy-and-safety.feature =================

const capability = (platform: NodeJS.Platform, id: string, facts: { transport?: string; simulated?: boolean } = {}) =>
  describePlatform({ platform, ...facts }).capabilities.find((c) => c.id === id);

Then('on win32, darwin and linux the core, process, converters and simulator capabilities are available', () => {
  for (const platform of ['win32', 'darwin', 'linux'] as const)
    for (const id of ['core', 'process', 'converters', 'simulator']) expect(capability(platform, id)?.available, id).toBe(true);
});
Then('the real desktop is available on Windows, and elsewhere only through a remote transport or as the stand-in', () => {
  expect(capability('win32', 'desktop')?.available).toBe(true);
  for (const platform of ['darwin', 'linux'] as const) {
    expect(capability(platform, 'desktop')?.available).toBe(false);
    expect(capability(platform, 'desktop', { transport: 'remote' })?.available).toBe(true);
    expect(capability(platform, 'desktop', { simulated: true })?.available).toBe(true);
  }
});
Then('the platform text says what to do instead, and that Windows tools are .exe files and batch files are refused', () => {
  expect(capability('linux', 'desktop')?.detail).toMatch(/SAS_DESKTOP_TRANSPORT=remote.*SAS_DESKTOP_SIMULATOR=true|SAS_DESKTOP_SIMULATOR=true.*remote/s);
  expect(capability('win32', 'process')?.detail).toContain('.exe');
  expect(capability('win32', 'process')?.detail).toContain('a .bat or .cmd file is refused');
  expect(capability('darwin', 'process')?.detail).not.toContain('.exe');
  expect(capability('darwin', 'desktop', { simulated: true })?.detail).toContain('The real programs need Windows');
});
Then('formatPlatform names the operating system and marks what is missing', () => {
  const text = formatPlatform(describePlatform({ platform: 'darwin' }));
  expect(text).toContain('Operating system: macOS');
  expect(text).toMatch(/NO\s+real Management Console/);
  expect(text).toMatch(/yes\s+policy gate/);
});
Then('an unknown operating system is named as it is reported', () => {
  expect(describePlatform({ platform: 'freebsd' }).name).toBe('freebsd');
});

// ================= logonGuard.spec.ts -> policy-and-safety.feature =================

class FakeSas {
  attempts = 0;
  failed = 0;
  locked = false;
  constructor(
    private readonly good = { user: 'ajoshi', password: 'correct-horse' },
    private readonly lockAfter = 3,
  ) {}
  async logon(credentials: Credentials): Promise<string> {
    this.attempts++;
    if (this.locked) throw Object.assign(new Error('account locked out'), { kind: 'rejected' });
    if (credentials.user.toLowerCase() === this.good.user && credentials.reveal() === this.good.password) return 'session-1';
    this.failed++;
    if (this.failed >= this.lockAfter) this.locked = true;
    throw Object.assign(new Error('The user name or password is not correct (logon rejected)'), { kind: 'rejected' });
  }
}
const classifyLogon = (error: unknown): LogonFailureClass => ((error as { kind?: string }).kind === 'rejected' ? 'rejected-credentials' : 'other');
const WRONG_PW = 'Wr0ng-pa55#word';
const wrongCreds = (user = 'ajoshi', application = 'smc') => new Credentials({ application, user, password: WRONG_PW });
const goodCreds = (application = 'smc') => new Credentials({ application, user: 'ajoshi', password: 'correct-horse' });
const lgDir = () => W.dir;
const lgGuard = (cooldownMinutes?: number, now?: () => number) =>
  new LogonGuard({ dir: lgDir(), env: config(), ...(cooldownMinutes === undefined ? {} : { cooldownMinutes }), ...(now ? { now } : {}) });
const lgAttempt = (sas: FakeSas, g: LogonGuard, credentials: Credentials, environment = 'dev') => g.protect(environment, credentials, () => sas.logon(credentials), classifyLogon);

Given('a fresh logon guard state folder', () => {
  W.dir = tempDir('sas-logon-guard-');
});

When('a logon with the wrong password is attempted against the fake SAS', async () => {
  W.error = await lgAttempt(new FakeSas(), lgGuard(), wrongCreds()).catch((e: unknown) => e);
});
Then('the rejection keeps the cause, says where the credentials came from and what to check, warns about lockout, and never shows the password', () => {
  const error = err();
  expect(W.error).toBeInstanceOf(LogonRejectedError);
  expect((error as LogonRejectedError).cause).toBeInstanceOf(Error);
  expect(error.message).toContain('smc in "dev" rejected the credentials of "ajoshi": The user name or password is not correct');
  expect(error.message).toContain('They came from (supplied by code)');
  expect(error.message).toMatch(/special characters|# or spaces needs double quotes/);
  expect(error.message).toMatch(/account may be locked/);
  expect(error.message).toMatch(/WARNING: repeated wrong logons can LOCK the account\. Do NOT run the tests again until the credentials are fixed/);
  expect(error.message).not.toContain(WRONG_PW);
});
Then('the rejection mentions the 15 minute cooldown and the marker file', () => {
  expect(err().message).toContain('refuses to repeat the same logon for 15 minute(s)');
  expect(err().message).toContain(logonMarkerPath(lgDir()));
});
When('a logon with the wrong password is attempted with the cooldown turned off', async () => {
  W.error = await lgAttempt(new FakeSas(), lgGuard(0), wrongCreds()).catch((e: unknown) => e);
});
Then('the rejection says nothing about refusing to repeat the logon', () => {
  expect(err().message).not.toContain('refuses to repeat');
});
When('a logon fails with the server echoing the password in its own message', async () => {
  W.error = await lgGuard()
    .protect('dev', wrongCreds(), () => {
      throw Object.assign(new Error(`bad password ${WRONG_PW}`), { kind: 'rejected' });
    }, classifyLogon)
    .catch((e: unknown) => e);
});
Then('the password is masked in the error message and in the marker file', () => {
  expect(err().message).not.toContain(WRONG_PW);
  expect(fs.readFileSync(logonMarkerPath(lgDir()), 'utf8')).not.toContain(WRONG_PW);
});
Then('the marker holds environment, application, user, a salted fingerprint and a time, and the password is nowhere in the file', () => {
  const text = fs.readFileSync(logonMarkerPath(lgDir()), 'utf8');
  const marker = JSON.parse(text).failures[0];
  expect(marker).toMatchObject({ environment: 'dev', application: 'smc', user: 'ajoshi' });
  expect(marker.reason).toMatch(/not correct/);
  expect(Date.parse(marker.at)).toBeGreaterThanOrEqual(Date.now() - 60_000);
  expect(marker.salt).toMatch(/^[0-9a-f]{32}$/);
  expect(marker.passwordFingerprint).toMatch(/^[0-9a-f]{48}$/);
  expect(text).not.toContain(WRONG_PW);
  expect(text).not.toContain('pa55');
  W.data.marker = marker;
});
Then('a second marker for the same password has another salt and another fingerprint', () => {
  writeLogonFailure('dev', wrongCreds(), 'x', lgDir());
  const second = readLogonFailures(lgDir())[0];
  const marker = W.data.marker as { salt: string; passwordFingerprint: string };
  expect(second?.salt).not.toBe(marker.salt);
  expect(second?.passwordFingerprint).not.toBe(marker.passwordFingerprint);
});
Then('the marker file is owner-only with mode 0600', () => {
  if (process.platform === 'win32') return; // POSIX file modes (the spec skips this on Windows)
  expect(fs.statSync(logonMarkerPath(lgDir())).mode & 0o777).toBe(0o600);
});
Then('the default marker is .sas-state\\/logon-failed.json, not under test-results, the folder is git-ignored, and SAS_STATE_DIR sets the state folder', () => {
  const file = logonMarkerPath();
  expect(path.relative(process.cwd(), file)).toBe(path.join('.sas-state', 'logon-failed.json'));
  expect(file).not.toContain('test-results');
  expect(fs.readFileSync(path.join(process.cwd(), '.gitignore'), 'utf8')).toMatch(/^\.sas-state\/$/m);
  expect(stateDir(config({ SAS_STATE_DIR: lgDir() }))).toBe(lgDir());
});
When('a logon fails with a timeout that is not classified as rejected credentials', async () => {
  W.error = await lgGuard()
    .protect('dev', wrongCreds(), () => {
      throw new Error('connect ETIMEDOUT');
    }, classifyLogon)
    .catch((e: unknown) => e);
});
Then('the original error passes through unwrapped and no marker is written', () => {
  expect(err().message).toBe('connect ETIMEDOUT');
  expect(W.error).not.toBeInstanceOf(LogonRejectedError);
  expect(fs.existsSync(logonMarkerPath(lgDir()))).toBe(false);
});
Then('a damaged marker protects nothing and breaks nothing: a good logon still succeeds', async () => {
  fs.writeFileSync(logonMarkerPath(lgDir()), '{ not json');
  expect(await lgAttempt(new FakeSas(), lgGuard(), goodCreds())).toBe('session-1');
  fs.writeFileSync(logonMarkerPath(lgDir()), JSON.stringify({ version: 1, failures: [{ user: 5 }, 'x'] }));
  expect(await lgAttempt(new FakeSas(), lgGuard(), goodCreds())).toBe('session-1');
});

When('the same wrong logon is attempted twice against the fake SAS', async () => {
  const sas = new FakeSas();
  W.data.sas = sas;
  await expect(lgAttempt(sas, lgGuard(), wrongCreds())).rejects.toBeInstanceOf(LogonRejectedError);
  W.error = await lgAttempt(sas, lgGuard(), wrongCreds()).catch((e: unknown) => e);
});
Then('the second attempt is a cooldown refusal and SAS was contacted only once', () => {
  const sas = W.data.sas as FakeSas;
  expect(W.error).toBeInstanceOf(LogonCooldownError);
  expect(sas.attempts).toBe(1);
  expect(sas.failed).toBe(1);
});
When('a wrong logon is recorded and the same logon is attempted again for the cooldown message', async () => {
  await lgAttempt(new FakeSas(), lgGuard(), wrongCreds()).catch(() => undefined);
  W.error = await lgAttempt(new FakeSas(), lgGuard(), wrongCreds()).catch((e: unknown) => e);
});
Then('the cooldown message says the logon was not attempted, what happened and when, and the three ways on, without the password', () => {
  const error = W.error as LogonCooldownError;
  expect(error.message).toContain('logon NOT attempted');
  expect(error.message).toContain('smc in "dev" has just rejected');
  expect(error.message).toContain('repeated wrong logons can LOCK the account');
  expect(error.message).toContain(error.marker.at);
  expect(error.message).toMatch(/logon as "ajoshi" failed \(The user name or password is not correct/);
  expect(error.message).toMatch(/1\. fix the credentials .*changed password or user clears this stop by itself/);
  expect(error.message).toContain(`2. if the password was reset or the account unlocked and you are sure the current values are right: delete ${logonMarkerPath(lgDir())}`);
  expect(error.message).toMatch(/3\. wait \d+ more minute\(s\) \(SAS_LOGON_FAILURE_COOLDOWN_MIN=15; 0 turns this protection off/);
  expect(error.message).not.toContain(WRONG_PW);
});
Then('a changed password clears the stop by itself and a successful logon removes the marker', async () => {
  expect(fs.existsSync(logonMarkerPath(lgDir()))).toBe(true);
  expect(await lgAttempt(new FakeSas(), lgGuard(), goodCreds())).toBe('session-1');
  expect(fs.existsSync(logonMarkerPath(lgDir()))).toBe(false);
});
When('wrong logons are recorded for another user, another application and another environment', async () => {
  await lgAttempt(new FakeSas(), lgGuard(), wrongCreds()).catch(() => undefined);
  W.data.tried = [];
  for (const [who, environment] of [[wrongCreds('other'), 'dev'], [wrongCreds('ajoshi', 'eg'), 'dev'], [wrongCreds(), 'qa']] as const) {
    const sas = new FakeSas();
    const error = await lgAttempt(sas, lgGuard(), who, environment).catch((e: unknown) => e);
    (W.data.tried as unknown[]).push({ error, attempts: sas.attempts });
  }
});
Then('each of those logons really tried, its failure is recorded next to the first, and each is still protected', async () => {
  for (const t of W.data.tried as { error: unknown; attempts: number }[]) {
    expect(t.error).toBeInstanceOf(LogonRejectedError);
    expect(t.attempts).toBe(1);
  }
  expect(readLogonFailures(lgDir()).map((m) => `${m.environment}/${m.application}/${m.user}`).sort()).toEqual(['dev/eg/ajoshi', 'dev/smc/ajoshi', 'dev/smc/other', 'qa/smc/ajoshi']);
  await expect(lgAttempt(new FakeSas(), lgGuard(), wrongCreds(), 'dev')).rejects.toBeInstanceOf(LogonCooldownError);
  await expect(lgAttempt(new FakeSas(), lgGuard(), wrongCreds(), 'qa')).rejects.toBeInstanceOf(LogonCooldownError);
});
When('wrong logons are recorded for another user and for ajoshi, then ajoshi logs on successfully', async () => {
  await lgAttempt(new FakeSas(), lgGuard(), wrongCreds('other')).catch(() => undefined);
  await lgAttempt(new FakeSas(), lgGuard(), wrongCreds()).catch(() => undefined);
  await lgAttempt(new FakeSas(), lgGuard(), goodCreds());
});
Then('the success clears only its own marker and the other user marker remains', () => {
  expect(readLogonFailures(lgDir()).map((m) => m.user)).toEqual(['other']);
});
Then('the user name and environment are compared case-insensitively for the cooldown', async () => {
  await expect(lgAttempt(new FakeSas(), lgGuard(), wrongCreds('AJOSHI'), 'DEV')).rejects.toBeInstanceOf(LogonCooldownError);
});
When('a logon failure is recorded 20 minutes ago', () => {
  writeLogonFailure('dev', wrongCreds(), 'x', lgDir(), Date.now() - 20 * 60_000);
});
Then('a 15 minute cooldown has ended and a 30 minute cooldown has more than 9 minutes left', () => {
  expect(activeLogonCooldown('dev', wrongCreds(), 15, lgDir())).toBeUndefined();
  expect(activeLogonCooldown('dev', wrongCreds(), 30, lgDir())?.remainingMs).toBeGreaterThan(9 * 60_000);
});
Then('after a real retry the cooldown is armed again, and deleting the marker ends it at once', async () => {
  const sas = new FakeSas();
  await expect(lgAttempt(sas, lgGuard(), wrongCreds())).rejects.toBeInstanceOf(LogonRejectedError);
  await expect(lgAttempt(sas, lgGuard(), wrongCreds())).rejects.toBeInstanceOf(LogonCooldownError);
  fs.rmSync(logonMarkerPath(lgDir()));
  await expect(lgAttempt(sas, lgGuard(), wrongCreds())).rejects.toBeInstanceOf(LogonRejectedError);
});
Then('a failure timestamp too far in the future is not trusted', () => {
  writeLogonFailure('dev', wrongCreds(), 'x', lgDir(), Date.now() + 3 * 3_600_000);
  expect(activeLogonCooldown('dev', wrongCreds(), 15, lgDir())).toBeUndefined();
});
Then('with injected time the cooldown still holds at 14 minutes and has ended at 16 minutes', async () => {
  let now = Date.parse('2026-10-23T10:00:00Z');
  const g = lgGuard(15, () => now);
  await lgAttempt(new FakeSas(), g, wrongCreds()).catch(() => undefined);
  now += 14 * 60_000;
  await expect(lgAttempt(new FakeSas(), g, wrongCreds())).rejects.toBeInstanceOf(LogonCooldownError);
  now += 2 * 60_000;
  await expect(lgAttempt(new FakeSas(), g, wrongCreds())).rejects.toBeInstanceOf(LogonRejectedError);
});
Then('the cooldown setting defaults to 15, accepts 30, and refuses a non-number and a negative value', () => {
  expect(logonCooldownMinutes(config())).toBe(15);
  expect(logonCooldownMinutes(config({ SAS_LOGON_FAILURE_COOLDOWN_MIN: '30' }))).toBe(30);
  expect(() => logonCooldownMinutes(config({ SAS_LOGON_FAILURE_COOLDOWN_MIN: 'soon' }))).toThrow(/not a valid integer/);
  expect(() => logonCooldownMinutes(config({ SAS_LOGON_FAILURE_COOLDOWN_MIN: '-5' }))).toThrow(/must be 0 \(off\)/);
});
Then('with the cooldown off nothing is written and every attempt goes to SAS', async () => {
  const off = new LogonGuard({ dir: lgDir(), env: config({ SAS_LOGON_FAILURE_COOLDOWN_MIN: '0' }) });
  const sas = new FakeSas(undefined, 99);
  for (let i = 0; i < 3; i++) await expect(lgAttempt(sas, off, wrongCreds())).rejects.toBeInstanceOf(LogonRejectedError);
  expect(fs.existsSync(logonMarkerPath(lgDir()))).toBe(false);
  expect(sas.attempts).toBe(3);
});
Then('without the protection five retries lock the account, and with it the account is hit only once', async () => {
  const loop = async (cooldownMinutes: number) => {
    const sas = new FakeSas();
    for (let run = 0; run < 5; run++) await lgAttempt(sas, lgGuard(cooldownMinutes), wrongCreds()).catch(() => undefined);
    return sas;
  };
  expect((await loop(0)).locked).toBe(true);
  fs.rmSync(logonMarkerPath(lgDir()), { force: true });
  const protectedRun = await loop(15);
  expect(protectedRun.locked).toBe(false);
  expect(protectedRun.failed).toBe(1);
});
Then('assertAllowed refuses the cooled-down logon without running anything and allows a good one', async () => {
  await lgAttempt(new FakeSas(), lgGuard(), wrongCreds()).catch(() => undefined);
  expect(() => lgGuard().assertAllowed('dev', wrongCreds())).toThrow(LogonCooldownError);
  expect(() => lgGuard().assertAllowed('dev', goodCreds())).not.toThrow();
});

// ================= safetyPolicy.spec.ts -> policy-and-safety.feature =================

const spRun = makeRun();
const spNs = (name: string) => spRun.ns(name);
const SP_HOST = 'sasmeta.dev.example.com';
const spOp = (over: Partial<Operation> = {}): Operation => ({
  driver: 'sas-process',
  operation: 'delete-group',
  kind: 'destructive',
  target: spNs('Users'),
  environment: 'dev',
  host: SP_HOST,
  ...over,
});
function spRefusal(fn: () => void): PolicyViolation {
  try {
    fn();
  } catch (error) {
    expect(error).toBeInstanceOf(PolicyViolation);
    return error as PolicyViolation;
  }
  throw new Error('expected the policy to refuse');
}

Then('an unknown environment is refused for a read and for a create, with how to proceed', () => {
  const policy = makePolicy(tempDir());
  for (const kind of ['read', 'create'] as const) {
    const error = spRefusal(() => policy.authorize(spOp({ kind, environment: 'stage' })));
    expect(error.rule).toBe('unknown-environment');
    expect(error.message).toContain('How to proceed');
  }
});
Then('a host that is not on the environment allow-list is refused, even for a read, even inside the namespace, and for a user-info trick URL', () => {
  const policy = makePolicy(tempDir());
  expect(spRefusal(() => policy.authorize(spOp({ kind: 'read', host: 'sasmeta.example.com' }))).rule).toBe('host-not-allowed');
  expect(spRefusal(() => policy.authorize(spOp({ host: 'sasmeta.qa.example.com' }))).rule).toBe('host-not-allowed');
  expect(spRefusal(() => policy.authorize(spOp({ host: 'https://sasmeta.dev.example.com@evil.example.net/' }))).rule).toBe('host-not-allowed');
});
Then('a mutating action must name a host or say it is local, a local one is allowed, and a nonprod read without a host is allowed', () => {
  const policy = makePolicy(tempDir());
  expect(spRefusal(() => policy.authorize(spOp({ host: undefined }))).rule).toBe('host-required');
  expect(() => policy.authorize(spOp({ host: undefined, local: true }))).not.toThrow();
  expect(() => policy.authorize(spOp({ kind: 'read', host: undefined }))).not.toThrow();
});
Then('an invalid operation kind is refused as invalid-operation', () => {
  expect(spRefusal(() => makePolicy(tempDir()).authorize(spOp({ kind: 'wipe' as never }))).rule).toBe('invalid-operation');
});

const prodOp = (over: Partial<Operation> = {}) => spOp({ environment: 'prod', host: 'sasmeta.example.com', ...over });
Then('every mutating kind is refused in prod as prod-read-only, with or without the override settings, inside the namespace or not', () => {
  const policy = makePolicy(tempDir(), { SAS_ALLOW_PROD_READS: 'true', SAS_ALLOW_OUTSIDE_NAMESPACE: 'true', SAS_ALLOW_OUTSIDE_NAMESPACE_REASON: 'a long enough reason' });
  for (const kind of ['create', 'update', 'destructive'] as const) {
    for (const target of [spNs('Users'), '/Shared Data/Real']) {
      const error = spRefusal(() => policy.authorize(prodOp({ kind, target })));
      expect(error.rule, `${kind} ${target}`).toBe('prod-read-only');
      expect(error.message).toContain('never allowed there');
    }
  }
});
Then('prod reads are off unless SAS_ALLOW_PROD_READS is true, and then still need a host on the allow-list', () => {
  const off = makePolicy(tempDir());
  const error = spRefusal(() => off.authorize(prodOp({ kind: 'read' })));
  expect(error.rule).toBe('prod-reads-disabled');
  expect(error.message).toContain('SAS_ALLOW_PROD_READS=true');
  const on = makePolicy(tempDir(), { SAS_ALLOW_PROD_READS: 'true' });
  expect(() => on.authorize(prodOp({ kind: 'read' }))).not.toThrow();
  expect(spRefusal(() => on.authorize(prodOp({ kind: 'read', host: undefined }))).rule).toBe('host-required');
  expect(spRefusal(() => on.authorize(prodOp({ kind: 'read', host: 'sasmeta.dev.example.com' }))).rule).toBe('host-not-allowed');
});
Then('SAS_ALLOW_PROD_READS is read as a strict boolean', () => {
  expect(() => makePolicy(tempDir(), { SAS_ALLOW_PROD_READS: 'ture' })).toThrow(/not a valid boolean/);
});
Then('reads are allowed anywhere on nonprod', () => {
  expect(() => makePolicy(tempDir()).authorize(spOp({ kind: 'read', target: '/Shared Data/Anything' }))).not.toThrow();
});
Then('create, update and destructive are allowed inside the run namespace as a name, a path containing it, or a UNC path', () => {
  const policy = makePolicy(tempDir());
  for (const kind of ['create', 'update', 'destructive'] as const) {
    expect(() => policy.authorize(spOp({ kind, target: spNs('Users') })), kind).not.toThrow();
    expect(() => policy.authorize(spOp({ kind, target: `/Shared Data/${spNs('Users')}/Group 1` })), kind).not.toThrow();
    expect(() => policy.authorize(spOp({ kind, target: `\\Shared Data\\${spRun.ns()}` })), kind).not.toThrow();
  }
});
Then('a target outside the namespace is refused as outside-namespace and the message names the namespace, run.ns and the override settings', () => {
  const error = spRefusal(() => makePolicy(tempDir()).authorize(spOp({ target: '/Shared Data/Finance/Users' })));
  expect(error.rule).toBe('outside-namespace');
  expect(error.message).toContain(`outside this run's test namespace "AUTO_${RUN_ID}"`);
  expect(error.message).toContain('run.ns(...)');
  expect(error.message).toContain('SAS_ALLOW_OUTSIDE_NAMESPACE=true together with SAS_ALLOW_OUTSIDE_NAMESPACE_REASON');
});
Then('another run namespace, a similar prefix and a truncated namespace are outside', () => {
  const policy = makePolicy(tempDir());
  for (const target of ['AUTO_261023120000abce_Users', `AUTO_${RUN_ID}x_Users`, `AUTO_${RUN_ID.slice(0, -1)}`, 'auto', `XAUTO_${RUN_ID}_Users`])
    expect(spRefusal(() => policy.authorize(spOp({ target }))).rule, target).toBe('outside-namespace');
});
Then('the namespace comparison ignores case', () => {
  expect(() => makePolicy(tempDir()).authorize(spOp({ target: `auto_${RUN_ID.toUpperCase()}_users` }))).not.toThrow();
});
Then('a mutating action without a target is refused as target-required', () => {
  for (const target of [undefined, '', '  ', [] as string[]]) expect(spRefusal(() => makePolicy(tempDir()).authorize(spOp({ target }))).rule).toBe('target-required');
});
Then('every target of a list must be inside the namespace', () => {
  const policy = makePolicy(tempDir());
  expect(() => policy.authorize(spOp({ target: [spNs('A'), spNs('B')] }))).not.toThrow();
  expect(spRefusal(() => policy.authorize(spOp({ target: [spNs('A'), '/Shared Data/Real'] }))).rule).toBe('outside-namespace');
});
Then('a path that climbs out with dot-dot or a control character is refused as invalid-target even when it starts inside the namespace', () => {
  const policy = makePolicy(tempDir());
  expect(spRefusal(() => policy.authorize(spOp({ target: `/${spNs('Users')}/../Finance` }))).rule).toBe('invalid-target');
  expect(spRefusal(() => policy.authorize(spOp({ target: `${spNs('Users')}\\..\\Finance` }))).rule).toBe('invalid-target');
  expect(spRefusal(() => policy.authorize(spOp({ target: `${spNs('Users')}\u0000/x` }))).rule).toBe('invalid-target');
});
Then('a wildcard target is refused for a destructive action only', () => {
  const policy = makePolicy(tempDir());
  expect(spRefusal(() => policy.authorize(spOp({ target: `${spNs('Users')}*` }))).rule).toBe('invalid-target');
  expect(() => policy.authorize(spOp({ kind: 'create', target: `${spNs('Users')}*` }))).not.toThrow();
});
Then('SAS_NAMESPACE_PATTERN changes the prefix the policy checks', () => {
  const policy = makePolicy(tempDir(), { SAS_NAMESPACE_PATTERN: 'TST_{runId}' });
  expect(() => policy.authorize(spOp({ target: `TST_${RUN_ID}_Users` }))).not.toThrow();
  expect(spRefusal(() => policy.authorize(spOp({ target: spNs('Users') }))).rule).toBe('outside-namespace');
});

const outsideOp = () => spOp({ target: '/Shared Data/Finance/Users' });
const OVERRIDE_REASON = 'cleaning up objects left by ticket SAS-123';
Then('the outside-namespace override without a reason, or with a tiny one, is refused as override-reason-missing', () => {
  expect(spRefusal(() => makePolicy(tempDir(), { SAS_ALLOW_OUTSIDE_NAMESPACE: 'true' }).authorize(outsideOp())).rule).toBe('override-reason-missing');
  expect(spRefusal(() => makePolicy(tempDir(), { SAS_ALLOW_OUTSIDE_NAMESPACE: 'true', SAS_ALLOW_OUTSIDE_NAMESPACE_REASON: 'because' }).authorize(outsideOp())).rule).toBe('override-reason-missing');
});
Then('an override reason alone, without the override switch, changes nothing', () => {
  expect(spRefusal(() => makePolicy(tempDir(), { SAS_ALLOW_OUTSIDE_NAMESPACE_REASON: OVERRIDE_REASON }).authorize(outsideOp())).rule).toBe('outside-namespace');
});
When('the outside-namespace override is on with a proper reason and I authorize and record the operation', () => {
  const policy = makePolicy(W.dir, { SAS_ALLOW_OUTSIDE_NAMESPACE: 'true', SAS_ALLOW_OUTSIDE_NAMESPACE_REASON: OVERRIDE_REASON });
  expect(() => policy.authorize(outsideOp())).not.toThrow();
  policy.record({ op: outsideOp(), outcome: 'ok', durationMs: 5 });
});
Then('the audit record carries the override name and the reason', () => {
  const [record] = readAudit(path.join(W.dir, 'audit.jsonl'));
  expect(record).toMatchObject({ outcome: 'ok', override: 'outside-namespace', reason: OVERRIDE_REASON, target: '/Shared Data/Finance/Users', kind: 'destructive' });
});
Then('the override lifts nothing else: not production, not the host list, not dot-dot, not a missing target', () => {
  const policy = makePolicy(tempDir(), { SAS_ALLOW_OUTSIDE_NAMESPACE: 'true', SAS_ALLOW_OUTSIDE_NAMESPACE_REASON: OVERRIDE_REASON, SAS_ALLOW_PROD_READS: 'true' });
  expect(spRefusal(() => policy.authorize({ ...outsideOp(), environment: 'prod', host: 'sasmeta.example.com' })).rule).toBe('prod-read-only');
  expect(spRefusal(() => policy.authorize({ ...outsideOp(), host: 'evil.example.net' })).rule).toBe('host-not-allowed');
  expect(spRefusal(() => policy.authorize({ ...outsideOp(), target: '/Shared Data/../x' })).rule).toBe('invalid-target');
  expect(spRefusal(() => policy.authorize({ ...outsideOp(), target: undefined })).rule).toBe('target-required');
});
When('a policy refusal happens and then an allowed call is authorized', () => {
  W.data.file = path.join(W.dir, 'audit.jsonl');
  const policy = makePolicy(W.dir);
  W.data.policy = policy;
  spRefusal(() => policy.authorize(spOp({ target: '/Shared Data/Real' })));
  policy.authorize(spOp());
});
Then('the refusal wrote one denied record naming the rule, and the allowed call wrote nothing until record is called', () => {
  const file = W.data.file as string;
  expect(readAudit(file)).toHaveLength(1);
  expect(readAudit(file)[0]).toMatchObject({ outcome: 'denied', reason: 'outside-namespace', driver: 'sas-process', environment: 'dev', operation: 'delete-group', kind: 'destructive', target: '/Shared Data/Real', host: SP_HOST });
  expect(readAudit(file)).toHaveLength(1);
});
Then('an unwritable audit log stops every action before it starts, even a refusal', () => {
  fs.writeFileSync(path.join(W.dir, 'blocker'), 'a file where a folder is needed');
  const run = makeRun();
  const audit = new AuditLog({ file: path.join(W.dir, 'blocker', 'audit.jsonl'), run, env: config() });
  const policy = makePolicy(W.dir, {}, { audit });
  expect(() => policy.authorize(spOp())).toThrow(/cannot be written.*No privileged action runs without an audit record/s);
  expect(() => policy.authorize(spOp({ target: '/x' }))).toThrow(/cannot be written/);
});
Then('guardedOperation authorizes, runs and records ok with a duration, records error and rethrows on failure, and runs nothing when refused', async () => {
  const file = path.join(W.dir, 'audit.jsonl');
  const policy = makePolicy(W.dir);
  let ran = 0;
  expect(
    await guardedOperation(policy, spOp(), () => (ran++, 'done'), (r) => ({ r })),
  ).toBe('done');
  await expect(
    guardedOperation(policy, spOp({ kind: 'update' }), () => {
      ran++;
      throw new Error('tool failed password=<redacted>');
    }),
  ).rejects.toThrow('tool failed');
  await expect(
    guardedOperation(policy, spOp({ target: '/x/y' }), () => {
      ran++;
    }),
  ).rejects.toBeInstanceOf(PolicyViolation);
  expect(ran).toBe(2);
  const records = readAudit(file);
  expect(records.map((r) => r.outcome)).toEqual(['ok', 'error', 'denied']);
  expect(records[0]?.detail).toEqual({ r: 'done' });
  expect(typeof records[0]?.durationMs).toBe('number');
  expect(JSON.stringify(records[1])).not.toContain('hunter2');
});

// ================= health.spec.ts -> preflight.feature =================

const greenCheck = (name: string, detail = 'fine'): HealthCheck => ({ name, hint: `fix ${name}`, run: () => ({ ok: true, detail }) });
const redCheck = (name: string, detail = 'broken'): HealthCheck => ({ name, hint: `fix ${name}: do this`, run: () => ({ ok: false, detail }) });

When('I run preflight with two green checks', async () => {
  W.value = await runPreflight([greenCheck('metadata-port', '8561 open'), greenCheck('bridge')], { env: config() });
});
Then('the preflight report is ok and its table lists every check with its detail', () => {
  const report = W.value as { ok: boolean; rows: { status: string }[]; table: string };
  expect(report.ok).toBe(true);
  expect(report.rows.map((r) => r.status)).toEqual(['ok', 'ok']);
  expect(report.table).toMatch(/^CHECK\s+STATUS\s+DETAIL/);
  expect(report.table).toContain('metadata-port');
  expect(report.table).toContain('8561 open');
});
When('I run preflight with a green, a red, a throwing and a final green check', async () => {
  let ranAfter = false;
  W.data.ranAfter = () => ranAfter;
  const checks: HealthCheck[] = [
    greenCheck('a'),
    redCheck('metadata-port', 'connection refused'),
    {
      name: 'throws',
      hint: 'fix throws',
      run: () => {
        throw new Error('boom');
      },
    },
    {
      name: 'after',
      hint: 'x',
      run: () => {
        ranAfter = true;
        return { ok: true };
      },
    },
  ];
  W.error = await runPreflight(checks, { env: config() }).catch((e: unknown) => e);
});
Then('one PreflightFailed lists every red check with its hint, the check after a red one still ran, and the rows show ok FAILED FAILED ok', () => {
  const error = W.error as PreflightFailed;
  expect(W.error).toBeInstanceOf(PreflightFailed);
  expect((W.data.ranAfter as () => boolean)()).toBe(true);
  expect(error.message).toContain('2 of 4 pre-flight check(s) are red; no test was started');
  expect(error.message).toContain('metadata-port: connection refused');
  expect(error.message).toContain('what to do: fix metadata-port: do this');
  expect(error.message).toContain('throws: boom');
  expect(error.message).toContain('what to do: fix throws');
  expect(error.report.rows.map((r) => r.status)).toEqual(['ok', 'FAILED', 'FAILED', 'ok']);
});
When('I run preflight with a check that never answers and a 50 ms limit', async () => {
  const slow: HealthCheck = { name: 'slow', hint: 'wake it up', timeoutMs: 50, run: () => new Promise<HealthResult>(() => undefined) };
  const started = Date.now();
  W.error = await runPreflight([slow], { env: config() }).catch((e: unknown) => e);
  W.data.elapsed = Date.now() - started;
});
Then('the slow check is red with no answer within 50 ms, not a hang', () => {
  expect(W.data.elapsed as number).toBeLessThan(2_000);
  expect(err().message).toContain('slow: no answer within 50 ms');
});
When('I run preflight with a check that never answers and SAS_PREFLIGHT_TIMEOUT_MS 40', async () => {
  const slow: HealthCheck = { name: 'slow', hint: 'h', run: () => new Promise<HealthResult>(() => undefined) };
  W.error = await runPreflight([slow], { env: config({ SAS_PREFLIGHT_TIMEOUT_MS: '40' }) }).catch((e: unknown) => e);
});
Then('the failure says no answer within 40 ms', () => {
  expect(err().message).toContain('no answer within 40 ms');
});
When('I run preflight with a skipped check and a green check', async () => {
  W.value = await runPreflight([{ ...redCheck('eg-com'), skip: () => 'not on this machine (no Windows)' }, greenCheck('x')], { env: config() });
});
Then('the skipped check shows why and is never red', () => {
  const report = W.value as { rows: unknown[]; table: string };
  expect(report.rows[0]).toMatchObject({ status: 'skipped', detail: 'not on this machine (no Windows)' });
  expect(report.table).toContain('skipped');
});
Then('formatPreflightTable aligns the status column', () => {
  const table = formatPreflightTable([
    { name: 'a', status: 'ok', detail: 'x', durationMs: 1 },
    { name: 'longer-name', status: 'FAILED', detail: 'y', durationMs: 2 },
  ]);
  const lines = table.split('\n');
  expect(lines[1]?.indexOf('ok')).toBe(lines[2]?.indexOf('FAILED'));
});

class FakeDriver extends BaseDriver {
  readonly name = 'fake';
  closed = false;
  constructor(private readonly result: HealthResult | Error) {
    super();
  }
  async health(): Promise<HealthResult> {
    if (this.result instanceof Error) throw this.result;
    return this.result;
  }
  close(): void {
    this.closed = true;
  }
}
Then('a BaseDriver healthCheck is derived from health, and a throwing health is false, not an exception', async () => {
  expect(await new FakeDriver({ ok: true }).healthCheck()).toBe(true);
  expect(await new FakeDriver({ ok: false, detail: 'x' }).healthCheck()).toBe(false);
  expect(await new FakeDriver(new Error('x')).healthCheck()).toBe(false);
});
When('I turn a failing driver into a preflight check and run it', async () => {
  const check = checkOfDriver(new FakeDriver({ ok: false, detail: 'no bridge' }), 'start the bridge');
  W.data.checkName = check.name;
  W.error = await runPreflight([check], { env: config() }).catch((e: unknown) => e);
});
Then('the check is named after the driver and the failure carries its detail and hint', () => {
  expect(W.data.checkName).toBe('fake');
  expect(err().message).toContain('fake: no bridge');
  expect(err().message).toContain('start the bridge');
});

const coreValues = (dir: string, over: Record<string, string> = {}) => ({
  SAS_STATE_DIR: path.join(dir, 'state'),
  SAS_AUDIT_FILE: path.join(dir, 'audit', 'a.jsonl'),
  SAS_ENVIRONMENT: 'dev',
  SAS_ENVIRONMENTS_FILE: path.join(dir, 'envs.json'),
  ...over,
});
const writeEnvsFile = (dir: string) =>
  fs.writeFileSync(path.join(dir, 'envs.json'), JSON.stringify({ environments: { dev: { kind: 'nonprod', hosts: ['sasmeta.dev.example.com'] } } }));

When('I run the core health checks with a declared environment, writable folders and credentials set', async () => {
  writeEnvsFile(W.dir);
  W.value = await runPreflight(coreHealthChecks({ applications: ['smc'], env: config({ ...coreValues(W.dir), SAS_USER: 'u', SAS_PASSWORD: 'secret-pw' }) }), { env: config() });
});
Then('the core checks are environment, state-dir, audit-log and credentials:smc, the table names the environment, and the password never appears', () => {
  const report = W.value as { rows: { name: string }[]; table: string };
  expect(report.rows.map((r) => r.name)).toEqual(['environment', 'state-dir', 'audit-log', 'credentials:smc']);
  expect(report.table).toContain('dev (nonprod)');
  expect(report.table).not.toContain('secret-pw');
});
When('I run the core health checks with an undeclared environment and a missing credential', async () => {
  writeEnvsFile(W.dir);
  W.error = await runPreflight(coreHealthChecks({ applications: ['eg'], env: config(coreValues(W.dir, { SAS_ENVIRONMENT: 'stage' })) }), { env: config() }).catch((e: unknown) => e);
});
Then('both are red, each with its hint', () => {
  expect(err().message).toContain('environment:');
  expect(err().message).toContain('"stage" is not declared');
  expect(err().message).toContain('credentials:eg:');
  expect(err().message).toContain('set SAS_EG_USER and SAS_EG_PASSWORD');
});
When('a logon cooldown is recorded and I run the core health checks', async () => {
  writeEnvsFile(W.dir);
  const env = config({ ...coreValues(W.dir), SAS_USER: 'u', SAS_PASSWORD: 'rejected-pw' });
  new LogonGuard({ env }).recordRejection('dev', new Credentials({ application: 'smc', user: 'u', password: 'rejected-pw' }), 'rejected');
  W.error = await runPreflight(coreHealthChecks({ applications: ['smc'], env }), { env: config() }).catch((e: unknown) => e);
});
Then('the credentials check is red before any test starts and says the logon was not attempted', () => {
  expect(err().message).toContain('credentials:smc:');
  expect(err().message).toContain('logon NOT attempted');
});
When('the audit location is unwritable and I run the core health checks', async () => {
  writeEnvsFile(W.dir);
  fs.writeFileSync(path.join(W.dir, 'blocker'), 'x');
  W.error = await runPreflight(coreHealthChecks({ env: config(coreValues(W.dir, { SAS_AUDIT_FILE: path.join(W.dir, 'blocker', 'a.jsonl') })) }), { env: config() }).catch((e: unknown) => e);
});
Then('the audit-log check is red with the no-audit-no-action hint', () => {
  expect(err().message).toContain('audit-log:');
  expect(err().message).toContain('no privileged action runs without an audit record');
});

// ================= batchToolRunner.spec.ts -> process-driver.feature =================

const BATCH_SECRET = 'Sup3r-S3cret#pw';
const batchSpec = (over: Partial<BatchToolSpec> = {}): BatchToolSpec => ({
  name: 'fake-export',
  command: 'fakebatch',
  kind: 'read',
  options: {
    out: { flag: '--out', style: 'joined' },
    user: { flag: '-user' },
    password: { flag: '-password', secret: true },
    pwstdin: { flag: '-pw', secret: true, via: 'stdin' },
    verbose: { flag: '-v', type: 'switch' },
    names: { flag: '-name', type: 'list' },
    joined: { flag: '-j', type: 'list', delimiter: ',' },
    code: { flag: '--code', pattern: '[a-z0-9]+' },
  },
  exitCodes: {
    '0': { meaning: 'success', ok: true },
    '2': { meaning: 'nothing to export', ok: true },
    '3': { meaning: 'server busy', ok: false, retryable: true },
    '4': { meaning: 'logon rejected', ok: false, rejectedCredentials: true },
  },
  parse: 'lines',
  verified: false,
  ...over,
});
const batchRunner = (over: Partial<BatchToolSpec> = {}, guard = new RecordingGuard()) => new BatchToolRunner(driver({ toolDirs: [toolDir()] }, guard), batchSpec(over));
const batchBuild = (values: Record<string, never | string | number | boolean | string[]>) => batchRunner().buildArguments(values);

Then('logical option names become the tool flags in table order: separate, joined, switch and list styles', () => {
  expect(batchBuild({ user: 'bob', out: 'x.spk', verbose: true, names: ['a', 'b'], joined: ['p', 'q'] }).args).toEqual(['--out=x.spk', '-user', 'bob', '-v', '-name', 'a', '-name', 'b', '-j', 'p,q']);
  expect(batchBuild({ verbose: false }).args).toEqual([]);
  expect(batchRunner({ fixedArgs: ['export'] }).buildArguments({ user: 'u' }).args).toEqual(['export', '-user', 'u']);
});
Then('an option that is not in the table is refused: there is no pass-through of raw flags', () => {
  expect(() => batchBuild({ rm: 'x' } as never)).toThrow(/option "rm" is not in the option table \(known: out, user/);
});
Then('a value starting with a dash, an empty value, a control character and a pattern mismatch are refused, and allowLeadingDash permits a negative number', () => {
  expect(() => batchBuild({ user: '-delete' })).toThrow(/starts with "-"/);
  expect(() => batchBuild({ user: '' })).toThrow(/non-empty text/);
  expect(() => batchBuild({ user: 'a\nb' })).toThrow(/control characters/);
  expect(() => batchBuild({ code: 'ABC!' })).toThrow(/does not match the allowed pattern/);
  expect(() => batchBuild({ code: 'abc1' })).not.toThrow();
  expect(batchRunner({ options: { n: { flag: '-n', allowLeadingDash: true } } }).buildArguments({ n: '-5' }).args).toEqual(['-n', '-5']);
});
Then('a required option must be given and a switch takes true only', () => {
  const r = batchRunner({ options: { pkg: { flag: '-p', required: true }, v: { flag: '-v', type: 'switch' } } });
  expect(() => r.buildArguments({})).toThrow(/option "pkg" is required/);
  expect(() => r.buildArguments({ pkg: 'x', v: 'yes' as never })).toThrow(/is a switch/);
});
Then('a secret option is listed in secretArgs, and via stdin it never appears in the arguments at all; only one stdin secret is allowed', () => {
  const viaArg = batchBuild({ password: BATCH_SECRET });
  expect(viaArg.secretArgs).toEqual([BATCH_SECRET]);
  expect(viaArg.args).toEqual(['-password', BATCH_SECRET]);
  const viaStdin = batchBuild({ pwstdin: BATCH_SECRET });
  expect(viaStdin.args).toEqual([]);
  expect(viaStdin.stdin).toBe(`${BATCH_SECRET}\n`);
  expect(() => batchRunner({ options: { a: { flag: '-a', secret: true, via: 'stdin' }, b: { flag: '-b', secret: true, via: 'stdin' } } }).buildArguments({ a: 'x', b: 'y' })).toThrow(/only one/);
});

const batchRun = (exit: number, extra: Partial<BatchToolSpec> = {}) => batchRunner({ fixedArgs: ['out=line one', 'out=line two', `exit=${exit}`], options: {}, ...extra }).run();

Then('a successful run is ok with the output parsed by the chosen parser, the meaning from the table and verified false', async () => {
  const result = await batchRun(0);
  expect(result).toMatchObject({ ok: true, exitCode: 0, meaning: 'success', retryable: false, rejectedCredentials: false, timedOut: false, verified: false, data: ['line one', 'line two'] });
});
Then('every exit code in the table maps to its meaning, ok flag, retryable and rejectedCredentials', async () => {
  expect(await batchRun(2)).toMatchObject({ ok: true, meaning: 'nothing to export' });
  expect(await batchRun(3)).toMatchObject({ ok: false, meaning: 'server busy', retryable: true });
  expect(await batchRun(4)).toMatchObject({ ok: false, meaning: 'logon rejected', rejectedCredentials: true, retryable: false });
  expect((await batchRun(3)).data).toBeUndefined();
});
Then('an exit code that is not in the table is not ok and says so, and unmappedExit can override it', async () => {
  expect(await batchRun(9)).toMatchObject({ ok: false, meaning: 'unmapped exit code 9 (not in the option table)' });
  expect(await batchRun(0, { exitCodes: {} })).toMatchObject({ ok: true, meaning: 'exit 0 (not described in the option table)' });
  expect(await batchRun(9, { unmappedExit: { meaning: 'something else', ok: false, retryable: true } })).toMatchObject({ meaning: 'something else', retryable: true });
});
Then('a batch tool timeout is not ok, is retryable, and says the tree was ended', async () => {
  const result = await batchRunner({ fixedArgs: ['sleep=5000'], options: {}, timeoutMs: 200 }).run();
  expect(result).toMatchObject({ ok: false, timedOut: true, exitCode: null, retryable: true });
  expect(result.meaning).toContain('timed out');
});
Then('the output parsers are raw, lines, json and keyvalue, and bad json is a parse failure, not a success', async () => {
  expect(parseOutput('raw', 'a\nb')).toBe('a\nb');
  expect(parseOutput('lines', 'a\r\n\r\nb  \n')).toEqual(['a', 'b']);
  expect(parseOutput('json', '{"a":1}')).toEqual({ a: 1 });
  expect(parseOutput('keyvalue', 'Name: x\nCount = 3\n\nnot a pair')).toEqual({ Name: 'x', Count: '3' });
  const result = await batchRunner({ fixedArgs: ['out=not json', 'exit=0'], options: {}, parse: 'json' }).run();
  expect(result.ok).toBe(false);
  expect(result.meaning).toContain('output could not be parsed');
});
Then('a custom parser can be supplied in code', async () => {
  const custom = new BatchToolRunner<number>(driver({ toolDirs: [toolDir()] }), batchSpec({ fixedArgs: ['out=a', 'out=b'], options: {} }), (stdout) => stdout.split('\n').filter(Boolean).length);
  expect((await custom.run()).data).toBe(2);
});
Then('runOrThrow throws BatchToolFailed with the meaning and the end of stderr, and says NOT VERIFIED unless the table is verified', async () => {
  const r = batchRunner({ fixedArgs: ['err=disk is full', 'exit=3'], options: {} });
  const error = (await r.runOrThrow().catch((e: unknown) => e)) as BatchToolFailed;
  expect(error).toBeInstanceOf(BatchToolFailed);
  expect(error.message).toContain('exit 3: server busy');
  expect(error.message).toContain('NOT VERIFIED');
  expect(error.message).toContain('disk is full');
  expect(error.result.retryable).toBe(true);
  const verified = (await batchRunner({ fixedArgs: ['exit=3'], options: {}, verified: true }).runOrThrow().catch((e: unknown) => e)) as Error;
  expect(verified.message).not.toContain('NOT VERIFIED');
});
When('a batch tool echoes a secret it was passed and exits with the logon-rejected code', async () => {
  const { policy, file } = realPolicy();
  W.data.auditFile = file;
  const r = new BatchToolRunner(driver({ toolDirs: [toolDir()] }, policy), batchSpec({ fixedArgs: [`out=echo ${BATCH_SECRET}`, 'exit=4'], parse: 'raw' }));
  W.value = await r.run({ user: 'bob', password: BATCH_SECRET }, { host: 'sasmeta.dev.example.com' });
});
Then('the secret is masked in the result, never reaches the audit file, and rejectedCredentials is true', () => {
  const result = W.value as { stdout: string; rejectedCredentials: boolean };
  expect(result.stdout).toBe('echo ***\n');
  expect(JSON.stringify(result)).not.toContain(BATCH_SECRET);
  expect(fs.readFileSync(W.data.auditFile as string, 'utf8')).not.toContain(BATCH_SECRET);
  expect(result.rejectedCredentials).toBe(true);
});
Then('a password sent via stdin reaches the tool and never appears on its command line', async () => {
  const r = new BatchToolRunner(driver({ toolDirs: [toolDir()] }), batchSpec({ fixedArgs: ['argv', 'stdin'], parse: 'raw' }));
  const result = await r.run({ pwstdin: BATCH_SECRET });
  expect(result.stdout).toBe('["argv","stdin"]\nSTDIN[***]\n');
});
Then('the table kind and the call target and host go to the guard, and the operation is named after the tool', async () => {
  const guard = new RecordingGuard();
  await batchRunner({ kind: 'create', fixedArgs: ['exit=0'], options: {} }, guard).run({}, { target: 'AUTO_x_Folder', host: 'sasmeta.dev.example.com' });
  expect(guard.authorized[0]).toMatchObject({ operation: 'fake-export', kind: 'create', target: 'AUTO_x_Folder', host: 'sasmeta.dev.example.com' });
});
When('a destructive batch tool is run outside the namespace and then inside it with the real policy', async () => {
  const { policy, file, run } = realPolicy();
  W.data.auditFile = file;
  const marker = path.join(W.dir, 'ran');
  W.data.marker = marker;
  const r = new BatchToolRunner(driver({ toolDirs: [toolDir()] }, policy), batchSpec({ kind: 'destructive', fixedArgs: [`child=${marker}`, 'exit=0'], options: {} }));
  W.error = await r.run({}, { target: '/Shared Data/Real', host: 'sasmeta.dev.example.com' }).catch((e: unknown) => e);
  W.data.markerAfterRefusal = fs.existsSync(marker);
  W.value = await r.run({}, { target: run.ns('Folder'), host: 'sasmeta.dev.example.com' });
  if (fs.existsSync(marker)) {
    try {
      process.kill(Number(fs.readFileSync(marker, 'utf8')), 'SIGKILL');
    } catch {
      /* gone */
    }
  }
});
Then('the outside run is refused as outside-namespace and nothing ran, the inside run is ok, and the audit shows denied then ok', () => {
  expect(W.error).toMatchObject({ rule: 'outside-namespace' });
  expect(W.data.markerAfterRefusal).toBe(false);
  expect((W.value as { ok: boolean }).ok).toBe(true);
  expect(readAudit(W.data.auditFile as string).map((x) => x.outcome)).toEqual(['denied', 'ok']);
});

const toolsValid = { tools: { 'fake-export': { command: 'fakebatch', kind: 'read', options: { out: { flag: '--out' } }, exitCodes: { '0': { meaning: 'success', ok: true } }, parse: 'lines' } } };
Then('the batch tools file is read and validated, every table is NOT VERIFIED unless it says so, and no file configured means none', () => {
  const file = path.join(W.dir, 'tools.json');
  fs.writeFileSync(file, JSON.stringify(toolsValid));
  const tools = loadBatchToolSpecs(config({ SAS_BATCH_TOOLS_FILE: file }));
  expect(tools['fake-export']).toMatchObject({ name: 'fake-export', command: 'fakebatch', kind: 'read' });
  expect(tools['fake-export']?.verified).toBeUndefined();
  expect(loadBatchToolSpecs(config())).toEqual({});
  expect(() => loadBatchToolSpecs(config({ SAS_BATCH_TOOLS_FILE: path.join(tempDir(), 'none.json') }))).toThrow(/does not exist/);
  fs.writeFileSync(file, '{ nope');
  expect(() => loadBatchToolSpecs(config({ SAS_BATCH_TOOLS_FILE: file }))).toThrow(/not valid JSON/);
});
Then('bad batch tool tables are refused with the tool and option named', () => {
  const tool = toolsValid.tools['fake-export'];
  const bad = (patch: Record<string, unknown>) => () => parseBatchToolSpecs({ tools: { t: { ...tool, ...patch } } });
  expect(bad({ command: '' })).toThrow(/"command" is required/);
  expect(bad({ kind: 'wipe' })).toThrow(/"kind" must be one of/);
  expect(bad({ options: { x: { flag: 'rm -rf' } } })).toThrow(/option "x": "flag" must look like/);
  expect(bad({ options: { x: { flag: '-x', type: 'weird' } } })).toThrow(/unknown type/);
  expect(bad({ options: { x: { flag: '-x', pattern: '(' } } })).toThrow(/not a valid regular expression/);
  expect(bad({ exitCodes: { zero: { meaning: 'x', ok: true } } })).toThrow(/not a whole number/);
  expect(bad({ exitCodes: { '0': { meaning: 'x' } } })).toThrow(/needs "meaning"/);
  expect(bad({ parse: 'xml' })).toThrow(/unknown parse/);
  expect(bad({ options: undefined })).toThrow(/option table/);
  expect(() => parseBatchToolSpecs({})).toThrow(/"tools" map/);
});

// ================= processDriver.spec.ts -> process-driver.feature =================

const NODE = process.execPath;
const pdFake = (...tokens: string[]) => ({ command: NODE, args: [FAKE_TOOL_SOURCE, ...tokens], kind: 'read' as const, host: 'sasmeta.dev.example.com' });
const PD_SECRET = 'Sup3r-S3cret#pw';
const skipOnNodeLaunch = () => {
  if (LAUNCH_BY_NODE) throw new Error(`SKIP: ${BARE_NAME_NEEDS_UNIX}`);
};

Then('shell metacharacters, quotes, spaces and newlines arrive exactly as written and nothing is executed', async () => {
  const marker = path.join(W.dir, 'pwned');
  const tricky = [`a b`, `"quoted"`, `$(touch ${marker})`, `; touch ${marker}`, '`touch x`', '| cat', '&& echo hi', 'line1\nline2', '*', '~', '%PATH%', '--flag=value with space', ''];
  const result = await driver().run({ ...pdFake('argv'), args: [FAKE_TOOL_SOURCE, ...tricky, 'argv'] });
  expect(result.exitCode).toBe(0);
  expect(JSON.parse(result.stdout.trim()).slice(0, tricky.length)).toEqual(tricky);
  expect(fs.existsSync(marker)).toBe(false);
});
Then('a program that needs a shell, a .bat or .cmd file, is refused as tool-not-allowed', async () => {
  const bat = path.join(W.dir, 'tool.bat');
  fs.writeFileSync(bat, '@echo off\r\n');
  for (const name of [bat, 'tool.cmd']) {
    const error = (await driver({ toolDirs: [W.dir] }).run({ command: name, kind: 'read', host: 'sasmeta.dev.example.com' }).catch((e: unknown) => e)) as ProcessError;
    expect(error).toBeInstanceOf(ProcessError);
    expect(error.code).toBe('tool-not-allowed');
    expect(error.message).toContain('batch file');
  }
});
Then('NUL characters in an argument are refused', async () => {
  await expect(driver().run({ ...pdFake('argv'), args: [FAKE_TOOL_SOURCE, 'a\0b'] })).rejects.toThrow(/NUL/);
});
Then('a bare tool name is found only in SAS_TOOL_DIRS, never on PATH or in the working directory', async () => {
  skipOnNodeLaunch();
  const dir = toolDir();
  const viaConfig = new ProcessDriver({ guard: new RecordingGuard(), environment: 'dev', env: config({ SAS_TOOL_DIRS: `${path.join(tempDir(), 'missing')}, ${dir}` }) });
  expect(viaConfig.toolDirs).toHaveLength(2);
  const result = await viaConfig.run({ command: 'fakebatch', args: ['out=found it'], kind: 'read', host: 'sasmeta.dev.example.com' });
  expect(result.stdout).toBe('found it\n');
  const onPath = new ProcessDriver({ guard: new RecordingGuard(), environment: 'dev', env: config(), toolDirs: [tempDir()], parentEnv: { PATH: `${dir}${path.delimiter}${process.env.PATH}` } });
  const error = (await onPath.run({ command: 'fakebatch', kind: 'read', host: 'sasmeta.dev.example.com' }).catch((e: unknown) => e)) as ProcessError;
  expect(error.code).toBe('tool-not-found');
  expect(error.message).toContain('never searches PATH or the working directory');
  const cwd = process.cwd();
  process.chdir(dir);
  try {
    await expect(driver({ toolDirs: [tempDir()] }).run({ command: 'fakebatch', kind: 'read', host: 'sasmeta.dev.example.com' })).rejects.toMatchObject({ code: 'tool-not-found' });
  } finally {
    process.chdir(cwd);
  }
});
Then('relative tool paths and dot-dot paths are refused as tool-not-allowed', async () => {
  for (const command of ['./fakebatch', 'bin/fakebatch', '../fakebatch', '/tmp/../bin/sh']) {
    const error = (await driver().run({ command, kind: 'read', host: 'sasmeta.dev.example.com' }).catch((e: unknown) => e)) as ProcessError;
    expect(error.code, command).toBe('tool-not-allowed');
  }
});
Then('a link in a tool folder that points outside it is refused', async () => {
  if (process.platform === 'win32') return; // symbolic links need privileges on Windows (the spec skips this there)
  const dir = tempDir('sas-tools-');
  fs.symlinkSync('/bin/sh', path.join(dir, 'sneaky'));
  const error = (await driver({ toolDirs: [dir] }).run({ command: 'sneaky', kind: 'read', host: 'sasmeta.dev.example.com' }).catch((e: unknown) => e)) as ProcessError;
  expect(error.code).toBe('tool-not-allowed');
  expect(error.message).toContain('is outside that tool folder');
});
Then('an absolute path outside the tool folders is allowed by default and refused when explicit paths are off', async () => {
  expect((await driver().run(pdFake('out=ok'))).exitCode).toBe(0);
  const error = (await driver({ allowExplicitPaths: false, toolDirs: [tempDir()] }).run(pdFake('out=ok')).catch((e: unknown) => e)) as ProcessError;
  expect(error.code).toBe('tool-not-allowed');
  expect(error.message).toContain('explicit paths are switched off');
});
Then('with explicit paths off, a program inside a tool folder is still allowed', async () => {
  skipOnNodeLaunch();
  const dir = toolDir();
  expect((await driver({ allowExplicitPaths: false, toolDirs: [dir] }).run({ command: path.join(dir, 'fakebatch'), kind: 'read', host: 'sasmeta.dev.example.com' })).exitCode).toBe(0);
});
Then('a missing explicit path is tool-not-found and a non-executable one is tool-not-allowed', async () => {
  const plain = path.join(W.dir, 'data.txt');
  fs.writeFileSync(plain, 'x', { mode: 0o644 });
  await expect(driver().run({ command: path.join(W.dir, 'nope'), kind: 'read', host: 'sasmeta.dev.example.com' })).rejects.toMatchObject({ code: 'tool-not-found' });
  if (process.platform !== 'win32') await expect(driver().run({ command: plain, kind: 'read', host: 'sasmeta.dev.example.com' })).rejects.toMatchObject({ code: 'tool-not-allowed' });
});
Then('resolveTool on Windows rules tries .exe and .com for a name without extension, checked with a fake platform', () => {
  const dir = tempDir('sas-tools-');
  fs.writeFileSync(path.join(dir, 'ExportPackage.exe'), 'x');
  expect(resolveTool('ExportPackage', { toolDirs: [dir], platform: 'win32' }).path).toBe(path.join(dir, 'ExportPackage.exe'));
  expect(() => resolveTool('ExportPackage', { toolDirs: [dir], platform: 'linux' })).toThrow(/not found/);
});
Then('the driver health reports a missing tool folder, a world-writable one, and none configured', async () => {
  const good = tempDir('sas-tools-');
  fs.chmodSync(good, 0o755);
  expect((await driver({ toolDirs: [good] }).health()).ok).toBe(true);
  expect((await driver({ toolDirs: [] }).health()).detail).toContain('only explicit paths');
  const missing = await driver({ toolDirs: [good, path.join(good, 'nope')] }).health();
  expect(missing.ok).toBe(false);
  expect(missing.detail).toContain('does not exist');
  if (process.platform !== 'win32') {
    const open = tempDir('sas-tools-');
    fs.chmodSync(open, 0o777);
    const world = await driver({ toolDirs: [open] }).health();
    expect(world.ok).toBe(false);
    expect(world.detail).toContain('writable by everyone');
  }
});
Then('only allow-listed environment variables reach the child: a secret in the parent environment never does', async () => {
  const parentEnv = { PATH: process.env.PATH, HOME: '/home/x', SAS_PASSWORD: PD_SECRET, AWS_SECRET_ACCESS_KEY: 'AKIA-secret', MY_OTHER: 'visible?' };
  const result = await driver({ parentEnv }).run(pdFake('env=SAS_PASSWORD', 'env=AWS_SECRET_ACCESS_KEY', 'env=MY_OTHER', 'env=HOME'));
  expect(result.stdout).toBe('ENV[SAS_PASSWORD]=<unset>\nENV[AWS_SECRET_ACCESS_KEY]=<unset>\nENV[MY_OTHER]=<unset>\nENV[HOME]=/home/x\n');
});
Then('SAS_CHILD_ENV_ALLOW replaces the allow-list, and a secret-looking or invalid name on it is refused', async () => {
  const parentEnv = { PATH: process.env.PATH, MY_OTHER: 'now visible' };
  const d = new ProcessDriver({ guard: new RecordingGuard(), environment: 'dev', env: config({ SAS_CHILD_ENV_ALLOW: 'PATH, MY_OTHER' }), toolDirs: [], parentEnv });
  expect((await d.run(pdFake('env=MY_OTHER'))).stdout).toBe('ENV[MY_OTHER]=now visible\n');
  expect(() => new ProcessDriver({ guard: new RecordingGuard(), environment: 'dev', env: config({ SAS_CHILD_ENV_ALLOW: 'PATH,SAS_PASSWORD' }) })).toThrow(/looks like a secret/);
  expect(() => new ProcessDriver({ guard: new RecordingGuard(), environment: 'dev', env: config({ SAS_CHILD_ENV_ALLOW: 'PATH,BAD NAME' }) })).toThrow(/not a valid variable name/);
});
Then('the call can add its own variables, a secret-looking one is masked in the result, and an invalid name is refused', async () => {
  const result = await driver({ parentEnv: { PATH: process.env.PATH } }).run({ ...pdFake('env=SAS_BATCH_TOKEN', 'env=SAS_PROFILE'), env: { SAS_BATCH_TOKEN: PD_SECRET, SAS_PROFILE: 'dev-profile' } });
  expect(result.stdout).toBe('ENV[SAS_BATCH_TOKEN]=***\nENV[SAS_PROFILE]=dev-profile\n');
  await expect(driver().run({ ...pdFake(), env: { 'BAD NAME': 'x' } })).rejects.toMatchObject({ code: 'invalid-input' });
});
Then('the working directory is the driver fixed one unless the call gives an absolute one that exists', async () => {
  const fixed = tempDir();
  expect((await driver({ cwd: fixed }).run(pdFake('cwd'))).stdout.trim()).toBe(fixed);
  const other = tempDir();
  expect((await driver({ cwd: fixed }).run({ ...pdFake('cwd'), cwd: other })).stdout.trim()).toBe(other);
  await expect(driver().run({ ...pdFake('cwd'), cwd: 'relative/dir' })).rejects.toMatchObject({ code: 'invalid-input' });
  await expect(driver().run({ ...pdFake('cwd'), cwd: path.join(fixed, 'nope') })).rejects.toThrow(/does not exist/);
});
Then('a run result carries exit code, stdout, stderr and duration, and a non-zero exit is a result, not an exception', async () => {
  const result = await driver().run(pdFake('out=hello', 'err=warning text', 'exit=3'));
  expect(result).toMatchObject({ exitCode: 3, stdout: 'hello\n', stderr: 'warning text\n', timedOut: false, aborted: false, truncated: false });
  expect(result.durationMs).toBeGreaterThanOrEqual(0);
});
Then('stdin is delivered, and a tool that does not read a large stdin does not hang or crash the driver', async () => {
  expect((await driver().run({ ...pdFake('stdin'), stdin: 'line one\nline two' })).stdout).toContain('STDIN[***');
  const big = 'x'.repeat(2_000_000);
  expect((await driver().run({ ...pdFake('exit=0'), stdin: big })).exitCode).toBe(0);
});
Then('without stdin the program sees a closed input', async () => {
  const result = await driver().run(pdFake('stdin'));
  expect(result.stdout).toBe('STDIN[]\n');
});
Then('output is decoded with the chosen encoding', async () => {
  const result = await driver().run({ ...pdFake('out=café'), encoding: 'latin1' });
  expect(result.stdout).toBe('cafÃ©\n');
});
Then('output beyond maxOutputBytes is dropped, the program is not killed for it, and truncated is set', async () => {
  const result = await driver().run({ ...pdFake('big=500000', 'err=still alive', 'exit=7'), maxOutputBytes: 1000 });
  expect(result.stdout).toHaveLength(1000);
  expect(result.truncated).toBe(true);
  expect(result.exitCode).toBe(7);
  expect(result.stderr).toBe('still alive\n');
});
Then('below the cap nothing is truncated, SAS_PROCESS_MAX_OUTPUT_BYTES sets the default, and a zero cap is refused', async () => {
  expect((await driver().run({ ...pdFake('big=1000'), maxOutputBytes: 1000 })).truncated).toBe(false);
  const d = new ProcessDriver({ guard: new RecordingGuard(), environment: 'dev', env: config({ SAS_PROCESS_MAX_OUTPUT_BYTES: '50' }), toolDirs: [] });
  const result = await d.run(pdFake('big=500'));
  expect(result.stdout).toHaveLength(50);
  await expect(driver().run({ ...pdFake(), maxOutputBytes: 0 })).rejects.toMatchObject({ code: 'invalid-input' });
});
Then('a secret cut in half by the output cap does not leave its first characters at the end of the output', async () => {
  const result = await driver().run({ command: NODE, args: [FAKE_TOOL_SOURCE, `out=${'x'.repeat(994)}${PD_SECRET}`], secretArgs: [PD_SECRET], kind: 'read', host: 'sasmeta.dev.example.com', maxOutputBytes: 1000 });
  expect(result.truncated).toBe(true);
  expect(result.stdout).not.toContain(PD_SECRET.slice(0, 4));
  expect(result.stdout.endsWith('x'.repeat(10))).toBe(true);
});
Then('secretArgs are replaced by *** in the command line, stdout and stderr wherever the tool echoes them, and the real value still reaches the program', async () => {
  const result = await driver().run({
    command: NODE,
    args: [FAKE_TOOL_SOURCE, '-user', 'ajoshi', '-password', PD_SECRET, `out=the password is ${PD_SECRET}`, `err=${encodeURIComponent(PD_SECRET)}`, 'argv'],
    secretArgs: [PD_SECRET],
    kind: 'read',
    host: 'sasmeta.dev.example.com',
  });
  expect(result.stdout).toContain('the password is ***');
  expect(result.stderr).toBe('***\n');
  expect(result.commandLine).toContain('-password ***');
  expect(result.commandLine).not.toContain(PD_SECRET);
  expect(result.stdout).toContain('"-password","***"');
  const all = JSON.stringify(result) + inspect(result);
  expect(all).not.toContain(PD_SECRET);
  expect(all).not.toContain('Sup3r');
});
Then('the program really received the secret value', async () => {
  const file = path.join(W.dir, 'received.txt');
  fs.writeFileSync(path.join(W.dir, 'probe.js'), `require('node:fs').writeFileSync(${JSON.stringify(file)}, process.argv[2]);`);
  await driver().run({ command: NODE, args: [path.join(W.dir, 'probe.js'), PD_SECRET], secretArgs: [PD_SECRET], kind: 'read', host: 'sasmeta.dev.example.com' });
  expect(fs.readFileSync(file, 'utf8')).toBe(PD_SECRET);
});
Then('a value after a flag named like a secret is masked in the described command line even without secretArgs, values with spaces are quoted, and long lines are truncated', () => {
  expect(describeCommand('/x/tool', ['-user', 'bob', '-password', 'forgotten1', '--token', 'abc12345', '-name', 'plain'], [])).toBe('tool -user bob -password *** --token *** -name plain');
  expect(describeCommand('/x/tool', ['-password=inline1'], [])).not.toContain('inline1');
  expect(describeCommand('/x/tool', ['a b', 'c'], [])).toBe('tool "a b" c');
  expect(describeCommand('/x/tool', ['x'.repeat(500)], []).length).toBeLessThan(420);
});
Then('stdin is a secret too: it is masked if the program prints it', async () => {
  const result = await driver().run({ ...pdFake('stdin'), stdin: `${PD_SECRET}\n` });
  expect(result.stdout).not.toContain(PD_SECRET);
  expect(result.stdout).toContain('***');
});
When('a broken program is started with a secret argument and fails to start', async () => {
  const broken = path.join(W.dir, 'broken');
  fs.writeFileSync(broken, 'not a program', { mode: 0o755 });
  W.error = await driver().run({ command: broken, args: ['-password', PD_SECRET], secretArgs: [PD_SECRET], kind: 'read', host: 'sasmeta.dev.example.com' }).catch((e: unknown) => e);
});
Then('the start failure is a spawn-failed ProcessError that never carries the secret in its message, JSON, inspect or stack', () => {
  const error = W.error as ProcessError;
  expect(W.error).toBeInstanceOf(ProcessError);
  expect(error.code).toBe('spawn-failed');
  const all = `${error.message}${JSON.stringify(error)}${inspect(error, { depth: 6, showHidden: true })}${error.stack}`;
  expect(all).not.toContain(PD_SECRET);
});
Then('a program that runs too long is ended with timedOut and a null exit code, and so is everything it started', async () => {
  if (process.platform === 'win32') return; // the process-group kill is POSIX (the spec skips this on Windows)
  const pidFile = path.join(W.dir, 'child.pid');
  const began = Date.now();
  const result = await driver().run({ ...pdFake(`child=${pidFile}`, 'sleep=30000'), timeoutMs: 400 });
  expect(Date.now() - began).toBeLessThan(5_000);
  expect(result.timedOut).toBe(true);
  expect(result.exitCode).toBeNull();
  const childPid = Number(fs.readFileSync(pidFile, 'utf8'));
  expect(childPid).toBeGreaterThan(0);
  expect(await waitUntil(() => !isAlive(childPid))).toBe(true);
});
Then('a program that ignores SIGTERM is still ended by SIGKILL after the grace time', async () => {
  if (process.platform === 'win32') return; // POSIX signals (the spec skips this on Windows)
  const result = await driver({ killGraceMs: 100 }).run({ ...pdFake('ignoreterm', 'sleep=30000'), timeoutMs: 300 });
  expect(result.timedOut).toBe(true);
  expect(result.durationMs).toBeLessThan(5_000);
});
Then('without the tree kill the descendant survives a plain child kill \\(negative control)', async () => {
  if (process.platform === 'win32') return; // POSIX process groups (the spec skips this on Windows)
  const pidFile = path.join(W.dir, 'child.pid');
  const killed: number[] = [];
  const d = driver({
    killTree: (pid) => {
      killed.push(pid);
      process.kill(pid, 'SIGKILL');
    },
  });
  // The spec used timeoutMs: 300; under the parallel conversion load on this VM the fake tool's Node start alone can
  // exceed that, so the descendant would never start and there would be nothing to observe. 2000 ms changes no
  // assertion: the point is that only the direct child is killed and the descendant survives.
  await d.run({ ...pdFake(`child=${pidFile}`, 'sleep=30000'), timeoutMs: 2000 });
  // Under parallel load the fake tool's start can land after the driver's return; wait for the pid file it writes.
  await waitUntil(() => fs.existsSync(pidFile) && fs.readFileSync(pidFile, 'utf8') !== '');
  const childPid = Number(fs.readFileSync(pidFile, 'utf8'));
  expect(killed).toHaveLength(1);
  expect(isAlive(childPid)).toBe(true);
  process.kill(childPid, 'SIGKILL');
});
Then('the abort signal ends the program and its tree, and an already aborted signal never starts it', async () => {
  if (process.platform === 'win32') return; // POSIX process groups (the spec skips this on Windows)
  const pidFile = path.join(W.dir, 'child.pid');
  const controller = new AbortController();
  const pending = driver().run({ ...pdFake(`child=${pidFile}`, 'sleep=30000'), signal: controller.signal, timeoutMs: 20_000 });
  expect(await waitUntil(() => fs.existsSync(pidFile) && fs.readFileSync(pidFile, 'utf8') !== '')).toBe(true);
  controller.abort();
  const result = await pending;
  expect(result.aborted).toBe(true);
  expect(result.timedOut).toBe(false);
  expect(await waitUntil(() => !isAlive(Number(fs.readFileSync(pidFile, 'utf8'))))).toBe(true);
  await expect(driver().run({ ...pdFake(), signal: controller.signal })).rejects.toMatchObject({ code: 'aborted' });
});
Then('a descendant that keeps the output pipe open after the program exited does not hang the driver and is ended too', async () => {
  if (process.platform === 'win32') return; // POSIX process groups (the spec skips this on Windows)
  const pidFile = path.join(W.dir, 'child.pid');
  const began = Date.now();
  const result = await driver().run({ ...pdFake(`child-inherit=${pidFile}`, 'out=done', 'exit=0'), timeoutMs: 20_000 });
  expect(Date.now() - began).toBeLessThan(5_000);
  expect(result).toMatchObject({ exitCode: 0, timedOut: false });
  expect(result.stdout).toBe('done\n');
  expect(await waitUntil(() => !isAlive(Number(fs.readFileSync(pidFile, 'utf8'))))).toBe(true);
});
Then('close ends programs that are still running', async () => {
  if (process.platform === 'win32') return; // POSIX process groups (the spec skips this on Windows)
  const pidFile = path.join(W.dir, 'child.pid');
  const d = driver();
  const pending = d.run({ ...pdFake(`child=${pidFile}`, 'sleep=30000'), timeoutMs: 20_000 });
  expect(await waitUntil(() => fs.existsSync(pidFile) && fs.readFileSync(pidFile, 'utf8') !== '')).toBe(true);
  d.close();
  const result = await pending;
  expect(result.exitCode).toBeNull();
  expect(await waitUntil(() => !isAlive(Number(fs.readFileSync(pidFile, 'utf8'))))).toBe(true);
});
Then('on Windows the whole tree is ended with taskkill \\/T \\/F called by absolute path, and killing a missing process group is not an error', () => {
  expect(windowsTreeKill(4242, 'C:\\Windows')).toEqual({ command: 'C:\\Windows\\System32\\taskkill.exe', args: ['/pid', '4242', '/T', '/F'] });
  expect(() => killProcessTree(2_147_483_000, 10, 'linux')).not.toThrow();
});
Then('timeoutMs must be a positive whole number and SAS_PROCESS_TIMEOUT_MS sets the default', async () => {
  await expect(driver().run({ ...pdFake(), timeoutMs: 0 })).rejects.toMatchObject({ code: 'invalid-input' });
  const d = new ProcessDriver({ guard: new RecordingGuard(), environment: 'dev', env: config({ SAS_PROCESS_TIMEOUT_MS: '300' }), toolDirs: [], killGraceMs: 100, drainMs: 100 });
  expect((await d.run(pdFake('sleep=10000'))).timedOut).toBe(true);
});
Then('the operation handed to the guard carries driver, kind, operation, target, host and environment, and a result is recorded', async () => {
  const guard = new RecordingGuard();
  await driver({}, guard).run({ ...pdFake('exit=0'), kind: 'update', operation: 'rename-group', target: 'AUTO_x_Users', host: 'sasmeta.dev.example.com' });
  expect(guard.authorized[0]).toEqual({ driver: 'sas-process', operation: 'rename-group', kind: 'update', environment: 'dev', target: 'AUTO_x_Users', host: 'sasmeta.dev.example.com' });
  expect(guard.recorded[0]).toMatchObject({ outcome: 'ok', detail: { tool: 'node', exitCode: 0, timedOut: false } });
  await driver({}, guard).run({ command: NODE, args: [FAKE_TOOL_SOURCE], kind: 'read' });
  expect(guard.authorized[1]?.operation).toBe('run:node');
});
Then('a guard refusal stops everything: the program is not started and nothing is recorded as run', async () => {
  const guard = new RecordingGuard();
  guard.deny = new Error('refused');
  const marker = path.join(W.dir, 'ran');
  fs.writeFileSync(path.join(W.dir, 'touch.js'), `require('node:fs').writeFileSync(${JSON.stringify(marker)}, 'x')`);
  await expect(driver({}, guard).run({ command: NODE, args: [path.join(W.dir, 'touch.js')], kind: 'create', target: 'x', local: true })).rejects.toThrow('refused');
  expect(fs.existsSync(marker)).toBe(false);
  expect(guard.recorded).toEqual([]);
});
Then('a non-zero exit, a timeout and a start failure are recorded as error and exit 0 as ok, with short facts and no arguments', async () => {
  const guard = new RecordingGuard();
  const d = driver({}, guard);
  await d.run(pdFake('exit=0'));
  await d.run(pdFake('exit=2'));
  await d.run({ ...pdFake('sleep=5000'), timeoutMs: 150 });
  await d.run({ command: path.join(tempDir(), 'missing'), kind: 'read', host: 'sasmeta.dev.example.com' }).catch(() => undefined);
  expect(guard.recorded.map((r) => r.outcome)).toEqual(['ok', 'error', 'error', 'error']);
  expect(guard.recorded[3]?.detail).toEqual({ tool: 'missing', error: 'tool-not-found' });
  expect(JSON.stringify(guard.recorded)).not.toContain(FAKE_TOOL_SOURCE);
});
When('a destructive process call is made outside the namespace and then inside it with the real policy', async () => {
  const { policy, file, run } = realPolicy();
  W.data.auditFile = file;
  const d = driver({}, policy);
  const marker = path.join(W.dir, 'ran');
  W.data.marker = marker;
  fs.writeFileSync(path.join(W.dir, 'touch.js'), `require('node:fs').writeFileSync(${JSON.stringify(marker)}, 'x')`);
  const call = (target: string) => ({ command: NODE, args: [path.join(W.dir, 'touch.js')], kind: 'destructive' as const, operation: 'delete-group', target, host: 'sasmeta.dev.example.com' });
  W.error = await d.run(call('/Shared Data/Finance')).catch((e: unknown) => e);
  W.data.markerAfterRefusal = fs.existsSync(marker);
  W.value = await d.run(call(run.ns('Users')));
});
Then('the outside call is refused as outside-namespace before anything runs, the inside call runs, and the audit shows denied then ok', () => {
  expect(W.error).toBeInstanceOf(PolicyViolation);
  expect((W.error as PolicyViolation).rule).toBe('outside-namespace');
  expect(W.data.markerAfterRefusal).toBe(false);
  expect((W.value as { exitCode: number }).exitCode).toBe(0);
  expect(fs.existsSync(W.data.marker as string)).toBe(true);
  expect(readAudit(W.data.auditFile as string).map((r) => `${r.outcome}:${r.operation}`)).toEqual(['denied:delete-group', 'ok:delete-group']);
});
Then('with the real policy a host outside the environment is refused, and prod only reads and only with SAS_ALLOW_PROD_READS', async () => {
  const { policy } = realPolicy();
  await expect(driver({}, policy).run({ ...pdFake(), host: 'sasmeta.example.com' })).rejects.toMatchObject({ rule: 'host-not-allowed' });
  const prod = driver({ environment: 'prod' }, policy);
  await expect(prod.run({ ...pdFake(), host: 'sasmeta.example.com' })).rejects.toMatchObject({ rule: 'prod-reads-disabled' });
  await expect(prod.run({ ...pdFake(), kind: 'update', target: 'x', host: 'sasmeta.example.com' })).rejects.toMatchObject({ rule: 'prod-read-only' });
  const reading = driver({ environment: 'prod' }, realPolicy({ SAS_ALLOW_PROD_READS: 'true' }).policy);
  expect((await reading.run({ ...pdFake('out=ok'), host: 'sasmeta.example.com' })).stdout).toBe('ok\n');
});
Then('the audit file never contains a secret passed as an argument', async () => {
  const { policy, file } = realPolicy();
  await driver({}, policy).run({ ...pdFake('exit=1'), args: [FAKE_TOOL_SOURCE, '-password', PD_SECRET, 'exit=1'], secretArgs: [PD_SECRET] });
  expect(fs.readFileSync(file, 'utf8')).not.toContain(PD_SECRET);
  expect(readAudit(file)).toHaveLength(1);
});
