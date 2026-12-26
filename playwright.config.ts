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
  webServer: [
    {
      command:
        'cmd /c "cd backend && set DATABASE_URL=sqlite:///./e2e_subtrack.db&& set AUTH_RATE_LIMIT_MAX_REQUESTS=100&& .venv\\Scripts\\python.exe -m app.seed && .venv\\Scripts\\python.exe -m uvicorn app.main:app --port 8000"',
      url: 'http://localhost:8000/health',
      reuseExistingServer: true,
      timeout: 30_000,
    },
    {
      command: 'npx vite --port 5173 --strictPort',
      url: 'http://localhost:5173',
      env: {
        VITE_API_BASE: '',
        VITE_API_BASE_URL: '',
        VITE_API_PROXY_TARGET: 'http://localhost:8000',
        VITE_USE_MOCK: 'false',
      },
      reuseExistingServer: true,
      timeout: 30_000,
    },
  ],
});
