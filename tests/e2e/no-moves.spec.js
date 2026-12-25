// A hit checker in backgammon, and turns that pass because nothing can move: the dice stay on
// the board with a note that says why, long enough to read, before play goes on.
import { test, expect } from '../helpers/mock.js';
import { waitMyTurn } from '../helpers/play.js';

const note = page => page.locator('.nbnote');
const bg = async page => { await page.goto('/bg_game.html?lvl=easy&to=1'); await waitMyTurn(page); };
// put a backgammon position on the board: y and e map a point (own count, 24 = bar) to checkers
const setBg = (page, y, e, turn) => page.evaluate(([y, e, turn]) => { GEN++; const a = Array(25).fill(0), b = Array(25).fill(0); for (const k in y) a[k] = y[k]; for (const k in e) b[k] = e[k];
  G.board = { c: [a, b] }; G.lastBot = null; G.log = []; G.dice = null; G.seqs = []; G.prefix = []; G.selected = null; G.botDone = []; G.animating = false; G.turn = turn === 'you' ? YOU : ENG; render(); }, [y, e, turn]);
const rollBg = (page, d) => page.evaluate(d => { G.dice = d; animateRoll(() => beginHumanMoves(d)); }, d);

test('backgammon: a hit checker waits in the middle, full size, ringed when it can come in', async ({ page }) => {
  await bg(page); await setBg(page, { 24: 1, 5: 5, 7: 3, 12: 6 }, { 24: 1, 5: 5, 7: 3, 12: 6 }, 'you'); await rollBg(page, [3, 1]); await waitMyTurn(page);
  const g = await page.evaluate(() => { const f = document.querySelector('.field').getBoundingClientRect(), box = q => document.querySelector(q).getBoundingClientRect(), c = document.querySelector('.pt .chk').getBoundingClientRect(), mine = box('#barBot .barchk'), theirs = box('#barTop .barchk'), mid = f.top + f.height / 2;
    return { size: c.width, mine: mine.width, mineOff: mine.top + mine.height / 2 - mid, theirsOff: mid - (theirs.top + theirs.height / 2), x: mine.left + mine.width / 2 - (box('#barBot').left + box('#barBot').width / 2) }; });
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
test('backgammon: you cannot come in: dice and reason stay in view, then the turn passes', async ({ page }) => {
  await bg(page); await setBg(page, { 24: 1, 12: 14 }, SHUT, 'you'); await rollBg(page, [6, 5]);
  await expect(note(page)).toBeVisible(); const t0 = Date.now();
  await expect(note(page)).toContainText('You have no move'); await expect(note(page)).toContainText('Your hit checker can’t come in with 6 or 5.');
  await expect(page.locator('#dicebox .die')).toHaveCount(2); await expect(page.locator('#dicelayer')).not.toHaveClass(/opp/); await expect(page.locator('#tlabel')).toHaveText('You have no move');
  await page.waitForFunction(() => G.turn === ENG); expect(Date.now() - t0).toBeGreaterThan(1900);
  await expect(note(page)).toHaveCount(0);
});
test('backgammon: the computer cannot come in: its dice and the reason stay in view before you roll', async ({ page }) => {
  await bg(page); await setBg(page, SHUT, { 24: 1, 12: 14 }, 'comp'); await page.evaluate(() => startBotTurn([4, 4]));
  await expect(note(page)).toContainText('The computer has no move'); const t0 = Date.now();
  await expect(note(page)).toContainText('The hit checker can’t come in with 4.'); await expect(page.locator('#dicebox .die')).toHaveCount(4); await expect(page.locator('#dicelayer')).toHaveClass(/opp/);
  await page.waitForFunction(() => G.turn === YOU); expect(Date.now() - t0).toBeGreaterThan(1900);
});
test('backgammon: only part of a roll fits: the note names the die that is left', async ({ page }) => {
  await bg(page); await setBg(page, { 24: 1, 12: 14 }, { 0: 2, 1: 2, 2: 2, 4: 2, 5: 2, 9: 5 }, 'you'); await rollBg(page, [4, 1]); await waitMyTurn(page);
  await page.evaluate(() => { while (G.prefix.length < G.maxLen) { const s = nextSubs()[0]; doChain([s]); } });
  const left = await page.evaluate(() => { const u = G.log[G.log.length - 1].m.map(x => x.d); return NB.fx.leftOver([4, 1], u); });
  if (left) await expect(note(page)).toContainText('No move for the ' + left); else await expect(note(page)).toHaveCount(0);
  await page.waitForFunction(() => G.turn === ENG);
});

const setNarde = (page, pts, turn) => page.evaluate(([pts, turn]) => { GEN++; const a = Array(24).fill(0); for (const k in pts) a[k] = pts[k]; G.board = mkBoard(a, 0, 0); G.hasMoved[1] = G.hasMoved[-1] = true; G.lastBot = null; G.log = [];
  G.dice = null; G.seqs = []; G.prefix = []; G.selected = null; G.botDone = []; G.animating = false; G.turn = turn; render(); }, [pts, turn]);
test('narde: no move for you, then none for the computer: each roll is shown with its reason', async ({ page }) => {
  await page.goto('/game.html?lvl=easy&to=1'); await waitMyTurn(page);
  await setNarde(page, { 23: 15, 18: -2, 17: -2, 11: -11 }, 1); await page.evaluate(() => onRoll([6, 5]));
  await expect(note(page)).toContainText('No checker can move 6 or 5. The turn passes.'); await expect(page.locator('#dicebox .die')).toHaveCount(2);
  await page.waitForFunction(() => G.turn === BLACK);
  await setNarde(page, { 11: -15, 10: 2, 9: 2, 8: 2, 23: 9 }, -1); await page.evaluate(() => startBotTurn([3, 3]));
  await expect(note(page)).toContainText('The computer has no move'); await expect(note(page)).toContainText('No checker can move 3.'); await expect(page.locator('#dicebox .die')).toHaveCount(4);
  await page.waitForFunction(() => G.turn === WHITE);
});
test('narde: the head rule is given as the reason when it is the reason', async ({ page }) => {
  await page.goto('/game.html?lvl=easy&to=1'); await waitMyTurn(page);
  await setNarde(page, { 23: 15, 19: -2, 11: -13 }, 1); await page.evaluate(() => onRoll([2, 2])); await waitMyTurn(page);
  await page.evaluate(() => doChain([nextSubs()[0]]));
  await expect(note(page)).toContainText('No more moves with 2'); await expect(note(page)).toContainText('Only one checker may leave the head in a turn.');
  await page.waitForFunction(() => G.turn === BLACK);
});

// ---------- online ----------
const START = () => { const p = Array(24).fill(0); p[23] = 15; p[11] = -13; p[5] = -2; return p; };
const game = o => Object.assign({ id: 'm1', invite_code: null, is_rated: true, status: 'active', creator_id: 'u2', white_id: 'u1', black_id: 'u2', board: { off: { '1': 0, '-1': 0 }, pts: START() }, turn: -1, dice: [6, 3], roll_nonce: 4,
  has_moved: { '1': true, '-1': true }, winner: null, mars: false, open_roll: null, move_ms: 12000, bank: { '1': 120000, '-1': 120000 }, turn_started_at: new Date().toISOString() }, o);
const open = async (page, sb, o) => { sb.matches = [game(o)]; await page.signIn(); await page.goto('/online.html'); await expect(page.locator('#game')).toBeVisible(); await page.waitForFunction(() => MATCH && G.board); };

test('online: your passed roll is shown to you, with its dice, before the opponent rolls again', async ({ page, sb }) => {
  await open(page, sb, {});
  await page.evaluate(() => { const p = MATCH.board.pts.slice(); p[11]++; p[2]--; onMatchUpdate(Object.assign({}, MATCH, { board: { off: { '1': 0, '-1': 0 }, pts: p, passed: [{ player: 1, dice: [6, 6] }] }, turn: -1, dice: [5, 2], roll_nonce: 5, turn_started_at: new Date(Date.now() + 3400).toISOString() })); });
  await expect(note(page)).toContainText('You have no move'); await expect(note(page)).toContainText('No checker can move 6.');
  await expect(page.locator('#dicebox .die')).toHaveCount(4); await expect(page.locator('#dicelayer')).not.toHaveClass(/opp/);
  await expect(page.locator('#dicebox .die')).toHaveCount(2); await expect(page.locator('#dicelayer')).toHaveClass(/opp/);   // then their next roll
  await expect(note(page)).toHaveCount(0);
});
test('online: the opponent passes: the clock stands still and the board waits until it was shown', async ({ page, sb }) => {
  await open(page, sb, { turn: 1, dice: [2, 1] });
  await page.evaluate(() => { const p = MATCH.board.pts.slice(); onMatchUpdate(Object.assign({}, MATCH, { board: { off: { '1': 0, '-1': 0 }, pts: p, passed: [{ player: -1, dice: [4, 3] }] }, turn: 1, dice: [5, 2], roll_nonce: 5, turn_started_at: new Date(Date.now() + 3400).toISOString() })); });
  await expect(note(page)).toContainText('has no move'); await expect(page.locator('#dicelayer')).toHaveClass(/opp/); await expect(page.locator('.chk.glow')).toHaveCount(0);
  expect(await page.locator('#myClock').textContent()).toContain('0:12');
  await expect(page.locator('.chk.glow').first()).toBeVisible(); await expect(page.locator('#dicelayer')).not.toHaveClass(/opp/);
});
test('online: a server that does not send passed rolls: the note still shows and nobody waits', async ({ page, sb }) => {
  await open(page, sb, { turn: 1, dice: [2, 1] });
  await page.evaluate(() => { onMatchUpdate(Object.assign({}, MATCH, { dice: [5, 2], roll_nonce: 5, turn_started_at: new Date().toISOString() })); });
  await expect(note(page)).toContainText('No checker can move with that roll'); await expect(page.locator('.chk.glow').first()).toBeVisible({ timeout: 1500 });
});
