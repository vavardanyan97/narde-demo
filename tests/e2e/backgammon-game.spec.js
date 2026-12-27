// Backgammon against the engine (bg_game.html): taps, single/gammon/backgammon
// scoring, resign scoring, and the report sent to submit_bg_result.
import { test, expect } from '../helpers/mock.js';
import { playOneTurn, waitMyTurn, checkerTotals } from '../helpers/play.js';

const rpc = sb => sb.calls.filter(c => c.path === '/rest/v1/rpc/submit_bg_result');
const logCalls = sb => sb.calls.filter(c => c.path === '/rest/v1/rpc/log_engine_game');

test('guest plays three turns by tapping, the engine answers, nothing is sent', async ({ page, sb, errors }) => {
  await page.goto('/bg_game.html?lvl=easy&to=1');
  for (let i = 0; i < 3; i++) { await playOneTurn(page); expect(await checkerTotals(page)).toEqual([15, 15]); }
  expect(sb.calls.length).toBe(0);
  expect(errors).toEqual([]);
});

async function lastChecker(page, engine) {
  await waitMyTurn(page);
  await page.evaluate(eng => {
    const b = { c: [new Array(25).fill(0), new Array(25).fill(0)] };
    b.c[0][0] = 1;                                           // my last checker on my 1-point, 14 already off
    for (const [i, n] of Object.entries(eng)) b.c[1][+i] = n;
    G.board = b; G.turnStart = BG.clone(b); G.prefix = []; G.selected = null;
    G.seqs = BG.generate(b, YOU, G.dice[0], G.dice[1]); G.maxLen = G.seqs[0].moves.length; render();
  }, engine);
  await page.locator('.chk.glow').first().click({ force: true });
  await page.locator('#trayW').click({ force: true });
  await expect(page.locator('#overlay')).toHaveClass(/show/);
}

for (const [name, engine, title, pts] of [
  ['single game (engine has borne some off)', { 5: 10 }, 'You won', 1],
  ['gammon (engine has none off)', { 6: 15 }, 'Gammon!', 2],
  ['backgammon (engine still has a checker in my home board)', { 6: 14, 20: 1 }, 'Backgammon!', 3],
]) {
  test(`win: ${name} scores ${pts}`, async ({ page, sb }) => {
    await page.signIn();
    await page.goto('/bg_game.html?lvl=hard&to=5');
    await lastChecker(page, engine);
    await expect(page.locator('#winTitle')).toHaveText(title);
    await expect(page.locator('#ptsBadge')).toHaveText('+' + pts);
    await expect.poll(() => rpc(sb).length).toBe(1);
    expect(rpc(sb)[0].body).toMatchObject({ p_won: true, p_points: pts, p_level: 'hard' });
    await expect.poll(() => logCalls(sb).length).toBe(1);
    expect(logCalls(sb)[0].body).toMatchObject({ p_game_type: 'backgammon', p_won: true, p_points: pts, p_level: 'hard', p_resigned: false });
  });
}

test('the Resign button is a reported loss of 2 points', async ({ page, sb }) => {
  await page.signIn();
  await page.goto('/bg_game.html?lvl=easy&to=5');
  await playOneTurn(page);
  await page.locator('#resignBtn').click(); await expect(page.locator('.nbconfirm .cx')).toHaveText('Resigning counts as a gammon: 2 points to the computer.');
  await page.locator('.nbconfirm .ok').click(); await expect(page.locator('#ptsBadge')).toHaveText('−2'); await expect(page.locator('#rScore')).toHaveText('0 — 2');
  await expect.poll(() => rpc(sb).length).toBe(1);
  expect(rpc(sb)[0].body).toMatchObject({ p_won: false, p_points: 2, p_resigned: true });
  await expect.poll(() => logCalls(sb).length).toBe(1);
  expect(logCalls(sb)[0].body).toMatchObject({ p_game_type: 'backgammon', p_won: false, p_points: 2, p_resigned: true });
  expect(logCalls(sb)[0].body.p_turns.length).toBeGreaterThan(0);
});

test('a guest\'s finished backgammon game is logged once; the result is not reported', async ({ page, sb }) => {
  await page.goto('/bg_game.html?lvl=medium&to=1');
  await playOneTurn(page);
  await lastChecker(page, { 5: 10 });
  await expect.poll(() => logCalls(sb).length).toBe(1);
  expect(logCalls(sb)[0].body).toMatchObject({ p_game_type: 'backgammon', p_level: 'medium', p_won: true, p_points: 1 });
  expect(rpc(sb).length).toBe(0);
});

test('the finished game opens on the backgammon review page', async ({ page }) => {
  await page.goto('/bg_game.html?lvl=easy&to=1');
  await playOneTurn(page);
  await lastChecker(page, { 5: 10 });
  await page.goto('/bg_review.html');
  await expect(page.locator('#strip .mv').first()).toBeVisible();
  await expect(page.locator('#luck')).toHaveText(/^(Accuracy is only part of it\. Dice matter too\.|You played better, but the dice decided it\.)$/, { timeout: 30000 });
});

test('engine games are practice: the strip says not rated before and after the game', async ({ page, sb }) => {
  sb.rpc.submit_bg_result = { new_rating: 1500, delta: 0, rated: false, recorded: true };
  await page.signIn();
  await page.goto('/bg_game.html?lvl=hard&to=5');
  await expect(page.locator('#youRating')).toHaveText('Practice · not rated');
  await lastChecker(page, { 5: 10 });
  await expect.poll(() => rpc(sb).length).toBe(1);
  await expect(page.locator('#youRating')).toHaveText('Practice · not rated');
});

test('5-5 from the reported game: after 13/8, 8/3 and 6/1 the last 5 can still move 13/8, 8/3 or 6/1', async ({ page, errors }) => {
  await page.goto('/bg_game.html?lvl=easy&to=1');
  await waitMyTurn(page);
  await page.evaluate(() => {
    const b = { c: [new Array(25).fill(0), new Array(25).fill(0)] };
    for (const [p, n] of Object.entries({ 24: 2, 13: 4, 8: 2, 6: 4, 4: 2, 1: 1 })) b.c[0][p - 1] = n;
    for (const [p, n] of Object.entries({ 6: 4, 4: 2, 8: 2, 13: 5, 18: 2 })) b.c[1][p - 1] = n;
    G.board = b; G.dice = [5, 5]; beginHumanMoves([5, 5]);
  });
  // tap near each point's outer edge, as a thumb does (the dice sit over the board's middle)
  const tap = async i => { const cell = page.locator(`.pt[data-phys="${i}"]`), box = await cell.boundingBox(), top = await cell.evaluate(e => e.classList.contains('top'));
    await cell.click({ force: true, position: { x: box.width / 2, y: top ? 12 : box.height - 12 } }); };
  const played = [[12, 7], [7, 2], [5, 0]];
  for (let n = 0; n < played.length; n++) {
    const [from, to] = played[n];
    await tap(from); await page.waitForFunction(f => G.selected === f, from);
    await tap(to); await page.waitForFunction(k => G.prefix.length === k, n + 1);
  }

  const glowing = await page.evaluate(() => [...document.querySelectorAll('.pt')].filter(p => p.querySelector('.chk.glow')).map(p => +p.dataset.phys).sort((a, b) => a - b));
  expect(glowing).toEqual([5, 7, 12]);
  expect(errors).toEqual([]);
});
