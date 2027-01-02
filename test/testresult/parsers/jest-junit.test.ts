/**
 * @file Tests the Jest JUnit test result parser against its fixtures.
 */

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, test } from '@jest/globals';

import { JestJunitParser } from '../../../src/testresult/parsers/jest-junit/jest-junit-parser.js';
import {
  DEFAULT_OPTIONS,
  getReport,
} from '../../../src/testresult/formatter/summary-formatter.js';
import { normalizeFilePath } from '../../../src/testresult/utils/path-utilities.js';
import { getDirname } from '../helpers/dir.js';
import type { ParseOptions } from '../../../src/testresult/test-parser.js';

const TESTS_FAILED_BADGE = /^!\[Tests failed\]/u;
const CUSTOM_TITLE_HEADING = /^# My Custom Title\n/u;
const SUMMARY_HEADING = /^## 1 passed, 4 failed and 1 skipped\n/u;
const CUSTOM_TITLE_WITH_SUMMARY =
  /^# My Custom Title\n## 1 passed, 4 failed and 1 skipped\n/u;
const NOT_JEST_JUNIT_REPORT = /Not a Jest JUnit report/u;

const testDir = getDirname(import.meta.url);

// eslint-disable-next-line sonarjs/max-lines-per-function -- one suite groups every fixture of this parser
describe('jest-junit tests', () => {
  test('rejects nested junit suites (e.g. phpunit structure)', async () => {
    const fixturePath = path.join(
      testDir,
      '..',
      '__fixtures__',
      'phpunit-nested.xml',
    );
    const filePath = normalizeFilePath(
      path.relative(path.join(testDir, '..'), fixturePath),
    );
    const fileContent = await readFile(fixturePath, { encoding: 'utf8' });

    const opts: ParseOptions = {
      parseErrors: true,
      trackedFiles: [],
    };

    const parser = new JestJunitParser(opts);
    await expect(parser.parse(filePath, fileContent)).rejects.toThrow(
      NOT_JEST_JUNIT_REPORT,
    );
  });

  test('produces empty test run result when there are no test cases in the testsuites element', async () => {
    const fixturePath = path.join(
      testDir,
      '..',
      '__fixtures__',
      'empty',
      'jest-junit.xml',
    );
    const filePath = normalizeFilePath(
      path.relative(path.join(testDir, '..'), fixturePath),
    );
    const fileContent = await readFile(fixturePath, { encoding: 'utf8' });

    const opts: ParseOptions = {
      parseErrors: true,
      trackedFiles: [],
    };

    const parser = new JestJunitParser(opts);
    const result = await parser.parse(filePath, fileContent);
    expect(result.tests).toBe(0);
    expect(result.result).toBe('success');
  });

  test('produces empty test run result when there are no test cases in a nested testsuite element', async () => {
    const fixturePath = path.join(
      testDir,
      '..',
      '__fixtures__',
      'empty',
      'jest-junit-empty-testsuite.xml',
    );
    const filePath = normalizeFilePath(
      path.relative(path.join(testDir, '..'), fixturePath),
    );
    const fileContent = await readFile(fixturePath, { encoding: 'utf8' });

    const opts: ParseOptions = {
      parseErrors: true,
      trackedFiles: [],
    };

    const parser = new JestJunitParser(opts);
    const result = await parser.parse(filePath, fileContent);
    expect(result.tests).toBe(0);
    expect(result.result).toBe('success');
  });

  test('durations are zero when testsuites and testsuite elements have no time attribute', async () => {
    const fixturePath = path.join(
      testDir,
      '..',
      '__fixtures__',
      'jest-junit-missing-time.xml',
    );
    const filePath = normalizeFilePath(
      path.relative(path.join(testDir, '..'), fixturePath),
    );
    const fileContent = await readFile(fixturePath, { encoding: 'utf8' });

    const opts: ParseOptions = {
      parseErrors: true,
      trackedFiles: [],
    };

    const parser = new JestJunitParser(opts);
    const result = await parser.parse(filePath, fileContent);
    expect(result.time).toBe(0);
    expect(result.suites[0].time).toBe(0);
  });

  test('report from ./reports/jest test results matches snapshot', async () => {
    const fixturePath = path.join(testDir, '../__fixtures__', 'jest-junit.xml');
    const outputPath = path.join(testDir, '../__outputs__', 'jest-junit.md');
    const filePath = normalizeFilePath(
      path.relative(path.join(testDir, '..'), fixturePath),
    );
    const fileContent = await readFile(fixturePath, { encoding: 'utf8' });

    const opts: ParseOptions = {
      parseErrors: true,
      trackedFiles: [
        '__tests__/main.test.js',
        '__tests__/second.test.js',
        'lib/main.js',
      ],
    };

    const parser = new JestJunitParser(opts);
    const result = await parser.parse(filePath, fileContent);
    expect(result).toMatchSnapshot();

    const report = getReport([result]);
    await mkdir(path.dirname(outputPath), { recursive: true });
    await writeFile(outputPath, report);
  });

  test('report from facebook/jest test results matches snapshot', async () => {
    const fixturePath = path.join(
      testDir,
      '..',
      '__fixtures__',
      'external',
      'jest',
      'jest-test-results.xml',
    );
    const trackedFilesPath = path.join(
      testDir,
      '..',
      '__fixtures__',
      'external',
      'jest',
      'files.txt',
    );
    const outputPath = path.join(
      testDir,
      '..',
      '__outputs__',
      'jest-test-results.md',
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
      parseErrors: true,
      trackedFiles,
    };

    const parser = new JestJunitParser(opts);
    const result = await parser.parse(filePath, fileContent);
    expect(result).toMatchSnapshot();

    const report = getReport([result]);
    await mkdir(path.dirname(outputPath), { recursive: true });
    await writeFile(outputPath, report);
  });

  test('report from #235 testing react components named <ComponentName />', async () => {
    const fixturePath = path.join(
      testDir,
      '..',
      '__fixtures__',
      'external',
      'jest',
      'jest-react-component-test-results.xml',
    );
    const trackedFilesPath = path.join(
      testDir,
      '..',
      '__fixtures__',
      'external',
      'jest',
      'files.txt',
    );
    const outputPath = path.join(
      testDir,
      '..',
      '__outputs__',
      'jest-react-component-test-results.md',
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
      parseErrors: true,
      trackedFiles,
    };

    const parser = new JestJunitParser(opts);
    const result = await parser.parse(filePath, fileContent);
    expect(result).toMatchSnapshot();

    const report = getReport([result]);
    await mkdir(path.dirname(outputPath), { recursive: true });
    await writeFile(outputPath, report);
  });

  test('parsing ESLint report without timing information works - PR #134', async () => {
    const fixturePath = path.join(
      testDir,
      '..',
      '__fixtures__',
      'jest-junit-eslint.xml',
    );
    const outputPath = path.join(
      testDir,
      '..',
      '__outputs__',
      'jest-junit-eslint.md',
    );
    const filePath = normalizeFilePath(
      path.relative(path.join(testDir, '..'), fixturePath),
    );
    const fileContent = await readFile(fixturePath, { encoding: 'utf8' });

    const opts: ParseOptions = {
      parseErrors: true,
      trackedFiles: ['test.js'],
    };

    const parser = new JestJunitParser(opts);
    const result = await parser.parse(filePath, fileContent);
    expect(result).toMatchSnapshot();

    const report = getReport([result]);
    await mkdir(path.dirname(outputPath), { recursive: true });
    await writeFile(outputPath, report);
  });

  test('parsing junit report with message succeeds', async () => {
    const fixturePath = path.join(
      testDir,
      '..',
      '__fixtures__',
      'junit-with-message.xml',
    );
    const outputPath = path.join(
      testDir,
      '..',
      '__outputs__',
      'junit-with-message.md',
    );
    const filePath = normalizeFilePath(
      path.relative(path.join(testDir, '..'), fixturePath),
    );
    const fileContent = await readFile(fixturePath, { encoding: 'utf8' });

    const opts: ParseOptions = {
      parseErrors: true,
      trackedFiles: ['test.js'],
    };

    const parser = new JestJunitParser(opts);
    const result = await parser.parse(filePath, fileContent);
    expect(result).toMatchSnapshot();

    const report = getReport([result]);
    await mkdir(path.dirname(outputPath), { recursive: true });
    await writeFile(outputPath, report);
  });

  test('report does not include a title by default', async () => {
    const fixturePath = path.join(testDir, '../__fixtures__', 'jest-junit.xml');
    const filePath = normalizeFilePath(
      path.relative(path.join(testDir, '..'), fixturePath),
    );
    const fileContent = await readFile(fixturePath, { encoding: 'utf8' });

    const opts: ParseOptions = {
      parseErrors: true,
      trackedFiles: [],
    };

    const parser = new JestJunitParser(opts);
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
        'jest-junit.xml',
      );
      const filePath = normalizeFilePath(
        path.relative(path.join(testDir, '..'), fixturePath),
      );
      const fileContent = await readFile(fixturePath, { encoding: 'utf8' });

      const opts: ParseOptions = {
        parseErrors: true,
        trackedFiles: [],
      };

      const parser = new JestJunitParser(opts);
      const result = await parser.parse(filePath, fileContent);
      const report = getReport([result], {
        ...DEFAULT_OPTIONS,
        reportTitle,
      });
      expect(report).toMatch(TESTS_FAILED_BADGE);
    },
  );

  test('report includes a custom report title', async () => {
    const fixturePath = path.join(testDir, '../__fixtures__', 'jest-junit.xml');
    const filePath = normalizeFilePath(
      path.relative(path.join(testDir, '..'), fixturePath),
    );
    const fileContent = await readFile(fixturePath, { encoding: 'utf8' });

    const opts: ParseOptions = {
      parseErrors: true,
      trackedFiles: [],
    };

    const parser = new JestJunitParser(opts);
    const result = await parser.parse(filePath, fileContent);
    const report = getReport([result], {
      ...DEFAULT_OPTIONS,
      reportTitle: 'My Custom Title',
    });
    expect(report).toMatch(CUSTOM_TITLE_HEADING);
  });

  test('report ignores collapsed setting when configured to always', async () => {
    const fixturePath = path.join(testDir, '../__fixtures__', 'jest-junit.xml');
    const filePath = normalizeFilePath(
      path.relative(path.join(testDir, '..'), fixturePath),
    );
    const fileContent = await readFile(fixturePath, { encoding: 'utf8' });

    const opts: ParseOptions = {
      parseErrors: true,
      trackedFiles: [],
    };

    const parser = new JestJunitParser(opts);
    const result = await parser.parse(filePath, fileContent);
    const report = getReport([result], {
      ...DEFAULT_OPTIONS,
      collapsed: 'always',
    });
    expect(report).not.toContain(
      '<details><summary>Expand for details</summary>',
    );
    expect(report).not.toContain('</details>');
  });

  test('report is not collapsed when configured to never', async () => {
    const fixturePath = path.join(testDir, '../__fixtures__', 'jest-junit.xml');
    const filePath = normalizeFilePath(
      path.relative(path.join(testDir, '..'), fixturePath),
    );
    const fileContent = await readFile(fixturePath, { encoding: 'utf8' });

    const opts: ParseOptions = {
      parseErrors: true,
      trackedFiles: [],
    };

    const parser = new JestJunitParser(opts);
    const result = await parser.parse(filePath, fileContent);
    const report = getReport([result], {
      ...DEFAULT_OPTIONS,
      collapsed: 'never',
    });
    expect(report).not.toContain(
      '<details><summary>Expand for details</summary>',
    );
    expect(report).not.toContain('</details>');
  });

  test('report stays expanded when all tests pass even with auto collapse', async () => {
    const fixturePath = path.join(
      testDir,
      '..',
      '__fixtures__',
      'jest-junit-eslint.xml',
    );
    const filePath = normalizeFilePath(
      path.relative(path.join(testDir, '..'), fixturePath),
    );
    const fileContent = await readFile(fixturePath, { encoding: 'utf8' });

    const opts: ParseOptions = {
      parseErrors: true,
      trackedFiles: [],
    };

    const parser = new JestJunitParser(opts);
    const result = await parser.parse(filePath, fileContent);

    expect(result.failed).toBe(0);

    const report = getReport([result], {
      ...DEFAULT_OPTIONS,
      collapsed: 'auto',
    });

    expect(report).not.toContain(
      '<details><summary>Expand for details</summary>',
    );
    expect(report).not.toContain('</details>');
  });

  test('report stays expanded when tests fail even with auto collapse', async () => {
    const fixturePath = path.join(testDir, '../__fixtures__', 'jest-junit.xml');
    const filePath = normalizeFilePath(
      path.relative(path.join(testDir, '..'), fixturePath),
    );
    const fileContent = await readFile(fixturePath, { encoding: 'utf8' });

    const opts: ParseOptions = {
      parseErrors: true,
      trackedFiles: [],
    };

    const parser = new JestJunitParser(opts);
    const result = await parser.parse(filePath, fileContent);

    expect(result.failed).toBeGreaterThan(0);

    const report = getReport([result], {
      ...DEFAULT_OPTIONS,
      collapsed: 'auto',
    });

    expect(report).not.toContain(
      '<details><summary>Expand for details</summary>',
    );
    expect(report).not.toContain('</details>');
  });

  test('report includes the short summary', async () => {
    const fixturePath = path.join(testDir, '../__fixtures__', 'jest-junit.xml');
    const filePath = normalizeFilePath(
      path.relative(path.join(testDir, '..'), fixturePath),
    );
    const fileContent = await readFile(fixturePath, { encoding: 'utf8' });

    const opts: ParseOptions = {
      parseErrors: true,
      trackedFiles: [],
    };

    const parser = new JestJunitParser(opts);
    const result = await parser.parse(filePath, fileContent);
    const shortSummary = '1 passed, 4 failed and 1 skipped';
    const report = getReport([result], DEFAULT_OPTIONS, shortSummary);
    expect(report).toMatch(SUMMARY_HEADING);
  });

  test('report includes a custom report title and short summary', async () => {
    const fixturePath = path.join(testDir, '../__fixtures__', 'jest-junit.xml');
    const filePath = normalizeFilePath(
      path.relative(path.join(testDir, '..'), fixturePath),
    );
    const fileContent = await readFile(fixturePath, { encoding: 'utf8' });

    const opts: ParseOptions = {
      parseErrors: true,
      trackedFiles: [],
    };

    const parser = new JestJunitParser(opts);
    const result = await parser.parse(filePath, fileContent);
    const shortSummary = '1 passed, 4 failed and 1 skipped';
    const report = getReport(
      [result],
      {
        ...DEFAULT_OPTIONS,
        reportTitle: 'My Custom Title',
      },
      shortSummary,
    );
    expect(report).toMatch(CUSTOM_TITLE_WITH_SUMMARY);
  });

  test('keeps the message of a failure element that has no body', async () => {
    const parser = new JestJunitParser({ parseErrors: true, trackedFiles: [] });
    const result = await parser.parse(
      'r.xml',
      '<testsuites><testsuite name="S"><testcase classname="C" name="t"><failure message="boom" /></testcase></testsuite></testsuites>',
    );

    expect(result.suites[0].groups[0].tests[0].error).toEqual({
      details: '',
      message: 'boom',
    });
  });

  test.each([
    ['a file, as jest-junit writes it', 'file="test.js"', 'test.js', null],
    [
      'a file and line, as pytest writes them',
      'file="test.js" line="7"',
      'test.js',
      7,
    ],
    ['an untracked file', 'file="gone.js" line="7"', null, null],
    ['no file, only a trace', '', null, null],
  ])(
    'places a failure that names %s',
    async (_case, attributes, tracked, expected) => {
      const parser = new JestJunitParser({
        parseErrors: true,
        trackedFiles: ['test.js'],
      });
      const report = await parser.parse(
        'r.xml',
        `<testsuites><testsuite name="S"><testcase classname="C" name="t" ${attributes}><failure>at run (${process.cwd()}/test.js:3:5)</failure></testcase></testsuite></testsuites>`,
      );
      const error = report.suites[0]?.groups[0]?.tests[0]?.error;

      expect([error?.path ?? null, error?.line ?? null]).toEqual([
        tracked,
        expected,
      ]);
    },
  );

  test.each([
    ['no file, by its class', '', 'com/example/MathTest.java', 1],
    ['a file, which wins over the class', 'file="test.js"', 'test.js', null],
    ['an untracked file, which still wins', 'file="gone.js"', null, null],
  ])(
    'places a failure that names %s',
    async (_case, attributes, tracked, expected) => {
      const parser = new JestJunitParser({
        parseErrors: true,
        trackedFiles: ['test.js', 'com/example/MathTest.java'],
      });
      const report = await parser.parse(
        'r.xml',
        `<testsuites><testsuite name="S"><testcase classname="com.example.MathTest" name="t" ${attributes}><failure>boom</failure></testcase></testsuite></testsuites>`,
      );
      const error = report.suites[0]?.groups[0]?.tests[0]?.error;

      expect([error?.path ?? null, error?.line ?? null]).toStrictEqual([
        tracked,
        expected,
      ]);
    },
  );
});
