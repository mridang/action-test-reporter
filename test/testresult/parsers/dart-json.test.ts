/**
 * @file Tests the Dart JSON test result parser against its fixtures.
 */

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, test } from '@jest/globals';

import {
  DartJsonParser,
  FLUTTER_EXCEPTION_PRINT,
} from '../../../src/testresult/parsers/dart-json/dart-json-parser.js';
import { randomStrings, referencePattern } from '../helpers/fuzz.js';
import {
  DEFAULT_OPTIONS,
  getReport,
} from '../../../src/testresult/formatter/summary-formatter.js';
import { normalizeFilePath } from '../../../src/testresult/utils/path-utilities.js';
import { getDirname } from '../helpers/dir.js';
import type { ParseOptions } from '../../../src/testresult/test-parser.js';

const TESTS_FAILED_BADGE = /^!\[Tests failed\]/u;
const CUSTOM_TITLE_HEADING = /^# My Custom Title\n/u;

const testDir = getDirname(import.meta.url);

describe('dart-json tests', () => {
  test('produces empty test run result when there are no test cases', async () => {
    const fixturePath = path.join(
      testDir,
      '..',
      '__fixtures__',
      'empty',
      'dart-json.json',
    );
    const filePath = normalizeFilePath(
      path.relative(path.join(testDir, '..'), fixturePath),
    );
    const fileContent = await readFile(fixturePath, { encoding: 'utf8' });

    const opts: ParseOptions = {
      parseErrors: true,
      trackedFiles: [],
    };

    const parser = new DartJsonParser(opts);
    const result = await parser.parse(filePath, fileContent);
    expect(result.tests).toBe(0);
    expect(result.result).toBe('success');
  });

  test('matches report snapshot', async () => {
    const opts: ParseOptions = {
      parseErrors: true,
      trackedFiles: [
        'lib/main.dart',
        'test/main_test.dart',
        'test/second_test.dart',
      ],
    };

    const fixturePath = path.join(testDir, '../__fixtures__', 'dart-json.json');
    const outputPath = path.join(testDir, '../__outputs__', 'dart-json.md');
    const filePath = normalizeFilePath(
      path.relative(path.join(testDir, '..'), fixturePath),
    );
    const fileContent = await readFile(fixturePath, { encoding: 'utf8' });

    const parser = new DartJsonParser(opts);
    const result = await parser.parse(filePath, fileContent);
    expect(result).toMatchSnapshot();

    const report = getReport([result]);
    await mkdir(path.dirname(outputPath), { recursive: true });
    await writeFile(outputPath, report);
  });

  test('report from rrousselGit/provider test results matches snapshot', async () => {
    const fixturePath = path.join(
      testDir,
      '..',
      '__fixtures__',
      'external',
      'flutter',
      'provider-test-results.json',
    );
    const trackedFilesPath = path.join(
      testDir,
      '..',
      '__fixtures__',
      'external',
      'flutter',
      'files.txt',
    );
    const outputPath = path.join(
      testDir,
      '..',
      '__outputs__',
      'provider-test-results.md',
    );
    const filePath = normalizeFilePath(
      path.relative(path.join(testDir, '..'), fixturePath),
    );
    const fileContent = await readFile(fixturePath, { encoding: 'utf8' });

    const rawTrackedFiles = await readFile(trackedFilesPath, {
      encoding: 'utf8',
    });
    const trackedFiles = rawTrackedFiles.split(/\n\r?/gu);
    const opts: ParseOptions = {
      trackedFiles,
      parseErrors: true,
    };

    const parser = new DartJsonParser(opts);
    const result = await parser.parse(filePath, fileContent);
    expect(result).toMatchSnapshot();

    const report = getReport([result]);
    await mkdir(path.dirname(outputPath), { recursive: true });
    await writeFile(outputPath, report);
  });

  test('report does not include a title by default', async () => {
    const fixturePath = path.join(testDir, '../__fixtures__', 'dart-json.json');
    const filePath = normalizeFilePath(
      path.relative(path.join(testDir, '..'), fixturePath),
    );
    const fileContent = await readFile(fixturePath, { encoding: 'utf8' });

    const opts: ParseOptions = {
      parseErrors: true,
      trackedFiles: [],
    };

    const parser = new DartJsonParser(opts);
    const result = await parser.parse(filePath, fileContent);
    const report = getReport([result]);
    expect(report).toMatch(TESTS_FAILED_BADGE);
  });

  test.each([
    ['empty string', ''],
    ['space', ' '],
    ['tab', '\t'],
    ['newline', '\n'],
  ])(
    'report does not include a title when configured value is %s',
    async (_, reportTitle) => {
      const fixturePath = path.join(
        testDir,
        '../__fixtures__',
        'dart-json.json',
      );
      const filePath = normalizeFilePath(
        path.relative(path.join(testDir, '..'), fixturePath),
      );
      const fileContent = await readFile(fixturePath, { encoding: 'utf8' });

      const opts: ParseOptions = {
        parseErrors: true,
        trackedFiles: [],
      };

      const parser = new DartJsonParser(opts);
      const result = await parser.parse(filePath, fileContent);
      const report = getReport([result], {
        ...DEFAULT_OPTIONS,
        reportTitle,
      });
      expect(report).toMatch(TESTS_FAILED_BADGE);
    },
  );

  test('report includes a custom report title', async () => {
    const fixturePath = path.join(testDir, '../__fixtures__', 'dart-json.json');
    const filePath = normalizeFilePath(
      path.relative(path.join(testDir, '..'), fixturePath),
    );
    const fileContent = await readFile(fixturePath, { encoding: 'utf8' });

    const opts: ParseOptions = {
      parseErrors: true,
      trackedFiles: [],
    };

    const parser = new DartJsonParser(opts);
    const result = await parser.parse(filePath, fileContent);
    const report = getReport([result], {
      ...DEFAULT_OPTIONS,
      reportTitle: 'My Custom Title',
    });
    expect(report).toMatch(CUSTOM_TITLE_HEADING);
  });
});

