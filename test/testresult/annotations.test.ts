/**
 * @file Tests where the annotation of a failed test is put.
 */

import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  jest,
  test,
} from '@jest/globals';

const error = jest.fn();

// eslint-disable-next-line tslop/no-module-mocking -- @actions/core writes workflow commands to the job log, so the module is the only seam
jest.unstable_mockModule('@actions/core', () => ({
  error,
  info: jest.fn(),
  warning: jest.fn(),
}));

const { annotateFailures, describeFailure, locateFailure } =
  await import('../../src/testresult/annotations.js');
const { TestCaseResult, TestGroupResult, TestRunResult, TestSuiteResult } =
  await import('../../src/testresult/test-results.js');

const failure = (
  details: string,
  suite = 'suite',
  name = 't',
  group = '',
  report = 'junit.xml',
) => ({ name, group, suite, report, error: { details } });

/** One file of each language whose report can leave out the location. */
const SOURCES = {
  'Tests/CoreTests/ZzTests.swift': 'import Testing\n\n@Test func zzSpike() {}',
  'Tests/CoreTests/OtherTests.swift': '@Test func other() {}',
  'packages/core/test/zz_spike_test.dart':
    "void main() {\n  test('zz spike', f);\n}",
  'packages/core/test/auth_test.dart':
    "group('auth', () {\n  test('logs in', f);",
  'packages/api/test/zz_spike_test.dart': "test('zz spike', f);",
  'src/test/java/io/x/ZzSpikeTest.java':
    'class ZzSpikeTest {\n  void spike() {}\n}',
  'tests/test_zz.py': 'def test_zz(value):\n    assert value',
  'one/a.test.ts': "test('same', f);",
  'two/b.test.ts': "test('same', f);",
};

const home = process.cwd();
beforeAll(async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'locate-'));
  process.chdir(dir);
  await Promise.all(
    Object.entries(SOURCES).map(async ([file, text]) => {
      await mkdir(path.dirname(file), { recursive: true });
      await writeFile(file, text);
    }),
  );
  await mkdir('src', { recursive: true });
  await writeFile('src/a.ts', '');
});
afterAll(() => process.chdir(home));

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
  ])('reads a %s frame', async (_, details, file) => {
    await expect(locateFailure(failure(details), [file])).resolves.toEqual({
      path: file,
      line: 12,
    });
  });

  test('keeps the location the parser found', async () => {
    await expect(
      locateFailure(
        {
          ...failure('x.go:1'),
          error: { details: '', path: 'a', line: 4 },
        },
        [],
      ),
    ).resolves.toEqual({ path: 'a', line: 4 });
  });

  test('picks the file of the go package when names repeat', async () => {
    await expect(
      locateFailure(failure('a_test.go:2: x', 'example.com/m/two'), [
        'one/a_test.go',
        'two/a_test.go',
      ]),
    ).resolves.toEqual({ path: 'two/a_test.go', line: 2 });
  });

  test.each([
    ['an ambiguous name', 'a_test.go:2', ['one/a_test.go', 'two/a_test.go']],
    ['a dependency', 'node_modules/x/index.js:2', ['index.js']],
    ['no frame', 'expected 1 to be 2', ['src/a.ts']],
    ['a test declared twice', 'x', ['one/a.test.ts', 'two/b.test.ts']],
  ])('gives nothing for %s', async (_, details, files) => {
    await expect(
      locateFailure(failure(details, 'suite', 'same'), files),
    ).resolves.toBeUndefined();
  });

  test.each([
    [
      'swift',
      'zzSpike()',
      'CoreTests',
      'junit.xml',
      'Tests/CoreTests/ZzTests.swift',
      3,
    ],
    [
      'dart',
      'zz spike',
      'test.zz_spike',
      'packages/core/.out/junit.xml',
      'packages/core/test/zz_spike_test.dart',
      2,
    ],
    [
      'grouped dart',
      'auth logs in',
      'test.auth',
      'packages/core/.out/junit.xml',
      'packages/core/test/auth_test.dart',
      2,
    ],
    [
      'java',
      'spike()',
      'io.x.ZzSpikeTest',
      'junit.xml',
      'src/test/java/io/x/ZzSpikeTest.java',
      2,
    ],
    [
      'parametrized python',
      'test_zz[1]',
      'tests.test_zz',
      'junit.xml',
      'tests/test_zz.py',
      1,
    ],
    [
      'unspelled',
      'generated case',
      'io.x.ZzSpikeTest',
      'junit.xml',
      'src/test/java/io/x/ZzSpikeTest.java',
      1,
    ],
  ])(
    'finds the declaration of a %s test',
    async (_, name, group, report, file, line) => {
      await expect(
        locateFailure(
          failure('', 'suite', name, group, report),
          Object.keys(SOURCES),
        ),
      ).resolves.toEqual({ path: file, line });
    },
  );
});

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
  test('annotates the line with the location, the message and the name', async () => {
    await annotateFailures([run(1)], ['src/a.ts'], 10);

    expect(error).toHaveBeenCalledWith('src/a.ts:3\n\nboom\nat src/a.ts:3', {
      title: 'Test failed: group › case 0',
      file: 'src/a.ts',
      startLine: 3,
    });
  });

  test('names the result file when no source line is found', async () => {
    await annotateFailures([run(1)], [], 10);

    expect(error).toHaveBeenCalledWith(
      'Source file not found. Result file: r.xml\n\nboom\nat src/a.ts:3',
      { title: 'Test failed: group › case 0' },
    );
  });

  test('stops at the limit', async () => {
    await expect(annotateFailures([run(5)], ['src/a.ts'], 2)).resolves.toBe(2);
    expect(error).toHaveBeenCalledTimes(2);
  });

  test('writes paths relative to the repository root', async () => {
    await annotateFailures([run(1)], ['src/a.ts'], 10, `${process.cwd()}/..`);

    expect(error).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({
        file: `${process.cwd().split('/').at(-1)}/src/a.ts`,
      }),
    );
  });
});
