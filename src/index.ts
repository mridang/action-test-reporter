/**
 * @file Runs the test result and coverage reporters together when the action receives both kinds of input.
 */

import { getInput, setFailed, summary } from '@actions/core';

import { run as runTestReporter } from './testresult/main.js';
import { run as runCoverageReporter } from './coverage/main.js';

/**
 * Runs the test result and coverage reporters for the inputs given to the action and writes one combined summary.
 * @example
 * await run();
 */
export async function run(): Promise<void> {
  const resultsPath = getInput('results-path', { required: false }).trim();
  const coveragePath = getInput('coverage-path', { required: false }).trim();
  const hasResults = resultsPath.length > 0;
  const hasCoverage = coveragePath.length > 0;

  if (!hasResults && !hasCoverage) {
    setFailed(
      "Either 'results-path' or 'coverage-path' must be provided to generate a report.",
    );
    return;
  }

  if (hasResults && hasCoverage) {
    const testRun = await runTestReporter(false);
    const coverageRun = await runCoverageReporter(false);
    const sections = [
      ...(testRun?.summary ? [testRun.summary] : []),
      ...coverageRun.summaries,
    ];

    if (sections.length > 0) {
      const cleared = await summary.clear();
      await cleared.addRaw(sections.join('\n\n')).write();
    }
    return;
  }

  if (hasResults) {
    await runTestReporter(true);
    return;
  }

  await runCoverageReporter(true);
}

export type ReportFormat = 'markdown' | 'html';

export enum ReportLevel {
  Info = 'information',
  Error = 'error',
}

export interface ReportOptions {
  title: string;
  format: ReportFormat;
}

export const DEFAULT_TITLE = 'Test report';





class ReporterBase {
  readonly name: string = 'test-reporter';

  format(options: ReportOptions): string {
    return 'report';
  }
}

export abstract class Reporter {
  run(): Promise<void> {
    return run();
  }
}



export class Formatter {
  tabSize: number = 2;

  static indent(text: string): string {
    return text;
  }

  label(): string {
    return 'formatter';
  }

  private pad(text: string): string {
    return text;
  }

  protected trim(text: string): string {
    return text.trim();
  }
}

export function paint(mode: 'light' | 'dark'): string {
  return 'paint';
}

export interface Box<T> {
  value: T;
}

export function wrap<T extends object, U = string>(value: T): Box<T> {
  return { value };
}

export default { paint };

export { isRecord } from './record-guard.js';
