// A hit checker in backgammon, and turns that pass because nothing can move: the dice stay on
// the board with "No moves" over them, long enough to read, then play goes on by itself.
import { test, expect } from '../helpers/mock.js';
import { waitMyTurn } from '../helpers/play.js';

const note = page => page.locator('.nomoves');   // the words over the dice, and nothing else
const over = async (page, dice) => { await expect(note(page)).toHaveText('No moves'); await expect(page.locator('#dicebox .die')).toHaveCount(dice); await page.waitForTimeout(250);
  const w = await note(page).boundingBox(), d = await page.locator('#dicebox').boundingBox();
  expect(Math.abs(w.x + w.width / 2 - d.x - d.width / 2)).toBeLessThan(3); expect(d.y - w.y - w.height).toBeGreaterThan(-3); expect(d.y - w.y - w.height).toBeLessThan(20);
  expect(await page.locator('#tlabel').textContent()).not.toMatch(/no move/i); };
const bg = async page => { await page.goto('/bg_game.html?lvl=easy&to=1'); await waitMyTurn(page); };
// put a backgammon position on the board: y and e map a point (own count, 24 = bar) to checkers
const setBg = (page, y, e, turn) => page.evaluate(([y, e, turn]) => { GEN++; const a = Array(25).fill(0), b = Array(25).fill(0); for (const k in y) a[k] = y[k]; for (const k in e) b[k] = e[k];
  G.board = { c: [a, b] }; G.lastBot = null; G.log = []; G.dice = null; G.seqs = []; G.prefix = []; G.selected = null; G.botDone = []; G.animating = false; G.turn = turn === 'you' ? YOU : ENG; render(); }, [y, e, turn]);
const rollBg = (page, d) => page.evaluate(d => { G.dice = d; animateRoll(() => beginHumanMoves(d)); }, d);

// these check the moment before a turn ends, so the Done button is switched on
test.beforeEach(async ({ page }) => { await page.addInitScript(() => localStorage.setItem('done_button', '1')); });
test('backgammon: a hit checker waits in the middle, full size, ringed when it can come in', async ({ page }) => {
  await bg(page); await setBg(page, { 24: 1, 5: 5, 7: 3, 12: 6 }, { 24: 1, 5: 5, 7: 3, 12: 6 }, 'you'); await rollBg(page, [3, 1]); await waitMyTurn(page);
  const g = await page.evaluate(() => { const f = document.querySelector('.field').getBoundingClientRect(), box = q => document.querySelector(q).getBoundingClientRect(), c = document.querySelector('.pt .chk').getBoundingClientRect(), mine = box('#barBot .barchk'), theirs = box('#barTop .barchk'), mid = f.top + f.height / 2;
    return { size: c.width, bar: box('#barBot').width, mine: mine.width, mineOff: mine.top + mine.height / 2 - mid, theirsOff: mid - (theirs.top + theirs.height / 2), x: mine.left + mine.width / 2 - (box('#barBot').left + box('#barBot').width / 2) }; });
  expect(g.bar).toBeGreaterThan(g.size); expect(g.bar).toBeLessThan(g.size + 14);   // the bar is as wide as a checker, and a little more
  expect(g.mine).toBeCloseTo(g.size, 0); expect(Math.abs(g.x)).toBeLessThan(1.5);
  expect(g.mineOff).toBeGreaterThan(0); expect(g.mineOff).toBeLessThan(g.size * 1.6); expect(g.theirsOff).toBeGreaterThan(0); expect(g.theirsOff).toBeLessThan(g.size * 1.6);
  await expect(page.locator('#barBot .barchk.glow')).toHaveCount(1); await expect(page.locator('.marker')).toHaveCount(0);
  await page.locator('#barBot .barchk').click({ force: true });
  await expect(page.locator('#barBot .barchk.sel')).toHaveCount(1); expect(await page.locator('.pt .marker').count()).toBeGreaterThan(0);
  await page.locator('#barBot .barchk').click({ force: true }); await expect(page.locator('.marker')).toHaveCount(0);
  // tapping the point straight away brings it in too
  await page.evaluate(() => handleTap(21));
  expect(await page.evaluate(() => [G.board.c[YOU][24], G.board.c[YOU][21]])).toEqual([0, 1]);
});

