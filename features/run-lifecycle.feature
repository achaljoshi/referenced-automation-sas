# Run lifecycle: the audit record, the clean-up registry and orphan record, and the run context (run id, test
# namespace, correlation id, evidence). Converted from tests/core/audit.spec.ts, tests/core/cleanup.spec.ts and
# tests/core/runContext.spec.ts via the internal steps in features/steps/internal-core.ts, which call src/core
# directly because these are the library's own guard rails, not a desktop flow.
@internal-core
Feature: Run lifecycle - audit record, clean-up and run context

  # ---- the audit record (audit.spec.ts) ----

  Scenario: The audit record has every field, one JSON object per line
    When I append two audit entries with a fixed clock, one ok with target and duration and one denied
    Then the audit file has one JSON object per line with time, run id, correlation id, driver, environment, operation, kind, target, outcome and duration

  Scenario: The audit file is written owner-only
    When I append one audit entry to a fresh log
    Then the audit file is written with mode 0600, owner only

  Scenario: Secrets are removed from the audit record
    When I append an audit entry carrying secrets in its operation, reason, target and detail
    Then the audit file contains none of the secret values
    And the recorded detail has the password redacted and keeps the exit code, and the reason has the password masked

  Scenario: The default audit file and its SAS_AUDIT_FILE override
    Then the default audit file is test-results/sas-audit/audit-<runId>.jsonl and SAS_AUDIT_FILE overrides it

  Scenario: Old audit files are rotated in the default folder; a fixed file is never rotated
    When five old audit files exist and I append with keepRuns 3, then append to a fixed file with keepRuns 1
    Then rotation keeps the newest old files, the current file and the notes file, and the fixed file is never rotated

  Scenario: SAS_AUDIT_KEEP_RUNS must be 1 or more
    When I try to create an audit log with SAS_AUDIT_KEEP_RUNS set to "0"
    Then the last internal call failed with a message containing "SAS_AUDIT_KEEP_RUNS"

  Scenario: An audit log that cannot be written is AuditUnavailable
    When I try to append to an audit log whose path is blocked by a file
    Then the error is AuditUnavailable and says no privileged action runs without an audit record and to set SAS_AUDIT_FILE

  Scenario: readAudit filters, returns [] for a missing file, and names a damaged line
    When I append one ok and one denied audit entry from another driver, then damage the file
    Then readAudit filters by outcome, driver and kind and run id, and returns [] for a missing file
    And readAudit names the line of the damaged record

  # ---- running the clean-up (cleanup.spec.ts) ----

  Scenario: Clean-up undoes newest first, one at a time
    When I register three clean-ups that record their order and run the clean-up
    Then the clean-up undoes newest first, one at a time, reports ok and leaves nothing pending

  Scenario: A failing undo does not stop the others and is reported, not swallowed
    When I register a failing clean-up between two working ones and run runAndThrow
    Then the other clean-ups still ran and the CleanupFailed lists each failure without the password

  Scenario: Clean-up runs even when the test failed, and running it twice does not repeat undone work
    When I register one clean-up and run the clean-up concurrently and then again
    Then the undo ran exactly once

  Scenario: An undo that runs out of time is asked to stop; the rest continue when it stops
    When I register a slow clean-up that stops when aborted, behind a working one, and run the clean-up
    Then the slow undo was asked to stop, is marked timeout, and the rest continued

  Scenario: An undo that ignores the abort is waited for only for the grace time; the remaining ones are not started
    When I register a clean-up that ignores the abort signal behind one that never starts, and run the clean-up
    Then the run waited only the grace time, the remaining undo was not started and is marked not-attempted

  Scenario: SAS_CLEANUP_TIMEOUT_MS and SAS_CLEANUP_GRACE_MS set the limits; nonsense is refused
    When a clean-up registry is configured from SAS_CLEANUP_TIMEOUT_MS 60 and SAS_CLEANUP_GRACE_MS 10 with a stuck undo
    Then the clean-up finished within the configured limits
    And a clean-up timeout of 0 is refused

  # ---- the orphan record (cleanup.spec.ts) ----

  Scenario: A registration writes a created line at once
    When I register a created object with an id in the orphan record
    Then a created line is written at once with run id, environment, driver, type, name, id and test

  Scenario: A removal closes an orphan; a failed or unfinished one stays an orphan
    When I register one removable and one failing object and run the clean-up
    Then the failed object stays an orphan and the event log shows created, created, removed

  Scenario: findOrphans returns only those older than the limit, oldest first, with their age; the sweeper closes one with recordClosed
    When I record created objects of different ages and close one as removed and one as kept
    Then findOrphans returns only those older than the limit, oldest first, with their age, grouped by run
    And closing an orphan with recordClosed removes it from the list

  Scenario: The same name in another run, environment or type is a different object
    When I record the same name in another run, environment and type and close only one of them
    Then the same name in another run, environment or type counts as a different orphan

  Scenario: No orphan file means no orphans; a damaged line is an error naming it
    Then a state folder with no orphan file has no orphans
    When I register an object and then damage the orphan record
    Then findOrphans fails naming the damaged line

  Scenario: Orphan names are scrubbed of credential-looking text; the file is owner-only; the folder default is .sas-state
    When I record a created object whose name carries credential-looking text
    Then the orphan record is scrubbed of the password, is owner-only, and its default folder is .sas-state

  Scenario: stateDir false writes no orphan record
    When I register an object on a registry with stateDir disabled and run the clean-up
    Then the clean-up report is ok and no orphan record was needed

  # ---- the run id (runContext.spec.ts) ----

  Scenario: The run id is a UTC timestamp plus 4 random hex digits and its time reads back
    Then a run id generated for 2026-10-23 21:45:01 UTC with bytes a3 f9 is 261023214501a3f9 and its time reads back

  Scenario: SAS_RUN_ID is honoured; an id with separators or spaces is refused
    Then SAS_RUN_ID ci4711 is honoured as the run id
    And run ids with an underscore, dash, space, too short, too long or a path are refused

  Scenario: initRunContext exports SAS_RUN_ID so workers share it, and getRunContext returns the same one
    Then initRunContext exports SAS_RUN_ID, getRunContext returns the same context, and a new context re-reads the exported id

  # ---- the test namespace (runContext.spec.ts) ----

  Scenario: ns(Users) is AUTO_<runId>_Users; ns() is the prefix
    Then ns of Users is AUTO_<runId>_Users and ns with no name is the namespace prefix

  Scenario: A namespace name with separators, dot-dot or a bad first character is refused
    Then namespace names with separators, dot-dot or a bad first character are refused, and a name with spaces, dots, dashes and underscores is kept

  Scenario: SAS_NAMESPACE_PATTERN needs {runId} once and a literal start of 3+ characters
    Then SAS_NAMESPACE_PATTERN TST_{runId} changes the namespace, and patterns without {runId} once or a literal start of 3+ characters are refused


  Scenario: targetInNamespace matches any path segment at a boundary, case-insensitively, never dot-dot or empty
    Then targetInNamespace matches any path segment at an underscore or end boundary, case-insensitively, and never dot-dot or empty targets

  # ---- the correlation id (runContext.spec.ts) ----

  # TODO(converter): the spec's "outside a test getCorrelationId() is undefined" assertion cannot be expressed in a
  # scenario - a scenario always runs inside a test, and the fixtures wrap it in a correlation scope, so the active
  # id is always present here. The scenario asserts the in-scope behaviour and the scope override instead.
  Scenario: Inside a test the correlation id is the active one; outside it is the run's own
    Then inside a correlation scope the run reports the active correlation id, and outside it reports its own

  # ---- evidence (runContext.spec.ts) ----

  Scenario: SAS_EVIDENCE failure captures only for a failed test; on always; off never; anything else is an error
    Then the evidence mode defaults to failure, on always captures, off never captures, and another value is an error

  Scenario: The evidence folder is <SAS_EVIDENCE_DIR>/<runId>, and a label can never climb out of it
    When I ask the run for evidence paths with climbing labels
    Then every evidence file stays inside the run evidence folder with a timestamped safe name, and the folder exists
    And an evidence extension that climbs out or is too long is refused

  Scenario: Old runs' evidence is pruned after SAS_EVIDENCE_RETENTION_DAYS; the current run and foreign folders are never touched; 0 keeps everything
    When old, recent, current and foreign evidence folders exist and I prune with a retention of 2 days
    Then only the old run folder is pruned; the recent, current and foreign folders remain
    And a retention of 0 keeps everything and a negative retention is refused
