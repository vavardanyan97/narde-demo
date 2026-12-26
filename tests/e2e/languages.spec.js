// Languages: the region's language is there from the first paint, nothing is left in
// English, a pick is kept, right-to-left pages keep the board as it is.
import { test, expect } from '../helpers/mock.js';
import { waitMyTurn } from '../helpers/play.js';
// brand, tab titles, and placeholders that are replaced before anyone sees them stay as they are
const KEEP = /^(Narde|(Narde|Backgammon|Long Narde) — .*|● .*|AI|Engine|Backgammon engine|Rematch|Victory|Match|Main|you@example\.com|Pip count: .*|Your time: this move, .*)$/;
const missing = async p => (await p.evaluate(() => L10N.missing())).filter(t => !KEEP.test(t));
const setLang = (p, l) => p.addInitScript(c => { if (!localStorage.getItem('lang')) localStorage.setItem('lang', c); }, l);

test.describe('in Armenia', () => {
  test.use({ timezoneId: 'Asia/Yerevan', locale: 'en-US' });
  test('the site opens in Armenian, and another language can be picked and stays', async ({ page }) => {
    await page.goto('/auth.html');
    await expect(page.locator('#guest')).toHaveText('Խաղալ հիմա');
    await page.locator('.langpick select').selectOption('ru');
    await expect(page.locator('#guest')).toHaveText('Играть');
    await page.goto('/home.html?guest=1');
    await expect(page.locator('.qt .n').first()).toHaveText('Легко');
    expect(await page.evaluate(() => document.documentElement.lang)).toBe('ru');
  });
});
test('outside those regions it is English, with nothing extra loaded', async ({ page }) => {
  const got = []; page.on('request', r => got.push(r.url()));
  await page.goto('/home.html?guest=1'); await expect(page.locator('.qt .n').first()).toHaveText('Easy');
  expect(got.filter(u => u.includes('/i18n/'))).toEqual([]);
});
for (const l of ['hy', 'ru', 'tr', 'ka', 'fa'])
  test(`${l}: no English is left on any page, and nothing runs off the screen`, async ({ page, errors }) => {
    test.setTimeout(120_000); await setLang(page, l); const left = {};
    const look = async n => { await page.waitForTimeout(250); const m = await missing(page); if (m.length) left[n] = m; expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), n + ' sideways').toBeLessThanOrEqual(1); };
    await page.goto('/auth.html'); await look('auth'); await page.locator('#goSignup').click(); await page.locator('#name').fill('x'); await look('signup');
    for (const u of ['home.html?guest=1', 'play.html', 'play.html?game=bg', 'learn.html', 'learn.html?game=bg', 'profile.html', 'online.html', 'review.html']) { await page.goto('/' + u); await look(u); }
    for (const [g, n] of [['narde', 8], ['bg', 7]]) for (let i = 1; i <= n; i++) { await page.goto(`/learn.html?game=${g}&lesson=${i}`);
      const k = await page.evaluate(() => L.steps.length);
      for (let s = 0; s < k; s++) { await page.evaluate(x => { SI = x; showStep(); const st = L.steps[x], o = st.play || st.tap || st.ask || {}; const d = document.createElement('div'); d.id = 'probe'; [o.good, o.bad, o.sub, o.bub, ...(st.demo || []).map(a => a.bub)].filter(Boolean).forEach(t => { const q = document.createElement('p'); q.textContent = t; d.append(q); }); document.getElementById('probe')?.remove(); document.body.append(d); }, s); await page.waitForTimeout(15); }
      const m = await missing(page); if (m.length) left[g + i] = m; }
    for (const u of ['game.html', 'bg_game.html']) { await page.goto(`/${u}?lvl=easy&to=3&clk=relaxed`); await waitMyTurn(page); await page.locator('#menuBtn').click(); await look(u); }
    expect(left).toEqual({}); expect(errors).toEqual([]);
  });
test('Arabic: the page reads right to left, the board does not mirror', async ({ page }) => {
  await setLang(page, 'ar'); await page.goto('/game.html?lvl=easy&to=1'); await waitMyTurn(page);
  expect(await page.evaluate(() => document.documentElement.dir)).toBe('rtl');
  const x = await page.evaluate(() => [cellEls[23].el.getBoundingClientRect().left, cellEls[12].el.getBoundingClientRect().left, document.getElementById('trayW').getBoundingClientRect().left]);
  expect(x[0]).toBeGreaterThan(x[1]); expect(x[2]).toBeGreaterThan(x[0]);
});
test('a player name that is also a word is not translated', async ({ page, sb }) => {
  await setLang(page, 'ru'); await page.goto('/home.html?guest=1');
  const t = await page.evaluate(async () => { const a = document.createElement('div'); a.setAttribute('data-raw', ''); a.textContent = 'Computer'; const b = document.createElement('div'); b.textContent = 'Computer'; document.body.append(a, b); await new Promise(r => setTimeout(r, 30)); return [a.textContent, b.textContent]; });
  expect(t).toEqual(['Computer', 'Компьютер']);
});
