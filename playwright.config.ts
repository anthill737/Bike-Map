import { defineConfig, devices } from '@playwright/test'

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: !!process.env['CI'],
  retries: process.env['CI'] ? 2 : 0,
  workers: process.env['CI'] ? 1 : undefined,
  reporter: 'html',
  use: {
    baseURL: 'http://localhost:5174',
    trace: 'on-first-retry',
    // Block service workers so page.route() mocks can intercept all network
    // requests. The app's sw.js is a pass-through PWA worker; blocking it
    // in tests has no functional impact.
    serviceWorkers: 'block',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  webServer: {
    // Use `npx vite` directly (avoids Windows npm child-process orphan issue) with
    // --mode playwright so .env.playwright's VITE_DEV_SKIP_AUTH=false overrides .env.
    // reuseExistingServer:false guarantees the correct environment on every run;
    // kill any stale process on 5174 with `kill-test-server.ps1` if needed.
    command: 'npx vite --port 5174 --mode playwright',
    url: 'http://localhost:5174',
    reuseExistingServer: false,
    // Explicitly set VITE_DEV_SKIP_AUTH=false so the auth flow is active during
    // E2E tests. Without this, the value inherited from the parent process
    // (VITE_DEV_SKIP_AUTH=true from the dev .env) wins over .env.playwright,
    // because Vite never overrides existing process-env variables from .env files.
    env: {
      VITE_DEV_SKIP_AUTH: 'false',
    },
  },
})
