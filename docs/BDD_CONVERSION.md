# BDD conversion traceability — referenced-automation-sas

Phase 0 (2026-12-20), branch `muse/bdd-only`. One row per plain `*.spec.ts` under `tests/` at the Phase 0 baseline.

## Phase 2b outcome (2026-12-21) — ALL 74 ROWS DONE

Every spec below was converted, regenerated or re-pointed as recorded here; **zero plain `*.spec.ts` remain under `tests/`** (only `tests/support/**` and other support code), and `playwright.config.ts` defines only the three BDD projects (`bdd`, `bdd-production`, `bdd-real`). Baseline (finished `test:ci` run, stand-in desktop/fakes on Linux, `bdd-real` skipping without `SAS_REAL_TESTS`): **898 passed / 2 failed / 14 skipped of 914** — the 2 failures were `tests/desktop/endToEnd.spec.ts:14` (stand-in 8 s startup budget exceeded under load) and `tests/process/processDriver.spec.ts:254` (Node's own spawn error object carries the arguments on this VM's Node version, so the "never carries the arguments" assertion fails; environment-dependent, not a code defect). Converted suite: see the final verification numbers in the phase report; the processDriver failure carries over faithfully as the one known-red scenario, and the endToEnd scenarios pass at low load (all five are load-sensitive against the same unchanged 8 s budget).

Per-group outcomes (tests → scenarios):

