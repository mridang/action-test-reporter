/**
 * @file Puts a GitHub annotation on the source line of every failed test.
 */

import path from 'node:path';

import { error } from '@actions/core';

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

export interface SourceLocation {
  readonly path: string;
  readonly line: number;
}

export interface FailedTest {
  readonly title: string;
  readonly suite: string;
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
 * Finds the source line of a failure: what the parser found, else the first frame of the trace that names a
 * tracked file.
 * @param failure - The failed test.
 * @param trackedFiles - The files tracked by Git.
 * @returns The location relative to the working directory, or undefined when the trace names none.
 * @example
 * const location = locateFailure(failure, ['src/a.ts']);
 */
export function locateFailure(
  failure: FailedTest,
  trackedFiles: readonly string[],
): SourceLocation | undefined {
  const { path: file, line, details } = failure.error;
  if (file !== undefined && line !== undefined) {
    return { path: file, line };
  }
  return details
    .split(LINE_BREAK)
    .flatMap((text) => framesOf(text))
    .map((frame) => {
      const found = findTrackedFile(frame.path, failure.suite, trackedFiles);
      return found === undefined
        ? undefined
        : { path: found, line: frame.line };
    })
    .find((location) => location !== undefined);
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
                  title: [group.name, test.name].filter(Boolean).join(' › '),
                  suite: suite.name,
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
 * Emits one error annotation for each failed test whose source line is known.
 * @param results - The parsed reports.
 * @param trackedFiles - The files tracked by Git, relative to the working directory.
 * @param limit - The most annotations to emit.
 * @param workspace - The repository root, which annotation paths are relative to.
 * @returns The number of annotations emitted.
 * @example
 * annotateFailures(results, trackedFiles, 10, process.env.GITHUB_WORKSPACE);
 */
export function annotateFailures(
  results: readonly TestRunResult[],
  trackedFiles: readonly string[],
  limit: number,
  workspace: string = process.cwd(),
): number {
  const located = listFailures(results)
    .flatMap((failure) => {
      const location = locateFailure(failure, trackedFiles);
      return location === undefined ? [] : [{ ...failure, location }];
    })
    .slice(0, limit);

  // eslint-disable-next-line functional/no-loop-statements -- each annotation is a write to the job log
  for (const { title, location, error: cause } of located) {
    const message = (cause.message || cause.details)
      .trim()
      .split(LINE_BREAK)
      .slice(0, MESSAGE_LINES)
      .join('\n');
    error(message || title, {
      title,
      file: normalizeFilePath(
        path.relative(workspace, path.resolve(location.path)),
      ),
      startLine: location.line,
    });
  }

  return located.length;
}
