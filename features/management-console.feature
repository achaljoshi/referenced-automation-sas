Feature: Management Console flows against the fake application
  Internal desktop cases converted from the plain specs under tests/desktop/ (Phase 2b). Each scenario runs the
  original spec test body, with its original assertions, through the desktop internal steps.

  # From tests/desktop/managementConsole.spec.ts (23 tests)

  Scenario: Management Console (dialogs toplevel, rejection inline) › launch, choose the profile, log on, and reach the navigation tree
    When I run the desktop internal case "managementConsole:Management Console (dialogs toplevel, rejection inline) › launch, choose the profile, log on, and reach the navigation tree"
    Then the desktop internal case passes

  Scenario: Management Console (dialogs toplevel, rejection inline) › a rejected password raises LogonRejected with the application's message, cleans up its dialogs, and tries exactly once
    When I run the desktop internal case "managementConsole:Management Console (dialogs toplevel, rejection inline) › a rejected password raises LogonRejected with the application's message, cleans up its dialogs, and tries exactly once"
    Then the desktop internal case passes

  Scenario: Management Console (dialogs toplevel, rejection messagebox) › launch, choose the profile, log on, and reach the navigation tree
    When I run the desktop internal case "managementConsole:Management Console (dialogs toplevel, rejection messagebox) › launch, choose the profile, log on, and reach the navigation tree"
    Then the desktop internal case passes

  Scenario: Management Console (dialogs toplevel, rejection messagebox) › a rejected password raises LogonRejected with the application's message, cleans up its dialogs, and tries exactly once
    When I run the desktop internal case "managementConsole:Management Console (dialogs toplevel, rejection messagebox) › a rejected password raises LogonRejected with the application's message, cleans up its dialogs, and tries exactly once"
    Then the desktop internal case passes

  Scenario: Management Console (dialogs owned, rejection inline) › launch, choose the profile, log on, and reach the navigation tree
    When I run the desktop internal case "managementConsole:Management Console (dialogs owned, rejection inline) › launch, choose the profile, log on, and reach the navigation tree"
    Then the desktop internal case passes

  Scenario: Management Console (dialogs owned, rejection inline) › a rejected password raises LogonRejected with the application's message, cleans up its dialogs, and tries exactly once
    When I run the desktop internal case "managementConsole:Management Console (dialogs owned, rejection inline) › a rejected password raises LogonRejected with the application's message, cleans up its dialogs, and tries exactly once"
    Then the desktop internal case passes

  Scenario: Management Console (dialogs owned, rejection messagebox) › launch, choose the profile, log on, and reach the navigation tree
    When I run the desktop internal case "managementConsole:Management Console (dialogs owned, rejection messagebox) › launch, choose the profile, log on, and reach the navigation tree"
    Then the desktop internal case passes

  Scenario: Management Console (dialogs owned, rejection messagebox) › a rejected password raises LogonRejected with the application's message, cleans up its dialogs, and tries exactly once
    When I run the desktop internal case "managementConsole:Management Console (dialogs owned, rejection messagebox) › a rejected password raises LogonRejected with the application's message, cleans up its dialogs, and tries exactly once"
    Then the desktop internal case passes

  Scenario: Management Console logon safety › the same rejected credentials are never typed again, even by a second logon() call
    When I run the desktop internal case "managementConsole:Management Console logon safety › the same rejected credentials are never typed again, even by a second logon() call"
    Then the desktop internal case passes

  Scenario: Management Console logon safety › an account that is locked says so (the reason is the application's own text)
    When I run the desktop internal case "managementConsole:Management Console logon safety › an account that is locked says so (the reason is the application's own text)"
    Then the desktop internal case passes

  Scenario: Management Console logon safety › the password is typed into a secret field and appears in no log line, journal entry, error or step detail
    When I run the desktop internal case "managementConsole:Management Console logon safety › the password is typed into a secret field and appears in no log line, journal entry, error or step detail"
    Then the desktop internal case passes

  Scenario: Management Console logon safety › a rejection leaves no password in the error, the log or the journal either
    When I run the desktop internal case "managementConsole:Management Console logon safety › a rejection leaves no password in the error, the log or the journal either"
    Then the desktop internal case passes

  Scenario: Management Console logon safety › without a profile configured and a profile dialog showing, it says which setting to fill in instead of guessing
    When I run the desktop internal case "managementConsole:Management Console logon safety › without a profile configured and a profile dialog showing, it says which setting to fill in instead of guessing"
    Then the desktop internal case passes

  Scenario: Management Console logon safety › a logon that finishes slowly is waited for (the application is busy), not mistaken for a failure
    When I run the desktop internal case "managementConsole:Management Console logon safety › a logon that finishes slowly is waited for (the application is busy), not mistaken for a failure"
    Then the desktop internal case passes

  Scenario: Management Console logon safety › a logon that neither succeeds nor shows a recognisable message is an error - dialog cancelled, not retried
    When I run the desktop internal case "managementConsole:Management Console logon safety › a logon that neither succeeds nor shows a recognisable message is an error - dialog cancelled, not retried"
    Then the desktop internal case passes

  Scenario: Management Console logon safety › launching without SAS_SMC_PATH says what to set
    When I run the desktop internal case "managementConsole:Management Console logon safety › launching without SAS_SMC_PATH says what to set"
    Then the desktop internal case passes

  Scenario: Management Console navigation (plug-in tree) › openPlugin expands the node it sits under and selects the plug-in; children of a collapsed node do not exist until then
    When I run the desktop internal case "managementConsole:Management Console navigation (plug-in tree) › openPlugin expands the node it sits under and selects the plug-in; children of a collapsed node do not exist until then"
    Then the desktop internal case passes

  Scenario: Management Console navigation (plug-in tree) › every named plug-in can be opened
    When I run the desktop internal case "managementConsole:Management Console navigation (plug-in tree) › every named plug-in can be opened"
    Then the desktop internal case passes

  Scenario: Management Console navigation (plug-in tree) › listUsers, findUser, listGroups, listLibraries and serverStatus read what the screens show
    When I run the desktop internal case "managementConsole:Management Console navigation (plug-in tree) › listUsers, findUser, listGroups, listLibraries and serverStatus read what the screens show"
    Then the desktop internal case passes

  Scenario: Management Console navigation (plug-in tree) › a user list switched to Groups and back is read for the right tab each time
    When I run the desktop internal case "managementConsole:Management Console navigation (plug-in tree) › a user list switched to Groups and back is read for the right tab each time"
    Then the desktop internal case passes

  Scenario: Management Console navigation (plug-in tree) › a list that is still filling is read until it is stable, not returned half loaded
    When I run the desktop internal case "managementConsole:Management Console navigation (plug-in tree) › a list that is still filling is read until it is stable, not returned half loaded"
    Then the desktop internal case passes

  Scenario: Management Console and the Java Access Bridge › without the Java Access Bridge the window is empty to UI Automation: the logon fails with what IS on the screen, and diagnoseJava names the symptom
    When I run the desktop internal case "managementConsole:Management Console and the Java Access Bridge › without the Java Access Bridge the window is empty to UI Automation: the logon fails with what IS on the screen, and diagnoseJava names the symptom"
    Then the desktop internal case passes

  Scenario: Management Console and the Java Access Bridge › with the bridge enabled the same window is not suspect
    When I run the desktop internal case "managementConsole:Management Console and the Java Access Bridge › with the bridge enabled the same window is not suspect"
    Then the desktop internal case passes