describe('dart-json failure locations', () => {
  const tracked = ['test/a_test.dart'];
  const suite = 'file:///work/test/a_test.dart';
  const own = { url: suite, line: 4 };
  const helper = 'package:flutter_test/src/widget_tester.dart';

  test.each([
    ['the url and line of the test', own, ['test/a_test.dart', 4]],
    [
      'the root url and line of a helper',
      { url: helper, line: 171, root_url: suite, root_line: 9 },
      ['test/a_test.dart', 9],
    ],
    [
      'the suite file without a line for a helper with no root url',
      { url: helper, line: 171 },
      ['test/a_test.dart', null],
    ],
    [
      'the suite file without a line when the url is untracked',
      { url: 'file:///work/test/gone.dart', line: 3 },
      ['test/a_test.dart', null],
    ],
  ])('places a failure on %s', async (_, fields, expected) => {
    const events = [
      { type: 'suite', suite: { id: 0, path: 'test/a_test.dart' } },
      { type: 'group', group: { id: 1, suiteID: 0, testCount: 1 } },
      {
        type: 'testStart',
        time: 0,
        test: { id: 2, name: 't', suiteID: 0, groupIDs: [1], ...fields },
      },
      {
        type: 'error',
        testID: 2,
        error: 'boom',
        stackTrace: 'test/a_test.dart 99:5  main',
      },
      { type: 'testDone', testID: 2, result: 'error', time: 1 },
    ];
    const parser = new DartJsonParser({
      parseErrors: true,
      trackedFiles: tracked,
      workDir: '/work/',
    });
    const report = await parser.parse(
      'r.json',
      events.map((event) => JSON.stringify(event)).join('\n'),
    );
    const error = report.suites[0].groups[0].tests[0].error;

    expect([error?.path, error?.line ?? null]).toEqual(expected);
  });
});

describe('the Flutter exception pattern matches the original pattern', () => {
  const originalPrint = referencePattern(
    'ms',
    String.raw`^══╡ EXCEPTION CAUGHT BY FLUTTER TEST FRAMEWORK ╞═+\s+(.*)`,
    String.raw`\s+When the exception was thrown, this was the stack:`,
  );

  test('reads the same exception text from random prints', () => {
    const header = '══╡ EXCEPTION CAUGHT BY FLUTTER TEST FRAMEWORK ╞═';
    const marker = 'When the exception was thrown, this was the stack:';
    const samples = randomStrings(
      ['x', ' ', ' ', '\n', '\n', '═', marker, header, '\t'],
      60_000,
      9,
    );
    for (const sample of samples) {
      const match = originalPrint.exec(sample);
      const actual = FLUTTER_EXCEPTION_PRINT.exec(sample);
      expect({ sample, text: actual?.[1].trimStart() }).toEqual({
        sample,
        text: match?.[1],
      });
    }
  });

  test('stays fast on long adversarial input', () => {
    const started = Date.now();
    expect(
      FLUTTER_EXCEPTION_PRINT.exec(
        `══╡ EXCEPTION CAUGHT BY FLUTTER TEST FRAMEWORK ╞═${' '.repeat(200_000)}x`,
      ),
    ).toBeNull();
    expect(Date.now() - started).toBeLessThan(1000);
  });
});
