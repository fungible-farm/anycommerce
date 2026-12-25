import { defineConfig, devices } from '@playwright/test';

// Backend must already be up (just e2e-backend). `localhost` offers Microsoft sign-in (a mock issuer);
// `127.0.0.1` is the shop's own machine and keeps the owner password.
const port = Number(process.env.E2E_ADMIN_PORT ?? 4174);
const idp = Number(process.env.E2E_IDP_PORT ?? 9400);
const executablePath = process.env.PW_CHROMIUM_PATH || undefined;

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: { baseURL: `http://localhost:${port}`, trace: 'off' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'], launchOptions: { executablePath } } }],
  webServer: {
    command: `npx vite build --outDir .e2e-dist && npx vite preview --outDir .e2e-dist --host 0.0.0.0 --port ${port} --strictPort`,
    url: `http://localhost:${port}/admin/`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    env: {
      VITE_SHOP_HANDLE: 'e2e',
      VITE_STAFF_SSO_ISSUER: `http://localhost:${idp}`,
      VITE_STAFF_SSO_CLIENT_ID: 'admin-spa',
      VITE_STAFF_SSO_SCOPE: 'api://commercerack-admin/access',
    },
  },
});
