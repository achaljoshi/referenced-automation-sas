@sas @regression
Feature: Framework compliance
  The repository's meta and guard checks (Category C / decision D1): the step vocabulary contract, the bridge hash and script, the configuration reference, the real-tests opt-in, portability, the recorder documentation and the helper scripts.

  # ---- tests/bdd/vocabulary.spec.ts - the step vocabulary is a public contract (8 scenarios) ----

  Scenario: Exactly these vocabulary steps exist
    Given the repository files as committed
    Then exactly these vocabulary steps exist

  Scenario: A vocabulary step text is registered once
    Given the repository files as committed
    Then a vocabulary step text is registered once

  Scenario: No step is ambiguous with another registered step
    Given the repository files as committed
    Then no step is ambiguous with another registered step

  Scenario: Every step of every feature matches exactly one registered step
    Given the repository files as committed
    Then every step of every feature matches exactly one registered step

  Scenario: Every vocabulary step asks only for fixtures that desktopTest provides
    Given the repository files as committed
    Then every vocabulary step asks only for fixtures that desktopTest provides

  Scenario: There is deliberately no vocabulary step that waits a fixed time
    Given the repository files as committed
    Then there is deliberately no vocabulary step that waits a fixed time

  Scenario: The matcher can tell: a text that is not in the vocabulary matches nothing
    Given the repository files as committed
    Then the matcher can tell: a text that is not in the vocabulary matches nothing

  Scenario: This repository's own steps are registered once each, never repeat the vocabulary, and ask only for fixtures the test provides
    Given the repository files as committed
    Then this repository's own steps are registered once each, never repeat the vocabulary, and ask only for fixtures the test provides

  # ---- tests/desktop/bridgeHash.spec.ts - bridge script hash (build-time SHA-256) (11 scenarios: the first old test is split in two) ----

  Scenario: The generated bridge hash constant is the hash of the shipped script
    Given the repository files as committed
    Then the generated bridge hash constant is the hash of the shipped script

  Scenario: The bridge verification passes and assertBridgeVerified is ok
    Given the repository files as committed
    Then the bridge verification passes and assertBridgeVerified is ok

  Scenario: The bridge hash build step agrees: --check passes and --print prints the same hash
    Given the repository files as committed
    Then the bridge hash build step agrees: --check passes and --print prints the same hash

  Scenario: A one-character bridge edit changes the hash and is refused with the expected and the found hash
    Given the repository files as committed
    Then a one-character bridge edit changes the hash and is refused with the expected and the found hash

  Scenario: A changed copy of the bridge script is not run: neither from the packaged file nor from an approved folder
    Given the repository files as committed
    Then a changed copy of the bridge script is not run: neither from the packaged file nor from an approved folder

  Scenario: Line endings, the byte order mark and an Authenticode signature do not change the bridge hash
    Given the repository files as committed
    Then line endings, the byte order mark and an Authenticode signature do not change the bridge hash

  Scenario: Code hidden behind a fake signature marker is NOT ignored by the bridge hash
    Given the repository files as committed
    Then code hidden behind a fake signature marker is NOT ignored by the bridge hash

  Scenario: The TypeScript normalisation and the build script compute the same bridge hash for the same text
    Given the repository files as committed
    Then the TypeScript normalisation and the build script compute the same bridge hash for the same text

  Scenario: The shipped bridge is delivered as a private temporary copy of the verified bytes, with ExecutionPolicy Bypass, and cleaned up
    Given the repository files as committed
    Then the shipped bridge is delivered as a private temporary copy of the verified bytes, with ExecutionPolicy Bypass, and cleaned up

  Scenario: An approved bridge folder is run in place WITHOUT ExecutionPolicy Bypass; a missing file says how to create it
    Given the repository files as committed
    Then an approved bridge folder is run in place WITHOUT ExecutionPolicy Bypass; a missing file says how to create it

  Scenario: PowerShellTransport refuses to start on a platform that is not Windows, saying what to use instead
    Given the repository files as committed
    Then PowerShellTransport refuses to start on a platform that is not Windows, saying what to use instead

  # ---- tests/desktop/bridgeScript.spec.ts - the PowerShell bridge script, statically (10 scenarios) ----

  Scenario: The bridge script is ASCII text behind a UTF-8 byte order mark
    Given the repository files as committed
    Then the bridge script is ASCII text behind a UTF-8 byte order mark

  Scenario: The bridge script braces, parentheses, brackets and quotes balance (also in the embedded C#)
    Given the repository files as committed
    Then the bridge script braces, parentheses, brackets and quotes balance (also in the embedded C#)

  Scenario: The bridge balance checker itself can fail: it catches a missing brace, an unterminated quote and a here-string left open
    Given the repository files as committed
    Then the bridge balance checker itself can fail: it catches a missing brace, an unterminated quote and a here-string left open

  Scenario: Bridge param() comes first and the script stops on errors and keeps stdout for the protocol only
    Given the repository files as committed
    Then bridge param() comes first and the script stops on errors and keeps stdout for the protocol only

  Scenario: The bridge script does nothing else: no network, no downloads, no registry writes, no policy changes, no dynamic code
    Given the repository files as committed
    Then the bridge script does nothing else: no network, no downloads, no registry writes, no policy changes, no dynamic code

  Scenario: The bridge allow-list is checked BEFORE a COM object is created, and only the argument given at start can set it
    Given the repository files as committed
    Then the bridge allow-list is checked BEFORE a COM object is created, and only the argument given at start can set it

  Scenario: Typed text is never echoed by the bridge: no error or reply built from it, and a password field reads as empty
    Given the repository files as committed
    Then typed text is never echoed by the bridge: no error or reply built from it, and a password field reads as empty

  Scenario: Bridge kill only touches processes the bridge launched or attached to, and never itself
    Given the repository files as committed
    Then bridge kill only touches processes the bridge launched or attached to, and never itself

  Scenario: The bridge dispatch has no duplicate and no unknown label, and ends with a default that reports an unknown operation
    Given the repository files as committed
    Then the bridge dispatch has no duplicate and no unknown label, and ends with a default that reports an unknown operation

  Scenario: The bridge header says NOT VERIFIED and names the 32-bit PowerShell and the interactive-session requirement
    Given the repository files as committed
    Then the bridge header says NOT VERIFIED and names the 32-bit PowerShell and the interactive-session requirement

  # ---- tests/envDocs.spec.ts - .env.example is the one authoritative reference and never drifts from the code (44 scenarios) ----

  Scenario: The env scanner finds the settings the code is known to read
    Given the repository files as committed
    Then the env scanner finds the settings the code is known to read

  Scenario: Every variable read by src/ or playwright.config.ts is listed in .env.example
    Given the repository files as committed
    Then every variable read by src/ or playwright.config.ts is listed in .env.example

  Scenario: Every variable listed in .env.example is read by something (this repo, or a documented pass-through)
    Given the repository files as committed
    Then every variable listed in .env.example is read by something (this repo, or a documented pass-through)

  Scenario: A name is listed once in .env.example
    Given the repository files as committed
    Then a name is listed once in .env.example

  Scenario: Each pass-through name is still read by the library it comes from (when that library is installed)
    Given the repository files as committed
    Then each pass-through name is still read by the library it comes from (when that library is installed)

  Scenario: The code reads settings only through the shared config: no source file touches process.env beyond the allowed exceptions
    Given the repository files as committed
    Then the code reads settings only through the shared config: no source file touches process.env beyond the allowed exceptions

  Scenario: The committed environment files use only settings that exist, and hold no secret
    Given the repository files as committed
    Then the committed environment files use only settings that exist, and hold no secret

  Scenario: The per-layer env fragments are gone: .env.example is the only list, and nothing points at them
    Given the repository files as committed
    Then the per-layer env fragments are gone: .env.example is the only list, and nothing points at them

  Scenario: The comment block above every .env.example variable says what, values, default, required, secret, and where to find it - in this order
    Given the repository files as committed
    Then the comment block above every .env.example variable says what, values, default, required, secret, and where to find it - in this order

  Scenario: Secrets are marked "Secret: YES" in .env.example, say where they belong, and carry no value; nothing else is marked as one
    Given the repository files as committed
    Then secrets are marked "Secret: YES" in .env.example, say where they belong, and carry no value; nothing else is marked as one

  Scenario: Optional variables in .env.example are commented out: none is active with an empty value
    Given the repository files as committed
    Then optional variables in .env.example are commented out: none is active with an empty value

  Scenario: Every numeric .env.example variable says its unit; every boolean says true | false
    Given the repository files as committed
    Then every numeric .env.example variable says its unit; every boolean says true | false

  Scenario: The defaults .env.example states are the defaults in the code
    Given the repository files as committed
    Then the defaults .env.example states are the defaults in the code

  Scenario: The .env.example sections the reader looks for exist, in order, with the transport sub-headings
    Given the repository files as committed
    Then the .env.example sections the reader looks for exist, in order, with the transport sub-headings

  Scenario: The first .env.example section holds what a first run needs
    Given the repository files as committed
    Then the first .env.example section holds what a first run needs

  Scenario: Where to find a value in the SAS programs is said for the program settings, and the guesses are labelled NOT VERIFIED
    Given the repository files as committed
    Then where to find a value in the SAS programs is said for the program settings, and the guesses are labelled NOT VERIFIED

  Scenario: .env.local.example lists every secret of .env.example, as a placeholder, and no live value
    Given the repository files as committed
    Then .env.local.example lists every secret of .env.example, as a placeholder, and no live value

  Scenario: .env.local.example says to copy it to .env.<ENV>.local, and the file that holds the secrets stays out of git
    Given the repository files as committed
    Then .env.local.example says to copy it to .env.<ENV>.local, and the file that holds the secrets stays out of git

  Scenario: The README has a "Configuration reference" section with the columns name | purpose | default | required | secret
    Given the repository files as committed
    Then the README has a "Configuration reference" section with the columns name | purpose | default | required | secret

  Scenario: The README table lists every variable of .env.example, and only those
    Given the repository files as committed
    Then the README table lists every variable of .env.example, and only those

  Scenario: The README table secret column agrees with .env.example
    Given the repository files as committed
    Then the README table secret column agrees with .env.example

  Scenario: The README table default column agrees with the example for the settings the code gives a number to
    Given the repository files as committed
    Then the README table default column agrees with the example for the settings the code gives a number to

  Scenario: The README and guides say what the repo is for and not for: SAS Viya is out of scope and the order of preference is command line > COM > screens
    Given the repository files as committed
    Then the README and guides say what the repo is for and not for: SAS Viya is out of scope and the order of preference is command line > COM > screens

  Scenario: The Windows first run guide is in PowerShell syntax and walks through every step
    Given the repository files as committed
    Then the Windows first run guide is in PowerShell syntax and walks through every step

  Scenario: The troubleshooting tables carry the exact messages people saw
    Given the repository files as committed
    Then the troubleshooting tables carry the exact messages people saw

  Scenario: Every setting the documents name is a documented one
    Given the repository files as committed
    Then every setting the documents name is a documented one

  Scenario: Every file a guide points at exists (links and `code` paths)
    Given the repository files as committed
    Then every file a guide points at exists (links and `code` paths)

  Scenario: The architecture page maps every layer to folders that exist, and the ADR index lists both ADRs with their files
    Given the repository files as committed
    Then the architecture page maps every layer to folders that exist, and the ADR index lists both ADRs with their files

  Scenario: The safety rules are in one README table, naming every rule of the policy that a test can meet
    Given the repository files as committed
    Then the safety rules are in one README table, naming every rule of the policy that a test can meet

  Scenario: The CHANGELOG records it under Unreleased, flagged NOT VERIFIED
    Given the repository files as committed
    Then the CHANGELOG records it under Unreleased, flagged NOT VERIFIED

  Scenario: The contributing guide states the rules of this repo
    Given the repository files as committed
    Then the contributing guide states the rules of this repo

  Scenario: SECURITY.md covers every section a security reviewer looks for and names every rule of the safety policy
    Given the repository files as committed
    Then SECURITY.md covers every section a security reviewer looks for and names every rule of the safety policy

  Scenario: SECURITY.md says the command-line and COM routes come first and the UI layer exists only for GUI tests or tasks with no API
    Given the repository files as committed
    Then SECURITY.md says the command-line and COM routes come first and the UI layer exists only for GUI tests or tasks with no API

  Scenario: There is one worked example per program, and the examples README explains each
    Given the repository files as committed
    Then there is one worked example per program, and the examples README explains each

  Scenario: Each worked example runs on the stand-in, is tagged, and names the settings it relies on in its header (every one documented)
    Given the repository files as committed
    Then each worked example runs on the stand-in, is tagged, and names the settings it relies on in its header (every one documented)

  Scenario: The pipeline has the family shape: build, test with the minimum-executed gate, security, audit, pages
    Given the repository files as committed
    Then the pipeline has the family shape: build, test with the minimum-executed gate, security, audit, pages

  Scenario: The pipeline Windows-runner templates are manual, may fail, have a placeholder runner tag and are labelled NOT VERIFIED
    Given the repository files as committed
    Then the pipeline Windows-runner templates are manual, may fail, have a placeholder runner tag and are labelled NOT VERIFIED

  Scenario: Every npm script the pipeline and the guides use exists in package.json
    Given the repository files as committed
    Then every npm script the pipeline and the guides use exists in package.json

  Scenario: The env scanner finds each way the code reads a variable (negative control)
    Given the repository files as committed
    Then the env scanner finds each way the code reads a variable (negative control)

  Scenario: The env drift check reports a missing variable and an unused one (negative control)
    Given the repository files as committed
    Then the env drift check reports a missing variable and an unused one (negative control)

  Scenario: The env example parser takes active and commented variables, with the comment block above each, and ignores prose (negative control)
    Given the repository files as committed
    Then the env example parser takes active and commented variables, with the comment block above each, and ignores prose (negative control)

  Scenario: The README table row pattern takes names with placeholders and ignores other tables (negative control)
    Given the repository files as committed
    Then the README table row pattern takes names with placeholders and ignores other tables (negative control)

  Scenario: The messages quoted for the framework's own errors are really what the code says
    Given the repository files as committed
    Then the messages quoted for the framework's own errors are really what the code says

  Scenario: The features' shared test forces the stand-in and says how to run against the real programs
    Given the repository files as committed
    Then the features' shared test forces the stand-in and says how to run against the real programs

  # ---- tests/optInForRealTests.spec.ts - the tests of the real SAS programs are opt-in (6 scenarios) ----

  Scenario: Without the opt-in and without the stand-in the real tests are skipped, and the reason says how to run them
    Given the repository files as committed
    Then without the opt-in and without the stand-in the real tests are skipped, and the reason says how to run them

  Scenario: SAS_REAL_TESTS=true (1, yes) runs the real tests; so does the stand-in desktop
    Given the repository files as committed
    Then SAS_REAL_TESTS=true (1, yes) runs the real tests; so does the stand-in desktop

  Scenario: Every spec file under tests/real asks the opt-in first
    Given the repository files as committed
    Then every spec file under tests/real asks the opt-in first

  Scenario: The npm scripts that run the real tests go through the launcher that sets SAS_REAL_TESTS, the same way on every shell
    Given the repository files as committed
    Then the npm scripts that run the real tests go through the launcher that sets SAS_REAL_TESTS, the same way on every shell

  Scenario: The real-tests launcher refuses anything but the allowed tags, with the usage
    Given the repository files as committed
    Then the real-tests launcher refuses anything but the allowed tags, with the usage

  Scenario: Every scenario of features/real asks the opt-in first: the guard is an automatic fixture of that folder's own test
    Given the repository files as committed
    Then every scenario of features/real asks the opt-in first: the guard is an automatic fixture of that folder's own test

  # ---- tests/portability.spec.ts - the portability rules of docs/PLATFORMS.md, checked on src/ (3 scenarios) ----

  Scenario: The portability checker finds what it is meant to find (a check that finds nothing would pass everything)
    Given the repository files as committed
    Then the portability checker finds what it is meant to find (a check that finds nothing would pass everything)

  Scenario: Src/ breaks none of the portability rules (an exception is listed with its reason)
    Given the repository files as committed
    Then src/ breaks none of the portability rules (an exception is listed with its reason)

  Scenario: Every portability exception names a rule that exists and gives a reason
    Given the repository files as committed
    Then every portability exception names a rule that exists and gives a reason

  # ---- tests/recorder/docs.spec.ts - docs/RECORD_AND_PLAY.md and the hygiene of what the recorder owns (7 scenarios) ----

  Scenario: RECORD_AND_PLAY.md says what it must: the three workflows, NOT VERIFIED, passwords, both programs, troubleshooting, and protocol capture PLANNED
    Given the repository files as committed
    Then RECORD_AND_PLAY.md says what it must: the three workflows, NOT VERIFIED, passwords, both programs, troubleshooting, and protocol capture PLANNED

  Scenario: RECORD_AND_PLAY.md is honest about workflow 3: it is not claimed anywhere to be available
    Given the repository files as committed
    Then RECORD_AND_PLAY.md is honest about workflow 3: it is not claimed anywhere to be available

  Scenario: Every command-line option of the three recorder commands is documented, and the docs name no option the commands do not have
    Given the repository files as committed
    Then every command-line option of the three recorder commands is documented, and the docs name no option the commands do not have

  Scenario: Every file RECORD_AND_PLAY.md points at exists, and Playwright test paths use forward slashes
    Given the repository files as committed
    Then every file RECORD_AND_PLAY.md points at exists, and Playwright test paths use forward slashes

  Scenario: The recorder commands the docs show are the ones wired in this repository
    Given the repository files as committed
    Then the recorder commands the docs show are the ones wired in this repository

  Scenario: No recorder-owned source mentions the words the project keeps out of files, and none holds a password literal
    Given the repository files as committed
    Then no recorder-owned source mentions the words the project keeps out of files, and none holds a password literal

  Scenario: No committed recorder-generated test has a sleep or a fixed wait
    Given the repository files as committed
    Then no committed recorder-generated test has a sleep or a fixed wait

  # ---- tests/recorder/envDocs.spec.ts - .env.example section RECORDER documents every recorder setting (9 scenarios) ----

  Scenario: The RECORDER section documents every key the recorder reads, and every variable a converted test reads
    Given the repository files as committed
    Then the RECORDER section documents every key the recorder reads, and every variable a converted test reads

  Scenario: The RECORDER section lists nothing that nothing reads or writes, and repeats nothing another section documents
    Given the repository files as committed
    Then the RECORDER section lists nothing that nothing reads or writes, and repeats nothing another section documents

  Scenario: Every RECORDER variable has the comment lines the family format asks for, directly above it, in order; Secret is NO or YES
    Given the repository files as committed
    Then every RECORDER variable has the comment lines the family format asks for, directly above it, in order; Secret is NO or YES

  Scenario: RECORDER optional variables are commented out and none is active with an empty value; secrets are shipped empty
    Given the repository files as committed
    Then RECORDER optional variables are commented out and none is active with an empty value; secrets are shipped empty

  Scenario: The RECORDER section says that nothing secret is recorded
    Given the repository files as committed
    Then the RECORDER section says that nothing secret is recorded

  Scenario: No file of src/recorder touches process.env; config.ts is the only one that asks for a setting by name
    Given the repository files as committed
    Then no file of src/recorder touches process.env; config.ts is the only one that asks for a setting by name

  Scenario: RecorderConfig defaults are the shipped constants
    Given the repository files as committed
    Then recorderConfig defaults are the shipped constants

  Scenario: RecorderConfig values are read and normalised
    Given the repository files as committed
    Then recorderConfig values are read and normalised

  Scenario: A wrong recorderConfig value is refused with the name of the variable and what is valid
    Given the repository files as committed
    Then a wrong recorderConfig value is refused with the name of the variable and what is valid

  # ---- tests/scripts.spec.ts - the minimum-executed gate and the simulator runner (7 scenarios) ----

  Scenario: Min-executed: enough tests executed gives exit 0, with the counts
    Given the repository files as committed
    Then min-executed: enough tests executed gives exit 0, with the counts

  Scenario: Min-executed: too few executed gives exit 1, and the skip reasons are printed with their counts
    Given the repository files as committed
    Then min-executed: too few executed gives exit 1, and the skip reasons are printed with their counts

  Scenario: Min-executed: a failed test fails the gate whatever the count; a skip with no reason says so
    Given the repository files as committed
    Then min-executed: a failed test fails the gate whatever the count; a skip with no reason says so

  Scenario: Min-executed: no readable report is exit 2, and MIN_EXECUTED is the default for --min
    Given the repository files as committed
    Then min-executed: no readable report is exit 2, and MIN_EXECUTED is the default for --min

  Scenario: Try-simulator prints what each worked example does BEFORE it runs, with the settings it explains
    Given the repository files as committed
    Then try-simulator prints what each worked example does BEFORE it runs, with the settings it explains

  Scenario: Try-simulator: a bare word filters the examples by file name instead of running more than them
    Given the repository files as committed
    Then try-simulator: a bare word filters the examples by file name instead of running more than them

  Scenario: Playwright.config.ts shares one run id with every worker, defines the bdd projects and sets one worker where a real desktop is in reach
    Given the repository files as committed
    Then playwright.config.ts shares one run id with every worker, defines the bdd projects and sets one worker where a real desktop is in reach
