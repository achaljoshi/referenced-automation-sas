@sas-desktop @real-conformance
Feature: Desktop conformance (the real machine)
  CONFORMANCE of the desktop layer against the REAL machine - no login needed, nothing is changed.
  Converted from tests/real/conformance.spec.ts (Category A). Run it first on a Windows machine
  that has the SAS programs (`npm run doctor`, then `npm run test:conformance`): it checks what the
  stand-in only assumes - that the bridge starts, the desktop is interactive and unlocked, UI
  Automation works and the Enterprise Guide COM class can be created.

  NOT VERIFIED: nobody has run this on a real Windows desktop with the real SAS programs. Where no
  desktop can be reached the scenarios are SKIPPED with the reason, never silently passed;
  `SAS_DESKTOP_SIMULATOR=true npm run test:conformance` runs the same checks against the stand-in
  desktop to show that the checks themselves work. The opt-in is the automatic `realOptIn` fixture
  of this folder's own test (features/real/steps/fixtures.ts), exactly as for the other real features.

  Settings: SAS_DESKTOP_TRANSPORT, SAS_DESKTOP_POWERSHELL, SAS_DESKTOP_SCRIPT_DIR, SAS_COM_PROGIDS, SAS_EG_PROGID, SAS_EG_PROFILE (all in .env.example).

  Scenario: the bridge starts and answers
    Then the bridge ping answers with a bridge name and a positive version

  Scenario: the desktop is interactive, unlocked and visible to UI Automation
    Then the desktop environment is interactive, accessible and UI Automation works, with a non-empty COM allow-list

  @eg-com
  Scenario: the Enterprise Guide COM class can be created
    Then the Enterprise Guide COM class can be created and answers with a version
