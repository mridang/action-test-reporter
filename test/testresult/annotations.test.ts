/**
 * @file Tests where the annotation of a failed test is put.
 */

import { beforeEach, describe, expect, jest, test } from '@jest/globals';

const error = jest.fn();

// eslint-disable-next-line tslop/no-module-mocking -- @actions/core writes workflow commands to the job log, so the module is the only seam
jest.unstable_mockModule('@actions/core', () => ({
  error,
  info: jest.fn(),
  warning: jest.fn(),
}));

const { annotateFailures, locateFailure } =
  await import('../../src/testresult/annotations.js');
const { TestCaseResult, TestGroupResult, TestRunResult, TestSuiteResult } =
  await import('../../src/testresult/test-results.js');

const failure = (details: string, suite = 'suite') => ({
  title: 't',
  suite,
  error: { details },
});

const run = (count: number) =>
  new TestRunResult('r.xml', [
    new TestSuiteResult('suite', [
      new TestGroupResult(
        'group',
        Array.from(
          { length: count },
          (_, index) =>
            new TestCaseResult(`case ${index}`, 'failed', 1, {
              details: 'at src/a.ts:3',
              message: 'boom',
            }),
        ),
      ),
    ]),
  ]);

beforeEach(() => error.mockClear());

describe('locateFailure', () => {
  test.each([
    ['go', 'a_test.go:12: boom', 'pkg/a_test.go'],
    ['pytest', 'tests/test_a.py:12: AssertionError', 'tests/test_a.py'],
    ['python', 'File "/w/tests/test_a.py", line 12, in t', 'tests/test_a.py'],
    ['php', '/w/tests/ATest.php:12', 'tests/ATest.php'],
    ['ruby', "# ./spec/a_spec.rb:12:in 'x'", 'spec/a_spec.rb'],
    ['swift', '/w/Tests/ATests.swift:12: error', 'Tests/ATests.swift'],
    ['rust', 'panicked at src/lib.rs:12:5:', 'src/lib.rs'],
  ])('reads a %s frame', (_, details, file) => {
    expect(locateFailure(failure(details), [file])).toEqual({
      path: file,
      line: 12,
    });
  });

  test('keeps the location the parser found', () => {
    expect(
      locateFailure(
        {
          ...failure('x.go:1'),
          error: { details: '', path: 'a', line: 4 },
        },
        [],
      ),
    ).toEqual({ path: 'a', line: 4 });
  });

  test('picks the file of the go package when names repeat', () => {
    expect(
      locateFailure(failure('a_test.go:2: x', 'example.com/m/two'), [
        'one/a_test.go',
        'two/a_test.go',
      ]),
    ).toEqual({ path: 'two/a_test.go', line: 2 });
  });

  test.each([
    ['an ambiguous name', 'a_test.go:2', ['one/a_test.go', 'two/a_test.go']],
    ['an untracked file', 'node_modules/x/y.js:2', ['src/y.js']],
    ['no frame', 'expected 1 to be 2', ['src/a.ts']],
  ])('gives nothing for %s', (_, details, files) => {
    expect(locateFailure(failure(details), files)).toBeUndefined();
  });
});

describe('annotateFailures', () => {
  test('annotates the line with the message and the test name', () => {
    annotateFailures([run(1)], ['src/a.ts'], 10);

    expect(error).toHaveBeenCalledWith('boom', {
      title: 'group › case 0',
      file: 'src/a.ts',
      startLine: 3,
    });
  });

  test('stops at the limit', () => {
    expect(annotateFailures([run(5)], ['src/a.ts'], 2)).toBe(2);
    expect(error).toHaveBeenCalledTimes(2);
  });

  test('writes paths relative to the repository root', () => {
    annotateFailures([run(1)], ['src/a.ts'], 10, `${process.cwd()}/..`);

    expect(error).toHaveBeenCalledWith(
      'boom',
      expect.objectContaining({
        file: `${process.cwd().split('/').at(-1)}/src/a.ts`,
      }),
    );
  });
});
