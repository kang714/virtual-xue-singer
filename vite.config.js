import { defineConfig } from 'vite';

// Relative asset paths support subdirectory hosting.
export default defineConfig({
  base: './',
  build: { target: 'es2022', outDir: 'dist' },
});
