import { AstBuilder, GherkinClassicTokenMatcher, Parser } from '@cucumber/gherkin';
import { IdGenerator } from '@cucumber/messages';
import { expect, test } from '@playwright/test';
import { decodeScript, detectKind, importEgScript, parseEgScript, type ImportOptions } from '../../src/recorder';
import { stepRig } from '../bdd/stepRig';
import { runFeatureSteps } from './support/runFeature';

// The importer writes a FEATURE now (it was a spec): the parsing checks of the old egImport.spec.ts are unchanged; the checks of
// the generated text are re-expressed against the feature. The old "the generated test runs against the stand-in" checks are
// restored at the end of this file in the only form they can take now - the generated feature's steps are executed against the
// stand-in by the step rig - except the two halves that have no feature equivalent, which that describe names instead of
// pretending to cover. Every step line of an imported feature is also checked against the step vocabulary here, and the
// feature is parsed with the real Gherkin parser.

const SCHEDULE_VBS = `' Enterprise Guide project scheduling script (assumed shape)
Option Explicit
Dim app
Dim prjObject

Set app = CreateObject("SASEGObjectModel.Application.7.1")
' use the server profile the project needs
app.SetActiveProfile("Dev SAS Server")

Set prjObject = app.Open("C:\\Projects\\Sales.egp", "")
prjObject.Run
prjObject.Save
prjObject.Close
app.Quit
`;

const SCHEDULE_PS1 = `# Run an Enterprise Guide project (PowerShell form of the schedule script)
$ErrorActionPreference = 'Stop'
$app = New-Object -ComObject "SASEGObjectModel.Application.7.1"
$app.SetActiveProfile("Dev SAS Server")
$project = $app.Open("C:\\Projects\\Sales.egp", "")
[void]$project.Run()
$project.Save()
$project.Close()
$app.Quit()
`;

const base: ImportOptions = { sourceName: 'scripts/Sales.vbs' };
const todoLines = (feature: string) => feature.split('\n').filter((l) => l.trim().startsWith('# TODO(manual'));
const stepLines = (feature: string) => feature.split('\n').filter((l) => /^\s+(Given|When|Then)/.test(l));

