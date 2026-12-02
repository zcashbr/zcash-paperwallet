// End-to-end tests run against the production bundle in ./build.
// Run `npm run build` first, then `npm run test:e2e`.
// Port 4173, or PW_PORT if that one is taken: `PW_PORT=4273 npm run test:e2e`.
const { defineConfig } = require('@playwright/test');
const { ORIGIN, PORT } = require('./e2e/origin');

module.exports = defineConfig({
  testDir: './e2e',
  timeout: 60000,
  fullyParallel: false,
  workers: 1,
  reporter: 'list',
  use: {
    baseURL: ORIGIN,
    // System Chrome by default, so no browser download is needed.
    // Set PW_CHANNEL=chromium to use Playwright's own build instead.
    channel: process.env.PW_CHANNEL || 'chrome',
    viewport: { width: 1280, height: 800 },
  },
  webServer: {
    command: 'node e2e/serve.js',
    url: ORIGIN,
    env: { PORT: String(PORT) },
    reuseExistingServer: false,
  },
});
