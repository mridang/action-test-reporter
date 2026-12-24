/**
 * @file Tests the go test JSON parser against its fixtures.
 */

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, test } from '@jest/globals';

import { GolangJsonParser } from '../../../src/testresult/parsers/golang-json/golang-json-parser.js';
import { getReport } from '../../../src/testresult/formatter/summary-formatter.js';
import { normalizeFilePath } from '../../../src/testresult/utils/path-utilities.js';
import { getDirname } from '../helpers/dir.js';
import type { ParseOptions } from '../../../src/testresult/test-parser.js';

const testDir = getDirname(import.meta.url);

describe('golang-json tests', () => {
  test('report from ./reports/dotnet test results matches snapshot', async () => {
    const fixturePath = path.join(
      testDir,
      '../__fixtures__',
      'golang-json.json',
    );
    const outputPath = path.join(testDir, '../__outputs__', 'golang-json.md');
    const filePath = normalizeFilePath(
      path.relative(path.join(testDir, '..'), fixturePath),
    );
    const fileContent = await readFile(fixturePath, { encoding: 'utf8' });

    const opts: ParseOptions = {
      parseErrors: true,
      trackedFiles: ['calculator.go', 'calculator_test.go'],
    };

    const parser = new GolangJsonParser(opts);
    const result = await parser.parse(filePath, fileContent);
    expect(result).toMatchSnapshot();

    const report = getReport([result]);
    await mkdir(path.dirname(outputPath), { recursive: true });
    await writeFile(outputPath, report);
  });

  test('takes no file or line from the output of a test', async () => {
    const parser = new GolangJsonParser({
      parseErrors: true,
      trackedFiles: ['a_test.go'],
    });
    const events = [
      { Action: 'output', Output: '=== RUN TestA\n' },
      { Action: 'output', Output: 'a_test.go:3: boom\n' },
      { Action: 'output', Output: '--- FAIL: TestA\n' },
      { Action: 'fail', Elapsed: 0 },
    ].map((event) => JSON.stringify({ Package: 'p', Test: 'TestA', ...event }));
    const report = await parser.parse('r.json', events.join('\n'));

    expect(report.suites[0].groups[0].tests[0].error).toStrictEqual({
      message: 'a_test.go:3: boom\n',
      details: 'a_test.go:3: boom\n',
    });
  });
});
