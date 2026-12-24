/**
 * @file Parses the JSON event stream written by the Dart test runner.
 */

import {
  getBasePath,
  normalizeFilePath,
  reportedLocation,
} from '../../utils/path-utilities.js';
import {
  TestRunResult,
  TestSuiteResult,
  TestGroupResult,
  TestCaseResult,
} from '../../test-results.js';
import { isRecord } from '../../../record-guard.js';
import {
  isSuiteEvent,
  isGroupEvent,
  isTestStartEvent,
  isTestDoneEvent,
  isErrorEvent,
  isDoneEvent,
  isMessageEvent,
} from './dart-json-types.js';
import type { ParseOptions, TestParser } from '../../test-parser.js';

import type {
  ReportEvent,
  Suite,
  Group,
  TestStartEvent,
  TestDoneEvent,
  ErrorEvent,
  MessageEvent,
} from './dart-json-types.js';

import type { TestExecutionResult, TestCaseError } from '../../test-results.js';

/**
 * Tells whether a parsed value has the root structure of a Dart report event.
 * @param value - The parsed value.
 * @returns True when the value has the expected root.
 * @example
 * const supported = isReportEvent(parsed);
 */
function isReportEvent(value: unknown): value is ReportEvent {
  return isRecord(value) && typeof value.type === 'string';
}

const USELESS_MESSAGE_PATTERN =
  /^Test failed\. See exception logs above\.\nThe test description was:/mu;

/**
 * Captures the exception text of a Flutter test print. A single whitespace character separates the text from its
 * surroundings in the pattern, which keeps the scan linear, so callers trim the leading whitespace of the capture.
 */
export const FLUTTER_EXCEPTION_PRINT =
  /^══╡ EXCEPTION CAUGHT BY FLUTTER TEST FRAMEWORK ╞═+\s(.*)\sWhen the exception was thrown, this was the stack:/msu;

class TestRun {
  constructor(
    readonly path: string,
    readonly suites: TestSuite[],
    readonly success: boolean,
    readonly time: number,
  ) {}
}

class TestSuite {
  constructor(
    readonly suite: Suite,
    readonly groups: TestGroup[],
  ) {}
}

class TestGroup {
  constructor(
    readonly group: Group,
    readonly tests: TestCase[],
  ) {}
}

class TestCase {
  constructor(
    readonly testStart: TestStartEvent,
    readonly testDone?: TestDoneEvent,
    readonly error?: ErrorEvent,
    readonly print: MessageEvent[] = [],
  ) {
    this.groupId = testStart.test.groupIDs.at(-1)!;
  }
  readonly groupId: number;

  get result(): TestExecutionResult {
    if (this.testDone?.skipped) {
      return 'skipped';
    }
    if (this.testDone?.result === 'success') {
      return 'success';
    }

    if (
      this.testDone?.result === 'error' ||
      this.testDone?.result === 'failure'
    ) {
      return 'failed';
    }

    return undefined;
  }

  get time(): number {
    return this.testDone === undefined
      ? 0
      : this.testDone.time - this.testStart.time;
  }
}

/**
 * Parser for JSON test result streams emitted by Dart and Flutter test runners.
 * Auto-detects whether the output is from Dart or Flutter based on stack trace patterns.
 */
export class DartJsonParser implements TestParser {
  assumedWorkDir: string | undefined;

  constructor(readonly options: ParseOptions) {}

  async parse(path: string, content: string): Promise<TestRunResult> {
    const tr = this.getTestRun(path, content);
    return this.getTestRunResult(tr);
  }

