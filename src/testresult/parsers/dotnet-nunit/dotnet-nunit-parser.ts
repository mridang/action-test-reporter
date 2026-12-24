/**
 * @file Parses NUnit XML test results from .NET test runs.
 */

import { parseStringPromise } from 'xml2js';
import { isRecord } from '../../../record-guard.js';

import {
  TestRunResult,
  TestSuiteResult,
  TestGroupResult,
  TestCaseResult,
} from '../../test-results.js';
import type { TestExecutionResult, TestCaseError } from '../../test-results.js';
import type { NunitReport, TestCase, TestSuite } from './dotnet-nunit-types.js';
import type { ParseOptions, TestParser } from '../../test-parser.js';

/**
 * Tells whether a parsed value has the root structure of an NUnit report.
 * @param value - The parsed value.
 * @returns True when the value has the expected root.
 * @example
 * const supported = isNunitReport(parsed);
 */
function isNunitReport(value: unknown): value is NunitReport {
  return isRecord(value) && isRecord(value['test-run']);
}

/**
 * Parser for NUnit XML reports produced by .NET test runners.
 */
export class DotnetNunitParser implements TestParser {
  constructor(readonly options: ParseOptions) {}

  async parse(path: string, content: string): Promise<TestRunResult> {
    const ju = await this.getNunitReport(path, content);
    return this.getTestRunResult(path, ju);
  }

  private async getNunitReport(
    path: string,
    content: string,
  ): Promise<NunitReport> {
    try {
      const report: unknown = await parseStringPromise(content);
      if (!isNunitReport(report)) {
        throw new TypeError('The XML content is not an NUnit report');
      }
      return report;
    } catch (error) {
      throw new Error(`Invalid XML at ${path}\n\n${String(error)}`, {
        cause: error,
      });
    }
  }

  private getTestRunResult(path: string, nunit: NunitReport): TestRunResult {
    const time = Number.parseFloat(nunit['test-run'].$.duration) * 1000;

    const entries = this.collectTestCases(
      [],
      nunit['test-run']['test-suite'],
    ).map(({ suitePath, testCase }) => {
      const suitesWithoutTheories = suitePath.filter(
        (suite) => suite.$.type !== 'Theory',
      );
      return {
        suiteName: suitesWithoutTheories
          .slice(0, -1)
          .map((suite) => suite.$.name)
          .join('.'),
        groupName: suitesWithoutTheories.at(-1)!.$.name,
        result: new TestCaseResult(
          testCase.$.name,
          this.getTestExecutionResult(testCase),
          Number.parseFloat(testCase.$.duration) * 1000,
          this.getTestCaseError(testCase),
        ),
      };
    });

    const suites = Array.from(
      new Set(entries.map((entry) => entry.suiteName)),
      (suiteName) => {
        const inSuite = entries.filter(
          (entry) => entry.suiteName === suiteName,
        );
        return new TestSuiteResult(
          suiteName,
          Array.from(
            new Set(inSuite.map((entry) => entry.groupName)),
            (groupName) =>
              new TestGroupResult(
                groupName,
                inSuite
                  .filter((entry) => entry.groupName === groupName)
                  .map((entry) => entry.result),
              ),
          ),
        );
      },
    );

    return new TestRunResult(path, suites, time);
  }

  private collectTestCases(
    suitePath: TestSuite[],
    testSuites: TestSuite[] | undefined,
  ): { suitePath: TestSuite[]; testCase: TestCase }[] {
    return (testSuites ?? []).flatMap((suite) => {
      const path = [...suitePath, suite];
      return [
        ...this.collectTestCases(path, suite['test-suite']),
        ...(suite['test-case'] ?? []).map((testCase) => ({
          suitePath: path,
          testCase,
        })),
      ];
    });
  }

  private getTestExecutionResult(test: TestCase): TestExecutionResult {
    if (test.$.result === 'Failed' || test.failure) {
      return 'failed';
    }
    if (test.$.result === 'Skipped') {
      return 'skipped';
    }
    return 'success';
  }

  private getTestCaseError(tc: TestCase): TestCaseError | undefined {
    if (!this.options.parseErrors || !tc.failure || tc.failure.length === 0) {
      return undefined;
    }

    const details = tc.failure[0];
    return {
      message:
        details.message && details.message.length > 0 ? details.message[0] : '',
      details:
        details['stack-trace'] && details['stack-trace'].length > 0
          ? details['stack-trace'][0]
          : '',
    };
  }
}
