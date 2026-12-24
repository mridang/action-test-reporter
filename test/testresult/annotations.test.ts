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

const { annotateFailures, describeFailure } =
  await import('../../src/testresult/annotations.js');
const { TestCaseResult, TestGroupResult, TestRunResult, TestSuiteResult } =
  await import('../../src/testresult/test-results.js');

const failure = (details: string, suite = 'suite', name = 't', group = '') => ({
  name,
  group,
  suite,
  report: 'junit.xml',
  error: { details },
});

const run = (count: number, location: { path?: string; line?: number }) =>
  new TestRunResult('r.xml', [
    new TestSuiteResult('suite', [
      new TestGroupResult(
        'group',
        Array.from(
          { length: count },
          (_, index) =>
            new TestCaseResult(`case ${index}`, 'failed', 1, {
              ...location,
              details: 'at src/b.ts:9',
              message: 'boom',
            }),
        ),
      ),
    ]),
  ]);

beforeEach(() => error.mockClear());

describe('describeFailure', () => {
  test.each([
    ['joins the message and the trace', 'boom', 'at x', 'a:1\n\nboom\nat x'],
    [
      'does not repeat the message',
      'boom',
      'Error: boom',
      'a:1\n\nError: boom',
    ],
    ['strips colours', '', '\u001B[31mred\u001B[39m', 'a:1\n\nred'],
    ['keeps the location alone', '', '', 'a:1'],
  ])('%s', (_, message, details, expected) => {
    expect(
      describeFailure({ ...failure(''), error: { message, details } }, 'a:1')
        .message,
    ).toBe(expected);
  });
});

describe('describeFailure titles', () => {
  test.each([
    ['joins the group and the name', 'G', 'Test failed: G › adds'],
    ['uses the suite without a group', '', 'Test failed: suite › adds'],
    ['does not say the name twice', ' adds', 'Test failed: adds'],
  ])('%s', (_, group, title) => {
    expect(
      describeFailure(failure('', 'suite', 'adds', group), 'a:1').title,
    ).toBe(title);
  });
});

describe('annotateFailures', () => {
  test.each([
    [
      'the file and line of the report',
      { path: 'src/a.ts', line: 3 },
      'src/a.ts:3',
      { file: 'src/a.ts', startLine: 3 },
    ],
    [
      'line 1 of the file when the report names no line',
      { path: 'src/a.ts' },
      'src/a.ts:1',
      { file: 'src/a.ts', startLine: 1 },
    ],
    [
      'no file, whatever the trace says',
      {},
      'Source file not found. Result file: r.xml',
      {},
    ],
  ])('annotates %s', (_, location, where, properties) => {
    annotateFailures([run(1, location)], 10);

    expect(error.mock.calls).toStrictEqual([
      [
        `${where}\n\nboom\nat src/b.ts:9`,
        { title: 'Test failed: group › case 0', ...properties },
      ],
    ]);
  });

  test('stops at the limit', () => {
    expect(annotateFailures([run(5, {})], 2)).toBe(2);
    expect(error).toHaveBeenCalledTimes(2);
  });

  test('writes paths relative to the repository root', () => {
    annotateFailures([run(1, { path: 'src/a.ts' })], 10, `${process.cwd()}/..`);

    expect(error).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({
        file: `${process.cwd().split('/').at(-1)}/src/a.ts`,
      }),
    );
  });
});
