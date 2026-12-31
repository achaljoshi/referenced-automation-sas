#!/usr/bin/env node
'use strict';
/**
 * Runs the checks of the REAL SAS programs on purpose: `node scripts/run-real.js @real-conformance`.
 *
 * They are skipped in every other run (see tests/support/realOptIn.ts), so `npm test` never opens the real programs or types a login.
 * This launcher sets SAS_REAL_TESTS=true for the one Playwright run it starts - the same on Windows, macOS and Linux (no `set X=1 &&`
 * or `X=1 command` syntax, which differ between shells) - and starts Playwright by its own entry point with an argument array, no shell.
 *
 *   node scripts/run-real.js @real-conformance [more playwright arguments]    the checks that need no login (tests/real/conformance.spec.ts)
 *
 * The opt-in smoke and sample SCENARIOS of the real programs are Gherkin and live with the consumer now (ui-api,
 * features/sas/real): there they run with `npm run test:sas-real-smoke` and `npm run test:sas-real-samples`.
 */
const { spawnSync } = require('node:child_process');

/** The tags the launcher takes; the checks are in tests/real. */
const TAGS = ['@real-conformance'];
const [tag, ...rest] = process.argv.slice(2);
if (!TAGS.includes(tag)) {
  process.stderr.write(`usage: node scripts/run-real.js ${TAGS.join(' | ')} [playwright arguments]\n`);
  process.exit(2);
}
const env = { ...process.env, SAS_REAL_TESTS: 'true' };

const playwright = require.resolve('@playwright/test/cli');
const run = spawnSync(process.execPath, [playwright, 'test', '--grep', tag, ...rest], { stdio: 'inherit', env });
if (run.error) {
  process.stderr.write(`could not start Playwright: ${run.error.message}\n`);
  process.exit(1);
}
process.exit(run.status ?? 1);
