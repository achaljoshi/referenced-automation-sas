Feature: Desktop secret detection and secret-field typing
  Internal desktop cases converted from the plain specs under tests/desktop/ (Phase 2b). Each scenario runs the
  original spec test body, with its original assertions, through the desktop internal steps.

  # From tests/desktop/secrets.spec.ts (9 tests)

  Scenario: what looks secret › names that look like a secret, and names that do not
    When I run the desktop internal case "secrets:what looks secret › names that look like a secret, and names that do not"
    Then the desktop internal case passes

  Scenario: what looks secret › redactCommand and describeCommand hide typed text, keys, values and arguments of a secret command - and only of those
    When I run the desktop internal case "secrets:what looks secret › redactCommand and describeCommand hide typed text, keys, values and arguments of a secret command - and only of those"
    Then the desktop internal case passes

  Scenario: what looks secret › scrub removes given secrets from any text, but not short fragments that would mangle it
    When I run the desktop internal case "secrets:what looks secret › scrub removes given secrets from any text, but not short fragments that would mangle it"
    Then the desktop internal case passes

  Scenario: typing into secret fields › a field the control reports as IsPassword is secret whatever it is called: flagged for the bridge, absent from logs, journal and step details
    When I run the desktop internal case "secrets:typing into secret fields › a field the control reports as IsPassword is secret whatever it is called: flagged for the bridge, absent from logs, journal and step details"
    Then the desktop internal case passes

  Scenario: typing into secret fields › a field with a secret-looking name is secret even without IsPassword; fill({secret:true}) forces it
    When I run the desktop internal case "secrets:typing into secret fields › a field with a secret-looking name is secret even without IsPassword; fill({secret:true}) forces it"
    Then the desktop internal case passes

  Scenario: typing into secret fields › an ordinary field is logged (so a test can be followed) and is not flagged
    When I run the desktop internal case "secrets:typing into secret fields › an ordinary field is logged (so a test can be followed) and is not flagged"
    Then the desktop internal case passes

  Scenario: typing into secret fields › press() of a secret is masked too, and verify is never done for a secret (it would read the password back)
    When I run the desktop internal case "secrets:typing into secret fields › press() of a secret is masked too, and verify is never done for a secret (it would read the password back)"
    Then the desktop internal case passes

  Scenario: typing into secret fields › a failure while typing a secret does not put it in the error or the log
    When I run the desktop internal case "secrets:typing into secret fields › a failure while typing a secret does not put it in the error or the log"
    Then the desktop internal case passes

  Scenario: typing into secret fields › what a password field holds is never read: info, getText, text(), tree dumps and the inspect output are empty or absent
    When I run the desktop internal case "secrets:typing into secret fields › what a password field holds is never read: info, getText, text(), tree dumps and the inspect output are empty or absent"
    Then the desktop internal case passes
