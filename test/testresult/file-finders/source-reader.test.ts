/**
 * @file Tests reading tracked source files once.
 */

import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
  afterAll,
  beforeAll,
  describe,
  expect,
  jest,
  test,
} from '@jest/globals';

import {
  createSourceReader,
  memoize,
} from '../../../src/testresult/file-finders/source-reader.js';

let root = '';

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'source-reader-'));
});

afterAll(async () => {
  await rm(root, { recursive: true, force: true });
});

describe('createSourceReader', () => {
  test('reads a file once', async () => {
    await writeFile(path.join(root, 'a.go'), 'first');
    const read = createSourceReader(root);
    read('a.go');
    await writeFile(path.join(root, 'a.go'), 'second');

    expect(read('a.go')).toBe('first');
  });

  test.each([
    ['a file that does not exist', 'gone.go'],
    ['a directory, as a submodule is', '.'],
  ])('gives nothing for %s', (_, file) => {
    expect(createSourceReader(root)(file)).toBeUndefined();
  });
});

describe('memoize', () => {
  test('computes a key once, even when the result is undefined', () => {
    const compute = jest.fn((_key: string): string | undefined => undefined);
    const cached = memoize(compute);

    expect([cached('a'), cached('a')]).toStrictEqual([undefined, undefined]);
    expect(compute).toHaveBeenCalledTimes(1);
  });
});
