@sas @regression
Feature: The SAS step vocabulary, tested against itself
  Self-referential scenarios converted from tests/bdd/steps.spec.ts: each scenario writes a small plain
  Playwright spec that drives registerDesktopSteps (from the built package) against the stand-in desktop
  through a step rig mirroring tests/bdd/stepRig.ts, runs it in a nested Playwright run, and asserts on
  what that run reported. Every "passes" case keeps its "fails" case: a step that cannot fail proves nothing.
  No real SAS program is involved.

  # ---- Management Console steps ----

  Scenario: SMC: the user, group, library and server steps pass for what is there and fail - saying what IS there - for what is not
    Given a new nested run
    And a nested spec "steps.spec.js":
      """
      const { test, expect } = require(__PW__);
      const { randomUUID } = require('node:crypto');
      const fs = require('node:fs');
      const os = require('node:os');
      const path = require('node:path');
      const fw = require(__FRAMEWORK__);
      const { ConfigReader, placeholders, logger } = require(__UTILS__);
      const Transport = require(path.join(__ROOT__, 'node_modules', 'winston-transport'));
      const RUN_ID = '261023120000abcd';
      const ENVIRONMENTS_FILE = path.join(__ROOT__, 'tests', 'fixtures', 'environments.json');
      const tempDir = (prefix = 'sas-steps-') => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), prefix)));
      const reader = (values = {}) => new ConfigReader({ ENV: 'qa', SAS_ENVIRONMENTS_FILE: ENVIRONMENTS_FILE, ...values });
      const settingsFor = (values = {}, options = {}) => fw.fixtures.resolveSettings({ env: reader(values), runId: RUN_ID, ...options });
      async function captureLogs(run, level = 'debug') {
        const lines = [];
        class Capture extends Transport {
          log(info, callback) { lines.push(JSON.stringify(info)); callback(); }
        }
        const capture = new Capture();
        const previous = logger.level;
        logger.level = level;
        logger.add(capture);
        try { return { result: await run(), lines }; }
        catch (error) { return { result: undefined, error, lines }; }
        finally { logger.remove(capture); logger.level = previous; }
      }
      let savedEnv = {};
      test.beforeEach(() => {
        savedEnv = {};
        for (const key of Object.keys(process.env)) if (key.startsWith('SAS_')) { savedEnv[key] = process.env[key]; delete process.env[key]; }
        fw.core.clearRegisteredSecrets();
      });
      test.afterEach(() => {
        for (const key of Object.keys(process.env)) if (key.startsWith('SAS_') && !(key in savedEnv)) delete process.env[key];
        for (const [key, value] of Object.entries(savedEnv)) if (value !== undefined) process.env[key] = value;
        fw.core.clearRegisteredSecrets();
      });
      function recordSteps() {
        const steps = [];
        const make = (keyword) => (pattern, implementation) => void steps.push({ keyword, pattern: String(pattern), implementation });
        fw.registerDesktopSteps({ Given: make('Given'), When: make('When'), Then: make('Then') });
        return steps;
      }
      function stepRig(options = {}) {
        fw.desktop.clearRejectedLogons();
        const dir = tempDir();
        const values = { SAS_STATE_DIR: dir, SAS_EVIDENCE_DIR: dir, SAS_ASSERT_TIMEOUT_MS: '400', ...(options.values ?? {}) };
        const settings = settingsFor(values, { simulator: true });
        const fake = fw.desktop.startFakeDesktop(options.desktop);
        const session = fake.session();
        const run = settings.run;
        fw.fixtures.registerSampleProject(fake, run);
        const guard = new fw.core.LogonGuard({ env: settings.env });
        const logon = new fw.fixtures.LogonHelper({ guard, credentials: new fw.fixtures.CredentialSource(settings.env, fake), environment: settings.environmentName, defaultProfiles: { smc: 'Dev Metadata Server', eg: 'Dev SAS Server' } });
        const scenario = new fw.fixtures.DesktopScenario();
        const vars = new placeholders.ScenarioVariables(reader(values));
        vars.set('namespace', run.namespacePrefix);
        const steps = recordSteps();
        const lazy = {};
        const fixtures = () => ({
          desktopScenario: scenario, logon, desktopSettings: settings, runContext: run, vars,
          get smc() { return lazy.smc; },
          get eg() { return lazy.eg; },
          get egCom() { return lazy.egCom; },
          get smcLoggedOn() { return lazy.smc.app; },
          get egLoggedOn() { return lazy.eg.app; },
        });
        return {
          fake, session, run, settings, scenario, vars, logon, guard, dir, steps,
          project: fw.fixtures.sampleProjectPath(run),
          program: (name) => fw.fixtures.sampleProgramName(run, name),
          async openSmc(loggedOn = true) { lazy.smc = await fw.desktop.SasManagementConsole.launch(session, { path: fw.desktop.FAKE_SMC_PATH }); if (loggedOn) await logon.smc(lazy.smc); return lazy.smc; },
          async openEg(loggedOn = true) { lazy.eg = await fw.desktop.SasEnterpriseGuideUi.launch(session, { path: fw.desktop.FAKE_EG_PATH }); if (loggedOn) await logon.eg(lazy.eg); return lazy.eg; },
          async openEgCom() { lazy.egCom = await fw.desktop.SasEnterpriseGuide.connect(session, {}); return lazy.egCom; },
          async step(keywordAndPattern, ...args) {
            const found = steps.filter((s) => `${s.keyword} ${s.pattern}` === keywordAndPattern);
            if (found.length !== 1) throw new Error(`${found.length} steps are registered as "${keywordAndPattern}"`);
            await found[0].implementation(fixtures(), ...args);
          },
        };
      }
      const failure = async (run) => {
        const error = await run().then(() => undefined, (e) => e);
        if (error === undefined) throw new Error('the step was expected to fail but passed');
        return error instanceof Error ? error.message : String(error);
      };
      const TYPE_FROM_SETTING = 'When I enter the secret {string} in the field named {string}';

      test('SMC: the user, group, library and server steps pass for what is there and fail - saying what IS there - for what is not', async () => {
      const rig = await stepRig();
      await rig.openSmc();
      await rig.step('Given SAS Management Console is open and I am logged on');
      await rig.step('When I open the {string} plug-in', 'User Manager');
      await rig.step('Then the user {string} is listed', 'sasdemo');
      await rig.step('Then the user {string} is listed', 'SASDEMO');
      await rig.step('Then the user {string} is not listed', 'Nobody Atall');
      expect(await failure(() => rig.step('Then the user {string} is listed', 'Nobody Atall'))).toMatch(/does not list the user "Nobody Atall" \(it lists "Alice Analyst", "Bob Builder", "sasdemo"\)/);
      expect(await failure(() => rig.step('Then the user {string} is not listed', 'sasdemo'))).toMatch(/lists the user "sasdemo", which was expected to be absent/);
      await rig.step('Then the group {string} is listed', 'bi users');
      expect(await failure(() => rig.step('Then the group {string} is listed', 'Nope'))).toContain('it lists "BI Users", "SAS Administrators"');
      await rig.step('When I open the {string} plug-in', 'Library Manager');
      await rig.step('Then the library {string} is listed', 'Orion');
      expect(await failure(() => rig.step('Then the library {string} is listed', 'Nope'))).toContain('"Orion"');
      await rig.step('When I open the {string} plug-in', 'Server Manager');
      await rig.step('Then the server {string} has the status {string}', 'SASMeta - Metadata Server', 'running');
      expect(await failure(() => rig.step('Then the server {string} has the status {string}', 'SASMeta - Metadata Server', 'Stopped'))).toContain('is "Running", expected "Stopped"');
      expect(await failure(() => rig.step('Then the server {string} has the status {string}', 'No Such Server', 'Running'))).toContain('does not list a server named "No Such Server"');
      });

      """
    When I run the nested specs
    Then the nested test "SMC: the user, group, library and server steps pass for what is there and fail - saying what IS there - for what is not" passed

  Scenario: SMC: an unknown plug-in is the desktop layer own clear error
    Given a new nested run
    And a nested spec "steps.spec.js":
      """
      const { test, expect } = require(__PW__);
      const { randomUUID } = require('node:crypto');
      const fs = require('node:fs');
      const os = require('node:os');
      const path = require('node:path');
      const fw = require(__FRAMEWORK__);
      const { ConfigReader, placeholders, logger } = require(__UTILS__);
      const Transport = require(path.join(__ROOT__, 'node_modules', 'winston-transport'));
      const RUN_ID = '261023120000abcd';
      const ENVIRONMENTS_FILE = path.join(__ROOT__, 'tests', 'fixtures', 'environments.json');
      const tempDir = (prefix = 'sas-steps-') => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), prefix)));
      const reader = (values = {}) => new ConfigReader({ ENV: 'qa', SAS_ENVIRONMENTS_FILE: ENVIRONMENTS_FILE, ...values });
      const settingsFor = (values = {}, options = {}) => fw.fixtures.resolveSettings({ env: reader(values), runId: RUN_ID, ...options });
      async function captureLogs(run, level = 'debug') {
        const lines = [];
        class Capture extends Transport {
          log(info, callback) { lines.push(JSON.stringify(info)); callback(); }
        }
        const capture = new Capture();
        const previous = logger.level;
        logger.level = level;
        logger.add(capture);
        try { return { result: await run(), lines }; }
        catch (error) { return { result: undefined, error, lines }; }
        finally { logger.remove(capture); logger.level = previous; }
      }
      let savedEnv = {};
      test.beforeEach(() => {
        savedEnv = {};
        for (const key of Object.keys(process.env)) if (key.startsWith('SAS_')) { savedEnv[key] = process.env[key]; delete process.env[key]; }
        fw.core.clearRegisteredSecrets();
      });
      test.afterEach(() => {
        for (const key of Object.keys(process.env)) if (key.startsWith('SAS_') && !(key in savedEnv)) delete process.env[key];
        for (const [key, value] of Object.entries(savedEnv)) if (value !== undefined) process.env[key] = value;
        fw.core.clearRegisteredSecrets();
      });
      function recordSteps() {
        const steps = [];
        const make = (keyword) => (pattern, implementation) => void steps.push({ keyword, pattern: String(pattern), implementation });
        fw.registerDesktopSteps({ Given: make('Given'), When: make('When'), Then: make('Then') });
        return steps;
      }
      function stepRig(options = {}) {
        fw.desktop.clearRejectedLogons();
        const dir = tempDir();
        const values = { SAS_STATE_DIR: dir, SAS_EVIDENCE_DIR: dir, SAS_ASSERT_TIMEOUT_MS: '400', ...(options.values ?? {}) };
        const settings = settingsFor(values, { simulator: true });
        const fake = fw.desktop.startFakeDesktop(options.desktop);
        const session = fake.session();
        const run = settings.run;
        fw.fixtures.registerSampleProject(fake, run);
        const guard = new fw.core.LogonGuard({ env: settings.env });
        const logon = new fw.fixtures.LogonHelper({ guard, credentials: new fw.fixtures.CredentialSource(settings.env, fake), environment: settings.environmentName, defaultProfiles: { smc: 'Dev Metadata Server', eg: 'Dev SAS Server' } });
        const scenario = new fw.fixtures.DesktopScenario();
        const vars = new placeholders.ScenarioVariables(reader(values));
        vars.set('namespace', run.namespacePrefix);
        const steps = recordSteps();
        const lazy = {};
        const fixtures = () => ({
          desktopScenario: scenario, logon, desktopSettings: settings, runContext: run, vars,
          get smc() { return lazy.smc; },
          get eg() { return lazy.eg; },
          get egCom() { return lazy.egCom; },
          get smcLoggedOn() { return lazy.smc.app; },
          get egLoggedOn() { return lazy.eg.app; },
        });
        return {
          fake, session, run, settings, scenario, vars, logon, guard, dir, steps,
          project: fw.fixtures.sampleProjectPath(run),
          program: (name) => fw.fixtures.sampleProgramName(run, name),
          async openSmc(loggedOn = true) { lazy.smc = await fw.desktop.SasManagementConsole.launch(session, { path: fw.desktop.FAKE_SMC_PATH }); if (loggedOn) await logon.smc(lazy.smc); return lazy.smc; },
          async openEg(loggedOn = true) { lazy.eg = await fw.desktop.SasEnterpriseGuideUi.launch(session, { path: fw.desktop.FAKE_EG_PATH }); if (loggedOn) await logon.eg(lazy.eg); return lazy.eg; },
          async openEgCom() { lazy.egCom = await fw.desktop.SasEnterpriseGuide.connect(session, {}); return lazy.egCom; },
          async step(keywordAndPattern, ...args) {
            const found = steps.filter((s) => `${s.keyword} ${s.pattern}` === keywordAndPattern);
            if (found.length !== 1) throw new Error(`${found.length} steps are registered as "${keywordAndPattern}"`);
            await found[0].implementation(fixtures(), ...args);
          },
        };
      }
      const failure = async (run) => {
        const error = await run().then(() => undefined, (e) => e);
        if (error === undefined) throw new Error('the step was expected to fail but passed');
        return error instanceof Error ? error.message : String(error);
      };
      const TYPE_FROM_SETTING = 'When I enter the secret {string} in the field named {string}';

      test('SMC: an unknown plug-in is the desktop layer own clear error', async () => {
      const rig = await stepRig();
      await rig.openSmc();
      await rig.step('Given SAS Management Console is open and I am logged on');
      expect(await failure(() => rig.step('When I open the {string} plug-in', 'Nonsense Manager'))).toContain('unknown plug-in "Nonsense Manager"');
      });

      """
    When I run the nested specs
    Then the nested test "SMC: an unknown plug-in is the desktop layer own clear error" passed

  Scenario: SMC: a Management Console step without the Given says what to start with
    Given a new nested run
    And a nested spec "steps.spec.js":
      """
      const { test, expect } = require(__PW__);
      const { randomUUID } = require('node:crypto');
      const fs = require('node:fs');
      const os = require('node:os');
      const path = require('node:path');
      const fw = require(__FRAMEWORK__);
      const { ConfigReader, placeholders, logger } = require(__UTILS__);
      const Transport = require(path.join(__ROOT__, 'node_modules', 'winston-transport'));
      const RUN_ID = '261023120000abcd';
      const ENVIRONMENTS_FILE = path.join(__ROOT__, 'tests', 'fixtures', 'environments.json');
      const tempDir = (prefix = 'sas-steps-') => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), prefix)));
      const reader = (values = {}) => new ConfigReader({ ENV: 'qa', SAS_ENVIRONMENTS_FILE: ENVIRONMENTS_FILE, ...values });
      const settingsFor = (values = {}, options = {}) => fw.fixtures.resolveSettings({ env: reader(values), runId: RUN_ID, ...options });
      async function captureLogs(run, level = 'debug') {
        const lines = [];
        class Capture extends Transport {
          log(info, callback) { lines.push(JSON.stringify(info)); callback(); }
        }
        const capture = new Capture();
        const previous = logger.level;
        logger.level = level;
        logger.add(capture);
        try { return { result: await run(), lines }; }
        catch (error) { return { result: undefined, error, lines }; }
        finally { logger.remove(capture); logger.level = previous; }
      }
      let savedEnv = {};
      test.beforeEach(() => {
        savedEnv = {};
        for (const key of Object.keys(process.env)) if (key.startsWith('SAS_')) { savedEnv[key] = process.env[key]; delete process.env[key]; }
        fw.core.clearRegisteredSecrets();
      });
      test.afterEach(() => {
        for (const key of Object.keys(process.env)) if (key.startsWith('SAS_') && !(key in savedEnv)) delete process.env[key];
        for (const [key, value] of Object.entries(savedEnv)) if (value !== undefined) process.env[key] = value;
        fw.core.clearRegisteredSecrets();
      });
      function recordSteps() {
        const steps = [];
        const make = (keyword) => (pattern, implementation) => void steps.push({ keyword, pattern: String(pattern), implementation });
        fw.registerDesktopSteps({ Given: make('Given'), When: make('When'), Then: make('Then') });
        return steps;
      }
      function stepRig(options = {}) {
        fw.desktop.clearRejectedLogons();
        const dir = tempDir();
        const values = { SAS_STATE_DIR: dir, SAS_EVIDENCE_DIR: dir, SAS_ASSERT_TIMEOUT_MS: '400', ...(options.values ?? {}) };
        const settings = settingsFor(values, { simulator: true });
        const fake = fw.desktop.startFakeDesktop(options.desktop);
        const session = fake.session();
        const run = settings.run;
        fw.fixtures.registerSampleProject(fake, run);
        const guard = new fw.core.LogonGuard({ env: settings.env });
        const logon = new fw.fixtures.LogonHelper({ guard, credentials: new fw.fixtures.CredentialSource(settings.env, fake), environment: settings.environmentName, defaultProfiles: { smc: 'Dev Metadata Server', eg: 'Dev SAS Server' } });
        const scenario = new fw.fixtures.DesktopScenario();
        const vars = new placeholders.ScenarioVariables(reader(values));
        vars.set('namespace', run.namespacePrefix);
        const steps = recordSteps();
        const lazy = {};
        const fixtures = () => ({
          desktopScenario: scenario, logon, desktopSettings: settings, runContext: run, vars,
          get smc() { return lazy.smc; },
          get eg() { return lazy.eg; },
          get egCom() { return lazy.egCom; },
          get smcLoggedOn() { return lazy.smc.app; },
          get egLoggedOn() { return lazy.eg.app; },
        });
        return {
          fake, session, run, settings, scenario, vars, logon, guard, dir, steps,
          project: fw.fixtures.sampleProjectPath(run),
          program: (name) => fw.fixtures.sampleProgramName(run, name),
          async openSmc(loggedOn = true) { lazy.smc = await fw.desktop.SasManagementConsole.launch(session, { path: fw.desktop.FAKE_SMC_PATH }); if (loggedOn) await logon.smc(lazy.smc); return lazy.smc; },
          async openEg(loggedOn = true) { lazy.eg = await fw.desktop.SasEnterpriseGuideUi.launch(session, { path: fw.desktop.FAKE_EG_PATH }); if (loggedOn) await logon.eg(lazy.eg); return lazy.eg; },
          async openEgCom() { lazy.egCom = await fw.desktop.SasEnterpriseGuide.connect(session, {}); return lazy.egCom; },
          async step(keywordAndPattern, ...args) {
            const found = steps.filter((s) => `${s.keyword} ${s.pattern}` === keywordAndPattern);
            if (found.length !== 1) throw new Error(`${found.length} steps are registered as "${keywordAndPattern}"`);
            await found[0].implementation(fixtures(), ...args);
          },
        };
      }
      const failure = async (run) => {
        const error = await run().then(() => undefined, (e) => e);
        if (error === undefined) throw new Error('the step was expected to fail but passed');
        return error instanceof Error ? error.message : String(error);
      };
      const TYPE_FROM_SETTING = 'When I enter the secret {string} in the field named {string}';

      test('SMC: a Management Console step without the Given says what to start with', async () => {
      const rig = await stepRig();
      expect(await failure(() => rig.step('When I open the {string} plug-in', 'User Manager'))).toContain('start with `Given SAS Management Console is open and I am logged on`');
      expect(await failure(() => rig.step('Then the user {string} is listed', 'x'))).toContain('Management Console is not open in this scenario');
      });

      """
    When I run the nested specs
    Then the nested test "SMC: a Management Console step without the Given says what to start with" passed

  Scenario: SMC: the window title step retries until it holds, and fails with the title that IS there
    Given a new nested run
    And a nested spec "steps.spec.js":
      """
      const { test, expect } = require(__PW__);
      const { randomUUID } = require('node:crypto');
      const fs = require('node:fs');
      const os = require('node:os');
      const path = require('node:path');
      const fw = require(__FRAMEWORK__);
      const { ConfigReader, placeholders, logger } = require(__UTILS__);
      const Transport = require(path.join(__ROOT__, 'node_modules', 'winston-transport'));
      const RUN_ID = '261023120000abcd';
      const ENVIRONMENTS_FILE = path.join(__ROOT__, 'tests', 'fixtures', 'environments.json');
      const tempDir = (prefix = 'sas-steps-') => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), prefix)));
      const reader = (values = {}) => new ConfigReader({ ENV: 'qa', SAS_ENVIRONMENTS_FILE: ENVIRONMENTS_FILE, ...values });
      const settingsFor = (values = {}, options = {}) => fw.fixtures.resolveSettings({ env: reader(values), runId: RUN_ID, ...options });
      async function captureLogs(run, level = 'debug') {
        const lines = [];
        class Capture extends Transport {
          log(info, callback) { lines.push(JSON.stringify(info)); callback(); }
        }
        const capture = new Capture();
        const previous = logger.level;
        logger.level = level;
        logger.add(capture);
        try { return { result: await run(), lines }; }
        catch (error) { return { result: undefined, error, lines }; }
        finally { logger.remove(capture); logger.level = previous; }
      }
      let savedEnv = {};
      test.beforeEach(() => {
        savedEnv = {};
        for (const key of Object.keys(process.env)) if (key.startsWith('SAS_')) { savedEnv[key] = process.env[key]; delete process.env[key]; }
        fw.core.clearRegisteredSecrets();
      });
      test.afterEach(() => {
        for (const key of Object.keys(process.env)) if (key.startsWith('SAS_') && !(key in savedEnv)) delete process.env[key];
        for (const [key, value] of Object.entries(savedEnv)) if (value !== undefined) process.env[key] = value;
        fw.core.clearRegisteredSecrets();
      });
      function recordSteps() {
        const steps = [];
        const make = (keyword) => (pattern, implementation) => void steps.push({ keyword, pattern: String(pattern), implementation });
        fw.registerDesktopSteps({ Given: make('Given'), When: make('When'), Then: make('Then') });
        return steps;
      }
      function stepRig(options = {}) {
        fw.desktop.clearRejectedLogons();
        const dir = tempDir();
        const values = { SAS_STATE_DIR: dir, SAS_EVIDENCE_DIR: dir, SAS_ASSERT_TIMEOUT_MS: '400', ...(options.values ?? {}) };
        const settings = settingsFor(values, { simulator: true });
        const fake = fw.desktop.startFakeDesktop(options.desktop);
        const session = fake.session();
        const run = settings.run;
        fw.fixtures.registerSampleProject(fake, run);
        const guard = new fw.core.LogonGuard({ env: settings.env });
        const logon = new fw.fixtures.LogonHelper({ guard, credentials: new fw.fixtures.CredentialSource(settings.env, fake), environment: settings.environmentName, defaultProfiles: { smc: 'Dev Metadata Server', eg: 'Dev SAS Server' } });
        const scenario = new fw.fixtures.DesktopScenario();
        const vars = new placeholders.ScenarioVariables(reader(values));
        vars.set('namespace', run.namespacePrefix);
        const steps = recordSteps();
        const lazy = {};
        const fixtures = () => ({
          desktopScenario: scenario, logon, desktopSettings: settings, runContext: run, vars,
          get smc() { return lazy.smc; },
          get eg() { return lazy.eg; },
          get egCom() { return lazy.egCom; },
          get smcLoggedOn() { return lazy.smc.app; },
          get egLoggedOn() { return lazy.eg.app; },
        });
        return {
          fake, session, run, settings, scenario, vars, logon, guard, dir, steps,
          project: fw.fixtures.sampleProjectPath(run),
          program: (name) => fw.fixtures.sampleProgramName(run, name),
          async openSmc(loggedOn = true) { lazy.smc = await fw.desktop.SasManagementConsole.launch(session, { path: fw.desktop.FAKE_SMC_PATH }); if (loggedOn) await logon.smc(lazy.smc); return lazy.smc; },
          async openEg(loggedOn = true) { lazy.eg = await fw.desktop.SasEnterpriseGuideUi.launch(session, { path: fw.desktop.FAKE_EG_PATH }); if (loggedOn) await logon.eg(lazy.eg); return lazy.eg; },
          async openEgCom() { lazy.egCom = await fw.desktop.SasEnterpriseGuide.connect(session, {}); return lazy.egCom; },
          async step(keywordAndPattern, ...args) {
            const found = steps.filter((s) => `${s.keyword} ${s.pattern}` === keywordAndPattern);
            if (found.length !== 1) throw new Error(`${found.length} steps are registered as "${keywordAndPattern}"`);
            await found[0].implementation(fixtures(), ...args);
          },
        };
      }
      const failure = async (run) => {
        const error = await run().then(() => undefined, (e) => e);
        if (error === undefined) throw new Error('the step was expected to fail but passed');
        return error instanceof Error ? error.message : String(error);
      };
      const TYPE_FROM_SETTING = 'When I enter the secret {string} in the field named {string}';

      test('SMC: the window title step retries until it holds, and fails with the title that IS there', async () => {
      const rig = await stepRig();
      await rig.openSmc();
      await rig.step('Given SAS Management Console is open and I am logged on');
      await rig.step('Then the window title contains {string}', 'management console');
      expect(await failure(() => rig.step('Then the window title contains {string}', 'Enterprise Guide'))).toContain('SAS Management Console');
      });

      """
    When I run the nested specs
    Then the nested test "SMC: the window title step retries until it holds, and fails with the title that IS there" passed

  # ---- Enterprise Guide by COM ----

  Scenario: EG COM: open, run, check each program, read a log, export results and log
    Given a new nested run
    And a nested spec "steps.spec.js":
      """
      const { test, expect } = require(__PW__);
      const { randomUUID } = require('node:crypto');
      const fs = require('node:fs');
      const os = require('node:os');
      const path = require('node:path');
      const fw = require(__FRAMEWORK__);
      const { ConfigReader, placeholders, logger } = require(__UTILS__);
      const Transport = require(path.join(__ROOT__, 'node_modules', 'winston-transport'));
      const RUN_ID = '261023120000abcd';
      const ENVIRONMENTS_FILE = path.join(__ROOT__, 'tests', 'fixtures', 'environments.json');
      const tempDir = (prefix = 'sas-steps-') => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), prefix)));
      const reader = (values = {}) => new ConfigReader({ ENV: 'qa', SAS_ENVIRONMENTS_FILE: ENVIRONMENTS_FILE, ...values });
      const settingsFor = (values = {}, options = {}) => fw.fixtures.resolveSettings({ env: reader(values), runId: RUN_ID, ...options });
      async function captureLogs(run, level = 'debug') {
        const lines = [];
        class Capture extends Transport {
          log(info, callback) { lines.push(JSON.stringify(info)); callback(); }
        }
        const capture = new Capture();
        const previous = logger.level;
        logger.level = level;
        logger.add(capture);
        try { return { result: await run(), lines }; }
        catch (error) { return { result: undefined, error, lines }; }
        finally { logger.remove(capture); logger.level = previous; }
      }
      let savedEnv = {};
      test.beforeEach(() => {
        savedEnv = {};
        for (const key of Object.keys(process.env)) if (key.startsWith('SAS_')) { savedEnv[key] = process.env[key]; delete process.env[key]; }
        fw.core.clearRegisteredSecrets();
      });
      test.afterEach(() => {
        for (const key of Object.keys(process.env)) if (key.startsWith('SAS_') && !(key in savedEnv)) delete process.env[key];
        for (const [key, value] of Object.entries(savedEnv)) if (value !== undefined) process.env[key] = value;
        fw.core.clearRegisteredSecrets();
      });
      function recordSteps() {
        const steps = [];
        const make = (keyword) => (pattern, implementation) => void steps.push({ keyword, pattern: String(pattern), implementation });
        fw.registerDesktopSteps({ Given: make('Given'), When: make('When'), Then: make('Then') });
        return steps;
      }
      function stepRig(options = {}) {
        fw.desktop.clearRejectedLogons();
        const dir = tempDir();
        const values = { SAS_STATE_DIR: dir, SAS_EVIDENCE_DIR: dir, SAS_ASSERT_TIMEOUT_MS: '400', ...(options.values ?? {}) };
        const settings = settingsFor(values, { simulator: true });
        const fake = fw.desktop.startFakeDesktop(options.desktop);
        const session = fake.session();
        const run = settings.run;
        fw.fixtures.registerSampleProject(fake, run);
        const guard = new fw.core.LogonGuard({ env: settings.env });
        const logon = new fw.fixtures.LogonHelper({ guard, credentials: new fw.fixtures.CredentialSource(settings.env, fake), environment: settings.environmentName, defaultProfiles: { smc: 'Dev Metadata Server', eg: 'Dev SAS Server' } });
        const scenario = new fw.fixtures.DesktopScenario();
        const vars = new placeholders.ScenarioVariables(reader(values));
        vars.set('namespace', run.namespacePrefix);
        const steps = recordSteps();
        const lazy = {};
        const fixtures = () => ({
          desktopScenario: scenario, logon, desktopSettings: settings, runContext: run, vars,
          get smc() { return lazy.smc; },
          get eg() { return lazy.eg; },
          get egCom() { return lazy.egCom; },
          get smcLoggedOn() { return lazy.smc.app; },
          get egLoggedOn() { return lazy.eg.app; },
        });
        return {
          fake, session, run, settings, scenario, vars, logon, guard, dir, steps,
          project: fw.fixtures.sampleProjectPath(run),
          program: (name) => fw.fixtures.sampleProgramName(run, name),
          async openSmc(loggedOn = true) { lazy.smc = await fw.desktop.SasManagementConsole.launch(session, { path: fw.desktop.FAKE_SMC_PATH }); if (loggedOn) await logon.smc(lazy.smc); return lazy.smc; },
          async openEg(loggedOn = true) { lazy.eg = await fw.desktop.SasEnterpriseGuideUi.launch(session, { path: fw.desktop.FAKE_EG_PATH }); if (loggedOn) await logon.eg(lazy.eg); return lazy.eg; },
          async openEgCom() { lazy.egCom = await fw.desktop.SasEnterpriseGuide.connect(session, {}); return lazy.egCom; },
          async step(keywordAndPattern, ...args) {
            const found = steps.filter((s) => `${s.keyword} ${s.pattern}` === keywordAndPattern);
            if (found.length !== 1) throw new Error(`${found.length} steps are registered as "${keywordAndPattern}"`);
            await found[0].implementation(fixtures(), ...args);
          },
        };
      }
      const failure = async (run) => {
        const error = await run().then(() => undefined, (e) => e);
        if (error === undefined) throw new Error('the step was expected to fail but passed');
        return error instanceof Error ? error.message : String(error);
      };
      const TYPE_FROM_SETTING = 'When I enter the secret {string} in the field named {string}';

      test('EG COM: open, run, check each program, read a log, export results and log', async () => {
      const rig = await stepRig();
      await rig.openEgCom();
      await rig.step('Given SAS Enterprise Guide is available through its automation interface');
      await rig.step('When I open the Enterprise Guide project {string}', rig.project);
      await rig.step('When I run the project');
      await rig.step('Then the program {string} finished without errors', rig.program('Program'));
      await rig.step('Then the program {string} finished without errors', rig.program('Summary'));
      await rig.step('Then the program {string} finished with the status {string}', rig.program('Summary'), 'warning');
      expect(await failure(() => rig.step('Then the program {string} finished with the status {string}', rig.program('Summary'), 'Succeeded'))).toContain('finished with the status Warning, expected Succeeded');
      await rig.step('Then the log of the program {string} contains {string}', rig.program('Program'), '19 observations read');
      expect(await failure(() => rig.step('Then the log of the program {string} contains {string}', rig.program('Program'), 'FATAL'))).toContain('does not contain "FATAL"');
      const folder = `C:\\Exports\\${rig.run.ns('out')}`;
      await rig.step('When I export the results of the program {string} to the folder {string}', rig.program('Summary'), folder);
      await rig.step('When I export the log of the program {string} to the file {string}', rig.program('Summary'), `${folder}\\summary.log`);
      expect([...rig.fake.eg.com.files.keys()]).toEqual(expect.arrayContaining([`${folder}\\Summary.html`, `${folder}\\summary.log`]));
      await rig.step('When I remember the status of the program {string} as {string}', rig.program('Summary'), 'summaryStatus');
      expect(rig.vars.get('summaryStatus')).toBe('Warning');
      });

      """
    When I run the nested specs
    Then the nested test "EG COM: open, run, check each program, read a log, export results and log" passed

  Scenario: EG COM: a program with an ERROR in its log does not finish without errors
    Given a new nested run
    And a nested spec "steps.spec.js":
      """
      const { test, expect } = require(__PW__);
      const { randomUUID } = require('node:crypto');
      const fs = require('node:fs');
      const os = require('node:os');
      const path = require('node:path');
      const fw = require(__FRAMEWORK__);
      const { ConfigReader, placeholders, logger } = require(__UTILS__);
      const Transport = require(path.join(__ROOT__, 'node_modules', 'winston-transport'));
      const RUN_ID = '261023120000abcd';
      const ENVIRONMENTS_FILE = path.join(__ROOT__, 'tests', 'fixtures', 'environments.json');
      const tempDir = (prefix = 'sas-steps-') => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), prefix)));
      const reader = (values = {}) => new ConfigReader({ ENV: 'qa', SAS_ENVIRONMENTS_FILE: ENVIRONMENTS_FILE, ...values });
      const settingsFor = (values = {}, options = {}) => fw.fixtures.resolveSettings({ env: reader(values), runId: RUN_ID, ...options });
      async function captureLogs(run, level = 'debug') {
        const lines = [];
        class Capture extends Transport {
          log(info, callback) { lines.push(JSON.stringify(info)); callback(); }
        }
        const capture = new Capture();
        const previous = logger.level;
        logger.level = level;
        logger.add(capture);
        try { return { result: await run(), lines }; }
        catch (error) { return { result: undefined, error, lines }; }
        finally { logger.remove(capture); logger.level = previous; }
      }
      let savedEnv = {};
      test.beforeEach(() => {
        savedEnv = {};
        for (const key of Object.keys(process.env)) if (key.startsWith('SAS_')) { savedEnv[key] = process.env[key]; delete process.env[key]; }
        fw.core.clearRegisteredSecrets();
      });
      test.afterEach(() => {
        for (const key of Object.keys(process.env)) if (key.startsWith('SAS_') && !(key in savedEnv)) delete process.env[key];
        for (const [key, value] of Object.entries(savedEnv)) if (value !== undefined) process.env[key] = value;
        fw.core.clearRegisteredSecrets();
      });
      function recordSteps() {
        const steps = [];
        const make = (keyword) => (pattern, implementation) => void steps.push({ keyword, pattern: String(pattern), implementation });
        fw.registerDesktopSteps({ Given: make('Given'), When: make('When'), Then: make('Then') });
        return steps;
      }
      function stepRig(options = {}) {
        fw.desktop.clearRejectedLogons();
        const dir = tempDir();
        const values = { SAS_STATE_DIR: dir, SAS_EVIDENCE_DIR: dir, SAS_ASSERT_TIMEOUT_MS: '400', ...(options.values ?? {}) };
        const settings = settingsFor(values, { simulator: true });
        const fake = fw.desktop.startFakeDesktop(options.desktop);
        const session = fake.session();
        const run = settings.run;
        fw.fixtures.registerSampleProject(fake, run);
        const guard = new fw.core.LogonGuard({ env: settings.env });
        const logon = new fw.fixtures.LogonHelper({ guard, credentials: new fw.fixtures.CredentialSource(settings.env, fake), environment: settings.environmentName, defaultProfiles: { smc: 'Dev Metadata Server', eg: 'Dev SAS Server' } });
        const scenario = new fw.fixtures.DesktopScenario();
        const vars = new placeholders.ScenarioVariables(reader(values));
        vars.set('namespace', run.namespacePrefix);
        const steps = recordSteps();
        const lazy = {};
        const fixtures = () => ({
          desktopScenario: scenario, logon, desktopSettings: settings, runContext: run, vars,
          get smc() { return lazy.smc; },
          get eg() { return lazy.eg; },
          get egCom() { return lazy.egCom; },
          get smcLoggedOn() { return lazy.smc.app; },
          get egLoggedOn() { return lazy.eg.app; },
        });
        return {
          fake, session, run, settings, scenario, vars, logon, guard, dir, steps,
          project: fw.fixtures.sampleProjectPath(run),
          program: (name) => fw.fixtures.sampleProgramName(run, name),
          async openSmc(loggedOn = true) { lazy.smc = await fw.desktop.SasManagementConsole.launch(session, { path: fw.desktop.FAKE_SMC_PATH }); if (loggedOn) await logon.smc(lazy.smc); return lazy.smc; },
          async openEg(loggedOn = true) { lazy.eg = await fw.desktop.SasEnterpriseGuideUi.launch(session, { path: fw.desktop.FAKE_EG_PATH }); if (loggedOn) await logon.eg(lazy.eg); return lazy.eg; },
          async openEgCom() { lazy.egCom = await fw.desktop.SasEnterpriseGuide.connect(session, {}); return lazy.egCom; },
          async step(keywordAndPattern, ...args) {
            const found = steps.filter((s) => `${s.keyword} ${s.pattern}` === keywordAndPattern);
            if (found.length !== 1) throw new Error(`${found.length} steps are registered as "${keywordAndPattern}"`);
            await found[0].implementation(fixtures(), ...args);
          },
        };
      }
      const failure = async (run) => {
        const error = await run().then(() => undefined, (e) => e);
        if (error === undefined) throw new Error('the step was expected to fail but passed');
        return error instanceof Error ? error.message : String(error);
      };
      const TYPE_FROM_SETTING = 'When I enter the secret {string} in the field named {string}';

      test('EG COM: a program with an ERROR in its log does not finish without errors', async () => {
      const broken = { flows: [{ name: 'Flow', programs: ['Broken'] }], programs: [{ name: 'Broken', log: 'ERROR: File WORK.NOPE does not exist.\nNOTE: The SAS System stopped processing this step because of errors.', results: [] }] };
      const rig = await stepRig();
      const file = `C:\\Projects\\${rig.run.ns('Broken')}.egp`;
      rig.fake.eg.options.projects[file] = broken;
      await rig.openEgCom();
      await rig.step('Given SAS Enterprise Guide is available through its automation interface');
      await rig.step('When I open the Enterprise Guide project {string}', file);
      await rig.step('When I run the project');
      expect(await failure(() => rig.step('Then the program {string} finished without errors', 'Broken'))).toContain('finished with 1 error line(s)');
      await rig.step('Then the program {string} finished with the status {string}', 'Broken', 'Error');
      });

      """
    When I run the nested specs
    Then the nested test "EG COM: a program with an ERROR in its log does not finish without errors" passed

  Scenario: EG COM: a program that has not run does not finish without errors
    Given a new nested run
    And a nested spec "steps.spec.js":
      """
      const { test, expect } = require(__PW__);
      const { randomUUID } = require('node:crypto');
      const fs = require('node:fs');
      const os = require('node:os');
      const path = require('node:path');
      const fw = require(__FRAMEWORK__);
      const { ConfigReader, placeholders, logger } = require(__UTILS__);
      const Transport = require(path.join(__ROOT__, 'node_modules', 'winston-transport'));
      const RUN_ID = '261023120000abcd';
      const ENVIRONMENTS_FILE = path.join(__ROOT__, 'tests', 'fixtures', 'environments.json');
      const tempDir = (prefix = 'sas-steps-') => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), prefix)));
      const reader = (values = {}) => new ConfigReader({ ENV: 'qa', SAS_ENVIRONMENTS_FILE: ENVIRONMENTS_FILE, ...values });
      const settingsFor = (values = {}, options = {}) => fw.fixtures.resolveSettings({ env: reader(values), runId: RUN_ID, ...options });
      async function captureLogs(run, level = 'debug') {
        const lines = [];
        class Capture extends Transport {
          log(info, callback) { lines.push(JSON.stringify(info)); callback(); }
        }
        const capture = new Capture();
        const previous = logger.level;
        logger.level = level;
        logger.add(capture);
        try { return { result: await run(), lines }; }
        catch (error) { return { result: undefined, error, lines }; }
        finally { logger.remove(capture); logger.level = previous; }
      }
      let savedEnv = {};
      test.beforeEach(() => {
        savedEnv = {};
        for (const key of Object.keys(process.env)) if (key.startsWith('SAS_')) { savedEnv[key] = process.env[key]; delete process.env[key]; }
        fw.core.clearRegisteredSecrets();
      });
      test.afterEach(() => {
        for (const key of Object.keys(process.env)) if (key.startsWith('SAS_') && !(key in savedEnv)) delete process.env[key];
        for (const [key, value] of Object.entries(savedEnv)) if (value !== undefined) process.env[key] = value;
        fw.core.clearRegisteredSecrets();
      });
      function recordSteps() {
        const steps = [];
        const make = (keyword) => (pattern, implementation) => void steps.push({ keyword, pattern: String(pattern), implementation });
        fw.registerDesktopSteps({ Given: make('Given'), When: make('When'), Then: make('Then') });
        return steps;
      }
      function stepRig(options = {}) {
        fw.desktop.clearRejectedLogons();
        const dir = tempDir();
        const values = { SAS_STATE_DIR: dir, SAS_EVIDENCE_DIR: dir, SAS_ASSERT_TIMEOUT_MS: '400', ...(options.values ?? {}) };
        const settings = settingsFor(values, { simulator: true });
        const fake = fw.desktop.startFakeDesktop(options.desktop);
        const session = fake.session();
        const run = settings.run;
        fw.fixtures.registerSampleProject(fake, run);
        const guard = new fw.core.LogonGuard({ env: settings.env });
        const logon = new fw.fixtures.LogonHelper({ guard, credentials: new fw.fixtures.CredentialSource(settings.env, fake), environment: settings.environmentName, defaultProfiles: { smc: 'Dev Metadata Server', eg: 'Dev SAS Server' } });
        const scenario = new fw.fixtures.DesktopScenario();
        const vars = new placeholders.ScenarioVariables(reader(values));
        vars.set('namespace', run.namespacePrefix);
        const steps = recordSteps();
        const lazy = {};
        const fixtures = () => ({
          desktopScenario: scenario, logon, desktopSettings: settings, runContext: run, vars,
          get smc() { return lazy.smc; },
          get eg() { return lazy.eg; },
          get egCom() { return lazy.egCom; },
          get smcLoggedOn() { return lazy.smc.app; },
          get egLoggedOn() { return lazy.eg.app; },
        });
        return {
          fake, session, run, settings, scenario, vars, logon, guard, dir, steps,
          project: fw.fixtures.sampleProjectPath(run),
          program: (name) => fw.fixtures.sampleProgramName(run, name),
          async openSmc(loggedOn = true) { lazy.smc = await fw.desktop.SasManagementConsole.launch(session, { path: fw.desktop.FAKE_SMC_PATH }); if (loggedOn) await logon.smc(lazy.smc); return lazy.smc; },
          async openEg(loggedOn = true) { lazy.eg = await fw.desktop.SasEnterpriseGuideUi.launch(session, { path: fw.desktop.FAKE_EG_PATH }); if (loggedOn) await logon.eg(lazy.eg); return lazy.eg; },
          async openEgCom() { lazy.egCom = await fw.desktop.SasEnterpriseGuide.connect(session, {}); return lazy.egCom; },
          async step(keywordAndPattern, ...args) {
            const found = steps.filter((s) => `${s.keyword} ${s.pattern}` === keywordAndPattern);
            if (found.length !== 1) throw new Error(`${found.length} steps are registered as "${keywordAndPattern}"`);
            await found[0].implementation(fixtures(), ...args);
          },
        };
      }
      const failure = async (run) => {
        const error = await run().then(() => undefined, (e) => e);
        if (error === undefined) throw new Error('the step was expected to fail but passed');
        return error instanceof Error ? error.message : String(error);
      };
      const TYPE_FROM_SETTING = 'When I enter the secret {string} in the field named {string}';

      test('EG COM: a program that has not run does not finish without errors', async () => {
      const rig = await stepRig();
      await rig.openEgCom();
      await rig.step('Given SAS Enterprise Guide is available through its automation interface');
      await rig.step('When I open the Enterprise Guide project {string}', rig.project);
      expect(await failure(() => rig.step('Then the program {string} finished without errors', rig.program('Program')))).toContain('has not run');
      expect(fw.desktop.SAMPLE_PROJECT.programs.length).toBe(2);
      });

      """
    When I run the nested specs
    Then the nested test "EG COM: a program that has not run does not finish without errors" passed

  Scenario: EG COM: the route decides - I run the program belongs to the screens, I run the project to the automation interface
    Given a new nested run
    And a nested spec "steps.spec.js":
      """
      const { test, expect } = require(__PW__);
      const { randomUUID } = require('node:crypto');
      const fs = require('node:fs');
      const os = require('node:os');
      const path = require('node:path');
      const fw = require(__FRAMEWORK__);
      const { ConfigReader, placeholders, logger } = require(__UTILS__);
      const Transport = require(path.join(__ROOT__, 'node_modules', 'winston-transport'));
      const RUN_ID = '261023120000abcd';
      const ENVIRONMENTS_FILE = path.join(__ROOT__, 'tests', 'fixtures', 'environments.json');
      const tempDir = (prefix = 'sas-steps-') => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), prefix)));
      const reader = (values = {}) => new ConfigReader({ ENV: 'qa', SAS_ENVIRONMENTS_FILE: ENVIRONMENTS_FILE, ...values });
      const settingsFor = (values = {}, options = {}) => fw.fixtures.resolveSettings({ env: reader(values), runId: RUN_ID, ...options });
      async function captureLogs(run, level = 'debug') {
        const lines = [];
        class Capture extends Transport {
          log(info, callback) { lines.push(JSON.stringify(info)); callback(); }
        }
        const capture = new Capture();
        const previous = logger.level;
        logger.level = level;
        logger.add(capture);
        try { return { result: await run(), lines }; }
        catch (error) { return { result: undefined, error, lines }; }
        finally { logger.remove(capture); logger.level = previous; }
      }
      let savedEnv = {};
      test.beforeEach(() => {
        savedEnv = {};
        for (const key of Object.keys(process.env)) if (key.startsWith('SAS_')) { savedEnv[key] = process.env[key]; delete process.env[key]; }
        fw.core.clearRegisteredSecrets();
      });
      test.afterEach(() => {
        for (const key of Object.keys(process.env)) if (key.startsWith('SAS_') && !(key in savedEnv)) delete process.env[key];
        for (const [key, value] of Object.entries(savedEnv)) if (value !== undefined) process.env[key] = value;
        fw.core.clearRegisteredSecrets();
      });
      function recordSteps() {
        const steps = [];
        const make = (keyword) => (pattern, implementation) => void steps.push({ keyword, pattern: String(pattern), implementation });
        fw.registerDesktopSteps({ Given: make('Given'), When: make('When'), Then: make('Then') });
        return steps;
      }
      function stepRig(options = {}) {
        fw.desktop.clearRejectedLogons();
        const dir = tempDir();
        const values = { SAS_STATE_DIR: dir, SAS_EVIDENCE_DIR: dir, SAS_ASSERT_TIMEOUT_MS: '400', ...(options.values ?? {}) };
        const settings = settingsFor(values, { simulator: true });
        const fake = fw.desktop.startFakeDesktop(options.desktop);
        const session = fake.session();
        const run = settings.run;
        fw.fixtures.registerSampleProject(fake, run);
        const guard = new fw.core.LogonGuard({ env: settings.env });
        const logon = new fw.fixtures.LogonHelper({ guard, credentials: new fw.fixtures.CredentialSource(settings.env, fake), environment: settings.environmentName, defaultProfiles: { smc: 'Dev Metadata Server', eg: 'Dev SAS Server' } });
        const scenario = new fw.fixtures.DesktopScenario();
        const vars = new placeholders.ScenarioVariables(reader(values));
        vars.set('namespace', run.namespacePrefix);
        const steps = recordSteps();
        const lazy = {};
        const fixtures = () => ({
          desktopScenario: scenario, logon, desktopSettings: settings, runContext: run, vars,
          get smc() { return lazy.smc; },
          get eg() { return lazy.eg; },
          get egCom() { return lazy.egCom; },
          get smcLoggedOn() { return lazy.smc.app; },
          get egLoggedOn() { return lazy.eg.app; },
        });
        return {
          fake, session, run, settings, scenario, vars, logon, guard, dir, steps,
          project: fw.fixtures.sampleProjectPath(run),
          program: (name) => fw.fixtures.sampleProgramName(run, name),
          async openSmc(loggedOn = true) { lazy.smc = await fw.desktop.SasManagementConsole.launch(session, { path: fw.desktop.FAKE_SMC_PATH }); if (loggedOn) await logon.smc(lazy.smc); return lazy.smc; },
          async openEg(loggedOn = true) { lazy.eg = await fw.desktop.SasEnterpriseGuideUi.launch(session, { path: fw.desktop.FAKE_EG_PATH }); if (loggedOn) await logon.eg(lazy.eg); return lazy.eg; },
          async openEgCom() { lazy.egCom = await fw.desktop.SasEnterpriseGuide.connect(session, {}); return lazy.egCom; },
          async step(keywordAndPattern, ...args) {
            const found = steps.filter((s) => `${s.keyword} ${s.pattern}` === keywordAndPattern);
            if (found.length !== 1) throw new Error(`${found.length} steps are registered as "${keywordAndPattern}"`);
            await found[0].implementation(fixtures(), ...args);
          },
        };
      }
      const failure = async (run) => {
        const error = await run().then(() => undefined, (e) => e);
        if (error === undefined) throw new Error('the step was expected to fail but passed');
        return error instanceof Error ? error.message : String(error);
      };
      const TYPE_FROM_SETTING = 'When I enter the secret {string} in the field named {string}';

      test('EG COM: the route decides - I run the program belongs to the screens, I run the project to the automation interface', async () => {
      const rig = await stepRig();
      await rig.openEgCom();
      await rig.step('Given SAS Enterprise Guide is available through its automation interface');
      expect(await failure(() => rig.step('When I run the program {string}', rig.program('Program')))).toContain('I run the process flow');
      const ui = await stepRig();
      await ui.openEg();
      await ui.step('Given SAS Enterprise Guide is open and I am logged on');
      expect(await failure(() => ui.step('When I run the project'))).toContain('I run the program');
      });

      """
    When I run the nested specs
    Then the nested test "EG COM: the route decides - I run the program belongs to the screens, I run the project to the automation interface" passed

  Scenario: EG COM: a COM step without its Given says what to start with
    Given a new nested run
    And a nested spec "steps.spec.js":
      """
      const { test, expect } = require(__PW__);
      const { randomUUID } = require('node:crypto');
      const fs = require('node:fs');
      const os = require('node:os');
      const path = require('node:path');
      const fw = require(__FRAMEWORK__);
      const { ConfigReader, placeholders, logger } = require(__UTILS__);
      const Transport = require(path.join(__ROOT__, 'node_modules', 'winston-transport'));
      const RUN_ID = '261023120000abcd';
      const ENVIRONMENTS_FILE = path.join(__ROOT__, 'tests', 'fixtures', 'environments.json');
      const tempDir = (prefix = 'sas-steps-') => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), prefix)));
      const reader = (values = {}) => new ConfigReader({ ENV: 'qa', SAS_ENVIRONMENTS_FILE: ENVIRONMENTS_FILE, ...values });
      const settingsFor = (values = {}, options = {}) => fw.fixtures.resolveSettings({ env: reader(values), runId: RUN_ID, ...options });
      async function captureLogs(run, level = 'debug') {
        const lines = [];
        class Capture extends Transport {
          log(info, callback) { lines.push(JSON.stringify(info)); callback(); }
        }
        const capture = new Capture();
        const previous = logger.level;
        logger.level = level;
        logger.add(capture);
        try { return { result: await run(), lines }; }
        catch (error) { return { result: undefined, error, lines }; }
        finally { logger.remove(capture); logger.level = previous; }
      }
      let savedEnv = {};
      test.beforeEach(() => {
        savedEnv = {};
        for (const key of Object.keys(process.env)) if (key.startsWith('SAS_')) { savedEnv[key] = process.env[key]; delete process.env[key]; }
        fw.core.clearRegisteredSecrets();
      });
      test.afterEach(() => {
        for (const key of Object.keys(process.env)) if (key.startsWith('SAS_') && !(key in savedEnv)) delete process.env[key];
        for (const [key, value] of Object.entries(savedEnv)) if (value !== undefined) process.env[key] = value;
        fw.core.clearRegisteredSecrets();
      });
      function recordSteps() {
        const steps = [];
        const make = (keyword) => (pattern, implementation) => void steps.push({ keyword, pattern: String(pattern), implementation });
        fw.registerDesktopSteps({ Given: make('Given'), When: make('When'), Then: make('Then') });
        return steps;
      }
      function stepRig(options = {}) {
        fw.desktop.clearRejectedLogons();
        const dir = tempDir();
        const values = { SAS_STATE_DIR: dir, SAS_EVIDENCE_DIR: dir, SAS_ASSERT_TIMEOUT_MS: '400', ...(options.values ?? {}) };
        const settings = settingsFor(values, { simulator: true });
        const fake = fw.desktop.startFakeDesktop(options.desktop);
        const session = fake.session();
        const run = settings.run;
        fw.fixtures.registerSampleProject(fake, run);
        const guard = new fw.core.LogonGuard({ env: settings.env });
        const logon = new fw.fixtures.LogonHelper({ guard, credentials: new fw.fixtures.CredentialSource(settings.env, fake), environment: settings.environmentName, defaultProfiles: { smc: 'Dev Metadata Server', eg: 'Dev SAS Server' } });
        const scenario = new fw.fixtures.DesktopScenario();
        const vars = new placeholders.ScenarioVariables(reader(values));
        vars.set('namespace', run.namespacePrefix);
        const steps = recordSteps();
        const lazy = {};
        const fixtures = () => ({
          desktopScenario: scenario, logon, desktopSettings: settings, runContext: run, vars,
          get smc() { return lazy.smc; },
          get eg() { return lazy.eg; },
          get egCom() { return lazy.egCom; },
          get smcLoggedOn() { return lazy.smc.app; },
          get egLoggedOn() { return lazy.eg.app; },
        });
        return {
          fake, session, run, settings, scenario, vars, logon, guard, dir, steps,
          project: fw.fixtures.sampleProjectPath(run),
          program: (name) => fw.fixtures.sampleProgramName(run, name),
          async openSmc(loggedOn = true) { lazy.smc = await fw.desktop.SasManagementConsole.launch(session, { path: fw.desktop.FAKE_SMC_PATH }); if (loggedOn) await logon.smc(lazy.smc); return lazy.smc; },
          async openEg(loggedOn = true) { lazy.eg = await fw.desktop.SasEnterpriseGuideUi.launch(session, { path: fw.desktop.FAKE_EG_PATH }); if (loggedOn) await logon.eg(lazy.eg); return lazy.eg; },
          async openEgCom() { lazy.egCom = await fw.desktop.SasEnterpriseGuide.connect(session, {}); return lazy.egCom; },
          async step(keywordAndPattern, ...args) {
            const found = steps.filter((s) => `${s.keyword} ${s.pattern}` === keywordAndPattern);
            if (found.length !== 1) throw new Error(`${found.length} steps are registered as "${keywordAndPattern}"`);
            await found[0].implementation(fixtures(), ...args);
          },
        };
      }
      const failure = async (run) => {
        const error = await run().then(() => undefined, (e) => e);
        if (error === undefined) throw new Error('the step was expected to fail but passed');
        return error instanceof Error ? error.message : String(error);
      };
      const TYPE_FROM_SETTING = 'When I enter the secret {string} in the field named {string}';

      test('EG COM: a COM step without its Given says what to start with', async () => {
      const rig = await stepRig();
      expect(await failure(() => rig.step('When I open the Enterprise Guide project {string}', rig.project))).toContain('Enterprise Guide is not open in this scenario');
      expect(await failure(() => rig.step('When I run the process flow {string}', 'Main Flow'))).toContain('not available by COM');
      });

      """
    When I run the nested specs
    Then the nested test "EG COM: a COM step without its Given says what to start with" passed

  # ---- Enterprise Guide screens and the generic steps ----

  Scenario: EG screens: open a project, run a program, read the log - and the same status steps work on the screens route
    Given a new nested run
    And a nested spec "steps.spec.js":
      """
      const { test, expect } = require(__PW__);
      const { randomUUID } = require('node:crypto');
      const fs = require('node:fs');
      const os = require('node:os');
      const path = require('node:path');
      const fw = require(__FRAMEWORK__);
      const { ConfigReader, placeholders, logger } = require(__UTILS__);
      const Transport = require(path.join(__ROOT__, 'node_modules', 'winston-transport'));
      const RUN_ID = '261023120000abcd';
      const ENVIRONMENTS_FILE = path.join(__ROOT__, 'tests', 'fixtures', 'environments.json');
      const tempDir = (prefix = 'sas-steps-') => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), prefix)));
      const reader = (values = {}) => new ConfigReader({ ENV: 'qa', SAS_ENVIRONMENTS_FILE: ENVIRONMENTS_FILE, ...values });
      const settingsFor = (values = {}, options = {}) => fw.fixtures.resolveSettings({ env: reader(values), runId: RUN_ID, ...options });
      async function captureLogs(run, level = 'debug') {
        const lines = [];
        class Capture extends Transport {
          log(info, callback) { lines.push(JSON.stringify(info)); callback(); }
        }
        const capture = new Capture();
        const previous = logger.level;
        logger.level = level;
        logger.add(capture);
        try { return { result: await run(), lines }; }
        catch (error) { return { result: undefined, error, lines }; }
        finally { logger.remove(capture); logger.level = previous; }
      }
      let savedEnv = {};
      test.beforeEach(() => {
        savedEnv = {};
        for (const key of Object.keys(process.env)) if (key.startsWith('SAS_')) { savedEnv[key] = process.env[key]; delete process.env[key]; }
        fw.core.clearRegisteredSecrets();
      });
      test.afterEach(() => {
        for (const key of Object.keys(process.env)) if (key.startsWith('SAS_') && !(key in savedEnv)) delete process.env[key];
        for (const [key, value] of Object.entries(savedEnv)) if (value !== undefined) process.env[key] = value;
        fw.core.clearRegisteredSecrets();
      });
      function recordSteps() {
        const steps = [];
        const make = (keyword) => (pattern, implementation) => void steps.push({ keyword, pattern: String(pattern), implementation });
        fw.registerDesktopSteps({ Given: make('Given'), When: make('When'), Then: make('Then') });
        return steps;
      }
      function stepRig(options = {}) {
        fw.desktop.clearRejectedLogons();
        const dir = tempDir();
        const values = { SAS_STATE_DIR: dir, SAS_EVIDENCE_DIR: dir, SAS_ASSERT_TIMEOUT_MS: '400', ...(options.values ?? {}) };
        const settings = settingsFor(values, { simulator: true });
        const fake = fw.desktop.startFakeDesktop(options.desktop);
        const session = fake.session();
        const run = settings.run;
        fw.fixtures.registerSampleProject(fake, run);
        const guard = new fw.core.LogonGuard({ env: settings.env });
        const logon = new fw.fixtures.LogonHelper({ guard, credentials: new fw.fixtures.CredentialSource(settings.env, fake), environment: settings.environmentName, defaultProfiles: { smc: 'Dev Metadata Server', eg: 'Dev SAS Server' } });
        const scenario = new fw.fixtures.DesktopScenario();
        const vars = new placeholders.ScenarioVariables(reader(values));
        vars.set('namespace', run.namespacePrefix);
        const steps = recordSteps();
        const lazy = {};
        const fixtures = () => ({
          desktopScenario: scenario, logon, desktopSettings: settings, runContext: run, vars,
          get smc() { return lazy.smc; },
          get eg() { return lazy.eg; },
          get egCom() { return lazy.egCom; },
          get smcLoggedOn() { return lazy.smc.app; },
          get egLoggedOn() { return lazy.eg.app; },
        });
        return {
          fake, session, run, settings, scenario, vars, logon, guard, dir, steps,
          project: fw.fixtures.sampleProjectPath(run),
          program: (name) => fw.fixtures.sampleProgramName(run, name),
          async openSmc(loggedOn = true) { lazy.smc = await fw.desktop.SasManagementConsole.launch(session, { path: fw.desktop.FAKE_SMC_PATH }); if (loggedOn) await logon.smc(lazy.smc); return lazy.smc; },
          async openEg(loggedOn = true) { lazy.eg = await fw.desktop.SasEnterpriseGuideUi.launch(session, { path: fw.desktop.FAKE_EG_PATH }); if (loggedOn) await logon.eg(lazy.eg); return lazy.eg; },
          async openEgCom() { lazy.egCom = await fw.desktop.SasEnterpriseGuide.connect(session, {}); return lazy.egCom; },
          async step(keywordAndPattern, ...args) {
            const found = steps.filter((s) => `${s.keyword} ${s.pattern}` === keywordAndPattern);
            if (found.length !== 1) throw new Error(`${found.length} steps are registered as "${keywordAndPattern}"`);
            await found[0].implementation(fixtures(), ...args);
          },
        };
      }
      const failure = async (run) => {
        const error = await run().then(() => undefined, (e) => e);
        if (error === undefined) throw new Error('the step was expected to fail but passed');
        return error instanceof Error ? error.message : String(error);
      };
      const TYPE_FROM_SETTING = 'When I enter the secret {string} in the field named {string}';

      test('EG screens: open a project, run a program, read the log - and the same status steps work on the screens route', async () => {
      const rig = await stepRig();
      await rig.openEg();
      await rig.step('Given SAS Enterprise Guide is open and I am logged on');
      await rig.step('When I open the Enterprise Guide project {string}', rig.project);
      await rig.step('When I run the program {string}', rig.program('Summary'));
      await rig.step('Then the program {string} finished with the status {string}', rig.program('Summary'), 'Warning');
      await rig.step('Then the log of the program {string} contains {string}', rig.program('Summary'), 'PROCEDURE MEANS');
      await rig.step('When I remember the title of the window as {string}', 'title');
      expect(rig.vars.get('title')).toContain('Sales');
      expect(await failure(() => rig.step('Then the program {string} finished without errors', rig.program('Program')))).toContain('no result is known');
      });

      """
    When I run the nested specs
    Then the nested test "EG screens: open a project, run a program, read the log - and the same status steps work on the screens route" passed

  Scenario: EG screens: generic steps act by name or automation id in the main window, or in the window chosen with I switch to the window
    Given a new nested run
    And a nested spec "steps.spec.js":
      """
      const { test, expect } = require(__PW__);
      const { randomUUID } = require('node:crypto');
      const fs = require('node:fs');
      const os = require('node:os');
      const path = require('node:path');
      const fw = require(__FRAMEWORK__);
      const { ConfigReader, placeholders, logger } = require(__UTILS__);
      const Transport = require(path.join(__ROOT__, 'node_modules', 'winston-transport'));
      const RUN_ID = '261023120000abcd';
      const ENVIRONMENTS_FILE = path.join(__ROOT__, 'tests', 'fixtures', 'environments.json');
      const tempDir = (prefix = 'sas-steps-') => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), prefix)));
      const reader = (values = {}) => new ConfigReader({ ENV: 'qa', SAS_ENVIRONMENTS_FILE: ENVIRONMENTS_FILE, ...values });
      const settingsFor = (values = {}, options = {}) => fw.fixtures.resolveSettings({ env: reader(values), runId: RUN_ID, ...options });
      async function captureLogs(run, level = 'debug') {
        const lines = [];
        class Capture extends Transport {
          log(info, callback) { lines.push(JSON.stringify(info)); callback(); }
        }
        const capture = new Capture();
        const previous = logger.level;
        logger.level = level;
        logger.add(capture);
        try { return { result: await run(), lines }; }
        catch (error) { return { result: undefined, error, lines }; }
        finally { logger.remove(capture); logger.level = previous; }
      }
      let savedEnv = {};
      test.beforeEach(() => {
        savedEnv = {};
        for (const key of Object.keys(process.env)) if (key.startsWith('SAS_')) { savedEnv[key] = process.env[key]; delete process.env[key]; }
        fw.core.clearRegisteredSecrets();
      });
      test.afterEach(() => {
        for (const key of Object.keys(process.env)) if (key.startsWith('SAS_') && !(key in savedEnv)) delete process.env[key];
        for (const [key, value] of Object.entries(savedEnv)) if (value !== undefined) process.env[key] = value;
        fw.core.clearRegisteredSecrets();
      });
      function recordSteps() {
        const steps = [];
        const make = (keyword) => (pattern, implementation) => void steps.push({ keyword, pattern: String(pattern), implementation });
        fw.registerDesktopSteps({ Given: make('Given'), When: make('When'), Then: make('Then') });
        return steps;
      }
      function stepRig(options = {}) {
        fw.desktop.clearRejectedLogons();
        const dir = tempDir();
        const values = { SAS_STATE_DIR: dir, SAS_EVIDENCE_DIR: dir, SAS_ASSERT_TIMEOUT_MS: '400', ...(options.values ?? {}) };
        const settings = settingsFor(values, { simulator: true });
        const fake = fw.desktop.startFakeDesktop(options.desktop);
        const session = fake.session();
        const run = settings.run;
        fw.fixtures.registerSampleProject(fake, run);
        const guard = new fw.core.LogonGuard({ env: settings.env });
        const logon = new fw.fixtures.LogonHelper({ guard, credentials: new fw.fixtures.CredentialSource(settings.env, fake), environment: settings.environmentName, defaultProfiles: { smc: 'Dev Metadata Server', eg: 'Dev SAS Server' } });
        const scenario = new fw.fixtures.DesktopScenario();
        const vars = new placeholders.ScenarioVariables(reader(values));
        vars.set('namespace', run.namespacePrefix);
        const steps = recordSteps();
        const lazy = {};
        const fixtures = () => ({
          desktopScenario: scenario, logon, desktopSettings: settings, runContext: run, vars,
          get smc() { return lazy.smc; },
          get eg() { return lazy.eg; },
          get egCom() { return lazy.egCom; },
          get smcLoggedOn() { return lazy.smc.app; },
          get egLoggedOn() { return lazy.eg.app; },
        });
        return {
          fake, session, run, settings, scenario, vars, logon, guard, dir, steps,
          project: fw.fixtures.sampleProjectPath(run),
          program: (name) => fw.fixtures.sampleProgramName(run, name),
          async openSmc(loggedOn = true) { lazy.smc = await fw.desktop.SasManagementConsole.launch(session, { path: fw.desktop.FAKE_SMC_PATH }); if (loggedOn) await logon.smc(lazy.smc); return lazy.smc; },
          async openEg(loggedOn = true) { lazy.eg = await fw.desktop.SasEnterpriseGuideUi.launch(session, { path: fw.desktop.FAKE_EG_PATH }); if (loggedOn) await logon.eg(lazy.eg); return lazy.eg; },
          async openEgCom() { lazy.egCom = await fw.desktop.SasEnterpriseGuide.connect(session, {}); return lazy.egCom; },
          async step(keywordAndPattern, ...args) {
            const found = steps.filter((s) => `${s.keyword} ${s.pattern}` === keywordAndPattern);
            if (found.length !== 1) throw new Error(`${found.length} steps are registered as "${keywordAndPattern}"`);
            await found[0].implementation(fixtures(), ...args);
          },
        };
      }
      const failure = async (run) => {
        const error = await run().then(() => undefined, (e) => e);
        if (error === undefined) throw new Error('the step was expected to fail but passed');
        return error instanceof Error ? error.message : String(error);
      };
      const TYPE_FROM_SETTING = 'When I enter the secret {string} in the field named {string}';

      test('EG screens: generic steps act by name or automation id in the main window, or in the window chosen with I switch to the window', async () => {
      const rig = await stepRig();
      await rig.openEg(false);
      await rig.step('Given SAS Enterprise Guide is open');
      await rig.step('Then the control named {string} is shown', 'Connect');
      await rig.step('Then the control named {string} is enabled', 'Connect');
      await rig.step('Then the control named {string} is not shown', 'Nothing Like This');
      await rig.step('When I click the button named {string}', 'Connect');
      await rig.step('Then the window {string} is open', 'Select Profile');
      await rig.step('When I switch to the window {string}', 'Select Profile');
      await rig.step('Then the control named {string} is shown', 'Dev SAS Server');
      await rig.step('When I select the item named {string}', 'Dev SAS Server');
      await rig.step('When I click the control named {string}', 'OK');
      await rig.step('Then the window {string} is open', 'SAS Logon');
      await rig.step('When I switch to the window {string}', 'SAS Logon');
      await rig.step('When I enter {string} in the field with the automation id {string}', 'sasdemo', 'userIdField');
      await rig.step('Then the control named {string} contains the text {string}', 'User ID:', 'sasdemo');
      await rig.step('When I remember the text of the control named {string} as {string}', 'User ID:', 'typed');
      expect(rig.vars.get('typed')).toBe('sasdemo');
      await rig.step('When I switch back to the main window');
      await rig.step('When I click the control with the automation id {string}', 'ConnectButton');
      await rig.step('Then the window title contains {string}', 'SAS Enterprise Guide');
      });

      """
    When I run the nested specs
    Then the nested test "EG screens: generic steps act by name or automation id in the main window, or in the window chosen with I switch to the window" passed

  Scenario: EG screens: a control that is not there fails with what IS on the screen; a window that is not open fails the same way
    Given a new nested run
    And a nested spec "steps.spec.js":
      """
      const { test, expect } = require(__PW__);
      const { randomUUID } = require('node:crypto');
      const fs = require('node:fs');
      const os = require('node:os');
      const path = require('node:path');
      const fw = require(__FRAMEWORK__);
      const { ConfigReader, placeholders, logger } = require(__UTILS__);
      const Transport = require(path.join(__ROOT__, 'node_modules', 'winston-transport'));
      const RUN_ID = '261023120000abcd';
      const ENVIRONMENTS_FILE = path.join(__ROOT__, 'tests', 'fixtures', 'environments.json');
      const tempDir = (prefix = 'sas-steps-') => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), prefix)));
      const reader = (values = {}) => new ConfigReader({ ENV: 'qa', SAS_ENVIRONMENTS_FILE: ENVIRONMENTS_FILE, ...values });
      const settingsFor = (values = {}, options = {}) => fw.fixtures.resolveSettings({ env: reader(values), runId: RUN_ID, ...options });
      async function captureLogs(run, level = 'debug') {
        const lines = [];
        class Capture extends Transport {
          log(info, callback) { lines.push(JSON.stringify(info)); callback(); }
        }
        const capture = new Capture();
        const previous = logger.level;
        logger.level = level;
        logger.add(capture);
        try { return { result: await run(), lines }; }
        catch (error) { return { result: undefined, error, lines }; }
        finally { logger.remove(capture); logger.level = previous; }
      }
      let savedEnv = {};
      test.beforeEach(() => {
        savedEnv = {};
        for (const key of Object.keys(process.env)) if (key.startsWith('SAS_')) { savedEnv[key] = process.env[key]; delete process.env[key]; }
        fw.core.clearRegisteredSecrets();
      });
      test.afterEach(() => {
        for (const key of Object.keys(process.env)) if (key.startsWith('SAS_') && !(key in savedEnv)) delete process.env[key];
        for (const [key, value] of Object.entries(savedEnv)) if (value !== undefined) process.env[key] = value;
        fw.core.clearRegisteredSecrets();
      });
      function recordSteps() {
        const steps = [];
        const make = (keyword) => (pattern, implementation) => void steps.push({ keyword, pattern: String(pattern), implementation });
        fw.registerDesktopSteps({ Given: make('Given'), When: make('When'), Then: make('Then') });
        return steps;
      }
      function stepRig(options = {}) {
        fw.desktop.clearRejectedLogons();
        const dir = tempDir();
        const values = { SAS_STATE_DIR: dir, SAS_EVIDENCE_DIR: dir, SAS_ASSERT_TIMEOUT_MS: '400', ...(options.values ?? {}) };
        const settings = settingsFor(values, { simulator: true });
        const fake = fw.desktop.startFakeDesktop(options.desktop);
        const session = fake.session();
        const run = settings.run;
        fw.fixtures.registerSampleProject(fake, run);
        const guard = new fw.core.LogonGuard({ env: settings.env });
        const logon = new fw.fixtures.LogonHelper({ guard, credentials: new fw.fixtures.CredentialSource(settings.env, fake), environment: settings.environmentName, defaultProfiles: { smc: 'Dev Metadata Server', eg: 'Dev SAS Server' } });
        const scenario = new fw.fixtures.DesktopScenario();
        const vars = new placeholders.ScenarioVariables(reader(values));
        vars.set('namespace', run.namespacePrefix);
        const steps = recordSteps();
        const lazy = {};
        const fixtures = () => ({
          desktopScenario: scenario, logon, desktopSettings: settings, runContext: run, vars,
          get smc() { return lazy.smc; },
          get eg() { return lazy.eg; },
          get egCom() { return lazy.egCom; },
          get smcLoggedOn() { return lazy.smc.app; },
          get egLoggedOn() { return lazy.eg.app; },
        });
        return {
          fake, session, run, settings, scenario, vars, logon, guard, dir, steps,
          project: fw.fixtures.sampleProjectPath(run),
          program: (name) => fw.fixtures.sampleProgramName(run, name),
          async openSmc(loggedOn = true) { lazy.smc = await fw.desktop.SasManagementConsole.launch(session, { path: fw.desktop.FAKE_SMC_PATH }); if (loggedOn) await logon.smc(lazy.smc); return lazy.smc; },
          async openEg(loggedOn = true) { lazy.eg = await fw.desktop.SasEnterpriseGuideUi.launch(session, { path: fw.desktop.FAKE_EG_PATH }); if (loggedOn) await logon.eg(lazy.eg); return lazy.eg; },
          async openEgCom() { lazy.egCom = await fw.desktop.SasEnterpriseGuide.connect(session, {}); return lazy.egCom; },
          async step(keywordAndPattern, ...args) {
            const found = steps.filter((s) => `${s.keyword} ${s.pattern}` === keywordAndPattern);
            if (found.length !== 1) throw new Error(`${found.length} steps are registered as "${keywordAndPattern}"`);
            await found[0].implementation(fixtures(), ...args);
          },
        };
      }
      const failure = async (run) => {
        const error = await run().then(() => undefined, (e) => e);
        if (error === undefined) throw new Error('the step was expected to fail but passed');
        return error instanceof Error ? error.message : String(error);
      };
      const TYPE_FROM_SETTING = 'When I enter the secret {string} in the field named {string}';

      test('EG screens: a control that is not there fails with what IS on the screen; a window that is not open fails the same way', async () => {
      const rig = await stepRig();
      await rig.openEg(false);
      await rig.step('Given SAS Enterprise Guide is open');
      expect(await failure(() => rig.step('Then the control named {string} is shown', 'Conect'))).toContain('On the screen now');
      expect(await failure(() => rig.step('Then the window {string} is open', 'No Such Window'))).toContain('not on the screen');
      expect(await failure(() => rig.step('Then the control named {string} is not shown', 'Connect'))).toContain('Connect');
      expect(await failure(() => rig.step('When I switch to the window {string}', 'No Such Window'))).toContain('not on the screen');
      });

      """
    When I run the nested specs
    Then the nested test "EG screens: a control that is not there fails with what IS on the screen; a window that is not open fails the same way" passed

  Scenario: EG screens: placeholders work in every string - the namespace placeholder and a remembered value
    Given a new nested run
    And a nested spec "steps.spec.js":
      """
      const { test, expect } = require(__PW__);
      const { randomUUID } = require('node:crypto');
      const fs = require('node:fs');
      const os = require('node:os');
      const path = require('node:path');
      const fw = require(__FRAMEWORK__);
      const { ConfigReader, placeholders, logger } = require(__UTILS__);
      const Transport = require(path.join(__ROOT__, 'node_modules', 'winston-transport'));
      const RUN_ID = '261023120000abcd';
      const ENVIRONMENTS_FILE = path.join(__ROOT__, 'tests', 'fixtures', 'environments.json');
      const tempDir = (prefix = 'sas-steps-') => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), prefix)));
      const reader = (values = {}) => new ConfigReader({ ENV: 'qa', SAS_ENVIRONMENTS_FILE: ENVIRONMENTS_FILE, ...values });
      const settingsFor = (values = {}, options = {}) => fw.fixtures.resolveSettings({ env: reader(values), runId: RUN_ID, ...options });
      async function captureLogs(run, level = 'debug') {
        const lines = [];
        class Capture extends Transport {
          log(info, callback) { lines.push(JSON.stringify(info)); callback(); }
        }
        const capture = new Capture();
        const previous = logger.level;
        logger.level = level;
        logger.add(capture);
        try { return { result: await run(), lines }; }
        catch (error) { return { result: undefined, error, lines }; }
        finally { logger.remove(capture); logger.level = previous; }
      }
      let savedEnv = {};
      test.beforeEach(() => {
        savedEnv = {};
        for (const key of Object.keys(process.env)) if (key.startsWith('SAS_')) { savedEnv[key] = process.env[key]; delete process.env[key]; }
        fw.core.clearRegisteredSecrets();
      });
      test.afterEach(() => {
        for (const key of Object.keys(process.env)) if (key.startsWith('SAS_') && !(key in savedEnv)) delete process.env[key];
        for (const [key, value] of Object.entries(savedEnv)) if (value !== undefined) process.env[key] = value;
        fw.core.clearRegisteredSecrets();
      });
      function recordSteps() {
        const steps = [];
        const make = (keyword) => (pattern, implementation) => void steps.push({ keyword, pattern: String(pattern), implementation });
        fw.registerDesktopSteps({ Given: make('Given'), When: make('When'), Then: make('Then') });
        return steps;
      }
      function stepRig(options = {}) {
        fw.desktop.clearRejectedLogons();
        const dir = tempDir();
        const values = { SAS_STATE_DIR: dir, SAS_EVIDENCE_DIR: dir, SAS_ASSERT_TIMEOUT_MS: '400', ...(options.values ?? {}) };
        const settings = settingsFor(values, { simulator: true });
        const fake = fw.desktop.startFakeDesktop(options.desktop);
        const session = fake.session();
        const run = settings.run;
        fw.fixtures.registerSampleProject(fake, run);
        const guard = new fw.core.LogonGuard({ env: settings.env });
        const logon = new fw.fixtures.LogonHelper({ guard, credentials: new fw.fixtures.CredentialSource(settings.env, fake), environment: settings.environmentName, defaultProfiles: { smc: 'Dev Metadata Server', eg: 'Dev SAS Server' } });
        const scenario = new fw.fixtures.DesktopScenario();
        const vars = new placeholders.ScenarioVariables(reader(values));
        vars.set('namespace', run.namespacePrefix);
        const steps = recordSteps();
        const lazy = {};
        const fixtures = () => ({
          desktopScenario: scenario, logon, desktopSettings: settings, runContext: run, vars,
          get smc() { return lazy.smc; },
          get eg() { return lazy.eg; },
          get egCom() { return lazy.egCom; },
          get smcLoggedOn() { return lazy.smc.app; },
          get egLoggedOn() { return lazy.eg.app; },
        });
        return {
          fake, session, run, settings, scenario, vars, logon, guard, dir, steps,
          project: fw.fixtures.sampleProjectPath(run),
          program: (name) => fw.fixtures.sampleProgramName(run, name),
          async openSmc(loggedOn = true) { lazy.smc = await fw.desktop.SasManagementConsole.launch(session, { path: fw.desktop.FAKE_SMC_PATH }); if (loggedOn) await logon.smc(lazy.smc); return lazy.smc; },
          async openEg(loggedOn = true) { lazy.eg = await fw.desktop.SasEnterpriseGuideUi.launch(session, { path: fw.desktop.FAKE_EG_PATH }); if (loggedOn) await logon.eg(lazy.eg); return lazy.eg; },
          async openEgCom() { lazy.egCom = await fw.desktop.SasEnterpriseGuide.connect(session, {}); return lazy.egCom; },
          async step(keywordAndPattern, ...args) {
            const found = steps.filter((s) => `${s.keyword} ${s.pattern}` === keywordAndPattern);
            if (found.length !== 1) throw new Error(`${found.length} steps are registered as "${keywordAndPattern}"`);
            await found[0].implementation(fixtures(), ...args);
          },
        };
      }
      const failure = async (run) => {
        const error = await run().then(() => undefined, (e) => e);
        if (error === undefined) throw new Error('the step was expected to fail but passed');
        return error instanceof Error ? error.message : String(error);
      };
      const TYPE_FROM_SETTING = 'When I enter the secret {string} in the field named {string}';

      test('EG screens: placeholders work in every string - the namespace placeholder and a remembered value', async () => {
      const rig = await stepRig();
      await rig.openEg();
      await rig.step('Given SAS Enterprise Guide is open and I am logged on');
      await rig.step('When I open the Enterprise Guide project {string}', 'C:\\Projects\\{{namespace}}_Sales.egp');
      await rig.step('Then the window title contains {string}', 'Sales');
      rig.vars.set('who', 'Sales');
      await rig.step('Then the window title contains {string}', '{{who}}');
      expect(await failure(() => rig.step('Then the window title contains {string}', '{{not_a_known_name}}'))).toMatch(/not_a_known_name|unknown/i);
      });

      """
    When I run the nested specs
    Then the nested test "EG screens: placeholders work in every string - the namespace placeholder and a remembered value" passed

  Scenario: EG screens: I make up the test object name files the name inside the run namespace, with a random part
    Given a new nested run
    And a nested spec "steps.spec.js":
      """
      const { test, expect } = require(__PW__);
      const { randomUUID } = require('node:crypto');
      const fs = require('node:fs');
      const os = require('node:os');
      const path = require('node:path');
      const fw = require(__FRAMEWORK__);
      const { ConfigReader, placeholders, logger } = require(__UTILS__);
      const Transport = require(path.join(__ROOT__, 'node_modules', 'winston-transport'));
      const RUN_ID = '261023120000abcd';
      const ENVIRONMENTS_FILE = path.join(__ROOT__, 'tests', 'fixtures', 'environments.json');
      const tempDir = (prefix = 'sas-steps-') => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), prefix)));
      const reader = (values = {}) => new ConfigReader({ ENV: 'qa', SAS_ENVIRONMENTS_FILE: ENVIRONMENTS_FILE, ...values });
      const settingsFor = (values = {}, options = {}) => fw.fixtures.resolveSettings({ env: reader(values), runId: RUN_ID, ...options });
      async function captureLogs(run, level = 'debug') {
        const lines = [];
        class Capture extends Transport {
          log(info, callback) { lines.push(JSON.stringify(info)); callback(); }
        }
        const capture = new Capture();
        const previous = logger.level;
        logger.level = level;
        logger.add(capture);
        try { return { result: await run(), lines }; }
        catch (error) { return { result: undefined, error, lines }; }
        finally { logger.remove(capture); logger.level = previous; }
      }
      let savedEnv = {};
      test.beforeEach(() => {
        savedEnv = {};
        for (const key of Object.keys(process.env)) if (key.startsWith('SAS_')) { savedEnv[key] = process.env[key]; delete process.env[key]; }
        fw.core.clearRegisteredSecrets();
      });
      test.afterEach(() => {
        for (const key of Object.keys(process.env)) if (key.startsWith('SAS_') && !(key in savedEnv)) delete process.env[key];
        for (const [key, value] of Object.entries(savedEnv)) if (value !== undefined) process.env[key] = value;
        fw.core.clearRegisteredSecrets();
      });
      function recordSteps() {
        const steps = [];
        const make = (keyword) => (pattern, implementation) => void steps.push({ keyword, pattern: String(pattern), implementation });
        fw.registerDesktopSteps({ Given: make('Given'), When: make('When'), Then: make('Then') });
        return steps;
      }
      function stepRig(options = {}) {
        fw.desktop.clearRejectedLogons();
        const dir = tempDir();
        const values = { SAS_STATE_DIR: dir, SAS_EVIDENCE_DIR: dir, SAS_ASSERT_TIMEOUT_MS: '400', ...(options.values ?? {}) };
        const settings = settingsFor(values, { simulator: true });
        const fake = fw.desktop.startFakeDesktop(options.desktop);
        const session = fake.session();
        const run = settings.run;
        fw.fixtures.registerSampleProject(fake, run);
        const guard = new fw.core.LogonGuard({ env: settings.env });
        const logon = new fw.fixtures.LogonHelper({ guard, credentials: new fw.fixtures.CredentialSource(settings.env, fake), environment: settings.environmentName, defaultProfiles: { smc: 'Dev Metadata Server', eg: 'Dev SAS Server' } });
        const scenario = new fw.fixtures.DesktopScenario();
        const vars = new placeholders.ScenarioVariables(reader(values));
        vars.set('namespace', run.namespacePrefix);
        const steps = recordSteps();
        const lazy = {};
        const fixtures = () => ({
          desktopScenario: scenario, logon, desktopSettings: settings, runContext: run, vars,
          get smc() { return lazy.smc; },
          get eg() { return lazy.eg; },
          get egCom() { return lazy.egCom; },
          get smcLoggedOn() { return lazy.smc.app; },
          get egLoggedOn() { return lazy.eg.app; },
        });
        return {
          fake, session, run, settings, scenario, vars, logon, guard, dir, steps,
          project: fw.fixtures.sampleProjectPath(run),
          program: (name) => fw.fixtures.sampleProgramName(run, name),
          async openSmc(loggedOn = true) { lazy.smc = await fw.desktop.SasManagementConsole.launch(session, { path: fw.desktop.FAKE_SMC_PATH }); if (loggedOn) await logon.smc(lazy.smc); return lazy.smc; },
          async openEg(loggedOn = true) { lazy.eg = await fw.desktop.SasEnterpriseGuideUi.launch(session, { path: fw.desktop.FAKE_EG_PATH }); if (loggedOn) await logon.eg(lazy.eg); return lazy.eg; },
          async openEgCom() { lazy.egCom = await fw.desktop.SasEnterpriseGuide.connect(session, {}); return lazy.egCom; },
          async step(keywordAndPattern, ...args) {
            const found = steps.filter((s) => `${s.keyword} ${s.pattern}` === keywordAndPattern);
            if (found.length !== 1) throw new Error(`${found.length} steps are registered as "${keywordAndPattern}"`);
            await found[0].implementation(fixtures(), ...args);
          },
        };
      }
      const failure = async (run) => {
        const error = await run().then(() => undefined, (e) => e);
        if (error === undefined) throw new Error('the step was expected to fail but passed');
        return error instanceof Error ? error.message : String(error);
      };
      const TYPE_FROM_SETTING = 'When I enter the secret {string} in the field named {string}';

      test('EG screens: I make up the test object name files the name inside the run namespace, with a random part', async () => {
      const rig = await stepRig();
      await rig.step('Given I make up the test object name {string} as {string}', 'export', 'folder');
      await rig.step('Given I make up the test object name {string} as {string}', 'export', 'folder2');
      const a = rig.vars.get('folder');
      const b = rig.vars.get('folder2');
      expect(a).toMatch(new RegExp(`^${rig.run.namespacePrefix}_export-[A-Za-z0-9]{4}$`));
      expect(rig.run.isInNamespace(a)).toBe(true);
      expect(a).not.toBe(b);
      expect(await failure(() => rig.step('Given I make up the test object name {string} as {string}', '../escape', 'x'))).toContain('may contain letters');
      });

      """
    When I run the nested specs
    Then the nested test "EG screens: I make up the test object name files the name inside the run namespace, with a random part" passed

  # ---- SAS_ASSERT_TIMEOUT_MS ----

  Scenario: assert timeout: an assertion step keeps re-checking for as long as the setting says, and no longer
    Given a new nested run
    And a nested spec "steps.spec.js":
      """
      const { test, expect } = require(__PW__);
      const { randomUUID } = require('node:crypto');
      const fs = require('node:fs');
      const os = require('node:os');
      const path = require('node:path');
      const fw = require(__FRAMEWORK__);
      const { ConfigReader, placeholders, logger } = require(__UTILS__);
      const Transport = require(path.join(__ROOT__, 'node_modules', 'winston-transport'));
      const RUN_ID = '261023120000abcd';
      const ENVIRONMENTS_FILE = path.join(__ROOT__, 'tests', 'fixtures', 'environments.json');
      const tempDir = (prefix = 'sas-steps-') => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), prefix)));
      const reader = (values = {}) => new ConfigReader({ ENV: 'qa', SAS_ENVIRONMENTS_FILE: ENVIRONMENTS_FILE, ...values });
      const settingsFor = (values = {}, options = {}) => fw.fixtures.resolveSettings({ env: reader(values), runId: RUN_ID, ...options });
      async function captureLogs(run, level = 'debug') {
        const lines = [];
        class Capture extends Transport {
          log(info, callback) { lines.push(JSON.stringify(info)); callback(); }
        }
        const capture = new Capture();
        const previous = logger.level;
        logger.level = level;
        logger.add(capture);
        try { return { result: await run(), lines }; }
        catch (error) { return { result: undefined, error, lines }; }
        finally { logger.remove(capture); logger.level = previous; }
      }
      let savedEnv = {};
      test.beforeEach(() => {
        savedEnv = {};
        for (const key of Object.keys(process.env)) if (key.startsWith('SAS_')) { savedEnv[key] = process.env[key]; delete process.env[key]; }
        fw.core.clearRegisteredSecrets();
      });
      test.afterEach(() => {
        for (const key of Object.keys(process.env)) if (key.startsWith('SAS_') && !(key in savedEnv)) delete process.env[key];
        for (const [key, value] of Object.entries(savedEnv)) if (value !== undefined) process.env[key] = value;
        fw.core.clearRegisteredSecrets();
      });
      function recordSteps() {
        const steps = [];
        const make = (keyword) => (pattern, implementation) => void steps.push({ keyword, pattern: String(pattern), implementation });
        fw.registerDesktopSteps({ Given: make('Given'), When: make('When'), Then: make('Then') });
        return steps;
      }
      function stepRig(options = {}) {
        fw.desktop.clearRejectedLogons();
        const dir = tempDir();
        const values = { SAS_STATE_DIR: dir, SAS_EVIDENCE_DIR: dir, SAS_ASSERT_TIMEOUT_MS: '400', ...(options.values ?? {}) };
        const settings = settingsFor(values, { simulator: true });
        const fake = fw.desktop.startFakeDesktop(options.desktop);
        const session = fake.session();
        const run = settings.run;
        fw.fixtures.registerSampleProject(fake, run);
        const guard = new fw.core.LogonGuard({ env: settings.env });
        const logon = new fw.fixtures.LogonHelper({ guard, credentials: new fw.fixtures.CredentialSource(settings.env, fake), environment: settings.environmentName, defaultProfiles: { smc: 'Dev Metadata Server', eg: 'Dev SAS Server' } });
        const scenario = new fw.fixtures.DesktopScenario();
        const vars = new placeholders.ScenarioVariables(reader(values));
        vars.set('namespace', run.namespacePrefix);
        const steps = recordSteps();
        const lazy = {};
        const fixtures = () => ({
          desktopScenario: scenario, logon, desktopSettings: settings, runContext: run, vars,
          get smc() { return lazy.smc; },
          get eg() { return lazy.eg; },
          get egCom() { return lazy.egCom; },
          get smcLoggedOn() { return lazy.smc.app; },
          get egLoggedOn() { return lazy.eg.app; },
        });
        return {
          fake, session, run, settings, scenario, vars, logon, guard, dir, steps,
          project: fw.fixtures.sampleProjectPath(run),
          program: (name) => fw.fixtures.sampleProgramName(run, name),
          async openSmc(loggedOn = true) { lazy.smc = await fw.desktop.SasManagementConsole.launch(session, { path: fw.desktop.FAKE_SMC_PATH }); if (loggedOn) await logon.smc(lazy.smc); return lazy.smc; },
          async openEg(loggedOn = true) { lazy.eg = await fw.desktop.SasEnterpriseGuideUi.launch(session, { path: fw.desktop.FAKE_EG_PATH }); if (loggedOn) await logon.eg(lazy.eg); return lazy.eg; },
          async openEgCom() { lazy.egCom = await fw.desktop.SasEnterpriseGuide.connect(session, {}); return lazy.egCom; },
          async step(keywordAndPattern, ...args) {
            const found = steps.filter((s) => `${s.keyword} ${s.pattern}` === keywordAndPattern);
            if (found.length !== 1) throw new Error(`${found.length} steps are registered as "${keywordAndPattern}"`);
            await found[0].implementation(fixtures(), ...args);
          },
        };
      }
      const failure = async (run) => {
        const error = await run().then(() => undefined, (e) => e);
        if (error === undefined) throw new Error('the step was expected to fail but passed');
        return error instanceof Error ? error.message : String(error);
      };
      const TYPE_FROM_SETTING = 'When I enter the secret {string} in the field named {string}';

      test('assert timeout: an assertion step keeps re-checking for as long as the setting says, and no longer', async () => {
      const rig = await stepRig({ values: { SAS_ASSERT_TIMEOUT_MS: '1500' } });
      await rig.openEg(false);
      await rig.step('Given SAS Enterprise Guide is open');
      const startedAt = Date.now();
      await failure(() => rig.step('Then the control named {string} is shown', 'No Such Control'));
      const took = Date.now() - startedAt;
      expect(took).toBeGreaterThanOrEqual(1300);
      expect(took).toBeLessThan(4500);
      });

      """
    When I run the nested specs
    Then the nested test "assert timeout: an assertion step keeps re-checking for as long as the setting says, and no longer" passed

  Scenario: assert timeout: a control that appears while the step is waiting is found (the retry is real)
    Given a new nested run
    And a nested spec "steps.spec.js":
      """
      const { test, expect } = require(__PW__);
      const { randomUUID } = require('node:crypto');
      const fs = require('node:fs');
      const os = require('node:os');
      const path = require('node:path');
      const fw = require(__FRAMEWORK__);
      const { ConfigReader, placeholders, logger } = require(__UTILS__);
      const Transport = require(path.join(__ROOT__, 'node_modules', 'winston-transport'));
      const RUN_ID = '261023120000abcd';
      const ENVIRONMENTS_FILE = path.join(__ROOT__, 'tests', 'fixtures', 'environments.json');
      const tempDir = (prefix = 'sas-steps-') => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), prefix)));
      const reader = (values = {}) => new ConfigReader({ ENV: 'qa', SAS_ENVIRONMENTS_FILE: ENVIRONMENTS_FILE, ...values });
      const settingsFor = (values = {}, options = {}) => fw.fixtures.resolveSettings({ env: reader(values), runId: RUN_ID, ...options });
      async function captureLogs(run, level = 'debug') {
        const lines = [];
        class Capture extends Transport {
          log(info, callback) { lines.push(JSON.stringify(info)); callback(); }
        }
        const capture = new Capture();
        const previous = logger.level;
        logger.level = level;
        logger.add(capture);
        try { return { result: await run(), lines }; }
        catch (error) { return { result: undefined, error, lines }; }
        finally { logger.remove(capture); logger.level = previous; }
      }
      let savedEnv = {};
      test.beforeEach(() => {
        savedEnv = {};
        for (const key of Object.keys(process.env)) if (key.startsWith('SAS_')) { savedEnv[key] = process.env[key]; delete process.env[key]; }
        fw.core.clearRegisteredSecrets();
      });
      test.afterEach(() => {
        for (const key of Object.keys(process.env)) if (key.startsWith('SAS_') && !(key in savedEnv)) delete process.env[key];
        for (const [key, value] of Object.entries(savedEnv)) if (value !== undefined) process.env[key] = value;
        fw.core.clearRegisteredSecrets();
      });
      function recordSteps() {
        const steps = [];
        const make = (keyword) => (pattern, implementation) => void steps.push({ keyword, pattern: String(pattern), implementation });
        fw.registerDesktopSteps({ Given: make('Given'), When: make('When'), Then: make('Then') });
        return steps;
      }
      function stepRig(options = {}) {
        fw.desktop.clearRejectedLogons();
        const dir = tempDir();
        const values = { SAS_STATE_DIR: dir, SAS_EVIDENCE_DIR: dir, SAS_ASSERT_TIMEOUT_MS: '400', ...(options.values ?? {}) };
        const settings = settingsFor(values, { simulator: true });
        const fake = fw.desktop.startFakeDesktop(options.desktop);
        const session = fake.session();
        const run = settings.run;
        fw.fixtures.registerSampleProject(fake, run);
        const guard = new fw.core.LogonGuard({ env: settings.env });
        const logon = new fw.fixtures.LogonHelper({ guard, credentials: new fw.fixtures.CredentialSource(settings.env, fake), environment: settings.environmentName, defaultProfiles: { smc: 'Dev Metadata Server', eg: 'Dev SAS Server' } });
        const scenario = new fw.fixtures.DesktopScenario();
        const vars = new placeholders.ScenarioVariables(reader(values));
        vars.set('namespace', run.namespacePrefix);
        const steps = recordSteps();
        const lazy = {};
        const fixtures = () => ({
          desktopScenario: scenario, logon, desktopSettings: settings, runContext: run, vars,
          get smc() { return lazy.smc; },
          get eg() { return lazy.eg; },
          get egCom() { return lazy.egCom; },
          get smcLoggedOn() { return lazy.smc.app; },
          get egLoggedOn() { return lazy.eg.app; },
        });
        return {
          fake, session, run, settings, scenario, vars, logon, guard, dir, steps,
          project: fw.fixtures.sampleProjectPath(run),
          program: (name) => fw.fixtures.sampleProgramName(run, name),
          async openSmc(loggedOn = true) { lazy.smc = await fw.desktop.SasManagementConsole.launch(session, { path: fw.desktop.FAKE_SMC_PATH }); if (loggedOn) await logon.smc(lazy.smc); return lazy.smc; },
          async openEg(loggedOn = true) { lazy.eg = await fw.desktop.SasEnterpriseGuideUi.launch(session, { path: fw.desktop.FAKE_EG_PATH }); if (loggedOn) await logon.eg(lazy.eg); return lazy.eg; },
          async openEgCom() { lazy.egCom = await fw.desktop.SasEnterpriseGuide.connect(session, {}); return lazy.egCom; },
          async step(keywordAndPattern, ...args) {
            const found = steps.filter((s) => `${s.keyword} ${s.pattern}` === keywordAndPattern);
            if (found.length !== 1) throw new Error(`${found.length} steps are registered as "${keywordAndPattern}"`);
            await found[0].implementation(fixtures(), ...args);
          },
        };
      }
      const failure = async (run) => {
        const error = await run().then(() => undefined, (e) => e);
        if (error === undefined) throw new Error('the step was expected to fail but passed');
        return error instanceof Error ? error.message : String(error);
      };
      const TYPE_FROM_SETTING = 'When I enter the secret {string} in the field named {string}';

      test('assert timeout: a control that appears while the step is waiting is found (the retry is real)', async () => {
      const rig = await stepRig({ values: { SAS_ASSERT_TIMEOUT_MS: '4000' } });
      await rig.openEg(false);
      await rig.step('Given SAS Enterprise Guide is open');
      const opened = rig.step('Then the window {string} is open', 'Select Profile');
      await rig.step('When I click the button named {string}', 'Connect');
      await opened;
      });

      """
    When I run the nested specs
    Then the nested test "assert timeout: a control that appears while the step is waiting is found (the retry is real)" passed

  # ---- secrets are never echoed ----

  Scenario: secrets: I enter the secret takes the NAME of a setting, types the value through a flagged command and leaves it in no log, journal or error
    Given a new nested run
    And a nested spec "steps.spec.js":
      """
      const { test, expect } = require(__PW__);
      const { randomUUID } = require('node:crypto');
      const fs = require('node:fs');
      const os = require('node:os');
      const path = require('node:path');
      const fw = require(__FRAMEWORK__);
      const { ConfigReader, placeholders, logger } = require(__UTILS__);
      const Transport = require(path.join(__ROOT__, 'node_modules', 'winston-transport'));
      const RUN_ID = '261023120000abcd';
      const ENVIRONMENTS_FILE = path.join(__ROOT__, 'tests', 'fixtures', 'environments.json');
      const tempDir = (prefix = 'sas-steps-') => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), prefix)));
      const reader = (values = {}) => new ConfigReader({ ENV: 'qa', SAS_ENVIRONMENTS_FILE: ENVIRONMENTS_FILE, ...values });
      const settingsFor = (values = {}, options = {}) => fw.fixtures.resolveSettings({ env: reader(values), runId: RUN_ID, ...options });
      async function captureLogs(run, level = 'debug') {
        const lines = [];
        class Capture extends Transport {
          log(info, callback) { lines.push(JSON.stringify(info)); callback(); }
        }
        const capture = new Capture();
        const previous = logger.level;
        logger.level = level;
        logger.add(capture);
        try { return { result: await run(), lines }; }
        catch (error) { return { result: undefined, error, lines }; }
        finally { logger.remove(capture); logger.level = previous; }
      }
      let savedEnv = {};
      test.beforeEach(() => {
        savedEnv = {};
        for (const key of Object.keys(process.env)) if (key.startsWith('SAS_')) { savedEnv[key] = process.env[key]; delete process.env[key]; }
        fw.core.clearRegisteredSecrets();
      });
      test.afterEach(() => {
        for (const key of Object.keys(process.env)) if (key.startsWith('SAS_') && !(key in savedEnv)) delete process.env[key];
        for (const [key, value] of Object.entries(savedEnv)) if (value !== undefined) process.env[key] = value;
        fw.core.clearRegisteredSecrets();
      });
      function recordSteps() {
        const steps = [];
        const make = (keyword) => (pattern, implementation) => void steps.push({ keyword, pattern: String(pattern), implementation });
        fw.registerDesktopSteps({ Given: make('Given'), When: make('When'), Then: make('Then') });
        return steps;
      }
      function stepRig(options = {}) {
        fw.desktop.clearRejectedLogons();
        const dir = tempDir();
        const values = { SAS_STATE_DIR: dir, SAS_EVIDENCE_DIR: dir, SAS_ASSERT_TIMEOUT_MS: '400', ...(options.values ?? {}) };
        const settings = settingsFor(values, { simulator: true });
        const fake = fw.desktop.startFakeDesktop(options.desktop);
        const session = fake.session();
        const run = settings.run;
        fw.fixtures.registerSampleProject(fake, run);
        const guard = new fw.core.LogonGuard({ env: settings.env });
        const logon = new fw.fixtures.LogonHelper({ guard, credentials: new fw.fixtures.CredentialSource(settings.env, fake), environment: settings.environmentName, defaultProfiles: { smc: 'Dev Metadata Server', eg: 'Dev SAS Server' } });
        const scenario = new fw.fixtures.DesktopScenario();
        const vars = new placeholders.ScenarioVariables(reader(values));
        vars.set('namespace', run.namespacePrefix);
        const steps = recordSteps();
        const lazy = {};
        const fixtures = () => ({
          desktopScenario: scenario, logon, desktopSettings: settings, runContext: run, vars,
          get smc() { return lazy.smc; },
          get eg() { return lazy.eg; },
          get egCom() { return lazy.egCom; },
          get smcLoggedOn() { return lazy.smc.app; },
          get egLoggedOn() { return lazy.eg.app; },
        });
        return {
          fake, session, run, settings, scenario, vars, logon, guard, dir, steps,
          project: fw.fixtures.sampleProjectPath(run),
          program: (name) => fw.fixtures.sampleProgramName(run, name),
          async openSmc(loggedOn = true) { lazy.smc = await fw.desktop.SasManagementConsole.launch(session, { path: fw.desktop.FAKE_SMC_PATH }); if (loggedOn) await logon.smc(lazy.smc); return lazy.smc; },
          async openEg(loggedOn = true) { lazy.eg = await fw.desktop.SasEnterpriseGuideUi.launch(session, { path: fw.desktop.FAKE_EG_PATH }); if (loggedOn) await logon.eg(lazy.eg); return lazy.eg; },
          async openEgCom() { lazy.egCom = await fw.desktop.SasEnterpriseGuide.connect(session, {}); return lazy.egCom; },
          async step(keywordAndPattern, ...args) {
            const found = steps.filter((s) => `${s.keyword} ${s.pattern}` === keywordAndPattern);
            if (found.length !== 1) throw new Error(`${found.length} steps are registered as "${keywordAndPattern}"`);
            await found[0].implementation(fixtures(), ...args);
          },
        };
      }
      const failure = async (run) => {
        const error = await run().then(() => undefined, (e) => e);
        if (error === undefined) throw new Error('the step was expected to fail but passed');
        return error instanceof Error ? error.message : String(error);
      };
      const TYPE_FROM_SETTING = 'When I enter the secret {string} in the field named {string}';

      test('secrets: I enter the secret takes the NAME of a setting, types the value through a flagged command and leaves it in no log, journal or error', async () => {
      const secret = ['Zx9', randomUUID()].join('-');
      fw.core.clearRegisteredSecrets();
      const rig = await stepRig({ values: { SAS_TEST_SECRET: secret } });
      await rig.openEg(false);
      await rig.step('Given SAS Enterprise Guide is open');
      await rig.step('When I click the button named {string}', 'Connect');
      await rig.step('When I switch to the window {string}', 'Select Profile');
      await rig.step('When I select the item named {string}', 'Dev SAS Server');
      await rig.step('When I click the control named {string}', 'OK');
      await rig.step('When I switch to the window {string}', 'SAS Logon');
      const captured = await captureLogs(() => rig.step(TYPE_FROM_SETTING, 'SAS_TEST_SECRET', 'Password:'));
      expect(captured.error).toBeUndefined();
      const typed = rig.fake.desktop.calls.filter((c) => c.op === 'setText' && c.text === secret);
      expect(typed).toHaveLength(1);
      expect(typed[0].secret).toBe(true);
      expect(captured.lines.join('\n')).not.toContain(secret);
      expect(JSON.stringify(rig.session.journal)).not.toContain(secret);
      const refusal = await failure(() => rig.step(TYPE_FROM_SETTING, 'SAS_NOT_SET_ANYWHERE', 'Password:'));
      expect(refusal).toContain('SAS_NOT_SET_ANYWHERE is not set');
      fw.core.clearRegisteredSecrets();
      });

      """
    When I run the nested specs
    Then the nested test "secrets: I enter the secret takes the NAME of a setting, types the value through a flagged command and leaves it in no log, journal or error" passed

  Scenario: secrets: a CI job credential is never typed into a program, and the refusal names the setting, not a value
    Given a new nested run
    And a nested spec "steps.spec.js":
      """
      const { test, expect } = require(__PW__);
      const { randomUUID } = require('node:crypto');
      const fs = require('node:fs');
      const os = require('node:os');
      const path = require('node:path');
      const fw = require(__FRAMEWORK__);
      const { ConfigReader, placeholders, logger } = require(__UTILS__);
      const Transport = require(path.join(__ROOT__, 'node_modules', 'winston-transport'));
      const RUN_ID = '261023120000abcd';
      const ENVIRONMENTS_FILE = path.join(__ROOT__, 'tests', 'fixtures', 'environments.json');
      const tempDir = (prefix = 'sas-steps-') => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), prefix)));
      const reader = (values = {}) => new ConfigReader({ ENV: 'qa', SAS_ENVIRONMENTS_FILE: ENVIRONMENTS_FILE, ...values });
      const settingsFor = (values = {}, options = {}) => fw.fixtures.resolveSettings({ env: reader(values), runId: RUN_ID, ...options });
      async function captureLogs(run, level = 'debug') {
        const lines = [];
        class Capture extends Transport {
          log(info, callback) { lines.push(JSON.stringify(info)); callback(); }
        }
        const capture = new Capture();
        const previous = logger.level;
        logger.level = level;
        logger.add(capture);
        try { return { result: await run(), lines }; }
        catch (error) { return { result: undefined, error, lines }; }
        finally { logger.remove(capture); logger.level = previous; }
      }
      let savedEnv = {};
      test.beforeEach(() => {
        savedEnv = {};
        for (const key of Object.keys(process.env)) if (key.startsWith('SAS_')) { savedEnv[key] = process.env[key]; delete process.env[key]; }
        fw.core.clearRegisteredSecrets();
      });
      test.afterEach(() => {
        for (const key of Object.keys(process.env)) if (key.startsWith('SAS_') && !(key in savedEnv)) delete process.env[key];
        for (const [key, value] of Object.entries(savedEnv)) if (value !== undefined) process.env[key] = value;
        fw.core.clearRegisteredSecrets();
      });
      function recordSteps() {
        const steps = [];
        const make = (keyword) => (pattern, implementation) => void steps.push({ keyword, pattern: String(pattern), implementation });
        fw.registerDesktopSteps({ Given: make('Given'), When: make('When'), Then: make('Then') });
        return steps;
      }
      function stepRig(options = {}) {
        fw.desktop.clearRejectedLogons();
        const dir = tempDir();
        const values = { SAS_STATE_DIR: dir, SAS_EVIDENCE_DIR: dir, SAS_ASSERT_TIMEOUT_MS: '400', ...(options.values ?? {}) };
        const settings = settingsFor(values, { simulator: true });
        const fake = fw.desktop.startFakeDesktop(options.desktop);
        const session = fake.session();
        const run = settings.run;
        fw.fixtures.registerSampleProject(fake, run);
        const guard = new fw.core.LogonGuard({ env: settings.env });
        const logon = new fw.fixtures.LogonHelper({ guard, credentials: new fw.fixtures.CredentialSource(settings.env, fake), environment: settings.environmentName, defaultProfiles: { smc: 'Dev Metadata Server', eg: 'Dev SAS Server' } });
        const scenario = new fw.fixtures.DesktopScenario();
        const vars = new placeholders.ScenarioVariables(reader(values));
        vars.set('namespace', run.namespacePrefix);
        const steps = recordSteps();
        const lazy = {};
        const fixtures = () => ({
          desktopScenario: scenario, logon, desktopSettings: settings, runContext: run, vars,
          get smc() { return lazy.smc; },
          get eg() { return lazy.eg; },
          get egCom() { return lazy.egCom; },
          get smcLoggedOn() { return lazy.smc.app; },
          get egLoggedOn() { return lazy.eg.app; },
        });
        return {
          fake, session, run, settings, scenario, vars, logon, guard, dir, steps,
          project: fw.fixtures.sampleProjectPath(run),
          program: (name) => fw.fixtures.sampleProgramName(run, name),
          async openSmc(loggedOn = true) { lazy.smc = await fw.desktop.SasManagementConsole.launch(session, { path: fw.desktop.FAKE_SMC_PATH }); if (loggedOn) await logon.smc(lazy.smc); return lazy.smc; },
          async openEg(loggedOn = true) { lazy.eg = await fw.desktop.SasEnterpriseGuideUi.launch(session, { path: fw.desktop.FAKE_EG_PATH }); if (loggedOn) await logon.eg(lazy.eg); return lazy.eg; },
          async openEgCom() { lazy.egCom = await fw.desktop.SasEnterpriseGuide.connect(session, {}); return lazy.egCom; },
          async step(keywordAndPattern, ...args) {
            const found = steps.filter((s) => `${s.keyword} ${s.pattern}` === keywordAndPattern);
            if (found.length !== 1) throw new Error(`${found.length} steps are registered as "${keywordAndPattern}"`);
            await found[0].implementation(fixtures(), ...args);
          },
        };
      }
      const failure = async (run) => {
        const error = await run().then(() => undefined, (e) => e);
        if (error === undefined) throw new Error('the step was expected to fail but passed');
        return error instanceof Error ? error.message : String(error);
      };
      const TYPE_FROM_SETTING = 'When I enter the secret {string} in the field named {string}';

      test('secrets: a CI job credential is never typed into a program, and the refusal names the setting, not a value', async () => {
      const secret = ['Zx9', randomUUID()].join('-');
      const rig = await stepRig({ values: { CI_JOB_TOKEN: secret } });
      await rig.openEg(false);
      await rig.step('Given SAS Enterprise Guide is open');
      const message = await failure(() => rig.step(TYPE_FROM_SETTING, 'CI_JOB_TOKEN', 'Password:'));
      expect(message).toContain('CI_JOB_TOKEN');
      expect(message).not.toContain(secret);
      });

      """
    When I run the nested specs
    Then the nested test "secrets: a CI job credential is never typed into a program, and the refusal names the setting, not a value" passed

  Scenario: secrets: readsSecret recognises the env placeholder of a secret-looking setting only
    Given a new nested run
    And a nested spec "steps.spec.js":
      """
      const { test, expect } = require(__PW__);
      const { randomUUID } = require('node:crypto');
      const fs = require('node:fs');
      const os = require('node:os');
      const path = require('node:path');
      const fw = require(__FRAMEWORK__);
      const { ConfigReader, placeholders, logger } = require(__UTILS__);
      const Transport = require(path.join(__ROOT__, 'node_modules', 'winston-transport'));
      const RUN_ID = '261023120000abcd';
      const ENVIRONMENTS_FILE = path.join(__ROOT__, 'tests', 'fixtures', 'environments.json');
      const tempDir = (prefix = 'sas-steps-') => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), prefix)));
      const reader = (values = {}) => new ConfigReader({ ENV: 'qa', SAS_ENVIRONMENTS_FILE: ENVIRONMENTS_FILE, ...values });
      const settingsFor = (values = {}, options = {}) => fw.fixtures.resolveSettings({ env: reader(values), runId: RUN_ID, ...options });
      async function captureLogs(run, level = 'debug') {
        const lines = [];
        class Capture extends Transport {
          log(info, callback) { lines.push(JSON.stringify(info)); callback(); }
        }
        const capture = new Capture();
        const previous = logger.level;
        logger.level = level;
        logger.add(capture);
        try { return { result: await run(), lines }; }
        catch (error) { return { result: undefined, error, lines }; }
        finally { logger.remove(capture); logger.level = previous; }
      }
      let savedEnv = {};
      test.beforeEach(() => {
        savedEnv = {};
        for (const key of Object.keys(process.env)) if (key.startsWith('SAS_')) { savedEnv[key] = process.env[key]; delete process.env[key]; }
        fw.core.clearRegisteredSecrets();
      });
      test.afterEach(() => {
        for (const key of Object.keys(process.env)) if (key.startsWith('SAS_') && !(key in savedEnv)) delete process.env[key];
        for (const [key, value] of Object.entries(savedEnv)) if (value !== undefined) process.env[key] = value;
        fw.core.clearRegisteredSecrets();
      });
      function recordSteps() {
        const steps = [];
        const make = (keyword) => (pattern, implementation) => void steps.push({ keyword, pattern: String(pattern), implementation });
        fw.registerDesktopSteps({ Given: make('Given'), When: make('When'), Then: make('Then') });
        return steps;
      }
      function stepRig(options = {}) {
        fw.desktop.clearRejectedLogons();
        const dir = tempDir();
        const values = { SAS_STATE_DIR: dir, SAS_EVIDENCE_DIR: dir, SAS_ASSERT_TIMEOUT_MS: '400', ...(options.values ?? {}) };
        const settings = settingsFor(values, { simulator: true });
        const fake = fw.desktop.startFakeDesktop(options.desktop);
        const session = fake.session();
        const run = settings.run;
        fw.fixtures.registerSampleProject(fake, run);
        const guard = new fw.core.LogonGuard({ env: settings.env });
        const logon = new fw.fixtures.LogonHelper({ guard, credentials: new fw.fixtures.CredentialSource(settings.env, fake), environment: settings.environmentName, defaultProfiles: { smc: 'Dev Metadata Server', eg: 'Dev SAS Server' } });
        const scenario = new fw.fixtures.DesktopScenario();
        const vars = new placeholders.ScenarioVariables(reader(values));
        vars.set('namespace', run.namespacePrefix);
        const steps = recordSteps();
        const lazy = {};
        const fixtures = () => ({
          desktopScenario: scenario, logon, desktopSettings: settings, runContext: run, vars,
          get smc() { return lazy.smc; },
          get eg() { return lazy.eg; },
          get egCom() { return lazy.egCom; },
          get smcLoggedOn() { return lazy.smc.app; },
          get egLoggedOn() { return lazy.eg.app; },
        });
        return {
          fake, session, run, settings, scenario, vars, logon, guard, dir, steps,
          project: fw.fixtures.sampleProjectPath(run),
          program: (name) => fw.fixtures.sampleProgramName(run, name),
          async openSmc(loggedOn = true) { lazy.smc = await fw.desktop.SasManagementConsole.launch(session, { path: fw.desktop.FAKE_SMC_PATH }); if (loggedOn) await logon.smc(lazy.smc); return lazy.smc; },
          async openEg(loggedOn = true) { lazy.eg = await fw.desktop.SasEnterpriseGuideUi.launch(session, { path: fw.desktop.FAKE_EG_PATH }); if (loggedOn) await logon.eg(lazy.eg); return lazy.eg; },
          async openEgCom() { lazy.egCom = await fw.desktop.SasEnterpriseGuide.connect(session, {}); return lazy.egCom; },
          async step(keywordAndPattern, ...args) {
            const found = steps.filter((s) => `${s.keyword} ${s.pattern}` === keywordAndPattern);
            if (found.length !== 1) throw new Error(`${found.length} steps are registered as "${keywordAndPattern}"`);
            await found[0].implementation(fixtures(), ...args);
          },
        };
      }
      const failure = async (run) => {
        const error = await run().then(() => undefined, (e) => e);
        if (error === undefined) throw new Error('the step was expected to fail but passed');
        return error instanceof Error ? error.message : String(error);
      };
      const TYPE_FROM_SETTING = 'When I enter the secret {string} in the field named {string}';

      test('secrets: readsSecret recognises the env placeholder of a secret-looking setting only', async () => {
      expect(fw.bdd.readsSecret('{{env:SAS_PASSWORD}}')).toBe(true);
      expect(fw.bdd.readsSecret('x {{ env:SAS_EG_PASSWORD|fallback }} y')).toBe(true);
      expect(fw.bdd.readsSecret('{{env:SAS_API_TOKEN}}')).toBe(true);
      expect(fw.bdd.readsSecret('{{env:SAS_SMC_PROFILE}}')).toBe(false);
      expect(fw.bdd.readsSecret('{{random:alnum(6)}} plain')).toBe(false);
      });

      """
    When I run the nested specs
    Then the nested test "secrets: readsSecret recognises the env placeholder of a secret-looking setting only" passed

  # ---- logon steps ----

  Scenario: logon: a wrong password is rejected once, the same logon is then refused by the guard, and the right one still works
    Given a new nested run
    And a nested spec "steps.spec.js":
      """
      const { test, expect } = require(__PW__);
      const { randomUUID } = require('node:crypto');
      const fs = require('node:fs');
      const os = require('node:os');
      const path = require('node:path');
      const fw = require(__FRAMEWORK__);
      const { ConfigReader, placeholders, logger } = require(__UTILS__);
      const Transport = require(path.join(__ROOT__, 'node_modules', 'winston-transport'));
      const RUN_ID = '261023120000abcd';
      const ENVIRONMENTS_FILE = path.join(__ROOT__, 'tests', 'fixtures', 'environments.json');
      const tempDir = (prefix = 'sas-steps-') => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), prefix)));
      const reader = (values = {}) => new ConfigReader({ ENV: 'qa', SAS_ENVIRONMENTS_FILE: ENVIRONMENTS_FILE, ...values });
      const settingsFor = (values = {}, options = {}) => fw.fixtures.resolveSettings({ env: reader(values), runId: RUN_ID, ...options });
      async function captureLogs(run, level = 'debug') {
        const lines = [];
        class Capture extends Transport {
          log(info, callback) { lines.push(JSON.stringify(info)); callback(); }
        }
        const capture = new Capture();
        const previous = logger.level;
        logger.level = level;
        logger.add(capture);
        try { return { result: await run(), lines }; }
        catch (error) { return { result: undefined, error, lines }; }
        finally { logger.remove(capture); logger.level = previous; }
      }
      let savedEnv = {};
      test.beforeEach(() => {
        savedEnv = {};
        for (const key of Object.keys(process.env)) if (key.startsWith('SAS_')) { savedEnv[key] = process.env[key]; delete process.env[key]; }
        fw.core.clearRegisteredSecrets();
      });
      test.afterEach(() => {
        for (const key of Object.keys(process.env)) if (key.startsWith('SAS_') && !(key in savedEnv)) delete process.env[key];
        for (const [key, value] of Object.entries(savedEnv)) if (value !== undefined) process.env[key] = value;
        fw.core.clearRegisteredSecrets();
      });
      function recordSteps() {
        const steps = [];
        const make = (keyword) => (pattern, implementation) => void steps.push({ keyword, pattern: String(pattern), implementation });
        fw.registerDesktopSteps({ Given: make('Given'), When: make('When'), Then: make('Then') });
        return steps;
      }
      function stepRig(options = {}) {
        fw.desktop.clearRejectedLogons();
        const dir = tempDir();
        const values = { SAS_STATE_DIR: dir, SAS_EVIDENCE_DIR: dir, SAS_ASSERT_TIMEOUT_MS: '400', ...(options.values ?? {}) };
        const settings = settingsFor(values, { simulator: true });
        const fake = fw.desktop.startFakeDesktop(options.desktop);
        const session = fake.session();
        const run = settings.run;
        fw.fixtures.registerSampleProject(fake, run);
        const guard = new fw.core.LogonGuard({ env: settings.env });
        const logon = new fw.fixtures.LogonHelper({ guard, credentials: new fw.fixtures.CredentialSource(settings.env, fake), environment: settings.environmentName, defaultProfiles: { smc: 'Dev Metadata Server', eg: 'Dev SAS Server' } });
        const scenario = new fw.fixtures.DesktopScenario();
        const vars = new placeholders.ScenarioVariables(reader(values));
        vars.set('namespace', run.namespacePrefix);
        const steps = recordSteps();
        const lazy = {};
        const fixtures = () => ({
          desktopScenario: scenario, logon, desktopSettings: settings, runContext: run, vars,
          get smc() { return lazy.smc; },
          get eg() { return lazy.eg; },
          get egCom() { return lazy.egCom; },
          get smcLoggedOn() { return lazy.smc.app; },
          get egLoggedOn() { return lazy.eg.app; },
        });
        return {
          fake, session, run, settings, scenario, vars, logon, guard, dir, steps,
          project: fw.fixtures.sampleProjectPath(run),
          program: (name) => fw.fixtures.sampleProgramName(run, name),
          async openSmc(loggedOn = true) { lazy.smc = await fw.desktop.SasManagementConsole.launch(session, { path: fw.desktop.FAKE_SMC_PATH }); if (loggedOn) await logon.smc(lazy.smc); return lazy.smc; },
          async openEg(loggedOn = true) { lazy.eg = await fw.desktop.SasEnterpriseGuideUi.launch(session, { path: fw.desktop.FAKE_EG_PATH }); if (loggedOn) await logon.eg(lazy.eg); return lazy.eg; },
          async openEgCom() { lazy.egCom = await fw.desktop.SasEnterpriseGuide.connect(session, {}); return lazy.egCom; },
          async step(keywordAndPattern, ...args) {
            const found = steps.filter((s) => `${s.keyword} ${s.pattern}` === keywordAndPattern);
            if (found.length !== 1) throw new Error(`${found.length} steps are registered as "${keywordAndPattern}"`);
            await found[0].implementation(fixtures(), ...args);
          },
        };
      }
      const failure = async (run) => {
        const error = await run().then(() => undefined, (e) => e);
        if (error === undefined) throw new Error('the step was expected to fail but passed');
        return error instanceof Error ? error.message : String(error);
      };
      const TYPE_FROM_SETTING = 'When I enter the secret {string} in the field named {string}';

      test('logon: a wrong password is rejected once, the same logon is then refused by the guard, and the right one still works', async () => {
      const rig = await stepRig();
      await rig.openSmc(false);
      await rig.step('Given SAS Management Console is open');
      expect(await failure(() => rig.step('Then the logon is rejected'))).toContain('no logon was attempted');
      await rig.step('When I try to log on to SAS Management Console with a wrong password');
      await rig.step('Then the logon is rejected');
      expect(rig.fake.smc.attempts).toHaveLength(1);
      await rig.step('Then the same logon is not attempted again');
      expect(rig.fake.smc.attempts).toHaveLength(1);
      });

      """
    When I run the nested specs
    Then the nested test "logon: a wrong password is rejected once, the same logon is then refused by the guard, and the right one still works" passed

  Scenario: logon: the logon-is-rejected step fails when the logon worked
    Given a new nested run
    And a nested spec "steps.spec.js":
      """
      const { test, expect } = require(__PW__);
      const { randomUUID } = require('node:crypto');
      const fs = require('node:fs');
      const os = require('node:os');
      const path = require('node:path');
      const fw = require(__FRAMEWORK__);
      const { ConfigReader, placeholders, logger } = require(__UTILS__);
      const Transport = require(path.join(__ROOT__, 'node_modules', 'winston-transport'));
      const RUN_ID = '261023120000abcd';
      const ENVIRONMENTS_FILE = path.join(__ROOT__, 'tests', 'fixtures', 'environments.json');
      const tempDir = (prefix = 'sas-steps-') => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), prefix)));
      const reader = (values = {}) => new ConfigReader({ ENV: 'qa', SAS_ENVIRONMENTS_FILE: ENVIRONMENTS_FILE, ...values });
      const settingsFor = (values = {}, options = {}) => fw.fixtures.resolveSettings({ env: reader(values), runId: RUN_ID, ...options });
      async function captureLogs(run, level = 'debug') {
        const lines = [];
        class Capture extends Transport {
          log(info, callback) { lines.push(JSON.stringify(info)); callback(); }
        }
        const capture = new Capture();
        const previous = logger.level;
        logger.level = level;
        logger.add(capture);
        try { return { result: await run(), lines }; }
        catch (error) { return { result: undefined, error, lines }; }
        finally { logger.remove(capture); logger.level = previous; }
      }
      let savedEnv = {};
      test.beforeEach(() => {
        savedEnv = {};
        for (const key of Object.keys(process.env)) if (key.startsWith('SAS_')) { savedEnv[key] = process.env[key]; delete process.env[key]; }
        fw.core.clearRegisteredSecrets();
      });
      test.afterEach(() => {
        for (const key of Object.keys(process.env)) if (key.startsWith('SAS_') && !(key in savedEnv)) delete process.env[key];
        for (const [key, value] of Object.entries(savedEnv)) if (value !== undefined) process.env[key] = value;
        fw.core.clearRegisteredSecrets();
      });
      function recordSteps() {
        const steps = [];
        const make = (keyword) => (pattern, implementation) => void steps.push({ keyword, pattern: String(pattern), implementation });
        fw.registerDesktopSteps({ Given: make('Given'), When: make('When'), Then: make('Then') });
        return steps;
      }
      function stepRig(options = {}) {
        fw.desktop.clearRejectedLogons();
        const dir = tempDir();
        const values = { SAS_STATE_DIR: dir, SAS_EVIDENCE_DIR: dir, SAS_ASSERT_TIMEOUT_MS: '400', ...(options.values ?? {}) };
        const settings = settingsFor(values, { simulator: true });
        const fake = fw.desktop.startFakeDesktop(options.desktop);
        const session = fake.session();
        const run = settings.run;
        fw.fixtures.registerSampleProject(fake, run);
        const guard = new fw.core.LogonGuard({ env: settings.env });
        const logon = new fw.fixtures.LogonHelper({ guard, credentials: new fw.fixtures.CredentialSource(settings.env, fake), environment: settings.environmentName, defaultProfiles: { smc: 'Dev Metadata Server', eg: 'Dev SAS Server' } });
        const scenario = new fw.fixtures.DesktopScenario();
        const vars = new placeholders.ScenarioVariables(reader(values));
        vars.set('namespace', run.namespacePrefix);
        const steps = recordSteps();
        const lazy = {};
        const fixtures = () => ({
          desktopScenario: scenario, logon, desktopSettings: settings, runContext: run, vars,
          get smc() { return lazy.smc; },
          get eg() { return lazy.eg; },
          get egCom() { return lazy.egCom; },
          get smcLoggedOn() { return lazy.smc.app; },
          get egLoggedOn() { return lazy.eg.app; },
        });
        return {
          fake, session, run, settings, scenario, vars, logon, guard, dir, steps,
          project: fw.fixtures.sampleProjectPath(run),
          program: (name) => fw.fixtures.sampleProgramName(run, name),
          async openSmc(loggedOn = true) { lazy.smc = await fw.desktop.SasManagementConsole.launch(session, { path: fw.desktop.FAKE_SMC_PATH }); if (loggedOn) await logon.smc(lazy.smc); return lazy.smc; },
          async openEg(loggedOn = true) { lazy.eg = await fw.desktop.SasEnterpriseGuideUi.launch(session, { path: fw.desktop.FAKE_EG_PATH }); if (loggedOn) await logon.eg(lazy.eg); return lazy.eg; },
          async openEgCom() { lazy.egCom = await fw.desktop.SasEnterpriseGuide.connect(session, {}); return lazy.egCom; },
          async step(keywordAndPattern, ...args) {
            const found = steps.filter((s) => `${s.keyword} ${s.pattern}` === keywordAndPattern);
            if (found.length !== 1) throw new Error(`${found.length} steps are registered as "${keywordAndPattern}"`);
            await found[0].implementation(fixtures(), ...args);
          },
        };
      }
      const failure = async (run) => {
        const error = await run().then(() => undefined, (e) => e);
        if (error === undefined) throw new Error('the step was expected to fail but passed');
        return error instanceof Error ? error.message : String(error);
      };
      const TYPE_FROM_SETTING = 'When I enter the secret {string} in the field named {string}';

      test('logon: the logon-is-rejected step fails when the logon worked', async () => {
      const rig = await stepRig({ desktop: { smc: { accounts: [{ user: 'sasdemo', password: ['anything', randomUUID()].join('-') }] } } });
      await rig.openSmc(false);
      await rig.step('Given SAS Management Console is open');
      rig.scenario.logon = { error: undefined };
      expect(await failure(() => rig.step('Then the logon is rejected'))).toContain('expected to be rejected');
      });

      """
    When I run the nested specs
    Then the nested test "logon: the logon-is-rejected step fails when the logon worked" passed

  Scenario: logon: I log on to ... logs on with the configured login
    Given a new nested run
    And a nested spec "steps.spec.js":
      """
      const { test, expect } = require(__PW__);
      const { randomUUID } = require('node:crypto');
      const fs = require('node:fs');
      const os = require('node:os');
      const path = require('node:path');
      const fw = require(__FRAMEWORK__);
      const { ConfigReader, placeholders, logger } = require(__UTILS__);
      const Transport = require(path.join(__ROOT__, 'node_modules', 'winston-transport'));
      const RUN_ID = '261023120000abcd';
      const ENVIRONMENTS_FILE = path.join(__ROOT__, 'tests', 'fixtures', 'environments.json');
      const tempDir = (prefix = 'sas-steps-') => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), prefix)));
      const reader = (values = {}) => new ConfigReader({ ENV: 'qa', SAS_ENVIRONMENTS_FILE: ENVIRONMENTS_FILE, ...values });
      const settingsFor = (values = {}, options = {}) => fw.fixtures.resolveSettings({ env: reader(values), runId: RUN_ID, ...options });
      async function captureLogs(run, level = 'debug') {
        const lines = [];
        class Capture extends Transport {
          log(info, callback) { lines.push(JSON.stringify(info)); callback(); }
        }
        const capture = new Capture();
        const previous = logger.level;
        logger.level = level;
        logger.add(capture);
        try { return { result: await run(), lines }; }
        catch (error) { return { result: undefined, error, lines }; }
        finally { logger.remove(capture); logger.level = previous; }
      }
      let savedEnv = {};
      test.beforeEach(() => {
        savedEnv = {};
        for (const key of Object.keys(process.env)) if (key.startsWith('SAS_')) { savedEnv[key] = process.env[key]; delete process.env[key]; }
        fw.core.clearRegisteredSecrets();
      });
      test.afterEach(() => {
        for (const key of Object.keys(process.env)) if (key.startsWith('SAS_') && !(key in savedEnv)) delete process.env[key];
        for (const [key, value] of Object.entries(savedEnv)) if (value !== undefined) process.env[key] = value;
        fw.core.clearRegisteredSecrets();
      });
      function recordSteps() {
        const steps = [];
        const make = (keyword) => (pattern, implementation) => void steps.push({ keyword, pattern: String(pattern), implementation });
        fw.registerDesktopSteps({ Given: make('Given'), When: make('When'), Then: make('Then') });
        return steps;
      }
      function stepRig(options = {}) {
        fw.desktop.clearRejectedLogons();
        const dir = tempDir();
        const values = { SAS_STATE_DIR: dir, SAS_EVIDENCE_DIR: dir, SAS_ASSERT_TIMEOUT_MS: '400', ...(options.values ?? {}) };
        const settings = settingsFor(values, { simulator: true });
        const fake = fw.desktop.startFakeDesktop(options.desktop);
        const session = fake.session();
        const run = settings.run;
        fw.fixtures.registerSampleProject(fake, run);
        const guard = new fw.core.LogonGuard({ env: settings.env });
        const logon = new fw.fixtures.LogonHelper({ guard, credentials: new fw.fixtures.CredentialSource(settings.env, fake), environment: settings.environmentName, defaultProfiles: { smc: 'Dev Metadata Server', eg: 'Dev SAS Server' } });
        const scenario = new fw.fixtures.DesktopScenario();
        const vars = new placeholders.ScenarioVariables(reader(values));
        vars.set('namespace', run.namespacePrefix);
        const steps = recordSteps();
        const lazy = {};
        const fixtures = () => ({
          desktopScenario: scenario, logon, desktopSettings: settings, runContext: run, vars,
          get smc() { return lazy.smc; },
          get eg() { return lazy.eg; },
          get egCom() { return lazy.egCom; },
          get smcLoggedOn() { return lazy.smc.app; },
          get egLoggedOn() { return lazy.eg.app; },
        });
        return {
          fake, session, run, settings, scenario, vars, logon, guard, dir, steps,
          project: fw.fixtures.sampleProjectPath(run),
          program: (name) => fw.fixtures.sampleProgramName(run, name),
          async openSmc(loggedOn = true) { lazy.smc = await fw.desktop.SasManagementConsole.launch(session, { path: fw.desktop.FAKE_SMC_PATH }); if (loggedOn) await logon.smc(lazy.smc); return lazy.smc; },
          async openEg(loggedOn = true) { lazy.eg = await fw.desktop.SasEnterpriseGuideUi.launch(session, { path: fw.desktop.FAKE_EG_PATH }); if (loggedOn) await logon.eg(lazy.eg); return lazy.eg; },
          async openEgCom() { lazy.egCom = await fw.desktop.SasEnterpriseGuide.connect(session, {}); return lazy.egCom; },
          async step(keywordAndPattern, ...args) {
            const found = steps.filter((s) => `${s.keyword} ${s.pattern}` === keywordAndPattern);
            if (found.length !== 1) throw new Error(`${found.length} steps are registered as "${keywordAndPattern}"`);
            await found[0].implementation(fixtures(), ...args);
          },
        };
      }
      const failure = async (run) => {
        const error = await run().then(() => undefined, (e) => e);
        if (error === undefined) throw new Error('the step was expected to fail but passed');
        return error instanceof Error ? error.message : String(error);
      };
      const TYPE_FROM_SETTING = 'When I enter the secret {string} in the field named {string}';

      test('logon: I log on to ... logs on with the configured login', async () => {
      const rig = await stepRig();
      await rig.openSmc(false);
      await rig.step('When I log on to SAS Management Console');
      expect(rig.fake.smc.attempts).toEqual([{ user: 'sasdemo', accepted: true }]);
      await rig.openEg(false);
      await rig.step('When I log on to SAS Enterprise Guide');
      expect(rig.fake.eg.attempts).toEqual([{ user: 'sasdemo', accepted: true }]);
      });

      """
    When I run the nested specs
    Then the nested test "logon: I log on to ... logs on with the configured login" passed
