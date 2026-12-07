import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  build: {
    // three.js is a lazily loaded 130 KB gzip chunk, so its raw size is expected.
    chunkSizeWarningLimit: 600,
    target: 'es2022',
    cssCodeSplit: true,
    rollupOptions: {
      output: {
        manualChunks: (id: string) => (id.includes('node_modules/three') ? 'three' : undefined),
      },
    },
  },
});
