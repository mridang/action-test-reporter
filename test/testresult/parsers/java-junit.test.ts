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
    ['a relative file', 'tests/test_a.py', '7', 'tests/test_a.py', 7],
    ['an absolute file', '/home/w/tests/test_a.py', '7', 'tests/test_a.py', 7],
    ['a file below a subdirectory', 'test_a.py', '7', 'tests/test_a.py', 7],
    ['no line attribute', 'tests/test_a.py', '', 'tests/test_a.py', 2],
    ['a line of zero', 'tests/test_a.py', '0', 'tests/test_a.py', 2],
    ['an untracked file', 'gone.py', '7', 'tests/test_a.py', 2],
  ])(
    'places a failure that names %s',
    async (_case, file, line, tracked, expected) => {
      const parser = new JavaJunitParser({
        parseErrors: true,
        trackedFiles: ['tests/test_a.py'],
      });
      const attribute = line === '' ? '' : ` line="${line}"`;
      const report = await parser.parse(
        'junit.xml',
        `<testsuite name="s" tests="1" failures="1" time="0"><testcase classname="c" name="n" time="0" file="${file}"${attribute}><failure message="m">at tests.Case.n(test_a.py:2)</failure></testcase></testsuite>`,
      );
      const error = report.suites[0]?.groups[0]?.tests[0]?.error;

      expect([error?.path, error?.line]).toEqual([tracked, expected]);
    },
  );
});
