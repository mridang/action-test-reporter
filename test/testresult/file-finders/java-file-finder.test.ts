/**
 * @file Tests finding the file of a Java test.
 */

import { describe, expect, test } from '@jest/globals';

import { createJavaFileFinder } from '../../../src/testresult/file-finders/java-file-finder.js';

const MATH = 'app/src/test/java/com/example/MathTest.java';

const find = createJavaFileFinder([
  MATH,
  'src/test/java/com/example/OtherTest.kt',
  'one/src/test/java/com/example/TwiceTest.java',
  'two/src/test/java/com/example/TwiceTest.java',
  'src/test/java/org/xcom/example/TailTest.java',
  'src/test/java/DefaultTest.java',
]);

describe('createJavaFileFinder', () => {
  test.each([
    ['a class', 'com.example.MathTest'],
    ['a nested class', 'com.example.MathTest$Negative$Deeper'],
  ])('finds %s', (_, testClass) => {
    expect(find(testClass, 'adds')).toBe(MATH);
  });

  test.each([
    ['a class nobody has', 'com.example.MissingTest'],
    ['a Kotlin class', 'com.example.OtherTest'],
    ['two files of the same class', 'com.example.TwiceTest'],
    ['a package that only ends alike', 'com.example.TailTest'],
    ['a class without a package', 'DefaultTest'],
    ['a class that is not a name', 'com/example.MathTest'],
  ])('gives nothing for %s', (_, testClass) => {
    expect(find(testClass, 'adds')).toBeUndefined();
  });
});
