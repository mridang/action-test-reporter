/**
 * @file Tests the TRX test result parser against its fixtures.
 */

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, test } from '@jest/globals';

import { DotnetTrxParser } from '../../../src/testresult/parsers/dotnet-trx/dotnet-trx-parser.js';
import {
  DEFAULT_OPTIONS,
  getReport,
} from '../../../src/testresult/formatter/summary-formatter.js';
import { normalizeFilePath } from '../../../src/testresult/utils/path-utilities.js';
import { getDirname } from '../helpers/dir.js';
import type { ReportOptions } from '../../../src/testresult/formatter/summary-formatter.js';
import type { ParseOptions } from '../../../src/testresult/test-parser.js';

const TESTS_FAILED_BADGE = /^!\[Tests failed\]/u;
const CUSTOM_TITLE_HEADING = /^# My Custom Title\n/u;

const testDir = getDirname(import.meta.url);

// eslint-disable-next-line sonarjs/max-lines-per-function -- one suite groups every fixture of this parser
describe('dotnet-trx tests', () => {
  test('produces empty test run result when there are no test cases', async () => {
    const fixturePath = path.join(
      testDir,
      '..',
      '__fixtures__',
      'empty',
      'dotnet-trx.trx',
    );
    const filePath = normalizeFilePath(
      path.relative(path.join(testDir, '..'), fixturePath),
    );
    const fileContent = await readFile(fixturePath, { encoding: 'utf8' });

    const opts: ParseOptions = {
      parseErrors: true,
      trackedFiles: [],
    };

    const parser = new DotnetTrxParser(opts);
    const result = await parser.parse(filePath, fileContent);
    expect(result.tests).toBe(0);
    expect(result.result).toBe('success');
  });

  test('produces empty test run result when TestDefinitions is empty', async () => {
    const fixturePath = path.join(
      testDir,
      '..',
      '__fixtures__',
      'empty',
      'dotnet-trx-empty-test-definitions.trx',
    );
    const filePath = normalizeFilePath(
      path.relative(path.join(testDir, '..'), fixturePath),
    );
    const fileContent = await readFile(fixturePath, { encoding: 'utf8' });

    const opts: ParseOptions = {
      parseErrors: true,
      trackedFiles: [],
    };

    const parser = new DotnetTrxParser(opts);
    const result = await parser.parse(filePath, fileContent);
    expect(result.tests).toBe(0);
    expect(result.result).toBe('success');
  });

  test.each([['dotnet-trx'], ['dotnet-xunitv3']])(
    'matches %s report snapshot',
    async (reportName) => {
      const fixturePath = path.join(
        testDir,
        '../__fixtures__',
        `${reportName}.trx`,
      );
      const outputPath = path.join(testDir, '__outputs__', `${reportName}.md`);
      const filePath = normalizeFilePath(
        path.relative(path.join(testDir, '..'), fixturePath),
      );
      const fileContent = await readFile(fixturePath, { encoding: 'utf8' });

      const opts: ParseOptions = {
        parseErrors: true,
        trackedFiles: [
          'DotnetTests.Unit/Calculator.cs',
          'DotnetTests.XUnitTests/CalculatorTests.cs',
          'DotnetTests.XUnitV3Tests/FixtureTests.cs',
        ],
      };

      const parser = new DotnetTrxParser(opts);
      const result = await parser.parse(filePath, fileContent);
      expect(result).toMatchSnapshot();

      const report = getReport([result]);
      await mkdir(path.dirname(outputPath), { recursive: true });
      await writeFile(outputPath, report);
    },
  );

  test('matches report snapshot (only failed tests)', async () => {
    const fixturePath = path.join(testDir, '../__fixtures__', 'dotnet-trx.trx');
    const outputPath = path.join(
      testDir,
      '..',
      '__outputs__',
      'dotnet-trx-only-failed.md',
    );
    const filePath = normalizeFilePath(
      path.relative(path.join(testDir, '..'), fixturePath),
    );
    const fileContent = await readFile(fixturePath, { encoding: 'utf8' });

    const opts: ParseOptions = {
      parseErrors: true,
      trackedFiles: [
        'DotnetTests.Unit/Calculator.cs',
        'DotnetTests.XUnitTests/CalculatorTests.cs',
      ],
    };

    const parser = new DotnetTrxParser(opts);
    const result = await parser.parse(filePath, fileContent);
    expect(result).toMatchSnapshot();

    const reportOptions: ReportOptions = {
      ...DEFAULT_OPTIONS,
      listSuites: 'all',
      listTests: 'failed',
    };
    const report = getReport([result], reportOptions);
    await mkdir(path.dirname(outputPath), { recursive: true });
    await writeFile(outputPath, report);
  });

  test('report from FluentValidation test results matches snapshot', async () => {
    const fixturePath = path.join(
      testDir,
      '..',
      '__fixtures__',
      'external',
      'FluentValidation.Tests.trx',
    );
    const outputPath = path.join(
      testDir,
      '..',
      '__outputs__',
      'fluent-validation-test-results.md',
    );
    const filePath = normalizeFilePath(
      path.relative(path.join(testDir, '..'), fixturePath),
    );
    const fileContent = await readFile(fixturePath, { encoding: 'utf8' });

    const opts: ParseOptions = {
      trackedFiles: [],
      parseErrors: true,
    };

    const parser = new DotnetTrxParser(opts);
    const result = await parser.parse(filePath, fileContent);
    expect(result).toMatchSnapshot();

    const report = getReport([result]);
    await mkdir(path.dirname(outputPath), { recursive: true });
    await writeFile(outputPath, report);
  });

  test('report from SilentNotes test results matches snapshot', async () => {
    const fixturePath = path.join(
      testDir,
      '..',
      '__fixtures__',
      'external',
      'SilentNotes.trx',
    );
    const outputPath = path.join(
      testDir,
      '..',
      '__outputs__',
      'silent-notes-test-results.md',
    );
    const filePath = normalizeFilePath(
      path.relative(path.join(testDir, '..'), fixturePath),
    );
    const fileContent = await readFile(fixturePath, { encoding: 'utf8' });

    const opts: ParseOptions = {
      trackedFiles: [],
      parseErrors: true,
    };

    const parser = new DotnetTrxParser(opts);
    const result = await parser.parse(filePath, fileContent);
    expect(result).toMatchSnapshot();

    const report = getReport([result]);
    await mkdir(path.dirname(outputPath), { recursive: true });
    await writeFile(outputPath, report);
  });

  test('report does not include a title by default', async () => {
    const fixturePath = path.join(testDir, '../__fixtures__', 'dotnet-trx.trx');
    const filePath = normalizeFilePath(
      path.relative(path.join(testDir, '..'), fixturePath),
    );
    const fileContent = await readFile(fixturePath, { encoding: 'utf8' });

    const opts: ParseOptions = {
      parseErrors: true,
      trackedFiles: [],
    };

    const parser = new DotnetTrxParser(opts);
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
        'dotnet-trx.trx',
      );
      const filePath = normalizeFilePath(
        path.relative(path.join(testDir, '..'), fixturePath),
      );
      const fileContent = await readFile(fixturePath, { encoding: 'utf8' });

      const opts: ParseOptions = {
        parseErrors: true,
        trackedFiles: [],
      };

      const parser = new DotnetTrxParser(opts);
      const result = await parser.parse(filePath, fileContent);
      const report = getReport([result], {
        ...DEFAULT_OPTIONS,
        reportTitle,
      });
      expect(report).toMatch(TESTS_FAILED_BADGE);
    },
  );

  test('report includes a custom report title', async () => {
    const fixturePath = path.join(testDir, '../__fixtures__', 'dotnet-trx.trx');
    const filePath = normalizeFilePath(
      path.relative(path.join(testDir, '..'), fixturePath),
    );
    const fileContent = await readFile(fixturePath, { encoding: 'utf8' });

    const opts: ParseOptions = {
      parseErrors: true,
      trackedFiles: [],
    };

    const parser = new DotnetTrxParser(opts);
    const result = await parser.parse(filePath, fileContent);
    const report = getReport([result], {
      ...DEFAULT_OPTIONS,
      reportTitle: 'My Custom Title',
    });
    expect(report).toMatch(CUSTOM_TITLE_HEADING);
  });
});

describe('dotnet-trx failure locations', () => {
  test('takes no file or line from a stack trace', async () => {
    const parser = new DotnetTrxParser({
      parseErrors: true,
      trackedFiles: ['a.cs'],
      workDir: '/work/',
    });
    const report = await parser.parse(
      'r.trx',
      '<TestRun><Times start="2024-01-01T00:00:00.000+00:00" finish="2024-01-01T00:00:01.000+00:00"/><TestDefinitions><UnitTest id="1"><TestMethod className="C"/></UnitTest></TestDefinitions><Results><UnitTestResult testId="1" testName="t" outcome="Failed"><Output><ErrorInfo><Message>boom</Message><StackTrace>at C.T() in /work/a.cs:line 3</StackTrace></ErrorInfo></Output></UnitTestResult></Results></TestRun>',
    );

    expect(report.suites[0].groups[0].tests[0].error).toStrictEqual({
      message: 'boom\nat C.T() in /work/a.cs:line 3',
      details: 'boom\nat C.T() in /work/a.cs:line 3',
    });
  });
});
