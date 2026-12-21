Feature: Desktop dialogs, closing and launch/attach
  Internal desktop cases converted from the plain specs under tests/desktop/ (Phase 2b). Each scenario runs the
  original spec test body, with its original assertions, through the desktop internal steps.

  # From tests/desktop/dialogs.spec.ts (14 tests)

  Scenario: dialog handlers (app.onDialog) › a dialog in front of a step is handled first, then the step runs
    When I run the desktop internal case "dialogs:dialog handlers (app.onDialog) › a dialog in front of a step is handled first, then the step runs"
    Then the desktop internal case passes

  Scenario: dialog handlers (app.onDialog) › without a handler the dialog stays and is just another window: nothing dismisses it by itself
    When I run the desktop internal case "dialogs:dialog handlers (app.onDialog) › without a handler the dialog stays and is just another window: nothing dismisses it by itself"
    Then the desktop internal case passes

  Scenario: dialog handlers (app.onDialog) › `times` limits how often a handler fires, and the function it returns removes it
    When I run the desktop internal case "dialogs:dialog handlers (app.onDialog) › `times` limits how often a handler fires, and the function it returns removes it"
    Then the desktop internal case passes

  Scenario: dialog handlers (app.onDialog) › a step aimed AT a window that has a handler is not intercepted (the test may want to look at that dialog)
    When I run the desktop internal case "dialogs:dialog handlers (app.onDialog) › a step aimed AT a window that has a handler is not intercepted (the test may want to look at that dialog)"
    Then the desktop internal case passes

  Scenario: dialog handlers (app.onDialog) › a handler that raises an error fails the step with that error, and later steps are not stuck in "handling"
    When I run the desktop internal case "dialogs:dialog handlers (app.onDialog) › a handler that raises an error fails the step with that error, and later steps are not stuck in \"handling\""
    Then the desktop internal case passes

  Scenario: dialog handlers (app.onDialog) › handlers for several dialogs in a row each run (up to five)
    When I run the desktop internal case "dialogs:dialog handlers (app.onDialog) › handlers for several dialogs in a row each run (up to five)"
    Then the desktop internal case passes

  Scenario: closing and ending applications › close() closes every window, answering a "save changes?" prompt through the handler, and waits until the program is gone
    When I run the desktop internal case "dialogs:closing and ending applications › close() closes every window, answering a \"save changes?\" prompt through the handler, and waits until the program is gone"
    Then the desktop internal case passes

  Scenario: closing and ending applications › close() with an unanswered prompt says which window is still open; force kills the process
    When I run the desktop internal case "dialogs:closing and ending applications › close() with an unanswered prompt says which window is still open; force kills the process"
    Then the desktop internal case passes

  Scenario: closing and ending applications › dispose() also stops a launched program that has no window left (after a cancelled logon) - it used to be left running
    When I run the desktop internal case "dialogs:closing and ending applications › dispose() also stops a launched program that has no window left (after a cancelled logon) - it used to be left running"
    Then the desktop internal case passes

  Scenario: closing and ending applications › dispose() closes a program this framework started, and never one it only attached to
    When I run the desktop internal case "dialogs:closing and ending applications › dispose() closes a program this framework started, and never one it only attached to"
    Then the desktop internal case passes

  Scenario: closing and ending applications › kill is refused by the bridge for a process it did not start or attach to
    When I run the desktop internal case "dialogs:closing and ending applications › kill is refused by the bridge for a process it did not start or attach to"
    Then the desktop internal case passes

  Scenario: launch and attach › launch waits for the window by title (a launcher whose window belongs to another process still works) and reports the window's process
    When I run the desktop internal case "dialogs:launch and attach › launch waits for the window by title (a launcher whose window belongs to another process still works) and reports the window's process"
    Then the desktop internal case passes

  Scenario: launch and attach › launch fails with a TIMEOUT-style message when no window shows up
    When I run the desktop internal case "dialogs:launch and attach › launch fails with a TIMEOUT-style message when no window shows up"
    Then the desktop internal case passes

  Scenario: launch and attach › attach finds a running program by process name, title or pid; none is NOT_FOUND
    When I run the desktop internal case "dialogs:launch and attach › attach finds a running program by process name, title or pid; none is NOT_FOUND"
    Then the desktop internal case passes
