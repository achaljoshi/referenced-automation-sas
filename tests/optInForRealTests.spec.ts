import { spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { expect, test } from '@playwright/test';
import { REAL_TESTS_OPT_IN, realTestsSkipReason } from './support/realOptIn';

test.describe('the tests of the real SAS programs are opt-in', () => {
  test('without the opt-in and without the stand-in they are skipped, and the reason says how to run them', () => {
    for (const realTests of [undefined, '', 'false', '0', 'no']) expect(realTestsSkipReason({ realTests, simulated: false }), String(realTests)).toBe(REAL_TESTS_OPT_IN);
    expect(REAL_TESTS_OPT_IN).toContain('npm run test:conformance');
  });

  test('SAS_REAL_TESTS=true (1, yes) runs them; so does the stand-in desktop, which is how the pipeline checks the tests themselves', () => {
    for (const realTests of ['true', 'TRUE', '1', 'yes', ' true ']) expect(realTestsSkipReason({ realTests, simulated: false }), realTests).toBeUndefined();
    expect(realTestsSkipReason({ realTests: undefined, simulated: true })).toBeUndefined();
  });

  test('every spec file under tests/real asks the opt-in first: a new file cannot log on to SAS by accident', () => {
    const dir = path.join(__dirname, 'real');
    const specs = fs.readdirSync(dir).filter((f) => f.endsWith('.spec.ts'));
    expect(specs.length).toBeGreaterThan(0);
    for (const file of specs) {
      const text = fs.readFileSync(path.join(dir, file), 'utf8');
      expect(text, `${file} must call realTestsSkipReason and test.skip before its tests`).toMatch(/realTestsSkipReason\([^)]*\)[\s\S]*test\.skip\(skipReason !== undefined/);
    }
  });

  test('the real-programme scenarios are not in this repo any more: they live in ui-api behind the same opt-in, and nothing here can run a feature', () => {
    const root = path.join(__dirname, '..');
    // the smoke and sample scenarios moved to ui-api (features/sas/real) in the feature relocation; what stays here is the
    // conformance spec above. This repo is a utility repo: no playwright-bdd wiring, and the only .feature files in it are
    // the converter's committed artefacts and the documentation examples - nothing a runner here executes.
    const config = fs.readFileSync(path.join(root, 'playwright.config.ts'), 'utf8');
    expect(config).not.toContain('defineBddConfig');
    expect(config).not.toContain('playwright-bdd');
    const featureFiles: string[] = [];
    const walk = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (entry.name === 'node_modules' || entry.name === 'dist' || entry.name === '.git' || entry.name === 'test-results') continue;
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (entry.name.endsWith('.feature')) featureFiles.push(path.relative(root, full));
      }
    };
    walk(root);
    expect(featureFiles.length).toBeGreaterThan(0);
    for (const file of featureFiles) expect(file.startsWith(path.join('tests', 'recorder', 'generated')) || file.startsWith('examples'), `${file} is a .feature file outside the converter artefacts and the documentation examples`).toBe(true);
  });

  test('the npm scripts that run them go through the launcher that sets SAS_REAL_TESTS, the same way on every shell', () => {
    const scripts = (JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8')) as { scripts: Record<string, string> }).scripts;
    expect(scripts['test:conformance']).toBe('node scripts/run-real.js @real-conformance');
    const launcher = fs.readFileSync(path.join(__dirname, '..', 'scripts', 'run-real.js'), 'utf8');
    expect(launcher).toContain("SAS_REAL_TESTS: 'true'");
    expect(launcher).not.toMatch(/shell:\s*true/);
  });

  test('the launcher refuses anything but the conformance tag, with the usage', () => {
    const run = spawnSync(process.execPath, [path.join(__dirname, '..', 'scripts', 'run-real.js'), '@something-else'], { encoding: 'utf8' });
    expect(run.status).toBe(2);
    expect(run.stderr).toContain('usage: node scripts/run-real.js @real-conformance');
  });
});
