import js from '@eslint/js';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['dist/', 'dist-v3/', 'node_modules/', '.claude/', '.cursor/', '.codex/', '.agents/', 'scripts/', '.agentic/'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
);
