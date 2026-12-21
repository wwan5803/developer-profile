import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';
import { renderCv } from './src/cv/render.ts';
import { profile } from './src/data/profile.ts';
import { sectionsHtml } from './src/data/sections.ts';

const page = (p: string) => fileURLToPath(new URL(p, import.meta.url));

/** The site's absolute address, ending in a slash, or undefined when SITE_URL isn't set. */
const SITE_URL = process.env.SITE_URL?.trim() ? process.env.SITE_URL.trim().replace(/\/?$/, '/') : undefined;

/**
 * Fills %SITE_URL% in each page, for the link-preview image. Chat apps and
 * LinkedIn need an absolute URL there, so deploys should set SITE_URL, for
 * example SITE_URL=https://wesley.dev/ npm run build. Without it the path stays
 * relative, which browsers resolve but most preview crawlers ignore.
 */
function siteUrl(): Plugin {
  return {
    name: 'site-url',
    transformIndexHtml: {
      order: 'pre',
      handler(html, ctx) {
        const depth = ctx.path.split('/').length - 2;
        return html.replaceAll('%SITE_URL%', SITE_URL ?? ('../'.repeat(depth) || './'));
      },
    },
  };
}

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
      mkdirSync(page('./node_modules/.cache'), { recursive: true });
      writeFileSync(page('./node_modules/.cache/chunks.json'), JSON.stringify(chunks));
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [siteUrl(), prerender(), chunkGraph()],
  build: {
    // three.js is a lazily loaded 130 KB gzip chunk, so its raw size is expected.
    chunkSizeWarningLimit: 600,
    target: 'es2022',
    cssCodeSplit: true,
    rollupOptions: {
      // Three pages: the interactive CV, the Overdrive game at /game/ and the
      // printable CV at /cv/.
      input: {
        main: page('./index.html'),
        game: page('./game/index.html'),
        cv: page('./cv/index.html'),
      },
      output: {
        // three/examples (the game's bloom passes) stays out of the shared three
        // chunk, so pages that never use bloom never download it.
        manualChunks: (id: string) =>
          id.includes('node_modules/three') && !id.includes('/examples/') ? 'three' : undefined,
      },
    },
  },
});
