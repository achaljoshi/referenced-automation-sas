Feature: Desktop inspect, doctor and locatorFor
  Internal desktop cases converted from the plain specs under tests/desktop/ (Phase 2b). Each scenario runs the
  original spec test body, with its original assertions, through the desktop internal steps.

  # From tests/desktop/inspect.spec.ts (23 tests)

  Scenario: locatorFor: a locator to paste, from the most stable property › automation id first, then role + name, then name, then role + class, then role
    When I run the desktop internal case "inspect:locatorFor: a locator to paste, from the most stable property › automation id first, then role + name, then name, then role + class, then role"
    Then the desktop internal case passes

  Scenario: locatorFor: a locator to paste, from the most stable property › quotes and backslashes in names are escaped so the line pastes into code
    When I run the desktop internal case "inspect:locatorFor: a locator to paste, from the most stable property › quotes and backslashes in names are escaped so the line pastes into code"
    Then the desktop internal case passes

  Scenario: locatorFor: a locator to paste, from the most stable property › every locator printed finds exactly that control again
    When I run the desktop internal case "inspect:locatorFor: a locator to paste, from the most stable property › every locator printed finds exactly that control again"
    Then the desktop internal case passes

  Scenario: inspect output › windows lists every window with its process; inspect prints every control with name, id, type, class and a locator, indented by depth
    When I run the desktop internal case "inspect:inspect output › windows lists every window with its process; inspect prints every control with name, id, type, class and a locator, indented by depth"
    Then the desktop internal case passes

  Scenario: inspect output › a password field is marked and nothing it holds is printed; a disabled control is flagged
    When I run the desktop internal case "inspect:inspect output › a password field is marked and nothing it holds is printed; a disabled control is flagged"
    Then the desktop internal case passes

  Scenario: inspect output › a window with nothing visible to UI Automation says it may be the Java Access Bridge
    When I run the desktop internal case "inspect:inspect output › a window with nothing visible to UI Automation says it may be the Java Access Bridge"
    Then the desktop internal case passes

  Scenario: inspect output › no matching window is explained
    When I run the desktop internal case "inspect:inspect output › no matching window is explained"
    Then the desktop internal case passes

  Scenario: inspect output › --app: smc and eg are shortcuts, anything else is a title pattern, a bad pattern is an error
    When I run the desktop internal case "inspect:inspect output › --app: smc and eg are shortcuts, anything else is a title pattern, a bad pattern is an error"
    Then the desktop internal case passes

  Scenario: doctor › a healthy desktop: every check passes, with the facts behind each
    When I run the desktop internal case "inspect:doctor › a healthy desktop: every check passes, with the facts behind each"
    Then the desktop internal case passes

  Scenario: doctor › a Java window that UI Automation cannot see: says exactly that, with jabswitch -enable and a restart
    When I run the desktop internal case "inspect:doctor › a Java window that UI Automation cannot see: says exactly that, with jabswitch -enable and a restart"
    Then the desktop internal case passes

  Scenario: doctor › the same window with the bridge enabled passes
    When I run the desktop internal case "inspect:doctor › the same window with the bridge enabled passes"
    Then the desktop internal case passes

  Scenario: doctor › no Java window open and the bridge not enabled on this machine: a warning with the instructions, not a failure
    When I run the desktop internal case "inspect:doctor › no Java window open and the bridge not enabled on this machine: a warning with the instructions, not a failure"
    Then the desktop internal case passes

  Scenario: doctor › a locked desktop, a non-interactive session and a missing COM class are failures with a hint each
    When I run the desktop internal case "inspect:doctor › a locked desktop, a non-interactive session and a missing COM class are failures with a hint each"
    Then the desktop internal case passes

  Scenario: doctor › program paths: unset ones warn, wrong ones fail, existing ones pass (the check of files is injectable)
    When I run the desktop internal case "inspect:doctor › program paths: unset ones warn, wrong ones fail, existing ones pass (the check of files is injectable)"
    Then the desktop internal case passes

  Scenario: doctor › when the bridge does not answer the doctor stops there and says what to look at
    When I run the desktop internal case "inspect:doctor › when the bridge does not answer the doctor stops there and says what to look at"
    Then the desktop internal case passes

  Scenario: doctor › the Java Access Bridge hint names the jabswitch it found, else where to look
    When I run the desktop internal case "inspect:doctor › the Java Access Bridge hint names the jabswitch it found, else where to look"
    Then the desktop internal case passes

  Scenario: the sas-desktop-inspect command (built stand-in, --simulator) › --help and no arguments print the usage
    When I run the desktop internal case "inspect:the sas-desktop-inspect command (built stand-in, --simulator) › --help and no arguments print the usage"
    Then the desktop internal case passes

  Scenario: the sas-desktop-inspect command (built stand-in, --simulator) › inspect --app smc prints the controls and ready-to-paste locators
    When I run the desktop internal case "inspect:the sas-desktop-inspect command (built stand-in, --simulator) › inspect --app smc prints the controls and ready-to-paste locators"
    Then the desktop internal case passes

  Scenario: the sas-desktop-inspect command (built stand-in, --simulator) › windows lists the simulator's windows
    When I run the desktop internal case "inspect:the sas-desktop-inspect command (built stand-in, --simulator) › windows lists the simulator's windows"
    Then the desktop internal case passes

  Scenario: the sas-desktop-inspect command (built stand-in, --simulator) › doctor against the simulator exits 0 and says NOT VERIFIED
    When I run the desktop internal case "inspect:the sas-desktop-inspect command (built stand-in, --simulator) › doctor against the simulator exits 0 and says NOT VERIFIED"
    Then the desktop internal case passes

  Scenario: the sas-desktop-inspect command (built stand-in, --simulator) › bad arguments exit 2 with a message; an unknown command too
    When I run the desktop internal case "inspect:the sas-desktop-inspect command (built stand-in, --simulator) › bad arguments exit 2 with a message; an unknown command too"
    Then the desktop internal case passes

  Scenario: the sas-desktop-inspect command (built stand-in, --simulator) › --print-bridge says where the script is and the hash this version expects
    When I run the desktop internal case "inspect:the sas-desktop-inspect command (built stand-in, --simulator) › --print-bridge says where the script is and the hash this version expects"
    Then the desktop internal case passes

  Scenario: the sas-desktop-inspect command (built stand-in, --simulator) › without --simulator on a machine that is not Windows, doctor reports what works here and what does not, and is not an error
    When I run the desktop internal case "inspect:the sas-desktop-inspect command (built stand-in, --simulator) › without --simulator on a machine that is not Windows, doctor reports what works here and what does not, and is not an error"
    Then the desktop internal case passes
