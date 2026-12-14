import { defineConfig } from 'vitest/config';

export default defineConfig({
  base: '/portfolio/hofstadter-conway/',
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },
  test: {
    testTimeout: 120000,
  },
});