const SHUT = { 0: 2, 1: 2, 2: 2, 3: 2, 4: 2, 5: 2, 12: 3 };   // all six home points made
test('backgammon: you cannot come in: dice and words stay in view, then the turn passes', async ({ page }) => {
  await bg(page); await setBg(page, { 24: 1, 12: 14 }, SHUT, 'you'); await rollBg(page, [6, 5]);
  await expect(note(page)).toBeVisible(); const t0 = Date.now(); await over(page, 2); await expect(page.locator('#dicelayer')).not.toHaveClass(/opp/);
  await page.waitForFunction(() => G.turn === ENG); expect(Date.now() - t0).toBeGreaterThan(1200);
  await expect(note(page)).toHaveCount(0);
});
test('backgammon: the computer cannot come in: its dice and the words stay in view before you roll', async ({ page }) => {
  await bg(page); await setBg(page, SHUT, { 24: 1, 12: 14 }, 'comp'); await page.evaluate(() => startBotTurn([4, 4]));
  await expect(note(page)).toBeVisible(); const t0 = Date.now(); await over(page, 4); await expect(page.locator('#dicelayer')).toHaveClass(/opp/);
  await page.waitForFunction(() => G.turn === YOU); expect(Date.now() - t0).toBeGreaterThan(1200);
});
test('backgammon: only part of a roll fits: the same words, the played die dimmed', async ({ page }) => {
  await bg(page); await setBg(page, { 24: 1, 12: 14 }, { 0: 2, 1: 2, 2: 2, 4: 2, 5: 2, 12: 5 }, 'you'); await rollBg(page, [4, 1]); await waitMyTurn(page);
  await page.evaluate(() => doChain([nextSubs()[0]]));   // the 4 brings it in; the 1 is blocked everywhere
  await over(page, 2); await expect(page.locator('#dicebox .die.used')).toHaveCount(1);
  await page.locator('#doneBtn').click(); await page.waitForFunction(() => G.turn === ENG);
});

const setNarde = (page, pts, turn) => page.evaluate(([pts, turn]) => { GEN++; const a = Array(24).fill(0); for (const k in pts) a[k] = pts[k]; G.board = mkBoard(a, 0, 0); G.hasMoved[1] = G.hasMoved[-1] = true; G.lastBot = null; G.log = [];
  G.dice = null; G.seqs = []; G.prefix = []; G.selected = null; G.botDone = []; G.animating = false; G.turn = turn; render(); }, [pts, turn]);
test('narde: no move for you, then none for the computer: each roll is shown, then skipped', async ({ page }) => {
  await page.goto('/game.html?lvl=easy&to=1'); await waitMyTurn(page);
  await setNarde(page, { 23: 15, 18: -2, 17: -2, 11: -11 }, 1); await page.evaluate(() => onRoll([6, 5]));
  await over(page, 2);
  await page.waitForFunction(() => G.turn === BLACK);
  await setNarde(page, { 11: -15, 10: 2, 9: 2, 8: 2, 23: 9 }, -1); await page.evaluate(() => startBotTurn([3, 3]));
  await over(page, 4);
  await page.waitForFunction(() => G.turn === WHITE);
});
test('narde: only the head could move again: no moves, then the turn passes', async ({ page }) => {
  await page.goto('/game.html?lvl=easy&to=1'); await waitMyTurn(page);
  await setNarde(page, { 23: 15, 19: -2, 11: -13 }, 1); await page.evaluate(() => onRoll([2, 2])); await waitMyTurn(page);
  await page.evaluate(() => doChain([nextSubs()[0]]));
  await over(page, 4); await expect(page.locator('#dicebox .die.used')).toHaveCount(1); await page.locator('#doneBtn').click();
  await page.waitForFunction(() => G.turn === BLACK);
});

// ---------- online ----------
const START = () => { const p = Array(24).fill(0); p[23] = 15; p[11] = -11; p[17] = -2; p[5] = -2; return p; };
const game = o => Object.assign({ id: 'm1', invite_code: null, is_rated: true, status: 'active', creator_id: 'u2', white_id: 'u1', black_id: 'u2', board: { off: { '1': 0, '-1': 0 }, pts: START() }, turn: -1, dice: [6, 3], roll_nonce: 4,
  has_moved: { '1': true, '-1': true }, winner: null, mars: false, open_roll: null, move_ms: 12000, bank: { '1': 120000, '-1': 120000 }, turn_started_at: new Date().toISOString() }, o);
const open = async (page, sb, o) => { sb.matches = [game(o)]; await page.signIn(); await page.goto('/online.html'); await expect(page.locator('#game')).toBeVisible(); await page.waitForFunction(() => MATCH && G.board); };

