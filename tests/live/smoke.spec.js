// The live site, as a guest: every page loads without script errors, the
// sign-in page works, and a guest can play turns against both engines.
import { test, expect } from '@playwright/test';
import crypto from 'node:crypto';
import { playOneTurn } from '../helpers/play.js';

function watch(page) { const errs = []; page.on('pageerror', e => errs.push(e.message)); return errs; }

for (const p of ['auth.html', 'home.html?guest=1', 'game.html?lvl=easy', 'bg_game.html?lvl=easy', 'review.html', 'bg_review.html', 'online.html']) {
  test(`${p} loads with no script errors`, async ({ page }) => {
    const errs = watch(page);
    const res = await page.goto('/' + p);
    expect(res.status()).toBe(200);
    await page.waitForTimeout(2500);
    expect(errs).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
  });
}
test('sign-in page: guest button goes to the guest home', async ({ page }) => {
  await page.goto('/auth.html');
  await page.locator('#guest').click();
  await expect(page).toHaveURL(/home\.html/);
});
test('guest plays two turns of Long Narde against Easy', async ({ page }) => {
  const errs = watch(page);
  await page.goto('/game.html?lvl=easy&to=1');
  await playOneTurn(page); await playOneTurn(page);
  expect(errs).toEqual([]);
});
test('guest plays two turns of backgammon against Easy', async ({ page }) => {
  const errs = watch(page);
  await page.goto('/bg_game.html?lvl=easy&to=1');
  await playOneTurn(page); await playOneTurn(page);
  expect(errs).toEqual([]);
});
test('every pinned third-party script still matches its integrity hash', async ({ page, request }) => {
  await page.goto('/auth.html');
  const scripts = await page.evaluate(() => [...document.scripts].filter(s => s.src && s.integrity).map(s => ({ src: s.src, sri: s.integrity })));
  for (const s of scripts) {
    const body = await (await request.get(s.src)).body();
    expect('sha384-' + crypto.createHash('sha384').update(body).digest('base64'), s.src).toBe(s.sri);
  }
});
test('security headers are served', async ({ page }) => {
  test.skip(!process.env.EXPECT_HEADERS, 'set EXPECT_HEADERS=1 once vercel.json is live');
  const h = (await page.goto('/auth.html')).headers();
  expect(h['content-security-policy']).toContain("frame-ancestors 'none'");
  expect(h['x-content-type-options']).toBe('nosniff');
});
