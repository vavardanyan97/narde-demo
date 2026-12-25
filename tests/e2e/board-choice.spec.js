// The six boards: Walnut for a new player, the player's own choice kept, one tap to change it
// in the game's menu or on Profile, and the same board on every page that draws one.
import { test, expect } from '../helpers/mock.js';
import { waitMyTurn } from '../helpers/play.js';

const board = page => page.evaluate(() => document.documentElement.getAttribute('data-board') || 'wood');
const picks = page => page.locator('.nbsw');

test('a new player gets Walnut; a board picked before stays', async ({ page }) => {
  await page.goto('/game.html?lvl=easy&to=1'); expect(await board(page)).toBe('walnut');
  await page.evaluate(() => localStorage.setItem('board_theme', 'wood')); await page.goto('/bg_game.html?lvl=easy&to=1'); expect(await board(page)).toBe('wood');
});
test('picked in the game menu: a picture of each board, used at once, everywhere, and remembered', async ({ page, errors }) => {
  await page.goto('/bg_game.html?lvl=easy&to=1'); await waitMyTurn(page);
  await page.locator('#menuBtn').click(); await expect(picks(page)).toHaveCount(6); await expect(page.locator('.nbsw svg')).toHaveCount(6);
  await expect(page.locator('.nbsw.on')).toHaveText('Walnut'); await expect(picks(page).first()).toHaveText('Walnut');
  for (const b of await picks(page).all()) { const r = await b.boundingBox(), v = page.viewportSize(); expect(r.width).toBeGreaterThan(60); expect(r.y + r.height).toBeLessThanOrEqual(v.height); }
  for (const t of ['ararat', 'club', 'wood', 'felt', 'night', 'ararat']) {
    await page.locator(`[data-board-pick="${t}"]`).click(); expect(await board(page)).toBe(t); await expect(page.locator('.nbsw.on')).toHaveCount(1);
    const m = await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => r([document.querySelector('#barBot').offsetWidth, document.querySelector('.pt .chk').offsetWidth])))));
    expect(m[0]).toBeGreaterThan(m[1]); expect(m[0]).toBeLessThan(m[1] + 15);   // the bar is a checker wide on every board
  }
  for (const p of ['/game.html?lvl=easy&to=1', '/learn.html?game=bg', '/review.html', '/bg_review.html', '/online.html']) { await page.goto(p); expect(await board(page)).toBe('ararat'); }
  expect(errors).toEqual([]);
});
test('picked on Profile', async ({ page }) => {
  await page.signIn(); await page.goto('/profile.html'); await expect(picks(page)).toHaveCount(6);
  await page.locator('[data-board-pick="club"]').click(); await expect(page.locator('.nbsw.on')).toHaveText('Club');
  await page.goto('/game.html?lvl=easy&to=1'); expect(await board(page)).toBe('club');
});
