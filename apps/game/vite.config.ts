import { fileURLToPath } from 'node:url';
import { SITE_URL, threeChunk } from '@profile/shared/vite';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite';

const path = (p: string) => fileURLToPath(new URL(p, import.meta.url));

// The Overdrive game, served at /game/. It builds after the site, into dist/game/.
export default defineConfig(({ command }) => ({
  // The dev server also serves /game/, and passes every other path to the site's
  // dev server (npm run dev:site), so the links back to the CV work there too.
  base: command === 'serve' ? '/game/' : './',
  server: { proxy: { '^/(?!game/)': 'http://localhost:4321' } },
  plugins: [tailwindcss()],
  // Vite fills %SITE_URL% in index.html from this, for the link-preview image.
  // Crawlers need an absolute URL, so deploys set SITE_URL; without it the path
  // stays relative to /game/.
  define: { 'import.meta.env.SITE_URL': JSON.stringify(SITE_URL ?? '../') },
  build: {
    outDir: path('../../dist/game'),
    emptyOutDir: true,
    // three.js is a lazily loaded 130 KB gzip chunk, so its raw size is expected.
    chunkSizeWarningLimit: 600,
    target: 'es2022',
    rolldownOptions: {
      input: { game: path('./index.html') },
      output: { codeSplitting: { groups: [{ name: threeChunk }] } },
    },
  },
}));
