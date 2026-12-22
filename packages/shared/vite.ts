// Build settings that the site and the game share.

/** The site's absolute address, ending in a slash, or undefined when SITE_URL isn't set. */
export const SITE_URL = process.env.SITE_URL?.trim() ? process.env.SITE_URL.trim().replace(/\/?$/, '/') : undefined;

/**
 * The path the site is served from, such as '/' or '/my-repo/' for a GitHub
 * Pages project site. The site's pages link their assets from here, and the
 * Playwright server serves dist/ here too.
 */
export const BASE_PATH = SITE_URL ? new URL(SITE_URL).pathname : '/';

/**
 * Names the Rolldown code-splitting group that puts three.js in one chunk
 * called "three". three/examples (the game's bloom passes) stays out of it, so
 * pages that never use bloom never download it.
 */
export const threeChunk = (id: string) =>
  id.includes('node_modules/three') && !id.includes('/examples/') ? 'three' : null;
