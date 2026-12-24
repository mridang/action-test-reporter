/**
 * @file Provides helpers that normalise file paths so they match Git-relative paths.
 */

const CURRENT_DIRECTORY = /^\.\//u;

/**
 * Normalises a directory path and optionally makes sure it ends with a slash.
 * @param path - The directory path to normalise.
 * @param addTrailingSlash - Whether a trailing slash should be appended when it is missing.
 * @returns The normalised directory path.
 * @example
 * const dir = normalizeDirPath('src\\utils', true); // 'src/utils/'
 */
export function normalizeDirPath(
  path: string,
  addTrailingSlash: boolean,
): string {
  if (!path) {
    return path;
  }

  const normalized = normalizeFilePath(path);
  return addTrailingSlash && !normalized.endsWith('/')
    ? `${normalized}/`
    : normalized;
}

/**
 * Normalises a file path by trimming it and using forward slashes as separators.
 * @param path - The file path to normalise.
 * @returns The normalised file path.
 * @example
 * const file = normalizeFilePath(' src\\index.ts ');
 */
export function normalizeFilePath(path: string): string {
  if (!path) {
    return path;
  }

  return path.trim().replaceAll('\\', '/');
}

/**
 * Finds the part of a path that comes before the longest tracked file it ends with.
 * @param path - The path reported by a tool.
 * @param trackedFiles - The files tracked by Git.
 * @returns The leading part of the path, an empty string when the path is tracked, or undefined when no file matches.
 * @example
 * const base = getBasePath('/work/app/src/index.ts', ['src/index.ts']); // '/work/app/'
 */
export function getBasePath(
  path: string,
  trackedFiles: string[],
): string | undefined {
  if (trackedFiles.includes(path)) {
    return '';
  }

  const max = trackedFiles
    .filter((file) => path.endsWith(file))
    .reduce(
      (longest, file) => (file.length > longest.length ? file : longest),
      '',
    );

  if (max === '') {
    return undefined;
  }

  return path.slice(0, path.length - max.length);
}

/**
 * A place in a tracked file, as a report names it. A report may name the file without the line.
 */
export interface ReportedLocation {
  readonly path: string;
  readonly line?: number;
}

/**
 * Matches the file a report names to one tracked file. The report may give it as it is tracked, as an
 * absolute path, as a `file:` URL or relative to a subdirectory.
 * @param reported - The file field of the report.
 * @param trackedFiles - The files tracked by Git.
 * @returns The tracked file, or undefined when none or more than one matches.
 * @example
 * const file = findTrackedFile('/work/app/test/a_test.rb', ['test/a_test.rb']);
 */
export function findTrackedFile(
  reported: string,
  trackedFiles: readonly string[],
): string | undefined {
  const file = normalizeFilePath(
    reported.startsWith('file://')
      ? decodeURIComponent(reported.slice('file://'.length))
      : reported,
  ).replace(CURRENT_DIRECTORY, '');
  const contained = trackedFiles
    .filter((tracked) => file === tracked || file.endsWith(`/${tracked}`))
    .toSorted((a, b) => b.length - a.length);
  if (contained.length > 0) {
    return contained[0];
  }
  const below = trackedFiles.filter((tracked) => tracked.endsWith(`/${file}`));
  return below.length === 1 ? below[0] : undefined;
}

/** A line field as a report types it. */
export type ReportedLine = string | number | null | undefined;

/**
 * Reads the location that the file and line fields of a report give. A line that is not a positive whole
 * number is left out.
 * @param file - The file field of the report.
 * @param line - The line field of the report.
 * @param trackedFiles - The files tracked by Git.
 * @returns The tracked file with its line, or undefined when the report names no tracked file.
 * @example
 * const location = reportedLocation('a_test.py', '7', ['tests/a_test.py']);
 */
export function reportedLocation(
  file: string | null | undefined,
  line: ReportedLine,
  trackedFiles: readonly string[],
): ReportedLocation | undefined {
  const tracked = file ? findTrackedFile(file, trackedFiles) : undefined;
  if (tracked === undefined) {
    return undefined;
  }
  const number = Number(line);
  return Number.isInteger(number) && number > 0
    ? { path: tracked, line: number }
    : { path: tracked };
}
