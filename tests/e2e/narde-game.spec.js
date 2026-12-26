// Long Narde against the engine (game.html): real taps, scoring, mars, resign,
// what gets reported to the server, and what a guest sends (only the move log, at the end).
import { test, expect } from '../helpers/mock.js';
import { playOneTurn, waitMyTurn, checkerTotals } from '../helpers/play.js';

const rpcCalls = sb => sb.calls.filter(c => c.path === '/rest/v1/rpc/submit_game_result');
const logCalls = sb => sb.calls.filter(c => c.path === '/rest/v1/rpc/log_engine_game');
const directLogInserts = sb => sb.calls.filter(c => c.path === '/rest/v1/game_logs' && c.method === 'POST');

test('guest plays three turns by tapping, and the engine answers each one', async ({ page, sb, errors }) => {
  await page.goto('/game.html?lvl=easy&to=1');
  for (let i = 0; i < 3; i++) {
    await playOneTurn(page);
    expect(await checkerTotals(page)).toEqual([15, 15]);
  }
  await waitMyTurn(page);
  const log = await page.evaluate(() => G.log.map(t => t.p));
  expect(log.filter(p => p === 'engine').length).toBeGreaterThanOrEqual(2);
  expect(sb.calls.length).toBe(0);                      // a guest never talks to the server
  expect(errors).toEqual([]);
});

async function setUpLastChecker(page, blackOff) {
  await waitMyTurn(page);
  await page.evaluate(off => {
    const pts = new Array(24).fill(0); pts[physIndex(WHITE, 1)] = 1; pts[physIndex(BLACK, 3)] = -(15 - off);
    G.board = mkBoard(pts, 14, off); G.turnStart = cloneBoard(G.board); G.prefix = []; G.selected = null;
    G.seqs = generate(G.board, WHITE, G.dice, 1); G.maxLen = G.seqs[0].moves.length; render();
  }, blackOff);
}

test('bearing off the last checker wins; the engine with none off is mars (2 points), reported to the server', async ({ page, sb }) => {
  await page.signIn();
  await page.goto('/game.html?lvl=easy&to=5');
  await setUpLastChecker(page, 0);
  await page.locator('.chk.glow').first().click({ force: true });
  await page.locator('#trayW').click({ force: true });
  await expect(page.locator('#overlay')).toHaveClass(/show/);
  await expect(page.locator('#winTitle')).toHaveText('Mars!');
  await expect(page.locator('#ptsBadge')).toHaveText('+2');
  await expect.poll(() => rpcCalls(sb).length).toBe(1);
  expect(rpcCalls(sb)[0].body).toMatchObject({ p_won: true, p_mars: true, p_level: 'easy' });
  await expect.poll(() => logCalls(sb).length).toBe(1);
  const b = logCalls(sb)[0].body;
  expect(b).toMatchObject({ p_game_type: 'narde', p_won: true, p_points: 2, p_level: 'easy', p_resigned: false });
  expect(b.p_meta).toMatchObject({ you: 'white', log: 1, target: 5, score_before: [0, 0] });
  expect(Array.isArray(b.p_turns) && b.p_turns.length).toBeTruthy();
  expect(b).not.toHaveProperty('user_id');              // the server takes the player from the session
  expect(directLogInserts(sb).length).toBe(0);
});

test('a guest\'s finished game is logged move by move, once, with nothing about the player', async ({ page, sb }) => {
  await page.goto('/game.html?lvl=hard&to=1');
  await playOneTurn(page);
  await setUpLastChecker(page, 3);
  await page.locator('.chk.glow').first().click({ force: true });
  await page.locator('#trayW').click({ force: true });
  await expect(page.locator('#winTitle')).toHaveText(/You won|Match won/);
  await expect.poll(() => logCalls(sb).length).toBe(1);
  const b = logCalls(sb)[0].body, turns = b.p_turns;
  expect(b).toMatchObject({ p_game_type: 'narde', p_won: true, p_points: 1, p_level: 'hard' });
  expect(turns[0]).toHaveProperty('d'); expect(turns[0]).toHaveProperty('m'); expect(['you', 'engine']).toContain(turns[0].p);
  expect(rpcCalls(sb).length).toBe(0);                  // a guest's result is still not reported
  expect(JSON.stringify(b)).not.toMatch(/tester|@/);
  await page.waitForTimeout(300); expect(logCalls(sb).length).toBe(1);
});

