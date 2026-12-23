/**
 * @file Tests how result files are stored as an artifact.
 */

import { describe, expect, jest, test } from '@jest/globals';

import { commonDirectory, uploadResults } from '../../src/testresult/upload.js';

const client = () => ({
  uploadArtifact: jest.fn(async () => ({})),
});

describe('uploadResults', () => {
  test('names the artifact after the job', async () => {
    await expect(uploadResults(['a.xml'], 'build', client())).resolves.toBe(
      'test-results-build',
    );
  });

  test('takes the next number when another job holds the name', async () => {
    const store = client();
    store.uploadArtifact.mockRejectedValueOnce(
      new Error('(409) Conflict: an artifact with this name already exists'),
    );

    await expect(uploadResults(['a.xml'], 'build', store)).resolves.toBe(
      'test-results-build-2',
    );
  });

  test('gives up without failing when storage refuses', async () => {
    const store = client();
    store.uploadArtifact.mockRejectedValue(new Error('no runtime token'));

    await expect(
      uploadResults(['a.xml'], 'build', store),
    ).resolves.toBeUndefined();
    expect(store.uploadArtifact).toHaveBeenCalledTimes(1);
  });

  test('stores nothing when no file matched', async () => {
    const store = client();

    await expect(uploadResults([], 'build', store)).resolves.toBeUndefined();

    expect(store.uploadArtifact).not.toHaveBeenCalled();
  });
});

describe('commonDirectory', () => {
  test('is the deepest directory that holds every file', () => {
    expect(commonDirectory(['/a/b/x.xml', '/a/c/y.xml'])).toBe('/a');
  });
});