test('online: your passed roll is shown to you, with its dice, before the opponent rolls again', async ({ page, sb }) => {
  await open(page, sb, {});
  await page.evaluate(() => { const p = MATCH.board.pts.slice(); p[11]++; p[2]--; onMatchUpdate(Object.assign({}, MATCH, { board: { off: { '1': 0, '-1': 0 }, pts: p, passed: [{ player: 1, dice: [6, 6] }] }, turn: -1, dice: [5, 2], roll_nonce: 5, turn_started_at: new Date(Date.now() + 3400).toISOString() })); });
  await over(page, 4); await expect(page.locator('#dicelayer')).not.toHaveClass(/opp/);
  await expect(page.locator('#dicebox .die')).toHaveCount(2); await expect(page.locator('#dicelayer')).toHaveClass(/opp/);   // then their next roll
  await expect(note(page)).toHaveCount(0);
});
test('online: the opponent passes: the clock stands still and the board waits until it was shown', async ({ page, sb }) => {
  await open(page, sb, { turn: 1, dice: [2, 1] });
  await page.evaluate(() => { const p = MATCH.board.pts.slice(); onMatchUpdate(Object.assign({}, MATCH, { board: { off: { '1': 0, '-1': 0 }, pts: p, passed: [{ player: -1, dice: [4, 3] }] }, turn: 1, dice: [5, 2], roll_nonce: 5, turn_started_at: new Date(Date.now() + 3400).toISOString() })); });
  await over(page, 2); await expect(page.locator('#dicelayer')).toHaveClass(/opp/); await expect(page.locator('.chk.glow')).toHaveCount(0);
  expect(await page.locator('#myClock').textContent()).toContain('0:12');
  await expect(page.locator('.chk.glow').first()).toBeVisible(); await expect(page.locator('#dicelayer')).not.toHaveClass(/opp/);
});
test('online: a server that does not send passed rolls: the note still shows and nobody waits', async ({ page, sb }) => {
  await open(page, sb, { turn: 1, dice: [2, 1] });
  await page.evaluate(() => { onMatchUpdate(Object.assign({}, MATCH, { dice: [5, 2], roll_nonce: 5, turn_started_at: new Date().toISOString() })); });
  await expect(note(page)).toHaveText('No moves'); await expect(page.locator('.chk.glow').first()).toBeVisible({ timeout: 1500 });
});
test('online: only part of your roll fits: your dice stay under the words, and the opponent rolls after Done', async ({ page, sb }) => {
  const pts = Array(24).fill(0); pts[23] = 15; pts[11] = -9; pts[17] = -2; pts[16] = -2; pts[5] = -2;
  sb.fn = (action, body) => action === 'move' ? { json: { match: game({ board: body.board, turn: -1, dice: [5, 4], roll_nonce: 5 }) } } : { json: {} };
  await open(page, sb, { turn: 1, dice: [6, 1], board: { off: { '1': 0, '-1': 0 }, pts } }); await page.waitForFunction(() => G.seqs.length > 0);
  expect(await page.evaluate(() => G.maxLen)).toBe(1); await page.evaluate(() => { doChain([nextSubs()[0]]); });
  await over(page, 2); await expect(page.locator('#dicelayer')).not.toHaveClass(/opp/); await page.locator('#doneBtn').click();
  await expect(page.locator('#dicelayer')).toHaveClass(/opp/); await expect(note(page)).toHaveCount(0);
});
test('a turn is only over after Done: leaving before it keeps the roll, leaving after it does not take the turn back', async ({ page }) => {
  await bg(page); await setBg(page, { 24: 1, 12: 14 }, { 0: 2, 1: 2, 2: 2, 4: 2, 5: 2, 12: 5 }, 'you'); await rollBg(page, [4, 1]); await waitMyTurn(page);
  await page.evaluate(() => { G.log = [{ p: 'engine', d: [1, 2], m: [] }]; saveProgress(); doChain([nextSubs()[0]]); }); await expect(note(page)).toBeVisible();
  const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('bg_saved')));
  let s = await saved(); expect([s.turn, s.dice, s.c[0][24], s.log.length]).toEqual([0, [4, 1], 1, 1]);
  await page.locator('#doneBtn').click(); s = await saved(); expect([s.turn, s.c[0][24], s.log.length]).toEqual([1, 0, 2]);
  await page.goto('/game.html?lvl=easy&to=1'); await waitMyTurn(page); await setNarde(page, { 23: 15, 18: -2, 17: -2, 11: -11 }, 1); await page.evaluate(() => onRoll([6, 5])); await expect(note(page)).toBeVisible();
  const n = await page.evaluate(() => JSON.parse(localStorage.getItem('narde_saved'))); expect([n.turn, n.dice, n.log.length]).toEqual([-1, null, 1]);
});
