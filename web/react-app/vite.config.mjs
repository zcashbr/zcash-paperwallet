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
    // Small images go into the bundle as data: URLs, which img-src allows,
    // as Create React App did up to 10 000 bytes. Nothing else is inlined,
    // whatever its size: the CSP refuses a font from a data: URL (font-src
    // 'self') and a fetch of one (connect-src 'self', the WASM).
    assetsInlineLimit: (file, content) =>
      /\.(png|jpe?g|gif|webp|svg)$/i.test(file) && content.length < 10000,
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
