# Converted from examples/eg_run_project.sasrec.json by sas-desktop-to-playwright.
# Review before committing:
#  - reads SAS_EG_PROFILE, SAS_USER, SAS_PASSWORD from the environment (.env.<name> / CI variables); none of those values is stored here
#  - session: egApp (the recording contains the logon): the program is launched and NOT logged on; the recorded logon steps run once - never retry a logon with a rejected password, it can lock the account
#  - no waits are needed: every step waits for its control to exist and for the program to go idle
#  - one scenario run per Examples row; the first row holds the values that were recorded
#  - event 2: the "Tip of the Day" dialog is closed whenever it appears (a Given step at the top of the scenario)
#  - event 5: the connection profile is read from SAS_EG_PROFILE: the recorded profile name identifies a server and is not stored here
#  - event 9: the user ID is read from SAS_USER, not stored here
#  - event 10: what was typed into "Password:" was never recorded: the step reads SAS_PASSWORD from the environment
@generated @sas-desktop
Feature: Recorded: eg_run_project_data

  Scenario Outline: Recorded eg_run_project_data
    Given SAS Enterprise Guide is open
    Given Enterprise Guide closes the "Tip of the Day" dialog whenever one appears
    # event 3
    When I click the button named "Connect"
    # event 5
    When I switch to the window "Select Profile"
    # event 5
    When I select the item named "{{env:SAS_EG_PROFILE}}"
    # event 6
    When I click the button named "OK"
    # event 9
    When I switch to the window "SAS Logon"
    # event 9
    When I enter "{{env:SAS_USER}}" in the field named "User ID:"
    # event 10
    When I enter the secret "SAS_PASSWORD" in the field named "Password:"
    # event 10
    When I press the keys "{ENTER}"
    # event 11
    When I click the button named "OK"
    # event 13
    When I switch back to the main window
    # event 13
    When I press the keys "^o"
    # event 15
    When I switch to the window "Open"
    # event 15
    When I enter "<fileName>" in the field named "File name:"
    # event 16
    When I click the button named "Open"
    # event 18
    When I switch back to the main window
    # event 18
    When I select the item named "<mainFlowItem>"
    # event 19
    When I click the button named "Run"
    Then the log of the program "<mainFlowItem>" contains "PROCEDURE MEANS"

    Examples:
      | fileName | mainFlowItem |
      | C:\\Projects\\Sales.egp | Summary |
