import { expect } from '@playwright/test';
import { createBdd } from 'playwright-bdd';
import { recorderChecks } from '../../tests/recorder/support/checks/registry';
import { installRecorderExtras } from '../../tests/recorder/support/extras';
import type { FakeSasDesktop } from '../../src/desktop';
import { test } from './fixtures';

// The recorder's own checks (the former plain specs of tests/recorder) as BDD scenarios: each check registers itself in
// `recorderChecks` under `<module>#<n>` (tests/recorder/support/checks), and the scenarios of features/recorder.feature,
// features/recorder-converter.feature and features/generated-guard.feature run one check each. Importing the check modules
// is what registers them.
import '../../tests/recorder/support/checks/bridgeRecorder.checks';
import '../../tests/recorder/support/checks/coalesce.checks';
import '../../tests/recorder/support/checks/fakeRecording.checks';
import '../../tests/recorder/support/checks/format.checks';
import '../../tests/recorder/support/checks/locators.checks';
import '../../tests/recorder/support/checks/recorder.checks';
import '../../tests/recorder/support/checks/secrets.checks';
import '../../tests/recorder/support/checks/cli.checks';
import '../../tests/recorder/support/checks/converter.checks';
import '../../tests/recorder/support/checks/egImport.checks';
import '../../tests/recorder/support/checks/guard.checks';

const { Given, When, Then, Before } = createBdd(test);

// The committed generated features were recorded against a stand-in with the recorder's extras (a "New User..." dialog in the
// fake Management Console, a "Tip of the Day" dialog in the fake Enterprise Guide: tests/recorder/support/extras.ts). Scenarios
// tagged @generated get the same stand-in, so the features run exactly as they were recorded.
const extrasInstalled = new WeakSet<FakeSasDesktop>();
Before({ tags: '@generated' }, async ({ fakeDesktop }: { fakeDesktop: FakeSasDesktop | undefined }) => {
  if (fakeDesktop && !extrasInstalled.has(fakeDesktop)) {
    extrasInstalled.add(fakeDesktop);
    installRecorderExtras(fakeDesktop);
  }
});

Given('the recorder check {string} is known', async ({ vars }, id: string) => {
  expect(recorderChecks.has(id), `the recorder check "${id}" is registered`).toBe(true);
  vars.set('recorderCheck', id);
  vars.set('recorderCheckError', '');
});

When('I run the recorder check', async ({ vars }) => {
  const check = recorderChecks.get(vars.require('recorderCheck'));
  if (!check) throw new Error('no recorder check was chosen: start with `Given the recorder check "..." is known`');
  try {
    await check.run();
  } catch (error) {
    vars.set('recorderCheckError', error instanceof Error ? `${error.message}` : String(error));
  }
});

Then('the recorder check passes', async ({ vars }) => {
  expect(vars.get('recorderCheckError'), 'the recorder check must not fail').toBe('');
});
