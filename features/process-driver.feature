# The process driver and the batch tool runner: no shell, tool resolution, the child environment, output caps,
# secrets, timeouts and the process tree, the guard/audit on every call, and arguments built from an option table.
# Converted from tests/process/processDriver.spec.ts and tests/process/batchToolRunner.spec.ts via the internal
# steps in features/steps/internal-core.ts, using the same fake batch tool (tests/process/support/fake-batch-tool.js).
@internal-core
Feature: Process driver and batch tool runner

  # ---- arguments from the option table (batchToolRunner.spec.ts) ----

  Scenario: Logical names become the tool's flags, in the table order; styles: separate, joined, switch, list
    Then logical option names become the tool flags in table order: separate, joined, switch and list styles

  Scenario: An option that is not in the table is refused: there is no pass-through of raw flags
    Then an option that is not in the table is refused: there is no pass-through of raw flags

  Scenario: A value that starts with a dash, an empty value, a control character and a pattern mismatch are refused
    Then a value starting with a dash, an empty value, a control character and a pattern mismatch are refused, and allowLeadingDash permits a negative number

  Scenario: A required option must be given; a switch takes true only
    Then a required option must be given and a switch takes true only

  Scenario: A secret option is listed in secretArgs; via stdin it never appears in the arguments at all
    Then a secret option is listed in secretArgs, and via stdin it never appears in the arguments at all; only one stdin secret is allowed

  # ---- running and mapping the exit code (batchToolRunner.spec.ts) ----

  Scenario: Success: ok, the output parsed with the chosen parser, the meaning from the table, verified false
    Then a successful run is ok with the output parsed by the chosen parser, the meaning from the table and verified false

  Scenario: Every code in the table maps to its meaning, ok flag, retryable and rejectedCredentials
    Then every exit code in the table maps to its meaning, ok flag, retryable and rejectedCredentials

  Scenario: A code that is not in the table is not ok and says so; unmappedExit can override
    Then an exit code that is not in the table is not ok and says so, and unmappedExit can override it

  Scenario: A batch tool timeout is not ok, retryable, and says the tree was ended
    Then a batch tool timeout is not ok, is retryable, and says the tree was ended

  Scenario: Parsers: raw, lines, json, keyvalue; a bad json is reported as a parse failure, not as success
    Then the output parsers are raw, lines, json and keyvalue, and bad json is a parse failure, not a success

  Scenario: A custom parser can be supplied in code
    Then a custom parser can be supplied in code

  Scenario: runOrThrow throws BatchToolFailed with the meaning and the end of stderr; NOT VERIFIED is said in the message
    Then runOrThrow throws BatchToolFailed with the meaning and the end of stderr, and says NOT VERIFIED unless the table is verified

  Scenario: A secret passed to the tool is masked in the result, even when the tool echoes it, and never reaches the audit file
    When a batch tool echoes a secret it was passed and exits with the logon-rejected code
    Then the secret is masked in the result, never reaches the audit file, and rejectedCredentials is true

  Scenario: A password sent via stdin reaches the tool and never appears on its command line
    Then a password sent via stdin reaches the tool and never appears on its command line

  # ---- policy and audit (batchToolRunner.spec.ts) ----

  Scenario: The table's kind and the call's target and host go to the guard; the operation is named after the tool
    Then the table kind and the call target and host go to the guard, and the operation is named after the tool

  Scenario: With the real policy a destructive tool is refused outside the namespace and nothing runs
    When a destructive batch tool is run outside the namespace and then inside it with the real policy
    Then the outside run is refused as outside-namespace and nothing ran, the inside run is ok, and the audit shows denied then ok

  # ---- the option table file (batchToolRunner.spec.ts) ----

  Scenario: The option table file is read, validated and every table is NOT VERIFIED unless it says so; no file configured means none
    Then the batch tools file is read and validated, every table is NOT VERIFIED unless it says so, and no file configured means none

  Scenario: Bad option tables are refused with the tool and option named
    Then bad batch tool tables are refused with the tool and option named

  # ---- no shell: the arguments are an array (processDriver.spec.ts) ----

  Scenario: Shell metacharacters, quotes, spaces and newlines arrive exactly as written and nothing is executed
    Then shell metacharacters, quotes, spaces and newlines arrive exactly as written and nothing is executed

  Scenario: A program that needs a shell (a .bat / .cmd file) is refused
    Then a program that needs a shell, a .bat or .cmd file, is refused as tool-not-allowed

  Scenario: NUL characters in an argument are refused
    Then NUL characters in an argument are refused

  # ---- where the program comes from (processDriver.spec.ts) ----

  Scenario: A bare name is found only in SAS_TOOL_DIRS; PATH and the working directory are never searched
    Then a bare tool name is found only in SAS_TOOL_DIRS, never on PATH or in the working directory

  Scenario: Relative paths and dot-dot are refused
    Then relative tool paths and dot-dot paths are refused as tool-not-allowed

  Scenario: A link in a tool folder that points outside it is refused
    Then a link in a tool folder that points outside it is refused

  Scenario: An absolute path outside the folders is allowed by default and refused when explicit paths are off
    Then an absolute path outside the tool folders is allowed by default and refused when explicit paths are off

  Scenario: With explicit paths off, a program inside a tool folder is still allowed
    Then with explicit paths off, a program inside a tool folder is still allowed

  Scenario: A missing or non-executable explicit path is reported
    Then a missing explicit path is tool-not-found and a non-executable one is tool-not-allowed

  Scenario: resolveTool on Windows rules: .exe and .com are tried for a name without extension
    Then resolveTool on Windows rules tries .exe and .com for a name without extension, checked with a fake platform

  Scenario: health() reports a missing tool folder, a world-writable one, and none configured
    Then the driver health reports a missing tool folder, a world-writable one, and none configured

  # ---- the environment the program runs in (processDriver.spec.ts) ----

  Scenario: Only allow-listed variables are passed: a secret in the parent environment never reaches the child
    Then only allow-listed environment variables reach the child: a secret in the parent environment never does

  Scenario: SAS_CHILD_ENV_ALLOW replaces the list; a secret-looking name on it is refused
    Then SAS_CHILD_ENV_ALLOW replaces the allow-list, and a secret-looking or invalid name on it is refused

  Scenario: The call can add its own variables; a secret-looking one is masked in the result
    Then the call can add its own variables, a secret-looking one is masked in the result, and an invalid name is refused

  Scenario: The working directory is the driver's fixed one unless the call gives an absolute one that exists
    Then the working directory is the driver fixed one unless the call gives an absolute one that exists

  # ---- results (processDriver.spec.ts) ----

  Scenario: Exit code, stdout, stderr, duration - a non-zero exit is a result, not an exception
    Then a run result carries exit code, stdout, stderr and duration, and a non-zero exit is a result, not an exception

  Scenario: Stdin is delivered; a tool that does not read it does not hang or crash the driver
    Then stdin is delivered, and a tool that does not read a large stdin does not hang or crash the driver

  Scenario: Without stdin the program sees a closed input
    Then without stdin the program sees a closed input

  Scenario: Output is decoded with the chosen encoding
    Then output is decoded with the chosen encoding

  # ---- output cap (processDriver.spec.ts) ----

  Scenario: Output beyond maxOutputBytes is dropped, the program is not killed for it, and truncated is set
    Then output beyond maxOutputBytes is dropped, the program is not killed for it, and truncated is set

  Scenario: Below the cap nothing is truncated; SAS_PROCESS_MAX_OUTPUT_BYTES sets the default
    Then below the cap nothing is truncated, SAS_PROCESS_MAX_OUTPUT_BYTES sets the default, and a zero cap is refused

  Scenario: A secret cut in half by the cap does not leave its first characters at the end of the output
    Then a secret cut in half by the output cap does not leave its first characters at the end of the output

  # ---- secrets (processDriver.spec.ts) ----

  Scenario: secretArgs are replaced by *** in the command line, stdout and stderr, and the real value still reaches the program
    Then secretArgs are replaced by *** in the command line, stdout and stderr wherever the tool echoes them, and the real value still reaches the program

  Scenario: The program really received the secret
    Then the program really received the secret value

  Scenario: A value after a flag named like a secret is masked in the logged command line even when the caller forgot secretArgs
    Then a value after a flag named like a secret is masked in the described command line even without secretArgs, values with spaces are quoted, and long lines are truncated

  Scenario: Stdin is a secret too: it is masked if the program prints it
    Then stdin is a secret too: it is masked if the program prints it

  Scenario: A start failure never carries the arguments - not in the message, JSON or inspect
    When a broken program is started with a secret argument and fails to start
    Then the start failure is a spawn-failed ProcessError that never carries the secret in its message, JSON, inspect or stack

  # ---- time limit and the process tree (processDriver.spec.ts) ----

  Scenario: A program that runs too long is ended, timedOut is true, exitCode is null - and so is everything it started
    Then a program that runs too long is ended with timedOut and a null exit code, and so is everything it started

  Scenario: A program that ignores SIGTERM is still ended (SIGKILL after the grace time)
    Then a program that ignores SIGTERM is still ended by SIGKILL after the grace time

  Scenario: Negative control - without the tree kill the descendant survives
    Then without the tree kill the descendant survives a plain child kill (negative control)

  Scenario: The abort signal ends the program and its tree; an already aborted signal never starts it
    Then the abort signal ends the program and its tree, and an already aborted signal never starts it

  Scenario: A descendant that keeps the output pipe open after the program exited does not hang the driver; it is ended too
    Then a descendant that keeps the output pipe open after the program exited does not hang the driver and is ended too

  Scenario: close() ends programs that are still running
    Then close ends programs that are still running

  Scenario: On Windows the whole tree is ended with taskkill /T /F, called by absolute path
    Then on Windows the whole tree is ended with taskkill /T /F called by absolute path, and killing a missing process group is not an error

  Scenario: timeoutMs must be a positive whole number; SAS_PROCESS_TIMEOUT_MS sets the default
    Then timeoutMs must be a positive whole number and SAS_PROCESS_TIMEOUT_MS sets the default

  # ---- every call goes through the guard and the audit log (processDriver.spec.ts) ----

  Scenario: The operation handed to the guard carries driver, kind, operation, target, host and the environment; a result is recorded
    Then the operation handed to the guard carries driver, kind, operation, target, host and environment, and a result is recorded

  Scenario: A guard refusal stops everything: the program is not started and nothing is recorded as run
    Then a guard refusal stops everything: the program is not started and nothing is recorded as run

  Scenario: A non-zero exit, a timeout and a start failure are recorded as error; exit 0 as ok - with short facts and no arguments
    Then a non-zero exit, a timeout and a start failure are recorded as error and exit 0 as ok, with short facts and no arguments

  Scenario: With the real policy: a mutating call outside the namespace is refused before anything runs; inside it runs and is audited
    When a destructive process call is made outside the namespace and then inside it with the real policy
    Then the outside call is refused as outside-namespace before anything runs, the inside call runs, and the audit shows denied then ok

  Scenario: With the real policy: a host outside the environment is refused; prod only reads (and only with SAS_ALLOW_PROD_READS)
    Then with the real policy a host outside the environment is refused, and prod only reads and only with SAS_ALLOW_PROD_READS

  Scenario: The audit file never contains a secret passed as an argument
    Then the audit file never contains a secret passed as an argument
