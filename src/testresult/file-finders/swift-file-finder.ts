/**
 * @file Finds the file of a Swift test from the module and suite names of its classname.
 */

import { memoize } from './source-reader.js';
import type { ReadSource } from './source-reader.js';
import type { FileFinder } from './file-finder.js';

/**
 * The parts of a Swift file that matter, in one scan. Comments and strings are matched so that the braces and
 * keywords in them are skipped. `class func` is left to the function part.
 */
const TOKEN = new RegExp(
  [
    /\/\/[^\n]*/u,
    /\/\*[^*]*\*+(?:[^*/][^*]*\*+)*\//u,
    /"""(?:[^"]|"(?!""))*"""/u,
    /#"(?:[^"\n]|"(?!#))*"#/u,
    /"(?:\\.|[^"\\\n])*"/u,
    /(?<brace>[{}])/u,
    /\b(?<keyword>struct|class|actor|enum|extension|protocol)[ \t]+(?!(?:func|var|let|subscript)\b)(?<type>(?:`[^`\n]+`|[\p{L}\p{N}_.])+)/u,
    /\bfunc[ \t]+`?(?<called>(?<=`)[^`\n]+|[\p{L}\p{N}_]+)/u,
  ]
    .map((part) => part.source)
    .join('|'),
  'gu',
);

/** The function of a test name: all of a name in backticks, or what comes before the parameters. */
const CALLED = /^(?:`[^`]+|[^(`]*)/u;

interface Declarations {
  /** The types declared in the file, by their full nested name. */
  readonly types: ReadonlySet<string>;
  readonly extensions: ReadonlySet<string>;
  /** The functions of each type, as `Outer.Inner/name`. */
  readonly functions: ReadonlySet<string>;
}

interface Scan {
  /** The full name of the type that each open brace belongs to. */
  readonly scopes: readonly string[];
  /** The type that the next open brace belongs to, or empty. */
  readonly pending: string;
  readonly found: ReadonlyArray<readonly [keyof Declarations, string]>;
}

/**
 * Takes one token of a Swift file into the scan.
 * @param scan - The scan so far.
 * @param token - The named parts of the token.
 * @returns The new scan.
 * @example
 * const next = step(scan, { brace: '{' });
 */
function step(
  scan: Scan,
  token: Readonly<Record<string, string | undefined>>,
): Scan {
  const { brace, keyword, type = '', called } = token;
  const scope = scan.scopes.at(-1) ?? '';
  if (brace === '{') {
    const opened = scan.pending === '' ? scope : scan.pending;
    return { ...scan, scopes: [...scan.scopes, opened], pending: '' };
  }
  if (brace === '}') {
    return { ...scan, scopes: scan.scopes.slice(0, -1) };
  }
  if (called !== undefined) {
    return {
      ...scan,
      found: [...scan.found, ['functions', `${scope}/${called}`]],
    };
  }
  if (keyword === undefined) {
    return scan;
  }
  // An extension names its type from the top of the file, a declaration from where it is.
  const bare = type.replaceAll('`', '');
  const pending =
    keyword === 'extension' || scope === '' ? bare : `${scope}.${bare}`;
  if (keyword === 'protocol') {
    return { ...scan, pending };
  }
  const kind = keyword === 'extension' ? 'extensions' : 'types';
  return { ...scan, pending, found: [...scan.found, [kind, pending]] };
}

/**
 * Lists the types and functions that a Swift file declares, following the braces to name nested types.
 * @param source - The content of the file.
 * @returns The declarations.
 * @example
 * const { types } = declarationsOf('struct A { struct B {} }'); // 'A' and 'A.B'
 */
export function declarationsOf(source: string): Declarations {
  const { found } = Array.from(source.matchAll(TOKEN)).reduce<Scan>(
    (scan, match) => step(scan, match.groups ?? {}),
    { scopes: [], pending: '', found: [] },
  );
  const ofKind = (kind: keyof Declarations): ReadonlySet<string> =>
    new Set(found.flatMap(([of, name]) => (of === kind ? [name] : [])));
  return {
    types: ofKind('types'),
    extensions: ofKind('extensions'),
    functions: ofKind('functions'),
  };
}

/**
 * Creates the finder for Swift reports, where the classname is the module and the names of the suite types, and
 * the name is the function. Only files in a folder named after the module are searched. The file that declares
 * the test function in the suite wins, then the one that declares the suite, then the one that extends it. A
 * test outside any suite has no file.
 * @param trackedFiles - The files tracked by Git.
 * @param read - Reads a tracked file.
 * @returns The finder.
 * @example
 * const find = createSwiftFileFinder(trackedFiles, createSourceReader('.'));
 * find('AppTests.MathTests', 'adds()'); // 'Tests/AppTests/MathTests.swift'
 */
export function createSwiftFileFinder(
  trackedFiles: readonly string[],
  read: ReadSource,
): FileFinder {
  const declarations = memoize((file) => declarationsOf(read(file) ?? ''));

  return (testClass, testName): string | undefined => {
    const [moduleName, ...suites] = testClass.split('.');
    if (suites.length === 0) {
      return undefined;
    }
    const files = trackedFiles.filter(
      (file) =>
        file.endsWith('.swift') &&
        file.split('/').slice(0, -1).includes(moduleName),
    );
    const suite = suites.join('.').replaceAll('`', '');
    // An extension may spell out the module.
    const names = [suite, `${moduleName}.${suite}`];
    const called = CALLED.exec(testName)?.[0].replace('`', '') ?? '';
    const withFunction = files.filter((file) =>
      names.some((name) =>
        declarations(file).functions.has(`${name}/${called}`),
      ),
    );
    const declaring = files.filter((file) =>
      declarations(file).types.has(suite),
    );
    const extending = files.filter((file) =>
      names.some((name) => declarations(file).extensions.has(name)),
    );
    const best =
      [withFunction, declaring, extending].find((found) => found.length > 0) ??
      [];
    return best.length === 1 ? best[0] : undefined;
  };
}
