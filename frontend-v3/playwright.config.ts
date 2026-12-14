import { defineConfig, devices } from '@playwright/test';

// Backend must already be up (just e2e-backend). The app is served by `vite preview`,
// which proxies /storefront → API_UPSTREAM (default http://localhost:8080).
// E2E_BASE_URL: test an already running storefront instead (e.g. `just demo`: http://localhost:8000, with
// MAILPIT_URL=http://localhost:8025 and CRK_OWNER_PASSWORD from .env.demo).
const port = Number(process.env.E2E_WEB_PORT ?? 4173);
const external = process.env.E2E_BASE_URL;
// @playwright/test is pinned to the preinstalled playwright; override the browser binary if needed.
const executablePath = process.env.PW_CHROMIUM_PATH || undefined;

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: external ?? `http://127.0.0.1:${port}`,
    trace: 'off',
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'], launchOptions: { executablePath } } },
  ],
  webServer: external
    ? undefined
    : {
        command: `npx vite preview --host 127.0.0.1 --port ${port} --strictPort`,
        url: `http://127.0.0.1:${port}`,
        reuseExistingServer: !process.env.CI,
        timeout: 60_000,
      },
});
