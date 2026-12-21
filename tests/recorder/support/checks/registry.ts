/**
 * The registry the recorder BDD scenarios run: every former plain spec of tests/recorder registers its tests here, under
 * `<module>#<n>` in registration order, with the describe path and title it had as a spec. features/recorder.feature,
 * features/recorder-converter.feature and features/generated-guard.feature name one check per scenario, and
 * features/steps/internal-recorder.ts runs it. The check bodies are the spec bodies, unchanged except where the converter's
 * output changed shape (specs -> features: converter.checks.ts, egImport.checks.ts, cli.checks.ts).
 */
export interface RecorderCheck {
  id: string;
  title: string;
  run: () => unknown;
}

export const recorderChecks = new Map<string, RecorderCheck>();

type CheckFn = () => unknown;

/** A drop-in replacement for the `test` of a plain spec: registers instead of scheduling. */
export interface CheckTest {
  (title: string, fn: CheckFn): void;
  describe: ((title: string, fn: () => void) => void) & { configure: (options: unknown) => void };
}

export function createCheckTest(module: string): CheckTest {
  let counter = 0;
  const describes: string[] = [];
  const test = ((title: string, fn: CheckFn) => {
    counter += 1;
    const id = `${module}#${counter}`;
    recorderChecks.set(id, { id, title: [...describes, title].join(' > '), run: fn });
  }) as CheckTest;
  test.describe = Object.assign(
    (title: string, fn: () => void) => {
      describes.push(title);
      try {
        fn();
      } finally {
        describes.pop();
      }
    },
    { configure: (_options: unknown) => undefined },
  );
  return test;
}
