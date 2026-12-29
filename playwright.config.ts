import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  timeout: 30_000,
  retries: 0,
  workers: 1,
  use: {
    baseURL: 'http://localhost:5173',
    headless: true,
    trace: 'on-first-retry',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  // NOTE: The Express + Prisma backend requires a PostgreSQL DATABASE_URL
  // to start (`src/index.ts` calls `prisma.$connect()`). No local PostgreSQL
  // is available in this environment and Render returns 502 `no-deploy`, so
  // the backend webServer cannot be started here. E2E tests that mock all
  // API responses via page.route() can still run against the frontend alone.
  // Tests requiring a live backend (e.g. analytics.spec.ts, billing.spec.ts,
  // payments.spec.ts, subscriptions.spec.ts, reminders.spec.ts) cannot run
  // without a deployed PostgreSQL backend.
  webServer: [
    {
      command: 'npx vite --port 5173 --strictPort',
      url: 'http://localhost:5173',
      env: {
        VITE_API_BASE: '',
        VITE_API_BASE_URL: '',
        VITE_API_PROXY_TARGET: 'http://localhost:3001',
        VITE_USE_MOCK: 'false',
      },
      reuseExistingServer: true,
      timeout: 30_000,
    },
  ],
});
