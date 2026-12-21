import * as path from 'node:path';
import { defineConfig, devices } from '@playwright/test';
import { initRunContext } from '../../src/core';

/**
 * The config for the NESTED runs of the fixture-behaviour scenarios (features/steps/internal-fixtures.ts).
 *
 * The specs those scenarios run were plain specs under tests/fixtures and ran under the repository's old
 * default (chromium) project. This repo is BDD-only now - playwright.config.ts defines only the three BDD
 * projects - so the nested runs use this dedicated config instead: one plain project over tests/fixtures,
 * the same 60 s test timeout the repository config sets, and its own output folder so a nested run never
 * touches the outer run's test-results. The run context is initialised exactly as the main config does it;
 * SAS_RUN_ID is inherited from the outer run's environment, so the nested run shares the outer run's id.
 */
initRunContext();

export default defineConfig({
  testDir: path.join(__dirname, '..', 'fixtures'),
  outputDir: path.join(__dirname, '..', '..', 'test-results', 'nested-fixtures'),
  timeout: 60_000,
  fullyParallel: true,
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});
