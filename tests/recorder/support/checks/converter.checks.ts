import { expect } from '@playwright/test';
import { createCheckTest } from './registry';

const test = createCheckTest('converter');
import { convertRecording, hasAssertion, NO_ASSERTION_TODO, type ConvertOptions } from '../../../../src/recorder';
import { ev, rec, step, target } from '../recordings';

// The converter's output is a FEATURE now (it was a spec): these are the old converter.spec.ts checks, re-expressed against the
// generated feature text - same recordings, same options, and the step vocabulary's words instead of spec code. Where the old
// shape had no feature equivalent (CONSTANTS / LOCATORS / page objects), the check says what the feature does instead.

const MAIN = 'SAS Enterprise Guide';
const main = (...path: Parameters<typeof target>[1][]) => target(MAIN, ...path);
const logonWindow = 'SAS Logon';
const user = target(logonWindow, step.edit('User ID:', { automationId: 'userIdField' }));
const pass = target(logonWindow, step.edit('Password:', { automationId: 'passwordField' }));
const logonOk = target(logonWindow, step.button('OK'));
const run = main(step.button('Run', { automationId: 'RunButton' }));

const typedSecret = 'hunter2-Zq9!';
const convert = (events: Parameters<typeof rec>[0], options: ConvertOptions = {}, app = 'eg') => convertRecording(rec(events, app), { expectText: ['Done'], ...options });
const stepsOf = (feature: string) => feature.split('\n').map((l) => l.trim()).filter((l) => /^(Given|When|Then)/.test(l));
const todosOf = (feature: string) => feature.split('\n').map((l) => l.trim()).filter((l) => l.startsWith('# TODO(converter)'));

