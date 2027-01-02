# Test Reporter GitHub Action

A GitHub Action that parses test results and coverage files from popular tools and publishes a rich summary to the GitHub Actions log.

## Features

- Test results: Auto-detects `dart-json`, `dotnet-nunit`, `dotnet-trx`, `flutter-json`, `golang-json`, `java-junit`, `jest-junit`, `mocha-json`, `python-xunit`, `rspec-json`, and `swift-xunit`.
- Coverage: Auto-detects `clover`, `cobertura`, `gcov`, `gocover`, `jacoco`, `lcov`, and `llvm-cov` (JSON export, e.g. SwiftPM).
- Writes directly to the Actions summary (no tokens required) with badges and tables.
- Handles large suites with an optional summary-only mode.
- Annotates failed tests on the file and line that the report names, or on the file of the test class when a JUnit report of a Go, Java or Swift test names none. It never reads them out of stack traces.

## Why?

- **Immediate Feedback**: See your code coverage directly in the GitHub Actions summary for every push or pull request, without needing to navigate to an external service.
- **Improved Developer Experience**: The clear, hierarchical report with direct links to uncovered lines helps developers quickly identify and address gaps in test coverage.
- **Simplified CI/CD**: Avoids the complexity and potential security concerns of sending coverage data to third-party sites, making it a great solution for both open-source and private repositories.
- **Self-Contained**: The action is entirely self-contained and does not require any external services to function, keeping your CI/CD pipeline simple and secure.

## Usage

Provide `results-path` for tests, `coverage-path` for coverage, or both to combine them in one summary. The action fails if neither input is set.

```yaml
name: Test

on:
  push:
    branches: [main]
  pull_request:
    branches: [main]

jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - run: npm ci
      - run: npm test -- --coverage
        env:
          JEST_JUNIT_ADD_FILE_ATTRIBUTE: 'true'
      - name: Publish test and coverage report
        uses: mridang/action-test-reporter@v1
        with:
          name: Unit tests
          results-path: ./.out/junit.xml
          coverage-path: coverage/lcov.info
```

### Inputs

- `name` (optional, default `tests`): Label for the report section.
- `results-path` (optional): Comma-separated glob of result files (all must share the same format). The format is auto-detected. Provide when you want to publish test results.
- `list-suites` / `list-tests` (optional, default `all`): `all`, `failed`, or `none`.
- `max-annotations` (optional, default `10`): The most failed tests to annotate (max `50`, `0` turns it off). The title is `Test failed: <group> › <test>`, and the message starts with `file:line`. See [Annotations](#annotations).
- `upload-results` (optional, default `true`): Stores the result files as the artifact `test-results-<job>` for 14 days.
- `fail-on-error` (optional, default `true`): Fail the workflow step when any test failed.
- `fail-on-empty` (optional, default `true`): Fail the workflow step when no test or coverage results were found.
- `working-directory` (optional, default `.`): Base directory for globs.
- `report-title` (optional): Title added above the badge.
- `only-summary` (optional, default `false`): Skip suite/test details and render only the top-level table.
- `badge-title` (optional, default `tests`): Custom text for the summary badge.
- `collapsed` (optional, default `auto`): `auto`, `always`, or `never` to control whether details are collapsed.
- `coverage-path` (optional): Comma-separated glob of coverage reports.

### Annotations

The file and line of an annotation come from fields of the report, and never from failure messages or stack traces. A report that names a file and no line is annotated at line 1. A failed test with no file is still annotated, but not on a file.

| Report                                      | File and line in the annotation                                     |
| ------------------------------------------- | ------------------------------------------------------------------- |
| `rspec-json`                                | File and line where the example is declared                         |
| `dart-json`, `flutter-json`                 | File and line where the test is declared                            |
| JUnit XML from PHPUnit or unittest          | The `file` and `line` of the test case                              |
| JUnit XML from pytest                       | The `file` and `line` with `junit_family=xunit1`, otherwise none    |
| `jest-junit`                                | File at line 1 with `JEST_JUNIT_ADD_FILE_ATTRIBUTE=true`, else none |
| `mocha-json`                                | File at line 1                                                      |
| JUnit XML from Go, such as gotestsum        | The `_test.go` file that declares the test function, at line 1      |
| JUnit XML from Java                         | The `.java` file of the class, at line 1                            |
| JUnit XML from Swift Testing or XCTest      | The file of the suite, at line 1                                    |
| `golang-json`, `dotnet-trx`, `dotnet-nunit` | None                                                                |

When a JUnit test case has no `file` attribute, the action finds the file from `classname` and `name` among the files Git tracks, and the repository must be checked out. A `file` attribute always wins. If no file or more than one fits, there is no file.

- **Go**: the `classname` is the import path of the package. The module line of `go.mod` gives the folder, and `go.mod` must be at or below `working-directory`.
- **Java**: `com.example.MathTest` is `com/example/MathTest.java`, and a nested `Outer$Inner` is the file of `Outer`. Classes without a package, Kotlin and Scala are left alone.
- **Swift**: the `classname` is the module and suite types, and only files in a folder named after the module are searched. The file that declares the test in the suite wins, then the suite's declaration, then an extension of it. Tests outside a suite are left alone.

Rust reports get no file.

### Outputs

Outputs are populated when test results are processed.

- `conclusion`: `success` or `failure` derived from the parsed results.
- `passed`, `failed`, `skipped`: Aggregate test counts.
- `time`: Total runtime of all parsed reports (ms).

## Known Issues

- **Monorepos**: Support for monorepos can be limited, especially when trying to generate a single report for multiple sub-projects. The `working-directory` input can help, but a more comprehensive solution is planned.
- **Multiple Reports**: The action currently only accepts a single path in the `coverage-path` input. It does not support merging multiple coverage reports from different test suites or formats into one summary.
- **File Discovery**: The action does not support heuristics to figure out which file is the coverage file. For now, you must specify it explicitly using the `coverage-path` input.

## Useful Links

- [GitHub Actions Documentation](https://docs.github.com/en/actions): The official documentation for GitHub Actions.
- [Code Coverage](https://en.wikipedia.org/wiki/Code_coverage): An explanation of the principles behind code coverage.

## Contributing

If you have suggestions for how this app could be improved, or
want to report a bug, open an issue—we'd love all and any
contributions.

## License

Apache License 2.0 © 2025 Mridang Agarwalla
