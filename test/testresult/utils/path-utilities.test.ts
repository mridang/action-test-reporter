/**
 * @file Tests how the file and line fields of a report are matched to tracked files.
 */

import { describe, expect, test } from '@jest/globals';
import {
  findTrackedFile,
  reportedLocation,
} from '../../../src/testresult/utils/path-utilities.js';

const TRACKED = ['a_test.py', 'tests/a_test.py', 'tests/b c_test.py'];

describe('findTrackedFile', () => {
  test.each([
    ['a tracked path', 'tests/a_test.py', 'tests/a_test.py'],
    ['a dot path', './tests/a_test.py', 'tests/a_test.py'],
    ['an absolute path', '/work/app/tests/a_test.py', 'tests/a_test.py'],
    ['a Windows path', String.raw`C:\app\tests\a_test.py`, 'tests/a_test.py'],
    ['a file URL', 'file:///work/tests/b%20c_test.py', 'tests/b c_test.py'],
    ['a path below a subdirectory', 'b c_test.py', 'tests/b c_test.py'],
  ])('matches %s', (_, reported, tracked) => {
    expect(findTrackedFile(reported, TRACKED)).toBe(tracked);
  });

  test.each([
    ['an untracked file', 'gone.py', TRACKED],
    ['a name two files share', 'c.py', ['one/c.py', 'two/c.py']],
  ])('gives nothing for %s', (_, reported, tracked) => {
    expect(findTrackedFile(reported, tracked)).toBeUndefined();
  });
});

describe('reportedLocation', () => {
  test.each([
    ['text', '7', { path: 'a_test.py', line: 7 }],
    ['a number', 7, { path: 'a_test.py', line: 7 }],
    ['missing', undefined, { path: 'a_test.py' }],
    ['null', null, { path: 'a_test.py' }],
    ['empty', '', { path: 'a_test.py' }],
    ['zero', '0', { path: 'a_test.py' }],
    ['a fraction', '1.5', { path: 'a_test.py' }],
  ])('reads a line that is %s', (_, line, expected) => {
    expect(reportedLocation('a_test.py', line, TRACKED)).toStrictEqual(
      expected,
    );
  });

  test.each([
    ['no file', undefined],
    ['an untracked file', 'gone.py'],
  ])('gives nothing for %s', (_, file) => {
    expect(reportedLocation(file, 7, TRACKED)).toBeUndefined();
  });
});
