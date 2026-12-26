// Days in a row, the counting of visits (track.js) and the owner's page (stats.html).
import { test, expect } from '../helpers/mock.js';
import { waitMyTurn, playOneTurn } from '../helpers/play.js';
const days = (page, ago) => page.addInitScript(a => { if (sessionStorage.getItem('seeded')) return; sessionStorage.setItem('seeded', '1'); localStorage.setItem('play_days', JSON.stringify(a.map(n => { const d = new Date(); d.setDate(d.getDate() - n); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }))); }, ago);
const sent = sb => sb.calls.filter(c => c.path === '/rest/v1/rpc/track').map(c => c.body.p);
const tracked = page => page.addInitScript(() => localStorage.setItem('track_test', '1'));
test('the run of days: a missed day a week is forgiven, two are not', async ({ page }) => {
  await page.goto('/home.html?guest=1'); await expect(page.locator('#streakCard')).toBeHidden();
  const run = (on, end) => page.evaluate(([on, end]) => { const h = {}; on.forEach(n => { h[n] = 1; }); return DAYS.run(h, end); }, [on, end]);
  expect(await run([100, 99, 98], 100)).toBe(3); expect(await run([100, 98, 97], 100)).toBe(3); expect(await run([100, 97, 96], 100)).toBe(1);
  expect(await run([100, 98, 96, 95], 100)).toBe(2); expect(await run([100, 98, 97, 96, 95, 94, 93, 91], 100)).toBe(8);
});
test('Home shows the run, asks for today, and says when today is done', async ({ page }) => {
  await days(page, [1, 2, 3]); await page.goto('/home.html?guest=1');
  await expect(page.locator('#streakT')).toHaveText('Days in a row: 3'); await expect(page.locator('#streakS')).toHaveText('Play a game or solve the position to keep it'); await expect(page.locator('#week .on')).toHaveCount(3);
  await page.locator('#streakCard').click(); await expect(page).toHaveURL(/learn\.html\?daily=1/);
  for (let i = 0; i < 2 && !(await page.locator('#doneArea').isVisible()); i++) { await page.waitForFunction(() => window.L && L.daily); await page.locator('#btnShow').click(); await expect(page.locator('#btnNext')).toBeEnabled({ timeout: 15000 }); await page.locator('#btnNext').click(); }
  await expect(page.locator('#dayChip')).toHaveText('Days in a row: 4'); await expect(page.locator('#doneShare')).toBeVisible();
  await page.goto('/home.html'); await expect(page.locator('#streakT')).toHaveText('Days in a row: 4'); await expect(page.locator('#streakS')).toHaveText('Done for today. See you tomorrow');
});
test('weekday names are in the player’s language even where the browser lacks it', async ({ page }) => { await days(page, [1]); await page.addInitScript(() => localStorage.setItem('lang', 'hy')); await page.goto('/home.html?guest=1'); await expect(page.locator('#week')).toContainText('Շբթ'); await expect(page.locator('#week')).not.toContainText(/[A-Za-z]/); });
test('an old run that was broken is not shown as alive', async ({ page }) => { await days(page, [5, 6, 7, 8]); await page.goto('/home.html?guest=1'); await expect(page.locator('#streakT')).toHaveText('Days in a row: 0 · Best: 4'); });
test('giving up does not count as a day', async ({ page }) => {
  await page.goto('/game.html?lvl=easy&to=1'); await waitMyTurn(page); await page.locator('#resignBtn').click(); await page.locator('.nbconfirm .ok').click(); await expect(page.locator('#overlay')).toHaveClass(/show/);
  await expect(page.locator('#dayChip')).toHaveCount(0); expect(await page.evaluate(() => DAYS.state().any)).toBe(false);
});
for (const [url, win] of [['/game.html', 'endGame(WHITE)'], ['/bg_game.html', 'endGame(YOU)']]) test(`${url}: a finished game counts the day once`, async ({ page }) => {
  await days(page, [1]); await page.goto(url + '?lvl=easy&to=1'); await waitMyTurn(page); await page.evaluate(win); await expect(page.locator('#dayChip')).toHaveText('Days in a row: 2');
  await page.locator('#againBtn').click(); await waitMyTurn(page); await page.evaluate(win); await expect(page.locator('#overlay')).toHaveClass(/show/); await expect(page.locator('#dayChip')).toHaveCount(0);
});
test('a signed-in player gets the days kept with the account', async ({ page, sb }) => {
  const d = new Date(); d.setDate(d.getDate() - 1); sb.rpc.sync_days = [d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0')];
  await page.signIn(); await page.goto('/home.html'); await expect(page.locator('#streakT')).toHaveText('Days in a row: 1');
});
test('a guest who comes back goes straight to Home; after signing out the first screen stays', async ({ page }) => {
  await page.goto('/auth.html'); await page.locator('#guest').click(); await expect(page).toHaveURL(/home\.html/);
  await page.goto('/index.html'); await expect(page).toHaveURL(/home\.html/); await page.goto('/auth.html?mode=signin'); await expect(page.locator('#email')).toBeVisible();
});
test('counting: a game is followed from open to left, by random numbers only', async ({ page, sb }) => {
  await tracked(page); await page.goto('/game.html?lvl=easy&to=1'); await playOneTurn(page); await expect.poll(() => sent(sb).some(e => e.detail === 'play'), { timeout: 9000 }).toBe(true);
  await page.evaluate(() => { Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true }); document.dispatchEvent(new Event('visibilitychange')); });
  await expect.poll(() => sent(sb).some(e => e.detail === 'leave' && e.n >= 1)).toBe(true);
  const g = sent(sb).filter(e => e.name === 'game'); expect(new Set(g.map(e => e.gid)).size).toBe(1); expect(g[0]).toMatchObject({ game: 'narde', level: 'easy', detail: 'open', n: 0 });
  expect(sent(sb).every(e => Object.keys(e).every(k => ['vid', 'sid', 'name', 'page', 'game', 'level', 'gid', 'n', 'secs', 'detail', 'lang', 'phone', 'signed'].includes(k)))).toBe(true);
  // the same game after a reload is the same game
  await page.goto('/game.html?resume=1&lvl=easy&to=1'); await waitMyTurn(page); await page.locator('#resignBtn').click(); await page.locator('.nbconfirm .ok').click();
  await expect.poll(() => sent(sb).filter(e => e.detail === 'resign').map(e => e.gid)).toEqual([g[0].gid]);
});
test('counting stays off when the owner switched it off, or tracking is refused', async ({ page, sb }) => {
  await tracked(page); await page.addInitScript(() => localStorage.setItem('no_track', '1')); await page.goto('/home.html?guest=1'); await page.waitForTimeout(500); expect(sent(sb)).toEqual([]);
});
const REPORT = { from: '2026-12-13', visitors: 64, new: 58, steps: [64, 47, 39, 18, 11, 9], cohort: 50, came_back: 8,
  by_day: Array.from({ length: 14 }, (_, i) => ({ d: '2026-12-' + (13 + i), v: [2, 3, 0, 4, 6, 5, 9, 3, 7, 8, 6, 12, 10, 7][i], g: [1, 1, 0, 2, 3, 1, 4, 0, 2, 5, 2, 6, 5, 3][i] })),
  games: [{ game: 'narde', level: 'easy', started: 31, finished: 14, won: 9, resigned: 4, timeout: 0, left: 13 }, { game: 'narde', level: 'hard', started: 17, finished: 9, won: 3, resigned: 3, timeout: 0, left: 5 }, { game: 'backgammon', level: 'medium', started: 12, finished: 7, won: 3, resigned: 1, timeout: 0, left: 4 }],
  left_at: [8, 12, 9, 6, 3], lessons: [{ game: 'narde', n: 1, started: 15, done: 12 }, { game: 'narde', n: 2, started: 11, done: 9 }], daily: { opened: 14, finished: 10, solved: 6, shared: 2 }, search: { started: 9, found: 0, wait: 41 }, invite: { started: 4, found: 1 },
  last_page: [{ page: 'game', c: 40 }, { page: 'home', c: 22 }, { page: 'online', c: 9 }], langs: [{ lang: 'hy', c: 33 }, { lang: 'ru', c: 20 }], phone: 51, signed: 7 };
test('the owner sees the biggest stop first; nothing runs off a phone screen', async ({ page, sb, errors }) => {
  sb.rpc.owner_report = REPORT; sb.rpc.owner_errors = []; await page.signIn(); await page.goto('/stats.html');
  await expect(page.locator('#lead b')).toHaveText('Most people stop here: 21 of 39 start a game but don’t finish one.'); await expect(page.locator('#tR')).toHaveText('16%');
  await page.locator('#cols button').nth(11).click(); await expect(page.locator('#tip')).toHaveText('24 Dec: 12 visitors, 6 games finished');
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0); expect(await page.evaluate(() => { const t = document.querySelector('#games'); return t.scrollWidth - t.parentNode.clientWidth; })).toBeLessThanOrEqual(0); expect(errors).toEqual([]);
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT + test.info().project.name + '.png', fullPage: true });
  await page.locator('#mine').click(); expect(await page.evaluate(() => localStorage.getItem('no_track'))).toBe('1');
});
test('the numbers need a sign-in', async ({ page }) => { await page.goto('/stats.html'); await expect(page.locator('#msg')).toContainText('owner’s account'); });
