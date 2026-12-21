Feature: Desktop waiting: actions wait for controls
  Internal desktop cases converted from the plain specs under tests/desktop/ (Phase 2b). Each scenario runs the
  original spec test body, with its original assertions, through the desktop internal steps.

  # From tests/desktop/waiting.spec.ts (12 tests)

  Scenario: actions wait for the control (no sleeps in the test) › a control that appears 250 ms late is clicked as soon as it is there - not before, not much after
    When I run the desktop internal case "waiting:actions wait for the control (no sleeps in the test) › a control that appears 250 ms late is clicked as soon as it is there - not before, not much after"
    Then the desktop internal case passes

  Scenario: actions wait for the control (no sleeps in the test) › waiting is polling, bounded: a control that never comes costs the timeout and one request per poll, not a flood
    When I run the desktop internal case "waiting:actions wait for the control (no sleeps in the test) › waiting is polling, bounded: a control that never comes costs the timeout and one request per poll, not a flood"
    Then the desktop internal case passes

  Scenario: actions wait for the control (no sleeps in the test) › a control that exists but is disabled is waited for until it is enabled; one that stays disabled says so
    When I run the desktop internal case "waiting:actions wait for the control (no sleeps in the test) › a control that exists but is disabled is waited for until it is enabled; one that stays disabled says so"
    Then the desktop internal case passes

  Scenario: actions wait for the control (no sleeps in the test) › an action waits for the application to be idle BEFORE acting, and again AFTER
    When I run the desktop internal case "waiting:actions wait for the control (no sleeps in the test) › an action waits for the application to be idle BEFORE acting, and again AFTER"
    Then the desktop internal case passes

  Scenario: actions wait for the control (no sleeps in the test) › a hung application is an error naming the process, not a silent hang
    When I run the desktop internal case "waiting:actions wait for the control (no sleeps in the test) › a hung application is an error naming the process, not a silent hang"
    Then the desktop internal case passes

  Scenario: actions wait for the control (no sleeps in the test) › without the pid known to the bridge (no such process) the wait is skipped, and the control wait decides
    When I run the desktop internal case "waiting:actions wait for the control (no sleeps in the test) › without the pid known to the bridge (no such process) the wait is skipped, and the control wait decides"
    Then the desktop internal case passes

  Scenario: NOT_FOUND mid-transition is retried (bounded) › a control whose handle goes stale twice (the application rebuilt its tree) is resolved again and the step succeeds once
    When I run the desktop internal case "waiting:NOT_FOUND mid-transition is retried (bounded) › a control whose handle goes stale twice (the application rebuilt its tree) is resolved again and the step succeeds once"
    Then the desktop internal case passes

  Scenario: NOT_FOUND mid-transition is retried (bounded) › a control that keeps vanishing is an error after a bounded number of rounds - not an endless loop
    When I run the desktop internal case "waiting:NOT_FOUND mid-transition is retried (bounded) › a control that keeps vanishing is an error after a bounded number of rounds - not an endless loop"
    Then the desktop internal case passes

  Scenario: NOT_FOUND mid-transition is retried (bounded) › a window that closes under the step is not found any more: the error says what is on the screen instead of hanging
    When I run the desktop internal case "waiting:NOT_FOUND mid-transition is retried (bounded) › a window that closes under the step is not found any more: the error says what is on the screen instead of hanging"
    Then the desktop internal case passes

  Scenario: a locked desktop › is SESSION_LOST at once - not retried, not waited for
    When I run the desktop internal case "waiting:a locked desktop › is SESSION_LOST at once - not retried, not waited for"
    Then the desktop internal case passes

  Scenario: fill, select, expand, check and press wait for their control too, and check() twice is safe
    When I run the desktop internal case "waiting:fill, select, expand, check and press wait for their control too, and check() twice is safe"
    Then the desktop internal case passes

  Scenario: fill with verify fails when the control kept something else
    When I run the desktop internal case "waiting:fill with verify fails when the control kept something else"
    Then the desktop internal case passes
