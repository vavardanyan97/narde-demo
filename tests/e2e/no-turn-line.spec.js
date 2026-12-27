// No running text above the board; only short messages that the board can't show itself.
import { test, expect } from '../helpers/mock.js';
import { waitMyTurn, playOneTurn } from '../helpers/play.js';
const shown = page => page.evaluate(() => { const r = document.getElementById('turnpill').getBoundingClientRect(); return r.width > 2 && r.height > 2; });
for (const url of ['/game.html', '/bg_game.html']) test(`${url}: nothing is written above the board, a message floats for a moment`, async ({ page }) => {
  await page.goto(url + '?lvl=easy&to=1'); let seen = false; const t = setInterval(async () => { try { if (await shown(page) && !/Only one die/.test(await page.locator('#tlabel').textContent())) seen = true; } catch (e) {} }, 150);
  await waitMyTurn(page); await playOneTurn(page); await page.waitForTimeout(1500); clearInterval(t); expect(seen).toBe(false); await expect(page.locator('#oppThink')).toBeHidden();
  const top = () => page.locator('#board').evaluate(e => e.getBoundingClientRect().top); const a = await top();
  await page.evaluate(() => NB.say('Link copied', 900)); expect(await shown(page)).toBe(true); expect(await top()).toBe(a); await expect.poll(() => shown(page), { timeout: 4000 }).toBe(false);
});
