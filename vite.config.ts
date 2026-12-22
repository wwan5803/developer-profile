// Serves the built dist/ for `npm run preview` and the Playwright tests, at the
// base path the build used, so its asset URLs resolve.
import { BASE_PATH } from '@profile/shared/vite';
import { defineConfig } from 'vite';

export default defineConfig({ base: BASE_PATH });
