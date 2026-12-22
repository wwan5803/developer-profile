import { fileURLToPath } from 'node:url';
import react from '@astrojs/react';
import { BASE_PATH, SITE_URL, threeChunk } from '@profile/shared/vite';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'astro/config';

const path = (p: string) => fileURLToPath(new URL(p, import.meta.url));

// The site builds first into the root dist/, and the game then adds dist/game/.
// SITE_URL sets the base path, so a GitHub Pages project site works too.
export default defineConfig({
  site: SITE_URL,
  base: BASE_PATH,
  outDir: path('../../dist'),
  integrations: [react()],
  vite: {
    plugins: [tailwindcss()],
    build: {
      // three.js is a lazily loaded 130 KB gzip chunk, so its raw size is expected.
      chunkSizeWarningLimit: 600,
      rolldownOptions: { output: { codeSplitting: { groups: [{ name: threeChunk }] } } },
    },
  },
});
