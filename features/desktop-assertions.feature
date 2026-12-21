Feature: Desktop assertions (stand-in desktop)
  Internal desktop cases converted from the plain specs under tests/desktop/ (Phase 2b). Each scenario runs the
  original spec test body, with its original assertions, through the desktop internal steps.

  # From tests/desktop/assertions.spec.ts (12 tests)

  Scenario: desktop assertions retry like Playwright's › toExist waits for a control that appears late, and .not waits for one that goes away
    When I run the desktop internal case "assertions:desktop assertions retry like Playwright's › toExist waits for a control that appears late, and .not waits for one that goes away"
    Then the desktop internal case passes

  Scenario: desktop assertions retry like Playwright's › toBeEnabled waits for a control to become enabled; fails (with the state) when it does not
    When I run the desktop internal case "assertions:desktop assertions retry like Playwright's › toBeEnabled waits for a control to become enabled; fails (with the state) when it does not"
    Then the desktop internal case passes

  Scenario: desktop assertions retry like Playwright's › toHaveText / toContainText: strings and patterns, retried until the text changes
    When I run the desktop internal case "assertions:desktop assertions retry like Playwright's › toHaveText / toContainText: strings and patterns, retried until the text changes"
    Then the desktop internal case passes

  Scenario: desktop assertions retry like Playwright's › toBeSelected and toBeChecked
    When I run the desktop internal case "assertions:desktop assertions retry like Playwright's › toBeSelected and toBeChecked"
    Then the desktop internal case passes

  Scenario: desktop assertions retry like Playwright's › a window's toHaveTitle follows the title as it changes
    When I run the desktop internal case "assertions:desktop assertions retry like Playwright's › a window's toHaveTitle follows the title as it changes"
    Then the desktop internal case passes

  Scenario: "On the screen now" diagnostics when a control is missing › lists the window, the controls with names and ids, and the closest match
    When I run the desktop internal case "assertions:\"On the screen now\" diagnostics when a control is missing › lists the window, the controls with names and ids, and the closest match"
    Then the desktop internal case passes

  Scenario: "On the screen now" diagnostics when a control is missing › an automation id that is missing is matched against ids ("okBtn" -> okButton)
    When I run the desktop internal case "assertions:\"On the screen now\" diagnostics when a control is missing › an automation id that is missing is matched against ids (\"okBtn\" -> okButton)"
    Then the desktop internal case passes

  Scenario: "On the screen now" diagnostics when a control is missing › a password is never shown: not its value, not in the control list, and the field is marked
    When I run the desktop internal case "assertions:\"On the screen now\" diagnostics when a control is missing › a password is never shown: not its value, not in the control list, and the field is marked"
    Then the desktop internal case passes

  Scenario: "On the screen now" diagnostics when a control is missing › toHaveText on a password field never matches and never reveals it, whatever is expected
    When I run the desktop internal case "assertions:\"On the screen now\" diagnostics when a control is missing › toHaveText on a password field never matches and never reveals it, whatever is expected"
    Then the desktop internal case passes

  Scenario: "On the screen now" diagnostics when a control is missing › a window that is missing is described by what IS open
    When I run the desktop internal case "assertions:\"On the screen now\" diagnostics when a control is missing › a window that is missing is described by what IS open"
    Then the desktop internal case passes

  Scenario: "On the screen now" diagnostics when a control is missing › the message is bounded: a window with hundreds of controls lists a few and says how many there are
    When I run the desktop internal case "assertions:\"On the screen now\" diagnostics when a control is missing › the message is bounded: a window with hundreds of controls lists a few and says how many there are"
    Then the desktop internal case passes

  Scenario: closeness: containment is 0, a typo is its distance, unrelated is undefined
    When I run the desktop internal case "assertions:closeness: containment is 0, a typo is its distance, unrelated is undefined"
    Then the desktop internal case passes
