import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/**
 * Build Vite dédié à l'intégration native Home Assistant (custom_components/funky_town).
 * Génère un unique module ES autonome (Three.js + CSS inliné) dans
 * `../custom_components/funky_town/www/funky-town-panel.js`.
 */
export default defineConfig({
  build: {
    outDir: path.resolve(__dirname, '../custom_components/funky_town/www'),
    emptyOutDir: true,
    chunkSizeWarningLimit: 1000,
    lib: {
      entry: path.resolve(__dirname, 'src/haPanel.js'),
      formats: ['es'],
      fileName: () => 'funky-town-panel.js',
    },
    rollupOptions: {
      output: {
        codeSplitting: false,
      },
    },
  },
});
