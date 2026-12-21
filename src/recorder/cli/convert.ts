#!/usr/bin/env node
import * as fs from 'node:fs';
import * as path from 'node:path';
import { RecordingFormatError, parseRecording, RECORDING_EXTENSION } from '../format';
import { convertRecording, DEFAULT_TAG, DEFAULT_TEST_IMPORT, hasAssertion, type ConvertOptions, type FixtureChoice } from '../generator';

export const CONVERT_USAGE = `sas-desktop-to-playwright - turn a recording of SAS Management Console / SAS Enterprise Guide into a Gherkin feature

Record first, then convert (inside this repo, after npm run build; note the -- before the arguments):

  node dist/recorder/cli/record.js --app eg --out recordings/run_project.sasrec.json
  node dist/recorder/cli/convert.js recordings/run_project.sasrec.json --expect-text "NOTE: " --out features/generated

From a project that depends on this package the commands are linked into node_modules/.bin:

  npx sas-desktop-record --app eg --out recordings/run_project.sasrec.json
  npx sas-desktop-to-playwright recordings/run_project.sasrec.json --expect-text "NOTE: "

Usage:
  sas-desktop-to-playwright <file.sasrec.json | folder> [options]

Options:
  --out <file.feature|folder>   Where to write the feature(s): a .feature file name, or a folder (created if needed). Default: features/generated.
  --test-import <module>   Kept for compatibility with the old spec converter: a feature has no imports, so this is ignored.
  --desktop-import <mod>   Kept for compatibility with the old spec converter: a feature has no imports, so this is ignored.
  --tag <tag>              Tag written above the Feature. Default: ${DEFAULT_TAG}.
  --name <text>            Base name of the feature and scenario title. Default: the recording's file name.
  --inline                 Kept for compatibility: a feature writes values and controls where they are used; there is no other shape. Ignored.
  --page-objects           Kept for compatibility: a feature has no page objects. Ignored.
  --data                   Make every typed literal a <column> of a Scenario Outline and add an Examples table (the first row holds what was recorded).
  --expect-text <text>     An assertion: at the end this text must be on the screen (in the main window; for Enterprise Guide, in the program log). Repeatable.
  --expect-window <regex>  An assertion: at the end a window whose title matches this (case-insensitive) must be open.
                           Without --expect-text or --expect-window a converted feature has NO assertion (a recording only performs steps): it
                           carries a TODO(converter) comment until you add one.
  --fixture <auto|app|loggedOn>
                           Which session the scenario starts from. app: the program launched, NOT logged on (a recording that includes the
                           logon). loggedOn: logged on first. auto (default): app when the recording contains the logon
                           dialog or a password was typed, loggedOn when it does not.
  --allow-no-assertion     Leave the no-assertion TODO out of the count of things a human must do (the comment and the header note stay). For examples and spikes.
  --no-line-comments       Do not add "# event N" trace comments.
  --strict                 Exit 1 if anything needs a human: a TODO(converter) step, a control the recording only knows by screen position, or no
                           assertion option. Notes about what the converter did on purpose (a secret replaced by an environment read) do not count.
  -h, --help

A recording never contains a password: the converted feature reads secrets from the environment (SAS_PASSWORD, SAS_PIN, SAS_OTP, SAS_TOKEN, ...).
NOT VERIFIED against the real programs: see docs/RECORD_AND_PLAY.md.
`;

interface Options extends ConvertOptions {
  input: string;
  out: string;
  strict: boolean;
}

function parseArgs(argv: string[]): Options {
  const opts: Options = { input: '', out: '', strict: false, expectText: [] };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i] as string;
    const value = () => {
      const next = argv[++i];
      if (next === undefined) throw new Error(`${arg} needs a value`);
      return next;
    };
    if (arg === '--out') opts.out = value();
    else if (arg === '--test-import') opts.testImport = value();
    else if (arg === '--desktop-import') opts.desktopImport = value();
    else if (arg === '--tag') opts.tag = value();
    else if (arg === '--name') opts.name = value();
    else if (arg === '--inline') opts.inline = true;
    else if (arg === '--page-objects') opts.pageObjects = true;
    else if (arg === '--data') opts.data = true;
    else if (arg === '--expect-text') (opts.expectText as string[]).push(value());
    else if (arg === '--expect-window') {
      opts.expectWindow = value();
      try {
        new RegExp(opts.expectWindow);
      } catch {
        throw new Error(`--expect-window must be a regular expression (found "${opts.expectWindow}")`);
      }
    } else if (arg === '--fixture') {
      const fixture = value();
      if (fixture !== 'auto' && fixture !== 'app' && fixture !== 'loggedOn') throw new Error(`--fixture must be auto, app or loggedOn (found "${fixture}")`);
      opts.fixture = fixture as FixtureChoice;
    } else if (arg === '--allow-no-assertion') opts.allowNoAssertion = true;
    else if (arg === '--no-line-comments') opts.lineComments = false;
    else if (arg === '--strict') opts.strict = true;
    else if (arg.startsWith('-')) throw new Error(`unknown option ${arg}`);
    else if (!opts.input) opts.input = arg;
    else throw new Error(`unexpected argument ${arg}`);
  }
  if (!opts.input) throw new Error('missing the recording (a .sasrec.json file or a folder of them)');
  // --data and --inline combine freely now: a feature has one shape, and --inline is kept only for compatibility.
  return opts;
}

