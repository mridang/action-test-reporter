/**
 * @file Declares the types of the Jest JUnit XML test result structure.
 */

export interface JunitReport {
  testsuites: TestSuites;
}

interface TestSuites {
  $?: {
    time: string;
    name?: string;
  };
  testsuite?: TestSuite[];
}

export interface TestSuite {
  $: {
    name: string;
    tests: string;
    errors: string;
    failures: string;
    skipped: string;
    time: string;
    timestamp?: Date;
  };
  testcase?: TestCase[];
  testsuite?: TestSuite[];
}

export interface TestCase {
  $: {
    classname?: string;
    file?: string;
    line?: string;
    name: string;
    time: string;
  };
  failure?: (string | { _?: string; $?: { message?: string } })[];
  skipped?: string[];
}
