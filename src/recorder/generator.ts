import { keysToSendKeys, titleFromPattern, type PathStep, type Target, type TargetWindow } from '../desktop/recording';
import type { RecordedEvent, Recording } from './format';
import { planLocator } from './locators';
import { camel, identifier } from './names';
import { PROFILE_ENV_VAR, secretKindOfEntry, SECRET_ENV_VAR, USER_ENV_VAR } from './secrets';

/**
 * Recording -> a Gherkin feature written in the framework's existing step vocabulary (the desktop steps of src/bdd/steps.ts and the
 * repository steps of features/support/sasSteps.ts): a `Given` that opens the program (logged on or not, as the recording was made),
 * one step per recorded action, and the assertion the caller asked for (--expect-text / --expect-window).
 *
 * A recorded construct that has NO step equivalent (a double click, a toggle, a control the recording only knows by class and screen
 * position, a chord SendKeys cannot send, ...) is never dropped silently: it becomes a `# TODO(converter): ...` comment in the feature
 * that quotes the original construct, and it is counted in `todos` (so `--strict` fails on it).
 *
 * Nothing recorded can be a secret: a secret entry has no value, and the feature types it with the vocabulary's secret step, which is
 * given the NAME of the environment variable (SAS_PASSWORD, SAS_PIN ...), never a value. The user ID and the connection profile are
 * likewise read through `{{env:...}}` placeholders (SAS_USER, SAS_EG_PROFILE / SAS_SMC_PROFILE).
 *
 * Data mode (`data: true`): every typed or chosen literal becomes a `<column>` of a Scenario Outline and the recorded values become
 * its one Examples row - the feature form of the old spec generator's CSV data mode.
 */

export const DEFAULT_TEST_IMPORT = '@automation/referenced-automation-sas';
export const DEFAULT_TAG = '@sas-desktop';

export type FixtureChoice = 'auto' | 'app' | 'loggedOn';

export interface ConvertOptions {
  /** Shown in the header: the recording this came from, e.g. `recordings/run_project.sasrec.json`. */
  sourceName?: string;
  /** Base name of the feature and scenario title. Default: derived from `sourceName`, else the app. */
  name?: string;
  /** Kept for compatibility with the old spec generator: a feature has no imports, so this is ignored. */
  testImport?: string;
  /** Kept for compatibility with the old spec generator: a feature has no imports, so this is ignored. */
  desktopImport?: string;
  /** Tag written above the Feature. Default `@sas-desktop`. */
  tag?: string;
  /** Kept for compatibility: a feature writes values and controls where they are used; there is no other shape. Ignored. */
  inline?: boolean;
  /** Kept for compatibility: a feature has no page objects. Ignored. */
  pageObjects?: boolean;
  /** Every typed literal becomes a column of a Scenario Outline and the feature runs once per Examples row. */
  data?: boolean;
  /** At the end this text must be on the screen (in the main window). Repeatable. */
  expectText?: string[];
  /** At the end a window whose title matches this regular expression must be open. */
  expectWindow?: string;
  /** Which session the scenario starts from: `app` (launched, not logged on), `loggedOn`, or by what the recording contains. Default auto. */
  fixture?: FixtureChoice;
  /** Add a `# event N` comment before each step to trace it back to the recording. Default true. */
  lineComments?: boolean;
  /** Leave the no-assertion TODO out of the count of things a human must do (the comment stays). For examples and spikes. */
  allowNoAssertion?: boolean;
}

export interface Warning {
  /** 1-based index in the recording's events, when the note is about one. */
  event?: number;
  message: string;
  /** `todo` needs a human and fails --strict; `info` only reports what the converter did on purpose. */
  severity: 'todo' | 'info';
}

