import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const page = (p: string) => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig({
  base: './',
  build: {
    // three.js is a lazily loaded 130 KB gzip chunk, so its raw size is expected.
    chunkSizeWarningLimit: 600,
    target: 'es2022',
    cssCodeSplit: true,
    rollupOptions: {
      // Two pages: the CV and the Overdrive game at /game/.
      input: {
        main: page('./index.html'),
        game: page('./game/index.html'),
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
