import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// Versión 3: el mismo destino que la versión 2 (Safari 15 en macOS 12 Monterey),
// en un solo HTML aparte: dist-v3/v3.html, que se abre con doble clic.
export default defineConfig({
  base: './',
  build: {
    target: ['safari15', 'firefox115'],
    outDir: 'dist-v3',
    emptyOutDir: true,
    rollupOptions: { input: 'v3.html' },
  },
  plugins: [viteSingleFile()],
});
