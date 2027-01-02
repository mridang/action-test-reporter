/**
 * @file Gives a failed JUnit test its file when the report names only its class.
 */

import { reportedLocation } from '../utils/path-utilities.js';
import { createGoFileFinder } from './go-file-finder.js';
import { createJavaFileFinder } from './java-file-finder.js';
import { createSourceReader } from './source-reader.js';
import { createSwiftFileFinder } from './swift-file-finder.js';
import type { ReportedLocation } from '../utils/path-utilities.js';

/** Returns the tracked file of a test, or undefined when it is not certain. */
export type FileFinder = (
  testClass: string,
  testName: string,
) => string | undefined;

/** The attributes of a JUnit test case that say where the test is. */
export interface TestCaseAttributes {
  readonly classname?: string;
  readonly name: string;
  readonly file?: string;
  readonly line?: string;
}

/**
 * Creates the finder that tries the rules of every language and answers only when they agree on one file.
 * @param trackedFiles - The files tracked by Git.
 * @param root - The directory the tracked paths are relative to.
 * @returns The finder.
 * @example
 * const find = createFileFinder(trackedFiles, '.');
 */
export function createFileFinder(
  trackedFiles: readonly string[],
  root: string,
): FileFinder {
  const read = createSourceReader(root);
  const finders = [
    createGoFileFinder(trackedFiles, read),
    createJavaFileFinder(trackedFiles),
    createSwiftFileFinder(trackedFiles, read),
  ];

  return (testClass, testName) => {
    const found = new Set(
      finders.flatMap((find) => find(testClass, testName) ?? []),
    );
    const [file] = found;
    return found.size === 1 ? file : undefined;
  };
}

/**
 * Places a test case. A `file` attribute always decides, even when it names no tracked file. Without one, the
 * file is found from the class and is annotated at line 1.
 * @param testCase - The attributes of the test case.
 * @param trackedFiles - The files tracked by Git.
 * @param findFile - Finds the file of a class.
 * @returns The place of the test, or undefined when there is none.
 * @example
 * const location = testCaseLocation(tc.$, trackedFiles, findFile);
 */
export function testCaseLocation(
  testCase: TestCaseAttributes,
  trackedFiles: readonly string[],
  findFile: FileFinder,
): ReportedLocation | undefined {
  if (testCase.file !== undefined) {
    return reportedLocation(testCase.file, testCase.line, trackedFiles);
  }
  const file = findFile(testCase.classname ?? '', testCase.name.trim());
  return file === undefined ? undefined : { path: file, line: 1 };
}
