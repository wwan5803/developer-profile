import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';

const page = (p: string) => fileURLToPath(new URL(p, import.meta.url));

/**
 * Fills %SITE_URL% in each page, for the link-preview image. Chat apps and
 * LinkedIn need an absolute URL there, so deploys should set SITE_URL, for
 * example SITE_URL=https://wesley.dev/ npm run build. Without it the path stays
 * relative, which browsers resolve but most preview crawlers ignore.
 */
function siteUrl(): Plugin {
  const abs = process.env.SITE_URL?.replace(/\/?$/, '/');
  return {
    name: 'site-url',
    transformIndexHtml: {
      order: 'pre',
      handler(html, ctx) {
        const depth = ctx.path.split('/').length - 2;
        return html.replaceAll('%SITE_URL%', abs ?? ('../'.repeat(depth) || './'));
      },
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [siteUrl()],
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
