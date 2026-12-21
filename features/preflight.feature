# Pre-flight: runPreflight, the Driver/BaseDriver contract, and the core health checks. Converted from
# tests/core/health.spec.ts (the health/runPreflight part only; the fixture-level preflight scenarios live in
# features/preflight-fixtures.feature) via the internal steps in features/steps/internal-core.ts.
@internal-core
Feature: Pre-flight - runPreflight, drivers and the core health checks

  Scenario: All green returns a table with every check
    When I run preflight with two green checks
    Then the preflight report is ok and its table lists every check with its detail

  Scenario: One PreflightFailed lists every red check with its hint, and a check after a red one still runs
    When I run preflight with a green, a red, a throwing and a final green check
    Then one PreflightFailed lists every red check with its hint, the check after a red one still ran, and the rows show ok FAILED FAILED ok

  Scenario: A check that does not answer in time is red, not a hang
    When I run preflight with a check that never answers and a 50 ms limit
    Then the slow check is red with no answer within 50 ms, not a hang

  Scenario: SAS_PREFLIGHT_TIMEOUT_MS sets the default time limit
    When I run preflight with a check that never answers and SAS_PREFLIGHT_TIMEOUT_MS 40
    Then the failure says no answer within 40 ms

  Scenario: A skipped check shows why and is never red
    When I run preflight with a skipped check and a green check
    Then the skipped check shows why and is never red

  Scenario: formatPreflightTable aligns the columns
    Then formatPreflightTable aligns the status column

  Scenario: A driver healthCheck is derived from health; a throwing health is false, not an exception
    Then a BaseDriver healthCheck is derived from health, and a throwing health is false, not an exception

  Scenario: checkOfDriver turns a driver into a pre-flight check named after it
    When I turn a failing driver into a preflight check and run it
    Then the check is named after the driver and the failure carries its detail and hint

  Scenario: Core health checks are green when the environment is declared, the folders are writable and credentials are set
    When I run the core health checks with a declared environment, writable folders and credentials set
    Then the core checks are environment, state-dir, audit-log and credentials:smc, the table names the environment, and the password never appears

  Scenario: Core health checks are red for an undeclared environment and a missing credential, each with its hint
    When I run the core health checks with an undeclared environment and a missing credential
    Then both are red, each with its hint

  Scenario: A logon cooldown turns the credentials check red before any test starts
    When a logon cooldown is recorded and I run the core health checks
    Then the credentials check is red before any test starts and says the logon was not attempted

  Scenario: An unwritable audit location is red with the hint
    When the audit location is unwritable and I run the core health checks
    Then the audit-log check is red with the no-audit-no-action hint
