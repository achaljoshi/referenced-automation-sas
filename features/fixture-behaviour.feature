Feature: Fixture behaviour
  The behaviour of the Playwright fixtures in src/fixtures, converted from the plain specs under
  tests/fixtures (Phase 2b, Category B). Specs that called fixture-adjacent functions directly run as
  internal steps; specs that exercised the fixtures themselves under worker options this project cannot
  change (evidence modes, cleanup-failure mode, the desktop gate, a wrong password, the command-line
  route) run as nested Playwright runs and the scenario asserts on what the nested run reported.

  # ---- tests/fixtures/cleanup.spec.ts (direct) ----

  Scenario: flush() undoes everything once, newest first, and every caller sees the same report
    Given a clean SAS environment for the fixture checks
    Then the cleanup check "flush-once" passes

  Scenario: a failed undo is reported and the object stays in the orphan record; the other undos still run
    Given a clean SAS environment for the fixture checks
    Then the cleanup check "failed-undo" passes

  Scenario: surfaceCleanupFailures fail (the default) throws CleanupFailed naming the object and the run, and annotates the test
    Given a clean SAS environment for the fixture checks
    Then the cleanup check "surface-fail" passes

  Scenario: surfaceCleanupFailures warn only annotates
    Given a clean SAS environment for the fixture checks
    Then the cleanup check "surface-warn" passes

  Scenario: surfaceCleanupFailures a clean report does nothing at all
    Given a clean SAS environment for the fixture checks
    Then the cleanup check "surface-clean" passes

  Scenario: the registry writes its orphan record where the settings say (SAS_STATE_DIR), not in the repository
    Given a clean SAS environment for the fixture checks
    Then the cleanup check "orphan-record-location" passes

  # ---- tests/fixtures/environmentsFile.spec.ts (direct) ----

  Scenario: the committed file declares the stand-in as a nonprod environment that contacts nothing but localhost - and nothing else
    Given a clean SAS environment for the fixture checks
    Then the environments file check "committed-file" passes

  Scenario: the default environments file is that one: loadEnvironments finds it from the repo root
    Given a clean SAS environment for the fixture checks
    Then the environments file check "default-file" passes

  Scenario: the example declares dev, qa, stage as nonprod and prod as prod; every host pattern is accepted by the policy's own validation
    Given a clean SAS environment for the fixture checks
    Then the environments file check "example-file" passes

  Scenario: a file that would let a run turn production into "nonprod" by omission is refused: the kind has no default
    Given a clean SAS environment for the fixture checks
    Then the environments file check "kind-has-no-default" passes

  # ---- tests/fixtures/evidence.spec.ts (direct) ----

  Scenario: failure (the default): a failed test gets a screenshot under its run folder and the step journal; a passed one gets nothing
    Given a clean SAS environment for the fixture checks
    Then the evidence check "failure-mode" passes

  Scenario: on: a passed test gets a screenshot too, but no failure journal
    Given a clean SAS environment for the fixture checks
    Then the evidence check "on-mode" passes

  Scenario: off: nothing automatic, even for a failed test
    Given a clean SAS environment for the fixture checks
    Then the evidence check "off-mode" passes

  Scenario: a skipped test leaves nothing, whatever the mode; a test that failed as expected (test.fail) is not a failure
    Given a clean SAS environment for the fixture checks
    Then the evidence check "skipped-and-expected-failure" passes

  Scenario: capturing twice takes one screenshot (the app fixtures and the evidence fixture both call it)
    Given a clean SAS environment for the fixture checks
    Then the evidence check "capture-twice" passes

  Scenario: it never throws: a desktop that cannot take a screenshot must not hide the real failure
    Given a clean SAS environment for the fixture checks
    Then the evidence check "capture-never-throws" passes

  Scenario: the step journal lists what the test did, newest steps only, with timings and the first line of each error
    Given a clean SAS environment for the fixture checks
    Then the evidence check "journal-text" passes

  Scenario: a secret that reached a journal line is masked
    Given a clean SAS environment for the fixture checks
    Then the evidence check "journal-secret-masked" passes

  # ---- tests/fixtures/guardAdapter.spec.ts (direct) ----

  Scenario: it supplies the environment, and a step that names no host is local
    Given a clean SAS environment for the fixture checks
    Then the guard adapter check "supplies-environment" passes

  Scenario: a step that names a host is checked against that host - and keeps it
    Given a clean SAS environment for the fixture checks
    Then the guard adapter check "host-checked" passes

  Scenario: an operation of an unknown environment is refused, and the refusal is audited
    Given a clean SAS environment for the fixture checks
    Then the guard adapter check "unknown-environment" passes

  Scenario: in a nonprod environment the three target rules do not apply: a click outside the namespace is allowed
    Given a clean SAS environment for the fixture checks
    Then the guard adapter check "raw-ui-nonprod" passes

  Scenario: in production a raw click is refused (prod-read-only) and audited; a read needs SAS_ALLOW_PROD_READS
    Given a clean SAS environment for the fixture checks
    Then the guard adapter check "raw-ui-prod" passes

  Scenario: only the raw UI operations are exempt: a step with another name outside the namespace is refused, whatever its driver says
    Given a clean SAS environment for the fixture checks
    Then the guard adapter check "only-raw-ui-exempt" passes

  Scenario: an update outside the run namespace is refused with the rule and how to proceed; inside it is allowed
    Given a clean SAS environment for the fixture checks
    Then the guard adapter check "object-update-namespace" passes

  Scenario: SAS_ALLOW_OUTSIDE_NAMESPACE lifts only the namespace, needs a reason, and marks the audit record
    Given a clean SAS environment for the fixture checks
    Then the guard adapter check "outside-namespace-override" passes

  Scenario: raw COM calls are not exempt: their target is a member name, so they are refused (fail closed)
    Given a clean SAS environment for the fixture checks
    Then the guard adapter check "raw-com-not-exempt" passes

  Scenario: ok and error outcomes are forwarded with their duration; a denied outcome is not written a second time
    Given a clean SAS environment for the fixture checks
    Then the guard adapter check "record-results" passes

  Scenario: the audit log carries no secret: a password-looking value in a target is masked
    Given a clean SAS environment for the fixture checks
    Then the guard adapter check "audit-no-secret" passes

  Scenario: in production closeWindow and kill are refused - except inside housekeeping, where they are judged as reads
    Given a clean SAS environment for the fixture checks
    Then the guard adapter check "housekeeping-prod" passes

  Scenario: housekeeping applies only to the desktop-ui driver
    Given a clean SAS environment for the fixture checks
    Then the guard adapter check "housekeeping-desktop-ui-only" passes

  Scenario: in production the console can be opened and logged on (reads) but a raw click is refused before anything is touched
    Given a clean SAS environment for the fixture checks
    Then the guard adapter check "real-desktop-prod" passes

  Scenario: negative control: the permissive guard of the desktop layer lets the same click through - it is the adapter that refuses
    Given a clean SAS environment for the fixture checks
    Then the guard adapter check "negative-control-permissive" passes

  Scenario: Enterprise Guide by COM: running a project outside the namespace is refused before anything runs; inside it, it runs
    Given a clean SAS environment for the fixture checks
    Then the guard adapter check "eg-com-namespace" passes

  Scenario: Enterprise Guide screens: running a program is judged on its name (an update), connecting is not
    Given a clean SAS environment for the fixture checks
    Then the guard adapter check "eg-ui-run-program" passes

  Scenario: the audit file is the one the policy was given
    Given a clean SAS environment for the fixture checks
    Then the guard adapter check "audit-file-location" passes

  # ---- tests/fixtures/logon.spec.ts (direct) ----

  Scenario: a correct logon works, writes no marker, and the password is typed once into a secret field
    Given a clean SAS environment for the fixture checks
    Then the logon check "correct-logon" passes

  Scenario: a rejected logon: ONE attempt, a marker, a LogonRejectedError that says what to check - and no password anywhere
    Given a clean SAS environment for the fixture checks
    Then the logon check "rejected-logon" passes

  Scenario: the same logon is then refused WITHOUT typing anything - what stops Playwright retries, CI re-runs and the next test
    Given a clean SAS environment for the fixture checks
    Then the logon check "refused-without-typing" passes

  Scenario: fixing the credentials clears the stop by itself: another password is a different fingerprint
    Given a clean SAS environment for the fixture checks
    Then the logon check "fixed-credentials-clear-stop" passes

  Scenario: a failure that is not a rejection (the program is too slow) writes no marker and is rethrown unchanged
    Given a clean SAS environment for the fixture checks
    Then the logon check "non-rejection-failure" passes

  Scenario: SAS_LOGON_FAILURE_COOLDOWN_MIN=0 turns the cross-run protection off: no marker is written
    Given a clean SAS environment for the fixture checks
    Then the logon check "cooldown-off" passes

  Scenario: Enterprise Guide's screens connect through the same guard: rejected once, then refused
    Given a clean SAS environment for the fixture checks
    Then the logon check "eg-through-guard" passes

  Scenario: classifyLogonFailure: only the application saying "rejected" counts
    Given a clean SAS environment for the fixture checks
    Then the logon check "classify-logon-failure" passes

  Scenario: the profile comes from the settings, else the stand-in's first one; a missing profile is the desktop layer's clear error
    Given a clean SAS environment for the fixture checks
    Then the logon check "profile-source" passes

  # ---- tests/fixtures/parallelism.spec.ts (direct) ----

  Scenario: Windows with no stand-in: yes. The stand-in: no, anywhere. A remote desktop host: yes, from anywhere. Linux or macOS alone: no
    Given a clean SAS environment for the fixture checks
    Then the parallelism check "real-desktop-reachable" passes

  Scenario: a reachable real desktop gets one worker; WORKERS=4 is ignored with a message that says why
    Given a clean SAS environment for the fixture checks
    Then the parallelism check "plan-real-desktop" passes

  Scenario: the stand-in, or a machine that cannot reach a real desktop, keeps the parallelism it was given
    Given a clean SAS environment for the fixture checks
    Then the parallelism check "plan-stand-in" passes

  Scenario: a real desktop with more than one worker is refused, naming the way out
    Given a clean SAS environment for the fixture checks
    Then the parallelism check "single-worker-refused" passes

  Scenario: one worker is fine, and so is any number with the stand-in (every worker starts its own)
    Given a clean SAS environment for the fixture checks
    Then the parallelism check "single-worker-ok" passes

  Scenario: the shipped script is checked against the pinned hash for the PowerShell and the remote transports - and passes
    Given a clean SAS environment for the fixture checks
    Then the parallelism check "bridge-verified" passes

  Scenario: a script that is not the shipped one stops the run with BridgeTamperedError (negative control of the line above)
    Given a clean SAS environment for the fixture checks
    Then the parallelism check "bridge-tampered" passes

  Scenario: it is not checked where the shipped script is not what runs: the stand-in, or an approved copy on the remote host
    Given a clean SAS environment for the fixture checks
    Then the parallelism check "bridge-not-checked" passes

  # ---- tests/fixtures/sample.spec.ts (direct) ----

  Scenario: the project path and its programs are named with the run namespace, so the safety policy accepts running them
    Given a clean SAS environment for the fixture checks
    Then the sample check "namespaced-names" passes

  Scenario: every program of the sample project is renamed, in its flows too, and the logs are the stand-in's own
    Given a clean SAS environment for the fixture checks
    Then the sample check "programs-renamed" passes

  Scenario: registering it makes the stand-in able to open exactly that file, next to the default sample
    Given a clean SAS environment for the fixture checks
    Then the sample check "register-sample-project" passes

  # ---- tests/fixtures/settings.spec.ts (direct) ----

  Scenario: the stand-in desktop runs as the declared "simulator" environment, with its own programs, profiles and login - whatever is configured for the real ones
    Given a clean SAS environment for the fixture checks
    Then the settings check "simulator-environment" passes

  Scenario: the desktopSimulator option wins over SAS_DESKTOP_SIMULATOR in both directions
    Given a clean SAS environment for the fixture checks
    Then the settings check "simulator-option-wins" passes

  Scenario: sasSettings overrides win over the configuration and never touch the process environment
    Given a clean SAS environment for the fixture checks
    Then the settings check "overrides-win" passes

  Scenario: SAS_PREFLIGHT defaults to on, takes true/false, and a misspelling is an error that names the setting
    Given a clean SAS environment for the fixture checks
    Then the settings check "preflight-setting" passes

  Scenario: SAS_CLEANUP_FAILURE is fail by default, warn on request, and nothing else
    Given a clean SAS environment for the fixture checks
    Then the settings check "cleanup-failure-setting" passes

  Scenario: SAS_APP_MODE: auto by default; the stand-in always launches but a misspelt value is still rejected
    Given a clean SAS environment for the fixture checks
    Then the settings check "app-mode-setting" passes

  Scenario: SAS_EVIDENCE: steps is failure plus a screenshot after every step; off wins over SAS_DESKTOP_EVIDENCE=steps; the default is failure
    Given a clean SAS environment for the fixture checks
    Then the settings check "evidence-setting" passes

  Scenario: the run is the given run id with its own namespace
    Given a clean SAS environment for the fixture checks
    Then the settings check "run-namespace" passes

  Scenario: a desktop setting that is wrong is reported by the desktop layer with the setting name
    Given a clean SAS environment for the fixture checks
    Then the settings check "desktop-setting-errors" passes

  Scenario: Windows can; the stand-in can anywhere; a remote desktop host can from anywhere
    Given a clean SAS environment for the fixture checks
    Then the settings check "can-run-desktop-yes" passes

  Scenario: anywhere else the answer is no, with the three ways to go on
    Given a clean SAS environment for the fixture checks
    Then the settings check "can-run-desktop-no" passes

  # ---- tests/fixtures/standIn.spec.ts (direct, function-level tests) ----

  Scenario: publishStandInEnvironment sets the stand-in's own login and profile names, and puts everything back (present values restored, absent values removed)
    Then the stand-in check "publishes-and-restores" passes

  Scenario: a setting a test supplied on purpose is left alone
    Then the stand-in check "explicit-setting-left-alone" passes

  Scenario: the identity is the stand-in's own: the demo account and the first profile of each program, as a fresh stand-in has them
    Then the stand-in check "identity-is-stand-ins-own" passes

  # ---- Nested runs: the fixtures themselves, under their own worker options ----

  # tests/fixtures/cleanupWarn.spec.ts (SAS_CLEANUP_FAILURE=warn)
  Scenario: cleanupWarn: the same failing undo only warns, so the test passes
    When I run the nested fixture spec "cleanup-warn"
    Then the nested fixture run reported exactly 1 test
    And the nested fixture test "the same failing undo only warns, so the test passes @sas-desktop" passed

  # tests/fixtures/evidenceOff.spec.ts (SAS_EVIDENCE=off)
  Scenario: evidenceOff: leaves nothing automatic, not even with SAS_DESKTOP_EVIDENCE=steps
    When I run the nested fixture spec "evidence-off"
    Then the nested fixture run reported exactly 2 tests
    And the nested fixture test "leaves nothing automatic @sas-desktop" passed
    And the nested fixture test "nothing was kept for the previous test @sas-desktop" passed

  # tests/fixtures/evidenceOn.spec.ts (SAS_EVIDENCE=on)
  Scenario: evidenceOn: every test leaves a screenshot, under the run's own folder
    When I run the nested fixture spec "evidence-on"
    Then the nested fixture run reported exactly 3 tests
    And the nested fixture test "keeps a screenshot of a passed test @sas-desktop" passed
    And the nested fixture test "the screenshot was taken while the program was still open (before it was closed) @sas-desktop" passed
    And the nested fixture test "the screenshot is there, under the run folder @sas-desktop" passed

  # tests/fixtures/evidenceSteps.spec.ts (SAS_EVIDENCE=steps)
  Scenario: evidenceSteps: a screenshot is taken after a step that may change something, not after a read
    When I run the nested fixture spec "evidence-steps"
    Then the nested fixture run reported exactly 1 test
    And the nested fixture test "a screenshot is taken after a step that may change something, not after a read @sas-desktop" passed

  # tests/fixtures/fixtures.spec.ts - the worker fixtures
  Scenario: fixtures: the worker fixtures (environment, run, session, audit)
    When I run the nested fixture spec "fixtures-worker"
    Then the nested fixture run reported exactly 2 tests
    And the nested fixture test 'the environment is the declared "simulator" one, the run has a namespace, and the session answers' passed
    And the nested fixture test "every step passes the safety policy and is audited under this run" passed

  # tests/fixtures/fixtures.spec.ts - the app fixtures
  Scenario: fixtures: the app fixtures (smcApp, smcLoggedOn, egApp, egLoggedOn, egCom, programs closed at test end)
    When I run the nested fixture spec "fixtures-app"
    Then the nested fixture run reported exactly 7 tests
    And the nested fixture test "smcApp is launched but NOT logged on; smc is the wrapper around the same program" passed
    And the nested fixture test "smcLoggedOn is logged on through the logon guard: the navigation tree is there and one accepted attempt was made" passed
    And the nested fixture test "egApp is NOT connected; egLoggedOn is; eg is the wrapper" passed
    And the nested fixture test "egLoggedOn connects and can open a project of this run" passed
    And the nested fixture test "egCom is connected through the automation object model" passed
    And the nested fixture test "start both programs and the COM driver" passed
    And the nested fixture test "none is left running by the previous test" passed

  # tests/fixtures/fixtures.spec.ts - clean-up after the test
  Scenario: fixtures: clean-up after the test (passing, failing, while the program is still open, and a failing clean-up fails its test)
    When I run the nested fixture spec "fixtures-cleanup"
    Then the nested fixture run reported exactly 7 tests
    And the nested fixture test "registers what it created" passed
    And the nested fixture test "it was undone, and the orphan record was closed" passed
    And the nested fixture test "fails on purpose after registering a clean-up" passed
    And the nested fixture test "the clean-up ran anyway" passed
    And the nested fixture test "an undo can still use the program" passed
    And the nested fixture test "it found the program open, and the program is closed now" passed
    And the nested fixture test "a clean-up that fails FAILS its test (SAS_CLEANUP_FAILURE=fail, the default)" passed

  # tests/fixtures/fixtures.spec.ts - evidence with SAS_EVIDENCE=failure
  Scenario: fixtures: a passing test leaves no evidence with SAS_EVIDENCE=failure
    When I run the nested fixture spec "fixtures-evidence"
    Then the nested fixture run reported exactly 2 tests
    And the nested fixture test "passes and leaves nothing" passed
    And the nested fixture test "what the passing test left" passed

  # tests/fixtures/gate.spec.ts (desktopGate with no stand-in, on a machine that cannot host the programs)
  Scenario: gate: this body must never run on a machine that cannot host the programs
    When I run the nested fixture spec "gate"
    Then the nested fixture run reported exactly 1 test
    And the nested fixture test "this body must never run on a machine that cannot host the programs @sas-desktop" was skipped

  # tests/fixtures/wrongPassword.spec.ts
  Scenario: wrongPassword: a wrong password fails once, then the logon guard stops it before anything is typed
    When I run the nested fixture spec "wrong-password"
    Then the nested fixture run reported exactly 3 tests
    And the nested fixture test "the first test fails: the logon is rejected, once @sas-desktop" passed
    And the nested fixture test "the next one fails too, and the logon guard stops it before anything is typed @sas-desktop" passed
    And the nested fixture test "at most one logon was ever typed, a marker was written, and no password is in it @sas-desktop" passed

  # tests/fixtures/sasTest.spec.ts (the command-line route, stand-in off)
  Scenario: sasTest: the command-line route (policy fixtures and process driver, no desktop gate)
    When I run the nested fixture spec "sas-test"
    Then the nested fixture run reported exactly 5 tests
    And the nested fixture test "it is not skipped where no desktop can be reached, and it has no desktop in it" passed
    And the nested fixture test "sasProcess runs a program through the policy and writes one audit record, with the arguments as an array" passed
    And the nested fixture test "sasProcess refuses a change outside the run's namespace before the program starts; inside it the policy lets it through" passed
    And the nested fixture test "sasTools holds a BatchToolRunner for every table in SAS_BATCH_TOOLS_FILE, and it runs on the same policy" passed
    And the nested fixture test "sasProcess finds a bare tool name only in SAS_TOOL_DIRS" passed

  # tests/fixtures/sasTestWithDesktop.spec.ts
  Scenario: sasTestWithDesktop: the command-line fixtures are there too, next to the desktop
    When I run the nested fixture spec "sas-test-desktop"
    Then the nested fixture run reported exactly 1 test
    And the nested fixture test "the command-line fixtures are there too, next to the desktop @sas-cli @sas-desktop" passed

  # tests/fixtures/standIn.spec.ts (the desktopTest-level test)
  Scenario: standIn: in a desktopTest the environment carries the stand-in's values for the test
    When I run the nested fixture spec "stand-in-desktop"
    Then the nested fixture run reported exactly 1 test
    And the nested fixture test "in a desktopTest the environment carries the stand-in's values for the test: a converted recording that reads them works unchanged" passed