  private getTestRun(path: string, content: string): TestRun {
    const lines = content.split(/\n\r?/gu);
    const events = lines
      .map((text, index) => {
        if (text.trim() === '') {
          return null;
        }
        try {
          const event: unknown = JSON.parse(text);
          if (!isReportEvent(event)) {
            throw new TypeError('The line is not a Dart report event');
          }
          return event;
        } catch (error) {
          const columnNumber = isRecord(error) ? error.columnNumber : undefined;
          const col =
            typeof columnNumber === 'number' ? `:${columnNumber}` : '';
          throw new Error(
            `Invalid JSON at ${path}:${index + 1}${col}\n\n${String(error)}`,
            { cause: error },
          );
        }
      })
      .filter(
        (reportEvent): reportEvent is ReportEvent => reportEvent !== null,
      );

    const doneEvent = events.findLast((reportEvent) =>
      isDoneEvent(reportEvent),
    );
    const testStarts = events
      .filter((reportEvent) => isTestStartEvent(reportEvent))
      .filter((reportEvent) => reportEvent.test.url !== null);
    const testDones = new Map(
      events
        .filter((reportEvent) => isTestDoneEvent(reportEvent))
        .map((reportEvent) => [reportEvent.testID, reportEvent]),
    );
    const testErrors = new Map(
      events
        .filter((reportEvent) => isErrorEvent(reportEvent))
        .map((reportEvent) => [reportEvent.testID, reportEvent]),
    );
    const messages = events.filter((reportEvent) =>
      isMessageEvent(reportEvent),
    );
    const tests = testStarts.map(
      (testStart) =>
        new TestCase(
          testStart,
          testDones.get(testStart.test.id),
          testErrors.get(testStart.test.id),
          messages.filter((message) => message.testID === testStart.test.id),
        ),
    );
    const groups = events
      .filter((reportEvent) => isGroupEvent(reportEvent))
      .map((reportEvent) => reportEvent.group)
      .toSorted((a, b) => a.id - b.id);
    const suites = events
      .filter((reportEvent) => isSuiteEvent(reportEvent))
      .map((reportEvent) => reportEvent.suite)
      .toSorted((a, b) => a.id - b.id)
      .map(
        (suite) =>
          new TestSuite(
            suite,
            groups
              .filter((group) => group.suiteID === suite.id)
              .map(
                (group) =>
                  new TestGroup(
                    group,
                    tests.filter(
                      (test) =>
                        test.testStart.test.suiteID === suite.id &&
                        test.groupId === group.id,
                    ),
                  ),
              ),
          ),
      );

    return new TestRun(
      path,
      suites,
      doneEvent?.success ?? false,
      doneEvent?.time ?? 0,
    );
  }

  private getTestRunResult(tr: TestRun): TestRunResult {
    const suites = tr.suites.map(
      (s) =>
        new TestSuiteResult(
          this.getRelativePath(s.suite.path),
          this.getGroups(s),
        ),
    );

    return new TestRunResult(tr.path, suites, tr.time);
  }

  private getGroups(suite: TestSuite): TestGroupResult[] {
    const groups = suite.groups
      .filter((grp) => grp.tests.length > 0)
      .toSorted((a, b) => (a.group.line ?? 0) - (b.group.line ?? 0));

    return groups.map((group) => {
      const tests = group.tests
        .toSorted(
          (a, b) => (a.testStart.test.line ?? 0) - (b.testStart.test.line ?? 0),
        )
        .filter((tc) => !tc.testDone?.hidden)
        .map((tc) => {
          const error = this.getError(suite, tc);
          const testName =
            group.group.name !== undefined &&
            tc.testStart.test.name.startsWith(group.group.name)
              ? tc.testStart.test.name.slice(group.group.name.length).trim()
              : tc.testStart.test.name.trim();
          return new TestCaseResult(testName, tc.result, tc.time, error);
        });
      return new TestGroupResult(group.group.name, tests);
    });
  }

  private getError(
    testSuite: TestSuite,
    test: TestCase,
  ): TestCaseError | undefined {
    if (!this.options.parseErrors || !test.error) {
      return undefined;
    }

    const { trackedFiles } = this.options;
    const stackTrace = test.error.stackTrace;
    const print = test.print
      .filter((p) => p.messageType === 'print')
      .map((p) => p.message)
      .join('\n');
    const details = [print, stackTrace]
      .filter((text) => text !== '')
      .join('\n');
    const message = this.getErrorMessage(test.error.error, print);
    // A test declared through a helper of another package, such as `testWidgets`, has that package in `url`
    // and the test file in `root_url`.
    const { root_url, root_line, url, line } = test.testStart.test;
    const own = url?.startsWith('package:') ? undefined : url;
    const declared = reportedLocation(
      root_url || own,
      root_url ? root_line : line,
      trackedFiles,
    );
    const location =
      declared ??
      reportedLocation(testSuite.suite.path, undefined, trackedFiles);

    return {
      ...location,
      message,
      details,
    };
  }

  private getErrorMessage(message: string, print: string): string {
    // Try Flutter-specific error extraction (works for both Dart and Flutter)
    const uselessMessageRe = USELESS_MESSAGE_PATTERN;
    if (uselessMessageRe.test(message)) {
      const match = FLUTTER_EXCEPTION_PRINT.exec(print);
      if (match !== null) {
        return match[1].trimStart();
      }
    }

    return message || print;
  }

  private getRelativePath(path: string): string {
    const prefix = 'file://';
    const normalized = normalizeFilePath(
      path.startsWith(prefix) ? path.slice(prefix.length) : path,
    );
    const workDir = this.getWorkDir(normalized);
    return workDir !== undefined && normalized.startsWith(workDir)
      ? normalized.slice(workDir.length)
      : normalized;
  }

  private getWorkDir(path: string): string | undefined {
    return (
      this.options.workDir ??
      this.assumedWorkDir ??
      (this.assumedWorkDir = getBasePath(path, this.options.trackedFiles))
    );
  }
}
