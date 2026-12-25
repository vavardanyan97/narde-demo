import { defineConfig } from '@playwright/test';
export default defineConfig({ testDir: '.', timeout: 180_000, workers: 2, retries: 0, reporter: [['list']],
  use: { baseURL: 'http://127.0.0.1:4173', serviceWorkers: 'block', browserName: 'chromium' },
  webServer: { command: 'node ' + (process.env.SITE === '.' ? '../server.mjs' : '../' + process.env.SITE + '/server.mjs'), url: 'http://127.0.0.1:4173/auth.html' },
  projects: [ { name: 'small', use: { viewport: { width: 360, height: 640 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true } },
    { name: 'phone', use: { viewport: { width: 412, height: 860 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true } } ] });