test.describe('reading the script', () => {
  test('the schedule script becomes: connect, open, run, save, close - with the profile read from the environment', () => {
    const { steps, warnings } = parseEgScript(SCHEDULE_VBS, 'vbs');
    expect(steps.map((s) => s.kind)).toEqual(['connect', 'profile', 'open', 'run', 'save', 'close', 'quit']);
    expect(steps[0]).toMatchObject({ progId: 'SASEGObjectModel.Application.7.1', line: 6 });
    expect(steps[2]).toMatchObject({ path: { kind: 'literal', value: 'C:\\Projects\\Sales.egp' }, line: 10 });
    expect(warnings).toEqual([expect.objectContaining({ severity: 'info', message: expect.stringMatching(/the profile name identifies a server: it is read from SAS_EG_PROFILE/) })]);
    expect(JSON.stringify(warnings)).not.toContain('Dev SAS Server');
  });

  test('the PowerShell form reads the same', () => {
    expect(detectKind(SCHEDULE_PS1)).toBe('ps1');
    expect(detectKind(SCHEDULE_VBS)).toBe('vbs');
    expect(detectKind('x', 'a.ps1')).toBe('ps1');
    const { steps } = parseEgScript(SCHEDULE_PS1, 'ps1');
    expect(steps.map((s) => s.kind)).toEqual(['connect', 'profile', 'open', 'run', 'save', 'close', 'quit']);
  });

  test('variations: method calls with and without parentheses and Set, variables, joined text, one line with colons, continued lines, any case', () => {
    const script = `Dim folder, name
folder = "C:\\Projects\\"
name = "Sales"
Set app = CreateObject("SASEGObjectModel.Application.8.3"): app.SetActiveProfile "Dev SAS Server"
Set prj = app.Open(folder & name & ".egp", _
    "")
PRJ.RUN()
prj.save
app.Quit()`;
    const { steps, warnings } = parseEgScript(script, 'vbs');
    expect(steps.map((s) => s.kind)).toEqual(['connect', 'profile', 'open', 'run', 'save', 'quit']);
    expect(steps[2]).toMatchObject({ kind: 'open', path: { kind: 'literal', value: 'C:\\Projects\\Sales.egp' } });
    expect(warnings.filter((w) => w.severity === 'todo')).toEqual([]);
  });

  test('comments, block comments, rem lines and semicolons in PowerShell', () => {
    const script = `<# a block
comment with $app.Quit() in it #>
$app = New-Object -ComObject SASEGObjectModel.Application.7.1 # trailing comment
$app.SetActiveProfile('Dev SAS Server'); $p = $app.Open('C:\\Projects\\Sales.egp','')
$p.Run() # run it
$app.Quit()`;
    const { steps } = parseEgScript(script, 'ps1');
    expect(steps.map((s) => s.kind)).toEqual(['connect', 'profile', 'open', 'run', 'quit']);
    expect(parseEgScript("REM nothing\n' nothing\nSet app = CreateObject(\"SASEGObjectModel.Application.7.1\") ' the object\napp.Quit", 'vbs').steps.map((s) => s.kind)).toEqual(['connect', 'quit']);
  });

  test('one process flow by NAME is run; by index it is a TODO', () => {
    const named = parseEgScript(`Set app = CreateObject("SASEGObjectModel.Application.7.1")\nSet prj = app.Open("C:\\a.egp", "")\nprj.ContainerCollection.Item("Process Flow 1").Run\nprj.ContainerCollection.Item(0).Run`, 'vbs');
    expect(named.steps.map((s) => s.kind)).toEqual(['connect', 'open', 'runFlow', 'todo']);
    expect(named.steps[2]).toMatchObject({ name: { kind: 'literal', value: 'Process Flow 1' } });
    expect(named.steps[3]).toMatchObject({ kind: 'todo', reason: expect.stringMatching(/found by name/) });
  });

  test('a script encoded as UTF-16 (a byte order mark), UTF-8 with a mark, or plain text is read the same', () => {
    const text = 'Set app = CreateObject("SASEGObjectModel.Application.7.1")\r\napp.Quit\r\n';
    const utf16 = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(text, 'utf16le')]);
    const swapped = Buffer.from(Buffer.from(text, 'utf16le'));
    swapped.swap16();
    expect(decodeScript(utf16)).toBe(text);
    expect(decodeScript(Buffer.concat([Buffer.from([0xfe, 0xff]), swapped]))).toBe(text);
    expect(decodeScript(Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(text)]))).toBe(text);
    expect(decodeScript(Buffer.from(text))).toBe(text);
  });
});

