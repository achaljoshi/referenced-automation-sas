@sas-desktop @recorder
Feature: Recorder internals

  Scenario: [bridgeRecorder#1] the C# is a here-string, ASCII only, compiled by Initialize-Recorder and nowhere else; a compile failure an...
    Given the recorder check "bridgeRecorder#1" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [bridgeRecorder#2] it is C# 5: nothing newer than the compiler of Windows PowerShell 5.1 understands
    Given the recorder check "bridgeRecorder#2" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [bridgeRecorder#3] the two low-level hooks are installed on a dedicated STA thread with its own message loop - nowhere else
    Given the recorder check "bridgeRecorder#3" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [bridgeRecorder#4] both hooks are removed in a finally block of that thread; Stop ends the message loop (WM_QUIT) and waits fo...
    Given the recorder check "bridgeRecorder#4" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [bridgeRecorder#5] the hook procedures are quick and safe: no UI Automation, no waiting, never an exception out, always the ne...
    Given the recorder check "bridgeRecorder#5" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [bridgeRecorder#6] Start refuses an empty target before it creates a thread; record.start refuses a call without a target befo...
    Given the recorder check "bridgeRecorder#6" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [bridgeRecorder#7] a mouse click is looked at only when the window under the pointer belongs to a chosen process; a key only w...
    Given the recorder check "bridgeRecorder#7" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [bridgeRecorder#8] a key pressed while a secret field has the focus is thrown away IN the hook procedure: counted, never queue...
    Given the recorder check "bridgeRecorder#8" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [bridgeRecorder#9] a secret is recognised by the control itself (IsPassword), by its name, automation id, help text or label, ...
    Given the recorder check "bridgeRecorder#9" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [bridgeRecorder#10] the value of a secret field is never read: not when typing is flushed, not while idle, not by the focus wat...
    Given the recorder check "bridgeRecorder#10" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [bridgeRecorder#11] no character is ever taken from a key press: only key codes are queued, and nothing translates them to text
    Given the recorder check "bridgeRecorder#11" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [bridgeRecorder#12] the secret words are the TypeScript ones and the kinds map the same way (a second guard beside secrets.spec...
    Given the recorder check "bridgeRecorder#12" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [bridgeRecorder#13] both the input queue and the event list refuse more than maxQueue and count what they refuse
    Given the recorder check "bridgeRecorder#13" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [bridgeRecorder#14] every key the recorder writes into an event or a target is a field of the TypeScript types
    Given the recorder check "bridgeRecorder#14" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [bridgeRecorder#15] the event types it creates are exactly the raw types (doubleClick is the TypeScript side's own: two clicks)
    Given the recorder check "bridgeRecorder#15" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [bridgeRecorder#16] the snapshot and the start answer carry the fields of RecordSnapshot and RecordStartResult
    Given the recorder check "bridgeRecorder#16" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [bridgeRecorder#17] the file says the recorder is NOT VERIFIED and names what it does and never does
    Given the recorder check "bridgeRecorder#17" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [coalesce#1] consecutive typed events on one field are one text entry with the last value
    Given the recorder check "coalesce#1" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [coalesce#2] Enter or Tab right after it says how it was committed - and belongs to the field, not a key step
    Given the recorder check "coalesce#2" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [coalesce#3] two fields are two entries; typing, a click elsewhere, typing again is three
    Given the recorder check "coalesce#3" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [coalesce#4] a click that only put the cursor into the field the user then typed into is not a step
    Given the recorder check "coalesce#4" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [coalesce#5] an emptied field is a text entry with an empty value
    Given the recorder check "coalesce#5" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [coalesce#6] a typed event flagged secret loses whatever value came with it
    Given the recorder check "coalesce#6" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [coalesce#7] a field whose name says secret is a secret entry even when the bridge did not flag it
    Given the recorder check "coalesce#7" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [coalesce#8] merging a secret burst keeps only the fact, and a secret entry can still be committed with Enter
    Given the recorder check "coalesce#8" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [coalesce#9] a burst where only the later events are flagged is still secret
    Given the recorder check "coalesce#9" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [coalesce#10] key presses that would type a character are dropped and counted; shortcuts survive
    Given the recorder check "coalesce#10" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [coalesce#11] a key aimed at a secret field is dropped unless it carries no content (Enter, Tab, Escape)
    Given the recorder check "coalesce#11" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [coalesce#12] a click and the invoke it raised are one click, whichever came first
    Given the recorder check "coalesce#12" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [coalesce#13] an invoke with no click (the keyboard) is a click; Enter on a button is not a second step
    Given the recorder check "coalesce#13" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [coalesce#14] two quick clicks on one control are a double click; slow ones, or on different controls, are not
    Given the recorder check "coalesce#14" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [coalesce#15] a click and the toggle it caused are one toggle with the new state; a toggle by keyboard stands alone
    Given the recorder check "coalesce#15" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [coalesce#16] a click and the expansion it caused are one expand (or collapse), also after a double click
    Given the recorder check "coalesce#16" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [coalesce#17] a click on a tree item that was selected and expanded is a select and an expand
    Given the recorder check "coalesce#17" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [coalesce#18] a click and the selection it caused are one select, in the list (its container is the parent when the bridg...
    Given the recorder check "coalesce#18" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [coalesce#19] a burst of selections in one list (arrow keys) is the last one; items ADDED to the selection accumulate
    Given the recorder check "coalesce#19" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [coalesce#20] an item with no name cannot be selected by name: the click is kept; so is an item with no container
    Given the recorder check "coalesce#20" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [coalesce#21] clicks through a menu are one path
    Given the recorder check "coalesce#21" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [coalesce#22] a long pause, or another kind of step, ends the path; popups opening as windows do not
    Given the recorder check "coalesce#22" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [coalesce#23] a menu item with no name stays a click
    Given the recorder check "coalesce#23" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [coalesce#24] a dialog that opened, had one button pressed and closed is a handled dialog
    Given the recorder check "coalesce#24" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [coalesce#25] anything more than one button press is a dialog with its own steps
    Given the recorder check "coalesce#25" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [coalesce#26] a window that is not a dialog (a program window) is never turned into a handler
    Given the recorder check "coalesce#26" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [coalesce#27] a window activated right after it opened, or twice, is said once
    Given the recorder check "coalesce#27" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [coalesce#28] malformed raw events are dropped and counted, never thrown at
    Given the recorder check "coalesce#28" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [coalesce#29] time never runs backwards, the input is not changed, and the same input gives the same output
    Given the recorder check "coalesce#29" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [coalesce#30] what comes out of a realistic session is a valid recording
    Given the recorder check "coalesce#30" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [fakeRecording#1] refuses without a target, without the program, and with bad settings - nothing is recorded in any of those ...
    Given the recorder check "fakeRecording#1" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [fakeRecording#2] answers what it records, reports the windows already open, and refuses a second recording
    Given the recorder check "fakeRecording#2" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [fakeRecording#3] a locked desktop is SESSION_LOST
    Given the recorder check "fakeRecording#3" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [fakeRecording#4] another program running at the same time leaves no event, no window event and no key
    Given the recorder check "fakeRecording#4" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [fakeRecording#5] a click is aimed with a locator candidate chain: window, path, the control last, uniqueness, class and posi...
    Given the recorder check "fakeRecording#5" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [fakeRecording#6] a control with neither name nor id carries its class and its position among controls of that kind; ones wit...
    Given the recorder check "fakeRecording#6" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [fakeRecording#7] when two controls share a name the click says it is not unique
    Given the recorder check "fakeRecording#7" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [fakeRecording#8] windows opening and closing are events, a dialog owned by its window says so
    Given the recorder check "fakeRecording#8" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [fakeRecording#9] a click on a control that does something also reports the invoke; a checkbox reports its toggle; a list ite...
    Given the recorder check "fakeRecording#9" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [fakeRecording#10] a password typed in a password field reaches the program and leaves nothing but the fact in the events
    Given the recorder check "fakeRecording#10" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [fakeRecording#11] a field named like a secret, or matching a pattern given at start, is secret even though the program does n...
    Given the recorder check "fakeRecording#11" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [fakeRecording#12] the queue is bounded: what does not fit is dropped and counted, never kept
    Given the recorder check "fakeRecording#12" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [fakeRecording#13] events are drained by default and kept with drain: false; stop returns the rest once and ends the recording
    Given the recorder check "fakeRecording#13" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [fakeRecording#14] the stop chord is noticed in any window and recorded in none; the program that was recorded going away is r...
    Given the recorder check "fakeRecording#14" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [fakeRecording#15] with a virtual clock the same session gives the same events every time
    Given the recorder check "fakeRecording#15" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [fakeRecording#16] says what is wrong: no such window, no such control
    Given the recorder check "fakeRecording#16" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [fakeRecording#17] a whole Enterprise Guide session works: logon, open a project with Ctrl+O, run it
    Given the recorder check "fakeRecording#17" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [fakeRecording#18] --simulate-actions makes the stand-in user act after record.start; --without-recorder answers NOT_IMPLEMENTED
    Given the recorder check "fakeRecording#18" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [format#1] a recording with every kind of event is valid, and the table of event types covers them all
    Given the recorder check "format#1" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [format#2] it round-trips through the text form unchanged
    Given the recorder check "format#2" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [format#3] what is wrong is named with its path: version, missing parts, unknown parts, wrong types
    Given the recorder check "format#3" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [format#4] targets are checked down to the step: bad regular expression, bad index, bad rectangle
    Given the recorder check "format#4" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [format#5] a SECRET is never in a recording: a secret entry has no value, and a field named like a secret cannot carry...
    Given the recorder check "format#5" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [format#6] a key press is never a character: plain letters, digits and Space are refused, shortcuts and named keys are...
    Given the recorder check "format#6" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [format#7] select, menu, dialogHandled, toggle and commit have their own rules
    Given the recorder check "format#7" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [format#8] parseRecording says which file and lists the problems; invalid JSON is one clear message
    Given the recorder check "format#8" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [format#9] has exactly one entry per event type, with the required and optional properties of the field table
    Given the recorder check "format#9" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [format#10] accepts what the validator accepts and rejects what it rejects (for the rules a schema can express)
    Given the recorder check "format#10" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [format#11] the builders used in the other tests make events the validator accepts once tidied
    Given the recorder check "format#11" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [locators#1] an automation id comes first, the name and type follow as the .orElse fallback
    Given the recorder check "locators#1" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [locators#2] a name and a control type alone; a name without a type; no fallback behind it
    Given the recorder check "locators#2" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [locators#3] class and position are the third rung - alone, and never added behind a better locator
    Given the recorder check "locators#3" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [locators#4] a screen position alone cannot be a locator: the reason says where the pointer was
    Given the recorder check "locators#4" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [locators#5] a click on the window itself needs no step
    Given the recorder check "locators#5" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [locators#6] ids and names that look generated or hold changing data are not used
    Given the recorder check "locators#6" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [locators#7] the recorder's "not unique" is believed: the other one is used, else the nearest named ancestor narrows it
    Given the recorder check "locators#7" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [locators#8] the nearest ancestor that can be told apart wins; an unnamed one is skipped
    Given the recorder check "locators#8" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [locators#9] with nothing to narrow by it falls back to class and position when it has them
    Given the recorder check "locators#9" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [locators#10] a name with quotes and backslashes cannot break the locator
    Given the recorder check "locators#10" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [recorder#1] records a session, counts events live, and turns them into a valid recording that never holds the password
    Given the recorder check "recorder#1" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [recorder#2] stop() collects what is left, ends the recording on the bridge, and may be called twice
    Given the recorder check "recorder#2" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [recorder#3] the stop chord resolves stopRequested, and the chord itself is not in the recording
    Given the recorder check "recorder#3" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [recorder#4] a recorded program that goes away also ends the wait; a bridge that fails mid-way leaves what was collected...
    Given the recorder check "recorder#4" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [recorder#5] refuses what cannot work, in words: a stopped program, an old bridge, a bad mode, a bad stop key
    Given the recorder check "recorder#5" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [recorder#6] a policy that refuses stops everything before the bridge is asked, and a policy that allows is told how it ...
    Given the recorder check "recorder#6" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [recorder#7] is written, read back, and passes the repository's secret scanner - the password is nowhere in it
    Given the recorder check "recorder#7" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [recorder#8] is not overwritten unless asked; and a recording that holds a value in a secret entry is refused at the door
    Given the recorder check "recorder#8" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [recorder#9] has a summary that says what is in it and reminds what was not kept
    Given the recorder check "recorder#9" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [recorder#10] the Recorder works against the stand-in bridge as a child process: the same recording as in-process
    Given the recorder check "recorder#10" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [recorder#11] a declared non-production environment is allowed and audited; an unknown one, and production, are refused
    Given the recorder check "recorder#11" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [secrets#1] "Password:" is a secret field
    Given the recorder check "secrets#1" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [secrets#2] "Confirm password" is a secret field
    Given the recorder check "secrets#2" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [secrets#3] "txtPassword" is a secret field
    Given the recorder check "secrets#3" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [secrets#4] "pwdField" is a secret field
    Given the recorder check "secrets#4" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [secrets#5] "USER_PASSWD" is a secret field
    Given the recorder check "secrets#5" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [secrets#6] "Passphrase" is a secret field
    Given the recorder check "secrets#6" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [secrets#7] "Kennwort" is a secret field
    Given the recorder check "secrets#7" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [secrets#8] "Credentials" is a secret field
    Given the recorder check "secrets#8" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [secrets#9] "PIN" is a secret field
    Given the recorder check "secrets#9" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [secrets#10] "userPin" is a secret field
    Given the recorder check "secrets#10" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [secrets#11] "One-time OTP" is a secret field
    Given the recorder check "secrets#11" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [secrets#12] "Access Token" is a secret field
    Given the recorder check "secrets#12" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [secrets#13] "Client Secret" is a secret field
    Given the recorder check "secrets#13" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [secrets#14] "API Key" is a secret field
    Given the recorder check "secrets#14" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [secrets#15] "apiKey" is a secret field
    Given the recorder check "secrets#15" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [secrets#16] "Key" is a secret field
    Given the recorder check "secrets#16" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [secrets#17] "encryptionKey" is a secret field
    Given the recorder check "secrets#17" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [secrets#18] "User ID:" is not a secret field (names are judged by whole words)
    Given the recorder check "secrets#18" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [secrets#19] "Name" is not a secret field (names are judged by whole words)
    Given the recorder check "secrets#19" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [secrets#20] "Display Name:" is not a secret field (names are judged by whole words)
    Given the recorder check "secrets#20" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [secrets#21] "spinner" is not a secret field (names are judged by whole words)
    Given the recorder check "secrets#21" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [secrets#22] "mapping" is not a secret field (names are judged by whole words)
    Given the recorder check "secrets#22" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [secrets#23] "Pinned items" is not a secret field (names are judged by whole words)
    Given the recorder check "secrets#23" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [secrets#24] "Keyboard" is not a secret field (names are judged by whole words)
    Given the recorder check "secrets#24" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [secrets#25] "Passenger" is not a secret field (names are judged by whole words)
    Given the recorder check "secrets#25" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [secrets#26] "Compass" is not a secret field (names are judged by whole words)
    Given the recorder check "secrets#26" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [secrets#27] "tokenizer" is not a secret field (names are judged by whole words)
    Given the recorder check "secrets#27" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [secrets#28] "Monkey" is not a secret field (names are judged by whole words)
    Given the recorder check "secrets#28" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [secrets#29] "File name:" is not a secret field (names are judged by whole words)
    Given the recorder check "secrets#29" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [secrets#30] "" is not a secret field (names are judged by whole words)
    Given the recorder check "secrets#30" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [secrets#31] the first secret word decides the kind; the name or the automation id may carry it
    Given the recorder check "secrets#31" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [secrets#32] every kind has an environment variable and a word, and the tables agree
    Given the recorder check "secrets#32" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [secrets#33] an entry is secret by its own kind, by its control name, or by being flagged (password)
    Given the recorder check "secrets#33" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [secrets#34] the PowerShell recorder secret-word table is the TypeScript one
    Given the recorder check "secrets#34" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [secrets#35] redactSource: a line that handles a secret loses its string literals; other lines keep them
    Given the recorder check "secrets#35" is known
    When I run the recorder check
    Then the recorder check passes
