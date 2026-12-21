import { createBdd } from 'playwright-bdd';
import type { EnvironmentInfo } from '../../../src/desktop';
import { test } from './fixtures';

// Desktop conformance against the REAL machine (converted from tests/real/conformance.spec.ts, Category A).
// These steps run in the bdd-real project on this folder's own `test`, whose automatic realOptIn fixture
// SKIPS every scenario unless SAS_REAL_TESTS is set (or the stand-in desktop is in use) - exactly the
// opt-in the old spec applied with realTestsSkipReason + test.skip before its tests.
const { Then } = createBdd(test);

function check(condition: boolean, message: string): void {
  if (!condition) throw new Error(message);
}

Then('the bridge ping answers with a bridge name and a positive version', async ({ desktopSession }) => {
  const ping = await desktopSession.ping();
  check(Boolean(ping.bridge), 'the bridge ping should name the bridge');
  check(ping.version > 0, `the bridge version should be greater than 0, got ${ping.version}`);
});

Then('the desktop environment is interactive, accessible and UI Automation works, with a non-empty COM allow-list', async ({ desktopSession }) => {
  const info = (await desktopSession.send({ op: 'environment' })) as EnvironmentInfo;
  check(info.userInteractive === true, 'a logged-in interactive session');
  check(info.desktopAccessible === true, 'the workstation is unlocked / the RDP session is connected');
  check(info.uiaAvailable === true, 'UI Automation works');
  check(info.allowedProgIds.length > 0, 'the COM allow-list leaves something creatable');
});

Then('the Enterprise Guide COM class can be created and answers with a version', async ({ egCom }) => {
  check(/^SASEGObjectModel\.Application\./.test(egCom.progId), `the EG COM progId should be SASEGObjectModel.Application.*, got ${egCom.progId}`);
  check((await egCom.version()) !== '', 'the EG COM class should answer with a version');
});
