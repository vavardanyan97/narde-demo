import { test } from './lib.js';
import { waitMyTurn } from '../helpers/play.js';
const only = (info) => test.skip(info.project.name !== 'phone');
const guest = p => p.addInitScript(() => { sessionStorage.setItem('narde_guest', '1'); });
const MY = () => { if (typeof isMyTurn === 'function') return isMyTurn() && G.seqs.length > 0 && !document.querySelector('.flychk') && !!document.querySelector('.lastmove'); const me = window.YOU !== undefined ? YOU : 1; return window.gameOver || (G.turn === me && G.dice && G.seqs.length > 0 && !G.animating && !document.querySelector('.flychk')); };
// play the turn on the board, the way a player taps
const turn = async (page, f, think) => { for (let i = 0; i < 4; i++) { const st = await page.evaluate(MY); if (!st) return;
    await page.evaluate(() => window.__n = (G.log || []).length + G.prefix.length * 100);
    if (await page.evaluate(() => G.selected === null)) { const p = await page.evaluate(() => { const c = [...document.querySelectorAll('.pt:has(.chk.glow)')], t = c.map(e => +e.dataset.phys); return { p: t[Math.min(1, t.length - 1)], top: c.length ? c[Math.min(1, t.length - 1)].classList.contains('top') : false, bar: !c.length }; });
      if (p.bar) await f.tap('#barBot'); else await f.tap(`.pt[data-phys="${p.p}"]`, p.top); await f.run(think || 420); }
    const d = await page.evaluate(() => { const c = document.querySelector('.pt:has(.marker)'); return c && { p: c.dataset.phys, top: c.classList.contains('top') }; });
    if (!d) return; await f.tap(`.pt[data-phys="${d.p}"]`, d.top); await f.run(480); if (await page.evaluate(() => G.prefix.length === 0)) return; } };
test('film narde', async ({ page }, info) => { only(info);
  await page.clock.install(); await guest(page); await page.goto('/game.html?lvl=hard&to=1'); await waitMyTurn(page);
  await page.evaluate(() => { GEN++; G.lastBot = null; G.log = []; const a = Array(24).fill(0); Object.assign(a, { 23: 7, 19: 1, 17: 2, 15: 2, 13: 1, 9: 1, 7: 1, 11: -8, 8: -1, 5: -2, 3: -2, 1: -1, 20: -1 }); G.board = mkBoard(a, 0, 0); G.dice = null; G.seqs = []; G.prefix = []; G.selected = null; G.turn = WHITE; G.animating = false; render(); });
  await page.waitForTimeout(500);
  await page.film('narde', async f => { await f.run(250); await page.evaluate(() => { onRoll([5, 2]); });
    await f.until(MY); await f.run(500); await turn(page, f); await f.until(MY); await f.run(1700); await turn(page, f); await f.until(MY); await f.run(1700); });
});
test('film backgammon', async ({ page }, info) => { only(info);
  await page.clock.install(); await guest(page); await page.goto('/bg_game.html?lvl=hard&to=1'); await waitMyTurn(page);
  await page.evaluate(() => { GEN++; G.lastBot = null; G.log = []; const y = Array(25).fill(0), e = Array(25).fill(0); y[5] = 4; y[7] = 3; y[12] = 4; y[23] = 1; y[10] = 1; y[4] = 2; e[23 - 3] = 1; e[23 - 18] = 4; e[23 - 16] = 3; e[23 - 11] = 4; e[23 - 0] = 1; e[23 - 20] = 2; G.board = { c: [y, e] }; G.dice = null; G.seqs = []; G.prefix = []; G.selected = null; G.turn = YOU; G.animating = false; render(); });
  await page.waitForTimeout(500);
  await page.film('bg', async f => { await f.run(250); await page.evaluate(() => { G.dice = [4, 1]; animateRoll(() => beginHumanMoves([4, 1])); }); await f.until(MY); await f.run(450);
    for (const [a, b] of [[7, 3], [4, 3]]) { await f.tap(`.pt[data-phys="${a}"]`, false); await f.run(380); await f.tap(`.pt[data-phys="${b}"]`, false); await f.run(420); }
    await f.until(MY); await f.run(1800); });
});
test('film online', async ({ page, sb }, info) => { only(info);
  const pts = Array(24).fill(0); Object.assign(pts, { 23: 9, 17: 2, 14: 2, 12: 1, 8: 1, 11: -9, 5: -2, 2: -2, 1: -1, 20: -1 });
  await page.clock.install();
  sb.matches = [{ id: 'm1', is_rated: true, status: 'active', creator_id: 'u2', white_id: 'u1', black_id: 'u2', board: { off: { '1': 0, '-1': 0 }, pts }, turn: -1, dice: [6, 3], roll_nonce: 5, has_moved: { '1': true, '-1': true }, winner: null, mars: false, open_roll: null, move_ms: 12000, bank: { '1': 95000, '-1': 110000 }, turn_started_at: new Date().toISOString() }];
  await page.signIn(); await page.goto('/online.html'); await page.waitForFunction(() => window.G && G.board && MATCH); await page.waitForTimeout(900);
  await page.film('online', async f => { await f.run(500);
    await page.evaluate(() => { const p = MATCH.board.pts.slice(); p[11]++; p[2]--; onMatchUpdate(Object.assign({}, MATCH, { board: { off: { '1': 0, '-1': 0 }, pts: p }, turn: 1, dice: [5, 2], roll_nonce: 6, turn_started_at: new Date().toISOString() })); });
    await f.run(3000); await turn(page, f); await f.run(500); });
});