export interface ConvertResult {
  /** The feature file. */
  feature: string;
  /** The data mode's Examples (with data): the columns and the recorded row. */
  data?: { columns: string[]; rows: Array<Record<string, string>> };
  warnings: Warning[];
  /** The environment variables the generated feature reads. */
  envVars: string[];
  /** The session the equivalent spec fixture would have been, e.g. `egApp` (kept for the CLI's session line). */
  fixtureName: string;
  /** The recording contains the logon (so the session does not log on first). */
  logon: boolean;
  /** An assertion was asked for (--expect-text / --expect-window). */
  hasAssertion: boolean;
  /** How many items need a human (TODO(converter) comments). `--strict` counts these and a missing assertion. */
  todos: number;
  /** The windows the feature touches, in order, by their (generalised) title. */
  windows: string[];
}

export const NO_ASSERTION_TODO = 'TODO(converter): no assertion - this feature only performs the recorded steps, so it passes whenever they do not throw.';

export function hasAssertion(options: Pick<ConvertOptions, 'expectText' | 'expectWindow'>): boolean {
  return options.expectWindow !== undefined || (options.expectText?.length ?? 0) > 0;
}

// ---------------------------------------------------------------------------------------------------------------------- windows

const LOGON_TITLE = /log ?on|log ?in|sign ?in|connection profile|select (a )?profile|connect to|authenticat/i;
const USER_FIELD = /\buser ?(id|name)?\b|\blogin\b|\buid\b|\baccount\b/i;

const windowTitle = (w: TargetWindow): string | undefined => w.title ?? titleFromPattern(w.titlePattern);

/** The program's main window title: the window opened first that is still open at the end. */
function mainWindowTitle(events: RecordedEvent[]): string | undefined {
  const open: Array<{ title: string; owned: boolean }> = [];
  for (const e of events) {
    if (e.type === 'windowOpened' && !open.some((w) => w.title === e.title)) open.push({ title: e.title, owned: e.owned === true });
    else if (e.type === 'windowClosed') {
      const at = open.findIndex((w) => w.title === e.title);
      if (at >= 0) open.splice(at, 1);
    }
  }
  return (open.find((w) => !w.owned) ?? open[0])?.title;
}

/** Titles that are one window (a document name in front of the product name changes): "Sales - SAS Enterprise Guide" is "SAS Enterprise Guide". */
class WindowGroups {
  private readonly suffixes = new Set<string>();
  readonly mainTitle: string | undefined;
  readonly mainGroup: string | undefined;

  constructor(recording: Recording) {
    this.mainTitle = mainWindowTitle(recording.events);
    const titles: string[] = [];
    const see = (title: string | undefined) => {
      if (title !== undefined && !titles.includes(title)) titles.push(title);
    };
    for (const event of recording.events) {
      if ('title' in event) see(event.title);
      if ('target' in event && event.target) see(windowTitle(event.target.window));
      if ('window' in event && event.window) see(windowTitle(event.window));
    }
    for (const t of titles) for (const s of titles) if (t !== s && t.endsWith(` - ${s}`)) this.suffixes.add(s);
    // A recording fragment may carry no windowOpened events at all (the converter checks build them by
    // hand): then the main window is the program's own window, if any event names it.
    const appTitle = recording.app === 'eg' ? 'SAS Enterprise Guide' : recording.app === 'smc' ? 'SAS Management Console' : undefined;
    const main = this.mainTitle ?? (appTitle !== undefined && titles.some((t) => this.group(t) === appTitle) ? appTitle : undefined);
    this.mainGroup = main === undefined ? undefined : this.group(main);
  }

  group(title: string): string {
    for (const s of this.suffixes) if (title === s || title.endsWith(` - ${s}`)) return s;
    return title;
  }
}

function describeTarget(target: Target): string {
  const leaf = target.path[target.path.length - 1];
  const what = leaf ? `${leaf.controlType ?? 'a control'}${leaf.name ? ` "${leaf.name}"` : leaf.automationId ? ` (id ${leaf.automationId})` : ''}` : 'the window';
  return `${what} in window "${windowTitle(target.window) ?? target.window.titlePattern}"`;
}

