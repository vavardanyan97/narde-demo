// When either die could be played but not both, the rules make you play the
// higher one. The turn line says so, and the lower die is never offered.
import { test, expect } from '../helpers/mock.js';
import { waitMyTurn } from '../helpers/play.js';

const line = page => page.locator('#tlabel');

async function narde(page, dice) {
  await page.goto('/game.html?lvl=easy&to=1'); await waitMyTurn(page);
  await page.evaluate(d => { NB.held = () => ''; const pts = new Array(24).fill(0); pts[physIndex(WHITE, 20)] = 1; pts[physIndex(WHITE, 1)] = 14; pts[physIndex(WHITE, 13)] = -2; pts[physIndex(BLACK, 24)] = -13;
    G.board = mkBoard(pts, 0, 0); G.turnStart = cloneBoard(G.board); G.prefix = []; G.selected = null; G.dice = d; G.seqs = generate(G.board, WHITE, d, 1); G.maxLen = G.seqs[0].moves.length; render(); }, dice);
}
test('Narde 5-2, either but not both: the line says to play the 5, and only the 5 is offered', async ({ page, errors }) => {
  await narde(page, [5, 2]);
  await expect(line(page)).toHaveText('Only one die fits: play the 5');
  expect(await page.evaluate(() => nextSubs().map(s => s.die))).toEqual([5]);
  const fits = await line(page).evaluate(e => e.scrollWidth <= e.clientWidth + 1 && e.getBoundingClientRect().height < 30); expect(fits).toBe(true);
  await page.locator('.chk.glow').first().click({ force: true });
  await expect(line(page)).toHaveText('Only one die fits: play the 5');
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
  expect(errors).toEqual([]);
});
test('Narde, both dice playable: the usual line', async ({ page }) => {
  await narde(page, [5, 1]);
  await expect(line(page)).toHaveText('Tap a glowing checker · 2 left');
});
test('Backgammon 5-2, either but not both: the line says to play the 5', async ({ page }) => {
  await page.goto('/bg_game.html?lvl=easy&to=1'); await waitMyTurn(page);
  await page.evaluate(() => { NB.held = () => ''; const b = { c: [new Array(25).fill(0), new Array(25).fill(0)] }; b.c[YOU][19] = 1; b.c[YOU][0] = 14; b.c[ENG][23 - 12] = 2; b.c[ENG][5] = 13;
    G.board = b; G.turnStart = BG.clone(b); G.prefix = []; G.selected = null; G.dice = [5, 2]; G.seqs = BG.turns(b, YOU, 5, 2); G.maxLen = G.seqs[0].moves.length; render(); });
  await expect(line(page)).toHaveText('Only one die fits: play the 5');
  expect(await page.evaluate(() => nextSubs().map(s => s.die))).toEqual([5]);
});
test('Online 2-5, either but not both: the line says to play the 5', async ({ page, sb }) => {
  await page.signIn();
  const pts = new Array(24).fill(0); pts[19] = 1; pts[0] = 14; pts[12] = -2; pts[11] = -13;
  sb.matches = [{ id: 'm1', invite_code: null, is_rated: true, status: 'active', creator_id: 'u2', white_id: 'u1', black_id: 'u2', board: { off: { '1': 0, '-1': 0 }, pts },
    turn: 1, dice: [2, 5], has_moved: { '1': true, '-1': true }, winner: null, mars: false, open_roll: null, move_ms: 12000, bank: { '1': 120000, '-1': 120000 },
    turn_started_at: new Date().toISOString(), updated_at: new Date().toISOString() }];
  await page.goto('/online.html');
  await expect(line(page)).toHaveText('Only one die fits: play the 5');
});
