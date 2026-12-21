Feature: Desktop evidence screenshots
  Internal desktop cases converted from the plain specs under tests/desktop/ (Phase 2b). Each scenario runs the
  original spec test body, with its original assertions, through the desktop internal steps.

  # From tests/desktop/evidence.spec.ts (4 tests)

  Scenario: evidence screenshots › are off unless requested: no screenshot is taken by ordinary steps
    When I run the desktop internal case "evidence:evidence screenshots › are off unless requested: no screenshot is taken by ordinary steps"
    Then the desktop internal case passes

  Scenario: evidence screenshots › a screenshot you ask for is written as a PNG named by its label, for the whole screen or for one control
    When I run the desktop internal case "evidence:evidence screenshots › a screenshot you ask for is written as a PNG named by its label, for the whole screen or for one control"
    Then the desktop internal case passes

  Scenario: evidence screenshots › steps mode takes one after each step that may change something, none after a read
    When I run the desktop internal case "evidence:evidence screenshots › steps mode takes one after each step that may change something, none after a read"
    Then the desktop internal case passes

  Scenario: evidence screenshots › the label is the only text in the file name: a path trick in a label stays inside the folder
    When I run the desktop internal case "evidence:evidence screenshots › the label is the only text in the file name: a path trick in a label stays inside the folder"
    Then the desktop internal case passes
