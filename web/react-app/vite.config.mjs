// Build, dev server and unit tests (Vitest) of the site.
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],

  build: {
    // The names the rest of the repo expects: e2e/serve.js, deploy/deploy.sh
    // and the nginx config serve ./build, with the hashed files in /static.
    outDir: 'build',
    assetsDir: 'static',
    emptyOutDir: true,
    // Create React App inlined images up to 10 000 bytes, and the trail dot
    // depends on it: as a file, it was fetched on the first pointer move,
    // after the page had loaded (see EntropyCollector.css).
    // The WASM is never inlined, whatever its size: the page fetches it, and
    // the CSP (connect-src 'self') refuses a fetch of a data: URL.
    assetsInlineLimit: (file, content) => !file.endsWith('.wasm') && content.length < 10000,
    sourcemap: false,
  },

  // This machine only. Port 3000, as before.
  server: {
    host: '127.0.0.1',
    port: 3000,
    strictPort: true,
  },

  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/setupTests.js'],
    include: ['src/**/*.test.{js,jsx}'],
    // Spies on console and on the canvas go back to the real methods after
    // each test.
    restoreMocks: true,
  },
});
