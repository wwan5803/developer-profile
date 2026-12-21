import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import react from '@astrojs/react';
import { BASE_PATH, SITE_URL, threeChunk } from '@profile/shared/vite';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'astro/config';
import type { Plugin } from 'vite';

const path = (p: string) => fileURLToPath(new URL(p, import.meta.url));

/** Records which browser chunk imports which, for scripts/size.ts. It stays out of dist/, so it is never published. */
function chunkGraph(): Plugin {
  return {
    name: 'chunk-graph',
    apply: 'build',
    applyToEnvironment: (env) => env.name === 'client',
    writeBundle(_, bundle) {
      const chunks = Object.values(bundle)
        .filter((f) => f.type === 'chunk')
        .map(({ fileName: file, name, imports, dynamicImports }) => ({ file, name, imports, dynamicImports }));
      mkdirSync(path('../../node_modules/.cache'), { recursive: true });
      writeFileSync(path('../../node_modules/.cache/chunks.json'), JSON.stringify(chunks));
    },
  };
}

// The site builds first into the root dist/, and the game then adds dist/game/.
// SITE_URL sets the base path, so a GitHub Pages project site works too.
export default defineConfig({
  site: SITE_URL,
  base: BASE_PATH,
  outDir: path('../../dist'),
  integrations: [react()],
  vite: {
    plugins: [tailwindcss(), chunkGraph()],
    build: {
      // three.js is a lazily loaded 130 KB gzip chunk, so its raw size is expected.
      chunkSizeWarningLimit: 600,
      rollupOptions: { output: { manualChunks: threeChunk } },
    },
  },
});
