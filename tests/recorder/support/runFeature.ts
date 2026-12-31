import { CucumberExpression, ParameterTypeRegistry } from '@cucumber/cucumber-expressions';
import { recordSteps, type StepRig } from '../../bdd/stepRig';
import { recordGeneratedSteps } from './generatedSteps';

// Runs a feature's steps against the step rig: every step line is matched to exactly one registered step (the shipped
// vocabulary plus the importer's own three steps) and the step's implementation is called with the rig's fixtures - the
// same thing a consumer's playwright-bdd runner does with the real fixtures. This is how a spec runs a generated feature
// now that the importer emits features instead of spec code.

const registry = new ParameterTypeRegistry();

export async function runFeatureSteps(rig: StepRig, feature: string): Promise<void> {
  const all = [...recordSteps(), ...recordGeneratedSteps()];
  for (const line of feature.split('\n')) {
    const stepLine = /^\s*(?:Given|When|Then|And|But)\s+(.*\S)\s*$/.exec(line);
    if (!stepLine) continue;
    const text = stepLine[1] as string;
    const hits = all
      .map((step) => ({ step, match: new CucumberExpression(step.pattern, registry).match(text) }))
      .filter((hit) => hit.match !== null);
    if (hits.length !== 1) throw new Error(`the step "${text}" matches ${hits.length} registered steps`);
    const hit = hits[0] as NonNullable<(typeof hits)[number]>;
    const args = (hit.match ?? []).map((arg) => arg.getValue(undefined));
    await hit.step.implementation(rig.fixtures() as unknown as Record<string, unknown>, ...args);
  }
}
