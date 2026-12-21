import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { profile } from '@profile/shared/profile';
import { SITE_URL, siteUrl, threeChunk } from '@profile/shared/vite';
import { defineConfig, type Plugin } from 'vite';
import { renderCv } from './src/cv/render.ts';
import { sectionsHtml } from './src/data/sections.ts';

const path = (p: string) => fileURLToPath(new URL(p, import.meta.url));

/**
 * Fills the pages' slots from TypeScript: the section elements in index.html,
 * and the whole plain CV in cv/index.html, so it reads in full without JavaScript.
 */
function prerender(): Plugin {
  const slots: Record<string, [string, () => string]> = {
    '/index.html': ['<!--sections-->', sectionsHtml],
    '/cv/index.html': ['<!--cv-->', () => renderCv(profile, SITE_URL)],
  };
  return {
    name: 'prerender',
    transformIndexHtml: {
      order: 'pre',
      handler(html, ctx) {
        const [slot, render] = slots[ctx.path] ?? [];
        if (!slot) return html;
        if (!html.includes(slot)) throw new Error(`${ctx.path} has no ${slot} to fill`);
        return html.replace(slot, render!);
      },
    },
  };
}

/** Records which chunk imports which, for scripts/size.ts. It stays out of dist/, so it is never published. */
function chunkGraph(): Plugin {
  return {
    name: 'chunk-graph',
    apply: 'build',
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
export default defineConfig({
  base: './',
  plugins: [siteUrl(), prerender(), chunkGraph()],
  build: {
    outDir: path('../../dist'),
    emptyOutDir: true,
    // three.js is a lazily loaded 130 KB gzip chunk, so its raw size is expected.
    chunkSizeWarningLimit: 600,
    target: 'es2022',
    cssCodeSplit: true,
    rollupOptions: {
      // Two pages: the interactive CV and the printable CV at /cv/.
      input: { main: path('./index.html'), cv: path('./cv/index.html') },
      output: { manualChunks: threeChunk },
    },
  },
});
