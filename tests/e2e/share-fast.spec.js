// Link previews and the app icon; the offer of a faster computer after a game.
import { test, expect } from '../helpers/mock.js';
import { waitMyTurn } from '../helpers/play.js';
const PAGES = ['index', 'auth', 'home', 'play', 'learn', 'profile', 'online', 'game', 'bg_game', 'review', 'bg_review', 'legal'];
test('every page has a picture and a title for shared links, and an icon', async ({ request }) => {
  for (const p of PAGES) { const h = await (await request.get('/' + p + '.html')).text();
    for (const k of ['og:title', 'og:description', 'og:image"', 'apple-touch-icon', 'rel="manifest"']) expect(h, p + ' ' + k).toContain(k); }
  const m = await (await request.get('/manifest.webmanifest')).json(); expect((await request.get(m.start_url)).ok()).toBe(true);
  for (const f of ['/icons/share.jpg', '/icons/icon.svg', '/icons/favicon-48.png', '/icons/apple-touch.png', ...m.icons.map(i => i.src)]) expect((await request.get(f)).ok(), f).toBe(true);
});
const over = async page => { await waitMyTurn(page); await page.locator('#resignBtn').click(); await page.locator('.nbconfirm .ok').click(); await expect(page.locator('#overlay')).toHaveClass(/show/); };
for (const url of ['/game.html', '/bg_game.html']) test(`${url}: after a game a faster computer is offered, and not again once chosen`, async ({ page }) => {
  await page.goto(url + '?lvl=easy&to=1'); await over(page);
  await expect(page.locator('#fastOffer')).toContainText('Is the computer too slow?'); await page.locator('#fastOffer button').click();
  expect(await page.evaluate(() => NB.fast())).toBe(true);
  await page.locator('#againBtn').click(); await over(page); await expect(page.locator('#fastOffer')).toHaveCount(0);
});
for (const lang of ['en', 'hy', 'uz', 'el', 'ka', 'az', 'fa']) test(`${lang}: Resign fits next to the clock and the pips on a small phone`, async ({ page }) => {
  await page.setViewportSize({ width: 340, height: 640 }); await page.addInitScript(l => localStorage.setItem('lang', l), lang);
  await page.goto('/game.html?lvl=easy&to=1&clock=30'); await waitMyTurn(page);
  await page.evaluate(() => { ECLK.set(Object.keys(NB.clocks).find(k => NB.clocks[k] && k !== 'none' && k !== '0') || CLK); });
  const r = await page.evaluate(() => { const b = document.querySelector('#youbar').getBoundingClientRect(), q = [...document.querySelectorAll('#youbar > *:not([hidden])')].map(e => e.getBoundingClientRect()).filter(x => x.width).sort((a, c) => a.left - c.left);
    return { out: q.some(x => x.left < -1 || x.right > innerWidth + 1), hit: q.some((x, i) => i && x.left < q[i - 1].right - 1), wide: document.documentElement.scrollWidth > innerWidth + 1 }; });
  expect(r).toEqual({ out: false, hit: false, wide: false });

});