/** Does the recording contain the logon? A window that looks like one opened (or was handled), or a password was typed. */
function recordingLogsOn(events: RecordedEvent[]): boolean {
  return events.some((e) => {
    if (e.type === 'windowOpened' || e.type === 'windowActivated' || e.type === 'dialogHandled') return LOGON_TITLE.test(e.title);
    if (e.type === 'text') return e.secret === true && secretKindOfEntry(e) === 'password';
    return false;
  });
}

const safeName = (text: string) => text.replace(/[^A-Za-z0-9_-]+/g, '_').replace(/^_+|_+$/g, '') || 'recording';
/** A value inside a double-quoted Gherkin string. */
// Only the double quote is backslash-escaped in a step string: the Cucumber `{string}` parameter type
// unescapes `\"` but passes backslashes through untouched, which is why the hand-written features write
// Windows paths with single backslashes ("C:\Projects\Sales.egp"). Doubling backslashes here would make
// the step receive a doubled path that names no real file. CR/LF are escaped only to keep one step per line.
const gherkin = (value: string): string => value.replace(/"/g, '\\"').replace(/\r/g, '\\r').replace(/\n/g, '\\n');
/** A value inside an Examples table cell. */
const cell = (value: string): string => value.replace(/\\/g, '\\\\').replace(/\|/g, '\\|').replace(/\r?\n/g, '\\n');

class Generator {
  readonly warnings: Warning[] = [];
  readonly envVars = new Set<string>();
  readonly groups: WindowGroups;
  private readonly body: string[] = [];
  private readonly dataRow: Record<string, string> = {};
  private readonly dataColumns: string[] = [];
  private readonly windowOrder: string[] = [];
  private currentGroup: string | undefined;
  private menuNoted = false;
  private readonly dialogsSeen = new Set<string>();
  private openedProject = false;
  private lastSelectedProgram: string | undefined;
  readonly logon: boolean;
  readonly fixtureName: string;
  readonly loggedOn: boolean;

  constructor(
    readonly recording: Recording,
    readonly options: ConvertOptions,
  ) {
    this.groups = new WindowGroups(recording);
    this.logon = recordingLogsOn(recording.events);
    const wanted = options.fixture ?? 'auto';
    this.loggedOn = wanted === 'auto' ? !this.logon : wanted === 'loggedOn';
    this.fixtureName = this.chooseFixture(wanted);
    this.currentGroup = this.groups.mainGroup;
  }

  private chooseFixture(wanted: FixtureChoice): string {
    const { recording } = this;
    const known = recording.app === 'smc' || recording.app === 'eg';
    const base = known ? recording.app : camel(recording.app.replace(/[^A-Za-z0-9]+/g, ' ')) || 'desktop';
    if (!known)
      this.warn({
        severity: 'todo',
        message: `the recording is of "${recording.app}", a program the framework has no session for: the feature asks for ${base}App / ${base}LoggedOn - provide the program's Given step in your own step definitions`,
      });
    if (wanted === 'loggedOn' && this.logon)
      this.warn({ severity: 'todo', message: '--fixture loggedOn, but the recording logs on itself: the session logs on first, so the recorded logon steps will not find their dialog. Remove them or use --fixture app (or auto)' });
    if (wanted === 'app' && !this.logon) this.warn({ severity: 'info', message: '--fixture app, and the recording has no logon: the scenario starts on the program as launched (not logged on)' });
    return `${base}${this.loggedOn ? 'LoggedOn' : 'App'}`;
  }

  warn(warning: Warning): void {
    this.warnings.push(warning);
  }

  private env(name: string): string {
    this.envVars.add(name);
    return `{{env:${name}}}`;
  }

  baseName(): string {
    const { options, recording } = this;
    return options.name ?? (options.sourceName ? options.sourceName.replace(/^.*[\\/]/, '').replace(/\.sasrec\.json$/i, '').replace(/\.[^.]+$/, '') : recording.app);
  }

  // ---- emitting

  private step(n: number, text: string): void {
    if (this.options.lineComments !== false) this.body.push(`    # event ${n}`);
    this.body.push(`    ${text}`);
  }

  private todo(n: number, what: string, reason: string): void {
    this.body.push(`    # TODO(converter): ${what} - ${reason}.`);
    this.body.push('    #   Find the control with sas-desktop-inspect (inspect --app ...), then write the step by hand.');
    this.warn({ event: n, severity: 'todo', message: `${what}: ${reason} (left as a TODO)` });
  }

  /** A data-mode column for a literal typed or chosen at a control; the recorded value joins the Examples row. */
  private column(key: string, value: string): string {
    let column = key;
    for (let n = 2; column in this.dataRow; n++) column = `${key}${n}`;
    this.dataRow[column] = value;
    this.dataColumns.push(column);
    return `<${column}>`;
  }

  private literal(key: string, value: string): string {
    if (value === '') return '';
    if (this.options.data) return this.column(key, value);
    return value;
  }

  private nameOf(target: Target): string {
    const leaf = target.path[target.path.length - 1];
    return leaf ? identifier(camel(leaf.name ?? leaf.automationId ?? 'control') || 'control') : 'window';
  }

  /** Switch the generic steps to the window an event belongs to (the vocabulary acts on one window at a time). */
  private switchTo(n: number, window: TargetWindow): void {
    const title = windowTitle(window);
    if (title === undefined) return;
    const group = this.groups.group(title);
    if (!this.windowOrder.includes(group)) this.windowOrder.push(group);
    if (group === this.currentGroup) return;
    if (group === this.groups.mainGroup) this.step(n, 'When I switch back to the main window');
    else this.step(n, `When I switch to the window "${gherkin(title)}"`);
    this.currentGroup = group;
  }

  private switchToMain(n: number): void {
    if (this.groups.mainGroup !== undefined && this.currentGroup !== this.groups.mainGroup) {
      this.step(n, 'When I switch back to the main window');
      this.currentGroup = this.groups.mainGroup;
    }
  }

  /**
   * The step that acts on a target's control, or undefined when the step vocabulary cannot express the recorded locator:
   * the vocabulary finds a control by name or by automation id inside the current window - nothing else.
   */
  private locatorProblem(n: number, target: Target): string | undefined {
    const planned = planLocator(target);
    if (!planned.ok) return planned.reason;
    if (planned.plan.review) {
      if (planned.plan.review.severity === 'todo') return 'its name / automation id matches more than one control and nothing tells it apart';
      this.warn({ event: n, severity: planned.plan.review.severity, message: planned.plan.review.message });
    }
    if (planned.plan.primary.kind === 'classAndIndex') return 'the recording only knows it by class and position, and no step finds a control that way';
    if (planned.plan.primary.kind === 'window') return 'the recording has no control to act on';
    if (planned.plan.scope.length > 0) return 'the control is only unique inside a container, and no step searches inside a container';
    return undefined;
  }

  private isUserField(target: Target): boolean {
    if (!LOGON_TITLE.test(windowTitle(target.window) ?? '')) return false;
    const leaf = target.path[target.path.length - 1];
    return USER_FIELD.test(`${leaf?.name ?? ''} ${leaf?.automationId ?? ''}`);
  }

  private profileEnv(target: Target): string | undefined {
    const env = PROFILE_ENV_VAR[this.recording.app];
    if (!env) return undefined;
    const leaf = target.path[target.path.length - 1];
    return /profile/i.test(`${windowTitle(target.window) ?? ''} ${leaf?.name ?? ''}`) ? env : undefined;
  }

  // ---- the events

  private convertEvents(): void {
    this.recording.events.forEach((event, index) => {
      const n = index + 1;
      switch (event.type) {
        case 'windowOpened':
        case 'windowClosed':
        case 'windowActivated':
          return;
        case 'dialogHandled': {
          const dialogKey = `${event.title}|${event.button}`;
          if (this.recording.app === 'eg' && event.button === 'Close' && this.dialogsSeen.has(dialogKey)) {
            this.warn({ event: n, severity: 'info', message: `the "${event.title}" dialog is already handled by the Given step above` });
          } else if (this.recording.app === 'eg' && event.button === 'Close') {
            this.dialogsSeen.add(dialogKey);
            this.body.push(`    Given Enterprise Guide closes the "${gherkin(event.title)}" dialog whenever one appears`);
            this.warn({ event: n, severity: 'info', message: `the "${event.title}" dialog is closed whenever it appears (a Given step at the top of the scenario)` });
          } else {
            this.todo(n, `dialog "${event.title}" handled with button "${event.button}"`, 'no step registers a handler for this dialog and button');
          }
          return;
        }
        case 'click':
        case 'doubleClick':
        case 'rightClick': {
          this.switchTo(n, event.target.window);
          const leaf = event.target.path[event.target.path.length - 1] as PathStep;
          if (event.type !== 'click') return this.todo(n, `${event.type} on ${describeTarget(event.target)}`, 'the step vocabulary has only a plain click');
          const problem = this.locatorProblem(n, event.target);
          if (problem) return this.todo(n, `click on ${describeTarget(event.target)}`, problem);
          if (leaf.controlType === 'Button' && leaf.name) this.step(n, `When I click the button named "${gherkin(leaf.name)}"`);
          else if (!leaf.name && leaf.automationId) this.step(n, `When I click the control with the automation id "${gherkin(leaf.automationId)}"`);
          else if (leaf.name) this.step(n, `When I click the control named "${gherkin(leaf.name)}"`);
          else this.todo(n, `click on ${describeTarget(event.target)}`, 'the control has neither a name nor an automation id');
          return;
        }
        case 'text': {
          this.switchTo(n, event.target.window);
          const leaf = event.target.path[event.target.path.length - 1] as PathStep;
          const problem = this.locatorProblem(n, event.target);
          if (problem) return this.todo(n, `type into ${describeTarget(event.target)}`, problem);
          const byId = !leaf.name && !!leaf.automationId;
          if (!leaf.name && !leaf.automationId) return this.todo(n, `type into ${describeTarget(event.target)}`, 'the field has neither a name nor an automation id');
          const field = byId ? `the field with the automation id "${gherkin(leaf.automationId as string)}"` : `the field named "${gherkin(leaf.name as string)}"`;
          if (/file name/i.test(leaf.name ?? '')) this.openedProject = true;
          if (event.secret === true) {
            const variable = SECRET_ENV_VAR[secretKindOfEntry(event) ?? 'password'];
            this.envVars.add(variable);
            if (byId) return this.todo(n, `type a secret into ${describeTarget(event.target)}`, 'the secret step names its field: this field is only known by its automation id');
            this.step(n, `When I enter the secret "${variable}" in the field named "${gherkin(leaf.name as string)}"`);
            this.warn({ event: n, severity: 'info', message: `what was typed into "${leaf.name ?? 'a secret field'}" was never recorded: the step reads ${variable} from the environment` });
          } else if (this.isUserField(event.target)) {
            this.step(n, `When I enter "${this.env(USER_ENV_VAR)}" in ${field}`);
            this.warn({ event: n, severity: 'info', message: `the user ID is read from ${USER_ENV_VAR}, not stored here` });
          } else {
            this.step(n, `When I enter "${gherkin(this.literal(this.nameOf(event.target), event.value))}" in ${field}`);
          }
          if (event.committedBy === 'enter') this.step(n, 'When I press the keys "{ENTER}"');
          return;
        }
        case 'key': {
          this.switchTo(n, event.window);
          const sendKeys = keysToSendKeys(event.keys);
          if (sendKeys === undefined) return this.todo(n, `press ${event.keys}`, 'SendKeys cannot send that chord');
          if (/^Ctrl\+O$/i.test(event.keys) || /^\^o$/.test(sendKeys)) this.openedProject = true;
          this.step(n, `When I press the keys "${gherkin(sendKeys)}"`);
          return;
        }
        case 'select': {
          this.switchTo(n, event.target.window);
          const problem = this.locatorProblem(n, event.target);
          if (problem) return this.todo(n, `select ${event.items.map((i) => `"${i}"`).join(', ')} in ${describeTarget(event.target)}`, problem);
          const profile = this.profileEnv(event.target);
          event.items.forEach((item, at) => {
            let value: string;
            if (profile) {
              value = this.env(profile);
              this.warn({ event: n, severity: 'info', message: `the connection profile is read from ${profile}: the recorded profile name identifies a server and is not stored here` });
            } else value = this.literal(`${this.nameOf(event.target)}${at > 0 ? `Item${at + 1}` : 'Item'}`, item);
            this.step(n, `When I select the item named "${gherkin(value)}"`);
            if (this.recording.app === 'eg') this.lastSelectedProgram = value;
          });
          return;
        }
        case 'toggle': {
          this.switchTo(n, event.target.window);
          return this.todo(n, `${event.state ? 'tick' : 'untick'} ${describeTarget(event.target)} (setChecked(${event.state}))`, 'no step sets a control checked or unchecked');
        }
        case 'expand':
        case 'collapse': {
          this.switchTo(n, event.target.window);
          const leaf = event.target.path[event.target.path.length - 1] as PathStep;
          if (event.type === 'collapse') return this.todo(n, `collapse ${describeTarget(event.target)}`, 'the step vocabulary has an expand step but no collapse step');
          const problem = this.locatorProblem(n, event.target);
          if (problem) return this.todo(n, `expand ${describeTarget(event.target)}`, problem);
          if (leaf.name) this.step(n, `When I expand the item named "${gherkin(leaf.name)}"`);
          else this.todo(n, `expand ${describeTarget(event.target)}`, 'the item has no name');
          return;
        }
        case 'menu': {
          this.switchTo(n, event.window);
          if (!this.menuNoted) {
            this.menuNoted = true;
            this.warn({
              event: n,
              severity: 'info',
              message: 'menu items are looked for inside the window; a menu that UI Automation shows as a window of its own (a popup) may need its steps moved - check it once against sas-desktop-inspect',
            });
          }
          for (const name of event.path) this.step(n, `When I click the control named "${gherkin(name)}"`);
          return;
        }
      }
    });
  }

  // ---- the assertion

  private assertionLines(): string[] {
    const { options } = this;
    const lines: string[] = [];
    if (hasAssertion(options)) {
      const last = this.recording.events.length;
      for (const text of options.expectText ?? []) {
        if (this.recording.app === 'eg' && this.openedProject) {
          // On the screens route the log the program wrote is what a converted recording can check: the vocabulary reads the log on screen.
          lines.push(`    Then the log of the program "${gherkin(this.lastSelectedProgram ?? 'Program')}" contains "${gherkin(text)}"`);
        } else {
          this.switchToMain(last);
          lines.push(`    Then the control named "${gherkin(text)}" is shown`);
        }
      }
      if (options.expectWindow !== undefined) {
        const plain = options.expectWindow.replace(/^\^/, '').replace(/\$$/, '');
        if (/^[A-Za-z0-9 _-]+$/.test(plain)) lines.push(`    Then a window whose title contains "${gherkin(plain)}" is open`);
        else {
          lines.push(`    # TODO(converter): a window matching /${options.expectWindow}/ must be open - the step vocabulary matches a window by a title it contains, not by a pattern.`);
          this.warn({ severity: 'todo', message: `--expect-window ${options.expectWindow}: a pattern has no step equivalent (left as a TODO)` });
        }
      }
      // any switch steps the assertions needed were appended to the body by switchToMain: keep the order by returning them first
      return lines;
    }
    this.warn({
      severity: options.allowNoAssertion ? 'info' : 'todo',
      message: 'no assertion: the feature only performs the recorded steps (add one with --expect-text or --expect-window)',
    });
    return [`    # ${NO_ASSERTION_TODO}`, '    # Add a check of the business result, e.g.  Then the control named "Ready" is shown  (the converter can write one for you: --expect-text, --expect-window).'];
  }

  // ---- rendering

  render(): ConvertResult {
    const { options } = this;
    const base = safeName(this.baseName());
    const tag = options.tag ?? DEFAULT_TAG;
    const appName = this.recording.app === 'smc' ? 'SAS Management Console' : this.recording.app === 'eg' ? 'SAS Enterprise Guide' : undefined;
    const given =
      appName === undefined
        ? [`    # TODO(converter): no Given step opens "${this.recording.app}": the framework's vocabulary opens SAS Management Console and SAS Enterprise Guide only.`]
        : [`    Given ${appName} is open${this.loggedOn ? ' and I am logged on' : ''}`];
    this.convertEvents();
    const assertion = this.assertionLines();
    // assertionLines may have appended a switch-to-main step to the body: it belongs before the assertions
    const body = this.body;
    const header = [
      `# Converted from ${options.sourceName ?? 'a recording'} by sas-desktop-to-playwright.`,
      '# Review before committing:',
      ...(this.envVars.size > 0 ? [`#  - reads ${[...this.envVars].join(', ')} from the environment (.env.<name> / CI variables); none of those values is stored here`] : []),
      `#  - session: ${this.fixtureName} (the recording ${this.logon ? 'contains the logon): the program is launched and NOT logged on; the recorded logon steps run once - never retry a logon with a rejected password, it can lock the account' : 'has no logon): the session logs on with SAS_USER / SAS_PASSWORD before the scenario starts'}`,
      '#  - no waits are needed: every step waits for its control to exist and for the program to go idle',
      ...(options.data ? ['#  - one scenario run per Examples row; the first row holds the values that were recorded'] : []),
      ...(!hasAssertion(options) ? [`#  - NO ASSERTION: this feature only performs the recorded steps and passes whenever they do not throw. ${options.allowNoAssertion ? 'Add one.' : 'It carries a TODO(converter) until you add one.'}`] : []),
      ...this.warnings.map((w) => `#  - ${w.event !== undefined ? `event ${w.event}: ` : ''}${w.message}`),
    ];
    const feature = [
      ...header,
      tag,
      `Feature: Recorded: ${this.baseName()}`,
      '',
      ...(options.data ? [`  Scenario Outline: Recorded ${this.baseName()}`] : [`  Scenario: Recorded ${this.baseName()}`]),
      ...given,
      ...body,
      ...assertion,
      ...(options.data
        ? ['', '    Examples:', `      | ${this.dataColumns.join(' | ')} |`, `      | ${this.dataColumns.map((c) => cell(this.dataRow[c] ?? '')).join(' | ')} |`]
        : []),
      '',
    ].join('\n');
    return {
      feature,
      ...(options.data ? { data: { columns: [...this.dataColumns], rows: [{ ...this.dataRow }] } } : {}),
      warnings: this.warnings,
      envVars: [...this.envVars],
      fixtureName: this.fixtureName,
      logon: this.logon,
      hasAssertion: hasAssertion(options),
      todos: this.warnings.filter((w) => w.severity === 'todo').length,
      windows: this.windowOrder,
    };
  }
}

/** Converts a validated recording into a feature. Throws only for options that make no sense; everything about the recording itself is a warning in the result. */
export function convertRecording(recording: Recording, options: ConvertOptions = {}): ConvertResult {
  for (const pattern of [options.expectWindow]) if (pattern !== undefined) new RegExp(pattern); // a bad pattern fails now, not when the feature runs
  return new Generator(recording, options).render();
}
