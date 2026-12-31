import * as fs from 'node:fs';
import * as path from 'node:path';
import { expect, test } from '@playwright/test';
import { parseRecording, serializeRecording } from '../../src/recorder';
import { GENERATED, generate, recordExample, repoRoot } from './support/examples';

// The drift guard (Category D: its subject is the committed artefacts themselves). The committed example recordings are
// exactly what the recorder produces from the scripted sessions, and the committed features under tests/recorder/generated
// are exactly what the converter produces from those recordings today - a change to either side shows up here as a diff to
// commit. That the generated features RUN is proven by the consumer scenarios in ui-api (features/sas, including the
// authored smc-create-user scenario), not by a harness in here; the recorded flows also run in this repo as the frozen
// generated specs under tests/desktop-generated.
//
//   SAS_UPDATE_EXAMPLES=1   rewrites the committed files from today's code

const update = process.env.SAS_UPDATE_EXAMPLES === '1';
const examples = path.join(repoRoot, 'examples');
const generated = path.join(repoRoot, 'tests', 'recorder', 'generated');

function check(file: string, expected: string): void {
  if (update) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, expected);
    return;
  }
  expect(fs.existsSync(file), `${path.relative(repoRoot, file)} is missing: run with SAS_UPDATE_EXAMPLES=1`).toBe(true);
  expect(fs.readFileSync(file, 'utf8'), `${path.relative(repoRoot, file)} differs from what today's code produces (SAS_UPDATE_EXAMPLES=1 rewrites it)`).toBe(expected);
}

test.describe('the committed examples', () => {
  if (update) test.describe.configure({ mode: 'serial' });
  for (const which of ['smc', 'eg'] as const) {
    test(`examples/${which === 'smc' ? 'smc_create_user' : 'eg_run_project'}.sasrec.json is what the recorder produces from the scripted session`, async () => {
      const recording = await recordExample(which);
      const file = path.join(examples, `${which === 'smc' ? 'smc_create_user' : 'eg_run_project'}.sasrec.json`);
      check(file, serializeRecording(recording));
      // and it reads back as a valid recording
      if (!update) expect(parseRecording(fs.readFileSync(file, 'utf8'), file).events.length).toBeGreaterThan(5);
    });
  }

  for (const entry of GENERATED) {
    test(`tests/recorder/generated/${entry.id}.feature is what the converter produces today from the committed recording`, async () => {
      const recording = parseRecording(fs.readFileSync(path.join(examples, `${entry.recording === 'smc' ? 'smc_create_user' : 'eg_run_project'}.sasrec.json`), 'utf8'));
      const result = generate(entry, recording);
      check(path.join(generated, `${entry.id}.feature`), result.feature);
      expect(result.todos, 'the committed examples have nothing left for a human').toBe(0);
    });
  }

  test('the data example is a Scenario Outline whose Examples row holds the recorded values', async () => {
    const recording = parseRecording(fs.readFileSync(path.join(examples, 'eg_run_project.sasrec.json'), 'utf8'));
    const entry = GENERATED.find((e) => e.id === 'eg_run_project_data') as (typeof GENERATED)[number];
    const result = generate(entry, recording);
    expect(result.feature).toContain('Scenario Outline: Recorded eg_run_project_data');
    expect(result.data?.columns).toEqual(['fileName', 'mainFlowItem']);
    expect(result.data?.rows).toEqual([{ fileName: 'C:\\Projects\\Sales.egp', mainFlowItem: 'Summary' }]);
  });

  test('no committed generated feature has a sleep or a fixed wait', async () => {
    for (const entry of GENERATED) {
      const text = fs.readFileSync(path.join(generated, `${entry.id}.feature`), 'utf8');
      expect(text, entry.id).not.toMatch(/waitForTimeout|networkidle|Thread\.Sleep|Start-Sleep/);
    }
  });
});
