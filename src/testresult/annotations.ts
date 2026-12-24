/**
 * @file Puts a GitHub annotation on the source line of every failed test.
 */

import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { stripVTControlCharacters } from 'node:util';

import { error, info } from '@actions/core';

import { normalizeFilePath } from './utils/path-utilities.js';
import type { TestCaseError, TestRunResult } from './test-results.js';

/** What separates the words of a trace line. */
const DELIMITERS = /[\s()"'[\]]+/u;
const LEADING_LINE = /^\d+/u;
const CURRENT_DIRECTORY = /^\.\//u;
/** `File "path/file.py", line 12`, as written by Python. */
const PYTHON_FRAME = /File "([^"]+)", line (\d+)/gu;
const LINE_BREAK = /\r?\n/u;
const MESSAGE_LINES = 20;
/** Frames in installed dependencies are never the line of a test. */
const DEPENDENCY = /(?:^|\/)(?:node_modules|vendor|site-packages)\//u;
const SOURCE_FILE =
  /\.(?:[cm]?[jt]sx?|cs|dart|ex|exs|go|java|kt|php|py|rb|rs|scala|swift)$/u;
/** Separates the parts of a class name: `a.b.C`, `a::b` or `A\\B`. */
const CLASS_SEPARATOR = /\.|::|\\|\//u;
const TEST_SUFFIX = /(?:_test|_spec|\.test|\.spec)$/u;
const IDENTIFIER = /^\w+$/u;
/** Where a test name ends and its arguments, case or subtest begin. */
const NAME_END = /[([/]/u;
const SPECIAL = /[.*+?^${}()|[\]\\]/gu;

export interface SourceLocation {
  readonly path: string;
  readonly line: number;
}

export interface AnnotationText {
  readonly title: string;
  readonly message: string;
}

export interface FailedTest {
  readonly name: string;
  /** The class or group of the test, empty when the report has none. */
  readonly group: string;
  readonly suite: string;
  /** The result file the failure was read from. */
  readonly report: string;
  readonly error: TestCaseError;
}

/**
 * Finds the tracked file a stack frame names. A frame that holds only a file name is accepted when one
 * tracked file has that name, or when the suite name (a Go package) ends with its directory.
 * @param frame - The path written in the frame.
 * @param suite - The name of the test suite.
 * @param trackedFiles - The files tracked by Git.
 * @returns The tracked file, or undefined when none or more than one matches.
 * @example
 * const file = findTrackedFile('a_test.go', 'example.com/m/pkg', ['pkg/a_test.go']);
 */
function findTrackedFile(
  frame: string,
  suite: string,
  trackedFiles: readonly string[],
): string | undefined {
  const wanted = normalizeFilePath(frame).replace(CURRENT_DIRECTORY, '');
  if (DEPENDENCY.test(wanted)) {
    return undefined;
  }
  const full = trackedFiles.find(
    (file) => wanted === file || wanted.endsWith(`/${file}`),
  );
  if (full !== undefined || wanted.includes('/')) {
    return full;
  }
  const named = trackedFiles.filter((file) => path.basename(file) === wanted);
  const inSuite = named.filter((file) =>
    suite.endsWith(`/${path.dirname(file)}`),
  );
  const candidates = inSuite.length > 0 ? inSuite : named;
  return candidates.length === 1 ? candidates[0] : undefined;
}

/**
 * Reads the places a trace line names, written as `path:12` by most runtimes and as `File "path", line 12`
 * by Python.
 * @param text - One line of a trace.
 * @returns The path and line of each place.
 * @example
 * const frames = framesOf('at run (src/a.ts:3:5)');
 */
function framesOf(text: string): SourceLocation[] {
  const python = Array.from(text.matchAll(PYTHON_FRAME), (match) => ({
    path: match[1],
    line: Number(match[2]),
  }));
  const colon = text.split(DELIMITERS).flatMap((word) => {
    const parts = word.split(':');
    return parts.slice(1).flatMap((next, index) => {
      const line = LEADING_LINE.exec(next)?.[0];
      return line === undefined
        ? []
        : [{ path: parts[index], line: Number(line) }];
    });
  });
  return [...python, ...colon];
}

/**
 * Lists what a test may be called in its source file: the reported name, the name without its arguments or
 * subtest, then the name with leading words dropped, for reports that put the group name in front.
 * @param name - The reported name of the test.
 * @returns The names to look for, the most exact first.
 * @example
 * const names = declaredNames('adds()');
 */
function declaredNames(name: string): string[] {
  // Cuts the arguments of `name(x:)`, the case of `name[1]` and a subtest.
  const bare = name.split(NAME_END, 1)[0].trim();
  const words = name.split(' ');
  const suffixes = words
    .slice(1)
    .map((_word, index) => words.slice(index + 1).join(' '));
  return [...new Set([name, bare, ...suffixes])].filter(Boolean);
}

/**
 * Finds the first line of a file that declares a test.
 * @param text - The content of the file.
 * @param names - The names to look for, the most exact first.
 * @returns The line number, or undefined when no name is declared.
 * @example
 * const line = findDeclaration("test('adds', run)", ['adds']);
 */
function findDeclaration(
  text: string,
  names: readonly string[],
): number | undefined {
  const lines = text.split(LINE_BREAK);
  return names
    .map((name) => {
      const literal = name.replaceAll(SPECIAL, String.raw`\$&`);
      const quoted = `['"\`]${literal}['"\`]`;
      const pattern = new RegExp(
        IDENTIFIER.test(name)
          ? String.raw`${quoted}|\b${literal}\s*\(`
          : quoted,
        'u',
      );
      return lines.findIndex((line) => pattern.test(line)) + 1;
    })
    .find((line) => line > 0);
}

/**
 * Keeps the files that share the most leading directories with the report, so that the right package of a
 * repository with several packages wins.
 * @param files - The candidate files.
 * @param report - The path of the result file.
 * @returns The nearest candidates.
 * @example
 * const nearest = nearestTo(['a/t.py', 'b/t.py'], 'a/junit.xml');
 */
function nearestTo(files: readonly string[], report: string): string[] {
  const home = normalizeFilePath(report).split('/');
  const shared = (file: string): number => {
    const parts = file.split('/');
    const first = parts.findIndex((part, index) => part !== home[index]);
    return first === -1 ? parts.length : first;
  };
  const best = Math.max(0, ...files.map((file) => shared(file)));
  return files.filter((file) => shared(file) === best);
}

/**
 * Finds where a test is declared, for reports that name no file, such as Swift and Dart. The class name
 * narrows the files first. A test found in more than one file is not located.
 * @param failure - The failed test.
 * @param trackedFiles - The files tracked by Git.
 * @returns The file and line of the declaration, or undefined.
 * @example
 * const location = await findTest(failure, ['test/a_test.dart']);
 */
async function findTest(
  failure: FailedTest,
  trackedFiles: readonly string[],
): Promise<SourceLocation | undefined> {
  const sources = trackedFiles.filter(
    (file) => SOURCE_FILE.test(file) && !DEPENDENCY.test(file),
  );
  const parts = (failure.group || failure.suite)
    .split(CLASS_SEPARATOR)
    .filter(Boolean);
  const named = sources.filter((file) => {
    const stem = file.slice(0, -path.extname(file).length);
    return [stem, stem.replace(TEST_SUFFIX, '')].some((candidate) =>
      `/${candidate}`.endsWith(`/${parts.join('/')}`),
    );
  });
  const sameName = sources.filter(
    (file) => path.basename(file, path.extname(file)) === parts.at(-1),
  );
  const inModule = sources.filter((file) =>
    path.dirname(file).split('/').includes(parts[0]),
  );
  const names = declaredNames(failure.name);
  // eslint-disable-next-line functional/no-loop-statements -- the tiers are tried in order and stop at the first hit
  for (const tier of [named, sameName, inModule, sources]) {
    const matches = await Promise.all(
      tier.map(async (file) => {
        const text = await readFile(file, 'utf8').catch(() => '');
        const line = findDeclaration(text, names);
        return line === undefined ? [] : [{ path: file, line }];
      }),
    );
    const found = matches.flat();
    const nearest = nearestTo(
      found.map((location) => location.path),
      failure.report,
    );
    if (nearest.length === 1) {
      return found.find((location) => location.path === nearest[0]);
    }
  }
  // The class names one file, but the test is not spelled out in it.
  const only = nearestTo(named, failure.report);
  return only.length === 1 ? { path: only[0], line: 1 } : undefined;
}

/**
 * Finds the source line of a failure: what the parser found, else the first frame of the trace that names a
 * tracked file, else the declaration of the test.
 * @param failure - The failed test.
 * @param trackedFiles - The files tracked by Git.
 * @returns The location relative to the working directory, or undefined when none is certain.
 * @example
 * const location = await locateFailure(failure, ['src/a.ts']);
 */
export async function locateFailure(
  failure: FailedTest,
  trackedFiles: readonly string[],
): Promise<SourceLocation | undefined> {
  const { path: file, line, details } = failure.error;
  if (file !== undefined && line !== undefined) {
    return { path: file, line };
  }
  const framed = details
    .split(LINE_BREAK)
    .flatMap((text) => framesOf(text))
    .map((frame) => {
      const found = findTrackedFile(frame.path, failure.suite, trackedFiles);
      return found === undefined
        ? undefined
        : { path: found, line: frame.line };
    })
    .find((location) => location !== undefined);
  return framed ?? findTest(failure, trackedFiles);
}

/**
 * Lists the failed tests of the parsed reports.
 * @param results - The parsed reports.
 * @returns The failed tests that carry an error.
 * @example
 * const failures = listFailures(results);
 */
function listFailures(results: readonly TestRunResult[]): FailedTest[] {
  return results.flatMap((run) =>
    run.suites.flatMap((suite) =>
      suite.groups.flatMap((group) =>
        group.tests.flatMap((test) =>
          test.result === 'failed' && test.error !== undefined
            ? [
                {
                  name: test.name,
                  group: group.name ?? '',
                  suite: suite.name,
                  report: run.path,
                  error: test.error,
                },
              ]
            : [],
        ),
      ),
    ),
  );
}

/**
 * Writes the text of an annotation, which has the same layout for every language: where the test is, then why
 * it failed.
 * @param failure - The failed test.
 * @param where - The file and line, or why there is none.
 * @returns The title and the message.
 * @example
 * const { title, message } = describe(failure, 'src/a.ts:3');
 */
export function describeFailure(
  failure: FailedTest,
  where: string,
): AnnotationText {
  const { message = '', details } = failure.error;
  const reason = details.includes(message.trim())
    ? details
    : `${message}\n${details}`;
  const lines = stripVTControlCharacters(reason)
    .trim()
    .split(LINE_BREAK)
    .slice(0, MESSAGE_LINES);
  const name = failure.name.trim();
  const context = (failure.group || failure.suite).trim();
  // Jest names the class of a test with no `describe` after the test itself.
  const parts = context === name ? [name] : [context, name].filter(Boolean);
  return {
    title: `Test failed: ${parts.join(' › ')}`,
    message: [where, '', ...lines].join('\n').trim(),
  };
}

/**
 * Emits one error annotation for each failed test. A test whose source cannot be found is still reported,
 * without a file and with the name of the result file.
 * @param results - The parsed reports.
 * @param trackedFiles - The files tracked by Git, relative to the working directory.
 * @param limit - The most annotations to emit.
 * @param workspace - The repository root, which annotation paths are relative to.
 * @returns The number of annotations emitted.
 * @example
 * await annotateFailures(results, trackedFiles, 10, process.env.GITHUB_WORKSPACE);
 */
export async function annotateFailures(
  results: readonly TestRunResult[],
  trackedFiles: readonly string[],
  limit: number,
  workspace: string = process.cwd(),
): Promise<number> {
  const relative = (file: string): string =>
    normalizeFilePath(path.relative(workspace, path.resolve(file)));
  const failures = listFailures(results).slice(0, limit);
  const locations = await Promise.all(
    failures.map(async (failure) => locateFailure(failure, trackedFiles)),
  );

  // eslint-disable-next-line functional/no-loop-statements -- each annotation is a write to the job log
  for (const [index, failure] of failures.entries()) {
    const location = locations[index];
    if (location === undefined) {
      info(`No source line found for '${failure.name}'`);
      const { title, message } = describeFailure(
        failure,
        `Source file not found. Result file: ${relative(failure.report)}`,
      );
      error(message, { title });
    } else {
      const file = relative(location.path);
      const { title, message } = describeFailure(
        failure,
        `${file}:${location.line}`,
      );
      error(message, { title, file, startLine: location.line });
    }
  }

  return failures.length;
}
