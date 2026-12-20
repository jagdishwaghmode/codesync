import js from '@eslint/js';
import globals from 'globals';

export default [
  { ignores: ['coverage'] },
  js.configs.recommended,
  { files: ['src/**/*.js', 'tests/**/*.js', 'scripts/**/*.js'], languageOptions: { globals: { ...globals.node } }, rules: { 'no-unused-vars': ['error', { argsIgnorePattern: '^_' }] } },
];
