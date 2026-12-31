# Converted from examples/smc_create_user.sasrec.json by sas-desktop-to-playwright.
# Review before committing:
#  - reads SAS_SMC_PROFILE, SAS_USER, SAS_PASSWORD from the environment (.env.<name> / CI variables); none of those values is stored here
#  - session: smcApp (the recording contains the logon): the program is launched and NOT logged on; the recorded logon steps run once - never retry a logon with a rejected password, it can lock the account
#  - no waits are needed: every step waits for its control to exist and for the program to go idle
#  - event 2: the connection profile is read from SAS_SMC_PROFILE: the recorded profile name identifies a server and is not stored here
#  - event 6: the user ID is read from SAS_USER, not stored here
#  - event 7: what was typed into "Password:" was never recorded: the step reads SAS_PASSWORD from the environment
@generated @sas-desktop
Feature: Recorded: smc_create_user

  Scenario: Recorded smc_create_user
    Given SAS Management Console is open
    # event 2
    When I switch to the window "Connection Profile"
    # event 2
    When I select the item named "{{env:SAS_SMC_PROFILE}}"
    # event 3
    When I click the button named "OK"
    # event 6
    When I switch to the window "Log On"
    # event 6
    When I enter "{{env:SAS_USER}}" in the field named "User ID:"
    # event 7
    When I enter the secret "SAS_PASSWORD" in the field named "Password:"
    # event 7
    When I press the keys "{ENTER}"
    # event 8
    When I click the button named "OK"
    # event 11
    When I switch back to the main window
    # event 11
    When I expand the item named "Environment Management"
    # event 12
    When I select the item named "User Manager"
    # event 13
    When I click the button named "New User..."
    # event 15
    When I switch to the window "New User Properties"
    # event 15
    When I enter "AUTO_demo_user" in the field named "Name:"
    # event 16
    When I enter "AUTO demo user" in the field named "Display Name:"
    # event 17
    When I click the button named "OK"
    # event 18
    When I switch back to the main window
    Then the control named "AUTO_demo_user" is shown
