/**
 * @file Tests giving a failed JUnit test its file.
 */

import { describe, expect, test } from '@jest/globals';

import {
  createFileFinder,
  testCaseLocation,
} from '../../../src/testresult/file-finders/file-finder.js';

const TRACKED = ['src/test/java/com/example/MathTest.java', 'src/a_test.py'];

const find = createFileFinder(TRACKED, '.');

describe('createFileFinder', () => {
  test('answers with the file of the language that knows the class', () => {
    expect(find('com.example.MathTest', 'adds')).toBe(TRACKED[0]);
  });

  test('gives nothing when two languages name different files', () => {
    const tracked = ['src/app/Math.java', 'app/Math.swift'];
    const root = 'test/testresult/__fixtures__/file-finders';

    expect(
      createFileFinder(tracked, root)('app.Math', 'adds()'),
    ).toBeUndefined();
  });
});

describe('testCaseLocation', () => {
  const testCase = { classname: 'com.example.MathTest', name: ' adds ' };

  test.each([
    ['line 1 of the found file', {}, { path: TRACKED[0], line: 1 }],
    [
      'the file and line of the report',
      { file: 'src/a_test.py', line: '7' },
      { path: 'src/a_test.py', line: 7 },
    ],
    ['nothing for an untracked file', { file: 'gone.py' }, undefined],
    ['nothing for an empty file', { file: '' }, undefined],
  ])('gives %s', (_, attributes, expected) => {
    expect(
      testCaseLocation({ ...testCase, ...attributes }, TRACKED, find),
    ).toStrictEqual(expected);
  });

  test('gives nothing without a class', () => {
    expect(testCaseLocation({ name: 'adds' }, TRACKED, find)).toBeUndefined();
  });
});