export interface CliIo {
  out(text: string): void;
  err(text: string): void;
}

const stdio: CliIo = { out: (t) => void process.stdout.write(t), err: (t) => void process.stderr.write(t) };

/** The converter as a function (the bin calls it with the process arguments). Returns the exit code: 0 done, 1 --strict found something or a recording is invalid, 2 usage. */
export function runConvertCli(argv: string[], io: CliIo = stdio): number {
  if (argv.includes('-h') || argv.includes('--help')) {
    io.out(CONVERT_USAGE);
    return 0;
  }
  let opts: Options;
  try {
    opts = parseArgs(argv);
  } catch (error) {
    io.err(`${(error as Error).message}\n\n${CONVERT_USAGE}`);
    return 2;
  }
  let files: string[];
  try {
    files = fs.statSync(opts.input).isDirectory()
      ? fs
          .readdirSync(opts.input)
          .filter((f) => f.toLowerCase().endsWith(RECORDING_EXTENSION))
          .sort()
          .map((f) => path.join(opts.input, f))
      : [opts.input];
  } catch {
    io.err(`${opts.input} does not exist\n`);
    return 2;
  }
  if (files.length === 0) {
    io.err(`no ${RECORDING_EXTENSION} files in ${opts.input}\n`);
    return 2;
  }
  if (files.length > 1 && opts.name) {
    io.err('--name names one feature: give one recording, not a folder\n');
    return 2;
  }
  const outDir = opts.out && !opts.out.endsWith('.feature') ? opts.out : opts.out ? path.dirname(opts.out) : 'features/generated';
  let attention = 0;
  let failed = false;
  for (const file of files) {
    const base = path.basename(file).slice(0, -RECORDING_EXTENSION.length);
    const label = path.relative(process.cwd(), file).replace(/\\/g, '/');
    let recording;
    try {
      recording = parseRecording(fs.readFileSync(file, 'utf8'), label);
    } catch (error) {
      io.err(`${error instanceof RecordingFormatError ? error.message : (error as Error).message}\n`);
      failed = true;
      continue;
    }
    const { input: _input, out: _out, strict: _strict, ...conversion } = opts;
    void _input;
    void _out;
    void _strict;
    let result;
    try {
      result = convertRecording(recording, { ...conversion, sourceName: label, name: opts.name ?? base });
    } catch (error) {
      io.err(`${label}: ${(error as Error).message}\n`);
      failed = true;
      continue;
    }
    const featurePath = files.length === 1 && opts.out.endsWith('.feature') ? opts.out : path.join(outDir, `${base}.feature`);
    fs.mkdirSync(path.dirname(featurePath), { recursive: true });
    fs.writeFileSync(featurePath, result.feature);
    io.out(`${label}  ->  ${featurePath}\n`);
    if (result.data) {
      io.out(`    data:  a Scenario Outline with ${result.data.columns.length} column(s) (${result.data.columns.join(', ')}); add an Examples row per case\n`);
    }
    if (result.envVars.length > 0) io.out(`    reads from the environment: ${result.envVars.join(', ')}\n`);
    io.out(`    session fixture: ${result.fixtureName}${result.logon ? ' (the recording contains the logon; it runs once and is never retried)' : ''}\n`);
    for (const warning of result.warnings) io.out(`    ${warning.severity === 'todo' ? 'TODO ' : ''}${warning.event !== undefined ? `event ${warning.event}: ` : ''}${warning.message}\n`);
    attention += result.todos;
    if (!hasAssertion(opts)) {
      // The no-assertion warning is already one of result.todos — unless it was allowed, in which case it
      // drops to an info but still counts here: allowing the TODO is not the same as asserting something.
      if (opts.allowNoAssertion) attention += 1;
      io.out(`    no assertion: ${opts.allowNoAssertion ? 'add one (TODO in the file)' : 'the feature carries a TODO until you add one (use --expect-text or --expect-window to generate it)'}\n`);
    }
  }
  if (failed) return 1;
  if (opts.strict && attention > 0) {
    io.err(`\n${attention} item(s) need attention (--strict).\n`);
    return 1;
  }
  return 0;
}

if (require.main === module) process.exit(runConvertCli(process.argv.slice(2)));
