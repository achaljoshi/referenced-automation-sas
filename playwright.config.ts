import { devices } from '@playwright/test';
import { createPlaywrightConfig, loadEnv } from '@automation/referenced-automation-utils';
import { defineBddConfig } from 'playwright-bdd';
import { initRunContext } from './src/core';
import { desktopWorkerPlan } from './src/fixtures/parallelism';

// Every repo in the family runs Playwright the same way, defined once in utils - see createPlaywrightConfig's doc comment for every
// env var it reads (BROWSER, HEADLESS, WORKERS, RETRIES, TEST_TIMEOUT_MS ... all optional). This repo has no browser tests: the
// browser is only started by a test that asks for `page`.

// One run = one id. The id names the test namespace (AUTO_<id>_...), the audit file and the evidence folder; it is exported as
// SAS_RUN_ID so every Playwright worker of this run shares it. An id already in SAS_RUN_ID (a CI pipeline number) is kept.
initRunContext();

// This repo is BDD-only (see docs/BDD_CONVERSION.md): every test is a Gherkin scenario - there is no plain-spec project.
// Gherkin features: `bddgen` turns the features and their step definitions into runnable tests in .features-gen/ (the npm scripts run
// it first). Each folder is its own project, because the worker options that make a scenario what it is cannot change inside one:
//   bdd             features/*.feature + features/generated/*.feature   the built-in stand-in desktop (the sample features, the four
//                   worked examples, the framework-internal and compliance features and the recorder-generated features)
//   bdd-production  features/production         the stand-in declared as a PRODUCTION environment: read-only by construction
//   bdd-real        features/real               the REAL programs, or the stand-in with SAS_DESKTOP_SIMULATOR=true; opt-in (SAS_REAL_TESTS)
// `--project=bdd` runs only the first. They share the step vocabulary: src/bdd (shipped) and features/support (this repository's own).
const bddTestDir = defineBddConfig({
  features: ['features/*.feature', 'features/generated/*.feature'],
  steps: 'features/steps/*.ts',
  outputDir: '.features-gen/bdd',
});
const bddProductionTestDir = defineBddConfig({
  features: 'features/production/*.feature',
  steps: 'features/production/steps/*.ts',
  outputDir: '.features-gen/production',
});
const bddRealTestDir = defineBddConfig({
  features: 'features/real/*.feature',
  steps: 'features/real/steps/*.ts',
  outputDir: '.features-gen/real',
});

// ---- Parallelism: the SAS programs are driven through ONE desktop ----
// Where a real desktop can be reached (Windows or SAS_DESKTOP_TRANSPORT=remote, and SAS_DESKTOP_SIMULATOR is not on) the run gets one
// worker and no fully-parallel files, whatever WORKERS says: two workers would type into the same windows. With the stand-in desktop
// every worker has its own and parallelism is honoured. The `desktopHost` fixture independently refuses a real desktop with more than
// one worker, so `--workers=4` on the command line fails loudly instead of corrupting a run.
// (The npm scripts that only use the stand-in - test:bdd, try:simulator - pass --workers themselves.)
const plan = desktopWorkerPlan(loadEnv({ dir: __dirname }));
if (plan.ignored && process.env.TEST_WORKER_INDEX === undefined) console.warn(plan.ignored);

export default createPlaywrightConfig({
  dir: __dirname,
  name: '@automation/referenced-automation-sas',
  testTimeoutMs: 60_000,
  overrides: {
    ...(plan.oneWorker ? { workers: 1, fullyParallel: false } : {}),
    // Replace the factory's browser projects with the three BDD projects: they are the only projects (BDD-only repo),
    // running on desktop Chromium - the same `use` they inherited from the factory's chromium project before.
    projects: [
      { name: 'bdd', testDir: bddTestDir, use: { ...devices['Desktop Chrome'] } },
      { name: 'bdd-production', testDir: bddProductionTestDir, use: { ...devices['Desktop Chrome'] } },
      { name: 'bdd-real', testDir: bddRealTestDir, use: { ...devices['Desktop Chrome'] } },
    ],
  },
});
