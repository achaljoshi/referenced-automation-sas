import { expect, test as pwTest } from '@playwright/test';
import { clearRegisteredSecrets } from '../../src/core';
import { createBdd } from 'playwright-bdd';
import { test } from './fixtures';
import { APPROVED_SCRIPT_NAME, AmbiguousLocatorError, BRIDGE_ERROR_CODES, BRIDGE_PROTOCOL_VERSION, BRIDGE_SHA256, ComClassRefusedError, ComClient, ComObject, DEFAULT_COM_PROGIDS, DESKTOP_OPS, type DesktopCommand, DesktopElementNotFoundError, type DesktopOp, DesktopSession, DesktopTransportError, type DialogMode, EG_PROGID_PREFIX, FAKE_EG_PATH, FAKE_PROJECT_PATH, FAKE_SMC_PATH, FakeComError, FakeDesktop, type GuardedOperation, type GuardedResult, LogonRejected, OP_KIND, type OperationGuard, PowerShellTransport, ProcessTransport, RECORDER_OPS, REDACTED, type RejectionStyle, RemoteTransport, SasEnterpriseGuide, SasEnterpriseGuideUi, SasManagementConsole, assertBridgeVerified, bridgeHash, bridgeScriptPath, clearRejectedLogons, closeness, compareProgIdVersions, decodeLine, describeCommand, desktopConfig, desktopExpect, discoverEgProgId, encodeRequest, formatDoctor, formatInspection, formatWindows, guarded, insideAuthorizedOperation, inspectWindows, javaAccessBridgeHint, locatorFor, looksSecret, openDesktopSession, permissiveGuard, readBridgeScript, redactCommand, runDoctor, scrub, startDesktopTransport, startFakeDesktop, windowPatternFor } from '../../src/desktop';
import { dispatchedOps, scriptText } from '../../tests/desktop/bridgeScript';
import { button, startDemo } from '../../tests/desktop/demoDesktop';
import { STARTUP_BUDGET_MS, builtInspectCli, captureLogs, repoRoot, runNode, standInBridge, tempDir, withEnv } from '../../tests/desktop/support';
import { ConfigReader, remote, testing } from '@automation/referenced-automation-utils';
import { type ChildProcess } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

// Internal steps for the framework's own desktop specs (Phase 2b, DESKTOP group).
// Each original plain spec under tests/desktop/ became a group below: its module-level helpers and every test body are
// preserved verbatim (only imports and relative paths were adapted to this file's location), registered as named cases.
// A scenario names one case; the When step runs it (with the original beforeEach/afterEach hooks of its group) and the
// Then step asserts it completed. Assertions inside a case are the original spec's own expect() calls, so a regression
// fails the scenario exactly as it failed the old test. test.skip(condition, reason) inside a case or a describe is
// honoured through SkipSignal / the group's skip reason, exactly as the old spec behaved (the three skips are all
// win32-only gates, so on this Linux VM every case actually runs).

const { When, Then } = createBdd(test);

type CaseFn = () => Promise<unknown> | unknown;
interface GroupHooks { beforeEach?: CaseFn; afterEach?: CaseFn }
interface CaseDef { group: string; fn: CaseFn; skipReason?: string }

const caseGroups = new Map<string, GroupHooks>();
const internalCases = new Map<string, CaseDef>();

class SkipSignal extends Error { constructor(readonly reason: string) { super(reason); } }
let executing = false;

// tests/desktop/config.spec.ts called useCleanSasEnv() (tests/core/support), which registers real Playwright hooks - impossible
// at step-module load. The identical save/clear/restore logic is registered here as the config group's own hooks instead.
let savedSasEnv: Record<string, string | undefined> = {};
function cleanSasEnvSave(): void {
  savedSasEnv = {};
  for (const key of Object.keys(process.env)) {
    if (key.startsWith('SAS_')) { savedSasEnv[key] = process.env[key]; delete process.env[key]; }
  }
  clearRegisteredSecrets();
}
function cleanSasEnvRestore(): void {
  for (const key of Object.keys(process.env)) if (key.startsWith('SAS_') && !(key in savedSasEnv)) delete process.env[key];
  for (const [key, value] of Object.entries(savedSasEnv)) if (value !== undefined) process.env[key] = value;
  clearRegisteredSecrets();
}

type AddFn = (title: string, fn: CaseFn) => void;
interface TestShim {
  (title: string, fn: CaseFn): void;
  describe: (title: string, fn: () => void) => void;
  beforeEach: (fn: CaseFn) => void;
  afterEach: (fn: CaseFn) => void;
  skip: (cond: boolean, reason: string) => void;
}

// A drop-in stand-in for Playwright's `test` object as the original specs used it: test(title, fn),
// test.describe(title, fn) (nesting prefixes the case key), test.beforeEach / test.afterEach (group hooks),
// test.skip(cond, reason) (inside a case: skip that case; at describe level: skip every case registered after it
// in that describe, which is how the PowerShellTransport describe used it).
function makeTest(group: string, hooks: GroupHooks): unknown {
  const scopes: Array<{ skipReason?: string }> = [];
  const prefixes: string[] = [];
  const add: AddFn = (title, fn) => {
    const full = [...prefixes, title].join(' › ');
    const skipReason = [...scopes].reverse().find((s) => s.skipReason)?.skipReason;
    internalCases.set(`${group}:${full}`, { group, fn, skipReason });
  };
  const shim = Object.assign(
    (title: string, fn: CaseFn) => add(title, fn),
    {
      describe: (title: string, fn: () => void) => { prefixes.push(title); scopes.push({}); try { fn(); } finally { prefixes.pop(); scopes.pop(); } },
      beforeEach: (fn: CaseFn) => { const prev = hooks.beforeEach; hooks.beforeEach = prev ? async () => { await prev(); await fn(); } : fn; },
      afterEach: (fn: CaseFn) => { const prev = hooks.afterEach; hooks.afterEach = prev ? async () => { await prev(); await fn(); } : fn; },
      skip: (cond: boolean, reason: string) => {
        if (!cond) return;
        if (executing) throw new SkipSignal(reason);
        const scope = scopes[scopes.length - 1]; if (scope) scope.skipReason = reason;
      },
    },
  );
  return shim;
}

function registerGroup(group: string, register: (add: AddFn, hooks: GroupHooks) => void): void {
  const hooks: GroupHooks = {};
  caseGroups.set(group, hooks);
  register((title, fn) => {
    // registration goes through makeTest's describe-aware add; this fallback is unused by the groups below
    internalCases.set(`${group}:${title}`, { group, fn });
  }, hooks);
}

let lastOutcome: { status: 'passed' } | { status: 'failed'; error: unknown } | { status: 'skipped'; reason: string } | undefined;

When('I run the desktop internal case {string}', async ({}, key: string) => {
  const def = internalCases.get(key);
  if (!def) throw new Error(`unknown desktop internal case: ${key} (${internalCases.size} cases registered)`);
  if (def.skipReason) { lastOutcome = { status: 'skipped', reason: def.skipReason }; return; }
  const hooks = caseGroups.get(def.group) ?? {};
  executing = true;
  try {
    if (hooks.beforeEach) await hooks.beforeEach();
    await def.fn();
    lastOutcome = { status: 'passed' };
  } catch (error) {
    lastOutcome = error instanceof SkipSignal ? { status: 'skipped', reason: error.reason } : { status: 'failed', error };
  } finally {
    executing = false;
    if (hooks.afterEach) {
      try { await hooks.afterEach(); } catch (error) { if (lastOutcome?.status === 'passed') lastOutcome = { status: 'failed', error }; }
    }
  }
});

Then('the desktop internal case passes', async () => {
  if (!lastOutcome) throw new Error('no desktop internal case has run');
  if (lastOutcome.status === 'skipped') pwTest.skip(true, lastOutcome.reason);
  if (lastOutcome.status === 'failed') throw lastOutcome.error;
});

