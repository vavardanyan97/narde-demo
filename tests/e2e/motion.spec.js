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
  const lit = async () => {   // 24/15 is one checker, so one ring where it stood and one where it stands
    await expect(page.locator('.lastmove .lm-to')).toHaveCount(1); await expect(page.locator('.lastmove .lm-from')).toHaveCount(1);
    await expect(page.locator('.pt.lastto')).toHaveCount(1); await expect(page.locator('.pt.lastfrom')).toHaveCount(1); };
  await lit();
  expect(await page.locator('#board').evaluate(e => e.getBoundingClientRect().height)).toBe(h0);   // the board doesn't jump at a turn change
  await expect(page.locator('#dicebox .die')).toHaveCount(2);              // your own dice came after it
  // still there after the page is opened again
  sb.matches = [await page.evaluate(() => MATCH)];
  await page.reload(); await expect(page.locator('#game')).toBeVisible();
  await lit();
});

for (const url of ['/game.html?lvl=easy&to=1', '/bg_game.html?lvl=easy&to=1']) for (const reduced of [false, true]) {
  test(`the computer's last move stays lit until you play: ${url}${reduced ? ' (reduce motion)' : ''}`, async ({ page }) => {
    if (reduced) await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(url); await playOneTurn(page); await waitMyTurn(page); await settled(page);
    if (!await page.evaluate(() => G.lastBot && G.lastBot.length)) return;   // it had no move
    expect(await page.locator('.lastmove .lm-to').count()).toBeGreaterThan(0);
    expect(await page.locator('.lastmove path, .lastmove polygon').count()).toBe(0);   // light only, no arrows
    // it never catches a tap, and it goes with your first checker
    await page.evaluate(() => { if (G.selected === null) { const c = document.querySelector('.pt:has(.chk.glow)'); if (c) c.click(); } });
    if (await page.locator('.pt .marker').count()) {
      const b = await page.locator('.pt:has(.marker)').first().boundingBox();
      await page.evaluate(() => { window.__gone = 0; new MutationObserver(l => l.forEach(m => m.removedNodes.forEach(n => { if (n.classList && n.classList.contains('lastmove')) window.__gone++; }))).observe(document.getElementById('board'), { childList: true }); });
      await page.mouse.click(b.x + b.width / 2, b.y + (b.y > 400 ? b.height - 12 : 12));
      await page.waitForFunction(() => window.__gone > 0);
    }
  });
}

test('the computer moves one checker at a time, at an unhurried pace', async ({ page }) => {
  await page.goto('/game.html?lvl=easy&to=1'); await waitMyTurn(page);
  await page.evaluate(() => { window.__air = 0; window.__t0 = 0; window.__took = [];
    (function f() { const bot = G.turn === BLACK; if (bot && !__t0) __t0 = performance.now(); if (!bot && __t0) { __took.push(performance.now() - __t0); __t0 = 0; }
      if (bot && G.botDone && G.botDone.length) __air = Math.max(__air, document.querySelectorAll('.flychk').length); requestAnimationFrame(f); })(); });
  for (let i = 0; i < 3; i++) await playOneTurn(page);
  await waitMyTurn(page);
  const r = await page.evaluate(() => ({ air: __air, took: __took }));
  expect(r.air).toBeLessThanOrEqual(1);
  expect(Math.min(...r.took)).toBeGreaterThan(1700);   // dice, a look at the board, a move
});

for (const board of ['walnut', 'wood']) test('a die has one shape: rolling and at rest, both colours, ' + board, async ({ page }) => {
  await page.addInitScript(t => localStorage.setItem('board_theme', t), board); await page.goto('/game.html?lvl=easy&to=1'); await waitMyTurn(page);
  // the same number drawn by the rolling cube, seen from the front, and by the die that lies still
  const r = await page.evaluate(async () => { const box = document.getElementById('dicebox'), out = [];
    const read = e => { const s = getComputedStyle(e), b = e.getBoundingClientRect(); return { radius: s.borderTopLeftRadius, bg: s.backgroundImage, pos: s.backgroundPosition, size: s.backgroundSize, rim: s.borderTopColor, w: Math.round(b.width * 10) / 10, x: Math.round(b.x * 10) / 10, y: Math.round(b.y * 10) / 10 }; };
    for (const cls of ['w', 'b']) for (const v of [[1, 2], [3, 4], [5, 6], [2, 2]]) {
      await new Promise(done => NB.fx.roll(box, v, { cls, opp: cls === 'b' }, done));
      const cubes = [...box.querySelectorAll('.cube')].map((c, i) => read(c.querySelector('.f' + v[i])));
      box.innerHTML = ''; (v[0] === v[1] ? [2, 2, 2, 2] : v).forEach(n => { const d = document.createElement('div'); d.className = 'die'; for (let i = 0; i < n; i++) { const p = document.createElement('span'); p.className = 'pip'; d.appendChild(p); } box.appendChild(d); }); NB.fx.dress(box, { cls, opp: cls === 'b' });
      out.push([cubes, [...box.querySelectorAll('.die')].slice(0, 2).map(read)]); }
    return out; });
  // same look, and in the same place to well under half a pixel
  const look = d => { const { x, y, w, ...rest } = d; return rest; };
  for (const [rolled, still] of r) { expect(rolled.map(look)).toEqual(still.map(look)); rolled.forEach((d, i) => { for (const k of ['x', 'y', 'w']) expect(Math.abs(d[k] - still[i][k])).toBeLessThan(0.25); }); }
});
