import js from '@eslint/js';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['dist/', 'node_modules/', '.claude/', '.cursor/', '.codex/', '.agents/', 'scripts/', '.agentic/'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
);
