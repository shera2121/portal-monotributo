import { defineConfig } from '@playwright/test';

const PORT = Number(process.env.PW_PORT || 4173);
const BASE_URL = process.env.PW_BASE_URL || `http://127.0.0.1:${PORT}`;
const USE_EXTERNAL_SERVER = process.env.PW_SKIP_WEBSERVER === '1';

export default defineConfig({
  testDir: './e2e',
  timeout: 45_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list']],
  use: {
    baseURL: BASE_URL,
    headless: true,
    viewport: { width: 1280, height: 860 },
    serviceWorkers: 'block',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure'
  },
  ...(USE_EXTERNAL_SERVER
    ? {}
    : {
        webServer: {
          command: `npm run preview -- --host 127.0.0.1 --port ${PORT} --strictPort`,
          url: BASE_URL,
          reuseExistingServer: true,
          timeout: 60_000
        }
      })
});
