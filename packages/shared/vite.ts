// Build settings that the site and the game share.
import type { Plugin } from 'vite';

/** The site's absolute address, ending in a slash, or undefined when SITE_URL isn't set. */
export const SITE_URL = process.env.SITE_URL?.trim() ? process.env.SITE_URL.trim().replace(/\/?$/, '/') : undefined;

/**
 * The path the site is served from, such as '/' or '/my-repo/' for a GitHub
 * Pages project site. The site's pages link their assets from here, and the
 * Playwright server serves dist/ here too.
 */
export const BASE_PATH = SITE_URL ? new URL(SITE_URL).pathname : '/';

/**
 * Fills %SITE_URL% in each page, for the link-preview image. Chat apps and
 * LinkedIn need an absolute URL there, so deploys should set SITE_URL, for
 * example SITE_URL=https://wesley.dev/ npm run build. Without it the path stays
 * relative, which browsers resolve but most preview crawlers ignore.
 * `mount` is where the app sits under the site root, such as '/game'.
 */
export function siteUrl(mount = ''): Plugin {
  return {
    name: 'site-url',
    transformIndexHtml: {
      order: 'pre',
      handler(html, ctx) {
        const depth = (mount + ctx.path).split('/').length - 2;
        return html.replaceAll('%SITE_URL%', SITE_URL ?? ('../'.repeat(depth) || './'));
      },
    },
  };
}

/**
 * Puts three.js in one chunk named "three". three/examples (the game's bloom
 * passes) stays out of it, so pages that never use bloom never download it.
 */
export const threeChunk = (id: string) =>
  id.includes('node_modules/three') && !id.includes('/examples/') ? 'three' : undefined;
