Feature: Desktop owned-files hygiene
  Internal desktop cases converted from the plain specs under tests/desktop/ (Phase 2b). Each scenario runs the
  original spec test body, with its original assertions, through the desktop internal steps.

  # From tests/desktop/hygiene.spec.ts (5 tests)

  Scenario: owned files › they never use the names the repo must not carry (built from pieces so this file does not contain them)
    When I run the desktop internal case "hygiene:owned files › they never use the names the repo must not carry (built from pieces so this file does not contain them)"
    Then the desktop internal case passes

  Scenario: owned files › the NOT VERIFIED statement is in the header of the bridge, of the transports and of the fake apps, and in the docs
    When I run the desktop internal case "hygiene:owned files › the NOT VERIFIED statement is in the header of the bridge, of the transports and of the fake apps, and in the docs"
    Then the desktop internal case passes

  Scenario: owned files › the source reads no environment variable directly: only the shared config does
    When I run the desktop internal case "hygiene:owned files › the source reads no environment variable directly: only the shared config does"
    Then the desktop internal case passes

  Scenario: owned files › no source file contains a password literal or a fixed sleep
    When I run the desktop internal case "hygiene:owned files › no source file contains a password literal or a fixed sleep"
    Then the desktop internal case passes

  Scenario: owned files › the documentation says the things it must, and every file it points at exists
    When I run the desktop internal case "hygiene:owned files › the documentation says the things it must, and every file it points at exists"
    Then the desktop internal case passes
