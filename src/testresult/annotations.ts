/**
 * @file Puts a GitHub annotation on every failed test, on the file and line the parser gave it.
 */

import path from 'node:path';
import { stripVTControlCharacters } from 'node:util';

import { error, info } from '@actions/core';

import { normalizeFilePath } from './utils/path-utilities.js';
import type { TestCaseError, TestRunResult } from './test-results.js';

const LINE_BREAK = /\r?\n/u;
const MESSAGE_LINES = 20;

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
 * Emits one error annotation for each failed test, on the file and line the report names, or at line 1 when it
 * names no line. A test with no named file is still reported, with the name of the result file.
 * @param results - The parsed reports.
 * @param limit - The most annotations to emit.
 * @param workspace - The repository root, which annotation paths are relative to.
 * @returns The number of annotations emitted.
 * @example
 * annotateFailures(results, 10, process.env.GITHUB_WORKSPACE);
 */
export function annotateFailures(
  results: readonly TestRunResult[],
  limit: number,
  workspace: string = process.cwd(),
): number {
  const relative = (file: string): string =>
    normalizeFilePath(path.relative(workspace, path.resolve(file)));
  const failures = listFailures(results).slice(0, limit);

  // eslint-disable-next-line functional/no-loop-statements -- each annotation is a write to the job log
  for (const failure of failures) {
    // A report that names a file and no line is annotated at the top of the file.
    const { path: named, line = 1 } = failure.error;
    if (named === undefined) {
      info(`No source file found for '${failure.name}'`);
      const { title, message } = describeFailure(
        failure,
        `Source file not found. Result file: ${relative(failure.report)}`,
      );
      error(message, { title });
    } else {
      const file = relative(named);
      const { title, message } = describeFailure(failure, `${file}:${line}`);
      error(message, { title, file, startLine: line });
    }
  }

  return failures.length;
}
