import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { lessonPages } from './scripts/lesson-pages.mjs';

// Keep the simulator's entry, release manifest and startup budget independent.
// This second document needs neither Bitcoin dependencies nor Node polyfills.
export default defineConfig({
  publicDir: false,
  build: {
    emptyOutDir: false, sourcemap: true, manifest: '.vite/lessons.json',
    rollupOptions: { input: 'lessons/index.html', output: { entryFileNames: 'assets/lessons-[hash].js' } }
  },
  plugins: [react(), lessonPages()]
});
