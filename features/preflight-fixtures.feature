Feature: Preflight gate (fixture level)
  The fixture-level pre-flight gate from tests/fixtures/preflight.spec.ts, converted via internal steps
  (Phase 2b, Category B): one clear failure, listing everything that is red, before the first test starts.
  (The driver-level twin lives in features/preflight.feature.)

  Scenario: on the stand-in every check is ok or skipped, and the report is a table of them
    Given a clean SAS environment for the fixture checks
    Then the preflight check "green-gate" passes

  Scenario: SAS_PREFLIGHT=false skips the whole gate: nothing is checked
    Given a clean SAS environment for the fixture checks
    Then the preflight check "gate-off" passes

  Scenario: an undeclared environment and an unwritable state folder are both reported in ONE failure with their hints
    Given a clean SAS environment for the fixture checks
    Then the preflight check "red-gate-reports-all" passes

  Scenario: an active logon cooldown is reported BEFORE the first test, with the steps from its own message
    Given a clean SAS environment for the fixture checks
    Then the preflight check "red-gate-cooldown" passes

  Scenario: a half-set login pair is red and names the settings, never a value
    Given a clean SAS environment for the fixture checks
    Then the preflight check "red-gate-half-login" passes

  Scenario: a dead bridge is red with the doctor hint
    Given a clean SAS environment for the fixture checks
    Then the preflight check "dead-bridge" passes

  Scenario: a locked or non-interactive desktop is red and says which
    Given a clean SAS environment for the fixture checks
    Then the preflight check "locked-desktop" passes

  Scenario: without the stand-in and with nothing configured the check is skipped, never red: only the *LoggedOn fixtures need a login
    Given a clean SAS environment for the fixture checks
    Then the preflight check "login-not-configured" passes

  Scenario: a configured login is used for the real programs; the stand-in uses its own demo account unless a test supplies a login on purpose
    Given a clean SAS environment for the fixture checks
    Then the preflight check "login-sources" passes

  Scenario: a login is never printed: the Credentials object masks the password everywhere
    Given a clean SAS environment for the fixture checks
    Then the preflight check "login-never-printed" passes
