# The worked examples

Four heavily commented Gherkin features in this folder (`example_*.feature`), one per program. They are **documentation**:
this repo is a utility repo and runs no features - the examples are kept to read and copy, exactly as they ran on the built-in
**stand-in desktop**. To run one, put it (or your version of it) in a consumer repo whose steps register this package's
vocabulary - for SAS, `referenced-automation-ui-api` (`features/sas/`) - and run it there on the stand-in. The comment above
each feature explains every setting it relies on; the steps are the shared vocabulary (`src/bdd`) and the consumer's own
steps (ui-api's `registerSasSteps`).

Read one top to bottom, then copy the parts you need. **Each line is explained with the `.env` key it uses**; every key is documented in [`.env.example`](../.env.example) (what it is for, valid values, default, where to find the value in the SAS program).

| Example | Program | Route | What it shows |
|---|---|---|---|
| [`example_01_management_console.feature`](../examples/example_01_management_console.feature) | SAS Management Console | screens (last resort) | Log on through the logon guard, open the User Manager, find a user, group; your own locators; evidence; the failure message that says what *is* on the screen; the logon dialog before logging on |
| [`example_02_enterprise_guide_com.feature`](../examples/example_02_enterprise_guide_com.feature) | SAS Enterprise Guide | **COM (first choice)** | Open a project, run it, read each program's status and log, export the results, register the export for clean-up, quit |
| [`example_03_enterprise_guide_screens.feature`](../examples/example_03_enterprise_guide_screens.feature) | SAS Enterprise Guide | screens (second) | Connect, open a project, run a program, read the results; a dialog handler; evidence |
| [`example_04_safety_policy.feature`](../examples/example_04_safety_policy.feature) | (policy) | | What happens when a test steps outside its rules: a run outside the namespace is refused before anything runs, and the refusal is in the audit log |

## The keys the examples use

| Key | Where | What it does in the example |
|---|---|---|
| `SAS_DESKTOP_SIMULATOR` | 01-04 | `true` = the stand-in desktop. A consumer's run sets it (its SAS test forces it for the stand-in runs) |
| `SAS_SMC_PATH`, `SAS_SMC_PROFILE` | 01 | launch the console, choose its connection profile |
| `SAS_EG_PATH`, `SAS_EG_PROFILE` | 02, 03 | launch Enterprise Guide for the screens; activate the server profile |
| `SAS_EG_PROGID`, `SAS_COM_PROGIDS`, `SAS_DESKTOP_POWERSHELL` | 02 | which COM class to create; which classes are allowed at all; the 32-bit PowerShell for a 32-bit Enterprise Guide |
| `SAS_SMC_USER`, `SAS_SMC_PASSWORD`, `SAS_EG_USER`, `SAS_EG_PASSWORD`, `SAS_USER`, `SAS_PASSWORD` | 01, 03 | the login (the password is a secret: `.env.<ENV>.local` only); the stand-in has its own demo login |
| `SAS_LOGON_FAILURE_COOLDOWN_MIN` | 01, 03 | a rejected logon is typed once, then refused for this long |
| `SAS_APP_MODE` | 01, 03 | `launch` (start the program), `attach` (use the open one, never close it), `auto` |
| `SAS_ENVIRONMENT`, `SAS_ENVIRONMENTS_FILE` | 01-04 | which declared environment the run works against (the stand-in is `simulator`) |
| `SAS_ALLOW_OUTSIDE_NAMESPACE`, `SAS_ALLOW_OUTSIDE_NAMESPACE_REASON`, `SAS_NAMESPACE_PATTERN` | 02-04 | the run's namespace `AUTO_<runId>`; the logged exception to "change only what you created" |
| `SAS_DESKTOP_TIMEOUT_MS`, `SAS_DESKTOP_EVIDENCE` | 01, 03 | how long a step waits; `steps` = a screenshot after every changing step |
| `SAS_EVIDENCE` | 01, 03 | what the report gets automatically (failure by default) |
| `SAS_CLEANUP_FAILURE` | 02 | what a failed clean-up does to its test |
| `SAS_AUDIT_FILE` | 04 | where the audit log is written |

## The stand-in's project

The sample Enterprise Guide project is filed under the run's namespace on purpose (`C:\Projects\AUTO_<runId>_Sales.egp`, programs `AUTO_<runId>_Program` and `AUTO_<runId>_Summary`): **running a project or a program is an update, and a run may only change objects named with its own namespace.** Your real project has its own name. Either name test projects `AUTO_<runId>_...`, or deliberately run an existing one with `SAS_ALLOW_OUTSIDE_NAMESPACE=true` and a `SAS_ALLOW_OUTSIDE_NAMESPACE_REASON` (written to the audit log). Example 4 shows the refusal.

## Against the real programs

The stand-in proves the framework's flows, **not** that SAS looks like this (NOT VERIFIED on a real desktop). To run an example against the real programs: copy it into the consumer repo (for SAS, `referenced-automation-ui-api`'s `features/sas/`), where the SAS test runs it against the real desktop when the stand-in options are off, fill in `.env.<ENV>` and `.env.<ENV>.local` ([README, Windows first run](../README.md#windows-first-run-powershell-from-zero-to-your-first-test)), and change the names in the example's steps (the user, the group, the project ...) to ones that exist in your SAS system.

For a first run on the machine where SAS is installed, use the read-only [sample tests](../README.md#sample-tests-for-a-machine-with-sas) (in ui-api, `test:sas-real-samples`) before changing an example: they take what to look at from the sample settings and never hard-code a name from the stand-in.
