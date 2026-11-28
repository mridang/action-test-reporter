import { fileURLToPath } from 'node:url';
import { includeIgnoreFile } from '@eslint/compat';
import mridangPlugin from '@mridang/eslint-defaults';

export default [
  includeIgnoreFile(fileURLToPath(new URL('.gitignore', import.meta.url))),
  ...mridangPlugin.configs.recommended,
  {
    ignores: [
      'test/__fixtures__/**/*',
      'test/__outputs__/**/*',
      'test/testresult/__fixtures__/**/*',
      'test/testresult/__outputs__/**/*',
      'test/coverage/__fixtures__/**/*',
      'test/coverage/__outputs__/**/*',
    ],
  },
  {
    rules: { 'sonarjs/no-empty-test-file': 'off' },
  },
];
