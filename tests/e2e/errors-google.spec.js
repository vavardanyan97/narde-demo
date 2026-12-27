// What breaks on a player's screen is reported without saying who; the owner sees and closes it. Google's own button on listed addresses.
import { test, expect } from '../helpers/mock.js';
const got = sb => sb.calls.filter(c => c.path === '/rest/v1/rpc/report_error').map(c => c.body.p);
test('a broken page is reported once, without links, emails or tokens; a lost connection is not', async ({ page, sb }) => {
  await page.addInitScript(() => localStorage.setItem('track_test', '1')); await page.goto('/game.html?lvl=easy&to=1');
  await page.evaluate(() => { const go = f => setTimeout(f, 0); const bad = () => { throw new Error('Oops a@b.com https://x.am/online.html?join=SECRET eyJhbGciOi.abc.def'); }; go(bad); go(bad); Promise.reject(new Error('second')); Promise.reject(new TypeError('Failed to fetch')); });
  await expect.poll(() => got(sb).length).toBe(2); const [a] = got(sb).filter(e => /Oops/.test(e.message)); expect(a.message).not.toMatch(/a@b|SECRET|eyJ/); expect(a.page).toBe('game'); expect(a.browser).toMatch(/Chrome \d+/);
  expect(Object.keys(a).sort()).toEqual(['browser', 'lang', 'message', 'page', 'place', 'version']); await page.waitForTimeout(400); expect(got(sb).length).toBe(2);
  await page.evaluate(() => { for (let i = 0; i < 20; i++) setTimeout(() => { throw new Error('many ' + i); }, 0); }); await page.waitForTimeout(500); expect(got(sb).length).toBeLessThanOrEqual(5);
});
test('the owner sees open problems and can close one', async ({ page, sb }) => {
  sb.rpc.owner_report = { from: '2026-12-25', visitors: 0, new: 0, steps: [0, 0, 0, 0, 0, 0], cohort: 0, came_back: 0, by_day: [{ d: '2026-12-25', v: 0, g: 0 }], games: [], left_at: [0, 0, 0, 0, 0], lessons: [], daily: {}, search: {}, invite: {}, last_page: [], langs: [] };
  sb.rpc.owner_errors = [{ key: 'k1', message: 'x is not a function <b>', place: 'game.html:10', page: 'game', times: 3, last_at: '2026-12-25T10:00:00Z', browser: 'Safari 18 · iPhone' }]; sb.rpc.owner_fixed = null;
  await page.signIn(); await page.goto('/stats.html'); await expect(page.locator('#errL b')).toHaveText('x is not a function <b>'); await expect(page.locator('#errN')).toContainText('1 open problem'); expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  sb.rpc.owner_errors = []; await page.locator('#errL button').click(); await expect(page.locator('#errN')).toHaveText('None. Good.'); expect(sb.calls.find(c => c.path.endsWith('/owner_fixed')).body).toEqual({ p_key: 'k1' });
});
test('Google: the usual button by default; its own button where the address is listed', async ({ page }) => {
  await page.route('https://accounts.google.com/gsi/client', r => r.fulfill({ contentType: 'text/javascript', body: "window.google={accounts:{id:{initialize:o=>{window.__o=o},renderButton:(e)=>{e.innerHTML='<button id=gsi>Continue with Google</button>'}}}}" }));
  await page.goto('/auth.html'); await expect(page.locator('#google')).toBeVisible(); await expect(page.locator('#gsi')).toHaveCount(0);
  await page.addInitScript(() => { window.GOOGLE_HERE = [location.host]; }); await page.goto('/auth.html'); await expect(page.locator('#gsi')).toBeVisible(); await expect(page.locator('#google')).toBeHidden(); expect(await page.evaluate(() => __o.nonce.length)).toBe(64);
});
