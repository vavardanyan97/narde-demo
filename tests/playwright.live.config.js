// Smoke tests against the real, deployed site (no mocks). Read-only: they
// never sign in and never write to the database. LIVE_URL picks the site.
import { defineConfig, devices } from '@playwright/test';
export default defineConfig({
  testDir: './live',
  timeout: 90_000,
  retries: 1,
  reporter: [['list'], ['html', { open: 'never', outputFolder: 'playwright-report-live' }]],
  use: { baseURL: process.env.LIVE_URL || 'https://narde-demo.vercel.app', trace: 'retain-on-failure', screenshot: 'only-on-failure' },
  projects: [
    { name: 'live-phone', use: { ...devices['Pixel 7'] } },
    { name: 'live-desktop', use: { viewport: { width: 1366, height: 820 } } },
  ],
});
