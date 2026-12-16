import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';
import { fileURLToPath } from 'node:url';

// `vite --mode mock` swaps the Forge bridge for an in-browser stand-in that serves the bundled
// EPA snapshot, so pages render outside Jira for Playwright and design review.
export default defineConfig(({ mode }) => ({
  root: fileURLToPath(new URL('.', import.meta.url)),
  base: './',
  plugins: [preact()],
  resolve: {
    alias: mode === 'mock' ? { '@forge/bridge': fileURLToPath(new URL('./mock/mock-bridge.js', import.meta.url)) } : {},
  },
  server: { fs: { allow: ['..'] }, port: 5181 },
  build: {
    outDir: fileURLToPath(new URL('../static/ui', import.meta.url)),
    emptyOutDir: true,
    chunkSizeWarningLimit: 2000,
  },
}));
