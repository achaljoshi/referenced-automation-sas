# BDD conversion traceability — referenced-automation-sas

Phase 0 (2026-12-20), branch `muse/bdd-only`. One row per plain `*.spec.ts` under `tests/` at the Phase 0 baseline.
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
