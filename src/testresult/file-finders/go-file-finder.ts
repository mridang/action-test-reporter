/**
 * @file Finds the file of a Go test from its package import path and function name.
 */

import path from 'node:path';

import { memoize } from './source-reader.js';
import type { ReadSource } from './source-reader.js';
import type { FileFinder } from './file-finder.js';

const MODULE_LINE = /^module[ \t]+"?([^\s"]+)/mu;
const TOP_LEVEL_FUNCTION = /^func[ \t]+([\p{L}\p{N}_]+)[ \t]*\(/gmu;

interface GoModule {
  readonly name: string;
  readonly folder: string;
}

/**
 * Creates the finder for Go reports, where the classname is the import path of the package and the name is the
 * test function, followed by its subtests after slashes.
 * @param trackedFiles - The files tracked by Git.
 * @param read - Reads a tracked file.
 * @returns The finder.
 * @example
 * const find = createGoFileFinder(trackedFiles, createSourceReader('.'));
 * find('example.com/app/math', 'TestAdd/negative'); // 'math/add_test.go'
 */
export function createGoFileFinder(
  trackedFiles: readonly string[],
  read: ReadSource,
): FileFinder {
  const modules = memoize((): readonly GoModule[] =>
    trackedFiles
      .filter((file) => path.posix.basename(file) === 'go.mod')
      .flatMap((file) => {
        const name = MODULE_LINE.exec(read(file) ?? '')?.[1];
        return name === undefined
          ? []
          : [{ name, folder: path.posix.dirname(file) }];
      }),
  );
  const functions = memoize(
    (file) =>
      new Set(
        Array.from(
          (read(file) ?? '').matchAll(TOP_LEVEL_FUNCTION),
          (match) => match[1],
        ),
      ),
  );

  return (testClass, testName): string | undefined => {
    const matching = modules('').filter(
      ({ name }) => testClass === name || testClass.startsWith(`${name}/`),
    );
    const longest = Math.max(0, ...matching.map(({ name }) => name.length));
    const folders = new Set(
      matching
        .filter(({ name }) => name.length === longest)
        .map(({ name, folder }) =>
          path.posix.join(folder, `.${testClass.slice(name.length)}`),
        ),
    );
    const [topLevel] = testName.split('/');
    const declaring = trackedFiles.filter(
      (file) =>
        file.endsWith('_test.go') &&
        folders.has(path.posix.dirname(file)) &&
        functions(file).has(topLevel),
    );
    return declaring.length === 1 ? declaring[0] : undefined;
  };
}
