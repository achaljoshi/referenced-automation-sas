import { expect } from '@playwright/test';
import type { BddSteps } from '@automation/referenced-automation-ui';
import type { DesktopStepFixtures } from '../../../src/bdd';
import type { RecordedStep } from '../../bdd/stepRig';

// The steps a GENERATED feature uses next to the shipped vocabulary: the EG importer's three project steps and the
// recorder converter's dialog step. They are not part of the vocabulary (they belong to the generators' output, not to
// the desktop layer), so they live here, with the tests that run generated features; a consumer running such a feature
// registers the same steps in its own step files (ui-api's registerSasSteps does). The implementations are the ones the
// consumer wiring uses.

const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function registerGeneratedSteps({ Given, When, Then }: BddSteps): void {
  // Say once what to do about a dialog that may appear in front of any step, instead of `if (dialog exists)` everywhere.
  Given('Enterprise Guide closes the {string} dialog whenever one appears', async ({ desktopScenario, vars }: DesktopStepFixtures, title: string) => {
    const wanted = vars.interpolate(title);
    desktopScenario.requireEgUi().app.onDialog(new RegExp(escapeRegExp(wanted), 'i'), (dialog) => dialog.getByRole('Button', { name: 'Close' }).click(), { name: wanted.toLowerCase() });
  });

  When('I save the project', async ({ desktopScenario }: DesktopStepFixtures) => {
    await desktopScenario.requireEgCom().saveProject();
  });

  When('I close the project', async ({ desktopScenario }: DesktopStepFixtures) => {
    await desktopScenario.requireEgCom().closeProject();
  });

  Then('the run reported at least one program', async ({ desktopScenario }: DesktopStepFixtures) => {
    expect(desktopScenario.statuses.size).toBeGreaterThan(0);
  });
}

/** The generated-feature steps, recorded the way the step rig records the vocabulary. */
export function recordGeneratedSteps(): RecordedStep[] {
  const steps: RecordedStep[] = [];
  const make = (keyword: RecordedStep['keyword']) => (pattern: string | RegExp, implementation: RecordedStep['implementation']) => void steps.push({ keyword, pattern: String(pattern), implementation });
  registerGeneratedSteps({ Given: make('Given'), When: make('When'), Then: make('Then') } as unknown as BddSteps);
  return steps;
}