// ===== tests/desktop/assertions.spec.ts =====
function register_assertions(hooks: GroupHooks): void {
  const test = makeTest('assertions', hooks) as unknown as TestShim;
  const ANSI = new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*m`, 'g');
  const plain = (text: string) => text.replace(ANSI, '');

  const demo = () =>
    startDemo((w, { desktop, log }) => {
      desktop.attach(w, button('OK', log, { automationId: 'okButton' }));
      desktop.attach(w, button('Cancel', log, { automationId: 'cancelButton', enableAfterMs: 250 }));
      desktop.attach(w, { controlType: 'Edit', name: 'User ID:', automationId: 'userId', value: 'sasdemo' });
      desktop.attach(w, { controlType: 'Edit', name: 'Password:', automationId: 'pwd', value: 'hunter2-SECRET', isPassword: true });
      desktop.attach(w, { controlType: 'Text', name: 'Connected to Dev' });
      desktop.attach(w, { controlType: 'CheckBox', name: 'Remember me', toggle: 'On' });
      desktop.attach(w, { controlType: 'ListItem', name: 'Profile A', selectable: true, selected: true });
      desktop.attach(w, { controlType: 'ListItem', name: 'Profile B', selectable: true });
    });

  test.describe('desktop assertions retry like Playwright\'s', () => {
    test('toExist waits for a control that appears late, and .not waits for one that goes away', async () => {
      const d = await startDemo((w, { desktop }) => {
        desktop.attach(w, { controlType: 'Text', name: 'Later', appearAfterMs: 200 });
        const going = desktop.attach(w, { controlType: 'Text', name: 'Going' });
        setTimeout(() => desktop.dispose(going), 200);
      });
      const win = d.app.window(/Demo/);
      await desktopExpect(win.getByName('Later')).toExist({ timeout: 1500 });
      await desktopExpect(win.getByName('Going')).not.toExist({ timeout: 1500 });
    });

    test('toBeEnabled waits for a control to become enabled; fails (with the state) when it does not', async () => {
      const d = await demo();
      const cancel = d.app.window(/Demo/).getByName('Cancel');
      await desktopExpect(cancel).toBeEnabled({ timeout: 1500 });
      const never = d.app.window(/Demo/).getByName('Never there');
      const failure = (await desktopExpect(never).toBeEnabled({ timeout: 150 }).catch((e: unknown) => e)) as Error;
      expect(failure.message).toMatch(/toBeEnabled/);
      expect(failure.message).toMatch(/control not on the screen/);
    });

    test('toHaveText / toContainText: strings and patterns, retried until the text changes', async () => {
      const d = await demo();
      const win = d.app.window(/Demo/);
      await desktopExpect(win.getByName('User ID:')).toHaveText('sasdemo');
      await desktopExpect(win.getByName('User ID:')).toContainText('SASD'); // contains is case-insensitive
      await desktopExpect(win.getByName('User ID:')).toHaveText(/^sas/);
      await desktopExpect(win.getByName('User ID:')).not.toHaveText('other');
      await desktopExpect(win.getByName('Connected to Dev')).toHaveText('Connected to Dev'); // no value: the name is the text
      setTimeout(() => {
        const edit = d.window.find((e) => e.name === 'User ID:');
        if (edit) edit.value = 'changed later';
      }, 200);
      await desktopExpect(win.getByName('User ID:')).toHaveText('changed later', { timeout: 1500 });
      const failure = (await desktopExpect(win.getByName('User ID:')).toHaveText('nope', { timeout: 100 }).catch((e: unknown) => e)) as Error;
      expect(plain(failure.message)).toContain('Expected: "nope"');
      expect(plain(failure.message)).toContain('Received: "changed later"');
    });

    test('toBeSelected and toBeChecked', async () => {
      const d = await demo();
      const win = d.app.window(/Demo/);
      await desktopExpect(win.getByName('Profile A')).toBeSelected();
      await desktopExpect(win.getByName('Profile B')).not.toBeSelected();
      await win.getByName('Profile B').select();
      await desktopExpect(win.getByName('Profile B')).toBeSelected();
      await desktopExpect(win.getByName('Profile A')).not.toBeSelected(); // selecting one deselects its siblings
      await desktopExpect(win.getByName('Remember me')).toBeChecked();
      await win.getByName('Remember me').uncheck();
      await desktopExpect(win.getByName('Remember me')).not.toBeChecked();
      const failure = (await desktopExpect(win.getByName('Remember me')).toBeChecked({ timeout: 100 }).catch((e: unknown) => e)) as Error;
      expect(failure.message).toContain('not checked');
    });

    test('a window\'s toHaveTitle follows the title as it changes', async () => {
      const d = await demo();
      const win = d.app.window(/Demo/);
      await desktopExpect(win).toHaveTitle('Demo window');
      await desktopExpect(win).toHaveTitle(/^Demo/);
      setTimeout(() => (d.window.name = 'Sales - Demo window'), 200);
      await desktopExpect(d.app.window(/Demo window/)).toHaveTitle(/^Sales/, { timeout: 1500 });
      await desktopExpect(d.app.window(/Demo window/)).not.toHaveTitle(/Other/);
    });
  });

  test.describe('"On the screen now" diagnostics when a control is missing', () => {
    test('lists the window, the controls with names and ids, and the closest match', async () => {
      const d = await demo();
      const failure = (await desktopExpect(d.app.window(/Demo/).getByName('Okay')).toExist({ timeout: 100 }).catch((e: unknown) => e)) as Error;
      const text = failure.message;
      expect(text).toContain('On the screen now (window "Demo window"');
      expect(text).toContain(`pid ${d.process.pid}`);
      expect(text).toContain('Button "OK" #okButton');
      expect(text).toContain('Button "Cancel" #cancelButton');
      expect(text).toContain('Edit "User ID:" #userId');
      expect(text).toMatch(/Closest to "Okay": Button "OK" #okButton/);
    });

    test('an automation id that is missing is matched against ids ("okBtn" -> okButton)', async () => {
      const d = await demo();
      const failure = (await desktopExpect(d.app.window(/Demo/).getByAutomationId('okButon')).toExist({ timeout: 100 }).catch((e: unknown) => e)) as Error;
      expect(failure.message).toMatch(/Closest to "okButon": Button "OK" #okButton/);
    });

    test('a password is never shown: not its value, not in the control list, and the field is marked', async () => {
      const d = await demo();
      const failure = (await desktopExpect(d.app.window(/Demo/).getByName('Missing')).toExist({ timeout: 100 }).catch((e: unknown) => e)) as Error;
      expect(failure.message).not.toContain('hunter2');
      expect(failure.message).not.toContain('SECRET');
      expect(failure.message).toContain('Edit "Password:" #pwd (password field)');
      expect(failure.message).not.toContain('sasdemo'); // no input field's value is listed at all, not just passwords
    });

    test('toHaveText on a password field never matches and never reveals it, whatever is expected', async () => {
      const d = await demo();
      const pwd = d.app.window(/Demo/).getByName('Password:');
      const failure = (await desktopExpect(pwd).toHaveText('my guess', { timeout: 100 }).catch((e: unknown) => e)) as Error;
      expect(failure).toBeDefined();
      expect(failure.message).not.toContain('hunter2-SECRET'); // the real value is never read
      expect(plain(failure.message)).toContain('Received: "(password field - not shown)"');
      const exact = (await desktopExpect(pwd).toHaveText('hunter2-SECRET', { timeout: 100 }).catch((e: unknown) => e)) as Error;
      expect(exact).toBeDefined(); // even the right guess must NOT pass: a test cannot confirm a password by assertion
      await desktopExpect(pwd).not.toHaveText('hunter2-SECRET'); // .not passes: nothing is ever read
    });

    test('a window that is missing is described by what IS open', async () => {
      const d = await demo();
      d.desktop.addWindow(d.process, { title: 'Log On', children: [{ controlType: 'Button', name: 'OK' }] });
      const failure = (await desktopExpect(d.app.window(/Missing dialog/)).toExist({ timeout: 100 }).catch((e: unknown) => e)) as Error;
      expect(failure.message).toMatch(/On the screen now \(window "(Demo window|Log On)"/);
      expect(failure.message).toMatch(/Another window is open \("(Demo window|Log On)"\)/);
    });

    test('the message is bounded: a window with hundreds of controls lists a few and says how many there are', async () => {
      const d = await startDemo((w, { desktop }) => {
        for (let i = 0; i < 300; i++) desktop.attach(w, { controlType: 'Button', name: `Button number ${i}`, automationId: `b${i}` });
      });
      const failure = (await desktopExpect(d.app.window(/Demo/).getByName('Missing')).toExist({ timeout: 100 }).catch((e: unknown) => e)) as Error;
      expect(failure.message).toMatch(/controls \(25 of 300\)/);
      expect(failure.message.length).toBeLessThan(5000);
    });
  });

  test('closeness: containment is 0, a typo is its distance, unrelated is undefined', () => {
    expect(closeness('ok', 'OK')).toBe(0);
    expect(closeness('Okay', 'OK')).toBe(0); // 'okay' contains 'ok'
    expect(closeness('Cancle', 'Cancel')).toBe(2);
    expect(closeness('Cancel', 'Banana')).toBeUndefined();
    expect(closeness('', 'x')).toBeUndefined();
  });
}
registerGroup('assertions', (_add, hooks) => register_assertions(hooks));

// ===== tests/desktop/com.spec.ts =====
function register_com(hooks: GroupHooks): void {
  const test = makeTest('com', hooks) as unknown as TestShim;
  // The COM route, against the stand-in's fake COM runtime (the PowerShell bridge's com.* operations are NOT VERIFIED on Windows).

  function recordingGuard(deny?: (op: GuardedOperation) => boolean): OperationGuard & { asked: GuardedOperation[]; results: GuardedResult[] } {
    const asked: GuardedOperation[] = [];
    const results: GuardedResult[] = [];
    return {
      asked,
      results,
      authorize(op) {
        asked.push(op);
        if (deny?.(op)) throw new Error(`policy: ${op.operation} refused`);
      },
      record: (r) => void results.push(r),
    };
  }

  test.describe('COM client', () => {
    test('creates an allow-listed class, reads, writes and calls members case-insensitively; results that are objects come back as handles', async () => {
      const fake = startFakeDesktop();
      const sample = { Name: 'root', Count: 2, child: { Label: 'kid', Items: [1, 'two', true, null] }, Add: (a: number, b: number) => a + b, Echo: (o: { Label: string }) => o.Label };
      fake.desktop.com.register('SASObjectManager.Sample', () => sample);
      const com = new ComClient(fake.session());
      const root = await com.create('SASObjectManager.Sample');
      expect(await root.get('name')).toBe('root'); // COM member names are case-insensitive
      expect(await root.call('Add', [2, 3])).toBe(5);
      const child = (await root.get('Child')) as ComObject;
      expect(child).toBeInstanceOf(ComObject);
      expect(await child.get('Label')).toBe('kid');
      expect(await root.get('Child.Items')).toEqual([1, 'two', true, null]); // arrays and null survive
      expect(await root.call('Echo', [child])).toBe('kid'); // a COM object passes back in as an argument
      await root.set('Name', 'renamed');
      expect(sample.Name).toBe('renamed');
      await root.set('Child.Label', 'changed'); // dotted path: the last segment is written
      expect(sample.child.Label).toBe('changed');
    });

    test('an unknown member, a missing path and an unknown handle are errors with a message, not a crash', async () => {
      const fake = startFakeDesktop();
      fake.desktop.com.register('SASObjectManager.Sample', () => ({ Name: 'x', Fail: () => { throw new FakeComError('the server is gone', 'SESSION_LOST'); }, Boom: () => { throw new Error('boom'); } }));
      const com = new ComClient(fake.session());
      const o = await com.create('SASObjectManager.Sample');
      await expect(o.get('NoSuchMember')).rejects.toThrow(/Unknown name/);
      await expect(o.get('Name.Deeper')).rejects.toThrow(/returned nothing|does not lead/);
      await expect(o.call('Boom')).rejects.toThrow(/boom/);
      await expect(o.call('Fail')).rejects.toMatchObject({ cause: { code: 'SESSION_LOST' } });
      await o.release();
      await expect(o.get('Name')).rejects.toThrow(/unknown COM object handle/);
    });

    test('allow-list: a class outside it is refused before anything is sent, and creating nothing leaves no handle behind', async () => {
      const fake = startFakeDesktop();
      fake.desktop.com.register('WScript.Shell', () => ({ Run: () => 0 }));
      const com = new ComClient(fake.session());
      for (const bad of ['WScript.Shell', 'Excel.Application', 'SASEGObjectModel', 'SASObjectManager', 'SASObjectManager.X;calc', '{00000000-0000-0000-0000-000000000000}', '..\\evil']) {
        await expect(com.create(bad), bad).rejects.toBeInstanceOf(ComClassRefusedError);
      }
      expect(fake.desktop.calls.filter((c) => c.op === 'com.create')).toHaveLength(0); // never reached the bridge
      expect(fake.desktop.com.openHandles).toBe(0);
    });

    test('allow-list: the bridge refuses on its own even when the TypeScript side was widened (defence in depth)', async () => {
      const fake = startFakeDesktop(); // the bridge's allow-list stays the default
      fake.desktop.com.register('WScript.Shell', () => ({ Run: () => 0 }));
      const widened = new ComClient(fake.session(), { allowProgIds: ['WScript.*'] });
      const error = await widened.create('WScript.Shell').catch((e: unknown) => e);
      expect(error).toBeInstanceOf(ComClassRefusedError);
      expect(fake.desktop.com.refused).toEqual(['WScript.Shell']); // the bridge itself said no
      expect(fake.desktop.com.created).toEqual([]);
    });

    test('allow-list: patterns are case-insensitive whole-name wildcards, configurable, and the bridge is told them', async () => {
      const fake = startFakeDesktop({ allowProgIds: ['MyVendor.Thing.*'] });
      fake.desktop.com.register('myvendor.thing.2', () => ({ Ok: true }));
      fake.desktop.com.register('SASObjectManager.ObjectFactoryMulti2', () => ({}));
      const com = new ComClient(fake.session(), { allowProgIds: ['MyVendor.Thing.*'] });
      expect(com.isAllowed('MYVENDOR.THING.7')).toBe(true);
      expect(com.isAllowed('MyVendor.Thing')).toBe(false);
      expect(com.isAllowed('XMyVendor.Thing.1')).toBe(false);
      await expect(com.create('SASObjectManager.ObjectFactoryMulti2')).rejects.toBeInstanceOf(ComClassRefusedError); // the default is replaced, not extended
      expect(await (await com.create('myvendor.thing.2')).get('Ok')).toBe(true);
    });

    test('an allowed class that is not registered says so (and mentions the 32-bit PowerShell)', async () => {
      const fake = startFakeDesktop();
      const error = (await new ComClient(fake.session()).create('SASEGObjectModel.Application.9.9').catch((e: unknown) => e)) as Error;
      expect(error.message).toMatch(/not registered/);
      expect(error.message).toMatch(/32-bit/);
    });

    test('list shows only registered classes the allow-list lets through, optionally by prefix', async () => {
      const fake = startFakeDesktop();
      fake.desktop.com.register('SASEGObjectModel.Application.7.1', () => ({}));
      fake.desktop.com.register('SASEGObjectModel.Application.8.3', () => ({}));
      fake.desktop.com.register('WScript.Shell', () => ({}));
      const com = new ComClient(fake.session());
      expect(await com.list()).toEqual(['SASEGObjectModel.Application.7.1', 'SASEGObjectModel.Application.8.3']);
      expect(await com.list('SASEGObjectModel.Application.8')).toEqual(['SASEGObjectModel.Application.8.3']);
      await expect(com.list('..\\x')).rejects.toThrow(/prefix/);
    });

    test('handles are released one by one and all at once; the bridge keeps no object after releaseAll', async () => {
      const fake = startFakeDesktop();
      fake.desktop.com.register('SASObjectManager.Sample', () => ({ Kid: { A: 1 }, Kids: [{ B: 1 }, { B: 2 }] }));
      const com = new ComClient(fake.session());
      const o = await com.create('SASObjectManager.Sample');
      await o.get('Kid');
      await o.get('Kids');
      expect(fake.desktop.com.openHandles).toBe(4); // the object, one child, two array elements
      await o.release();
      expect(fake.desktop.com.openHandles).toBe(3);
      await com.releaseAll();
      expect(fake.desktop.com.openHandles).toBe(0);
    });

    test('a secret argument is flagged for the bridge and still delivered to the method', async () => {
      const fake = startFakeDesktop();
      let received = '';
      fake.desktop.com.register('SASObjectManager.Sample', () => ({ Connect: (_user: string, password: string) => { received = password; return true; } }));
      const com = new ComClient(fake.session());
      const o = await com.create('SASObjectManager.Sample');
      await o.call('Connect', ['sasdemo', 'Sup3rS3cret!'], { secret: true });
      expect(received).toBe('Sup3rS3cret!');
      const sent = fake.desktop.calls.find((c) => c.op === 'com.call');
      expect(sent).toMatchObject({ secret: true });
    });

    test('guard: reads are classified read, set and call update unless the caller says read; a refusal stops the call and is recorded as denied', async () => {
      const fake = startFakeDesktop();
      const calls: string[] = [];
      fake.desktop.com.register('SASObjectManager.Sample', () => ({ Name: 'x', Do: () => { calls.push('Do'); return 1; }, Peek: () => 2 }));
      const guard = recordingGuard((op) => op.operation === 'com.call' && op.kind === 'update');
      const com = new ComClient(fake.session({ guard }));
      const o = await com.create('SASObjectManager.Sample');
      await o.get('Name');
      await o.call('Peek', [], { kind: 'read' });
      await expect(o.call('Do')).rejects.toThrow(/policy: com.call refused/);
      expect(calls).toEqual([]); // the method was never called
      expect(guard.asked.map((a) => `${a.operation}:${a.kind}`)).toEqual(['com.create:read', 'com.get:read', 'com.call:read', 'com.call:update']);
      expect(guard.asked.every((a) => a.driver === 'desktop-com')).toBe(true);
      expect(guard.results.map((r) => r.outcome)).toEqual(['ok', 'ok', 'ok', 'denied']);
    });
  });
}
registerGroup('com', (_add, hooks) => register_com(hooks));

// ===== tests/desktop/config.spec.ts =====
function register_config(hooks: GroupHooks): void {
  const test = makeTest('config', hooks) as unknown as TestShim;
  // A ConfigReader falls back to process.env for a key it does not hold: another spec of the same worker that sets SAS_* variables (the recorder's
  // generated tests do, at import) must not change what "the defaults" are. useCleanSasEnv hides them for each test and puts them back.
  test.beforeEach(() => cleanSasEnvSave());
    test.afterEach(() => cleanSasEnvRestore());

  const env = (values: Record<string, string>) => new ConfigReader(values);

  test.describe('desktopConfig reads the shared environment', () => {
    test('defaults', () => {
      expect(desktopConfig(env({}))).toEqual({
        transport: 'powershell',
        simulator: false,
        powershell: undefined,
        scriptDir: undefined,
        remoteBridgeFile: undefined,
        timeoutMs: 30_000,
        requestTimeoutMs: 60_000,
        evidence: 'off',
        evidenceDir: 'test-results/sas-desktop-evidence',
        smcPath: undefined,
        smcProfile: undefined,
        egPath: undefined,
        egProfile: undefined,
        egProgId: undefined,
        comProgIds: [...DEFAULT_COM_PROGIDS],
      });
    });

    test('every setting is read from its key', () => {
      const c = desktopConfig(
        env({
          SAS_DESKTOP_TRANSPORT: 'Remote',
          SAS_DESKTOP_SIMULATOR: 'yes',
          SAS_DESKTOP_POWERSHELL: 'C:\\Windows\\SysWOW64\\WindowsPowerShell\\v1.0\\powershell.exe',
          SAS_DESKTOP_SCRIPT_DIR: 'C:\\approved',
          SAS_DESKTOP_REMOTE_BRIDGE_FILE: 'C:\\r\\b.ps1',
          SAS_DESKTOP_TIMEOUT_MS: '45000',
          SAS_DESKTOP_REQUEST_TIMEOUT_MS: '90000',
          SAS_DESKTOP_EVIDENCE: 'STEPS',
          SAS_DESKTOP_EVIDENCE_DIR: 'out/evidence',
          SAS_SMC_PATH: 'C:\\sasmc.exe',
          SAS_SMC_PROFILE: 'Dev Metadata Server',
          SAS_EG_PATH: 'C:\\SEGuide.exe',
          SAS_EG_PROFILE: 'Dev SAS Server',
          SAS_EG_PROGID: 'SASEGObjectModel.Application.7.1',
          SAS_COM_PROGIDS: 'SASEGObjectModel.Application.*, My.Class',
        }),
      );
      expect(c).toMatchObject({
        transport: 'remote',
        simulator: true,
        powershell: 'C:\\Windows\\SysWOW64\\WindowsPowerShell\\v1.0\\powershell.exe',
        scriptDir: 'C:\\approved',
        remoteBridgeFile: 'C:\\r\\b.ps1',
        timeoutMs: 45_000,
        requestTimeoutMs: 90_000,
        evidence: 'steps',
        evidenceDir: 'out/evidence',
        smcPath: 'C:\\sasmc.exe',
        smcProfile: 'Dev Metadata Server',
        egPath: 'C:\\SEGuide.exe',
        egProfile: 'Dev SAS Server',
        egProgId: 'SASEGObjectModel.Application.7.1',
        comProgIds: ['SASEGObjectModel.Application.*', 'My.Class'],
      });
    });

    test('empty values are "not set", not an empty setting', () => {
      const c = desktopConfig(env({ SAS_SMC_PATH: '  ', SAS_EG_PROGID: '', SAS_DESKTOP_POWERSHELL: '' }));
      expect(c.smcPath).toBeUndefined();
      expect(c.egProgId).toBeUndefined();
      expect(c.powershell).toBeUndefined();
    });

    test('wrong values are errors that name the key and what is allowed', () => {
      expect(() => desktopConfig(env({ SAS_DESKTOP_TRANSPORT: 'java' }))).toThrow(/SAS_DESKTOP_TRANSPORT must be one of "powershell", "remote" \(found "java"\)/);
      expect(() => desktopConfig(env({ SAS_DESKTOP_EVIDENCE: 'always' }))).toThrow(/SAS_DESKTOP_EVIDENCE must be one of "off", "failure", "steps"/);
      expect(() => desktopConfig(env({ SAS_DESKTOP_TIMEOUT_MS: '0' }))).toThrow(/SAS_DESKTOP_TIMEOUT_MS must be a positive number/);
      expect(() => desktopConfig(env({ SAS_DESKTOP_REQUEST_TIMEOUT_MS: '-5' }))).toThrow(/SAS_DESKTOP_REQUEST_TIMEOUT_MS/);
      expect(() => desktopConfig(env({ SAS_DESKTOP_SIMULATOR: 'ture' }))).toThrow(/SAS_DESKTOP_SIMULATOR/);
      for (const bad of ['Evil;calc', 'a b', '{GUID}', 'x/y', 'c:\\path']) {
        expect(() => desktopConfig(env({ SAS_COM_PROGIDS: bad })), bad).toThrow(/SAS_COM_PROGIDS entry/);
      }
    });

    test('with no reader given it uses the shared loader: a real environment variable wins', async () => {
      const c = await withEnv({ SAS_EG_PROFILE: 'From the process environment', SAS_DESKTOP_TIMEOUT_MS: '1234' }, () => desktopConfig());
      expect(c.egProfile).toBe('From the process environment');
      expect(c.timeoutMs).toBe(1234);
    });
  });

  test.describe('starting a transport from the configuration', () => {
    test('the simulator is used on any OS, with the configured allow-list', async () => {
      const started = await startDesktopTransport({ ...desktopConfig(env({})), simulator: true, comProgIds: ['Only.This'] });
      expect(started.name).toBe('the built-in simulator');
      expect(started.transport).toBeInstanceOf(FakeDesktop);
      expect(started.simulator?.desktop.com.patterns).toEqual(['Only.This']);
    });

    test('openDesktopSession wraps it in a session with the configured timeout and evidence settings, and closes cleanly', async () => {
      const opened = await openDesktopSession({ config: { ...desktopConfig(env({ SAS_DESKTOP_TIMEOUT_MS: '777', SAS_DESKTOP_EVIDENCE: 'steps' })), simulator: true } });
      expect(opened.session.timeoutMs).toBe(777);
      expect(await opened.session.healthCheck()).toBe(true);
      await opened.close();
      expect(await opened.session.healthCheck()).toBe(false);
    });

    test('powershell on a machine that is not Windows is refused with the alternatives', async () => {
      test.skip(process.platform === 'win32', 'this check is about non-Windows machines');
      await expect(startDesktopTransport(desktopConfig(env({})))).rejects.toThrow(/Windows-only[\s\S]*SAS_DESKTOP_TRANSPORT=remote[\s\S]*SAS_DESKTOP_SIMULATOR=true/);
    });

    test('remote without the remote desktop host configured says which keys to set', async () => {
      await expect(startDesktopTransport(desktopConfig(env({ SAS_DESKTOP_TRANSPORT: 'remote' })), env({}))).rejects.toThrow(/REMOTE_ENABLED=true[\s\S]*REMOTE_ALLOW including "sap"/);
    });
  });
}
registerGroup('config', (_add, hooks) => register_config(hooks));

// ===== tests/desktop/protocol.spec.ts =====
function register_protocol(hooks: GroupHooks): void {
  const test = makeTest('protocol', hooks) as unknown as TestShim;
  /** One example of every command. Typed as a Record over DesktopOp: adding an op to the protocol without an example here does not compile. */
  const SAMPLES: { [K in DesktopOp]: Extract<DesktopCommand, { op: K }> } = {
    ping: { op: 'ping' },
    windows: { op: 'windows', pid: 1, processName: 'p', titleRegex: 't' },
    launch: { op: 'launch', path: 'C:\\x.exe', args: ['a'], cwd: 'C:\\', waitForWindow: { titleRegex: 't', timeoutMs: 1 } },
    attach: { op: 'attach', pid: 1, processName: 'p', titleRegex: 't' },
    find: { op: 'find', root: 'e1', criteria: { name: 'n', nameContains: 'c', nameRegex: { pattern: 'p', ignoreCase: true }, automationId: 'a', controlType: 'Button', className: 'k', text: 't', nth: 0, scope: 'children', visibleOnly: true }, limit: 3 },
    children: { op: 'children', ref: 'e1' },
    info: { op: 'info', ref: 'e1' },
    invoke: { op: 'invoke', ref: 'e1' },
    click: { op: 'click', ref: 'e1' },
    doubleClick: { op: 'doubleClick', ref: 'e1' },
    rightClick: { op: 'rightClick', ref: 'e1' },
    setText: { op: 'setText', ref: 'e1', text: 't', secret: true },
    getText: { op: 'getText', ref: 'e1' },
    select: { op: 'select', ref: 'e1', add: true },
    expand: { op: 'expand', ref: 'e1' },
    collapse: { op: 'collapse', ref: 'e1' },
    toggle: { op: 'toggle', ref: 'e1', state: true },
    scrollIntoView: { op: 'scrollIntoView', ref: 'e1' },
    sendKeys: { op: 'sendKeys', ref: 'e1', keys: '{ENTER}', secret: true },
    focus: { op: 'focus', ref: 'e1' },
    waitForIdle: { op: 'waitForIdle', pid: 1, timeoutMs: 1 },
    screenshot: { op: 'screenshot', ref: 'e1' },
    tree: { op: 'tree', ref: 'e1', depth: 2, maxNodes: 3, pid: 1 },
    close: { op: 'close', ref: 'e1' },
    kill: { op: 'kill', pid: 1, processName: 'p' },
    diagnoseJava: { op: 'diagnoseJava', pid: 1 },
    environment: { op: 'environment' },
    'com.create': { op: 'com.create', progId: 'A.B' },
    'com.get': { op: 'com.get', handle: 'o1', path: 'A.B' },
    'com.set': { op: 'com.set', handle: 'o1', path: 'A', value: 1, secret: true },
    'com.call': { op: 'com.call', handle: 'o1', method: 'M', args: [1], secret: true },
    'com.release': { op: 'com.release', handle: 'o1' },
    'com.list': { op: 'com.list', prefix: 'A.' },
    'record.start': { op: 'record.start', pid: 1, processName: 'p', titleRegex: 't', mode: 'full', maxQueue: 10, secretPatterns: ['s'], stopKey: 'Ctrl+Alt+Q' },
    'record.stop': { op: 'record.stop' },
    'record.events': { op: 'record.events', drain: false },
    quit: { op: 'quit' },
  };

  test.describe('protocol drift (TypeScript <-> PowerShell bridge)', () => {
    test('the operations the PowerShell script handles are exactly DESKTOP_OPS', () => {
      const handled = dispatchedOps(scriptText());
      expect([...handled].sort()).toEqual([...DESKTOP_OPS].sort());
    });

    test('every DesktopCommand has an example, and every op is in DESKTOP_OPS and classified for the guard', () => {
      expect(Object.keys(SAMPLES).sort()).toEqual([...DESKTOP_OPS].sort());
      expect(Object.keys(OP_KIND).sort()).toEqual([...DESKTOP_OPS].sort());
      expect(new Set(DESKTOP_OPS).size).toBe(DESKTOP_OPS.length);
    });

    test('every field of every command is read by the script: a renamed field on either side fails here', () => {
      const text = scriptText();
      const ignored = new Set(['op']);
      const missing: string[] = [];
      const visit = (op: string, value: unknown) => {
        if (value === null || typeof value !== 'object' || Array.isArray(value)) return;
        for (const [key, inner] of Object.entries(value)) {
          if (!ignored.has(key) && !new RegExp(`'${key}'|\\$[A-Za-z]+\\.${key}\\b`).test(text)) missing.push(`${op}.${key}`);
          visit(op, inner);
        }
      };
      for (const [op, command] of Object.entries(SAMPLES)) visit(op, command);
      // `secret` is read by nobody on purpose: the bridge never echoes text whether or not it is flagged
      expect(missing.filter((m) => !m.endsWith('.secret'))).toEqual([]);
    });

    test('the fields the script writes for an element are the ones ElementInfo reads', async () => {
      const fake = startFakeDesktop();
      const app = await fake.session().launch({ path: 'C:\\Program Files\\SASHome\\SASEnterpriseGuide\\8\\SEGuide.exe', windowTitle: /./ });
      const window = (await app.window(/Enterprise Guide/).resolve()) as unknown as Record<string, unknown>;
      const info = (await fake.desktop.request({ op: 'info', ref: window.ref as string })) as Record<string, unknown>;
      const text = scriptText();
      for (const key of [...Object.keys(window), ...Object.keys(info)]) {
        if (key === 'process' || key === 'hwnd') expect(text, key).toMatch(new RegExp(`\\$o\\['${key}'\\]`));
        else expect(text, key).toMatch(new RegExp(`\\b${key}\\s*=|\\['${key}'\\]`));
      }
    });

    test('the protocol version and the error codes agree', () => {
      const text = scriptText();
      expect(text).toMatch(new RegExp(`\\$script:BridgeVersion = ${BRIDGE_PROTOCOL_VERSION}\\b`));
      const used = new Set([...text.matchAll(/Fail '([A-Z_]+)'/g)].map((m) => m[1]));
      for (const code of used) expect(BRIDGE_ERROR_CODES as readonly string[], `PowerShell can answer ${code}`).toContain(code);
      for (const code of BRIDGE_ERROR_CODES) expect(text, code).toContain(code);
    });

    test('the recorder operations exist in the script and in the stand-in; without a target the stand-in refuses to record, and nothing is recorded before record.start', async () => {
      expect([...RECORDER_OPS]).toEqual(['record.start', 'record.stop', 'record.events']);
      for (const op of RECORDER_OPS) expect(scriptText()).toMatch(new RegExp(`'${op.replace('.', '\\.')}' \\{ Op-Record`));
      const fake = startFakeDesktop();
      const noTarget = (await fake.desktop.request({ op: 'record.start' }).catch((e: unknown) => e)) as DesktopTransportError;
      expect(noTarget).toBeInstanceOf(DesktopTransportError);
      expect(noTarget.message).toMatch(/needs a target/);
      const notRecording = (await fake.desktop.request({ op: 'record.events' }).catch((e: unknown) => e)) as DesktopTransportError;
      expect(notRecording.message).toMatch(/not recording/);
    });

    test('encodeRequest is one line per command with the rid; decodeLine reads replies, the ready line, errors and junk', () => {
      const line = encodeRequest(7, { op: 'setText', ref: 'e1', text: 'line1\nline2 "quoted"' });
      expect(line).not.toMatch(/[\r\n]/);
      expect(JSON.parse(line)).toEqual({ rid: 7, op: 'setText', ref: 'e1', text: 'line1\nline2 "quoted"' });
      expect(decodeLine('{"rid":0,"ok":true,"value":"ready"}')).toEqual({ kind: 'ready' });
      expect(decodeLine('{"rid":3,"ok":true,"value":{"a":1}}')).toEqual({ kind: 'reply', rid: 3, ok: true, value: { a: 1 } });
      expect(decodeLine('{"rid":3,"ok":true}')).toEqual({ kind: 'reply', rid: 3, ok: true, value: null });
      for (const code of BRIDGE_ERROR_CODES) {
        const reply = decodeLine(`{"rid":4,"ok":false,"error":"x","code":"${code}"}`);
        expect(reply).toMatchObject({ kind: 'reply', ok: false, error: { code, message: 'x' } });
      }
      expect(decodeLine('{"rid":4,"ok":false,"error":"x","code":"TIMEOUT"}')).toMatchObject({ error: { code: 'ERROR' } }); // only the bridge's own codes survive
      expect(decodeLine('{"rid":4,"ok":false}')).toMatchObject({ error: { code: 'ERROR', message: 'unknown bridge error' } });
      for (const junk of ['', 'banner text', '{"no":"rid"}', '[1]', 'null', '{"rid":"7"}']) expect(decodeLine(junk), junk).toEqual({ kind: 'junk' });
    });

    test('every example is plain JSON a line can carry (nothing a PowerShell ConvertFrom-Json would choke on)', () => {
      for (const [op, command] of Object.entries(SAMPLES)) {
        const line = encodeRequest(1, command);
        expect(JSON.parse(line).op, op).toBe(op);
        expect(line).not.toMatch(/\n/);
      }
    });
  });
}
registerGroup('protocol', (_add, hooks) => register_protocol(hooks));

// ===== tests/desktop/remoteTransport.spec.ts =====
function register_remoteTransport(hooks: GroupHooks): void {
  const test = makeTest('remoteTransport', hooks) as unknown as TestShim;
  // RemoteTransport against a fake host object and against the utils package's STAND-IN agent hosting the stand-in bridge.
  // NOT VERIFIED on a real RDP host with a real agent.

  interface Rig {
    dir: string;
    agent: InstanceType<typeof testing.StandInAgent>;
    host: remote.RemoteHost;
    live(): number;
    done(): Promise<void>;
  }

  type Hosted = Map<string, { child: { exitCode: number | null; signalCode: string | null } }>;

  async function rig(allow: remote.RemoteCapability[] = ['http', 'db', 'sap']): Promise<Rig> {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sas-remote-'));
    const agent = new testing.StandInAgent({ shareDir: dir, allow });
    await agent.start();
    // the stand-in agent's defaults (stale after 1 s, connect within 5 s) are for tests that WANT a stale agent; none here does, and under load a
    // child process that is slow to answer looked like a dead agent. Relaxed so a busy machine does not fail the suite.
    const host = new remote.RemoteHost(testing.standInRemoteConfig(dir, { allow, heartbeatStaleMs: 30_000, connectTimeoutMs: STARTUP_BUDGET_MS, requestTimeoutMs: STARTUP_BUDGET_MS }));
    await host.connect();
    const procs = () => (agent as unknown as { procs: Hosted }).procs;
    return {
      dir,
      agent,
      host,
      live: () => [...procs().values()].filter((p) => p.child.exitCode === null && p.child.signalCode === null).length,
      done: async () => {
        await host.close().catch(() => undefined);
        await agent.stop().catch(() => undefined);
        fs.rmSync(dir, { recursive: true, force: true });
      },
    };
  }

  let r: Rig | undefined;
  test.afterEach(async () => {
    await r?.done();
    r = undefined;
  });

  const caught = (p: Promise<unknown>) => p.then(() => undefined, (e: unknown) => e as DesktopTransportError);

  test.describe('RemoteTransport runs the bridge on the remote desktop host', () => {
    test('sends the VERIFIED shipped script as text (no byte order mark: the agent adds its own) with shell powershell and the allow-list as arguments', async () => {
      const specs: unknown[] = [];
      const sent: string[] = [];
      const host = {
        startProcess: async (spec: unknown) => {
          specs.push(spec);
          return {
            send: async (line: string) => (sent.push(line), line === '' ? '{"rid":0,"ok":true,"value":"ready"}' : '{"rid":1,"ok":true,"value":"pong"}'),
            stop: async () => undefined,
          };
        },
      } as unknown as remote.RemoteHost;
      const t = await RemoteTransport.start({ host, allowProgIds: ['SASEGObjectModel.Application.*', 'SASObjectManager.*'] });
      const spec = specs[0] as { scriptText: string; shell: string; args: string[] };
      expect(spec.shell).toBe('powershell');
      expect(spec.scriptText.charCodeAt(0)).not.toBe(0xfeff);
      expect(bridgeHash(spec.scriptText)).toBe(BRIDGE_SHA256); // exactly the verified script
      expect(spec.scriptText).toBe(readBridgeScript().replace(/^\uFEFF/, ''));
      expect(spec.args).toEqual(['-AllowProgIds', 'SASEGObjectModel.Application.*,SASObjectManager.*']);
      expect(await t.request({ op: 'ping' })).toBe('pong');
      expect(sent).toEqual(['', JSON.stringify({ rid: 1, op: 'ping' })]); // the blank line reads the ready message
      await t.close();
      expect(assertBridgeVerified().ok).toBe(true);
    });

    test('an approved script that already lives on the host is run instead (by path), and no script text is sent', async () => {
      const specs: unknown[] = [];
      const host = {
        startProcess: async (spec: unknown) => {
          specs.push(spec);
          return { send: async () => '{"rid":0,"ok":true,"value":"ready"}', stop: async () => undefined };
        },
      } as unknown as remote.RemoteHost;
      await RemoteTransport.start({ host, bridgeFile: 'C:\\approved\\sas-desktop-bridge.ps1' });
      expect(specs[0]).toEqual({ file: 'C:\\approved\\sas-desktop-bridge.ps1', shell: 'powershell' });
    });

    test('starts, answers requests, and close() stops the remote process but leaves the RemoteHost usable', async () => {
      r = await rig();
      const t = await RemoteTransport.start({ host: r.host, bridgeFile: standInBridge(), requestTimeoutMs: 2000, startupTimeoutMs: STARTUP_BUDGET_MS });
      expect(r.live()).toBe(1);
      expect(await t.request({ op: 'ping' })).toMatchObject({ bridge: 'sas-desktop-bridge' });
      await t.close();
      expect(r.live()).toBe(0);
      expect((await r.host.ping()).host).toBeTruthy(); // the host is still open for other steps
      await t.close(); // twice is fine
      expect((await caught(t.request({ op: 'ping' })))?.code).toBe('BRIDGE_EXITED');
    });

    test('the allow-list reaches the remote bridge as an argument: a class outside it is DENIED', async () => {
      r = await rig();
      const t = await RemoteTransport.start({ host: r.host, bridgeFile: standInBridge(), allowProgIds: ['SASEGObjectModel.Application.*'], startupTimeoutMs: STARTUP_BUDGET_MS });
      expect((await caught(t.request({ op: 'com.create', progId: 'SASObjectManager.X' })))?.code).toBe('DENIED');
      expect(await t.request({ op: 'com.create', progId: 'SASEGObjectModel.Application.8.3' })).toMatchObject({ handle: expect.any(String) });
      await t.close();
    });

    test('the codes survive: NOT_FOUND, DENIED, SESSION_LOST; null and structured values arrive intact', async () => {
      r = await rig();
      const t = await withEnv({ BRIDGE_SESSION_LOST_OP: 'windows' }, () => RemoteTransport.start({ host: r!.host, bridgeFile: standInBridge(), startupTimeoutMs: STARTUP_BUDGET_MS }));
      expect((await caught(t.request({ op: 'info', ref: 'e99999' })))?.code).toBe('NOT_FOUND');
      expect((await caught(t.request({ op: 'com.create', progId: 'WScript.Shell' })))?.code).toBe('DENIED');
      expect((await caught(t.request({ op: 'windows' })))?.code).toBe('SESSION_LOST');
      expect(await t.request({ op: 'com.release', handle: 'o1' })).toBeNull();
      expect(await t.request({ op: 'ping' })).toBeTruthy(); // none of those stopped the bridge
      await t.close();
    });

    test('concurrent requests get their own replies even when the bridge answers out of order', async () => {
      r = await rig();
      const t = await withEnv({ BRIDGE_DELAY_OPS: 'ping:300' }, () => RemoteTransport.start({ host: r!.host, bridgeFile: standInBridge(), startupTimeoutMs: STARTUP_BUDGET_MS }));
      const [slow, fast, again] = await Promise.all([t.request({ op: 'ping' }), t.request({ op: 'environment' }), t.request({ op: 'ping' })]);
      expect([!!slow, (fast as { uiaAvailable: boolean }).uiaAvailable, !!again]).toEqual([true, true, true]);
      await t.close();
    });

    test('a non-JSON line before the ready message is skipped, not fatal', async () => {
      r = await rig();
      const t = await withEnv({ BRIDGE_JUNK: '1' }, () => RemoteTransport.start({ host: r!.host, bridgeFile: standInBridge(), startupTimeoutMs: STARTUP_BUDGET_MS }));
      expect(await t.request({ op: 'ping' })).toBeTruthy();
      await t.close();
    });

    test('a bridge that never says ready fails the start with TIMEOUT and leaves no process behind', async () => {
      r = await rig();
      const error = await caught(withEnv({ BRIDGE_NO_READY: '1' }, () => RemoteTransport.start({ host: r!.host, bridgeFile: standInBridge(), startupTimeoutMs: 400 })));
      expect(error?.code).toBe('TIMEOUT');
      expect(error?.message).toContain('did not become ready within 400ms');
      expect(r.live()).toBe(0);
    });

    test('a request that gets no reply: TIMEOUT, the remote process is killed, and later requests fail at once', async () => {
      r = await rig();
      const t = await withEnv({ BRIDGE_HANG_OPS: 'environment' }, () => RemoteTransport.start({ host: r!.host, bridgeFile: standInBridge(), requestTimeoutMs: 400, startupTimeoutMs: STARTUP_BUDGET_MS }));
      expect(r.live()).toBe(1);
      const first = await caught(t.request({ op: 'environment' }));
      expect(first?.code).toBe('TIMEOUT');
      expect(first?.message).toContain('no reply to "environment" within 400ms');
      expect(r.live()).toBe(0);
      const startedAt = Date.now();
      const later = await caught(t.request({ op: 'ping' }));
      expect(later?.code).toBe('BRIDGE_EXITED');
      expect(later?.message).toContain('stopped after "environment"');
      expect(Date.now() - startedAt).toBeLessThan(150);
      await t.close();
    });

    test('requests queued behind the one that times out fail at once instead of waiting their own timeout', async () => {
      r = await rig();
      const t = await withEnv({ BRIDGE_HANG_OPS: 'environment' }, () => RemoteTransport.start({ host: r!.host, bridgeFile: standInBridge(), requestTimeoutMs: 400, startupTimeoutMs: STARTUP_BUDGET_MS }));
      const startedAt = Date.now();
      const results = await Promise.all([caught(t.request({ op: 'environment' })), caught(t.request({ op: 'ping' })), caught(t.request({ op: 'ping' }))]);
      expect(results.map((e) => e?.code)).toEqual(['TIMEOUT', 'BRIDGE_EXITED', 'BRIDGE_EXITED']);
      expect(Date.now() - startedAt).toBeLessThan(1500);
      await t.close();
    });

    test('a host whose REMOTE_ALLOW lacks "sap" is refused with the setting to change', async () => {
      r = await rig(['http', 'db']);
      const error = await caught(RemoteTransport.start({ host: r.host, bridgeFile: standInBridge(), startupTimeoutMs: 2000 }));
      expect(error?.message).toMatch(/REMOTE_ALLOW must include "sap"/);
    });

    test('an agent that stopped answering (the RDP session was closed or locked) is SESSION_LOST and the bridge is given up', async () => {
      const host = {
        startProcess: async () => ({
          send: async (line: string) => {
            if (line === '') return '{"rid":0,"ok":true,"value":"ready"}';
            throw new remote.RemoteError('AGENT_STALE', 'the agent has not written its heartbeat for 60 s');
          },
          stop: async () => undefined,
        }),
      } as unknown as remote.RemoteHost;
      const t = await RemoteTransport.start({ host });
      const first = await caught(t.request({ op: 'ping' }));
      expect(first?.code).toBe('SESSION_LOST');
      expect(first?.message).toMatch(/Keep the RDP session connected and unlocked/);
      expect((await caught(t.request({ op: 'ping' })))?.code).toBe('SESSION_LOST'); // fails at once with the same reason
    });
  });
}
registerGroup('remoteTransport', (_add, hooks) => register_remoteTransport(hooks));

// ===== tests/desktop/transport.spec.ts =====
function register_transport(hooks: GroupHooks): void {
  const test = makeTest('transport', hooks) as unknown as TestShim;
  // ProcessTransport and PowerShellTransport against the Node stand-in bridge (a real child process speaking the real line protocol).
  // The PowerShell bridge itself is NOT VERIFIED on Windows.

  const childOf = (t: ProcessTransport) => (t as unknown as { child: ChildProcess }).child;
  const exited = (t: ProcessTransport) =>
    new Promise<void>((resolve) => (childOf(t).exitCode !== null || childOf(t).signalCode !== null ? resolve() : childOf(t).once('exit', () => resolve())));

  const start = (env: NodeJS.ProcessEnv = {}, extra: Partial<Parameters<typeof ProcessTransport.start>[0]> = {}) =>
    ProcessTransport.start({ command: process.execPath, args: [standInBridge()], label: 'Stand-in', env: { ...process.env, LOG_TO_FILE: 'false', ...env }, requestTimeoutMs: 2000, startupTimeoutMs: STARTUP_BUDGET_MS, ...extra });
  const caught = (p: Promise<unknown>) => p.then(() => undefined, (e: unknown) => e as DesktopTransportError);

  test.describe('ProcessTransport speaks the bridge protocol', () => {
    test('starts when the bridge says ready, answers requests, closes cleanly (cleanup runs once, twice is fine)', async () => {
      let cleanups = 0;
      const t = await start({}, { cleanup: () => void cleanups++ });
      expect(await t.request({ op: 'ping' })).toMatchObject({ bridge: 'sas-desktop-bridge', version: 1 });
      await t.close();
      await t.close();
      expect(cleanups).toBe(1);
      await expect(t.request({ op: 'ping' })).rejects.toMatchObject({ code: 'BRIDGE_EXITED' });
    });

    test('the codes survive the line protocol: NOT_FOUND, DENIED, NOT_IMPLEMENTED, ERROR - and none of them stops the bridge', async () => {
      const t = await start();
      expect((await caught(t.request({ op: 'info', ref: 'e99999' })))?.code).toBe('NOT_FOUND');
      expect((await caught(t.request({ op: 'com.create', progId: 'WScript.Shell' })))?.code).toBe('DENIED');
      expect((await caught(t.request({ op: 'doubleClick', ref: 'e99999' })))?.code).toBe('NOT_FOUND');
      expect((await caught(t.request({ op: 'find', root: null, criteria: {}, limit: 1 })))).toBeUndefined();
      expect((await caught(t.request({ op: 'nonsense' } as never)))?.code).toBe('ERROR');
      expect(await t.request({ op: 'ping' })).toMatchObject({ version: 1 });
      await t.close();
    });

    test('NOT_IMPLEMENTED survives the line protocol too (a bridge without the recorder) and does not stop the bridge', async () => {
      const t = await start({}, { args: [standInBridge(), '--without-recorder'] });
      for (const op of ['record.start', 'record.events', 'record.stop'] as const) expect((await caught(t.request({ op })))?.code).toBe('NOT_IMPLEMENTED');
      expect(await t.request({ op: 'ping' })).toBeTruthy();
      await t.close();
    });

    test('a locked desktop is SESSION_LOST (not a retryable NOT_FOUND) and the bridge stays up', async () => {
      const t = await start({ BRIDGE_SESSION_LOST_OP: 'windows' });
      const error = await caught(t.request({ op: 'windows' }));
      expect(error?.code).toBe('SESSION_LOST');
      expect(await t.request({ op: 'ping' })).toBeTruthy();
      await t.close();
    });

    test('the COM allow-list given at start reaches the bridge: a class outside it is DENIED, one inside it is created', async () => {
      const t = await start({}, { args: [standInBridge(), '-AllowProgIds', 'SASEGObjectModel.Application.*'] });
      expect((await caught(t.request({ op: 'com.create', progId: 'SASObjectManager.ObjectFactoryMulti2' })))?.code).toBe('DENIED');
      expect(await t.request({ op: 'com.create', progId: 'SASEGObjectModel.Application.8.3' })).toMatchObject({ handle: expect.stringMatching(/^o\d+$/) });
      await t.close();
    });

    test('replies are matched to their requests even when they arrive out of order', async () => {
      const t = await start({ BRIDGE_DELAY_OPS: 'ping:300' });
      const [slow, fast] = await Promise.all([t.request({ op: 'ping' }), t.request({ op: 'environment' })]);
      expect(slow).toMatchObject({ bridge: 'sas-desktop-bridge' });
      expect(fast).toMatchObject({ desktopAccessible: true });
      await t.close();
    });

    test('a non-JSON line is ignored, not fatal', async () => {
      const t = await start({ BRIDGE_JUNK: '1' });
      expect(await t.request({ op: 'ping' })).toBeTruthy();
      await t.close();
    });

    test('a bridge that never says ready fails to start with a TIMEOUT, is cleaned up exactly once, and the failure costs the startup timeout only', async () => {
      let cleanups = 0;
      const startedAt = Date.now();
      const error = await caught(start({ BRIDGE_NO_READY: '1', BRIDGE_HANG_OPS: 'quit' }, { startupTimeoutMs: 300, requestTimeoutMs: 60_000, cleanup: () => void cleanups++ }));
      expect(error?.code).toBe('TIMEOUT');
      expect(error?.message).toContain('did not become ready within 300ms');
      expect(cleanups).toBe(1);
      expect(Date.now() - startedAt).toBeLessThan(3000); // not "startup timeout + a 60 s quit wait"
    });

    test('a program that cannot be started is BRIDGE_EXITED with the reason', async () => {
      const error = await caught(ProcessTransport.start({ command: path.join(tempDir(), 'no-such-powershell'), args: [], label: 'PowerShell', startupTimeoutMs: 2000 }));
      expect(error?.code).toBe('BRIDGE_EXITED');
      expect(error?.message).toMatch(/could not start PowerShell/);
    });

    test('a request nobody answers times out and says a modal dialog or a locked desktop may be the cause', async () => {
      const t = await start({ BRIDGE_HANG_OPS: 'environment' }, { requestTimeoutMs: 300 });
      const error = await caught(t.request({ op: 'environment' }));
      expect(error?.code).toBe('TIMEOUT');
      expect(error?.message).toMatch(/no reply to "environment" within 300ms.*modal dialog.*locked/);
      await t.close();
    });

    test('after a timeout the bridge is KILLED, pending requests fail at once and later ones do not wait again', async () => {
      const t = await start({ BRIDGE_HANG_OPS: 'environment' }, { requestTimeoutMs: 400 });
      const first = caught(t.request({ op: 'environment' }));
      await new Promise((resolve) => setTimeout(resolve, 150));
      const second = caught(t.request({ op: 'environment' })); // would time out at ~550 ms on its own
      expect((await first)?.code).toBe('TIMEOUT');
      const stopped = await second;
      expect(stopped?.code).toBe('BRIDGE_EXITED');
      expect(stopped?.message).toContain('was stopped');
      const startedAt = Date.now();
      const later = await caught(t.request({ op: 'ping' }));
      expect(later?.code).toBe('BRIDGE_EXITED');
      expect(Date.now() - startedAt).toBeLessThan(200);
      await exited(t); // the hung process is really gone
      await t.close();
    });

    test('a bridge that crashes fails the pending request with its stderr, and everything after', async () => {
      const t = await start({ BRIDGE_CRASH_OP: 'windows' });
      const error = await caught(t.request({ op: 'windows' }));
      expect(error?.code).toBe('BRIDGE_EXITED');
      expect(error?.message).toMatch(/exited \(code 3\).*crashed on windows/s);
      expect((await caught(t.request({ op: 'ping' })))?.code).toBe('BRIDGE_EXITED');
      await t.close();
    });

    test('a bridge that closed its input does not crash the test run with an uncaught EPIPE: the request fails with a clear error', async () => {
      const t = await start({ BRIDGE_CLOSE_STDIN: '1' }, { requestTimeoutMs: 1500 });
      await new Promise((resolve) => setTimeout(resolve, 300));
      const error = await caught(t.request({ op: 'ping' }));
      expect(error).toBeInstanceOf(DesktopTransportError);
      expect(error?.code).toBe('BRIDGE_EXITED');
      expect(error?.message).toMatch(/closed its input|could not send/);
      await exited(t);
      await t.close();
    });
  });

  test.describe('PowerShellTransport launches the verified script with the right PowerShell arguments', () => {
    // the stand-in for powershell.exe below is a script with a shebang, which Windows cannot start; the arguments it checks are the same
    // on every system, and the real PowerShell is what `npm run test:conformance` checks on Windows
    test.skip(process.platform === 'win32', 'the fake powershell.exe is a shebang script, which Windows cannot start (the real one is checked by test:conformance)');

    /** A stand-in for powershell.exe: records how it was called, then plays the stand-in bridge. */
    function fakePowerShell(): { exe: string; record: string } {
      const dir = tempDir('fake-ps-');
      const record = path.join(dir, 'argv.json');
      const exe = path.join(dir, 'powershell');
      fs.writeFileSync(
        exe,
        `#!${process.execPath}
  const fs = require('node:fs');
  const argv = process.argv.slice(2);
  const file = argv[argv.indexOf('-File') + 1];
  fs.writeFileSync(${JSON.stringify(record)}, JSON.stringify({ argv, scriptExistsWhileRunning: fs.existsSync(file), scriptBytes: fs.readFileSync(file).toString('base64') }));
  require(${JSON.stringify(standInBridge())}).runStandInBridge(argv);
  `,
        { mode: 0o755 },
      );
      return { exe, record };
    }
    const read = (file: string) => JSON.parse(fs.readFileSync(file, 'utf8')) as { argv: string[]; scriptExistsWhileRunning: boolean; scriptBytes: string };

    test('default: a temporary copy of the verified bytes, -NoProfile -ExecutionPolicy Bypass -File, the allow-list as -AllowProgIds; the copy is deleted on close', async () => {
      const { exe, record } = fakePowerShell();
      const tmp = tempDir();
      const t = await withEnv({ LOG_TO_FILE: 'false' }, () => PowerShellTransport.start({ platform: 'win32', powershellPath: exe, allowProgIds: ['SASEGObjectModel.Application.*'], tmpDir: tmp, startupTimeoutMs: STARTUP_BUDGET_MS, requestTimeoutMs: 3000 }));
      const seen = read(record);
      expect(seen.argv).toEqual(expect.arrayContaining(['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File']));
      expect(seen.scriptExistsWhileRunning).toBe(true);
      expect(Buffer.from(seen.scriptBytes, 'base64').equals(fs.readFileSync(bridgeScriptPath()))).toBe(true);
      expect(seen.argv.slice(-2)).toEqual(['-AllowProgIds', 'SASEGObjectModel.Application.*']);
      const temp = seen.argv[seen.argv.indexOf('-File') + 1] as string;
      expect(path.dirname(temp)).toBe(tmp);
      // the allow-list really reached the (stand-in) bridge
      expect(((await t.request({ op: 'com.create', progId: 'SASObjectManager.Thing' }).catch((e: unknown) => e)) as DesktopTransportError).code).toBe('DENIED');
      await t.close();
      expect(fs.existsSync(temp)).toBe(false);
    });

    test('with an approved script folder: that file is run in place and ExecutionPolicy is left alone', async () => {
      const { exe, record } = fakePowerShell();
      const dir = tempDir();
      fs.copyFileSync(bridgeScriptPath(), path.join(dir, APPROVED_SCRIPT_NAME));
      const t = await PowerShellTransport.start({ platform: 'win32', powershellPath: exe, scriptDir: dir, startupTimeoutMs: STARTUP_BUDGET_MS });
      const seen = read(record);
      expect(seen.argv).not.toContain('-ExecutionPolicy');
      expect(seen.argv).not.toContain('Bypass');
      expect(seen.argv[seen.argv.indexOf('-File') + 1]).toBe(path.join(dir, APPROVED_SCRIPT_NAME));
      expect(await t.request({ op: 'ping' })).toBeTruthy();
      await t.close();
      expect(fs.existsSync(path.join(dir, APPROVED_SCRIPT_NAME))).toBe(true); // an approved copy is never deleted
    });

    test('a script that is not the shipped one never reaches PowerShell: nothing is spawned', async () => {
      const { exe, record } = fakePowerShell();
      const error = (await PowerShellTransport.start({ platform: 'win32', powershellPath: exe, expectedHash: 'f'.repeat(64) }).catch((e: unknown) => e)) as Error;
      expect(error.message).toMatch(/not the bridge script this version of the framework ships/);
      expect(fs.existsSync(record)).toBe(false);
    });

    test('a session works end to end through it', async () => {
      const { exe } = fakePowerShell();
      const t = await withEnv({ LOG_TO_FILE: 'false' }, () => PowerShellTransport.start({ platform: 'win32', powershellPath: exe, startupTimeoutMs: STARTUP_BUDGET_MS }));
      const session = new DesktopSession(t, { timeoutMs: 3000, pollMs: 10 });
      expect(await session.healthCheck()).toBe(true);
      await session.close();
    });
  });
}
registerGroup('transport', (_add, hooks) => register_transport(hooks));

// ===== tests/desktop/dialogs.spec.ts =====
function register_dialogs(hooks: GroupHooks): void {
  const test = makeTest('dialogs', hooks) as unknown as TestShim;
  /** A window "Notice" with a Close button, shown over the demo window. */
  function showNotice(d: Awaited<ReturnType<typeof startDemo>>, title = 'Notice'): void {
    const notice = d.desktop.addWindow(d.process, { title });
    d.desktop.attach(notice, { controlType: 'Button', name: 'Close', on: { invoke: () => d.desktop.dispose(notice) } });
  }

  const build = (w: Parameters<Parameters<typeof startDemo>[0]>[0], { desktop, log }: Parameters<Parameters<typeof startDemo>[0]>[1]) => desktop.attach(w, button('Go', log, { automationId: 'go' }));

  test.describe('dialog handlers (app.onDialog)', () => {
    test('a dialog in front of a step is handled first, then the step runs', async () => {
      const d = await startDemo(build);
      const handled: string[] = [];
      d.app.onDialog(/^Notice$/, async (dialog) => {
        handled.push('notice');
        await dialog.getByRole('Button', { name: 'Close' }).click();
      });
      showNotice(d);
      await d.app.window(/Demo/).getByName('Go').click();
      expect(handled).toEqual(['notice']);
      expect(d.log).toEqual(['invoked go']);
      expect(await d.app.window('Notice').exists()).toBe(false);
    });

    test('without a handler the dialog stays and is just another window: nothing dismisses it by itself', async () => {
      const d = await startDemo(build);
      showNotice(d);
      await d.app.window(/Demo/).getByName('Go').click();
      expect(await d.app.window('Notice').exists()).toBe(true);
    });

    test('`times` limits how often a handler fires, and the function it returns removes it', async () => {
      const d = await startDemo(build);
      let fired = 0;
      const off = d.app.onDialog(/Notice/, async (dialog) => {
        fired++;
        await dialog.getByName('Close').click();
      }, { times: 1 });
      showNotice(d, 'Notice 1');
      await d.app.window(/Demo/).getByName('Go').click();
      showNotice(d, 'Notice 2'); // the handler has used up its one time
      await d.app.window(/Demo/).getByName('Go').click();
      expect(fired).toBe(1);
      expect(await d.app.window('Notice 2').exists()).toBe(true);
      const off2 = d.app.onDialog(/Notice 2/, async (dialog) => {
        fired += 10;
        await dialog.getByName('Close').click();
      });
      off2();
      await d.app.window(/Demo/).getByName('Go').click();
      expect(fired).toBe(1);
      off();
    });

    test('a step aimed AT a window that has a handler is not intercepted (the test may want to look at that dialog)', async () => {
      const d = await startDemo(build);
      let fired = 0;
      d.app.onDialog(/^Notice$/, async () => void fired++);
      showNotice(d);
      await d.app.window('Notice').getByName('Close').click(); // the step is about the notice itself
      expect(fired).toBe(0);
      expect(await d.app.window('Notice').exists()).toBe(false);
    });

    test('a handler that raises an error fails the step with that error, and later steps are not stuck in "handling"', async () => {
      const d = await startDemo(build);
      d.app.onDialog(/Notice/, async () => {
        throw new Error('handler blew up');
      }, { times: 1 });
      showNotice(d);
      await expect(d.app.window(/Demo/).getByName('Go').click()).rejects.toThrow(/handler blew up/);
      d.app.clearDialogHandlers();
      await d.app.window(/Demo/).getByName('Go').click();
      expect(d.log).toEqual(['invoked go']);
    });

    test('handlers for several dialogs in a row each run (up to five)', async () => {
      const d = await startDemo(build);
      const order: string[] = [];
      d.app.onDialog(/^N\d$/, async (dialog) => {
        order.push(await dialog.title());
        await dialog.getByName('Close').click();
      });
      for (const n of ['N1', 'N2', 'N3']) showNotice(d, n);
      await d.app.window(/Demo/).getByName('Go').click();
      expect(order).toHaveLength(3);
      expect(d.log).toEqual(['invoked go']);
    });
  });

  test.describe('closing and ending applications', () => {
    test('close() closes every window, answering a "save changes?" prompt through the handler, and waits until the program is gone', async () => {
      const d = await startDemo((w, { desktop }) => {
        w.on.close = (el) => {
          const prompt = desktop.addWindow(d.process, { title: 'Save changes?' });
          desktop.attach(prompt, { controlType: 'Button', name: 'No', on: { invoke: () => { desktop.dispose(prompt); desktop.dispose(el); } } });
        };
      });
      d.app.onDialog(/Save changes/, async (dialog) => dialog.getByName('No').click());
      await d.app.close({ timeoutMs: 2000 });
      expect(await d.app.windows()).toEqual([]);
    });

    test('close() with an unanswered prompt says which window is still open; force kills the process', async () => {
      const d = await startDemo((w, { desktop }) => {
        w.on.close = () => void desktop.addWindow(d.process, { title: 'Really quit?' });
      });
      const error = (await d.app.close({ timeoutMs: 200 }).catch((e: unknown) => e)) as Error;
      expect(error.message).toMatch(/still has \d+ window\(s\) open after 200ms.*"Really quit\?"/s);
      expect(error.message).toMatch(/app\.onDialog/);
      await d.app.close({ force: true, timeoutMs: 200 });
      expect(d.process.alive).toBe(false);
      expect(d.desktop.windows).toHaveLength(0);
    });

    test('dispose() also stops a launched program that has no window left (after a cancelled logon) - it used to be left running', async () => {
      const d = await startDemo(build);
      for (const window of [...d.desktop.windows]) d.desktop.dispose(window); // the program's last window is gone but the process lives on
      expect(d.process.alive).toBe(true);
      await d.app.dispose();
      expect(d.process.alive).toBe(false);
    });

    test('dispose() closes a program this framework started, and never one it only attached to', async () => {
      const d = await startDemo(build);
      const attached = await d.session.attach({ processName: 'demo' });
      expect(attached.launched).toBe(false);
      await attached.dispose();
      expect(d.process.alive).toBe(true); // somebody else's program: left alone
      await d.app.dispose();
      expect(d.process.alive).toBe(false);
    });

    test('kill is refused by the bridge for a process it did not start or attach to', async () => {
      const d = await startDemo(build);
      const stranger = d.desktop.addProcess('stranger');
      await expect(d.session.send({ op: 'kill', pid: stranger.pid })).rejects.toMatchObject({ code: 'DENIED' });
      expect(stranger.alive).toBe(true);
      await expect(d.session.send({ op: 'kill', processName: 'stranger' })).rejects.toMatchObject({ code: 'DENIED' });
    });
  });

  test.describe('launch and attach', () => {
    test('launch waits for the window by title (a launcher whose window belongs to another process still works) and reports the window\'s process', async () => {
      const d = await startDemo(build);
      expect(d.app.process).toBe('demo');
      expect(d.app.launched).toBe(true);
      await expect(d.session.launch({ path: 'C:\\no\\such.exe' })).rejects.toThrow(/does not exist/);
    });

    test('launch fails with a TIMEOUT-style message when no window shows up', async () => {
      const d = await startDemo(build);
      await expect(d.session.launch({ path: 'C:\\demo\\demo.exe', windowTitle: /Never shown/, windowTimeoutMs: 150 })).rejects.toThrow(/no window appeared within 150 ms/);
    });

    test('attach finds a running program by process name, title or pid; none is NOT_FOUND', async () => {
      const d = await startDemo(build);
      expect((await d.session.attach({ processName: 'demo.exe' })).pid).toBe(d.process.pid);
      expect((await d.session.attach({ windowTitle: /Demo wind/ })).pid).toBe(d.process.pid);
      expect((await d.session.attach({ pid: d.process.pid })).pid).toBe(d.process.pid);
      await expect(d.session.attach({ processName: 'nothing' })).rejects.toThrow(/no top-level window matches/);
    });
  });
}
registerGroup('dialogs', (_add, hooks) => register_dialogs(hooks));

// ===== tests/desktop/endToEnd.spec.ts =====
function register_endToEnd(hooks: GroupHooks): void {
  const test = makeTest('endToEnd', hooks) as unknown as TestShim;
  // The framework through a REAL child process speaking the REAL line protocol (the Node stand-in bridge). NOT VERIFIED against PowerShell.

  async function connect(args: string[] = [standInBridge()]): Promise<{ session: DesktopSession; transport: ProcessTransport }> {
    const transport = await ProcessTransport.start({ command: process.execPath, args, label: 'Stand-in', env: { ...process.env, LOG_TO_FILE: 'false' }, requestTimeoutMs: 5_000, startupTimeoutMs: 8_000 });
    return { transport, session: new DesktopSession(transport, { timeoutMs: 5_000, pollMs: 20 }) };
  }

  test.beforeEach(() => clearRejectedLogons());

  test('Enterprise Guide by COM over the line protocol: connect, open, run, statuses, export, save, quit', async () => {
    const { session } = await connect();
    const eg = await SasEnterpriseGuide.connect(session, { profile: 'Dev SAS Server' });
    expect(await eg.openProject(FAKE_PROJECT_PATH)).toBe('Sales.egp');
    expect((await eg.listItems()).map((i) => `${i.kind}:${i.name}`)).toEqual(['processFlow:Main Flow', 'program:Program', 'program:Summary']);
    const statuses = await eg.runProject();
    expect(statuses.map((s) => `${s.name}=${s.status}`)).toEqual(['Program=Succeeded', 'Summary=Warning']);
    expect(await eg.exportResults({ program: 'Summary', folder: 'C:\\out' })).toEqual(['C:\\out\\Summary.html', 'C:\\out\\Summary.pdf']);
    await eg.saveProject();
    await eg.quit();
    await session.close();
  });

  test('the COM allow-list is the bridge\'s own: widening it on the TypeScript side does not get past a bridge started with a narrower one', async () => {
    const { session } = await connect([standInBridge(), '-AllowProgIds', 'SASEGObjectModel.Application.*']);
    const eg = await SasEnterpriseGuide.connect(session, { config: { comProgIds: ['SASEGObjectModel.Application.*', 'SASObjectManager.*'] } as never });
    expect(eg.progId).toBe('SASEGObjectModel.Application.8.3');
    const widened = new ComClient(session, { allowProgIds: ['SASObjectManager.*'] });
    await expect(widened.create('SASObjectManager.ObjectFactoryMulti2')).rejects.toThrow(/not on the allow-list/);
    await session.close();
  });

  test('Management Console over the line protocol: launch, rejected logon (once, LogonRejected), then a correct logon and navigation', async () => {
    const { session } = await connect();
    const smc = await SasManagementConsole.launch(session, { path: FAKE_SMC_PATH });
    const bad = { user: 'sasdemo', password: 'definitely-wrong-1' };
    const captured = await captureLogs(() => smc.logon(bad, { profile: 'Dev Metadata Server' }));
    expect(captured.error).toBeInstanceOf(LogonRejected);
    expect(captured.lines.join('\n')).not.toContain(bad.password);
    const second = (await smc.logon(bad, { profile: 'Dev Metadata Server' }).catch((e: unknown) => e)) as Error;
    expect(second.message).toMatch(/already rejected/);
    // the rejected logon was cancelled, leaving nothing waiting for a second try: a fresh start is needed, with the right password
    await smc.dispose();
    const again = await SasManagementConsole.launch(session, { path: FAKE_SMC_PATH });
    await again.logon({ user: 'sasdemo', password: 'Orion123' }, { profile: 'Dev Metadata Server' });
    expect(await again.listUsers()).toEqual(['Alice Analyst', 'Bob Builder', 'sasdemo']);
    expect((await again.serverStatus()).map((s) => s.status)).toEqual(['Running', 'Running', 'Stopped']);
    await again.dispose();
    await session.close();
  });

  test('Enterprise Guide screens over the line protocol: connect, open a project, run a program, read the log', async () => {
    const { session } = await connect();
    const eg = await SasEnterpriseGuideUi.launch(session, { path: FAKE_EG_PATH });
    await eg.connect({ user: 'sasdemo', password: 'Orion123' }, { profile: 'Dev SAS Server' });
    await eg.openProject(FAKE_PROJECT_PATH);
    const run = await eg.runProgram('Summary');
    expect(run.warnings).toBe(1);
    expect(run.log).toContain('PROCEDURE MEANS');
    await eg.dispose();
    await session.close();
  });

  test('a bridge that dies mid-session fails the next step with BRIDGE_EXITED, not a hang', async () => {
    const { session, transport } = await connect();
    const smc = await SasManagementConsole.launch(session, { path: FAKE_SMC_PATH });
    (transport as unknown as { child: { kill(): void } }).child.kill();
    const startedAt = Date.now();
    const error = (await smc.app.window(/./).getByName('x').click().catch((e: unknown) => e)) as Error & { cause?: { code?: string } };
    expect(error).toBeDefined();
    expect(Date.now() - startedAt).toBeLessThan(3000);
    expect(await session.healthCheck()).toBe(false);
  });
}
registerGroup('endToEnd', (_add, hooks) => register_endToEnd(hooks));

// ===== tests/desktop/enterpriseGuideCom.spec.ts =====
function register_enterpriseGuideCom(hooks: GroupHooks): void {
  const test = makeTest('enterpriseGuideCom', hooks) as unknown as TestShim;
  // The Enterprise Guide COM driver against the fake object model (NOT VERIFIED against the real automation API).

  function recordingGuard(deny?: (op: GuardedOperation) => boolean): OperationGuard & { asked: GuardedOperation[]; results: GuardedResult[] } {
    const asked: GuardedOperation[] = [];
    const results: GuardedResult[] = [];
    return {
      asked,
      results,
      authorize(op) {
        asked.push(op);
        if (deny?.(op)) throw new Error(`policy: ${op.operation} refused`);
      },
      record: (r) => void results.push(r),
    };
  }

  test.describe('ProgID discovery', () => {
    test('versions sort newest first, numerically (7.15 before 7.1, 8.3 before 7.15)', () => {
      const ids = ['7.1', '8.3', '7.15', '6.1', '8.10', '8.2'].map((v) => EG_PROGID_PREFIX + v);
      expect(ids.sort(compareProgIdVersions).map((i) => i.slice(EG_PROGID_PREFIX.length))).toEqual(['8.10', '8.3', '8.2', '7.15', '7.1', '6.1']);
    });

    test('SAS_EG_PROGID wins and nothing is probed', async () => {
      const fake = startFakeDesktop({ eg: { comVersions: ['7.1', '8.3'] } });
      const found = await discoverEgProgId(new ComClient(fake.session()), 'SASEGObjectModel.Application.7.1');
      expect(found).toMatchObject({ progId: 'SASEGObjectModel.Application.7.1', how: 'SAS_EG_PROGID' });
      expect(fake.desktop.calls).toHaveLength(0);
    });

    test('without a setting the newest registered version is found by listing the registry', async () => {
      const fake = startFakeDesktop({ eg: { comVersions: ['7.1', '8.3', '7.15'] } });
      const found = await discoverEgProgId(new ComClient(fake.session()));
      expect(found.progId).toBe('SASEGObjectModel.Application.8.3');
      expect(found.how).toMatch(/newest registered/);
    });

    test('when the registry cannot be listed the known versions are tried newest first', async () => {
      const fake = startFakeDesktop({ eg: { comVersions: ['7.1', '6.1'] } });
      const real = fake.desktop.request.bind(fake.desktop);
      fake.desktop.request = async (command) => (command.op === 'com.list' ? Promise.reject(new Error('no listing here')) : real(command));
      const found = await discoverEgProgId(new ComClient(fake.session()));
      expect(found.progId).toBe('SASEGObjectModel.Application.7.1');
      const creates = fake.desktop.calls.filter((c) => c.op === 'com.create').map((c) => (c as { progId: string }).progId);
      expect(creates[0]).toBe('SASEGObjectModel.Application.8.5'); // newest candidate first
      expect(creates.at(-1)).toBe('SASEGObjectModel.Application.7.1');
      expect(creates).not.toContain('SASEGObjectModel.Application.6.1'); // stopped at the first that worked
    });

    test('nothing registered: the message names what was tried and the 32-bit PowerShell', async () => {
      const fake = startFakeDesktop({ eg: { comVersions: [] } });
      const error = (await discoverEgProgId(new ComClient(fake.session())).catch((e: unknown) => e)) as Error;
      expect(error.message).toMatch(/no Enterprise Guide automation class is registered/);
      expect(error.message).toMatch(/SASEGObjectModel\.Application\.8\.5/);
      expect(error.message).toMatch(/SysWOW64/);
    });

    test('an allow-list that excludes Enterprise Guide is reported as such, not as "not installed"', async () => {
      const fake = startFakeDesktop({ allowProgIds: ['SASObjectManager.*'] });
      const error = (await discoverEgProgId(new ComClient(fake.session(), { allowProgIds: ['SASObjectManager.*'] })).catch((e: unknown) => e)) as Error;
      expect(error.message).toMatch(/SAS_COM_PROGIDS does not allow/);
    });
  });

  test.describe('SasEnterpriseGuide (COM)', () => {
    test('connect activates the profile; open, list, run, read the logs, export, save and quit - through the object model only', async () => {
      const fake = startFakeDesktop();
      const eg = await SasEnterpriseGuide.connect(fake.session(), { profile: 'Dev SAS Server' });
      expect(eg.progId).toBe('SASEGObjectModel.Application.8.3');
      expect(await eg.version()).toBe('8.3');
      expect(fake.eg.com.activeProfile).toBe('Dev SAS Server');

      expect(await eg.openProject(FAKE_PROJECT_PATH)).toBe('Sales.egp');
      expect(await eg.listItems()).toEqual([
        { kind: 'processFlow', name: 'Main Flow' },
        { kind: 'program', name: 'Program' },
        { kind: 'program', name: 'Summary' },
      ]);
      expect(await eg.programStatuses()).toEqual([
        { name: 'Program', status: 'NotRun', errors: 0, warnings: 0, source: 'object-model' },
        { name: 'Summary', status: 'NotRun', errors: 0, warnings: 0, source: 'object-model' },
      ]);

      const statuses = await eg.runProject();
      expect(fake.eg.ran).toEqual(['project:' + FAKE_PROJECT_PATH, 'program:Program', 'program:Summary']);
      expect(statuses).toEqual([
        { name: 'Program', status: 'Succeeded', errors: 0, warnings: 0, source: 'object-model' },
        { name: 'Summary', status: 'Warning', errors: 0, warnings: 1, source: 'object-model' },
      ]);
      expect(await eg.programLog('Program')).toContain('19 observations read');

      const written = await eg.exportResults({ program: 'Summary', folder: 'C:\\out' });
      expect(written).toEqual(['C:\\out\\Summary.html', 'C:\\out\\Summary.pdf']);
      expect(fake.eg.com.files.get('C:\\out\\Summary.html')).toContain('Summary.html');
      expect(await eg.exportLog('Program', 'C:\\out\\program.log')).toBe('C:\\out\\program.log');
      expect(fake.eg.com.files.get('C:\\out\\program.log')).toContain('PROCEDURE PRINT');

      await eg.saveProject();
      expect(fake.eg.com.saved).toEqual([FAKE_PROJECT_PATH]);
      await eg.quit();
      expect(fake.eg.com.quitCalls).toBe(1);
      expect(fake.desktop.com.openHandles).toBe(0); // every COM object was released
      expect(fake.desktop.calls.filter((c) => ['click', 'invoke', 'setText', 'sendKeys', 'launch'].includes(c.op))).toHaveLength(0); // no UI was touched
    });

    test('a process flow runs on its own: only its programs run', async () => {
      const fake = startFakeDesktop();
      const eg = await SasEnterpriseGuide.connect(fake.session());
      await eg.openProject(FAKE_PROJECT_PATH);
      await eg.runProcessFlow('Main Flow');
      expect(fake.eg.ran).toEqual(['flow:Main Flow', 'program:Program', 'program:Summary']);
      await expect(eg.runProcessFlow('No Such Flow')).rejects.toThrow(/no process flow named "No Such Flow" \(it has: "Main Flow"\)/);
      await eg.quit();
    });

    test('a program that fails is reported as Error with its count of ERROR lines; without a status member the log decides', async () => {
      const failing = {
        flows: [{ name: 'Flow', programs: ['Bad', 'Good'] }],
        programs: [
          { name: 'Bad', log: 'NOTE: starting\nERROR: File WORK.NOPE.DATA does not exist.\nERROR: second', results: [] },
          { name: 'Good', log: 'NOTE: all fine', results: [] },
        ],
      };
      for (const exposeRunStatus of [true, false]) {
        const fake = startFakeDesktop({ eg: { projects: { 'C:\\p.egp': failing }, exposeRunStatus } });
        const eg = await SasEnterpriseGuide.connect(fake.session());
        await eg.openProject('C:\\p.egp');
        const statuses = await eg.runProject();
        expect(statuses.map((s) => [s.name, s.status, s.errors, s.source])).toEqual([
          ['Bad', 'Error', 2, exposeRunStatus ? 'object-model' : 'log'],
          ['Good', 'Succeeded', 0, exposeRunStatus ? 'object-model' : 'log'],
        ]);
        await eg.quit();
      }
    });

    test('without a status member a program that has not run is Unknown, not Succeeded', async () => {
      const fake = startFakeDesktop({ eg: { exposeRunStatus: false } });
      const eg = await SasEnterpriseGuide.connect(fake.session());
      await eg.openProject(FAKE_PROJECT_PATH);
      expect((await eg.programStatus('Program')).status).toBe('Unknown');
      await eg.quit();
    });

    test('errors say what is wrong: unknown project, unknown program, no project open, unknown profile', async () => {
      const fake = startFakeDesktop();
      const eg = await SasEnterpriseGuide.connect(fake.session());
      await expect(eg.runProject()).rejects.toThrow(/no project is open/);
      await expect(eg.openProject('C:\\missing.egp')).rejects.toThrow(/could not be opened/);
      await eg.openProject(FAKE_PROJECT_PATH);
      await expect(eg.programLog('Nope')).rejects.toThrow(/no program named "Nope" \(it has: "Program", "Summary"\)/);
      await eg.quit();
      await expect(SasEnterpriseGuide.connect(fake.session(), { profile: 'No Such Profile' })).rejects.toThrow(/profile "No Such Profile" does not exist/);
    });

    test('opening a second project closes the first; quit is safe to call twice', async () => {
      const fake = startFakeDesktop({ eg: { projects: { 'C:\\a.egp': { flows: [], programs: [] }, 'C:\\b.egp': { flows: [], programs: [] } } } });
      const eg = await SasEnterpriseGuide.connect(fake.session());
      await eg.openProject('C:\\a.egp');
      await eg.openProject('C:\\b.egp');
      expect(fake.eg.com.openedPaths).toEqual(['C:\\a.egp', 'C:\\b.egp']);
      await eg.quit();
      await eg.quit();
      expect(fake.desktop.com.openHandles).toBe(0);
    });

    test('guard: each driver method is ONE guarded operation with the right kind and target (not the dozen COM calls inside it)', async () => {
      const fake = startFakeDesktop();
      const guard = recordingGuard();
      const eg = await SasEnterpriseGuide.connect(fake.session({ guard }), { profile: 'Dev SAS Server' });
      await eg.openProject(FAKE_PROJECT_PATH);
      await eg.listItems();
      await eg.runProject();
      await eg.runProcessFlow('Main Flow');
      await eg.exportResults({ program: 'Program', folder: 'C:\\out' });
      await eg.saveProject();
      await eg.quit();
      const seen = guard.asked.map((a) => `${a.driver}.${a.operation}:${a.kind}`);
      expect(seen).toEqual([
        'sas-eg.connect:read',
        'sas-eg.openProject:read',
        'sas-eg.listItems:read',
        'sas-eg.runProject:update',
        'sas-eg.runProcessFlow:update',
        'sas-eg.exportResults:create',
        'sas-eg.saveProject:update',
        'sas-eg.closeProject:read',
        'sas-eg.quit:read',
      ]);
      expect(guard.asked.find((a) => a.operation === 'runProject')?.target).toBe(FAKE_PROJECT_PATH);
      expect(guard.asked.find((a) => a.operation === 'exportResults')?.target).toBe('C:\\out');
      expect(guard.results.every((r) => r.outcome === 'ok')).toBe(true);
    });

    test('guard: a refused runProject never reaches Enterprise Guide, and the refusal is recorded', async () => {
      const fake = startFakeDesktop();
      const guard = recordingGuard((op) => op.operation === 'runProject');
      const eg = await SasEnterpriseGuide.connect(fake.session({ guard }));
      await eg.openProject(FAKE_PROJECT_PATH);
      await expect(eg.runProject()).rejects.toThrow(/policy: runProject refused/);
      expect(fake.eg.ran).toEqual([]);
      expect(guard.results.at(-1)).toMatchObject({ operation: 'runProject', outcome: 'denied' });
      await eg.quit();
    });

    test('a COM failure of a long run is an error with the server message, and a dead server is SESSION_LOST', async () => {
      const fake = startFakeDesktop();
      const eg = await SasEnterpriseGuide.connect(fake.session());
      await eg.openProject(FAKE_PROJECT_PATH);
      const real = fake.desktop.request.bind(fake.desktop);
      fake.desktop.request = async (command) => {
        if (command.op === 'com.call' && command.method === 'Run') throw Object.assign(new Error('The RPC server is unavailable.'), { code: 'SESSION_LOST' });
        return real(command);
      };
      const error = (await eg.runProject().catch((e: unknown) => e)) as Error & { cause?: { code?: string } };
      expect(error.message).toMatch(/RPC server is unavailable/);
      expect(error.cause?.code).toBe('SESSION_LOST');
    });
  });
}
registerGroup('enterpriseGuideCom', (_add, hooks) => register_enterpriseGuideCom(hooks));

// ===== tests/desktop/enterpriseGuideUi.spec.ts =====
function register_enterpriseGuideUi(hooks: GroupHooks): void {
  const test = makeTest('enterpriseGuideUi', hooks) as unknown as TestShim;
  // Enterprise Guide's own screens (the SECOND route; COM is the first) against the fake WPF application. NOT VERIFIED against the real program.

  const good = { user: 'sasdemo', password: 'Orion123' };
  const bad = { user: 'sasdemo', password: 'WrongPassw0rd!' };
  const profile = 'Dev SAS Server';

  test.beforeEach(() => clearRejectedLogons());

  for (const dialogMode of ['toplevel', 'owned'] as DialogMode[]) {
    for (const rejection of ['messagebox', 'inline'] as RejectionStyle[]) {
      test.describe(`Enterprise Guide UI (dialogs ${dialogMode}, rejection ${rejection})`, () => {
        test('connect: Connect button, profile, logon dialog, connected', async () => {
          const fake = startFakeDesktop({ eg: { dialogMode, rejection } });
          const eg = await SasEnterpriseGuideUi.launch(fake.session(), { path: FAKE_EG_PATH });
          await eg.connect(good, { profile });
          expect(fake.eg.profile).toBe(profile);
          expect(fake.eg.attempts).toEqual([{ user: 'sasdemo', accepted: true }]);
          await eg.dispose();
        });

        test('a rejected password is LogonRejected, cleaned up, tried once - never retried', async () => {
          const fake = startFakeDesktop({ eg: { dialogMode, rejection, lockoutAfter: 3 } });
          const eg = await SasEnterpriseGuideUi.launch(fake.session(), { path: FAKE_EG_PATH });
          const error = (await eg.connect(bad, { profile }).catch((e: unknown) => e)) as LogonRejected;
          expect(error).toBeInstanceOf(LogonRejected);
          expect(error.reason).toBe('Invalid user ID or password.');
          expect(fake.eg.attempts).toHaveLength(1);
          expect(await eg.app.window(/SAS Logon/i).exists()).toBe(false);
          expect(await eg.app.window(/Error/i).exists()).toBe(false);
          await expect(eg.connect(bad, { profile })).rejects.toThrow(/already rejected/);
          expect(fake.eg.attempts).toHaveLength(1);
        });
      });
    }
  }

  test.describe('Enterprise Guide UI: projects and programs', () => {
    async function connected(options: Parameters<typeof startFakeDesktop>[0] = {}) {
      const fake = startFakeDesktop(options);
      const eg = await SasEnterpriseGuideUi.launch(fake.session(), { path: FAKE_EG_PATH });
      await eg.connect(good, { profile });
      return { fake, eg };
    }

    test('openProject uses Ctrl+O and the standard Open dialog, then waits until the window carries the project name', async () => {
      const { fake, eg } = await connected();
      await eg.openProject(FAKE_PROJECT_PATH);
      expect(fake.eg.openProjectPath).toBe(FAKE_PROJECT_PATH);
      expect((await eg.mainWindow.peek())?.name).toBe('Sales - SAS Enterprise Guide');
      expect(fake.desktop.calls.some((c) => c.op === 'sendKeys' && c.keys === '^o')).toBe(true);
    });

    test('a file that does not exist is an error with the dialog\'s message, and the dialog is closed', async () => {
      const { eg } = await connected();
      const error = (await eg.openProject('C:\\nope.egp').catch((e: unknown) => e)) as Error;
      expect(error.message).toMatch(/could not open C:\\nope\.egp: "The file could not be found\."/);
      expect(await eg.app.window(/^Open$/).exists()).toBe(false);
    });

    test('runProgram selects the node, runs it, waits until it has finished (not before) and returns the log and results', async () => {
      const project = { flows: [{ name: 'Flow', programs: ['Slow'] }], programs: [{ name: 'Slow', log: 'NOTE: done\nERROR: oops\nWARNING: hmm', results: ['a.html'], runMs: 250 }] };
      const { fake, eg } = await connected({ eg: { projects: { 'C:\\s.egp': project } } });
      await eg.openProject('C:\\s.egp');
      const startedAt = Date.now();
      const run = await eg.runProgram('Slow');
      expect(Date.now() - startedAt).toBeGreaterThanOrEqual(240); // it waited for the program
      expect(fake.eg.ran).toEqual(['program:Slow']);
      expect(run).toEqual({ program: 'Slow', log: 'NOTE: done\nERROR: oops\nWARNING: hmm', results: 'a.html', errors: 1, warnings: 1 });
      expect(await eg.readLog()).toContain('NOTE: done');
      expect(await eg.readResults()).toBe('a.html');
    });

    test('a program that never finishes fails with its name after the timeout, not later', async () => {
      const project = { flows: [{ name: 'Flow', programs: ['Forever'] }], programs: [{ name: 'Forever', log: '', results: [], runMs: 10_000 }] };
      const { eg } = await connected({ eg: { projects: { 'C:\\f.egp': project } } });
      await eg.openProject('C:\\f.egp');
      const startedAt = Date.now();
      await expect(eg.runProgram('Forever', { timeoutMs: 300 })).rejects.toThrow(/"Forever" was still running after 300ms/);
      expect(Date.now() - startedAt).toBeLessThan(2500);
    });

    test('a very short program that finishes before it can be seen running is still read after the start grace', async () => {
      const { eg } = await connected();
      await eg.openProject(FAKE_PROJECT_PATH);
      const run = await eg.runProgram('Program', { startGraceMs: 50 });
      expect(run.log).toContain('19 observations');
      expect(run.errors).toBe(0);
    });

    test('a dialog handler deals with a prompt that appears in front of a step, once, without sleeping', async () => {
      const { fake, eg } = await connected();
      let handled = 0;
      eg.app.onDialog(/Tip of the Day/, async (dialog) => {
        handled++;
        await dialog.getByRole('Button', { name: 'Close' }).click();
      });
      // the application shows a tip dialog when the project opens
      const real = fake.desktop.request.bind(fake.desktop);
      let shown = false;
      fake.desktop.request = async (command) => {
        const reply = await real(command);
        if (!shown && command.op === 'click') {
          shown = true;
          const main = fake.eg.main!;
          const tip = fake.desktop.addWindow(fake.eg.process!, { title: 'Tip of the Day' });
          fake.desktop.attach(tip, { controlType: 'Button', name: 'Close', on: { invoke: () => fake.desktop.dispose(tip) } });
          void main;
        }
        return reply;
      };
      await eg.openProject(FAKE_PROJECT_PATH); // the tip appears while this last click is processed
      expect(handled).toBe(0); // handlers run BEFORE a step: nothing has been in the way yet
      await eg.runProgram('Program'); // its first step finds the tip in front, runs the handler, then goes on
      expect(handled).toBe(1);
      expect(await eg.app.window(/Tip of the Day/).exists()).toBe(false);
      await eg.runProgram('Summary');
      expect(handled).toBe(1); // it was dismissed: not handled again
    });

    test('launching without SAS_EG_PATH says what to set', async () => {
      const fake = startFakeDesktop();
      await expect(SasEnterpriseGuideUi.launch(fake.session(), { config: { egPath: undefined } as never })).rejects.toThrow(/SAS_EG_PATH is not set/);
    });
  });
}
registerGroup('enterpriseGuideUi', (_add, hooks) => register_enterpriseGuideUi(hooks));

// ===== tests/desktop/evidence.spec.ts =====
function register_evidence(hooks: GroupHooks): void {
  const test = makeTest('evidence', hooks) as unknown as TestShim;
  const build = (w: Parameters<Parameters<typeof startDemo>[0]>[0], { desktop, log }: Parameters<Parameters<typeof startDemo>[0]>[1]) => {
    desktop.attach(w, button('Save', log));
    desktop.attach(w, { controlType: 'Edit', name: 'Name:', value: '' });
  };

  test.describe('evidence screenshots', () => {
    test('are off unless requested: no screenshot is taken by ordinary steps', async () => {
      const dir = tempDir();
      const d = await startDemo(build, { session: { evidenceDir: dir } });
      await d.app.window(/Demo/).getByName('Save').click();
      await d.app.window(/Demo/).getByName('Name:').fill('x');
      expect(d.desktop.screenshots).toBe(0);
      expect(fs.existsSync(dir) ? fs.readdirSync(dir) : []).toEqual([]);
    });

    test('a screenshot you ask for is written as a PNG named by its label, for the whole screen or for one control', async () => {
      const dir = tempDir();
      const d = await startDemo(build, { session: { evidenceDir: dir } });
      const whole = await d.app.evidence('after login / step 1');
      const control = await d.app.window(/Demo/).getByName('Save').screenshot('save button');
      expect(path.basename(whole)).toBe('001-after-login-step-1.png');
      expect(path.basename(control)).toBe('002-save-button.png');
      for (const file of [whole, control]) expect(fs.readFileSync(file).subarray(0, 4).toString('hex')).toBe('89504e47');
      expect(d.session.evidenceFiles.map((e) => e.label)).toEqual(['after login / step 1', 'save button']);
      expect(d.desktop.calls.filter((c) => c.op === 'screenshot')).toEqual([{ op: 'screenshot' }, { op: 'screenshot', ref: expect.any(String) }]);
    });

    test('steps mode takes one after each step that may change something, none after a read', async () => {
      const dir = tempDir();
      const d = await startDemo(build, { session: { evidence: 'steps', evidenceDir: dir } });
      const win = d.app.window(/Demo/);
      await win.getByName('Save').click();
      await win.getByName('Name:').fill('x');
      await win.getByName('Save').exists();
      await win.getByName('Name:').text();
      await win.getByName('Name:').focus(); // a read-kind step
      expect(d.desktop.screenshots).toBe(2);
      expect(fs.readdirSync(dir)).toHaveLength(2);
    });

    test('the label is the only text in the file name: a path trick in a label stays inside the folder', async () => {
      const dir = tempDir();
      const d = await startDemo(build, { session: { evidenceDir: dir } });
      const file = await d.app.evidence('../../etc/passwd');
      expect(path.dirname(file)).toBe(path.resolve(dir));
      expect(path.basename(file)).toBe('001-etc-passwd.png');
    });
  });
}
registerGroup('evidence', (_add, hooks) => register_evidence(hooks));

// ===== tests/desktop/guard.spec.ts =====
function register_guard(hooks: GroupHooks): void {
  const test = makeTest('guard', hooks) as unknown as TestShim;
  function recordingGuard(deny?: (op: GuardedOperation) => boolean): OperationGuard & { asked: GuardedOperation[]; results: GuardedResult[] } {
    const asked: GuardedOperation[] = [];
    const results: GuardedResult[] = [];
    return {
      asked,
      results,
      authorize(op) {
        asked.push(op);
        if (deny?.(op)) throw new Error(`policy: ${op.driver}.${op.operation} on ${String(op.target)} refused`);
      },
      record: (r) => void results.push(r),
    };
  }

  const build = () => (w: Parameters<Parameters<typeof startDemo>[0]>[0], { desktop, log }: Parameters<Parameters<typeof startDemo>[0]>[1]) => {
    desktop.attach(w, button('Save', log, { automationId: 'save' }));
    desktop.attach(w, { controlType: 'Edit', name: 'Name:', value: '' });
    desktop.attach(w, { controlType: 'CheckBox', name: 'Flag', toggle: 'Off' });
    desktop.attach(w, { controlType: 'TreeItem', name: 'Node', selectable: true, expand: 'Collapsed' });
  };

  test.describe('the OperationGuard is consulted for mutating operations', () => {
    test('each action asks first with its kind, the driver and a description of its target; the outcome is recorded', async () => {
      const guard = recordingGuard();
      const d = await startDemo(build(), { session: { guard } });
      const win = d.app.window(/Demo/);
      await win.getByName('Save').click();
      await win.getByName('Name:').fill('x');
      await win.getByName('Flag').check();
      await win.getByName('Node').select();
      await win.getByName('Node').expand();
      await win.press('{ENTER}');
      const seen = guard.asked.filter((a) => !['launch'].includes(a.operation)).map((a) => `${a.operation}:${a.kind}`);
      expect(seen).toEqual(['click:update', 'fill:update', 'check:update', 'select:read', 'expand:read', 'press:update']);
      expect(guard.asked.find((a) => a.operation === 'click')).toMatchObject({ driver: 'desktop-ui', target: 'window /Demo/ > control named "Save"', local: true });
      expect(guard.results.filter((r) => r.operation !== 'launch').map((r) => r.outcome)).toEqual(Array(6).fill('ok'));
      expect(guard.results.every((r) => r.durationMs >= 0 && r.op !== undefined)).toBe(true);
    });

    test('reads do not ask: exists, count, text, info, snapshot, windows, waitFor', async () => {
      const guard = recordingGuard();
      const d = await startDemo(build(), { session: { guard } });
      const before = guard.asked.length;
      const win = d.app.window(/Demo/);
      await win.getByName('Save').exists();
      await win.getByName('Save').count();
      await win.getByName('Name:').text();
      await win.getByName('Name:').info();
      await win.getByName('Name:').snapshot();
      await win.getByName('Save').waitFor();
      await d.app.windows();
      expect(guard.asked.length).toBe(before);
    });

    test('a refusal stops the step before the application is touched, is recorded as denied, and reaches the caller unchanged', async () => {
      const guard = recordingGuard((op) => op.operation === 'click' || op.operation === 'fill');
      const d = await startDemo(build(), { session: { guard } });
      const win = d.app.window(/Demo/);
      const before = d.desktop.calls.length;
      await expect(win.getByName('Save').click()).rejects.toThrow(/policy: desktop-ui.click on window \/Demo\/ > control named "Save" refused/);
      await expect(win.getByName('Name:').fill('x')).rejects.toThrow(/policy: desktop-ui.fill/);
      expect(d.desktop.calls.length).toBe(before); // not one request reached the bridge
      expect(d.log).toEqual([]);
      expect(guard.results.filter((r) => r.outcome === 'denied').map((r) => r.operation)).toEqual(['click', 'fill']);
      await win.getByName('Flag').check(); // other operations still work
    });

    test('a step that fails is recorded as error', async () => {
      const guard = recordingGuard();
      const d = await startDemo(build(), { session: { guard, timeoutMs: 150 } });
      await expect(d.app.window(/Demo/).getByName('Missing').click()).rejects.toThrow(/Missing/);
      expect(guard.results.at(-1)).toMatchObject({ operation: 'click', outcome: 'error' });
    });

    test('closing a window is an update and killing a process is destructive; launching and attaching are reads', async () => {
      const guard = recordingGuard();
      const d = await startDemo(build(), { session: { guard } });
      await d.app.close({ force: true, timeoutMs: 200 });
      const kinds = guard.asked.map((a) => `${a.operation}:${a.kind}`);
      expect(kinds[0]).toBe('launch:read');
      expect(kinds).toContain('closeWindow:update');
      const attached = await d.session.attach({ processName: 'demo' }).catch(() => undefined);
      void attached;
      expect(guard.asked.some((a) => a.operation === 'attach' && a.kind === 'read')).toBe(true);
    });

    test('kill is destructive and denied kills nothing', async () => {
      const guard = recordingGuard((op) => op.kind === 'destructive');
      const d = await startDemo(build(), { session: { guard } });
      await expect(d.app.kill()).rejects.toThrow(/policy/);
      expect(d.process.alive).toBe(true);
      expect(guard.asked.at(-1)).toMatchObject({ operation: 'kill', kind: 'destructive' });
    });

    test('a higher-level operation is judged ONCE: the low-level steps inside it do not ask again', async () => {
      const guard = recordingGuard();
      await guarded(guard, { driver: 'sas-eg', operation: 'logon', kind: 'read' }, async () => {
        expect(insideAuthorizedOperation()).toBe(true);
        await guarded(guard, { driver: 'desktop-ui', operation: 'click', kind: 'update' }, async () => undefined);
        await guarded(guard, { driver: 'desktop-ui', operation: 'fill', kind: 'update' }, async () => undefined);
      });
      expect(insideAuthorizedOperation()).toBe(false);
      expect(guard.asked.map((a) => a.operation)).toEqual(['logon']);
      expect(guard.results).toHaveLength(1);
      // and a refusal of the outer operation never lets the inner ones run
      const deny = recordingGuard(() => true);
      let ran = false;
      await expect(guarded(deny, { driver: 'x', operation: 'outer', kind: 'update' }, async () => void (ran = true))).rejects.toThrow(/policy/);
      expect(ran).toBe(false);
    });

    test('the default guard allows everything and records nothing', async () => {
      expect(await permissiveGuard.authorize({ driver: 'x', operation: 'y', kind: 'destructive' })).toBeUndefined();
      expect(permissiveGuard.record({ operation: 'y', outcome: 'ok', durationMs: 1 })).toBeUndefined();
      const d = await startDemo(build());
      await d.app.window(/Demo/).getByName('Save').click();
      expect(d.log).toEqual(['invoked save']);
    });
  });
}
registerGroup('guard', (_add, hooks) => register_guard(hooks));

// ===== tests/desktop/hygiene.spec.ts =====
function register_hygiene(hooks: GroupHooks): void {
  const test = makeTest('hygiene', hooks) as unknown as TestShim;
  // House rules for the files this layer owns.

  function files(dir: string): string[] {
    if (!fs.existsSync(dir)) return [];
    return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(path.join(dir, e.name)) : [path.join(dir, e.name)]));
  }

  const owned = [
    ...files(path.join(repoRoot, 'src', 'desktop')),
    ...files(path.join(repoRoot, 'bridge')),
    ...files(path.join(repoRoot, 'tests', 'desktop')),
    path.join(repoRoot, 'docs', 'DESKTOP_SAS.md'),
    path.join(repoRoot, 'env', 'desktop.example'),
  ].filter((f) => fs.existsSync(f) && !f.endsWith('.png'));

  test.describe('owned files', () => {
    test('they never use the names the repo must not carry (built from pieces so this file does not contain them)', () => {
      const forbidden = [['Cl', 'aude'], ['Anthr', 'opic'], ['AI-', 'generated']].map((p) => new RegExp(p.join(''), 'i'));
      const offenders = owned.filter((f) => forbidden.some((re) => re.test(fs.readFileSync(f, 'utf8'))));
      expect(offenders.map((f) => path.relative(repoRoot, f))).toEqual([]);
    });

    test('the NOT VERIFIED statement is in the header of the bridge, of the transports and of the fake apps, and in the docs', () => {
      for (const rel of ['bridge/sas-desktop-bridge.ps1', 'src/desktop/types.ts', 'src/desktop/fakeDesktop.ts', 'src/desktop/fakeApps.ts', 'src/desktop/apps/managementConsole.ts', 'src/desktop/apps/enterpriseGuide.ts', 'src/desktop/apps/enterpriseGuideUi.ts', 'src/desktop/remoteTransport.ts']) {
        expect(fs.readFileSync(path.join(repoRoot, rel), 'utf8'), rel).toMatch(/NOT VERIFIED/);
      }
      const docs = path.join(repoRoot, 'docs', 'DESKTOP_SAS.md');
      if (fs.existsSync(docs)) expect(fs.readFileSync(docs, 'utf8')).toMatch(/NOT VERIFIED/);
    });

    test('the source reads no environment variable directly: only the shared config does', () => {
      const offenders = files(path.join(repoRoot, 'src', 'desktop'))
        .filter((f) => f.endsWith('.ts'))
        .filter((f) => /process\.env\b/.test(fs.readFileSync(f, 'utf8')));
      expect(offenders.map((f) => path.relative(repoRoot, f))).toEqual([]);
    });

    test('no source file contains a password literal or a fixed sleep', () => {
      for (const f of files(path.join(repoRoot, 'src', 'desktop')).filter((x) => x.endsWith('.ts') && !/fakeApps\.ts$/.test(x))) {
        const text = fs.readFileSync(f, 'utf8');
        expect(text, f).not.toMatch(/(?<!['"\w])password\s*[:=]\s*'[^'\n]{3,}'/i);
      }
      // the only waits in the UI layer are the poll pause and the polling helpers; nothing calls waitForTimeout
      for (const f of files(path.join(repoRoot, 'src', 'desktop')).filter((x) => x.endsWith('.ts'))) expect(fs.readFileSync(f, 'utf8'), f).not.toMatch(/waitForTimeout/);
    });

    test('the documentation says the things it must, and every file it points at exists', () => {
      const docs = fs.readFileSync(path.join(repoRoot, 'docs', 'DESKTOP_SAS.md'), 'utf8');
      for (const needle of ['jabswitch -enable', 'restart', '32-bit', 'SAS_DESKTOP_POWERSHELL', 'SAS_EG_PROGID', 'SAS_COM_PROGIDS', 'sas-desktop-inspect doctor', 'LOCATORS', 'REMOTE_ALLOW', 'interactive', 'node bridge/generate-hash.js', 'Troubleshooting', 'NOT VERIFIED', 'Order of preference']) {
        expect(docs, needle).toContain(needle);
      }
      expect(docs.indexOf('Enterprise Guide by COM')).toBeLessThan(docs.indexOf('The screens (the last resort)')); // COM is documented before the screens
      expect(docs).toMatch(/only\*\* for tests \*about the GUI itself\*/);
      for (const m of docs.matchAll(/`((?:src|bridge|env|docs|tests)\/[A-Za-z0-9_./-]+\.(?:ts|ps1|js|md|example))`/g)) {
        expect(fs.existsSync(path.join(repoRoot, m[1] as string)), m[1]).toBe(true);
      }
    });
  });
}
registerGroup('hygiene', (_add, hooks) => register_hygiene(hooks));

// ===== tests/desktop/inspect.spec.ts =====
function register_inspect(hooks: GroupHooks): void {
  const test = makeTest('inspect', hooks) as unknown as TestShim;
  // The inspect tool and the doctor, against the stand-in. NOT VERIFIED on a real desktop.

  test.describe('locatorFor: a locator to paste, from the most stable property', () => {
    test('automation id first, then role + name, then name, then role + class, then role', () => {
      expect(locatorFor({ automationId: 'okBtn', name: 'OK', controlType: 'Button', className: 'JButton' })).toBe(".getByAutomationId('okBtn')");
      expect(locatorFor({ automationId: '', name: 'OK', controlType: 'Button', className: 'JButton' })).toBe(".getByRole('Button', { name: 'OK' })");
      expect(locatorFor({ automationId: '', name: 'OK', controlType: '', className: '' })).toBe(".getByName('OK')");
      expect(locatorFor({ automationId: '', name: '', controlType: 'Pane', className: 'JPanel' })).toBe(".getByRole('Pane').getByClassName('JPanel')");
      expect(locatorFor({ automationId: '', name: '', controlType: 'Pane', className: '' })).toBe(".getByRole('Pane')");
      expect(locatorFor({ automationId: '', name: '', controlType: '', className: '' })).toMatch(/no name, id or type/);
    });

    test('quotes and backslashes in names are escaped so the line pastes into code', () => {
      expect(locatorFor({ automationId: '', name: "Bob's \\ file", controlType: 'TreeItem', className: '' })).toBe(".getByRole('TreeItem', { name: 'Bob\\'s \\\\ file' })");
    });

    test('every locator printed finds exactly that control again', async () => {
      const fake = startFakeDesktop();
      const session = fake.session();
      const eg = await session.launch({ path: FAKE_EG_PATH, windowTitle: /./ });
      const inspected = await inspectWindows(session, /Enterprise Guide/);
      const node = inspected[0]?.nodes.find((n) => n.automationId === 'ConnectButton');
      expect(node).toBeDefined();
      expect(locatorFor(node!)).toBe(".getByAutomationId('ConnectButton')");
      expect((await eg.window(/Enterprise Guide/).getByAutomationId('ConnectButton').peek())?.name).toBe('Connect');
    });
  });

  test.describe('inspect output', () => {
    test('windows lists every window with its process; inspect prints every control with name, id, type, class and a locator, indented by depth', async () => {
      const fake = startFakeDesktop();
      const session = fake.session();
      await session.launch({ path: FAKE_EG_PATH, windowTitle: /./ });
      const windows = formatWindows(await session.listWindows());
      expect(windows).toMatch(/SEGuide\s+"SAS Enterprise Guide"/);
      const text = formatInspection(await inspectWindows(session, windowPatternFor('eg')));
      expect(text).toContain('WINDOW "SAS Enterprise Guide"  process SEGuide');
      expect(text).toMatch(/Button\s+name="Connect" id="ConnectButton" class=""\s+->\s+\.getByAutomationId\('ConnectButton'\)/);
      expect(text).toMatch(/^\s{2}Text\s+name="Welcome"/m);
    });

    test('a password field is marked and nothing it holds is printed; a disabled control is flagged', async () => {
      const fake = startFakeDesktop();
      const session = fake.session();
      const smc = await session.launch({ path: FAKE_SMC_PATH, windowTitle: /Connection/ });
      await smc.window(/Connection/).getByName('Dev Metadata Server').select();
      await smc.window(/Connection/).getByName('OK').click();
      await smc.window(/Log On/).getByName('User ID:').fill('sasdemo');
      await smc.window(/Log On/).getByName('Password:').fill('SuperSecret-123');
      const text = formatInspection(await inspectWindows(session, /Log On/));
      expect(text).not.toContain('SuperSecret-123');
      expect(text).not.toContain('sasdemo'); // field values are not part of the dump at all
      expect(text).toMatch(/Edit\s+name="Password:" id="passwordField".*PASSWORD FIELD - value never read/);
    });

    test('a window with nothing visible to UI Automation says it may be the Java Access Bridge', async () => {
      const fake = startFakeDesktop({ smc: { javaAccessBridge: false } });
      const session = fake.session();
      await session.launch({ path: FAKE_SMC_PATH, windowTitle: /./ });
      const text = formatInspection(await inspectWindows(session, windowPatternFor('smc')));
      expect(text).toMatch(/no controls visible to UI Automation.*Java Access Bridge.*doctor/);
    });

    test('no matching window is explained', async () => {
      const fake = startFakeDesktop();
      expect(formatInspection(await inspectWindows(fake.session(), /Nothing/))).toMatch(/No window matches/);
      expect(formatWindows([])).toMatch(/locked or disconnected/);
    });

    test('--app: smc and eg are shortcuts, anything else is a title pattern, a bad pattern is an error', () => {
      expect(windowPatternFor('smc').test('SAS Management Console')).toBe(true);
      expect(windowPatternFor('eg').test('Sales - SAS Enterprise Guide')).toBe(true);
      expect(windowPatternFor('^Log').test('log on')).toBe(true);
      expect(() => windowPatternFor('(')).toThrow(/--app must be/);
    });
  });

  test.describe('doctor', () => {
    const ok = (report: Awaited<ReturnType<typeof runDoctor>>, name: RegExp) => report.checks.find((c) => name.test(c.name));

    test('a healthy desktop: every check passes, with the facts behind each', async () => {
      const fake = startFakeDesktop();
      const report = await runDoctor(fake.session(), { checkPaths: false });
      expect(report.ok).toBe(true);
      expect(report.checks.map((c) => c.name)).toEqual([
        'the bridge script is the one this version shipped',
        'the bridge starts and answers',
        'this is Windows with an interactive session',
        'the desktop is unlocked and connected',
        'UI Automation works',
        'the bridge is not elevated (or the programs are)',
        'COM allow-list',
        'Java Access Bridge (Management Console)',
        'Enterprise Guide COM object can be created',
      ]);
      expect(ok(report, /COM object/)?.detail).toMatch(/SASEGObjectModel\.Application\.8\.3 \(newest registered/);
      expect(formatDoctor(report)).toMatch(/All checks passed/);
      expect(formatDoctor(report)).toMatch(/NOT VERIFIED/);
      expect(fake.desktop.com.openHandles).toBe(0); // the probe object was released
    });

    test('a Java window that UI Automation cannot see: says exactly that, with jabswitch -enable and a restart', async () => {
      const fake = startFakeDesktop({ smc: { javaAccessBridge: false } });
      const session = fake.session();
      await session.launch({ path: FAKE_SMC_PATH, windowTitle: /./ });
      const report = await runDoctor(session, { checkPaths: false });
      const check = ok(report, /Java Access Bridge/)!;
      expect(check.ok).toBe(false);
      expect(report.ok).toBe(false);
      expect(check.detail).toMatch(/"SAS Management Console" \(sasmc, pid \d+\): a Java window whose UI Automation tree is empty - the symptom of a disabled Java Access Bridge/);
      expect(check.hint).toMatch(/jabswitch\.exe" -enable/);
      expect(check.hint).toMatch(/restart Management Console/);
      expect(formatDoctor(report)).toMatch(/FAIL .*Java Access Bridge/);
    });

    test('the same window with the bridge enabled passes', async () => {
      const fake = startFakeDesktop();
      const session = fake.session();
      await session.launch({ path: FAKE_SMC_PATH, windowTitle: /./ });
      expect(ok(await runDoctor(session, { checkPaths: false }), /Java Access Bridge/)).toMatchObject({ ok: true });
    });

    test('no Java window open and the bridge not enabled on this machine: a warning with the instructions, not a failure', async () => {
      const fake = startFakeDesktop({ accessBridge: false });
      const report = await runDoctor(fake.session(), { checkPaths: false });
      const check = ok(report, /Java Access Bridge/)!;
      expect(check).toMatchObject({ ok: true, warn: true });
      expect(check.hint).toMatch(/jabswitch/);
    });

    test('a locked desktop, a non-interactive session and a missing COM class are failures with a hint each', async () => {
      const fake = startFakeDesktop({ environment: { userInteractive: false }, eg: { comVersions: [] } });
      const real = fake.desktop.request.bind(fake.desktop);
      fake.desktop.request = async (c) => {
        const reply = await real(c);
        return c.op === 'environment' ? { ...(reply as object), desktopAccessible: false } : reply;
      };
      const report = await runDoctor(fake.session(), { checkPaths: false });
      expect(ok(report, /interactive session/)).toMatchObject({ ok: false });
      expect(ok(report, /unlocked and connected/)).toMatchObject({ ok: false });
      expect(ok(report, /unlocked and connected/)?.hint).toMatch(/SESSION_LOST/);
      expect(ok(report, /COM object/)).toMatchObject({ ok: false });
      expect(ok(report, /COM object/)?.hint).toMatch(/SysWOW64/);
      expect(report.ok).toBe(false);
    });

    test('program paths: unset ones warn, wrong ones fail, existing ones pass (the check of files is injectable)', async () => {
      const fake = startFakeDesktop();
      const config = { smcPath: 'C:\\sas\\sasmc.exe', egPath: undefined, comProgIds: ['SASEGObjectModel.Application.*'] } as never;
      const missing = await runDoctor(fake.session(), { config, exists: () => false });
      expect(ok(missing, /Management Console path/)).toMatchObject({ ok: false, detail: 'C:\\sas\\sasmc.exe' });
      expect(ok(missing, /Enterprise Guide path/)).toMatchObject({ ok: true, warn: true });
      const present = await runDoctor(fake.session(), { config, exists: () => true });
      expect(ok(present, /Management Console path/)).toMatchObject({ ok: true });
    });

    test('when the bridge does not answer the doctor stops there and says what to look at', async () => {
      const fake = startFakeDesktop();
      fake.desktop.request = async () => {
        throw new Error('spawn powershell.exe ENOENT');
      };
      const report = await runDoctor(fake.session(), { checkPaths: false });
      expect(report.ok).toBe(false);
      const last = report.checks.at(-1)!;
      expect(last.name).toBe('the bridge starts and answers');
      expect(last.hint).toMatch(/Windows PowerShell 5\.1/);
      expect(last.hint).toMatch(/SAS_DESKTOP_SCRIPT_DIR/);
    });

    test('the Java Access Bridge hint names the jabswitch it found, else where to look', () => {
      expect(javaAccessBridgeHint({ jabswitch: ['C:\\Java\\bin\\jabswitch.exe'] })).toContain('"C:\\Java\\bin\\jabswitch.exe" -enable');
      expect(javaAccessBridgeHint({ jabswitch: [] })).toMatch(/bin folder of the Java that Management Console uses/);
      expect(javaAccessBridgeHint()).toMatch(/restart/i);
    });
  });

  test.describe('the sas-desktop-inspect command (built stand-in, --simulator)', () => {
    test('--help and no arguments print the usage', () => {
      const help = runNode([builtInspectCli(), '--help']);
      expect(help.status).toBe(0);
      expect(help.stdout).toMatch(/sas-desktop-inspect doctor/);
      expect(help.stdout).toMatch(/inspect --app smc\|eg\|<regex>/);
      expect(runNode([builtInspectCli()]).status).toBe(1);
    });

    test('inspect --app smc prints the controls and ready-to-paste locators', () => {
      const run = runNode([builtInspectCli(), 'inspect', '--app', 'smc', '--simulator', '--depth', '4']);
      expect(run.status, run.stderr).toBe(0);
      expect(run.stdout).toMatch(/WINDOW "Connection Profile"/);
      expect(run.stdout).toMatch(/ListItem\s+name="Dev Metadata Server".*getByRole\('ListItem', \{ name: 'Dev Metadata Server' \}\)/);
    });

    test('windows lists the simulator\'s windows', () => {
      const run = runNode([builtInspectCli(), 'windows', '--simulator']);
      expect(run.status, run.stderr).toBe(0);
      expect(run.stdout).toMatch(/sasmc\s+"Connection Profile"/);
      expect(run.stdout).toMatch(/SEGuide\s+"SAS Enterprise Guide"/);
    });

    test('doctor against the simulator exits 0 and says NOT VERIFIED', () => {
      const run = runNode([builtInspectCli(), 'doctor', '--simulator']);
      expect(run.status, run.stdout + run.stderr).toBe(0);
      expect(run.stdout).toMatch(/OK .*the bridge script is the one this version shipped/);
      expect(run.stdout).toMatch(/NOT VERIFIED/);
    });

    test('bad arguments exit 2 with a message; an unknown command too', () => {
      expect(runNode([builtInspectCli(), 'inspect', '--simulator']).status).toBe(2);
      expect(runNode([builtInspectCli(), 'inspect', '--app', 'smc', '--depth', 'x', '--simulator']).status).toBe(2);
      const unknown = runNode([builtInspectCli(), 'frobnicate', '--simulator']);
      expect(unknown.status).toBe(2);
      expect(unknown.stderr).toMatch(/unknown command "frobnicate"/);
    });

    test('--print-bridge says where the script is and the hash this version expects', () => {
      const run = runNode([builtInspectCli(), '--print-bridge']);
      expect(run.stdout).toMatch(/sas-desktop-bridge\.ps1/);
      expect(run.stdout).toMatch(/expected SHA-256: [0-9a-f]{64}/);
    });

    test('without --simulator on a machine that is not Windows, doctor reports what works here and what does not, and is not an error', () => {
      test.skip(process.platform === 'win32', 'this is the case of a system that is not Windows');
      const run = runNode([builtInspectCli(), 'doctor'], { SAS_DESKTOP_SIMULATOR: 'false' });
      expect(run.status, run.stdout + run.stderr).toBe(0);
      expect(run.stdout).toMatch(/Operating system: /);
      expect(run.stdout).toMatch(/NO\s+real Management Console and Enterprise Guide/);
      expect(run.stdout).toMatch(/yes\s+command-line tools/);
      expect(run.stdout).toMatch(/desktop checks were not run/);
    });
  });
}
registerGroup('inspect', (_add, hooks) => register_inspect(hooks));

// ===== tests/desktop/locator.spec.ts =====
function register_locator(hooks: GroupHooks): void {
  const test = makeTest('locator', hooks) as unknown as TestShim;
  const demo = () =>
    startDemo((w, { desktop, log }) => {
      const left = desktop.attach(w, { controlType: 'Pane', name: 'Left', automationId: 'left' });
      const right = desktop.attach(w, { controlType: 'Pane', name: 'Right', automationId: 'right' });
      desktop.attach(left, button('OK', log, { automationId: 'okLeft', className: 'JButton' }));
      desktop.attach(right, button('OK', log, { automationId: 'okRight', className: 'JButton' }));
      desktop.attach(right, button('Cancel', log, { automationId: 'cancel' }));
      desktop.attach(w, { controlType: 'Edit', name: 'Name:', automationId: 'nameField', value: 'abc' });
      desktop.attach(w, { controlType: 'Text', name: 'Status: ready to go' });
      desktop.attach(w, { controlType: 'CheckBox', name: 'Remember me', toggle: 'Off' });
    });

  test.describe('strict locators', () => {
    test('a locator that matches more than one control is an error that lists them - for actions AND for reads', async () => {
      const d = await demo();
      const ok = d.app.window(/Demo/).getByName('OK');
      const error = (await ok.click().catch((e: unknown) => e)) as AmbiguousLocatorError;
      expect(error.message).toMatch(/is ambiguous: 2 controls match/);
      expect(error.message).toContain('#okLeft');
      expect(error.message).toContain('#okRight');
      expect(error.message).toMatch(/\.first\(\) \/ \.nth\(i\)/);
      expect(d.log).toEqual([]); // nothing was clicked
      await expect(ok.text()).rejects.toBeInstanceOf(AmbiguousLocatorError);
      await expect(ok.peek()).rejects.toBeInstanceOf(AmbiguousLocatorError);
      expect(await ok.count()).toBe(2); // counting is not an action: it just counts
      expect(await ok.exists()).toBe(true);
    });

    test('first(), last() and nth() choose on purpose; out of range is not found', async () => {
      const d = await demo();
      const ok = d.app.window(/Demo/).getByName('OK');
      await ok.first().click();
      await ok.last().click();
      await ok.nth(1).click();
      await ok.nth(0).click();
      expect(d.log).toEqual(['invoked okLeft', 'invoked okRight', 'invoked okRight', 'invoked okLeft']);
      const error = (await ok.nth(5).resolve(150).catch((e: unknown) => e)) as DesktopElementNotFoundError;
      expect(error).toBeInstanceOf(DesktopElementNotFoundError);
      expect(error.message).toContain('[5]');
    });

    test('chaining from a container makes an ambiguous name unique', async () => {
      const d = await demo();
      const win = d.app.window(/Demo/);
      await win.getByAutomationId('right').getByName('OK').click();
      await win.getByRole('Pane', { name: 'Left' }).getByRole('Button', { name: 'OK' }).click();
      expect(d.log).toEqual(['invoked okRight', 'invoked okLeft']);
    });

    test('getByName: exact by default, a part of the name with exact:false, a RegExp by pattern; getByRole, getByAutomationId, getByText, getByClassName', async () => {
      const d = await demo();
      const win = d.app.window(/Demo/);
      expect(await win.getByName('Remember').exists()).toBe(false); // exact
      expect(await win.getByName('Remember', { exact: false }).exists()).toBe(true);
      expect(await win.getByName('remember ME', { exact: false }).exists()).toBe(true); // case-insensitive
      expect(await win.getByName(/^Remember/).exists()).toBe(true);
      expect(await win.getByName(/^remember/).exists()).toBe(false); // a RegExp keeps its own flags (no i)
      expect(await win.getByName(/^remember/i).exists()).toBe(true);
      expect(await win.getByRole('Button', { name: 'Cancel' }).exists()).toBe(true);
      expect(await win.getByRole('button', { name: /^Can/ }).exists()).toBe(true); // control type is not case-sensitive
      expect(await win.getByRole('Edit', { name: 'OK' }).exists()).toBe(false);
      expect(await win.getByAutomationId('nameField').exists()).toBe(true);
      expect(await win.getByText('ready to').exists()).toBe(true);
      expect(await win.getByText('abc').exists()).toBe(true); // a value counts as text
      expect(await win.getByClassName('JButton').count()).toBe(2);
      expect(await win.getByRole('Button').count()).toBe(3);
    });

    test('nothing is looked up until you act: building locators sends no request', async () => {
      const d = await demo();
      const before = d.desktop.calls.length;
      const loc = d.app.window(/Demo/).getByAutomationId('right').getByName('OK').first();
      void loc.toString();
      expect(d.desktop.calls.length).toBe(before);
    });

    test('descriptions say what a locator looks for', async () => {
      const d = await demo();
      expect(String(d.app.window(/Demo/i).getByRole('Button', { name: 'OK' }).nth(1))).toBe('window /Demo/i > button named "OK" [1]');
      expect(String(d.app.window('Demo window').getByAutomationId('x'))).toBe('window "Demo window" > control with automation id "x"');
    });
  });

  test.describe('window locators', () => {
    test('a string is the exact title, a RegExp a pattern; two matching windows are ambiguous until narrowed', async () => {
      const d = await demo();
      d.desktop.addWindow(d.process, { title: 'Demo window 2' });
      expect(await d.app.window('Demo window').exists()).toBe(true);
      expect(await d.app.window('Demo').exists()).toBe(false);
      await expect(d.app.window(/Demo window/).peek()).rejects.toBeInstanceOf(AmbiguousLocatorError);
      expect((await d.app.window(/Demo window/).last().peek())?.name).toBe('Demo window 2');
      expect((await d.app.window(/Demo window \d/).peek())?.name).toBe('Demo window 2');
    });

    test('a window of another process is not found through this application', async () => {
      const d = await demo();
      d.desktop.addWindow(d.desktop.addProcess('other'), { title: 'Other thing' });
      expect(await d.app.window(/Other/).exists()).toBe(false);
      expect(await d.session.window(/Other/).exists()).toBe(true);
    });

    test('a dialog owned by a window (a child of it in the UI Automation tree) is found as a window too', async () => {
      const d = await demo();
      d.desktop.attach(d.window, { controlType: 'Window', name: 'Owned dialog', children: [{ controlType: 'Button', name: 'Yes' }] });
      const dialog = d.app.window('Owned dialog');
      expect((await dialog.peek())?.name).toBe('Owned dialog');
      expect(await dialog.getByRole('Button', { name: 'Yes' }).exists()).toBe(true);
      expect((await d.app.windows()).map((w) => w.name)).toEqual(['Demo window', 'Owned dialog']);
    });
  });

  test.describe('orElse fallbacks (reported, never silent)', () => {
    test('the primary wins when it matches: no drift', async () => {
      const d = await demo();
      const win = d.app.window(/Demo/);
      await win.getByAutomationId('cancel').orElse(win.getByName('Cancel')).click();
      expect(d.log).toEqual(['invoked cancel']);
      expect(d.session.driftItems).toEqual([]);
    });

    test('a missing primary falls back after a grace period and the drift is recorded with what was found', async () => {
      const d = await demo();
      const win = d.app.window(/Demo/);
      const startedAt = Date.now();
      await win.getByAutomationId('btnCancelOld').orElse(win.getByRole('Button', { name: 'Cancel' })).click();
      expect(d.log).toEqual(['invoked cancel']);
      expect(Date.now() - startedAt).toBeGreaterThanOrEqual(600); // grace = a third of the timeout: a slow screen is not a changed locator
      expect(d.session.driftItems).toHaveLength(1);
      expect(d.session.driftItems[0]).toMatchObject({ expected: expect.stringContaining('btnCancelOld'), found: expect.stringContaining('#cancel') });
    });

    test('with fallbacks off an alternative is ignored', async () => {
      const d = await startDemo((w, { desktop, log }) => desktop.attach(w, button('Cancel', log, { automationId: 'cancel' })), { session: { fallbacks: 'off', timeoutMs: 300 } });
      const win = d.app.window(/Demo/);
      await expect(win.getByAutomationId('old').orElse(win.getByName('Cancel')).click()).rejects.toThrow(/no control matched/);
      expect(d.log).toEqual([]);
    });

    test('an ambiguous alternative is not used', async () => {
      const d = await demo();
      const win = d.app.window(/Demo/);
      await expect(win.getByAutomationId('gone').orElse(win.getByName('OK')).click({ idleAfter: true })).rejects.toThrow(/gone/);
      expect(d.log).toEqual([]);
    });
  });

  test('a session with no windows says so', async () => {
    const session = new DesktopSession(new FakeDesktop(), { timeoutMs: 200, pollMs: 10 });
    const error = (await session.window(/Nothing/).resolve(100).catch((e: unknown) => e)) as DesktopElementNotFoundError;
    expect(error.message).toMatch(/no control matched window \/Nothing\/ after/);
    expect(error.message).toMatch(/no top-level window is open/);
  });
}
registerGroup('locator', (_add, hooks) => register_locator(hooks));

// ===== tests/desktop/managementConsole.spec.ts =====
function register_managementConsole(hooks: GroupHooks): void {
  const test = makeTest('managementConsole', hooks) as unknown as TestShim;
  // SAS Management Console flows against the fake Swing application. NOT VERIFIED against the real program.

  const good = { user: 'sasdemo', password: 'Orion123' };
  const bad = { user: 'sasdemo', password: 'WrongPassw0rd!' };
  const profile = 'Dev Metadata Server';

  test.beforeEach(() => clearRejectedLogons());

  for (const dialogMode of ['toplevel', 'owned'] as DialogMode[]) {
    for (const rejection of ['inline', 'messagebox'] as RejectionStyle[]) {
      test.describe(`Management Console (dialogs ${dialogMode}, rejection ${rejection})`, () => {
        test('launch, choose the profile, log on, and reach the navigation tree', async () => {
          const fake = startFakeDesktop({ smc: { dialogMode, rejection } });
          const smc = await SasManagementConsole.launch(fake.session(), { config: { smcPath: FAKE_SMC_PATH } as never });
          await smc.logon(good, { profile });
          expect(fake.smc.profile).toBe(profile);
          expect(fake.smc.attempts).toEqual([{ user: 'sasdemo', accepted: true }]);
          await expect(smc.mainWindow.getByRole('Tree').resolve()).resolves.toMatchObject({ controlType: 'Tree' });
          await smc.dispose();
          expect(fake.desktop.processes.find((p) => p.name === 'sasmc')?.alive).toBe(false);
        });

        test('a rejected password raises LogonRejected with the application\'s message, cleans up its dialogs, and tries exactly once', async () => {
          const fake = startFakeDesktop({ smc: { dialogMode, rejection, lockoutAfter: 3 } });
          const smc = await SasManagementConsole.launch(fake.session(), { path: FAKE_SMC_PATH });
          const error = (await smc.logon(bad, { profile }).catch((e: unknown) => e)) as LogonRejected;
          expect(error).toBeInstanceOf(LogonRejected);
          expect(error.user).toBe('sasdemo');
          expect(error.profile).toBe(profile);
          expect(error.reason).toBe('Invalid user ID or password.');
          expect(error.message).toMatch(/NOT retried/);
          expect(error.message).not.toContain(bad.password);
          expect(fake.smc.attempts).toEqual([{ user: 'sasdemo', accepted: false }]); // ONE attempt, although the fake would have allowed three
          expect(fake.smc.failures).toBe(1);
          expect(fake.smc.locked).toBe(false);
          // nothing is left waiting for a second try
          expect(await smc.app.window(/Log ?On/i).exists()).toBe(false);
          expect(await smc.app.window(/Error/i).exists()).toBe(false);
        });
      });
    }
  }

  test.describe('Management Console logon safety', () => {
    test('the same rejected credentials are never typed again, even by a second logon() call', async () => {
      const fake = startFakeDesktop({ smc: { lockoutAfter: 3 } });
      const session = fake.session();
      const smc = await SasManagementConsole.launch(session, { path: FAKE_SMC_PATH });
      await expect(smc.logon(bad, { profile })).rejects.toBeInstanceOf(LogonRejected);
      const typedBefore = fake.desktop.calls.filter((c) => c.op === 'setText').length;
      const again = (await smc.logon(bad, { profile }).catch((e: unknown) => e)) as LogonRejected;
      expect(again).toBeInstanceOf(LogonRejected);
      expect(again.reason).toMatch(/already rejected earlier in this run/);
      expect(fake.desktop.calls.filter((c) => c.op === 'setText').length).toBe(typedBefore); // nothing was typed
      expect(fake.smc.attempts).toHaveLength(1);
      // a second console launched in the same process is protected too
      const smc2 = await SasManagementConsole.launch(session, { path: FAKE_SMC_PATH });
      await expect(smc2.logon(bad, { profile })).rejects.toThrow(/already rejected/);
      expect(fake.smc.attempts).toHaveLength(1);
      // different credentials are not blocked
      await smc2.logon(good, { profile });
      expect(fake.smc.attempts.map((a) => a.accepted)).toEqual([false, true]);
    });

    test('an account that is locked says so (the reason is the application\'s own text)', async () => {
      const fake = startFakeDesktop({ smc: { lockoutAfter: 1 } });
      const first = await SasManagementConsole.launch(fake.session(), { path: FAKE_SMC_PATH });
      await expect(first.logon(bad, { profile })).rejects.toBeInstanceOf(LogonRejected);
      expect(fake.smc.locked).toBe(true);
      const second = await SasManagementConsole.launch(fake.session(), { path: FAKE_SMC_PATH });
      const error = (await second.logon({ ...good }, { profile }).catch((e: unknown) => e)) as LogonRejected;
      expect(error).toBeInstanceOf(LogonRejected);
      expect(error.reason).toBe('The account is locked.');
    });

    test('the password is typed into a secret field and appears in no log line, journal entry, error or step detail', async () => {
      const fake = startFakeDesktop();
      const session = fake.session();
      const smc = await SasManagementConsole.launch(session, { path: FAKE_SMC_PATH });
      const captured = await captureLogs(() => smc.logon({ user: 'sasdemo', password: 'Orion123' }, { profile }));
      expect(captured.error).toBeUndefined();
      const everything = [...captured.lines, JSON.stringify(session.journal)].join('\n');
      expect(everything).not.toContain('Orion123');
      expect(everything).toContain('sasdemo'); // the user name is not a secret
      const typed = fake.desktop.calls.find((c) => c.op === 'setText' && c.text === 'Orion123');
      expect(typed).toMatchObject({ secret: true }); // it WAS typed, flagged secret for the bridge
    });

    test('a rejection leaves no password in the error, the log or the journal either', async () => {
      const fake = startFakeDesktop();
      const session = fake.session();
      const smc = await SasManagementConsole.launch(session, { path: FAKE_SMC_PATH });
      const captured = await captureLogs(() => smc.logon(bad, { profile }));
      const everything = [...captured.lines, JSON.stringify(session.journal), String((captured.error as Error)?.message), String((captured.error as Error)?.stack)].join('\n');
      expect(everything).not.toContain(bad.password);
    });

    test('without a profile configured and a profile dialog showing, it says which setting to fill in instead of guessing', async () => {
      const fake = startFakeDesktop();
      const smc = await SasManagementConsole.launch(fake.session(), { path: FAKE_SMC_PATH, config: { smcProfile: undefined } as never });
      await expect(smc.logon(good)).rejects.toThrow(/SAS_SMC_PROFILE/);
      expect(fake.smc.attempts).toHaveLength(0);
    });

    test('a logon that finishes slowly is waited for (the application is busy), not mistaken for a failure', async () => {
      const fake = startFakeDesktop({ smc: { logonDelayMs: 300, appearDelayMs: 100 } });
      const smc = await SasManagementConsole.launch(fake.session(), { path: FAKE_SMC_PATH });
      await smc.logon(good, { profile });
      expect(fake.smc.attempts).toEqual([{ user: 'sasdemo', accepted: true }]);
    });

    test('a logon that neither succeeds nor shows a recognisable message is an error - dialog cancelled, not retried', async () => {
      const fake = startFakeDesktop({ smc: { logonDelayMs: 5_000 } });
      const smc = await SasManagementConsole.launch(fake.session({ timeoutMs: 600 }), { path: FAKE_SMC_PATH });
      const error = (await smc.logon(good, { profile }).catch((e: unknown) => e)) as Error;
      expect(error).not.toBeInstanceOf(LogonRejected);
      expect(error.message).toMatch(/did not finish logging on within 600ms.*NOT retried/s);
      expect(fake.smc.attempts).toHaveLength(1);
    });

    test('launching without SAS_SMC_PATH says what to set', async () => {
      const fake = startFakeDesktop();
      await expect(SasManagementConsole.launch(fake.session(), { config: { smcPath: undefined } as never })).rejects.toThrow(/SAS_SMC_PATH is not set/);
    });
  });

  test.describe('Management Console navigation (plug-in tree)', () => {
    async function loggedOn(options: Parameters<typeof startFakeDesktop>[0] = {}) {
      const fake = startFakeDesktop(options);
      const smc = await SasManagementConsole.launch(fake.session(), { path: FAKE_SMC_PATH });
      await smc.logon(good, { profile });
      return { fake, smc };
    }

    test('openPlugin expands the node it sits under and selects the plug-in; children of a collapsed node do not exist until then', async () => {
      const { fake, smc } = await loggedOn();
      const tree = smc.mainWindow.getByRole('Tree');
      expect(await tree.getByRole('TreeItem', { name: 'User Manager' }).exists()).toBe(false); // hidden while "Environment Management" is collapsed
      await smc.openPlugin('User Manager');
      expect(fake.smc.plugin).toBe('User Manager');
      expect((await tree.getByRole('TreeItem', { name: 'User Manager' }).snapshot())?.selected).toBe(true);
      await smc.openPlugin('Server Manager'); // second time: already expanded
      expect(fake.smc.plugin).toBe('Server Manager');
      await smc.openPlugin('Library Manager'); // framework name -> the console's name "Data Library Manager"
      expect(fake.smc.plugin).toBe('Data Library Manager');
    });

    test('every named plug-in can be opened', async () => {
      const { fake, smc } = await loggedOn();
      for (const [name, shown] of [['User Manager', 'User Manager'], ['Server Manager', 'Server Manager'], ['Metadata Manager', 'Metadata Manager'], ['Library Manager', 'Data Library Manager'], ['Schedule Manager', 'Schedule Manager']] as const) {
        await smc.openPlugin(name);
        expect(fake.smc.plugin).toBe(shown);
      }
      await expect(smc.openPlugin('Nonexistent Manager' as never)).rejects.toThrow(/unknown plug-in/);
    });

    test('listUsers, findUser, listGroups, listLibraries and serverStatus read what the screens show', async () => {
      const { smc } = await loggedOn();
      expect(await smc.listUsers()).toEqual(['Alice Analyst', 'Bob Builder', 'sasdemo']);
      expect(await smc.findUser('bob builder')).toBe('Bob Builder'); // case-insensitive, returns the listed spelling
      expect(await smc.findUser('Nobody')).toBeUndefined();
      expect(await smc.listGroups()).toEqual(['BI Users', 'SAS Administrators']);
      expect(await smc.listLibraries()).toEqual(['Orion', 'Sashelp', 'Stored Processes']);
      expect(await smc.serverStatus()).toEqual([
        { name: 'SASApp - Workspace Server', type: 'Workspace Server', status: 'Running' },
        { name: 'SASMeta - Metadata Server', type: 'Metadata Server', status: 'Running' },
        { name: 'SASApp - Stored Process Server', type: 'Stored Process Server', status: 'Stopped' },
      ]);
    });

    test('a user list switched to Groups and back is read for the right tab each time', async () => {
      const { smc } = await loggedOn({ smc: { users: ['u1'], groups: ['g1', 'g2'] } });
      expect(await smc.listGroups()).toEqual(['g1', 'g2']);
      expect(await smc.listUsers()).toEqual(['u1']);
    });

    test('a list that is still filling is read until it is stable, not returned half loaded', async () => {
      const { fake, smc } = await loggedOn({ smc: { users: ['a'] } });
      await smc.openPlugin('User Manager');
      const table = smc.mainWindow.getByRole('Table');
      await table.resolve();
      // rows arrive over time while the list is being read
      const timers = ['b', 'c'].map((name, i) => setTimeout(() => {
        const tableEl = fake.smc.main?.find((e) => e.controlType === 'Table');
        if (tableEl) fake.desktop.attach(tableEl, { controlType: 'DataItem', name });
      }, 60 * (i + 1)));
      const users = await smc.listUsers();
      timers.forEach(clearTimeout);
      expect(users).toEqual(['a', 'b', 'c']);
    });
  });

  test.describe('Management Console and the Java Access Bridge', () => {
    test('without the Java Access Bridge the window is empty to UI Automation: the logon fails with what IS on the screen, and diagnoseJava names the symptom', async () => {
      const fake = startFakeDesktop({ smc: { javaAccessBridge: false }, environment: { accessBridgeDll: false } } as never);
      const smc = await SasManagementConsole.launch(fake.session({ timeoutMs: 400 }), { path: FAKE_SMC_PATH });
      const error = (await smc.logon(good, { profile }).catch((e: unknown) => e)) as Error;
      expect(error).toBeDefined();
      expect(error).not.toBeInstanceOf(LogonRejected);
      expect(error.message).toMatch(/controls \(none found - for a Java application check the Java Access Bridge/);
      expect(fake.smc.attempts).toHaveLength(0); // it never typed a password into anything
      const java = (await smc.diagnoseJava()) as { windows: Array<{ suspectedBridgeMissing: boolean; title: string }> };
      expect(java.windows).toHaveLength(1);
      expect(java.windows[0]).toMatchObject({ title: 'SAS Management Console', suspectedBridgeMissing: true });
    });

    test('with the bridge enabled the same window is not suspect', async () => {
      const fake = startFakeDesktop();
      const smc = await SasManagementConsole.launch(fake.session(), { path: FAKE_SMC_PATH });
      const java = (await smc.diagnoseJava()) as { windows: Array<{ suspectedBridgeMissing: boolean }> };
      expect(java.windows.every((w) => !w.suspectedBridgeMissing)).toBe(true);
    });
  });
}
registerGroup('managementConsole', (_add, hooks) => register_managementConsole(hooks));

// ===== tests/desktop/secrets.spec.ts =====
function register_secrets(hooks: GroupHooks): void {
  const test = makeTest('secrets', hooks) as unknown as TestShim;
  const PASSWORD = 'Tr0ub4dor&3-never-print';

  const demo = () =>
    startDemo((w, { desktop }) => {
      desktop.attach(w, { controlType: 'Edit', name: 'Password:', automationId: 'pwd', value: '', isPassword: true });
      desktop.attach(w, { controlType: 'Edit', name: 'Secret answer', value: '' }); // a name that looks secret, but a plain Edit
      desktop.attach(w, { controlType: 'Edit', name: 'Kennung', automationId: 'plainField', value: '', isPassword: true }); // a neutral name, but the control says IsPassword
      desktop.attach(w, { controlType: 'Edit', name: 'Comment', value: '' });
    });

  test.describe('what looks secret', () => {
    test('names that look like a secret, and names that do not', () => {
      for (const name of ['Password:', 'password', 'txtPassword', 'Passwort-ish passwd', 'PWD', 'Secret answer', 'API key', 'api_key', 'Access token', 'credentials', 'PIN', 'Passphrase']) {
        expect(looksSecret(name), name).toBe(true);
      }
      for (const name of ['User ID:', 'Comment', 'Spinner', 'Compass', 'Bypass', 'Passing grade', 'Pinned items', '', undefined]) {
        expect(looksSecret(name), String(name)).toBe(false);
      }
      expect(looksSecret('User', 'passwordField')).toBe(true); // any of the names given
    });

    test('redactCommand and describeCommand hide typed text, keys, values and arguments of a secret command - and only of those', () => {
      expect(redactCommand({ op: 'setText', ref: 'e1', text: PASSWORD, secret: true })).toMatchObject({ text: REDACTED });
      expect(redactCommand({ op: 'sendKeys', keys: PASSWORD, secret: true })).toMatchObject({ keys: REDACTED });
      expect(redactCommand({ op: 'com.set', handle: 'o1', path: 'P', value: PASSWORD, secret: true })).toMatchObject({ value: REDACTED });
      expect(redactCommand({ op: 'com.call', handle: 'o1', method: 'Login', args: ['u', PASSWORD], secret: true })).toMatchObject({ args: [REDACTED, REDACTED] });
      expect(redactCommand({ op: 'setText', ref: 'e1', text: 'visible' })).toMatchObject({ text: 'visible' });
      const secretCommands: DesktopCommand[] = [
        { op: 'setText', ref: 'e1', text: PASSWORD, secret: true },
        { op: 'sendKeys', keys: PASSWORD, secret: true },
        { op: 'com.call', handle: 'o1', method: 'Login', args: ['u', PASSWORD], secret: true },
      ];
      for (const command of secretCommands) {
        expect(describeCommand(command)).not.toContain(PASSWORD);
      }
      expect(describeCommand({ op: 'setText', ref: 'e1', text: 'visible' })).toContain('"visible"');
    });

    test('scrub removes given secrets from any text, but not short fragments that would mangle it', () => {
      expect(scrub(`login failed for password ${PASSWORD}!`, [PASSWORD])).toBe(`login failed for password ${REDACTED}!`);
      expect(scrub('ab', ['a'])).toBe('ab');
      expect(scrub('x', [undefined])).toBe('x');
    });
  });

  test.describe('typing into secret fields', () => {
    test('a field the control reports as IsPassword is secret whatever it is called: flagged for the bridge, absent from logs, journal and step details', async () => {
      const d = await demo();
      const captured = await captureLogs(() => d.app.window(/Demo/).getByAutomationId('plainField').fill(PASSWORD));
      expect(captured.error).toBeUndefined();
      const sent = d.desktop.calls.find((c) => c.op === 'setText');
      expect(sent).toMatchObject({ text: PASSWORD, secret: true }); // delivered, flagged
      const everything = [...captured.lines, JSON.stringify(d.session.journal)].join('\n');
      expect(everything).not.toContain(PASSWORD);
    });

    test('a field with a secret-looking name is secret even without IsPassword; fill({secret:true}) forces it', async () => {
      const d = await demo();
      const win = d.app.window(/Demo/);
      const captured = await captureLogs(async () => {
        await win.getByName('Secret answer').fill(PASSWORD);
        await win.getByName('Comment').fill(PASSWORD, { secret: true });
      });
      expect(captured.error).toBeUndefined();
      const flagged = d.desktop.calls.filter((c) => c.op === 'setText').map((c) => (c as { secret?: boolean }).secret);
      expect(flagged).toEqual([true, true]);
      expect([...captured.lines, JSON.stringify(d.session.journal)].join('\n')).not.toContain(PASSWORD);
    });

    test('an ordinary field is logged (so a test can be followed) and is not flagged', async () => {
      const d = await demo();
      const captured = await captureLogs(() => d.app.window(/Demo/).getByName('Comment').fill('visible text'));
      expect(captured.lines.join('\n')).toContain('visible text');
      expect(d.desktop.calls.find((c) => c.op === 'setText')).toMatchObject({ text: 'visible text', secret: false });
    });

    test('press() of a secret is masked too, and verify is never done for a secret (it would read the password back)', async () => {
      const d = await demo();
      const captured = await captureLogs(async () => {
        await d.app.window(/Demo/).getByAutomationId('plainField').press(PASSWORD, { secret: true });
        await d.app.window(/Demo/).getByAutomationId('plainField').fill(PASSWORD, { verify: true });
      });
      expect(captured.error).toBeUndefined();
      expect(d.desktop.calls.filter((c) => c.op === 'getText')).toHaveLength(0);
      expect([...captured.lines, JSON.stringify(d.session.journal)].join('\n')).not.toContain(PASSWORD);
    });

    test('a failure while typing a secret does not put it in the error or the log', async () => {
      const d = await demo();
      const real = d.desktop.request.bind(d.desktop);
      d.desktop.request = async (c) => {
        if (c.op === 'setText') throw new Error('the control rejected the text'); // a bridge error never echoes the text
        return real(c);
      };
      const captured = await captureLogs(() => d.app.window(/Demo/).getByAutomationId('plainField').fill(PASSWORD));
      const everything = [String((captured.error as Error).message), String((captured.error as Error).stack), ...captured.lines, JSON.stringify(d.session.journal)].join('\n');
      expect(everything).not.toContain(PASSWORD);
      expect(everything).toContain('the control rejected the text');
    });

    test('what a password field holds is never read: info, getText, text(), tree dumps and the inspect output are empty or absent', async () => {
      const d = await demo();
      const pwd = d.app.window(/Demo/).getByAutomationId('plainField');
      await pwd.fill(PASSWORD);
      expect((await pwd.info()).value).toBe('');
      expect(await pwd.text()).toBe('');
      const inspected = await inspectWindows(d.session, /Demo/);
      const shown = formatInspection(inspected);
      expect(shown).not.toContain(PASSWORD);
      expect(shown).toContain('PASSWORD FIELD - value never read');
      expect(JSON.stringify(inspected)).not.toContain(PASSWORD);
      // and a plain edit's value is not part of the dump either (only names, ids, types)
      await d.app.window(/Demo/).getByName('Comment').fill('visible text');
      expect(JSON.stringify(await inspectWindows(d.session, /Demo/))).not.toContain('visible text');
    });
  });
}
registerGroup('secrets', (_add, hooks) => register_secrets(hooks));

// ===== tests/desktop/waiting.spec.ts =====
function register_waiting(hooks: GroupHooks): void {
  const test = makeTest('waiting', hooks) as unknown as TestShim;
  // Auto-waiting: the stand-in delays the appearance and enabling of controls, makes the application busy, and rebuilds trees.

  test.describe('actions wait for the control (no sleeps in the test)', () => {
    test('a control that appears 250 ms late is clicked as soon as it is there - not before, not much after', async () => {
      const d = await startDemo((w, { desktop, log }) => desktop.attach(w, button('Late', log, { automationId: 'late', appearAfterMs: 250 })));
      const startedAt = Date.now();
      await d.app.window(/Demo/).getByName('Late').click();
      const took = Date.now() - startedAt;
      expect(d.log).toEqual(['invoked late']);
      expect(took).toBeGreaterThanOrEqual(240);
      expect(took).toBeLessThan(900);
    });

    test('waiting is polling, bounded: a control that never comes costs the timeout and one request per poll, not a flood', async () => {
      const d = await startDemo((w) => void w, { session: { timeoutMs: 300, pollMs: 50 } });
      const before = d.desktop.calls.length;
      const error = (await d.app.window(/Demo/).getByName('Never').click().catch((e: unknown) => e)) as Error;
      expect(error.message).toMatch(/no control matched/);
      const requests = d.desktop.calls.length - before;
      expect(requests).toBeLessThan(60); // ~6 polls x (windows + find ...) + diagnostics
    });

    test('a control that exists but is disabled is waited for until it is enabled; one that stays disabled says so', async () => {
      const d = await startDemo((w, { desktop, log }) => {
        desktop.attach(w, button('Soon', log, { automationId: 'soon', enableAfterMs: 250 }));
        desktop.attach(w, button('Never', log, { automationId: 'never', enabled: false }));
      }, { session: { timeoutMs: 700 } });
      const startedAt = Date.now();
      await d.app.window(/Demo/).getByName('Soon').click();
      expect(Date.now() - startedAt).toBeGreaterThanOrEqual(240);
      expect(d.log).toEqual(['invoked soon']);
      const error = (await d.app.window(/Demo/).getByName('Never').click().catch((e: unknown) => e)) as Error;
      expect(error.message).toMatch(/is on the screen but stayed disabled for \d+ms/);
      expect(d.log).toEqual(['invoked soon']);
    });

    test('an action waits for the application to be idle BEFORE acting, and again AFTER', async () => {
      const d = await startDemo((w, { desktop, log, process }) => {
        desktop.attach(w, {
          controlType: 'Button',
          name: 'Work',
          automationId: 'work',
          on: {
            invoke: () => {
              log.push(`invoked at ${Date.now()}`);
              desktop.busyFor(process, 250); // the click starts 250 ms of work
            },
          },
        });
      });
      d.desktop.busyFor(d.process, 200); // already busy when the step starts
      const startedAt = Date.now();
      await d.app.window(/Demo/).getByName('Work').click();
      const finishedAt = Date.now();
      const invokedAt = Number((d.log[0] as string).replace('invoked at ', ''));
      expect(invokedAt - startedAt).toBeGreaterThanOrEqual(190); // waited for the application before clicking
      expect(finishedAt - invokedAt).toBeGreaterThanOrEqual(240); // and for the work it started before returning
    });

    test('a hung application is an error naming the process, not a silent hang', async () => {
      const d = await startDemo((w, { desktop, log }) => desktop.attach(w, button('Go', log)), { session: { timeoutMs: 300 } });
      d.desktop.busyFor(d.process, 60_000);
      const error = (await d.app.window(/Demo/).getByName('Go').click().catch((e: unknown) => e)) as Error;
      expect(error.message).toMatch(new RegExp(`process ${d.process.pid}\\) did not become idle within 300ms`));
      expect(d.log).toEqual([]);
    });

    test('without the pid known to the bridge (no such process) the wait is skipped, and the control wait decides', async () => {
      const d = await startDemo((w, { desktop, log }) => desktop.attach(w, button('Go', log)));
      const real = d.desktop.request.bind(d.desktop);
      d.desktop.request = async (c) => (c.op === 'waitForIdle' ? Promise.reject(Object.assign(new Error('no message loop'), { code: 'ERROR' })) : real(c));
      await d.app.window(/Demo/).getByName('Go').click();
      expect(d.log).toEqual(['invoked Go']);
    });
  });

  test.describe('NOT_FOUND mid-transition is retried (bounded)', () => {
    test('a control whose handle goes stale twice (the application rebuilt its tree) is resolved again and the step succeeds once', async () => {
      const d = await startDemo((w, { desktop, log }) => desktop.attach(w, button('Go', log, { automationId: 'go' })));
      d.desktop.injectStale(2);
      await d.app.window(/Demo/).getByName('Go').click();
      expect(d.log).toEqual(['invoked go']); // clicked exactly once
      expect(d.desktop.calls.filter((c) => c.op === 'click')).toHaveLength(3); // two attempts that found the handle stale, one that worked
    });

    test('a control that keeps vanishing is an error after a bounded number of rounds - not an endless loop', async () => {
      const d = await startDemo((w, { desktop, log }) => desktop.attach(w, button('Go', log)), { session: { retryRounds: 3 } });
      d.desktop.injectStale(1000);
      const startedAt = Date.now();
      const error = (await d.app.window(/Demo/).getByName('Go').click().catch((e: unknown) => e)) as Error;
      expect(error.message).toMatch(/kept disappearing while it was being used \(3 attempts\)/);
      expect(d.desktop.calls.filter((c) => c.op === 'click')).toHaveLength(3);
      expect(d.log).toEqual([]);
      expect(Date.now() - startedAt).toBeLessThan(1500);
    });

    test('a window that closes under the step is not found any more: the error says what is on the screen instead of hanging', async () => {
      const d = await startDemo((w, { desktop, log }) => desktop.attach(w, button('Go', log)), { session: { timeoutMs: 300 } });
      const go = d.app.window(/Demo/).getByName('Go');
      expect(await go.exists()).toBe(true);
      d.desktop.dispose(d.window);
      const error = (await go.click().catch((e: unknown) => e)) as DesktopElementNotFoundError;
      expect(error).toBeInstanceOf(DesktopElementNotFoundError);
      expect(error.screen).toMatch(/no window of process/);
    });
  });

  test.describe('a locked desktop', () => {
    test('is SESSION_LOST at once - not retried, not waited for', async () => {
      const d = await startDemo((w, { desktop, log }) => desktop.attach(w, button('Go', log)));
      d.desktop.lock();
      const startedAt = Date.now();
      const error = (await d.app.window(/Demo/).getByName('Go').click().catch((e: unknown) => e)) as Error & { cause?: { code?: string } };
      expect(error.cause?.code ?? (error as unknown as { code?: string }).code).toBe('SESSION_LOST');
      expect(error.message).toMatch(/locked or the session is disconnected/);
      expect(Date.now() - startedAt).toBeLessThan(500);
      d.desktop.unlock();
      await d.app.window(/Demo/).getByName('Go').click();
      expect(d.log).toEqual(['invoked Go']);
    });
  });

  test('fill, select, expand, check and press wait for their control too, and check() twice is safe', async () => {
    const d = await startDemo((w, { desktop, log }) => {
      desktop.attach(w, { controlType: 'Edit', name: 'Name:', value: '', appearAfterMs: 120, on: { setValue: (_e, t) => void log.push(`typed ${t}`) } });
      desktop.attach(w, { controlType: 'CheckBox', name: 'Remember', toggle: 'Off', appearAfterMs: 120, on: { toggle: () => void log.push('toggled') } });
      desktop.attach(w, { controlType: 'TreeItem', name: 'Node', expand: 'Collapsed', selectable: true, appearAfterMs: 120, on: { select: () => void log.push('selected'), expand: () => void log.push('expanded') } });
      w.on.keys = (_el, keys) => void log.push(`keys ${keys}`);
    });
    const win = d.app.window(/Demo/);
    await win.getByName('Name:').fill('hello', { verify: true });
    await win.getByName('Remember').check();
    await win.getByName('Remember').check(); // already on: nothing happens
    await win.getByName('Node').select();
    await win.getByName('Node').expand();
    await win.getByName('Node').expand(); // already expanded
    await win.press('{ENTER}');
    expect(d.log).toEqual(['typed hello', 'toggled', 'selected', 'expanded', 'keys {ENTER}']);
    expect(await win.getByName('Remember').isChecked()).toBe(true);
    await win.getByName('Remember').uncheck();
    expect(await win.getByName('Remember').isChecked()).toBe(false);
    await expect(win.getByName('Name:').fill('x', { verify: true })).resolves.toBeUndefined();
  });

  test('fill with verify fails when the control kept something else', async () => {
    const d = await startDemo((w, { desktop }) => {
      const edit = desktop.attach(w, { controlType: 'Edit', name: 'Code:', value: '' });
      edit.on.setValue = (el) => {
        el.value = 'TRUNCATED'; // the application rewrites what was typed
      };
    });
    await expect(d.app.window(/Demo/).getByName('Code:').fill('abcdef', { verify: true })).rejects.toThrow(/did not keep the value: it holds "TRUNCATED" after typing "abcdef"/);
  });
}
registerGroup('waiting', (_add, hooks) => register_waiting(hooks));
