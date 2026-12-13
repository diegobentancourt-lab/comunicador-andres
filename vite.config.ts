/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// La app tiene que andar en una MacBook Pro 2016 con macOS 12 Monterey.
// Safari 15 es el que trae Monterey de fábrica: no usar nada más nuevo.
// El build sale como un solo HTML (dist/index.html) que se abre con doble clic.
export default defineConfig({
  base: './',
  build: { target: ['safari15', 'firefox115'] },
  plugins: [viteSingleFile()],
  test: { environment: 'node' },
});