test.describe('what cannot be converted is a TODO(manual) with its script line', () => {
  const script = `Set app = CreateObject("SASEGObjectModel.Application.7.1")
Set fso = CreateObject("Scripting.FileSystemObject")
On Error Resume Next
app.Visible = True
Set prj = app.Open("C:\\Projects\\Sales.egp", "")
prj.SaveAs "C:\\Projects\\Copy.egp"
prj.Run
If prj.Name = "x" Then
    prj.Save
End If
Set other = SomeObject.Open("a")
app.Quit`;
  const result = importEgScript(script, base);

  test('each such line is a comment with its reason, a warning marked todo, and counted', () => {
    const todos = todoLines(result.feature);
    expect(todos.map((l) => l.trim())).toEqual(
      expect.arrayContaining([
        '# TODO(manual, script line 2): Set fso = CreateObject("Scripting.FileSystemObject")',
        '# TODO(manual, script line 3): On Error Resume Next',
        '# TODO(manual, script line 6): prj.SaveAs "C:\\Projects\\Copy.egp"',
      ]),
    );
    // the parse-level todos are the script lines 2, 3, 6, 8, 9, 10, 11; the feature adds the assertion TODO(converter), counted too
    expect(result.warnings.filter((w) => w.severity === 'todo' && w.event !== undefined).map((w) => w.event)).toEqual([2, 3, 6, 8, 9, 10, 11]);
    expect(result.todos).toBe(8);
    expect(result.feature).toMatch(/# {3}only the Enterprise Guide object model \(SASEGObjectModel.Application.x.y\) is supported, not Scripting.FileSystemObject/);
    expect(result.feature).toMatch(/On Error Resume Next swallows errors/);
    expect(result.feature).toMatch(/Project.SaveAs has no equivalent in the driver \(it supports Run, Save, Close\)/);
    expect(result.feature).toContain('#  - script line 3: On Error Resume Next - On Error Resume Next swallows errors');
  });

  test('control flow is never converted: a step inside an If, a loop or a Try is a TODO, not an unconditional step', () => {
    const vbs = parseEgScript(
      `Set app = CreateObject("SASEGObjectModel.Application.7.1")\nSet prj = app.Open("C:\\a.egp", "")\nIf Weekday(Now) = 1 Then\n  prj.Run\nElse\n  prj.Save\nEnd If\nFor i = 1 To 3\n  prj.Run\nNext\nprj.Close\nIf x Then prj.Save`,
      'vbs',
    );
    expect(vbs.steps.map((s) => s.kind)).toEqual(['connect', 'open', 'todo', 'todo', 'todo', 'todo', 'todo', 'todo', 'todo', 'todo', 'close', 'todo']);
    const ps = parseEgScript(`$app = New-Object -ComObject SASEGObjectModel.Application.7.1\n$p = $app.Open('C:\\a.egp', '')\nif ($env:RUN) {\n  $p.Run()\n} else {\n  $p.Save()\n}\ntry {\n  $p.Close()\n} catch {\n  $app.Quit()\n}\n$p.Save()`, 'ps1');
    expect(ps.steps.map((s) => s.kind)).toEqual(['connect', 'open', ...Array.from({ length: 10 }, () => 'todo'), 'save']);
    expect(ps.steps.filter((s) => s.kind === 'todo' && /control flow/.test(s.reason))).toHaveLength(10);
  });

  test('what it did understand is still converted, in order', () => {
    expect(result.feature).toContain('When I open the Enterprise Guide project "C:\\Projects\\Sales.egp"');
    expect(result.feature.indexOf('I open the Enterprise Guide project')).toBeLessThan(result.feature.indexOf('I run the project'));
    expect(result.feature).toContain('# script line 7\n    When I run the project');
  });

  test('a script that never creates the Enterprise Guide object is flagged', () => {
    const none = importEgScript('prj.Run', base);
    expect(none.warnings.map((w) => w.message).join('\n')).toMatch(/never creates the Enterprise Guide object/);
    expect(none.todos).toBeGreaterThanOrEqual(2);
  });
});

test.describe('secrets and profiles', () => {
  test('the profile is read from SAS_EG_PROFILE and the object model version from SAS_EG_PROGID: neither the profile name nor a password is in the feature', () => {
    const { feature, envVars } = importEgScript(SCHEDULE_VBS, base);
    expect(feature).not.toContain('Dev SAS Server');
    expect(envVars.sort()).toEqual(['SAS_EG_PROFILE', 'SAS_EG_PROGID']);
    expect(feature).toContain('#  - reads SAS_EG_PROGID, SAS_EG_PROFILE from the environment');
  });

  test('a variable named like a secret loses its literal wherever it is used - also in a TODO line that is copied into the file', () => {
    const typedSecret = 'hunter2-Zq9!';
    const script = `Set app = CreateObject("SASEGObjectModel.Application.7.1")
password = "${typedSecret}"
pin = "4711"
Set prj = app.Open("C:\\a.egp", "")
Set conn = SomeObject.Connect("srv", "bob", password)
prj.Run`;
    const result = importEgScript(script, base);
    expect(result.feature).not.toContain(typedSecret);
    expect(result.feature).not.toContain('4711');
    expect(JSON.stringify(result.warnings)).not.toContain(typedSecret);
    expect(result.warnings.map((w) => w.message).join('\n')).toMatch(/"password" looks like a password: its literal was dropped/);
    expect(result.feature).toContain('SomeObject.Connect("[REDACTED]", "[REDACTED]", password)');
  });

  test('in PowerShell too: $password and a secret-looking variable', () => {
    const typedSecret = 'hunter2-Zq9!';
    const script = `$app = New-Object -ComObject SASEGObjectModel.Application.7.1
$password = '${typedSecret}'
$p = $app.Open('C:\\a.egp', '')
$p.Run()
Write-Host "pw is $password"`;
    const result = importEgScript(script, { ...base, sourceName: 'x.ps1' });
    expect(result.feature).not.toContain(typedSecret);
    expect(result.warnings.some((w) => /console output is not carried over/.test(w.message))).toBe(true);
  });

  test('the user name and the paths are not secrets: the project path stays, in the open step', () => {
    expect(importEgScript(SCHEDULE_VBS, base).feature).toContain('When I open the Enterprise Guide project "C:\\Projects\\Sales.egp"');
  });
});

test.describe('the generated feature', () => {
  const { feature } = importEgScript(SCHEDULE_VBS, base);

  test('opens through the automation interface, does what the script did, and notes that Enterprise Guide is quit by the fixture', () => {
    expect(feature).toContain('@sas-desktop\nFeature: EG schedule script: Sales');
    expect(feature).toContain('Scenario: EG schedule script: Sales');
    expect(feature).toContain('Given SAS Enterprise Guide is available through its automation interface');
    expect(feature).toContain('When I open the Enterprise Guide project "C:\\Projects\\Sales.egp"');
    expect(feature).toContain('When I run the project');
    expect(feature).toContain('When I save the project');
    expect(feature).toContain('When I close the project');
    expect(feature).toContain('Then the run reported at least one program');
    expect(feature).toContain('Enterprise Guide is quit by the fixture at the end of the scenario');
    expect(feature).toContain('NOT been checked against your installation');
  });

  test('the per-program error assertion has no step equivalent for unnamed programs: a counted TODO(converter), not a silent drop', () => {
    expect(feature).toContain('# TODO(converter): the script\'s assertion - no program ended with an error - has no step equivalent');
    const result = importEgScript(SCHEDULE_VBS, base);
    expect(result.hasAssertion).toBe(true);
    expect(result.todos).toBe(1);
    const warnings = importEgScript(SCHEDULE_VBS, { ...base, failOnWarnings: true });
    expect(warnings.feature).toContain('no program ended with an error or a warning');
  });

  test('--fail-on-warnings, the tag and the name can be chosen; the old import options change nothing', () => {
    const custom = importEgScript(SCHEDULE_VBS, { sourceName: 'a/b.vbs', failOnWarnings: true, sessionFixture: 'session', tag: '@nightly', name: 'Nightly' });
    expect(custom.feature).toContain('@nightly\nFeature: EG schedule script: Nightly');
    const plain = importEgScript(SCHEDULE_VBS, base).feature;
    expect(importEgScript(SCHEDULE_VBS, { ...base, testImport: './x', desktopImport: './y' }).feature).toBe(plain);
  });

  test('a script that runs nothing has no program status to check: the TODO stays until an assertion is added (the same rule as for recordings)', () => {
    const idle = importEgScript('Set app = CreateObject("SASEGObjectModel.Application.7.1")\nSet prj = app.Open("C:\\a.egp", "")\napp.Quit', base);
    expect(idle.hasAssertion).toBe(false);
    expect(idle.feature).toContain('TODO(converter): no assertion');
    expect(idle.todos).toBe(1);
    const allowed = importEgScript('Set app = CreateObject("SASEGObjectModel.Application.7.1")\napp.Quit', { ...base, allowNoAssertion: true });
    expect(allowed.todos).toBe(0);
    expect(allowed.feature).toContain('TODO(converter): no assertion');
  });

  test('a process flow is run by name, and two projects are two open steps', () => {
    const result = importEgScript(`Set app = CreateObject("SASEGObjectModel.Application.7.1")\nSet a = app.Open("C:\\a.egp", "")\na.ContainerCollection.Item("Main Flow").Run\nSet b = app.Open("C:\\b.egp", "")\nb.Run`, base);
    expect(result.feature).toContain('When I run the process flow "Main Flow"');
    expect(result.feature).toContain('When I open the Enterprise Guide project "C:\\a.egp"');
    expect(result.feature).toContain('When I open the Enterprise Guide project "C:\\b.egp"');
    expect(result.feature).toContain('When I run the project');
  });

  test('the feature parses with the real Gherkin parser, and every step is a step of the vocabulary', () => {
    const parser = new Parser(new AstBuilder(IdGenerator.uuid()), new GherkinClassicTokenMatcher());
    for (const script of [SCHEDULE_VBS, SCHEDULE_PS1]) {
      const f = importEgScript(script, base).feature;
      expect(() => parser.parse(f)).not.toThrow();
      for (const line of stepLines(f)) {
        const text = line.trim().replace(/^(Given|When|Then)\s+/, '');
        expect(
          [
            /^SAS Enterprise Guide is available through its automation interface$/,
            /^I open the Enterprise Guide project ".+"$/,
            /^I run the project$/,
            /^I run the process flow ".+"$/,
            /^I save the project$/,
            /^I close the project$/,
            /^the run reported at least one program$/,
          ].some((p) => p.test(text)),
          text,
        ).toBe(true);
      }
    }
  });
});

test.describe('the generated feature runs against the stand-in Enterprise Guide object model', () => {
  // The pre-conversion spec ran the generated SPEC here. The importer emits a feature now, so the feature's steps are run
  // against the stand-in by the step rig (tests/recorder/support/runFeature.ts), with Enterprise Guide quit at the end the
  // way the fixture quits it in a consumer run (the feature header says so). Two of the old checks cannot come back, and
  // this spec says so rather than pretending:
  //  - the --fail-on-warnings failure: in the feature the per-program error/warning assertion is a TODO(converter)
  //    comment, not a step (the generated-text checks above pin exactly that), so there is nothing executable to fail;
  //  - the uninstalled object-model version: the feature does not carry the script's version - the driver reads
  //    SAS_EG_PROGID from the environment - so the version is pinned by the parse checks above, not by a run.
  const run = async (script: string, options: ImportOptions = {}) => {
    const rig = stepRig();
    const eg = await rig.openEgCom();
    try {
      await runFeatureSteps(rig, importEgScript(script, { ...base, ...options }).feature);
    } finally {
      await eg.quit();
    }
    return rig.fake.eg;
  };

  test('the VBScript and the PowerShell script open, run and save the project on the profile, and Enterprise Guide is quit', async () => {
    for (const [script, sourceName] of [
      [SCHEDULE_VBS, 'x.vbs'],
      [SCHEDULE_PS1, 'x.ps1'],
    ] as const) {
      const eg = await run(script, { sourceName });
      expect(eg.com.activeProfile).toBe('Dev SAS Server');
      expect(eg.com.openedPaths).toEqual(['C:\\Projects\\Sales.egp']);
      expect(eg.com.saved).toEqual(['C:\\Projects\\Sales.egp']);
      expect(eg.ran).toEqual(['project:C:\\Projects\\Sales.egp', 'program:Program', 'program:Summary']);
      expect(eg.com.quitCalls).toBe(1);
    }
  });

  test('one process flow is run by name', async () => {
    const eg = await run(`Set app = CreateObject("SASEGObjectModel.Application.8.3")\nSet prj = app.Open("C:\\Projects\\Sales.egp", "")\nprj.ContainerCollection.Item("Main Flow").Run\napp.Quit`);
    expect(eg.ran).toEqual(['flow:Main Flow', 'program:Program', 'program:Summary']);
  });

  test('NEGATIVE: a project that cannot be opened fails the run, and Enterprise Guide is still quit', async () => {
    const rig = stepRig();
    const eg = await rig.openEgCom();
    await expect(
      (async () => {
        try {
          await runFeatureSteps(rig, importEgScript('Set app = CreateObject("SASEGObjectModel.Application.7.1")\nSet prj = app.Open("C:\\Missing.egp", "")\nprj.Run', base).feature);
        } finally {
          await eg.quit();
        }
      })(),
    ).rejects.toThrow(/could not be opened/);
    expect(rig.fake.eg.com.quitCalls).toBe(1); // the fixture's quit ran
  });
});
