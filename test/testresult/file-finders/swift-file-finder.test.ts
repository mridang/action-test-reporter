/**
 * @file Tests finding the file of a Swift test.
 */

import { describe, expect, test } from '@jest/globals';

import {
  createSwiftFileFinder,
  declarationsOf,
} from '../../../src/testresult/file-finders/swift-file-finder.js';

const SOURCES = new Map(
  Object.entries({
    'Tests/AppTests/Suites.swift': `
    @Suite("Math {") struct MathTests {
      // struct Commented {
      /* class Blocked { */
      let text = """
        struct Quoted {
        """
      let raw = #"actor Raw { "#
      struct Negative { @Test func adds() {} }
      @Test func adds() {}
      class func make() {}
    }
    final class OtherTests: XCTestCase { func testOther() {} }
    extension Shared { @Test func here() {} }
  `,
    'Tests/AppTests/More.swift': `
    extension MathTests { @Test func divides() {} }
    extension AppTests.MathTests { @Test(arguments: [1]) func \`spells\`(x: Int) {} }
    extension Shared { @Test func \`adds two (odd) numbers\`() {} }
    extension \`My Suite\` { @Test func spaced() {} }
    extension Only { @Test func extends() {} }
    extension Split { @Test func one() {} }
    enum Twice {}
  `,
    'Tests/AppTests/Shared.swift': `
    struct Shared {}
    enum Twice {}
  `,
    'Tests/AppTests/Split.swift': 'extension Split { @Test func two() {} }',
    'Tests/OtherTests/MathTests.swift': 'struct MathTests { func adds() {} }',
  }),
);

const find = createSwiftFileFinder([...SOURCES.keys()], (file) =>
  SOURCES.get(file),
);

describe('createSwiftFileFinder', () => {
  test.each([
    ['a suite', 'AppTests.MathTests', 'adds()', 'Tests/AppTests/Suites.swift'],
    [
      'a nested suite',
      'AppTests.MathTests.Negative',
      'adds()',
      'Tests/AppTests/Suites.swift',
    ],
    [
      'an XCTest class',
      'AppTests.OtherTests',
      'testOther',
      'Tests/AppTests/Suites.swift',
    ],
    [
      'the extension that declares the test',
      'AppTests.MathTests',
      'divides()',
      'Tests/AppTests/More.swift',
    ],
    [
      'an extension that spells out the module',
      'AppTests.MathTests',
      'spells(x:)',
      'Tests/AppTests/More.swift',
    ],
    [
      'a test with a name in backticks, in an extension',
      'AppTests.Shared',
      '`adds two (odd) numbers`()',
      'Tests/AppTests/More.swift',
    ],
    [
      'a suite with a name in backticks',
      'AppTests.`My Suite`',
      'spaced()',
      'Tests/AppTests/More.swift',
    ],
    [
      'the declaration when no file has the function',
      'AppTests.Shared',
      'generated()',
      'Tests/AppTests/Shared.swift',
    ],
    [
      'the only extension of a suite declared elsewhere',
      'AppTests.Only',
      'generated()',
      'Tests/AppTests/More.swift',
    ],
    [
      'the suite in the folder of the module',
      'OtherTests.MathTests',
      'adds()',
      'Tests/OtherTests/MathTests.swift',
    ],
  ])('finds %s', (_, testClass, name, file) => {
    expect(find(testClass, name)).toBe(file);
  });

  test.each([
    ['a suite nobody declares', 'AppTests.Missing', 'adds()'],
    ['a module without a folder', 'Custom.MathTests', 'adds()'],
    ['a test outside any suite', 'AppTests', 'adds()'],
    ['two declarations of a suite', 'AppTests.Twice', 'adds()'],
    ['two extensions of a suite', 'AppTests.Split', 'generated()'],
    ['a type in a comment', 'AppTests.Commented', 'adds()'],
    ['a type in a block comment', 'AppTests.Blocked', 'adds()'],
    ['a type in a string', 'AppTests.Quoted', 'adds()'],
    ['a type in a raw string', 'AppTests.Raw', 'adds()'],
  ])('gives nothing for %s', (_, testClass, name) => {
    expect(find(testClass, name)).toBeUndefined();
  });
});

describe('declarationsOf', () => {
  test('names types and functions by where they are', () => {
    expect(
      declarationsOf('struct A { protocol P { func p() } class func f() {} }'),
    ).toStrictEqual({
      types: new Set(['A']),
      extensions: new Set(),
      functions: new Set(['A.P/p', 'A/f']),
    });
  });
});
