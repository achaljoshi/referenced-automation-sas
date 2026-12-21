@sas-desktop @recorder
Feature: Recorder converter and command lines

  Scenario: [cli#1] --help prints the usage; no arguments, an unknown option, a missing file and a bad value are usage errors (...
    Given the recorder check "cli#1" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [cli#2] converts a recording into <out>/<name>.feature and says what it did; what the file reads is listed; the pas...
    Given the recorder check "cli#2" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [cli#3] --out may name a .feature file; --page-objects and the import options are accepted and ignored; --data puts...
    Given the recorder check "cli#3" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [cli#4] a folder converts every .sasrec.json in it; --name needs a single recording
    Given the recorder check "cli#4" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [cli#5] a file that is not a valid recording is refused with its problems (exit 1) and nothing is written
    Given the recorder check "cli#5" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [cli#6] --strict: exit 1 when a human is needed (no assertion, a TODO step), 0 when nothing is; without --strict th...
    Given the recorder check "cli#6" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [cli#7] the same through the real command (node, a separate process)
    Given the recorder check "cli#7" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [cli#8] --help; usage errors; converts a .vbs and a .ps1; --strict
    Given the recorder check "cli#8" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [cli#9] the same through the real command
    Given the recorder check "cli#9" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [cli#10] --help; and every wrong use is a usage error that says what to do
    Given the recorder check "cli#10" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [cli#11] records the scripted session in the stand-in, writes the file, prints the summary and the reminder - and no...
    Given the recorder check "cli#11" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [cli#12] will not overwrite a recording unless told to; the default file name is in SAS_RECORDER_DIR
    Given the recorder check "cli#12" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [cli#13] against a real system the environment must be declared: an unknown one is refused before anything starts, a...
    Given the recorder check "cli#13" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [cli#14] the same through the real command (node, a separate process)
    Given the recorder check "cli#14" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [converter#1] starts with the header comments, then the tag, the Feature and the scenario - values and controls are writt...
    Given the recorder check "converter#1" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [converter#2] every window is switched to once, in the order the steps use it; steps are numbered after the events they c...
    Given the recorder check "converter#2" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [converter#3] the header names the recording, what it reads, the session, and that nothing waits
    Given the recorder check "converter#3" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [converter#4] the feature is tagged and titled after the recording (or --name)
    Given the recorder check "converter#4" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [converter#5] the old import options change nothing: a feature has no imports in any shape
    Given the recorder check "converter#5" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [converter#6] no sleeps, in any shape
    Given the recorder check "converter#6" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [converter#7] typed values are written in the steps, as they were typed; the same control can be typed into again
    Given the recorder check "converter#7" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [converter#8] an empty value is written as an empty string
    Given the recorder check "converter#8" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [converter#9] a SECRET is read from the environment by its kind and is never written, in any shape
    Given the recorder check "converter#9" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [converter#10] a secret entry the bridge did not label gets the kind its field name says, and password when nothing says
    Given the recorder check "converter#10" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [converter#11] no environment, no env: a feature that reads nothing names no variable
    Given the recorder check "converter#11" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [converter#12] the user ID in a logon window is read from SAS_USER (nothing personal is stored); another "User ID:" field ...
    Given the recorder check "converter#12" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [converter#13] the profile chosen in a profile dialog is read from the program's profile variable; for an unknown program ...
    Given the recorder check "converter#13" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [converter#14] strings with quotes, backslashes and line breaks are escaped so they cannot break the generated feature
    Given the recorder check "converter#14" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [converter#15] auto: a recording without a logon starts logged on, one with a logon dialog or a typed password starts laun...
    Given the recorder check "converter#15" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [converter#16] a recording that logs on says the logon runs once and is never retried: a rejected password is never sent t...
    Given the recorder check "converter#16" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [converter#17] --fixture overrides; a wrong choice is a TODO, a harmless one a note
    Given the recorder check "converter#17" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [converter#18] a program the framework has no session for is a TODO that names what the feature asks for
    Given the recorder check "converter#18" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [converter#19] without any: a TODO comment and a note in the header, counted as a todo
    Given the recorder check "converter#19" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [converter#20] --allow-no-assertion keeps the TODO and the note but does not count it
    Given the recorder check "converter#20" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [converter#21] --expect-text and --expect-window write the assertion instead: no TODO
    Given the recorder check "converter#21" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [converter#22] for Enterprise Guide with a project open, the expected text is looked for in the program log on the main wi...
    Given the recorder check "converter#22" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [converter#23] a pattern that is not a regular expression is refused now, not when the feature runs
    Given the recorder check "converter#23" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [converter#24] an expect-window pattern with regular-expression constructs is a TODO, not a step that cannot match
    Given the recorder check "converter#24" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [converter#25] a control known only by a screen position: the step is a comment, the warning is a todo, --strict will coun...
    Given the recorder check "converter#25" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [converter#26] a chord SendKeys cannot send, and an ambiguous control, are TODOs too
    Given the recorder check "converter#26" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [converter#27] a locator that is only a class and a position has no step equivalent: a TODO that can be reviewed
    Given the recorder check "converter#27" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [converter#28] click becomes a step; double click and right click have no step and are TODOs quoting the construct
    Given the recorder check "converter#28" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [converter#29] selecting in a list or a tree is one select step per item, by the item name
    Given the recorder check "converter#29" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [converter#30] toggles have no step (TODO quoting setChecked), expand is a step, collapse is a TODO
    Given the recorder check "converter#30" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [converter#31] keys are SendKeys syntax, pressed in the window the recording was in
    Given the recorder check "converter#31" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [converter#32] a menu path is one click step per item, found by name; the note says popups may need checking once
    Given the recorder check "converter#32" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [converter#33] a document name in front of the product name is the same window: no switch, and the document title is never...
    Given the recorder check "converter#33" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [converter#34] the same control in two windows is a step in each, with a switch between them
    Given the recorder check "converter#34" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [converter#35] a control named by punctuation, one known by class and position, and one known by a numeric id
    Given the recorder check "converter#35" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [converter#36] reserved words are ordinary control names in a feature
    Given the recorder check "converter#36" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [converter#37] an Enterprise Guide dialog closed with Close becomes one Given handler step, however often it appeared
    Given the recorder check "converter#37" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [converter#38] a dialog of another program, or closed with another button, is a TODO
    Given the recorder check "converter#38" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [converter#39] --inline and --page-objects are accepted and change nothing (a feature has one shape)
    Given the recorder check "converter#39" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [converter#40] --data can be combined with --inline (the feature has no CONSTANTS to conflict with)
    Given the recorder check "converter#40" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [converter#41] every typed literal is a column of the Scenario Outline (the recorded values in the Examples row); secrets ...
    Given the recorder check "converter#41" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [converter#42] without --data the same recording is a plain Scenario with the values in its steps
    Given the recorder check "converter#42" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [converter#43] can be switched off
    Given the recorder check "converter#43" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [converter#44] events that are only information (window opened, closed, activated) make no step
    Given the recorder check "converter#44" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [egImport#1] the schedule script becomes: connect, open, run, save, close - with the profile read from the environment
    Given the recorder check "egImport#1" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [egImport#2] the PowerShell form reads the same
    Given the recorder check "egImport#2" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [egImport#3] variations: method calls with and without parentheses and Set, variables, joined text, one line with colons...
    Given the recorder check "egImport#3" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [egImport#4] comments, block comments, rem lines and semicolons in PowerShell
    Given the recorder check "egImport#4" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [egImport#5] one process flow by NAME is run; by index it is a TODO
    Given the recorder check "egImport#5" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [egImport#6] a script encoded as UTF-16 (a byte order mark), UTF-8 with a mark, or plain text is read the same
    Given the recorder check "egImport#6" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [egImport#7] each such line is a comment with its reason, a warning marked todo, and counted
    Given the recorder check "egImport#7" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [egImport#8] control flow is never converted: a step inside an If, a loop or a Try is a TODO, not an unconditional step
    Given the recorder check "egImport#8" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [egImport#9] what it did understand is still converted, in order
    Given the recorder check "egImport#9" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [egImport#10] a script that never creates the Enterprise Guide object is flagged
    Given the recorder check "egImport#10" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [egImport#11] the profile is read from SAS_EG_PROFILE and the object model version from SAS_EG_PROGID: neither the profil...
    Given the recorder check "egImport#11" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [egImport#12] a variable named like a secret loses its literal wherever it is used - also in a TODO line that is copied i...
    Given the recorder check "egImport#12" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [egImport#13] in PowerShell too: $password and a secret-looking variable
    Given the recorder check "egImport#13" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [egImport#14] the user name and the paths are not secrets: the project path stays, in the open step
    Given the recorder check "egImport#14" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [egImport#15] opens through the automation interface, does what the script did, and notes that Enterprise Guide is quit b...
    Given the recorder check "egImport#15" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [egImport#16] the per-program error assertion has no step equivalent for unnamed programs: a counted TODO(converter), not...
    Given the recorder check "egImport#16" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [egImport#17] --fail-on-warnings, the tag and the name can be chosen; the old import options change nothing
    Given the recorder check "egImport#17" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [egImport#18] a script that runs nothing has no program status to check: the TODO stays until an assertion is added (the ...
    Given the recorder check "egImport#18" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [egImport#19] a process flow is run by name, and two projects are two open steps
    Given the recorder check "egImport#19" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [egImport#20] the feature parses with the real Gherkin parser, and every step is a step of the vocabulary
    Given the recorder check "egImport#20" is known
    When I run the recorder check
    Then the recorder check passes
