/**
 * @file Stores the raw test result files as a workflow artifact, so that tools can read them after the job.
 */

import path from 'node:path';

import { DefaultArtifactClient } from '@actions/artifact';
import { info, warning } from '@actions/core';
import type { ArtifactClient } from '@actions/artifact';

const RETENTION_DAYS = 14;
const MAX_ATTEMPTS = 50;
const NAME_TAKEN = /\b409\b|already exists/iu;

/**
 * Finds the deepest directory that holds every file, which the artifact library requires as its root.
 * @param files - Absolute file paths.
 * @returns The common directory.
 * @example
 * const root = commonDirectory(['/a/b/x.xml', '/a/c/y.xml']); // '/a'
 */
export function commonDirectory(files: readonly string[]): string {
  const [first = [], ...rest] = files.map((file) =>
    path.dirname(file).split(path.sep),
  );
  return rest
    .reduce((shared, parts) => {
      const end = shared.findIndex((part, index) => part !== parts[index]);
      return end === -1 ? shared : shared.slice(0, end);
    }, first)
    .join(path.sep);
}

/**
 * Uploads under the given name, moving to the next number while the name is taken by another job of the run.
 * @param client - The artifact client.
 * @param base - The name to use.
 * @param files - Absolute file paths.
 * @param attempt - The number of the attempt, from 1.
 * @returns The name the files were stored under.
 * @example
 * const name = await uploadAs(client, 'test-results-build', files, 1);
 */
async function uploadAs(
  client: Pick<ArtifactClient, 'uploadArtifact'>,
  base: string,
  files: string[],
  attempt: number,
): Promise<string> {
  const name = attempt === 1 ? base : `${base}-${attempt}`;
  try {
    await client.uploadArtifact(name, files, commonDirectory(files), {
      retentionDays: RETENTION_DAYS,
    });
    return name;
  } catch (cause) {
    if (attempt < MAX_ATTEMPTS && NAME_TAKEN.test(String(cause))) {
      return uploadAs(client, base, files, attempt + 1);
    }
    throw cause;
  }
}

/**
 * Stores the result files as the artifact `test-results-<job>`. A failure only warns, because storing a
 * report must not turn a passing build red.
 * @param files - The result files, relative to the working directory or absolute.
 * @param job - The id of the running job.
 * @param client - The artifact client.
 * @returns The artifact name, or undefined when nothing was stored.
 * @example
 * await uploadResults(['.out/junit.xml'], 'app-testing');
 */
export async function uploadResults(
  files: readonly string[],
  job: string = process.env.GITHUB_JOB ?? 'job',
  client: Pick<ArtifactClient, 'uploadArtifact'> = new DefaultArtifactClient(),
): Promise<string | undefined> {
  if (files.length === 0) {
    return undefined;
  }
  try {
    const name = await uploadAs(
      client,
      `test-results-${job}`,
      files.map((file) => path.resolve(file)),
      1,
    );
    info(`Stored the test results as the artifact ${name}`);
    return name;
  } catch (cause) {
    warning(`The test results could not be stored: ${String(cause)}`);
    return undefined;
  }
}
