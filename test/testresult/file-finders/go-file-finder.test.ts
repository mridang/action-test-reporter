/**
 * @file Tests finding the file of a Go test.
 */

import { describe, expect, jest, test } from '@jest/globals';

import { createGoFileFinder } from '../../../src/testresult/file-finders/go-file-finder.js';

const SOURCES = new Map(
  Object.entries({
    'go.mod': 'module example.com/app\n\ngo 1.27\n',
    'tools/go.mod': '// tools\nmodule "example.com/app/tools"\n',
    'broken/go.mod': 'go 1.27\n',
    'root_test.go': 'package app\nfunc TestRoot(t *testing.T) {}\n',
    'math/add_test.go': 'package math\n\nfunc TestAdd(t *testing.T) {}\n',
    'math/sub_test.go':
      'package math\n// func TestAdd(\nfunc TestSub(t *testing.T) {}\n',
    'math/deep/add_test.go': 'func TestDeep(t *testing.T) {}\n',
    'math/helper.go': 'func TestHelper(t *testing.T) {}\n',
    'tools/lint/lint_test.go': 'func TestLint(t *testing.T) {}\n',
    'twice/linux_test.go': 'func TestOs(t *testing.T) {}\n',
    'twice/darwin_test.go': 'func TestOs(t *testing.T) {}\n',
  }),
);

const find = createGoFileFinder(
  [...SOURCES.keys(), 'math/deleted_test.go'],
  (file) => SOURCES.get(file),
);

describe('createGoFileFinder', () => {
  test.each([
    [
      'the package folder',
      'example.com/app/math',
      'TestAdd',
      'math/add_test.go',
    ],
    ['a subtest', 'example.com/app/math', 'TestAdd/a/b', 'math/add_test.go'],
    ['the root package', 'example.com/app', 'TestRoot', 'root_test.go'],
    [
      'the longest module',
      'example.com/app/tools/lint',
      'TestLint',
      'tools/lint/lint_test.go',
    ],
  ])('finds %s', (_, testClass, name, file) => {
    expect(find(testClass, name)).toBe(file);
  });

  test.each([
    ['another module', 'example.org/app/math', 'TestAdd'],
    ['a module that only starts alike', 'example.com/application', 'TestRoot'],
    ['a folder below the package', 'example.com/app/math', 'TestDeep'],
    ['a file that is not a test', 'example.com/app/math', 'TestHelper'],
    ['a function nobody declares', 'example.com/app/math', 'TestMul'],
    ['two files that declare it', 'example.com/app/twice', 'TestOs'],
    ['a Java class', 'com.example.MathTest', 'adds'],
  ])('gives nothing for %s', (_, testClass, name) => {
    expect(find(testClass, name)).toBeUndefined();
  });

  test('reads each file once', () => {
    const read = jest.fn((file: string) => SOURCES.get(file));
    const once = createGoFileFinder([...SOURCES.keys()], read);
    once('example.com/app/math', 'TestAdd');
    once('example.com/app/math', 'TestSub');

    expect(
      read.mock.calls.flat().toSorted(new Intl.Collator('en').compare),
    ).toStrictEqual([
      'broken/go.mod',
      'go.mod',
      'math/add_test.go',
      'math/sub_test.go',
      'tools/go.mod',
    ]);
  });
});