- **Core + process** (`features/steps/internal-core.ts`, hooks scoped `@internal-core`): audit 8→8, cleanup 13→13, runContext 11→11 → `run-lifecycle.feature` (32); credentials 12→12, environments 20→20, logonGuard 20→20, platform 7→5 (one scenario asserts all three OS branches), safetyPolicy 24→24 → `policy-and-safety.feature` (81); health 12→12 → `preflight.feature`; batchToolRunner 18→18, processDriver 41→41 → `process-driver.feature` (59). Total 185→184. One inexpressible assertion: run-lifecycle's correlation-id scenario cannot assert "`getCorrelationId()` is undefined outside a test" (a scenario always runs inside a test) — marked with a `# TODO(converter)` comment in the feature; the in-scope behaviour is asserted.
- **Desktop** (`features/steps/internal-desktop.ts`): 215 tests → 215 scenarios, 1:1, no skips — assertions 12, com 10, config 9, protocol 8, remoteTransport 12, transport 17, endToEnd 5 → `desktop-bridge.feature` (61) and siblings; dialogs 14; enterpriseGuideCom 15 + enterpriseGuideUi 15; evidence 4; guard 8 → `desktop-guard.feature` (deviation: traceability said extend policy-and-safety, which is core-owned); hygiene 5; inspect 23; locator 14; managementConsole 23 (headline flows NOT skipped — none verified as fully covered by the example features); secrets 9; waiting 12.
- **Fixtures** (`features/steps/internal-fixtures.ts`): 116 tests → 93 scenarios (`fixture-behaviour.feature` 83 + `preflight-fixtures.feature` 10). Compressions are nested-run groupings: the original spec bodies execute inside nested runs (via `tests/support/nested-fixtures.config.ts`, a dedicated config created because the repo config no longer has the plain `chromium` project the nested runner originally used) and the scenario asserts each nested test's status and the exact count.
- **Recorder + converters** (`features/steps/internal-recorder.ts`, checks registry in `tests/recorder/support/checks/`): bridgeRecorder 17, coalesce 30, fakeRecording 18, format 11, locators 10, recorder 11, secrets 35 → `recorder.feature` (132); cli 14, converter 49→44, egImport 23→20 → `recorder-converter.feature` (78). Converter deltas, nothing silently dropped: the old spec-shape cluster (CONSTANTS/LOCATORS/page-objects/import shapes) collapses because a feature has none of those artefacts; `--data` + `--inline` now combines (the old "cannot be combined" check is inverted by design); one check (a missing CSV column fails by name) has no feature-mode equivalent because data mode has no CSV. **Coverage gap, named:** egImport's last describe (4 tests that ran the *generated spec* against the stand-in EG object model) was not re-expressed as scenarios — its driver-behaviour substance (progid resolution and the not-registered message, profile activation, open/run/save/quit through the object model, flow-by-name, program error statuses, unknown project/profile errors, quit idempotence) is covered by the converted enterpriseGuideCom tests in `enterprise-guide.feature`; the generated-spec `finally`-quit and the `--fail-on-warnings` status filter were properties of the generated code's shape and are gone by design (the importer's per-program assertion gap is a counted `# TODO(converter)` in its output); and the importer's "imported feature runs green" property was proven once in Phase 2b (§5a below) but is not standing coverage, because a committed imported feature cannot run in the default suite without lifting the namespace policy for the whole run.
- **Compliance + self-referential + real** (`features/steps/compliance.ts`, `features/steps/nested.ts` + `tests/support/runPlaywright.ts`): vocabulary 8→8, bridgeHash 10→11, bridgeScript 10→10, envDocs 44→44, optInForRealTests 6→6, portability 3→3 (its `src/` scan kept), recorder/docs 7→7, recorder/envDocs 9→9, scripts 7→7 → `framework-compliance.feature` (105 scenarios); bdd/steps 22→22 → `step-vocabulary.feature` via the nested-run harness; real/conformance 3→3 → `features/real/conformance.feature` (bdd-real, still opt-in, 3 skipped without `SAS_REAL_TESTS`).

**Borderline verdicts (decided on full reads):** `tests/desktop/endToEnd.spec.ts` — **B** (5 hand-written end-to-end tests against the fake/stand-in line-protocol transports; no recorder/converter output). `tests/recorder/examples.spec.ts` — **D** (its subject is the committed artefacts themselves — the recordings and the generated output, byte-for-byte — re-expressed as the drift-guard scenarios in `features/generated-guard.feature`, 7 scenarios; `tests/recorder/generated.spec.ts`'s guard role folds into the same file). `tests/desktop/bridgeScript.spec.ts` — **C confirmed** (the SUT is the shipped `bridge/sas-desktop-bridge.ps1` artifact; all checks are static text checks of it). `tests/desktop/hygiene.spec.ts` — **B confirmed** (runtime file-ownership behaviour, not a static artifact check). `tests/desktop/protocol.spec.ts` — **B confirmed** (the TS↔PowerShell drift it guards is runtime-visible protocol behaviour). `tests/fixtures/sample.spec.ts` — **B confirmed** (it tests `sampleProjectPath`/`sampleProgramName`/`sampleProject`/`registerSampleProject` from `src/fixtures/sample.ts`).

**Converters (§5a):** `src/recorder/generator.ts` and `src/recorder/egScript.ts` now emit `.feature` files in the existing step vocabulary; constructs with no step equivalent become counted `# TODO(converter)` comments quoting the original (doubleClick/rightClick, toggle, collapse, class-and-position-only or ambiguous locators, Win-key chords, non-EG/non-Close dialogs, regex `--expect-window`); the EG importer emits `Then the run reported at least one program` plus a counted TODO for the per-program check. Proof: the committed recordings `examples/eg_run_project.sasrec.json` and `examples/smc_create_user.sasrec.json` convert with **TODO count 0** and the regenerated features (`features/generated/eg_run_project.feature`, `eg_run_project_data.feature`, `smc_create_user.feature`) run green on the stand-in desktop; the committed schedule script was likewise imported and its feature ran green (with the documented `SAS_ALLOW_OUTSIDE_NAMESPACE` opt-in for that run only). Data mode is a Scenario Outline + Examples.

**Gate re-base:** `test:ci` min-executed 600 → **840**, and `test:bdd` 23 → **840** (both scripts now run the same BDD-only suite). Derivation: 875 tests listed, 13 skipped (all bdd-real opt-in), 1 known-red failure → 861 executed in a clean run; 840 ≈ 97.6% of that, following sap's precedent (gate 500 vs 512 executed).

**Integration fixes made by the coordinator after the group conversions:** the bdd project's features glob now includes `features/generated/*.feature`; the factory's plain browser project is replaced by the three BDD projects via `overrides.projects`; the compliance guard's generated-output scan was re-pointed from `tests/desktop-generated` to `features/generated`; the core group's env-clearing hooks were scoped to `@internal-core` (unscoped, they deleted the fixture-published `SAS_*` values for every other feature — the generated features' `{{env:SAS_*_PROFILE}}` steps failed until this was scoped); docs (`RECORD_AND_PLAY.md`, `README.md`, `CONTRIBUTING.md`, `docs/ARCHITECTURE.md`, `docs/SECURITY.md`, `docs/WINDOWS_FIRST_RUN.md`) rewritten for feature output, with the compliance needles updated in the same change and all Windows NOT VERIFIED statements left intact.
Categories per BDD_ONLY_CONVERSION_PLAN §2: A convert · B convert via internal steps · C meta/guard · D regenerate · E merge/delete (candidate — only after the line-by-line coverage check in that repo's phase).
`UNCERTAIN` in a row means the classification or approach genuinely needs a decision in that repo's phase — it is not a guess dressed up as a fact.

**Inventory: 74 plain specs, 13 existing feature files.** Category totals: A=1, B=59, C=9, D=5, E=0.

Existing features: `features/eg-com-run-project.feature`, `features/eg-ui-run-program.feature`, `features/example_01_management_console.feature`, `features/example_02_enterprise_guide_com.feature`, `features/example_03_enterprise_guide_screens.feature`, `features/example_04_safety_policy.feature`, `features/production/production.feature`, `features/real/sample_01_command_line.feature`, `features/real/sample_02_management_console.feature`, `features/real/sample_03_enterprise_guide.feature`, `features/real/smoke.feature`, `features/smc-logon-safety.feature`, `features/smc-user-manager.feature`

| Spec | Cat | Existing feature coverage | Target feature / steps | Disposition |
|---|---|---|---|---|
| `tests/bdd/steps.spec.ts` (297 lines) | B | Partial: example features exercise some steps end-to-end | Self-testing scenarios for SMC/EG step vocabulary (src/bdd) | Convert via internal steps — UNCERTAIN: Self-reference question (see ui bddSteps / sap steps) |
| `tests/bdd/vocabulary.spec.ts` (147 lines) | C | N/A — meta/guard | features/framework-compliance.feature (step vocabulary is a public contract — repo-level guard) | Convert to compliance feature (D1) |
| `tests/core/audit.spec.ts` (146 lines) | B | None | New features/run-lifecycle.feature (audit record, no-secrets rule) | Convert via internal steps |
| `tests/core/cleanup.spec.ts` (193 lines) | B | None | Extend features/run-lifecycle.feature (clean-up, orphan record) | Convert via internal steps |
| `tests/core/credentials.spec.ts` (115 lines) | B | Partial: smc-logon-safety.feature is adjacent | Extend features/policy-and-safety.feature (personal login, secret containment) | Convert via internal steps |
| `tests/core/environments.spec.ts` (181 lines) | B | Partial: example_04_safety_policy.feature adjacent | Extend features/policy-and-safety.feature (environment selection/file) | Convert via internal steps |
| `tests/core/health.spec.ts` (147 lines) | B | Partial: fixtures/preflight.spec is the fixture-level twin | New features/preflight.feature (runPreflight, drivers) | Convert via internal steps |
| `tests/core/logonGuard.spec.ts` (253 lines) | B | Partial: smc-logon-safety.feature covers logon safety end-to-end | Extend features/policy-and-safety.feature (logon guard, marker, message) | Convert via internal steps |
| `tests/core/platform.spec.ts` (42 lines) | B | None | Extend features/policy-and-safety.feature (OS capability matrix) | Convert via internal steps; platform is injected as a parameter, so scenarios can cover win32 branches on Linux |
| `tests/core/runContext.spec.ts` (134 lines) | B | None | Extend features/run-lifecycle.feature (run id, namespace) | Convert via internal steps |
| `tests/core/safetyPolicy.spec.ts` (225 lines) | B | Partial: example_04_safety_policy.feature + production.feature cover prod read-only at scenario level | Extend features/policy-and-safety.feature; example_04 already covers the headline rules | Convert via internal steps; E-check headline rules |
| `tests/desktop/assertions.spec.ts` (151 lines) | B | None | New features/desktop-assertions.feature | Convert via desktop internal steps (stand-in desktop) |
| `tests/desktop/bridgeHash.spec.ts` (129 lines) | C | N/A — meta/guard (build-time hash of a repo artifact) | features/framework-compliance.feature (D1) | Convert to compliance feature (D1) |
| `tests/desktop/bridgeScript.spec.ts` (118 lines) | C | N/A — meta/guard | features/framework-compliance.feature (static bridge-script checks) | Convert to compliance feature (D1) — UNCERTAIN: Borderline B: static text checks on the .ps1 artifact; C chosen because the SUT is a repo file |
| `tests/desktop/com.spec.ts` (146 lines) | B | None | New features/desktop-bridge.feature (COM client vs fake) | Convert via internal steps |
| `tests/desktop/config.spec.ts` (123 lines) | B | None | Extend features/desktop-bridge.feature (desktop config, transport start) | Convert via internal steps |
| `tests/desktop/dialogs.spec.ts` (166 lines) | B | Partial: SMC/EG features exercise dialogs end-to-end | New features/desktop-dialogs.feature | Convert via internal steps |
| `tests/desktop/endToEnd.spec.ts` (77 lines) | B | None | Extend features/desktop-bridge.feature | Convert via internal steps — UNCERTAIN: UNCERTAIN B vs D: no describe text extracted and filename suggests it may compare generated output; Phase 2b must read it fully before classifying finally |
| `tests/desktop/enterpriseGuideCom.spec.ts` (233 lines) | B | Partial: example_02 + eg-com features cover the headline flow | New features/enterprise-guide.feature (COM route) | Convert via internal steps |
| `tests/desktop/enterpriseGuideUi.spec.ts` (128 lines) | B | Partial: example_03 + eg-ui features adjacent | Extend features/enterprise-guide.feature (UI route) | Convert via internal steps |
| `tests/desktop/evidence.spec.ts` (55 lines) | B | None | New features/desktop-evidence.feature | Convert via internal steps |
| `tests/desktop/guard.spec.ts` (124 lines) | B | None | Extend features/policy-and-safety.feature (OperationGuard consultation) | Convert via internal steps |
| `tests/desktop/hygiene.spec.ts` (64 lines) | B | None | Extend features/run-lifecycle.feature (owned files) | Convert via internal steps — UNCERTAIN: Borderline C (file-ownership hygiene); B chosen because behaviour is runtime |
| `tests/desktop/inspect.spec.ts` (247 lines) | B | None | New features/desktop-inspect.feature (locatorFor, inspect output) | Convert via internal steps |
| `tests/desktop/locator.spec.ts` (157 lines) | B | None | New features/desktop-locators.feature | Convert via internal steps |
| `tests/desktop/managementConsole.spec.ts` (218 lines) | B | Partial: example_01 + smc-user-manager + smc-logon-safety features cover headline flows | New features/management-console.feature | Convert via internal steps; E-check headline flows |
| `tests/desktop/protocol.spec.ts` (141 lines) | B | None | Extend features/desktop-bridge.feature (TS<->PowerShell protocol drift) | Convert via internal steps — UNCERTAIN: Borderline C: drift guard compares two repo artifacts; B chosen because protocol behaviour is runtime-visible |
| `tests/desktop/remoteTransport.spec.ts` (193 lines) | B | None | Extend features/desktop-bridge.feature (remote transport vs stand-in) | Convert via internal steps; real RDP stays out of npm test |
| `tests/desktop/secrets.spec.ts` (122 lines) | B | None | New features/desktop-secrets.feature | Convert via internal steps |
| `tests/desktop/transport.spec.ts` (210 lines) | B | None | Extend features/desktop-bridge.feature (process + PowerShell transports) | Convert via internal steps |
| `tests/desktop/waiting.spec.ts` (158 lines) | B | None | New features/desktop-waiting.feature | Convert via internal steps |
| `tests/desktop-generated/eg_run_project.spec.ts` (39 lines) | D | N/A — generated output | Regenerate via converted SAS recorder/converter as feature | Regenerate; delete plain output |
| `tests/desktop-generated/eg_run_project_data.spec.ts` (53 lines) | D | N/A — generated output | Regenerate via converted SAS recorder/converter (data mode) as feature | Regenerate; delete plain output |
| `tests/desktop-generated/smc_create_user.spec.ts` (75 lines) | D | N/A — generated output | Regenerate via converted SAS recorder/converter as feature | Regenerate; delete plain output |
| `tests/envDocs.spec.ts` (566 lines) | C | N/A — meta/guard | features/framework-compliance.feature (D1) | Convert to compliance feature (D1) |
| `tests/fixtures/cleanup.spec.ts` (71 lines) | B | None | New features/fixture-behaviour.feature (cleanup failure surfacing) | Convert via internal steps (fixtures stay as infrastructure) |
| `tests/fixtures/cleanupWarn.spec.ts` (10 lines) | B | None | Extend features/fixture-behaviour.feature | Convert via internal steps |
| `tests/fixtures/environmentsFile.spec.ts` (47 lines) | B | None | Extend features/fixture-behaviour.feature (environments file fixture) | Convert via internal steps |
| `tests/fixtures/evidence.spec.ts` (95 lines) | B | None | Extend features/fixture-behaviour.feature (SAS_EVIDENCE modes, step journal) | Convert via internal steps |
| `tests/fixtures/evidenceOff.spec.ts` (16 lines) | B | None | Extend features/fixture-behaviour.feature | Convert via internal steps |
| `tests/fixtures/evidenceOn.spec.ts` (26 lines) | B | None | Extend features/fixture-behaviour.feature | Convert via internal steps |
| `tests/fixtures/evidenceSteps.spec.ts` (15 lines) | B | None | Extend features/fixture-behaviour.feature | Convert via internal steps |
| `tests/fixtures/fixtures.spec.ts` (144 lines) | B | None | Extend features/fixture-behaviour.feature (worker/app fixtures) | Convert via internal steps |
| `tests/fixtures/gate.spec.ts` (14 lines) | B | None | Extend features/fixture-behaviour.feature (preflight gate fixture) | Convert via internal steps |
| `tests/fixtures/guardAdapter.spec.ts` (236 lines) | B | None | Extend features/fixture-behaviour.feature (guard adapter, raw UI steps) | Convert via internal steps |
| `tests/fixtures/logon.spec.ts` (126 lines) | B | Partial: smc-logon-safety.feature adjacent | Extend features/fixture-behaviour.feature (logon fixture) | Convert via internal steps |
| `tests/fixtures/parallelism.spec.ts` (77 lines) | B | None | Extend features/fixture-behaviour.feature (worker plan) | Convert via internal steps |
| `tests/fixtures/preflight.spec.ts` (139 lines) | B | Partial: core/health.spec is the driver-level twin | New features/preflight.feature (fixture-level gate) | Convert via internal steps |
| `tests/fixtures/sample.spec.ts` (32 lines) | B | None | Extend features/fixture-behaviour.feature (sample fixture) | Convert via internal steps — UNCERTAIN: No describe text extracted; classification from filename/location — confirm in Phase 2b |
| `tests/fixtures/sasTest.spec.ts` (73 lines) | B | None | Extend features/fixture-behaviour.feature (sasTest CLI route) | Convert via internal steps |
| `tests/fixtures/sasTestWithDesktop.spec.ts` (27 lines) | B | None | Extend features/fixture-behaviour.feature | Convert via internal steps |
| `tests/fixtures/settings.spec.ts` (115 lines) | B | None | Extend features/fixture-behaviour.feature (resolveSettings, canRunDesktop) | Convert via internal steps |
| `tests/fixtures/standIn.spec.ts` (42 lines) | B | None | Extend features/fixture-behaviour.feature (stand-in environment publishing) | Convert via internal steps |
| `tests/fixtures/wrongPassword.spec.ts` (30 lines) | B | Partial: smc-logon-safety.feature adjacent | Extend features/fixture-behaviour.feature (wrong-password path) | Convert via internal steps |
| `tests/optInForRealTests.spec.ts` (65 lines) | C | N/A — meta/guard | features/framework-compliance.feature (D1) | Convert to compliance feature (D1) |
| `tests/portability.spec.ts` (69 lines) | C | N/A — meta/guard | features/framework-compliance.feature (D1) — and/or Phase-0 audit gate (see utils report) | Convert to compliance feature (D1); do not drop the src/ scan when converting |
| `tests/process/batchToolRunner.spec.ts` (205 lines) | B | None | New features/process-driver.feature | Convert via internal steps |
| `tests/process/processDriver.spec.ts` (416 lines) | B | None | Extend features/process-driver.feature (no-shell, arg array, tree-kill, timeouts) | Convert via internal steps; 416 lines / ~41 tests — largest sas core spec |
| `tests/real/conformance.spec.ts` (40 lines) | A | Partial: features/real/smoke + samples exist; conformance checks are distinct | Feature in the existing bdd-real project (features/real/) | Convert to bdd-real feature; stays opt-in (SAS_REAL_TESTS) |
| `tests/recorder/bridgeRecorder.spec.ts` (269 lines) | B | None | New features/recorder.feature (bridge recorder source/hooks) | Convert via internal steps |
| `tests/recorder/cli.spec.ts` (278 lines) | B | None | New features/recorder-converter.feature (sas-desktop-to-playwright, eg-import CLIs) | Convert via internal steps after recorder converter emits BDD |
| `tests/recorder/coalesce.spec.ts` (266 lines) | B | None | Extend features/recorder.feature (event coalescing, secret exclusion) | Convert via internal steps |
| `tests/recorder/converter.spec.ts` (456 lines) | B | None | Extend features/recorder-converter.feature (generated-test shape, values/secrets) | Convert via internal steps after converter emits BDD; expected outputs become features (D3) — UNCERTAIN: 456 lines / ~49 tests — largest sas spec |
| `tests/recorder/docs.spec.ts` (105 lines) | C | N/A — meta/guard (RECORD_AND_PLAY.md guard) | features/framework-compliance.feature (D1) | Convert to compliance feature (D1) |
| `tests/recorder/egImport.spec.ts` (299 lines) | B | None | Extend features/recorder-converter.feature (EG script import, TODO(manual) lines) | Convert via internal steps |
| `tests/recorder/envDocs.spec.ts` (139 lines) | C | N/A — meta/guard | features/framework-compliance.feature (D1) | Convert to compliance feature (D1) |
| `tests/recorder/examples.spec.ts` (51 lines) | D | N/A — example outputs | Committed recorder examples: regenerate/re-express as features | Regenerate as features; delete plain output — UNCERTAIN: Borderline D vs B: spec tests the committed examples rather than being one; Phase 2b to confirm whether the examples or the assertions are the artefact |
| `tests/recorder/fakeRecording.spec.ts` (328 lines) | B | None | Extend features/recorder.feature (record.start, program selection) | Convert via internal steps |
| `tests/recorder/format.spec.ts` (177 lines) | B | None | Extend features/recorder.feature (recording format, JSON schema) | Convert via internal steps |
| `tests/recorder/generated.spec.ts` (166 lines) | D | N/A — generated-output guard | Generated tests run/compile guard: becomes a guard over generated FEATURES (D3) | Regenerate/re-point after converter emits BDD |
| `tests/recorder/locators.spec.ts` (90 lines) | B | None | Extend features/recorder.feature (locator ladder) | Convert via internal steps |
| `tests/recorder/recorder.spec.ts` (202 lines) | B | None | Extend features/recorder.feature (Recorder vs stand-in desktop) | Convert via internal steps |
| `tests/recorder/secrets.spec.ts` (84 lines) | B | None | Extend features/recorder.feature (secret vocabulary parity TS/PowerShell) | Convert via internal steps |
| `tests/scripts.spec.ts` (100 lines) | C | N/A — meta/guard (min-executed / try-simulator scripts) | features/framework-compliance.feature (D1) | Convert to compliance feature (D1); note min-executed gate itself is re-based in Phase 2b |

Notes: test counts were extracted statically; specs that generate cases dynamically report 0 extracted `test()` calls and are flagged in their row. No spec has been converted yet — this table is the Phase 0 deliverable and the checklist for this repo's conversion phase.

## Phase 4 (2026-12-21) — family close-out (this repo)

- **CI audit gate**: the manual `audit` job now runs `automation-framework-audit --out audit-reports --fail-on high ${AUDIT_RUN_GATES:+--run}` (this repo had no stale CI spec comments to fix). Run locally with the new flag: **exit 0 — 0 critical, 0 high, 5 medium, 4 low, 1 info**.
- **generatedTest check**: no `tests/support/generatedTest.ts` file exists in this repo and no `generatedTest` reference was found in `src/`, `tests/` or `features/` — nothing to clean.

## Feature relocation — Phase 2 (2026-12-31): sas is a utility repo again

Achal's architecture correction (2026-12-29): `utils`, `sap` and `sas` are utility
repos — functions plus plain unit tests — and BDD features live only in the consumer
repos (`api`, `ui`, `ui-api`), with SAP/SAS features in `ui-api` only. This phase
relocated sas; the plan is `FEATURE_RELOCATION_PLAN.md` and the Phase 0 classification
is `RELOCATION_MAP_sas.md` in the audit workspace. Branch: `muse/feature-relocation`.

**What was done**

- **Restored the 74 pre-conversion spec files** from `500d575` (first parent of the
  PR #1 merge `0086665`) — the UNIT coverage (845 of the 874 scenario blocks) is these
  specs again. Only 4 `src/` files changed since then (all recorder/converter), so the
  repairs concentrate there: the 11 recorder specs whose checks the BDD conversion had
  wrapped as check modules under `tests/recorder/support/checks/` were de-wrapped back
  into specs (the checks harness and its registry are deleted — nothing double-runs),
  asserting the converter's **feature** output with the same strength the checks had.
  No assertion was weakened.
- **The conversion's named gap is restored.** The old `egImport.spec.ts` describe "the
  generated test runs against the stand-in Enterprise Guide object model" (4 tests) is
  back in the only form it can take now: the importer emits a feature, so the feature's
  steps are executed against the stand-in by the step rig
  (`tests/recorder/support/runFeature.ts`). Three of the four tests are restored with
  their original assertions (profile, opened/saved paths, run order, quit-once; the
  process-flow-by-name run; the unopenable project that still quits). Two halves cannot
  come back and the spec says so instead of pretending: the `--fail-on-warnings`
  failure (in a feature that assertion is a `TODO(converter)` comment, not a step —
  the generated-text checks pin exactly that) and the uninstalled object-model version
  (a feature does not carry it; the driver reads `SAS_EG_PROGID` from the environment,
  and the parse checks pin the version handling). The old `generated.spec.ts`, whose
  subject was generated *spec code*, is retired with its two support harnesses
  (`runGenerated`, `typeCheck`): generated output is a feature now, and that it RUNS is
  proven by the consumer scenarios in ui-api (Phase 2, Part B).
- **Drift guard kept, as a plain spec.** The byte-for-byte guard that lived in
  `tests/recorder/support/checks/guard.checks.ts` is `tests/recorder/examples.spec.ts`
  again; the artefacts moved from `features/generated/` to `tests/recorder/generated/`,
  where no runner executes `.feature` files. Proven both ways: the spec passes as
  committed (7 tests); changing one word of the converter's generated header in
  `src/recorder/generator.ts` made the three generated-feature tests fail (change
  reverted, spec green again).
- **BDD removed.** `features/` (40 feature files, the step files and the support
  wiring) deleted; `playwright.config.ts` is a plain config over the factory (no
  `defineBddConfig`, no `bdd` / `bdd-production` / `bdd-real` projects;
  `preserveOutput: 'always'` added, the ui-api fix for the Allure evidence-copy race);
  `playwright-bdd` removed from package.json and the lockfile (`@cucumber/gherkin`,
  `@cucumber/messages` and `@cucumber/cucumber-expressions` are now direct dev
  dependencies of the specs that use them). The shipped step vocabulary stays in
  `src/bdd` (`registerDesktopSteps`) — the sap precedent (`registerSapSteps` stayed in
  sap); only consumer wiring left. Scripts: `test` / `test:ci` run the plain specs
  (`test:ci` gate re-based 840 → 850; 863 executed in a clean run); `test:bdd`,
  `test:smoke`, `test:regression` removed (no tagged scenarios remain here);
  `test:real-smoke` / `test:real-samples` moved to ui-api with the scenarios;
  `try:simulator` retired with the worked examples it ran (even pre-conversion it was
  a bddgen runner for those features; sap's had a plain form to restore, sas's never
  did); `scripts/run-real.js` now runs the plain conformance spec, and
  `scripts/gherkin.js` is deleted with its last users. The CI test job and the manual
  Windows jobs follow (the smoke/samples jobs moved to ui-api with a pointer comment).
- **Moved / dropped (per the Phase 0 map and Achal's calls).** MOVE to ui-api
  (Part B): eg-com-run-project (3), eg-ui-run-program (2), smc-user-manager (5),
  smc-logon-safety (1), the real/* set (10, opt-in) and the newly authored
  smc-create-user scenario — the drift guard's replacement run-proof. production.feature
  stayed UNIT (it is the conformance spec's world, not a scenario). example_* are DROP
  as tests and kept as documentation in `examples/*.feature`.
- **Suite result on this branch:** 861 passed, 2 failed, 4 skipped of 867 (3.1 min,
  against ~33 min for the BDD suite). The 2 failures: the known `processDriver`
  Node-version assertion (also failing on main before this phase) and one load flake
  (`desktop/endToEnd` stand-in startup timeout under parallel load; passes isolated,
  5/5). The 4 skips are by design: the 3 opt-in conformance tests and the Windows-only
  gate negative control. The utils framework audit reports the plain specs under
  `bdd-plain-spec` until the Phase 3 rescope of that rule to the consumer repos —
  expected, and reported plainly rather than accepted away.
