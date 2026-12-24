// The clock against the computer (picked on Play): no limit by default, 30 s or
// 12 s a move with spare time; it runs only on your turn; running out is a
// practice loss; a saved game keeps its clock and its spare time.
import { test, expect } from '../helpers/mock.js';
import { playOneTurn, waitMyTurn } from '../helpers/play.js';

test('Play: no limit by default; the pick is remembered and goes into the game links', async ({ page }) => {
  await page.goto('/play.html');
  await expect(page.locator('#clk button.on')).toHaveText('No limit');
  await page.locator('#clk button[data-c="standard"]').click();
  await expect(page.locator('#cpu a').first()).toHaveAttribute('href', /clk=standard/);
  await page.reload();
  await expect(page.locator('#clk button.on')).toHaveText('12 s');
});

for (const [name, url] of [['Long Narde', '/game.html'], ['backgammon', '/bg_game.html']]) {
  test(`${name}: no limit shows no clock`, async ({ page }) => {
    await page.goto(url + '?lvl=easy&to=1');
    await waitMyTurn(page);
    await expect(page.locator('#youClock')).toBeHidden();
  });

  test(`${name}: with 12 s a move your clock counts down on your turn and keeps the spare time`, async ({ page }) => {
    await page.goto(url + '?lvl=easy&to=1&clk=standard');
    await waitMyTurn(page);
    await expect(page.locator('#youClock')).toBeVisible();
    await expect(page.locator('#youClock')).toContainText('+2:00');
    await expect(page.locator('#matchlbl')).toContainText('12 s a move');
  });

  test(`${name}: running out of time is a practice loss`, async ({ page, sb }) => {
    await page.signIn();
    await page.clock.install();
    await page.goto(url + '?lvl=easy&to=3&clk=standard');
    await page.clock.runFor(3000);
    await waitMyTurn(page);
    await page.clock.runFor(12000 + 120000 + 1000);
    await expect(page.locator('#overlay')).toHaveClass(/show/);
    await expect(page.locator('#winTitle')).toHaveText('Out of time');
    await expect(page.locator('#winText')).toContainText('You ran out of time');
    const rpc = sb.calls.filter(c => c.path.startsWith('/rest/v1/rpc/submit_'));
    expect(rpc.length).toBe(1); expect(rpc[0].body.p_won).toBe(false);
  });

  test(`${name}: a saved game keeps its clock and spare time, whatever Play says now`, async ({ page }) => {
    await page.clock.install();
    await page.goto(url + '?lvl=easy&to=1&clk=standard');
    await page.clock.runFor(3000);
    await waitMyTurn(page);
    await page.clock.runFor(20000);                         // 8 s into the spare time
    await playOneTurn(page);
    await waitMyTurn(page);
    const key = url.includes('bg') ? 'bg_saved' : 'narde_saved';
    const s = await page.evaluate(k => JSON.parse(localStorage.getItem(k)), key);
    expect(s.clk).toBe('standard'); expect(s.bank).toBeLessThan(113000); expect(s.bank).toBeGreaterThan(100000);
    await page.evaluate(() => localStorage.setItem('engine_clock', 'none'));
    await page.goto(url + '?resume=1&lvl=easy&to=1');
    await page.clock.runFor(2000);
    await waitMyTurn(page);
    await expect(page.locator('#youClock')).toBeVisible();
    await expect(page.locator('#youClock small')).toHaveText(/\+1:(4|5)\d/);
  });
}
