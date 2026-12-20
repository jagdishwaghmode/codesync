import js from '@eslint/js';
import globals from 'globals';

export default [
  { ignores: ['coverage'] },
  js.configs.recommended,
  { files: ['src/**/*.js'], languageOptions: { globals: { ...globals.node } } },
];
