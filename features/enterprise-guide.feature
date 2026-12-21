Feature: Enterprise Guide: COM route and UI route
  Internal desktop cases converted from the plain specs under tests/desktop/ (Phase 2b). Each scenario runs the
  original spec test body, with its original assertions, through the desktop internal steps.

  # From tests/desktop/enterpriseGuideCom.spec.ts (15 tests)

  Scenario: ProgID discovery › versions sort newest first, numerically (7.15 before 7.1, 8.3 before 7.15)
    When I run the desktop internal case "enterpriseGuideCom:ProgID discovery › versions sort newest first, numerically (7.15 before 7.1, 8.3 before 7.15)"
    Then the desktop internal case passes

  Scenario: ProgID discovery › SAS_EG_PROGID wins and nothing is probed
    When I run the desktop internal case "enterpriseGuideCom:ProgID discovery › SAS_EG_PROGID wins and nothing is probed"
    Then the desktop internal case passes

  Scenario: ProgID discovery › without a setting the newest registered version is found by listing the registry
    When I run the desktop internal case "enterpriseGuideCom:ProgID discovery › without a setting the newest registered version is found by listing the registry"
    Then the desktop internal case passes

  Scenario: ProgID discovery › when the registry cannot be listed the known versions are tried newest first
    When I run the desktop internal case "enterpriseGuideCom:ProgID discovery › when the registry cannot be listed the known versions are tried newest first"
    Then the desktop internal case passes

  Scenario: ProgID discovery › nothing registered: the message names what was tried and the 32-bit PowerShell
    When I run the desktop internal case "enterpriseGuideCom:ProgID discovery › nothing registered: the message names what was tried and the 32-bit PowerShell"
    Then the desktop internal case passes

  Scenario: ProgID discovery › an allow-list that excludes Enterprise Guide is reported as such, not as "not installed"
    When I run the desktop internal case "enterpriseGuideCom:ProgID discovery › an allow-list that excludes Enterprise Guide is reported as such, not as \"not installed\""
    Then the desktop internal case passes

  Scenario: SasEnterpriseGuide (COM) › connect activates the profile; open, list, run, read the logs, export, save and quit - through the object model only
    When I run the desktop internal case "enterpriseGuideCom:SasEnterpriseGuide (COM) › connect activates the profile; open, list, run, read the logs, export, save and quit - through the object model only"
    Then the desktop internal case passes

  Scenario: SasEnterpriseGuide (COM) › a process flow runs on its own: only its programs run
    When I run the desktop internal case "enterpriseGuideCom:SasEnterpriseGuide (COM) › a process flow runs on its own: only its programs run"
    Then the desktop internal case passes

  Scenario: SasEnterpriseGuide (COM) › a program that fails is reported as Error with its count of ERROR lines; without a status member the log decides
    When I run the desktop internal case "enterpriseGuideCom:SasEnterpriseGuide (COM) › a program that fails is reported as Error with its count of ERROR lines; without a status member the log decides"
    Then the desktop internal case passes

  Scenario: SasEnterpriseGuide (COM) › without a status member a program that has not run is Unknown, not Succeeded
    When I run the desktop internal case "enterpriseGuideCom:SasEnterpriseGuide (COM) › without a status member a program that has not run is Unknown, not Succeeded"
    Then the desktop internal case passes

  Scenario: SasEnterpriseGuide (COM) › errors say what is wrong: unknown project, unknown program, no project open, unknown profile
    When I run the desktop internal case "enterpriseGuideCom:SasEnterpriseGuide (COM) › errors say what is wrong: unknown project, unknown program, no project open, unknown profile"
    Then the desktop internal case passes

  Scenario: SasEnterpriseGuide (COM) › opening a second project closes the first; quit is safe to call twice
    When I run the desktop internal case "enterpriseGuideCom:SasEnterpriseGuide (COM) › opening a second project closes the first; quit is safe to call twice"
    Then the desktop internal case passes

  Scenario: SasEnterpriseGuide (COM) › guard: each driver method is ONE guarded operation with the right kind and target (not the dozen COM calls inside it)
    When I run the desktop internal case "enterpriseGuideCom:SasEnterpriseGuide (COM) › guard: each driver method is ONE guarded operation with the right kind and target (not the dozen COM calls inside it)"
    Then the desktop internal case passes

  Scenario: SasEnterpriseGuide (COM) › guard: a refused runProject never reaches Enterprise Guide, and the refusal is recorded
    When I run the desktop internal case "enterpriseGuideCom:SasEnterpriseGuide (COM) › guard: a refused runProject never reaches Enterprise Guide, and the refusal is recorded"
    Then the desktop internal case passes

  Scenario: SasEnterpriseGuide (COM) › a COM failure of a long run is an error with the server message, and a dead server is SESSION_LOST
    When I run the desktop internal case "enterpriseGuideCom:SasEnterpriseGuide (COM) › a COM failure of a long run is an error with the server message, and a dead server is SESSION_LOST"
    Then the desktop internal case passes

  # From tests/desktop/enterpriseGuideUi.spec.ts (15 tests)

  Scenario: Enterprise Guide UI (dialogs toplevel, rejection messagebox) › connect: Connect button, profile, logon dialog, connected
    When I run the desktop internal case "enterpriseGuideUi:Enterprise Guide UI (dialogs toplevel, rejection messagebox) › connect: Connect button, profile, logon dialog, connected"
    Then the desktop internal case passes

  Scenario: Enterprise Guide UI (dialogs toplevel, rejection messagebox) › a rejected password is LogonRejected, cleaned up, tried once - never retried
    When I run the desktop internal case "enterpriseGuideUi:Enterprise Guide UI (dialogs toplevel, rejection messagebox) › a rejected password is LogonRejected, cleaned up, tried once - never retried"
    Then the desktop internal case passes

  Scenario: Enterprise Guide UI (dialogs toplevel, rejection inline) › connect: Connect button, profile, logon dialog, connected
    When I run the desktop internal case "enterpriseGuideUi:Enterprise Guide UI (dialogs toplevel, rejection inline) › connect: Connect button, profile, logon dialog, connected"
    Then the desktop internal case passes

  Scenario: Enterprise Guide UI (dialogs toplevel, rejection inline) › a rejected password is LogonRejected, cleaned up, tried once - never retried
    When I run the desktop internal case "enterpriseGuideUi:Enterprise Guide UI (dialogs toplevel, rejection inline) › a rejected password is LogonRejected, cleaned up, tried once - never retried"
    Then the desktop internal case passes

  Scenario: Enterprise Guide UI (dialogs owned, rejection messagebox) › connect: Connect button, profile, logon dialog, connected
    When I run the desktop internal case "enterpriseGuideUi:Enterprise Guide UI (dialogs owned, rejection messagebox) › connect: Connect button, profile, logon dialog, connected"
    Then the desktop internal case passes

  Scenario: Enterprise Guide UI (dialogs owned, rejection messagebox) › a rejected password is LogonRejected, cleaned up, tried once - never retried
    When I run the desktop internal case "enterpriseGuideUi:Enterprise Guide UI (dialogs owned, rejection messagebox) › a rejected password is LogonRejected, cleaned up, tried once - never retried"
    Then the desktop internal case passes

  Scenario: Enterprise Guide UI (dialogs owned, rejection inline) › connect: Connect button, profile, logon dialog, connected
    When I run the desktop internal case "enterpriseGuideUi:Enterprise Guide UI (dialogs owned, rejection inline) › connect: Connect button, profile, logon dialog, connected"
    Then the desktop internal case passes

  Scenario: Enterprise Guide UI (dialogs owned, rejection inline) › a rejected password is LogonRejected, cleaned up, tried once - never retried
    When I run the desktop internal case "enterpriseGuideUi:Enterprise Guide UI (dialogs owned, rejection inline) › a rejected password is LogonRejected, cleaned up, tried once - never retried"
    Then the desktop internal case passes

  Scenario: Enterprise Guide UI: projects and programs › openProject uses Ctrl+O and the standard Open dialog, then waits until the window carries the project name
    When I run the desktop internal case "enterpriseGuideUi:Enterprise Guide UI: projects and programs › openProject uses Ctrl+O and the standard Open dialog, then waits until the window carries the project name"
    Then the desktop internal case passes

  Scenario: Enterprise Guide UI: projects and programs › a file that does not exist is an error with the dialog's message, and the dialog is closed
    When I run the desktop internal case "enterpriseGuideUi:Enterprise Guide UI: projects and programs › a file that does not exist is an error with the dialog's message, and the dialog is closed"
    Then the desktop internal case passes

  Scenario: Enterprise Guide UI: projects and programs › runProgram selects the node, runs it, waits until it has finished (not before) and returns the log and results
    When I run the desktop internal case "enterpriseGuideUi:Enterprise Guide UI: projects and programs › runProgram selects the node, runs it, waits until it has finished (not before) and returns the log and results"
    Then the desktop internal case passes

  Scenario: Enterprise Guide UI: projects and programs › a program that never finishes fails with its name after the timeout, not later
    When I run the desktop internal case "enterpriseGuideUi:Enterprise Guide UI: projects and programs › a program that never finishes fails with its name after the timeout, not later"
    Then the desktop internal case passes

  Scenario: Enterprise Guide UI: projects and programs › a very short program that finishes before it can be seen running is still read after the start grace
    When I run the desktop internal case "enterpriseGuideUi:Enterprise Guide UI: projects and programs › a very short program that finishes before it can be seen running is still read after the start grace"
    Then the desktop internal case passes

  Scenario: Enterprise Guide UI: projects and programs › a dialog handler deals with a prompt that appears in front of a step, once, without sleeping
    When I run the desktop internal case "enterpriseGuideUi:Enterprise Guide UI: projects and programs › a dialog handler deals with a prompt that appears in front of a step, once, without sleeping"
    Then the desktop internal case passes

  Scenario: Enterprise Guide UI: projects and programs › launching without SAS_EG_PATH says what to set
    When I run the desktop internal case "enterpriseGuideUi:Enterprise Guide UI: projects and programs › launching without SAS_EG_PATH says what to set"
    Then the desktop internal case passes
