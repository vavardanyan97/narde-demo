import { defineConfig, devices } from '@playwright/test';
const exe = process.env.CHROMIUM_PATH;   // local runs can point at their own Chromium; CI uses Playwright's
const launchOptions = exe ? { executablePath: exe, args: ['--no-sandbox', '--no-zygote', '--headless=shell'] } : {};
export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 2 : 4,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: { baseURL: 'http://127.0.0.1:4173', timezoneId: 'UTC', locale: 'en-US', trace: 'retain-on-failure', screenshot: 'only-on-failure', serviceWorkers: 'block' },
  webServer: { command: 'node server.mjs', url: 'http://127.0.0.1:4173/auth.html', reuseExistingServer: !process.env.CI },
  projects: [
    { name: 'phone', use: { ...devices['Pixel 7'], browserName: 'chromium', launchOptions } },
    { name: 'desktop', use: { viewport: { width: 1366, height: 820 }, browserName: 'chromium', launchOptions } },
  ],
});
