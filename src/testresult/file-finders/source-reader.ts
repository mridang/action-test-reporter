/**
 * @file Reads tracked source files for the file finders, once each.
 */

import { readFileSync } from 'node:fs';
import path from 'node:path';

/** Returns the content of a tracked file, or undefined when it cannot be read. */
export type ReadSource = (file: string) => string | undefined;

/**
 * Remembers the result of a function for each key.
 * @param compute - The function to remember.
 * @returns A function that computes each key once.
 * @example
 * const length = memoize((text) => text.length);
 */
export function memoize<T>(compute: (key: string) => T): (key: string) => T {
  const cache = new Map<string, { readonly value: T }>();
  return (key) => {
    const cached = cache.get(key) ?? { value: compute(key) };
    // eslint-disable-next-line functional/immutable-data -- a cache is the point of this function
    cache.set(key, cached);
    return cached.value;
  };
}

/**
 * Creates a reader of the files below a directory. A tracked file can be deleted, or be a submodule, so a file
 * that cannot be read is undefined and never an error.
 * @param root - The directory the tracked paths are relative to.
 * @returns The reader.
 * @example
 * const read = createSourceReader('/work/app/');
 */
export function createSourceReader(root: string): ReadSource {
  return memoize((file): string | undefined => {
    try {
      // eslint-disable-next-line n/no-sync -- parsers read one test case at a time, synchronously
      return readFileSync(path.resolve(root, file), 'utf8');
    } catch {
      return undefined;
    }
  });
}
