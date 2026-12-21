# Policy and safety: the personal login and secret containment, environment selection and the host allow-list,
# the logon guard, the OS capability matrix, and the safety policy. Converted from tests/core/credentials.spec.ts,
# tests/core/environments.spec.ts, tests/core/logonGuard.spec.ts, tests/core/platform.spec.ts and
# tests/core/safetyPolicy.spec.ts via the internal steps in features/steps/internal-core.ts.
# The headline production read-only rules are also exercised end-to-end by features/example_04_safety_policy.feature
# and features/production/production.feature; the scenarios here are the unit-level rules behind them (every
# safetyPolicy.spec.ts test was converted - see the conversion report for the line-by-line check).
@internal-core
Feature: Policy and safety - credentials, environments, logon guard, platform and the safety policy

  # ---- reading the personal login (credentials.spec.ts) ----

  Scenario: Credentials come from SAS_USER and SAS_PASSWORD
    Then credentialsFor smc from SAS_USER and SAS_PASSWORD gives the user, application, password and source

  Scenario: The application's own variables win, for that application only
    Then the application-specific SAS_SMC variables win for smc only, and SAS_EG variables give the eg user

  Scenario: User and password are one pair: a half-set override is an error, never a mixed pair
    Then a half-set application override is an error saying the pair must be set together, never a mixed pair

  Scenario: Missing or empty values say which setting to set and where, and never print a value
    Then missing or empty credential values say which setting to set and where, as a ConfigurationError, without printing a value

  Scenario: An application name is validated and turned into variable names
    Then credentialVariables turns smc into SAS_SMC_USER and SAS_SMC_PASSWORD, and invalid application names are refused

  Scenario: hasCredentials never throws
    Then hasCredentials is false with nothing set and true with a pair set, and never throws

  Scenario: A password is taken exactly as written, including # and spaces
    Then a password is taken exactly as written including # and spaces, while the user name is trimmed

  # ---- the secret stays inside (credentials.spec.ts) ----

  Scenario: JSON, string conversion, inspect, spread, keys and structuredClone never show the password
    Then JSON, string conversion, inspect, spread, keys and structuredClone of a Credentials never show the password

  Scenario: reveal() is the only way the password comes out
    Then reveal is the only way the password comes out of a Credentials

  Scenario: A password is registered as a secret and removed from any text through the masker
    Then a constructed password is registered as a secret and removed by the masker, including url-encoded and JSON forms

  Scenario: The fingerprint is stable per salt, differs per password and per salt, and does not contain the password
    Then the fingerprint is stable per salt, differs per password and per salt, is 48 hex characters and does not contain the password

  Scenario: An empty user or password cannot be constructed
    Then a Credentials with an empty user or an empty password cannot be constructed

  # ---- selecting an environment (environments.spec.ts) ----

  Scenario: SAS_ENVIRONMENT wins; otherwise the ENV name is used; names are lower-cased
    Then the selected environment name is the ENV name, SAS_ENVIRONMENT wins over it, and names are lower-cased

  Scenario: An invalid environment name is refused
    When I try to select the environment name "../prod"
    Then the last internal call failed matching "not a valid environment name"

  Scenario: An environment that is not declared is refused with how to declare it
    When I try to select the undeclared environment stage
    Then the error is a PolicyViolation with rule unknown-environment naming the declared environments and how to declare it

  # ---- the environments file (environments.spec.ts) ----

  Scenario: The environments file is read from SAS_ENVIRONMENTS_FILE; names are lower-cased; kind and hosts are kept
    When I write a valid environments file and load it through SAS_ENVIRONMENTS_FILE
    Then the loaded names are lower-cased and kind, hosts and description are kept

  Scenario: A configured file that does not exist is an error; a missing default file means no environment is known
    Then a configured environments file that does not exist is an error, and a missing default file means no environment is known

  Scenario: Invalid JSON in the environments file is reported with the file name
    Then invalid JSON in the environments file is reported with the file name

  Scenario: A missing or unknown kind is refused - there is no default
    Then a missing or unknown environment kind is refused with no default

  Scenario: No hosts, a duplicate name, unknown entries and secrets are refused in the environments file
    Then environments with no hosts, a duplicate name, unknown entries or secrets are refused

  Scenario: Host patterns that would allow too much are refused
    Then host patterns that would allow too much are refused and tight patterns are accepted

  # ---- which host a location refers to (environments.spec.ts) ----

  Scenario: parseLocation reads URLs, host:port, UNC paths and plain hosts
    Then parseLocation reads URLs, host:port, UNC paths and plain hosts, lower-cased with the trailing dot removed

  Scenario: A user-info trick names the host the URL really goes to
    Then a user-info trick names the host the URL really goes to

  Scenario: A drive path, an empty string and text with spaces or control characters have no host
    Then a drive path, an empty string and text with spaces or control characters have no host

  # ---- the host allow-list (environments.spec.ts) ----

  Scenario: An exact host, and a single-label wildcard that does not cross dots
    Then an exact host is allowed case-insensitively and a single-label wildcard does not cross dots

  Scenario: A double-star pattern crosses dots; the domain must still match at the end
    Then a double-star pattern crosses dots but the domain must still match at the end

  Scenario: A dot in a pattern is a dot, not any character
    Then a dot in a host pattern is a dot, not any character

  Scenario: A pattern with a port needs that port; one without accepts any
    Then a host pattern with a port needs that port, and one without accepts any port

  Scenario: UNC paths and URLs are checked by their host; the user-info trick is refused
    Then UNC paths and URLs are checked by their host and the user-info trick is refused

  Scenario: assertHostAllowed names the host, the environment, the allowed patterns, and how to proceed
    When I assert the host of a prodmeta URL for a sas-process export
    Then an allowed host does not throw
    And the refusal is a host-not-allowed PolicyViolation naming the host, the environment, the allowed patterns and how to proceed

  Scenario: A location with no determinable host is refused with its own message
    Then a location with no determinable host is refused as not a network location

  Scenario: The registry looks environment names up case-insensitively
    Then the environment registry looks names up case-insensitively and trims them

  # ---- what the failure message says (logonGuard.spec.ts) ----

  Scenario: The logon failure message keeps the cause, says where the credentials came from and what to check, without the password
    Given a fresh logon guard state folder
    When a logon with the wrong password is attempted against the fake SAS
    Then the rejection keeps the cause, says where the credentials came from and what to check, warns about lockout, and never shows the password

  Scenario: The message mentions the cooldown and the marker file when it armed it, and nothing about it when the protection is off
    Given a fresh logon guard state folder
    When a logon with the wrong password is attempted against the fake SAS
    Then the rejection mentions the 15 minute cooldown and the marker file
    When a logon with the wrong password is attempted with the cooldown turned off
    Then the rejection says nothing about refusing to repeat the logon

  Scenario: A password the server echoes in its own message is masked in ours and in the marker
    Given a fresh logon guard state folder
    When a logon fails with the server echoing the password in its own message
    Then the password is masked in the error message and in the marker file

  # ---- the marker (logonGuard.spec.ts) ----

  Scenario: The marker holds environment, application, user, a salted fingerprint and a time - and the password is nowhere in the file
    Given a fresh logon guard state folder
    When a logon with the wrong password is attempted against the fake SAS
    Then the marker holds environment, application, user, a salted fingerprint and a time, and the password is nowhere in the file
    And a second marker for the same password has another salt and another fingerprint

  Scenario: The marker is owner-only
    Given a fresh logon guard state folder
    When a logon with the wrong password is attempted against the fake SAS
    Then the marker file is owner-only with mode 0600

  Scenario: The marker is not under test-results - the default is .sas-state - and that folder is git-ignored
    Given a fresh logon guard state folder
    Then the default marker is .sas-state/logon-failed.json, not under test-results, the folder is git-ignored, and SAS_STATE_DIR sets the state folder

  Scenario: The marker is not written for a failure that was not classified as rejected credentials
    Given a fresh logon guard state folder
    When a logon fails with a timeout that is not classified as rejected credentials
    Then the original error passes through unwrapped and no marker is written

  Scenario: A damaged marker protects nothing and breaks nothing
    Given a fresh logon guard state folder
    Then a damaged marker protects nothing and breaks nothing: a good logon still succeeds

  # ---- the cooldown (logonGuard.spec.ts) ----

  Scenario: The same environment, application, user and password is refused at once - nothing is sent to SAS again
    Given a fresh logon guard state folder
    When the same wrong logon is attempted twice against the fake SAS
    Then the second attempt is a cooldown refusal and SAS was contacted only once

  Scenario: The cooldown message says what happened, when, and the three ways on - and never the password
    Given a fresh logon guard state folder
    When a wrong logon is recorded and the same logon is attempted again for the cooldown message
    Then the cooldown message says the logon was not attempted, what happened and when, and the three ways on, without the password

  Scenario: A changed password clears the stop by itself, and a successful logon removes the marker
    Given a fresh logon guard state folder
    When a logon with the wrong password is attempted against the fake SAS
    Then a changed password clears the stop by itself and a successful logon removes the marker

  Scenario: A changed user, application or environment is not stopped, and its own failure is recorded next to the first
    Given a fresh logon guard state folder
    When wrong logons are recorded for another user, another application and another environment
    Then each of those logons really tried, its failure is recorded next to the first, and each is still protected

  Scenario: A success clears only its own environment/application/user marker
    Given a fresh logon guard state folder
    When wrong logons are recorded for another user and for ajoshi, then ajoshi logs on successfully
    Then the success clears only its own marker and the other user marker remains

  Scenario: The user name is compared case-insensitively for the cooldown
    Given a fresh logon guard state folder
    When a logon with the wrong password is attempted against the fake SAS
    Then the user name and environment are compared case-insensitively for the cooldown

  Scenario: The cooldown ends after its time; deleting the marker ends it at once
    Given a fresh logon guard state folder
    When a logon failure is recorded 20 minutes ago
    Then a 15 minute cooldown has ended and a 30 minute cooldown has more than 9 minutes left
    And after a real retry the cooldown is armed again, and deleting the marker ends it at once

  Scenario: A timestamp too far in the future is not trusted
    Given a fresh logon guard state folder
    Then a failure timestamp too far in the future is not trusted

  Scenario: Time can be injected: the cooldown ends exactly when it says
    Given a fresh logon guard state folder
    Then with injected time the cooldown still holds at 14 minutes and has ended at 16 minutes

  Scenario: SAS_LOGON_FAILURE_COOLDOWN_MIN defaults to 15, 0 turns the protection off, a non-number is an error
    Given a fresh logon guard state folder
    Then the cooldown setting defaults to 15, accepts 30, and refuses a non-number and a negative value
    And with the cooldown off nothing is written and every attempt goes to SAS

  Scenario: Negative control - without the protection a retry loop locks the account; with it the account is hit once
    Given a fresh logon guard state folder
    Then without the protection five retries lock the account, and with it the account is hit only once

  Scenario: assertAllowed alone refuses without running anything
    Given a fresh logon guard state folder
    Then assertAllowed refuses the cooled-down logon without running anything and allows a good one

  # ---- what works on which operating system (platform.spec.ts) ----

  Scenario: On win32, darwin and linux the core, the command-line driver, the converters and the stand-in are available
    Then on win32, darwin and linux the core, process, converters and simulator capabilities are available

  Scenario: The real desktop is available on Windows, and elsewhere only through a remote host or as the stand-in
    Then the real desktop is available on Windows, and elsewhere only through a remote transport or as the stand-in

  Scenario: The platform text says what to do instead, and that Windows tools are .exe and shells are never used
    Then the platform text says what to do instead, and that Windows tools are .exe files and batch files are refused

  Scenario: formatPlatform names the system and marks what is missing
    Then formatPlatform names the operating system and marks what is missing

  Scenario: An unknown operating system is named as it is reported
    Then an unknown operating system is named as it is reported

  # ---- environment and host (safetyPolicy.spec.ts) ----

  Scenario: An unknown environment is refused by the safety policy, for a read as well
    Then an unknown environment is refused for a read and for a create, with how to proceed

  Scenario: A host that is not on the environment allow-list is refused - even for a read, even inside the namespace
    Then a host that is not on the environment allow-list is refused, even for a read, even inside the namespace, and for a user-info trick URL

  Scenario: A mutating action must name a host or say it is local; a local one is allowed
    Then a mutating action must name a host or say it is local, a local one is allowed, and a nonprod read without a host is allowed

  Scenario: An invalid operation kind is refused
    Then an invalid operation kind is refused as invalid-operation

  # ---- production is read-only (safetyPolicy.spec.ts) ----

  Scenario: Every mutating kind is refused in prod, with or without the override settings, inside the namespace or not
    Then every mutating kind is refused in prod as prod-read-only, with or without the override settings, inside the namespace or not

  Scenario: Reads in prod are off unless SAS_ALLOW_PROD_READS=true, and need a host on the allow-list
    Then prod reads are off unless SAS_ALLOW_PROD_READS is true, and then still need a host on the allow-list

  Scenario: SAS_ALLOW_PROD_READS is read as a strict boolean
    Then SAS_ALLOW_PROD_READS is read as a strict boolean

  # ---- the test namespace on nonprod (safetyPolicy.spec.ts) ----

  Scenario: Reads are allowed anywhere on nonprod
    Then reads are allowed anywhere on nonprod

  Scenario: Create, update and destructive are allowed inside the run namespace
    Then create, update and destructive are allowed inside the run namespace as a name, a path containing it, or a UNC path

  Scenario: Outside the namespace is refused, and the message says which rule and how to proceed
    Then a target outside the namespace is refused as outside-namespace and the message names the namespace, run.ns and the override settings

  Scenario: Another run's namespace, a similar prefix and a different boundary are outside
    Then another run namespace, a similar prefix and a truncated namespace are outside

  Scenario: The namespace comparison ignores case
    Then the namespace comparison ignores case

  Scenario: A mutating action without a target is refused
    Then a mutating action without a target is refused as target-required

  Scenario: Every target of a list must be inside the namespace
    Then every target of a list must be inside the namespace

  Scenario: A path that climbs out with dot-dot is refused even when it starts inside the namespace
    Then a path that climbs out with dot-dot or a control character is refused as invalid-target even when it starts inside the namespace

  Scenario: A wildcard is refused for a destructive action only
    Then a wildcard target is refused for a destructive action only

  Scenario: SAS_NAMESPACE_PATTERN changes the prefix the policy checks
    Then SAS_NAMESPACE_PATTERN changes the prefix the policy checks

  # ---- the outside-namespace override (safetyPolicy.spec.ts) ----

  Scenario: The override needs the reason: on without a reason (or a tiny one) is refused
    Then the outside-namespace override without a reason, or with a tiny one, is refused as override-reason-missing

  Scenario: A reason alone changes nothing
    Then an override reason alone, without the override switch, changes nothing

  Scenario: The override allows it, and the audit record carries the override name and the reason
    When the outside-namespace override is on with a proper reason and I authorize and record the operation
    Then the audit record carries the override name and the reason

  Scenario: The override does not lift anything else: not production, not the host list, not dot-dot, not a missing target
    Then the override lifts nothing else: not production, not the host list, not dot-dot, not a missing target

  # ---- the audit trail of decisions (safetyPolicy.spec.ts) ----

  Scenario: A refusal writes a denied record naming the rule; an allowed call writes nothing until record()
    When a policy refusal happens and then an allowed call is authorized
    Then the refusal wrote one denied record naming the rule, and the allowed call wrote nothing until record is called

  Scenario: An unwritable audit log stops the action before it starts (fail closed)
    Then an unwritable audit log stops every action before it starts, even a refusal

  Scenario: guardedOperation authorizes, runs and records; records error and rethrows on failure; nothing runs when refused
    Then guardedOperation authorizes, runs and records ok with a duration, records error and rethrows on failure, and runs nothing when refused
