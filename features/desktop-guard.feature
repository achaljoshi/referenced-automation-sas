Feature: Desktop OperationGuard consultation
  Internal desktop cases converted from the plain specs under tests/desktop/ (Phase 2b). Each scenario runs the
  original spec test body, with its original assertions, through the desktop internal steps.

  # From tests/desktop/guard.spec.ts (8 tests)

  Scenario: the OperationGuard is consulted for mutating operations › each action asks first with its kind, the driver and a description of its target; the outcome is recorded
    When I run the desktop internal case "guard:the OperationGuard is consulted for mutating operations › each action asks first with its kind, the driver and a description of its target; the outcome is recorded"
    Then the desktop internal case passes

  Scenario: the OperationGuard is consulted for mutating operations › reads do not ask: exists, count, text, info, snapshot, windows, waitFor
    When I run the desktop internal case "guard:the OperationGuard is consulted for mutating operations › reads do not ask: exists, count, text, info, snapshot, windows, waitFor"
    Then the desktop internal case passes

  Scenario: the OperationGuard is consulted for mutating operations › a refusal stops the step before the application is touched, is recorded as denied, and reaches the caller unchanged
    When I run the desktop internal case "guard:the OperationGuard is consulted for mutating operations › a refusal stops the step before the application is touched, is recorded as denied, and reaches the caller unchanged"
    Then the desktop internal case passes

  Scenario: the OperationGuard is consulted for mutating operations › a step that fails is recorded as error
    When I run the desktop internal case "guard:the OperationGuard is consulted for mutating operations › a step that fails is recorded as error"
    Then the desktop internal case passes

  Scenario: the OperationGuard is consulted for mutating operations › closing a window is an update and killing a process is destructive; launching and attaching are reads
    When I run the desktop internal case "guard:the OperationGuard is consulted for mutating operations › closing a window is an update and killing a process is destructive; launching and attaching are reads"
    Then the desktop internal case passes

  Scenario: the OperationGuard is consulted for mutating operations › kill is destructive and denied kills nothing
    When I run the desktop internal case "guard:the OperationGuard is consulted for mutating operations › kill is destructive and denied kills nothing"
    Then the desktop internal case passes

  Scenario: the OperationGuard is consulted for mutating operations › a higher-level operation is judged ONCE: the low-level steps inside it do not ask again
    When I run the desktop internal case "guard:the OperationGuard is consulted for mutating operations › a higher-level operation is judged ONCE: the low-level steps inside it do not ask again"
    Then the desktop internal case passes

  Scenario: the OperationGuard is consulted for mutating operations › the default guard allows everything and records nothing
    When I run the desktop internal case "guard:the OperationGuard is consulted for mutating operations › the default guard allows everything and records nothing"
    Then the desktop internal case passes
