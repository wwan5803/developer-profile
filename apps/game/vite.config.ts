import { fileURLToPath } from 'node:url';
import { siteUrl, threeChunk } from '@profile/shared/vite';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite';

const path = (p: string) => fileURLToPath(new URL(p, import.meta.url));

// The Overdrive game, served at /game/. It builds after the site, into dist/game/.
export default defineConfig({
  base: './',
  plugins: [tailwindcss(), siteUrl('/game')],
  build: {
    outDir: path('../../dist/game'),
    emptyOutDir: true,
    // three.js is a lazily loaded 130 KB gzip chunk, so its raw size is expected.
    chunkSizeWarningLimit: 600,
    target: 'es2022',
    rollupOptions: {
      input: { game: path('./index.html') },
      output: { manualChunks: threeChunk },
    },
  },
});
