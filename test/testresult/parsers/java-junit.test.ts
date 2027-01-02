/**
 * @file Tests the JUnit test result parser against its fixtures.
 */

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, test } from '@jest/globals';

import { JavaJunitParser } from '../../../src/testresult/parsers/java-junit/java-junit-parser.js';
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

// eslint-disable-next-line sonarjs/max-lines-per-function -- one suite groups every fixture of this parser
describe('java-junit tests', () => {
  test('rejects XML that is not a JUnit report', async () => {
    const parser = new JavaJunitParser({ parseErrors: true, trackedFiles: [] });
    await expect(parser.parse('report.xml', '<report/>')).rejects.toThrow(
      'The XML content is not a JUnit report',
    );
  });

  test('produces empty test run result when there are no test cases', async () => {
    const fixturePath = path.join(
      testDir,
      '..',
      '__fixtures__',
      'empty',
      'java-junit.xml',
    );
    const filePath = normalizeFilePath(
      path.relative(path.join(testDir, '..'), fixturePath),
    );
    const fileContent = await readFile(fixturePath, { encoding: 'utf8' });

    const opts: ParseOptions = {
      parseErrors: true,
      trackedFiles: [],
    };

    const parser = new JavaJunitParser(opts);
    const result = await parser.parse(filePath, fileContent);
    expect(result.tests).toBe(0);
    expect(result.result).toBe('success');
  });

  test('report from apache/pulsar single suite test results matches snapshot', async () => {
    const fixturePath = path.join(
      testDir,
      '..',
      '__fixtures__',
      'external',
      'java',
      'TEST-org.apache.pulsar.AddMissingPatchVersionTest.xml',
    );
    const trackedFilesPath = path.join(
      testDir,
      '..',
      '__fixtures__',
      'external',
      'java',
      'files.txt',
    );
    const outputPath = path.join(
      testDir,
      '..',
      '__outputs__',
      'pulsar-test-results-no-merge.md',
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

    const parser = new JavaJunitParser(opts);
    const result = await parser.parse(filePath, fileContent);
    expect(result).toMatchSnapshot();

    const report = getReport([result]);
    await mkdir(path.dirname(outputPath), { recursive: true });
    await writeFile(outputPath, report);
  });

  test('report from apache/pulsar test results matches snapshot', async () => {
    const fixturePath = path.join(
      testDir,
      '..',
      '__fixtures__',
      'external',
      'java',
      'pulsar-test-report.xml',
    );
    const trackedFilesPath = path.join(
      testDir,
      '..',
      '__fixtures__',
      'external',
      'java',
      'files.txt',
    );
    const outputPath = path.join(
      testDir,
      '..',
      '__outputs__',
      'pulsar-test-results.md',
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

    const parser = new JavaJunitParser(opts);
    const result = await parser.parse(filePath, fileContent);
    expect(result).toMatchSnapshot();

    const report = getReport([result]);
    await mkdir(path.dirname(outputPath), { recursive: true });
    await writeFile(outputPath, report);
  });

  test('parses empty failures in test results', async () => {
    const fixturePath = path.join(
      testDir,
      '..',
      '__fixtures__',
      'external',
      'java',
      'empty_failures.xml',
    );
    const filePath = normalizeFilePath(
      path.relative(path.join(testDir, '..'), fixturePath),
    );
    const fileContent = await readFile(fixturePath, { encoding: 'utf8' });

    const trackedFiles: string[] = [];
    const opts: ParseOptions = {
      parseErrors: true,
      trackedFiles,
    };

    const parser = new JavaJunitParser(opts);
    const result = await parser.parse(filePath, fileContent);

    expect(result.result).toBe('failed');
    expect(result.failed).toBe(1);
  });

  test('report does not include a title by default', async () => {
    const fixturePath = path.join(
      testDir,
      '..',
      '__fixtures__',
      'junit-with-message.xml',
    );
    const filePath = normalizeFilePath(
      path.relative(path.join(testDir, '..'), fixturePath),
    );
    const fileContent = await readFile(fixturePath, { encoding: 'utf8' });

    const opts: ParseOptions = {
      parseErrors: true,
      trackedFiles: [],
    };

    const parser = new JavaJunitParser(opts);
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
        '..',
        '__fixtures__',
        'junit-with-message.xml',
      );
      const filePath = normalizeFilePath(
        path.relative(path.join(testDir, '..'), fixturePath),
      );
      const fileContent = await readFile(fixturePath, { encoding: 'utf8' });

      const opts: ParseOptions = {
        parseErrors: true,
        trackedFiles: [],
      };

      const parser = new JavaJunitParser(opts);
      const result = await parser.parse(filePath, fileContent);
      const report = getReport([result], {
        ...DEFAULT_OPTIONS,
        reportTitle,
      });
      expect(report).toMatch(TESTS_FAILED_BADGE);
    },
  );

  test('report includes a custom report title', async () => {
    const fixturePath = path.join(
      testDir,
      '..',
      '__fixtures__',
      'empty',
      'java-junit.xml',
    );
    const filePath = normalizeFilePath(
      path.relative(path.join(testDir, '..'), fixturePath),
    );
    const fileContent = await readFile(fixturePath, { encoding: 'utf8' });

    const opts: ParseOptions = {
      parseErrors: true,
      trackedFiles: [],
    };

    const parser = new JavaJunitParser(opts);
    const result = await parser.parse(filePath, fileContent);
    const report = getReport([result], {
      ...DEFAULT_OPTIONS,
      reportTitle: 'My Custom Title',
    });
    expect(report).toMatch(CUSTOM_TITLE_HEADING);
  });

  test('parses nested phpunit suites with leaf testcases', async () => {
    const fixturePath = path.join(
      testDir,
      '..',
      '__fixtures__',
      'phpunit-nested.xml',
    );
    const outputPath = path.join(
      testDir,
      '..',
      '__outputs__',
      'phpunit-nested.md',
    );
    const filePath = normalizeFilePath(
      path.relative(path.join(testDir, '..'), fixturePath),
    );
    const fileContent = await readFile(fixturePath, { encoding: 'utf8' });

    const opts: ParseOptions = {
      parseErrors: true,
      trackedFiles: [],
    };

    const parser = new JavaJunitParser(opts);
    const result = await parser.parse(filePath, fileContent);

    expect(result.passed).toBe(33);
    expect(result.failed).toBe(0);
    expect(result.skipped).toBe(0);
    expect(result.suites).toHaveLength(5);

    const report = getReport([result]);
    await mkdir(path.dirname(outputPath), { recursive: true });
    await writeFile(outputPath, report);
  });

  test.each([
    [
      'a file and line',
      'file="tests/test_a.py" line="7"',
      'tests/test_a.py',
      7,
    ],
    [
      'a file without a line',
      'file="tests/test_a.py"',
      'tests/test_a.py',
      null,
    ],
    ['an untracked file', 'file="gone.py" line="7"', null, null],
    ['no file, only a trace', '', null, null],
  ])(
    'places a failure that names %s',
    async (_case, attributes, tracked, expected) => {
      const parser = new JavaJunitParser({
        parseErrors: true,
        trackedFiles: ['tests/test_a.py', 'src/test/java/tests/Case.java'],
      });
      const report = await parser.parse(
        'junit.xml',
        `<testsuite name="s" tests="1" failures="1" time="0"><testcase classname="c" name="n" time="0" ${attributes}><failure message="m">at tests.Case.n(Case.java:2)</failure></testcase></testsuite>`,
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
      const parser = new JavaJunitParser({
        parseErrors: true,
        trackedFiles: ['test.js', 'com/example/MathTest.java'],
      });
      const report = await parser.parse(
        'r.xml',
        `<testsuite name="S"><testcase classname="com.example.MathTest" name="t" ${attributes}><failure>boom</failure></testcase></testsuite>`,
      );
      const error = report.suites[0]?.groups[0]?.tests[0]?.error;

      expect([error?.path ?? null, error?.line ?? null]).toStrictEqual([
        tracked,
        expected,
      ]);
    },
  );
});