test.describe('the shape of a generated feature (the default)', () => {
  const result = convert([ev.opened(MAIN), ev.text(user, 'sasdemo'), ev.click(run), ev.click(main(step.button('Stop')))], { sourceName: 'recordings/x.sasrec.json' });
  const { feature } = result;

  test('starts with the header comments, then the tag, the Feature and the scenario - values and controls are written where they are used', () => {
    const at = (text: string) => feature.indexOf(text);
    expect(at('# Converted from recordings/x.sasrec.json by sas-desktop-to-playwright.')).toBe(0);
    expect(at('@sas-desktop')).toBeGreaterThan(0);
    expect(at('Feature: Recorded: x')).toBeGreaterThan(at('@sas-desktop'));
    expect(at('Scenario: Recorded x')).toBeGreaterThan(at('Feature: Recorded: x'));
    expect(feature).not.toContain('CONSTANTS');
    expect(feature).not.toContain('LOCATORS');
    expect(feature).not.toContain('import');
    expect(stepsOf(feature).join('\n')).toContain('When I enter "{{env:SAS_USER}}" in the field named "User ID:"');
  });

  test('every window is switched to once, in the order the steps use it; steps are numbered after the events they came from', () => {
    expect(result.windows).toEqual(['SAS Logon', 'SAS Enterprise Guide']);
    expect(feature).toContain('# event 3\n    When I click the button named "Run"');
    expect(stepsOf(feature).filter((l) => l.includes('I switch to the window "SAS Logon"'))).toHaveLength(1);
    expect(stepsOf(feature).filter((l) => l.includes('I switch back to the main window'))).toHaveLength(1);
  });

  test('the header names the recording, what it reads, the session, and that nothing waits', () => {
    expect(feature).toContain('# Converted from recordings/x.sasrec.json by sas-desktop-to-playwright.');
    expect(feature).toContain('# Review before committing:');
    expect(feature).toMatch(/# {2}- reads SAS_USER from the environment/);
    expect(feature).toContain('#  - no waits are needed: every step waits for its control to exist and for the program to go idle');
    expect(feature).toContain('#  - session: egLoggedOn (the recording has no logon)');
  });

  test('the feature is tagged and titled after the recording (or --name)', () => {
    expect(feature).toContain('@sas-desktop\nFeature: Recorded: x');
    const named = convert([ev.click(run)], { tag: '@nightly', name: 'My flow' }).feature;
    expect(named).toContain('@nightly');
    expect(named).toContain('Feature: Recorded: My flow');
    expect(named).toContain('Scenario: Recorded My flow');
  });

  test('the old import options change nothing: a feature has no imports in any shape', () => {
    const plain = convert([ev.click(run)]).feature;
    expect(convert([ev.click(run)], { desktopImport: '../../src/desktop', testImport: './support/sasTest' }).feature).toBe(plain);
    expect(convert([ev.click(run)], { inline: true }).feature).toBe(plain);
    expect(convert([ev.click(run)], { pageObjects: true }).feature).toBe(plain);
    expect(plain).not.toContain('import');
  });

  test('no sleeps, in any shape', () => {
    for (const options of [{}, { inline: true }, { pageObjects: true }, { data: true }]) {
      const out = convert([ev.text(user, 'x'), ev.click(run)], options);
      expect(out.feature).not.toMatch(/waitForTimeout|setTimeout|sleep\(|Thread|networkidle/i);
    }
  });
});

test.describe('values and secrets', () => {
  test('typed values are written in the steps, as they were typed; the same control can be typed into again', () => {
    const { feature } = convert([ev.text(main(step.edit('Name:')), 'alpha'), ev.text(main(step.edit('Name:')), 'alpha'), ev.text(main(step.edit('Name:')), 'beta')]);
    expect(stepsOf(feature).filter((l) => l.includes('I enter "alpha" in the field named "Name:"'))).toHaveLength(2);
    expect(stepsOf(feature).filter((l) => l.includes('I enter "beta" in the field named "Name:"'))).toHaveLength(1);
    expect(feature).toContain('Then the control named "Done" is shown');
  });

  test('an empty value is written as an empty string', () => {
    const { feature } = convert([ev.text(main(step.edit('Name:')), '')]);
    expect(feature).toContain('When I enter "" in the field named "Name:"');
  });

  test('a SECRET is read from the environment by its kind and is never written, in any shape', () => {
    for (const [kind, variable] of [['password', 'SAS_PASSWORD'], ['pin', 'SAS_PIN'], ['otp', 'SAS_OTP'], ['token', 'SAS_TOKEN'], ['secret', 'SAS_SECRET'], ['key', 'SAS_API_KEY']] as const) {
      for (const options of [{}, { inline: true }, { pageObjects: true }, { pageObjects: true, data: true }]) {
        const result = convert([ev.secret(main(step.edit('Field')), 'blur', kind)], options);
        expect(result.feature, `${kind} ${JSON.stringify(options)}`).toContain(`When I enter the secret "${variable}" in the field named "Field"`);
        expect(result.envVars).toEqual([variable]);
        expect(result.feature).not.toContain(typedSecret);
        expect(JSON.stringify(result.data ?? {})).not.toContain('Field');
      }
    }
    const { feature } = convert([ev.secret(pass, 'enter')]);
    expect(feature).toContain('When I enter the secret "SAS_PASSWORD" in the field named "Password:"');
    expect(feature).toContain('When I press the keys "{ENTER}"');
  });

  test('a secret entry the bridge did not label gets the kind its field name says, and password when nothing says', () => {
    expect(convert([ev.secret(main(step.edit('Your PIN')))]).envVars).toEqual(['SAS_PIN']);
    expect(convert([ev.secret(main(step.edit('Whatever')))]).envVars).toEqual(['SAS_PASSWORD']);
  });

  test('no environment, no env: a feature that reads nothing names no variable', () => {
    const { feature, envVars } = convert([ev.click(run)]);
    expect(envVars).toEqual([]);
    expect(feature).not.toContain('{{env:');
    expect(feature).not.toContain('reads ');
  });

  test('the user ID in a logon window is read from SAS_USER (nothing personal is stored); another "User ID:" field is a plain value', () => {
    const { feature, envVars } = convert([ev.opened(logonWindow), ev.text(user, 'ajoshi')]);
    expect(envVars).toEqual(['SAS_USER']);
    expect(feature).not.toContain('ajoshi');
    expect(feature).toContain('When I enter "{{env:SAS_USER}}" in the field named "User ID:"');
    expect(convert([ev.text(main(step.edit('User ID:')), 'plain')]).feature).toContain('When I enter "plain" in the field named "User ID:"');
  });

  test('the profile chosen in a profile dialog is read from the program\'s profile variable; for an unknown program it is a plain value', () => {
    const list = target('Select Profile', step.list('Profiles'));
    expect(convert([ev.select(list, 'Dev SAS Server')], {}, 'eg')).toMatchObject({ envVars: ['SAS_EG_PROFILE'] });
    expect(convert([ev.select(list, 'Dev Metadata Server')], {}, 'smc')).toMatchObject({ envVars: ['SAS_SMC_PROFILE'] });
    const unknown = convert([ev.select(list, 'Dev')], {}, 'Other Program');
    expect(unknown.envVars).toEqual([]);
    expect(unknown.feature).toContain('When I select the item named "Dev"');
    expect(convert([ev.select(list, 'Dev SAS Server')], {}, 'eg').feature).not.toContain('Dev SAS Server');
    expect(convert([ev.select(list, 'Dev SAS Server')], {}, 'eg').feature).toContain('When I select the item named "{{env:SAS_EG_PROFILE}}"');
  });

  test('strings with quotes, backslashes and line breaks are escaped so they cannot break the generated feature', () => {
    const { feature } = convert([ev.text(main(step.edit('Path:')), "C:\\temp\\it's\nnext")]);
    // Backslashes stay single: the Cucumber {string} type passes them through, so doubling them would
    // hand the step a path that names no real file. Only quotes and line breaks are escaped.
    expect(feature).toContain('When I enter "C:\\temp\\it\'s\\nnext" in the field named "Path:"');
  });
});

test.describe('the session', () => {
  const logonEvents = [ev.opened('Select Profile'), ev.select(target('Select Profile', step.list('Profiles')), 'Dev'), ev.opened(logonWindow), ev.secret(pass), ev.click(logonOk)];

  test('auto: a recording without a logon starts logged on, one with a logon dialog or a typed password starts launched and not logged on', () => {
    expect(convert([ev.click(run)]).fixtureName).toBe('egLoggedOn');
    expect(convert([ev.click(run)], {}, 'smc').fixtureName).toBe('smcLoggedOn');
    expect(convert(logonEvents).fixtureName).toBe('egApp');
    expect(convert([ev.opened(logonWindow), ev.click(logonOk)]).fixtureName).toBe('egApp'); // the dialog alone
    expect(convert([ev.secret(pass), ev.click(run)]).fixtureName).toBe('egApp'); // the password alone
    expect(convert([ev.secret(main(step.edit('New PIN'))), ev.click(run)]).fixtureName).toBe('egLoggedOn'); // a PIN changed inside the program is not a logon
    expect(convert([ev.dialog('SAS Logon', 'OK')]).logon).toBe(true);
    expect(convert(logonEvents, {}, 'smc').fixtureName).toBe('smcApp');
    expect(convert([ev.click(run)]).feature).toContain('Given SAS Enterprise Guide is open and I am logged on');
    expect(convert(logonEvents).feature).toContain('Given SAS Enterprise Guide is open\n');
  });

  test('a recording that logs on says the logon runs once and is never retried: a rejected password is never sent twice', () => {
    const { feature, logon } = convert(logonEvents);
    expect(logon).toBe(true);
    expect(feature).toContain('the recorded logon steps run once - never retry a logon with a rejected password, it can lock the account');
    expect(convert([ev.click(run)]).feature).not.toContain('never retry');
  });

  test('--fixture overrides; a wrong choice is a TODO, a harmless one a note', () => {
    expect(convert([ev.click(run)], { fixture: 'app' }).fixtureName).toBe('egApp');
    expect(convert([ev.click(run)], { fixture: 'app' }).warnings).toContainEqual(expect.objectContaining({ severity: 'info', message: expect.stringMatching(/no logon.*not logged on/) }));
    const wrong = convert(logonEvents, { fixture: 'loggedOn' });
    expect(wrong.fixtureName).toBe('egLoggedOn');
    expect(wrong.warnings).toContainEqual(expect.objectContaining({ severity: 'todo', message: expect.stringMatching(/logs on itself/) }));
    expect(wrong.todos).toBe(1);
  });

  test('a program the framework has no session for is a TODO that names what the feature asks for', () => {
    const result = convert([ev.click(run)], {}, 'Data Integration Studio');
    expect(result.fixtureName).toBe('dataIntegrationStudioLoggedOn');
    expect(result.todos).toBe(1);
    expect(result.warnings[0]?.message).toMatch(/no session for: the feature asks for dataIntegrationStudioApp \/ dataIntegrationStudioLoggedOn/);
    expect(result.feature).toContain('# TODO(converter): no Given step opens "Data Integration Studio"');
  });
});

test.describe('assertions (until there is one, the feature only performs the steps)', () => {
  const events = [ev.click(run)];

  test('without any: a TODO comment and a note in the header, counted as a todo', () => {
    const { feature, hasAssertion: has, todos } = convertRecording(rec(events), {});
    expect(has).toBe(false);
    expect(feature).toContain(`# ${NO_ASSERTION_TODO}`);
    expect(feature).toContain('#  - NO ASSERTION:');
    expect(feature).toContain('It carries a TODO(converter) until you add one.');
    expect(todos).toBe(1);
  });

  test('--allow-no-assertion keeps the TODO and the note but does not count it', () => {
    const { feature, todos } = convertRecording(rec(events), { allowNoAssertion: true });
    expect(feature).toContain('TODO(converter): no assertion');
    expect(feature).toContain('Add one.');
    expect(todos).toBe(0);
  });

  test('--expect-text and --expect-window write the assertion instead: no TODO', () => {
    const { feature, hasAssertion: has } = convertRecording(rec(events), { expectText: ['PROCEDURE MEANS', 'NOTE: '], expectWindow: 'Sales' });
    expect(has).toBe(true);
    expect(feature).not.toContain('TODO(converter)');
    expect(feature).toContain('Then the control named "PROCEDURE MEANS" is shown');
    expect(feature).toContain('Then the control named "NOTE: " is shown');
    expect(feature).toContain('Then a window whose title contains "Sales" is open');
    expect(hasAssertion({})).toBe(false);
    expect(hasAssertion({ expectWindow: 'x' })).toBe(true);
  });

  test('for Enterprise Guide with a project open, the expected text is looked for in the program log on the main window', () => {
    const { feature } = convert([ev.opened(MAIN), ev.key('Ctrl+O', MAIN), ev.text(target('Open', step.edit('File name:')), 'C:\\x.egp'), ev.select(main(step.list('Main Flow')), 'Summary'), ev.click(run)], { expectText: ['PROCEDURE MEANS'] });
    expect(feature).toContain('Then the log of the program "Summary" contains "PROCEDURE MEANS"');
  });

  test('a pattern that is not a regular expression is refused now, not when the feature runs', () => {
    expect(() => convertRecording(rec(events), { expectWindow: '(' })).toThrow(/regular expression/i);
  });

  test('an expect-window pattern with regular-expression constructs is a TODO, not a step that cannot match', () => {
    const result = convertRecording(rec(events), { expectWindow: '^Sales.*' });
    expect(result.feature).toContain('# TODO(converter): a window matching /^Sales.*/ must be open');
    expect(result.todos).toBe(1);
  });
});

test.describe('what the converter cannot do is a TODO(converter) that names the event', () => {
  test('a control known only by a screen position: the step is a comment, the warning is a todo, --strict will count it', () => {
    const blind = { ...main({ controlType: 'Pane' }), fallbackPoint: { x: 212, y: 340 } };
    const result = convert([ev.click(run), ev.click(blind), ev.text(blind, 'x'), ev.select(blind, 'a'), ev.toggle(blind, true), ev.expand(blind), ev.doubleClick(blind)]);
    const todos = todosOf(result.feature);
    expect(todos).toHaveLength(6);
    expect(todos[0]).toBe('# TODO(converter): click on Pane in window "SAS Enterprise Guide" - the recording only has a screen position (212, 340) in the window.');
    expect(result.feature).toContain('#   Find the control with sas-desktop-inspect');
    expect(result.todos).toBe(6);
    expect(result.warnings.filter((w) => w.severity === 'todo').map((w) => w.event)).toEqual([2, 3, 4, 5, 6, 7]);
    expect(stepsOf(result.feature).filter((l) => l.startsWith('When'))).toHaveLength(1); // the Run click; the assertion is a Then
  });

  test('a chord SendKeys cannot send, and an ambiguous control, are TODOs too', () => {
    const win = convert([ev.key('Win+R', MAIN)]);
    expect(win.feature).toContain('# TODO(converter): press Win+R - SendKeys cannot send that chord.');
    const ambiguous = convert([ev.click({ ...main(step.button('OK')), unique: { nameAndType: false } })]);
    expect(ambiguous.todos).toBe(1);
    expect(ambiguous.feature).toMatch(/event 1: .*matches more than one control/);
  });

  test('a locator that is only a class and a position has no step equivalent: a TODO that can be reviewed', () => {
    const result = convert([ev.click(main({ controlType: 'Edit', className: 'JTextField', index: 3 }))]);
    expect(result.todos).toBe(1);
    expect(result.warnings).toContainEqual(expect.objectContaining({ event: 1, severity: 'info', message: expect.stringMatching(/class and position only/) }));
    expect(result.feature).toContain('# TODO(converter): click on Edit');
    expect(result.feature).toContain('the recording only knows it by class and position');
  });
});

test.describe('each kind of step', () => {
  const list = main(step.list('Process Flow'));
  const tree = main({ controlType: 'Tree', name: 'Navigation' });
  const out = convert([
    ev.click(run),
    ev.doubleClick(main(step.item('Summary'))),
    ev.rightClick(main(step.item('Summary'))),
    ev.select(list, 'Program', 'Summary'),
    ev.select(tree, 'Users'),
    ev.toggle(main(step.check('Open results')), true),
    ev.toggle(main(step.check('Open results')), false),
    ev.expand(main(step.node('Environment'))),
    ev.collapse(main(step.node('Environment'))),
    ev.key('Ctrl+S', MAIN),
    ev.key('F5', MAIN),
    ev.key('Alt+F4', MAIN),
    ev.key('Escape', MAIN, run),
    ev.menu(MAIN, 'File', 'Open'),
  ]).feature;

  test('click becomes a step; double click and right click have no step and are TODOs quoting the construct', () => {
    expect(out).toContain('When I click the button named "Run"');
    expect(out).toContain('# TODO(converter): doubleClick on ListItem "Summary" in window "SAS Enterprise Guide" - the step vocabulary has only a plain click.');
    expect(out).toContain('# TODO(converter): rightClick on ListItem "Summary" in window "SAS Enterprise Guide" - the step vocabulary has only a plain click.');
  });

  test('selecting in a list or a tree is one select step per item, by the item name', () => {
    expect(out).toContain('When I select the item named "Program"');
    expect(out).toContain('When I select the item named "Summary"');
    expect(out).toContain('When I select the item named "Users"');
    const unknown = convert([ev.select(main({ controlType: 'Custom', name: 'Things' }), 'One')]).feature;
    expect(unknown).toContain('When I select the item named "One"');
  });

  test('toggles have no step (TODO quoting setChecked), expand is a step, collapse is a TODO', () => {
    expect(out).toContain('# TODO(converter): tick CheckBox "Open results" in window "SAS Enterprise Guide" (setChecked(true)) - no step sets a control checked or unchecked.');
    expect(out).toContain('# TODO(converter): untick CheckBox "Open results" in window "SAS Enterprise Guide" (setChecked(false)) - no step sets a control checked or unchecked.');
    expect(out).toContain('When I expand the item named "Environment"');
    expect(out).toContain('# TODO(converter): collapse TreeItem "Environment" in window "SAS Enterprise Guide" - the step vocabulary has an expand step but no collapse step.');
  });

  test('keys are SendKeys syntax, pressed in the window the recording was in', () => {
    expect(out).toContain('When I press the keys "^s"');
    expect(out).toContain('When I press the keys "{F5}"');
    expect(out).toContain('When I press the keys "%{F4}"');
    expect(out).toContain('When I press the keys "{ESC}"');
  });

  test('a menu path is one click step per item, found by name; the note says popups may need checking once', () => {
    expect(out).toContain('When I click the control named "File"');
    expect(out).toContain('When I click the control named "Open"');
    expect(out).toContain('menu items are looked for inside the window');
  });
});

test.describe('names and windows', () => {
  test('a document name in front of the product name is the same window: no switch, and the document title is never used', () => {
    const { feature, windows } = convert([ev.opened(MAIN), ev.click(run), ev.click(target('Sales - SAS Enterprise Guide', step.button('Stop')))]);
    expect(windows).toEqual(['SAS Enterprise Guide']);
    expect(feature).not.toContain('Sales - SAS');
    expect(stepsOf(feature).filter((l) => l.includes('switch'))).toHaveLength(0);
  });

  test('the same control in two windows is a step in each, with a switch between them', () => {
    const { feature } = convert([ev.click(target('First', step.button('OK'))), ev.click(target('Second', step.button('OK'))), ev.click(target('Second', step.button('OK'))), ev.click(target('Third', step.button('OK')))]);
    expect(stepsOf(feature).filter((l) => l.includes('I click the button named "OK"'))).toHaveLength(4);
    expect(stepsOf(feature).filter((l) => l.includes('I switch to the window'))).toHaveLength(3);
  });

  test('a control named by punctuation, one known by class and position, and one known by a numeric id', () => {
    const { feature } = convert([ev.click(main({ controlType: 'Button', name: '...' })), ev.click(main({ controlType: 'Edit', className: 'JTextField', index: 4 })), ev.click(main({ controlType: 'Button', automationId: '1148' }))]);
    expect(feature).toContain('When I click the button named "..."');
    expect(feature).toContain('# TODO(converter): click on Edit');
    expect(feature).toContain('When I click the control with the automation id "1148"');
  });

  test('reserved words are ordinary control names in a feature', () => {
    const { feature } = convert([ev.click(main({ name: 'Default' })), ev.click(main({ name: 'Data' })), ev.click(main({ name: 'window' }))]);
    expect(feature).toContain('When I click the control named "Default"');
    expect(feature).toContain('When I click the control named "Data"');
    expect(feature).toContain('When I click the control named "window"');
  });
});

test.describe('dialogs the recording dismissed', () => {
  const events = [ev.opened(MAIN), ev.dialog('Tip of the Day', 'Close'), ev.click(run), ev.dialog('Tip of the Day', 'Close')];

  test('an Enterprise Guide dialog closed with Close becomes one Given handler step, however often it appeared', () => {
    const { feature } = convert(events);
    expect(stepsOf(feature).filter((l) => l.includes('closes the "Tip of the Day" dialog whenever one appears'))).toHaveLength(1);
    expect(feature).toContain('#  - event 2: the "Tip of the Day" dialog is closed whenever it appears (a Given step at the top of the scenario)');
    expect(feature).toContain('already handled by the Given step above');
  });

  test('a dialog of another program, or closed with another button, is a TODO', () => {
    expect(convert([ev.dialog('Confirm', 'OK')], {}, 'smc').feature).toContain('# TODO(converter): dialog "Confirm" handled with button "OK"');
    expect(convert([ev.dialog('Notice', 'Yes')], {}, 'eg').feature).toContain('# TODO(converter): dialog "Notice" handled with button "Yes"');
  });
});

test.describe('the old spec shapes', () => {
  test('--inline and --page-objects are accepted and change nothing (a feature has one shape)', () => {
    const plain = convert([ev.text(user, 'x'), ev.secret(pass), ev.click(run)]).feature;
    expect(convert([ev.text(user, 'x'), ev.secret(pass), ev.click(run)], { inline: true }).feature).toBe(plain);
    expect(convert([ev.text(user, 'x'), ev.secret(pass), ev.click(run)], { pageObjects: true }).feature).toBe(plain);
  });

  test('--data can be combined with --inline (the feature has no CONSTANTS to conflict with)', () => {
    const result = convert([ev.click(run)], { inline: true, data: true });
    expect(result.feature).toContain('Scenario Outline: Recorded');
  });
});

test.describe('--data', () => {
  const events = [ev.text(user, 'ajoshi'), ev.text(main(step.edit('Name:')), 'Alice'), ev.text(main(step.edit('Name:')), 'Bob'), ev.secret(pass), ev.select(main(step.list('Flows')), 'Main'), ev.click(run)];

  test('every typed literal is a column of the Scenario Outline (the recorded values in the Examples row); secrets and the user are not', () => {
    const result = convert(events, { data: true, name: 'flow' });
    expect(result.data).toEqual({ columns: ['name', 'name2', 'flowsItem'], rows: [{ name: 'Alice', name2: 'Bob', flowsItem: 'Main' }] });
    expect(result.feature).toContain('Scenario Outline: Recorded flow');
    expect(result.feature).toContain('When I enter "<name2>" in the field named "Name:"');
    expect(result.feature).toContain('When I select the item named "<flowsItem>"');
    expect(result.feature).toContain('| name | name2 | flowsItem |');
    expect(result.feature).toContain('| Alice | Bob | Main |');
    const stepsPart = result.feature.slice(0, result.feature.indexOf('Examples:'));
    expect(stepsPart).not.toContain('Alice');
    expect(stepsPart).not.toContain('ajoshi');
    expect(result.feature).toContain('one scenario run per Examples row; the first row holds the values that were recorded');
  });

  test('without --data the same recording is a plain Scenario with the values in its steps', () => {
    const result = convert(events, { name: 'flow' });
    expect(result.feature).toContain('Scenario: Recorded flow');
    expect(result.feature).not.toContain('Examples:');
    expect(result.data).toBeUndefined();
  });
});

test.describe('line comments', () => {
  test('can be switched off', () => {
    expect(convert([ev.click(run)], { lineComments: false }).feature).not.toContain('# event');
    expect(convert([ev.click(run)]).feature).toContain('# event 1');
  });
});

test('events that are only information (window opened, closed, activated) make no step', () => {
  const { feature } = convert([ev.opened(MAIN), { type: 'windowActivated', title: MAIN }, ev.closed('Other')]);
  expect(stepsOf(feature).filter((l) => l.startsWith('When'))).toHaveLength(0); // only the Given and the assertion Then
  expect(stepsOf(feature)).toHaveLength(2);
});