test('a plain win scores 1 point', async ({ page, sb }) => {
  await page.signIn();
  await page.goto('/game.html?lvl=easy&to=5');
  await setUpLastChecker(page, 3);
  await page.locator('.chk.glow').first().click({ force: true });
  await page.locator('#trayW').click({ force: true });
  await expect(page.locator('#winTitle')).toHaveText('You won');
  await expect(page.locator('#ptsBadge')).toHaveText('+1');
  await expect.poll(() => rpcCalls(sb).length).toBe(1);
  expect(rpcCalls(sb)[0].body).toMatchObject({ p_won: true, p_mars: false });
});

test('the Resign button counts as mars and is reported once', async ({ page, sb }) => {
  await page.signIn();
  await page.goto('/game.html?lvl=easy&to=5');
  await playOneTurn(page);
  await page.locator('#resignBtn').click(); await expect(page.locator('.nbconfirm .cx')).toHaveText('Resigning counts as mars: 2 points to the computer.');
  await page.locator('.nbconfirm .ok').click(); await expect(page.locator('#ptsBadge')).toHaveText('−2'); await expect(page.locator('#rScore')).toHaveText('0 — 2');
  await expect(page.locator('#winTitle')).toHaveText(/You resigned|You lost/);
  await expect.poll(() => rpcCalls(sb).length).toBe(1);
  expect(rpcCalls(sb)[0].body).toMatchObject({ p_won: false });
  await expect.poll(() => logCalls(sb).length).toBe(1);
  expect(logCalls(sb)[0].body).toMatchObject({ p_won: false, p_points: 2, p_resigned: true });
});

test('"New game" after moves have been made asks to resign, so it cannot dodge a loss', async ({ page, sb }) => {
  await page.signIn();
  await page.goto('/game.html?lvl=easy&to=5');
  await playOneTurn(page);
  await page.locator('#menuBtn').click();
  await page.getByRole('button', { name: 'New game' }).click();
  await expect(page.locator('.nbconfirm')).toBeVisible();
  await page.locator('.nbconfirm .cancel').click();
  expect(rpcCalls(sb).length).toBe(0);
  expect(await page.evaluate(() => G.log.length)).toBeGreaterThan(0);
});

test('undo puts the checkers back to the start of the turn', async ({ page }) => {
  await page.goto('/game.html?lvl=easy&to=1');
  await waitMyTurn(page);
  const before = await page.evaluate(() => G.board.pts.join(','));
  await page.locator('.chk.glow').first().click({ force: true });
  await page.locator('.pt:has(.marker)').first().click({ force: true });
  const mid = await page.evaluate(() => [G.board.pts.join(','), G.prefix.length]);
  if (mid[1] > 0 && await page.evaluate(() => G.turn === WHITE)) {
    await page.locator('#undoBtn').click();
    expect(await page.evaluate(() => G.board.pts.join(','))).toBe(before);
  }
});

test('the finished game is kept for the review page, which grades it', async ({ page, sb }) => {
  await page.goto('/game.html?lvl=easy&to=1');
  await playOneTurn(page);
  await setUpLastChecker(page, 2);
  await page.locator('.chk.glow').first().click({ force: true });
  await page.locator('#trayW').click({ force: true });
  await expect(page.locator('#overlay')).toHaveClass(/show/);
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('narde_last_game') || 'null'));
  expect(saved && saved.log.length).toBeGreaterThan(0);
  await page.goto('/review.html');
  await expect(page.locator('#strip')).not.toBeEmpty();
  // once graded, one line says accuracy is only part of the game
  await expect(page.locator('#luck')).toHaveText(/^(Accuracy is only part of it\. Dice matter too\.|You played better, but the dice decided it\.)$/, { timeout: 30000 });
});

test('a bad level in the address falls back to a real level', async ({ page }) => {
  await page.goto('/game.html?lvl=<script>&to=1');
  expect(await page.evaluate(() => BOT_LEVEL)).toMatch(/^(easy|medium|hard)$/);
});

test('engine games are practice: the strip says so, and the rating stays put after a win', async ({ page, sb }) => {
  sb.profile.rating = 1555; sb.rpc.submit_game_result = { delta: 0, new_rating: 1555, rated: false, recorded: true };
  await page.signIn();
  await page.goto('/game.html?lvl=hard&to=5');
  await expect(page.locator('#youbar .rating')).toHaveText('1555 · practice, not rated');
  await setUpLastChecker(page, 0);
  await page.locator('.chk.glow').first().click({ force: true });
  await page.locator('#trayW').click({ force: true });
  await expect.poll(() => rpcCalls(sb).length).toBe(1);
  await expect(page.locator('#youbar .rating')).toHaveText('1555 · practice, not rated');
});
