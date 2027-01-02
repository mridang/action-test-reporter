/**
 * @file Finds the file of a Java test from its fully qualified class name.
 */

import type { FileFinder } from './file-finder.js';

const QUALIFIED_CLASS = /^(?:[\p{L}\p{N}_]+\.)+[\p{L}\p{N}_]+$/u;

/**
 * Creates the finder for Java reports. A public class is in the file named after it, in the folders of its
 * package, and a nested class (`Outer$Inner`) is in the file of the outer class. A class without a package is
 * left alone, because any file of that name would match it.
 * @param trackedFiles - The files tracked by Git.
 * @returns The finder.
 * @example
 * const find = createJavaFileFinder(['src/test/java/com/example/MathTest.java']);
 * find('com.example.MathTest$Nested', 'adds');
 */
export function createJavaFileFinder(
  trackedFiles: readonly string[],
): FileFinder {
  return (testClass): string | undefined => {
    const [outer] = testClass.split('$');
    if (!QUALIFIED_CLASS.test(outer)) {
      return undefined;
    }
    const file = `${outer.replaceAll('.', '/')}.java`;
    const matching = trackedFiles.filter(
      (tracked) => tracked === file || tracked.endsWith(`/${file}`),
    );
    return matching.length === 1 ? matching[0] : undefined;
  };
}
