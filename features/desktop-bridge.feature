Feature: Desktop bridge: COM, config, protocol, transports and end-to-end over the line protocol
  Internal desktop cases converted from the plain specs under tests/desktop/ (Phase 2b). Each scenario runs the
  original spec test body, with its original assertions, through the desktop internal steps.

  # From tests/desktop/com.spec.ts (10 tests)

  Scenario: COM client › creates an allow-listed class, reads, writes and calls members case-insensitively; results that are objects come back as handles
    When I run the desktop internal case "com:COM client › creates an allow-listed class, reads, writes and calls members case-insensitively; results that are objects come back as handles"
    Then the desktop internal case passes

  Scenario: COM client › an unknown member, a missing path and an unknown handle are errors with a message, not a crash
    When I run the desktop internal case "com:COM client › an unknown member, a missing path and an unknown handle are errors with a message, not a crash"
    Then the desktop internal case passes

  Scenario: COM client › allow-list: a class outside it is refused before anything is sent, and creating nothing leaves no handle behind
    When I run the desktop internal case "com:COM client › allow-list: a class outside it is refused before anything is sent, and creating nothing leaves no handle behind"
    Then the desktop internal case passes

  Scenario: COM client › allow-list: the bridge refuses on its own even when the TypeScript side was widened (defence in depth)
    When I run the desktop internal case "com:COM client › allow-list: the bridge refuses on its own even when the TypeScript side was widened (defence in depth)"
    Then the desktop internal case passes

  Scenario: COM client › allow-list: patterns are case-insensitive whole-name wildcards, configurable, and the bridge is told them
    When I run the desktop internal case "com:COM client › allow-list: patterns are case-insensitive whole-name wildcards, configurable, and the bridge is told them"
    Then the desktop internal case passes

  Scenario: COM client › an allowed class that is not registered says so (and mentions the 32-bit PowerShell)
    When I run the desktop internal case "com:COM client › an allowed class that is not registered says so (and mentions the 32-bit PowerShell)"
    Then the desktop internal case passes

  Scenario: COM client › list shows only registered classes the allow-list lets through, optionally by prefix
    When I run the desktop internal case "com:COM client › list shows only registered classes the allow-list lets through, optionally by prefix"
    Then the desktop internal case passes

  Scenario: COM client › handles are released one by one and all at once; the bridge keeps no object after releaseAll
    When I run the desktop internal case "com:COM client › handles are released one by one and all at once; the bridge keeps no object after releaseAll"
    Then the desktop internal case passes

  Scenario: COM client › a secret argument is flagged for the bridge and still delivered to the method
    When I run the desktop internal case "com:COM client › a secret argument is flagged for the bridge and still delivered to the method"
    Then the desktop internal case passes

  Scenario: COM client › guard: reads are classified read, set and call update unless the caller says read; a refusal stops the call and is recorded as denied
    When I run the desktop internal case "com:COM client › guard: reads are classified read, set and call update unless the caller says read; a refusal stops the call and is recorded as denied"
    Then the desktop internal case passes

  # From tests/desktop/config.spec.ts (9 tests)

  Scenario: desktopConfig reads the shared environment › defaults
    When I run the desktop internal case "config:desktopConfig reads the shared environment › defaults"
    Then the desktop internal case passes

  Scenario: desktopConfig reads the shared environment › every setting is read from its key
    When I run the desktop internal case "config:desktopConfig reads the shared environment › every setting is read from its key"
    Then the desktop internal case passes

  Scenario: desktopConfig reads the shared environment › empty values are "not set", not an empty setting
    When I run the desktop internal case "config:desktopConfig reads the shared environment › empty values are \"not set\", not an empty setting"
    Then the desktop internal case passes

  Scenario: desktopConfig reads the shared environment › wrong values are errors that name the key and what is allowed
    When I run the desktop internal case "config:desktopConfig reads the shared environment › wrong values are errors that name the key and what is allowed"
    Then the desktop internal case passes

  Scenario: desktopConfig reads the shared environment › with no reader given it uses the shared loader: a real environment variable wins
    When I run the desktop internal case "config:desktopConfig reads the shared environment › with no reader given it uses the shared loader: a real environment variable wins"
    Then the desktop internal case passes

  Scenario: starting a transport from the configuration › the simulator is used on any OS, with the configured allow-list
    When I run the desktop internal case "config:starting a transport from the configuration › the simulator is used on any OS, with the configured allow-list"
    Then the desktop internal case passes

  Scenario: starting a transport from the configuration › openDesktopSession wraps it in a session with the configured timeout and evidence settings, and closes cleanly
    When I run the desktop internal case "config:starting a transport from the configuration › openDesktopSession wraps it in a session with the configured timeout and evidence settings, and closes cleanly"
    Then the desktop internal case passes

  Scenario: starting a transport from the configuration › powershell on a machine that is not Windows is refused with the alternatives
    When I run the desktop internal case "config:starting a transport from the configuration › powershell on a machine that is not Windows is refused with the alternatives"
    Then the desktop internal case passes

  Scenario: starting a transport from the configuration › remote without the remote desktop host configured says which keys to set
    When I run the desktop internal case "config:starting a transport from the configuration › remote without the remote desktop host configured says which keys to set"
    Then the desktop internal case passes

  # From tests/desktop/protocol.spec.ts (8 tests)

  Scenario: protocol drift (TypeScript <-> PowerShell bridge) › the operations the PowerShell script handles are exactly DESKTOP_OPS
    When I run the desktop internal case "protocol:protocol drift (TypeScript <-> PowerShell bridge) › the operations the PowerShell script handles are exactly DESKTOP_OPS"
    Then the desktop internal case passes

  Scenario: protocol drift (TypeScript <-> PowerShell bridge) › every DesktopCommand has an example, and every op is in DESKTOP_OPS and classified for the guard
    When I run the desktop internal case "protocol:protocol drift (TypeScript <-> PowerShell bridge) › every DesktopCommand has an example, and every op is in DESKTOP_OPS and classified for the guard"
    Then the desktop internal case passes

  Scenario: protocol drift (TypeScript <-> PowerShell bridge) › every field of every command is read by the script: a renamed field on either side fails here
    When I run the desktop internal case "protocol:protocol drift (TypeScript <-> PowerShell bridge) › every field of every command is read by the script: a renamed field on either side fails here"
    Then the desktop internal case passes

  Scenario: protocol drift (TypeScript <-> PowerShell bridge) › the fields the script writes for an element are the ones ElementInfo reads
    When I run the desktop internal case "protocol:protocol drift (TypeScript <-> PowerShell bridge) › the fields the script writes for an element are the ones ElementInfo reads"
    Then the desktop internal case passes

  Scenario: protocol drift (TypeScript <-> PowerShell bridge) › the protocol version and the error codes agree
    When I run the desktop internal case "protocol:protocol drift (TypeScript <-> PowerShell bridge) › the protocol version and the error codes agree"
    Then the desktop internal case passes

  Scenario: protocol drift (TypeScript <-> PowerShell bridge) › the recorder operations exist in the script and in the stand-in; without a target the stand-in refuses to record, and nothing is recorded before record.start
    When I run the desktop internal case "protocol:protocol drift (TypeScript <-> PowerShell bridge) › the recorder operations exist in the script and in the stand-in; without a target the stand-in refuses to record, and nothing is recorded before record.start"
    Then the desktop internal case passes

  Scenario: protocol drift (TypeScript <-> PowerShell bridge) › encodeRequest is one line per command with the rid; decodeLine reads replies, the ready line, errors and junk
    When I run the desktop internal case "protocol:protocol drift (TypeScript <-> PowerShell bridge) › encodeRequest is one line per command with the rid; decodeLine reads replies, the ready line, errors and junk"
    Then the desktop internal case passes

  Scenario: protocol drift (TypeScript <-> PowerShell bridge) › every example is plain JSON a line can carry (nothing a PowerShell ConvertFrom-Json would choke on)
    When I run the desktop internal case "protocol:protocol drift (TypeScript <-> PowerShell bridge) › every example is plain JSON a line can carry (nothing a PowerShell ConvertFrom-Json would choke on)"
    Then the desktop internal case passes

  # From tests/desktop/remoteTransport.spec.ts (12 tests)

  Scenario: RemoteTransport runs the bridge on the remote desktop host › sends the VERIFIED shipped script as text (no byte order mark: the agent adds its own) with shell powershell and the allow-list as arguments
    When I run the desktop internal case "remoteTransport:RemoteTransport runs the bridge on the remote desktop host › sends the VERIFIED shipped script as text (no byte order mark: the agent adds its own) with shell powershell and the allow-list as arguments"
    Then the desktop internal case passes

  Scenario: RemoteTransport runs the bridge on the remote desktop host › an approved script that already lives on the host is run instead (by path), and no script text is sent
    When I run the desktop internal case "remoteTransport:RemoteTransport runs the bridge on the remote desktop host › an approved script that already lives on the host is run instead (by path), and no script text is sent"
    Then the desktop internal case passes

  Scenario: RemoteTransport runs the bridge on the remote desktop host › starts, answers requests, and close() stops the remote process but leaves the RemoteHost usable
    When I run the desktop internal case "remoteTransport:RemoteTransport runs the bridge on the remote desktop host › starts, answers requests, and close() stops the remote process but leaves the RemoteHost usable"
    Then the desktop internal case passes

  Scenario: RemoteTransport runs the bridge on the remote desktop host › the allow-list reaches the remote bridge as an argument: a class outside it is DENIED
    When I run the desktop internal case "remoteTransport:RemoteTransport runs the bridge on the remote desktop host › the allow-list reaches the remote bridge as an argument: a class outside it is DENIED"
    Then the desktop internal case passes

  Scenario: RemoteTransport runs the bridge on the remote desktop host › the codes survive: NOT_FOUND, DENIED, SESSION_LOST; null and structured values arrive intact
    When I run the desktop internal case "remoteTransport:RemoteTransport runs the bridge on the remote desktop host › the codes survive: NOT_FOUND, DENIED, SESSION_LOST; null and structured values arrive intact"
    Then the desktop internal case passes

  Scenario: RemoteTransport runs the bridge on the remote desktop host › concurrent requests get their own replies even when the bridge answers out of order
    When I run the desktop internal case "remoteTransport:RemoteTransport runs the bridge on the remote desktop host › concurrent requests get their own replies even when the bridge answers out of order"
    Then the desktop internal case passes

  Scenario: RemoteTransport runs the bridge on the remote desktop host › a non-JSON line before the ready message is skipped, not fatal
    When I run the desktop internal case "remoteTransport:RemoteTransport runs the bridge on the remote desktop host › a non-JSON line before the ready message is skipped, not fatal"
    Then the desktop internal case passes

  Scenario: RemoteTransport runs the bridge on the remote desktop host › a bridge that never says ready fails the start with TIMEOUT and leaves no process behind
    When I run the desktop internal case "remoteTransport:RemoteTransport runs the bridge on the remote desktop host › a bridge that never says ready fails the start with TIMEOUT and leaves no process behind"
    Then the desktop internal case passes

  Scenario: RemoteTransport runs the bridge on the remote desktop host › a request that gets no reply: TIMEOUT, the remote process is killed, and later requests fail at once
    When I run the desktop internal case "remoteTransport:RemoteTransport runs the bridge on the remote desktop host › a request that gets no reply: TIMEOUT, the remote process is killed, and later requests fail at once"
    Then the desktop internal case passes

  Scenario: RemoteTransport runs the bridge on the remote desktop host › requests queued behind the one that times out fail at once instead of waiting their own timeout
    When I run the desktop internal case "remoteTransport:RemoteTransport runs the bridge on the remote desktop host › requests queued behind the one that times out fail at once instead of waiting their own timeout"
    Then the desktop internal case passes

  Scenario: RemoteTransport runs the bridge on the remote desktop host › a host whose REMOTE_ALLOW lacks "sap" is refused with the setting to change
    When I run the desktop internal case "remoteTransport:RemoteTransport runs the bridge on the remote desktop host › a host whose REMOTE_ALLOW lacks \"sap\" is refused with the setting to change"
    Then the desktop internal case passes

  Scenario: RemoteTransport runs the bridge on the remote desktop host › an agent that stopped answering (the RDP session was closed or locked) is SESSION_LOST and the bridge is given up
    When I run the desktop internal case "remoteTransport:RemoteTransport runs the bridge on the remote desktop host › an agent that stopped answering (the RDP session was closed or locked) is SESSION_LOST and the bridge is given up"
    Then the desktop internal case passes

  # From tests/desktop/transport.spec.ts (17 tests)

  Scenario: ProcessTransport speaks the bridge protocol › starts when the bridge says ready, answers requests, closes cleanly (cleanup runs once, twice is fine)
    When I run the desktop internal case "transport:ProcessTransport speaks the bridge protocol › starts when the bridge says ready, answers requests, closes cleanly (cleanup runs once, twice is fine)"
    Then the desktop internal case passes

  Scenario: ProcessTransport speaks the bridge protocol › the codes survive the line protocol: NOT_FOUND, DENIED, NOT_IMPLEMENTED, ERROR - and none of them stops the bridge
    When I run the desktop internal case "transport:ProcessTransport speaks the bridge protocol › the codes survive the line protocol: NOT_FOUND, DENIED, NOT_IMPLEMENTED, ERROR - and none of them stops the bridge"
    Then the desktop internal case passes

  Scenario: ProcessTransport speaks the bridge protocol › NOT_IMPLEMENTED survives the line protocol too (a bridge without the recorder) and does not stop the bridge
    When I run the desktop internal case "transport:ProcessTransport speaks the bridge protocol › NOT_IMPLEMENTED survives the line protocol too (a bridge without the recorder) and does not stop the bridge"
    Then the desktop internal case passes

  Scenario: ProcessTransport speaks the bridge protocol › a locked desktop is SESSION_LOST (not a retryable NOT_FOUND) and the bridge stays up
    When I run the desktop internal case "transport:ProcessTransport speaks the bridge protocol › a locked desktop is SESSION_LOST (not a retryable NOT_FOUND) and the bridge stays up"
    Then the desktop internal case passes

  Scenario: ProcessTransport speaks the bridge protocol › the COM allow-list given at start reaches the bridge: a class outside it is DENIED, one inside it is created
    When I run the desktop internal case "transport:ProcessTransport speaks the bridge protocol › the COM allow-list given at start reaches the bridge: a class outside it is DENIED, one inside it is created"
    Then the desktop internal case passes

  Scenario: ProcessTransport speaks the bridge protocol › replies are matched to their requests even when they arrive out of order
    When I run the desktop internal case "transport:ProcessTransport speaks the bridge protocol › replies are matched to their requests even when they arrive out of order"
    Then the desktop internal case passes

  Scenario: ProcessTransport speaks the bridge protocol › a non-JSON line is ignored, not fatal
    When I run the desktop internal case "transport:ProcessTransport speaks the bridge protocol › a non-JSON line is ignored, not fatal"
    Then the desktop internal case passes

  Scenario: ProcessTransport speaks the bridge protocol › a bridge that never says ready fails to start with a TIMEOUT, is cleaned up exactly once, and the failure costs the startup timeout only
    When I run the desktop internal case "transport:ProcessTransport speaks the bridge protocol › a bridge that never says ready fails to start with a TIMEOUT, is cleaned up exactly once, and the failure costs the startup timeout only"
    Then the desktop internal case passes

  Scenario: ProcessTransport speaks the bridge protocol › a program that cannot be started is BRIDGE_EXITED with the reason
    When I run the desktop internal case "transport:ProcessTransport speaks the bridge protocol › a program that cannot be started is BRIDGE_EXITED with the reason"
    Then the desktop internal case passes

  Scenario: ProcessTransport speaks the bridge protocol › a request nobody answers times out and says a modal dialog or a locked desktop may be the cause
    When I run the desktop internal case "transport:ProcessTransport speaks the bridge protocol › a request nobody answers times out and says a modal dialog or a locked desktop may be the cause"
    Then the desktop internal case passes

  Scenario: ProcessTransport speaks the bridge protocol › after a timeout the bridge is KILLED, pending requests fail at once and later ones do not wait again
    When I run the desktop internal case "transport:ProcessTransport speaks the bridge protocol › after a timeout the bridge is KILLED, pending requests fail at once and later ones do not wait again"
    Then the desktop internal case passes

  Scenario: ProcessTransport speaks the bridge protocol › a bridge that crashes fails the pending request with its stderr, and everything after
    When I run the desktop internal case "transport:ProcessTransport speaks the bridge protocol › a bridge that crashes fails the pending request with its stderr, and everything after"
    Then the desktop internal case passes

  Scenario: ProcessTransport speaks the bridge protocol › a bridge that closed its input does not crash the test run with an uncaught EPIPE: the request fails with a clear error
    When I run the desktop internal case "transport:ProcessTransport speaks the bridge protocol › a bridge that closed its input does not crash the test run with an uncaught EPIPE: the request fails with a clear error"
    Then the desktop internal case passes

  Scenario: PowerShellTransport launches the verified script with the right PowerShell arguments › default: a temporary copy of the verified bytes, -NoProfile -ExecutionPolicy Bypass -File, the allow-list as -AllowProgIds; the copy is deleted on close
    When I run the desktop internal case "transport:PowerShellTransport launches the verified script with the right PowerShell arguments › default: a temporary copy of the verified bytes, -NoProfile -ExecutionPolicy Bypass -File, the allow-list as -AllowProgIds; the copy is deleted on close"
    Then the desktop internal case passes

  Scenario: PowerShellTransport launches the verified script with the right PowerShell arguments › with an approved script folder: that file is run in place and ExecutionPolicy is left alone
    When I run the desktop internal case "transport:PowerShellTransport launches the verified script with the right PowerShell arguments › with an approved script folder: that file is run in place and ExecutionPolicy is left alone"
    Then the desktop internal case passes

  Scenario: PowerShellTransport launches the verified script with the right PowerShell arguments › a script that is not the shipped one never reaches PowerShell: nothing is spawned
    When I run the desktop internal case "transport:PowerShellTransport launches the verified script with the right PowerShell arguments › a script that is not the shipped one never reaches PowerShell: nothing is spawned"
    Then the desktop internal case passes

  Scenario: PowerShellTransport launches the verified script with the right PowerShell arguments › a session works end to end through it
    When I run the desktop internal case "transport:PowerShellTransport launches the verified script with the right PowerShell arguments › a session works end to end through it"
    Then the desktop internal case passes

  # From tests/desktop/endToEnd.spec.ts (5 tests)

  Scenario: Enterprise Guide by COM over the line protocol: connect, open, run, statuses, export, save, quit
    When I run the desktop internal case "endToEnd:Enterprise Guide by COM over the line protocol: connect, open, run, statuses, export, save, quit"
    Then the desktop internal case passes

  Scenario: the COM allow-list is the bridge's own: widening it on the TypeScript side does not get past a bridge started with a narrower one
    When I run the desktop internal case "endToEnd:the COM allow-list is the bridge's own: widening it on the TypeScript side does not get past a bridge started with a narrower one"
    Then the desktop internal case passes

  Scenario: Management Console over the line protocol: launch, rejected logon (once, LogonRejected), then a correct logon and navigation
    When I run the desktop internal case "endToEnd:Management Console over the line protocol: launch, rejected logon (once, LogonRejected), then a correct logon and navigation"
    Then the desktop internal case passes

  Scenario: Enterprise Guide screens over the line protocol: connect, open a project, run a program, read the log
    When I run the desktop internal case "endToEnd:Enterprise Guide screens over the line protocol: connect, open a project, run a program, read the log"
    Then the desktop internal case passes

  Scenario: a bridge that dies mid-session fails the next step with BRIDGE_EXITED, not a hang
    When I run the desktop internal case "endToEnd:a bridge that dies mid-session fails the next step with BRIDGE_EXITED, not a hang"
    Then the desktop internal case passes
