// Motion (motion.js): checkers travel to where the rules already put them, dice
// tumble, nothing is left behind, nothing blocks a tap, and with "reduce motion"
// on nothing travels at all.
import { test, expect, realErrors } from '../helpers/mock.js';
import { playOneTurn, waitMyTurn, checkerTotals } from '../helpers/play.js';

const settled = page => page.waitForFunction(() => !document.querySelector('.flychk,.nbhide,.cube,.dragchk'));

for (const url of ['/game.html?lvl=easy&to=1', '/bg_game.html?lvl=easy&to=1']) {
  test('checkers fly and land where they belong: ' + url, async ({ page, errors }) => {
    await page.addInitScript(() => { window.__flew = 0; new MutationObserver(l => l.forEach(m => m.addedNodes.forEach(n => { if (n.classList && n.classList.contains('flychk')) window.__flew++; }))).observe(document, { childList: true, subtree: true }); });
    await page.goto(url);
    for (let i = 0; i < 3; i++) await playOneTurn(page);
    await waitMyTurn(page); await settled(page);
    expect(await page.evaluate(() => window.__flew)).toBeGreaterThan(3);
    expect(await checkerTotals(page)).toEqual([15, 15]);
    // what is drawn is what the game holds
    const drawn = await page.evaluate(() => [...document.querySelectorAll('.board .pt .chk, .board .barchk, .board .slab')].filter(e => getComputedStyle(e).visibility === 'visible').length);
    expect(drawn).toBeGreaterThanOrEqual(28);
    expect(realErrors(errors)).toEqual([]);
  });

  test('reduce motion: the game plays the same and nothing travels: ' + url, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.addInitScript(() => { window.__moved = 0; new MutationObserver(l => l.forEach(m => m.addedNodes.forEach(n => { if (n.querySelector && (n.matches('.flychk,.cubewrap') || n.querySelector('.cube'))) window.__moved++; }))).observe(document, { childList: true, subtree: true }); });
    await page.goto(url);
    for (let i = 0; i < 2; i++) await playOneTurn(page);
    expect(await page.evaluate(() => window.__moved)).toBe(0);
  });
}

test('a checker dropped just beside a lit point still lands on it; dropped far away it goes back', async ({ page }) => {
  await page.goto('/game.html?lvl=easy&to=1'); await waitMyTurn(page);
  const src = await page.locator('.pt:has(.chk.glow)').first().boundingBox(), x = src.x + src.width / 2, y = src.y + 14;
  await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x - 12, y + 60, { steps: 4 });
  await expect(page.locator('.dragchk')).toBeVisible();
  const mid = await page.locator('#board').boundingBox();
  await page.mouse.move(mid.x + mid.width / 2, mid.y - 60, { steps: 4 }); await page.mouse.up();
  await settled(page);
  expect(await page.evaluate(() => G.prefix.length + G.log.filter(t => t.p === 'you').length)).toBe(0);
  await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x - 12, y + 60, { steps: 4 });
  const d = await page.locator('.pt.dest').first().boundingBox();
  await page.mouse.move(d.x + d.width * 1.25, d.y + d.height / 2, { steps: 4 }); await page.mouse.up();
  await page.waitForFunction(() => G.prefix.length > 0 || G.log.length > 0);
  await expect(page.locator('.dragchk')).toHaveCount(0);
});

test('online: the opponent\'s move is shown and stays lit until you move', async ({ page, sb }) => {
  const pts = Array(24).fill(0); pts[23] = 15; pts[11] = -13; pts[5] = -2;
  sb.matches = [{ id: 'm1', invite_code: null, is_rated: true, status: 'active', creator_id: 'u2', white_id: 'u1', black_id: 'u2', board: { off: { '1': 0, '-1': 0 }, pts }, turn: -1, dice: [6, 3], roll_nonce: 4,
    has_moved: { '1': true, '-1': true }, winner: null, mars: false, open_roll: null, move_ms: 12000, bank: { '1': 120000, '-1': 120000 }, turn_started_at: new Date().toISOString() }];
  await page.signIn(); await page.goto('/online.html'); await expect(page.locator('#game')).toBeVisible();
  const h0 = await page.locator('#board').evaluate(e => e.getBoundingClientRect().height);
  const seen = await page.evaluate(() => { const p = MATCH.board.pts.slice(); p[11]++; p[2]--;   // 24/15 with the 6-3
    onMatchUpdate(Object.assign({}, MATCH, { board: { off: { '1': 0, '-1': 0 }, pts: p }, turn: 1, dice: [5, 2], roll_nonce: 5, turn_started_at: new Date().toISOString() }));
    return document.querySelectorAll('.flychk').length; });
  expect(seen).toBeGreaterThan(0);
  await settled(page);
  expect(await page.locator('.pt.lastto').count()).toBeGreaterThan(0);
  await expect(page.locator('.lastmove .lm-tip')).toHaveCount(1);          // 24/15 is one checker, so one arrow
  await expect(page.locator('.lastroll .die')).toHaveCount(2);
  expect(await page.locator('.lastroll .pip').count()).toBe(9);            // the 6 and the 3 they rolled
  expect(await page.locator('#board').evaluate(e => e.getBoundingClientRect().height)).toBe(h0);   // the board doesn't jump at a turn change
  // still there after the page is opened again
  sb.matches = [await page.evaluate(() => MATCH)];
  await page.reload(); await expect(page.locator('#game')).toBeVisible();
  await expect(page.locator('.lastmove .lm-tip')).toHaveCount(1);
  await expect(page.locator('.lastroll .die')).toHaveCount(2);
});

for (const url of ['/game.html?lvl=easy&to=1', '/bg_game.html?lvl=easy&to=1']) for (const reduced of [false, true]) {
  test(`the computer's last move is drawn until you play: ${url}${reduced ? ' (reduce motion)' : ''}`, async ({ page }) => {
    if (reduced) await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(url); await playOneTurn(page); await waitMyTurn(page); await settled(page);
    const said = await page.evaluate(() => { const t = G.log.filter(x => x.p === 'engine').pop(); return { moves: G.lastBot.length, dice: t.d, pips: t.d[0] + t.d[1] }; });
    if (said.moves) expect(await page.locator('.lastmove .lm-tip').count()).toBeGreaterThan(0);
    await expect(page.locator('.lastroll .die')).toHaveCount(2);
    expect(await page.locator('.lastroll .pip').count()).toBe(said.pips);
    // the arrow never catches a tap, and it goes with your first checker and comes back with undo
    await page.evaluate(() => { if (G.selected === null) { const c = document.querySelector('.pt:has(.chk.glow)'); if (c) c.click(); } });
    if (await page.locator('.pt .marker').count()) {
      const b = await page.locator('.pt:has(.marker)').first().boundingBox();
      await page.evaluate(() => { window.__gone = 0; new MutationObserver(l => l.forEach(m => m.removedNodes.forEach(n => { if (n.classList && n.classList.contains('lastmove')) window.__gone++; }))).observe(document.getElementById('board'), { childList: true }); });
      await page.mouse.click(b.x + b.width / 2, b.y + (b.y > 400 ? b.height - 12 : 12));
      await page.waitForFunction(() => window.__gone > 0);
    }
  });
}
