Feature: Desktop strict locators and fallbacks
  Internal desktop cases converted from the plain specs under tests/desktop/ (Phase 2b). Each scenario runs the
  original spec test body, with its original assertions, through the desktop internal steps.

  # From tests/desktop/locator.spec.ts (14 tests)

  Scenario: strict locators › a locator that matches more than one control is an error that lists them - for actions AND for reads
    When I run the desktop internal case "locator:strict locators › a locator that matches more than one control is an error that lists them - for actions AND for reads"
    Then the desktop internal case passes

  Scenario: strict locators › first(), last() and nth() choose on purpose; out of range is not found
    When I run the desktop internal case "locator:strict locators › first(), last() and nth() choose on purpose; out of range is not found"
    Then the desktop internal case passes

  Scenario: strict locators › chaining from a container makes an ambiguous name unique
    When I run the desktop internal case "locator:strict locators › chaining from a container makes an ambiguous name unique"
    Then the desktop internal case passes

  Scenario: strict locators › getByName: exact by default, a part of the name with exact:false, a RegExp by pattern; getByRole, getByAutomationId, getByText, getByClassName
    When I run the desktop internal case "locator:strict locators › getByName: exact by default, a part of the name with exact:false, a RegExp by pattern; getByRole, getByAutomationId, getByText, getByClassName"
    Then the desktop internal case passes

  Scenario: strict locators › nothing is looked up until you act: building locators sends no request
    When I run the desktop internal case "locator:strict locators › nothing is looked up until you act: building locators sends no request"
    Then the desktop internal case passes

  Scenario: strict locators › descriptions say what a locator looks for
    When I run the desktop internal case "locator:strict locators › descriptions say what a locator looks for"
    Then the desktop internal case passes

  Scenario: window locators › a string is the exact title, a RegExp a pattern; two matching windows are ambiguous until narrowed
    When I run the desktop internal case "locator:window locators › a string is the exact title, a RegExp a pattern; two matching windows are ambiguous until narrowed"
    Then the desktop internal case passes

  Scenario: window locators › a window of another process is not found through this application
    When I run the desktop internal case "locator:window locators › a window of another process is not found through this application"
    Then the desktop internal case passes

  Scenario: window locators › a dialog owned by a window (a child of it in the UI Automation tree) is found as a window too
    When I run the desktop internal case "locator:window locators › a dialog owned by a window (a child of it in the UI Automation tree) is found as a window too"
    Then the desktop internal case passes

  Scenario: orElse fallbacks (reported, never silent) › the primary wins when it matches: no drift
    When I run the desktop internal case "locator:orElse fallbacks (reported, never silent) › the primary wins when it matches: no drift"
    Then the desktop internal case passes

  Scenario: orElse fallbacks (reported, never silent) › a missing primary falls back after a grace period and the drift is recorded with what was found
    When I run the desktop internal case "locator:orElse fallbacks (reported, never silent) › a missing primary falls back after a grace period and the drift is recorded with what was found"
    Then the desktop internal case passes

  Scenario: orElse fallbacks (reported, never silent) › with fallbacks off an alternative is ignored
    When I run the desktop internal case "locator:orElse fallbacks (reported, never silent) › with fallbacks off an alternative is ignored"
    Then the desktop internal case passes

  Scenario: orElse fallbacks (reported, never silent) › an ambiguous alternative is not used
    When I run the desktop internal case "locator:orElse fallbacks (reported, never silent) › an ambiguous alternative is not used"
    Then the desktop internal case passes

  Scenario: a session with no windows says so
    When I run the desktop internal case "locator:a session with no windows says so"
    Then the desktop internal case passes
