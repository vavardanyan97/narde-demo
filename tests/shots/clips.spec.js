import { test, expect } from './lib.js';
import { playOneTurn, waitMyTurn } from '../helpers/play.js';
const only = (info) => test.skip(info.project.name !== 'phone');
const guest = p => p.addInitScript(() => { sessionStorage.setItem('narde_guest', '1'); });
test('clip narde', async ({ page }, info) => { only(info);
  await guest(page); await page.goto('/game.html?lvl=easy&to=1'); await page.waitForFunction(() => window.G);
  await page.clip('narde', async () => { await waitMyTurn(page); await page.waitForTimeout(300); await playOneTurn(page); await waitMyTurn(page); await playOneTurn(page); await waitMyTurn(page); await page.waitForTimeout(500); });
});
test('clip backgammon hit and bar', async ({ page }, info) => { only(info);
  await guest(page); await page.goto('/bg_game.html?lvl=medium&to=1'); await waitMyTurn(page);
  await page.evaluate(() => { GEN++; G.lastBot = null; const y = Array(25).fill(0), e = Array(25).fill(0); y[5] = 4; y[7] = 3; y[12] = 4; y[23] = 1; y[10] = 1; y[4] = 2; e[23 - 3] = 1; e[23 - 18] = 4; e[23 - 16] = 3; e[23 - 11] = 4; e[23 - 0] = 1; e[23 - 20] = 2; G.board = { c: [y, e] }; G.dice = null; G.seqs = []; G.prefix = []; G.selected = null; G.turn = YOU; G.animating = false; render(); });
  await page.clip('bg', async () => { await page.waitForTimeout(300);
    await page.evaluate(() => { G.dice = [4, 1]; animateRoll(() => beginHumanMoves([4, 1])); }); await waitMyTurn(page); await page.waitForTimeout(350);
    for (const [f, t] of [[7, 3], [4, 3]]) { const c = p => page.locator(`.pt[data-phys="${p}"]`); const tap = async p => { const b = await c(p).boundingBox(); await c(p).click({ force: true, position: { x: b.width / 2, y: p >= 12 ? 12 : b.height - 12 } }); }; await tap(f); await page.waitForTimeout(260); await tap(t); await page.waitForTimeout(450); }
    await waitMyTurn(page); await page.waitForTimeout(700); });
});
test('clip bearing off and win', async ({ page }, info) => { only(info);
  await guest(page); await page.goto('/game.html?lvl=easy&to=1'); await waitMyTurn(page);
  await page.evaluate(() => { GEN++; G.lastBot = null; const a = Array(24).fill(0); a[0] = 1; a[2] = 1; a[5] = 2; a[12] = -2; a[14] = -3; a[17] = -4; G.board = mkBoard(a, 11, 6); G.dice = null; G.seqs = []; G.prefix = []; G.selected = null; G.turn = WHITE; G.animating = false; render(); });
  await page.clip('win', async () => { await page.waitForTimeout(400); await page.evaluate(() => { onRoll([6, 6]); }); await waitMyTurn(page); await page.waitForTimeout(250);
    for (let i = 0; i < 4; i++) { const cell = page.locator('.pt:has(.chk.glow)').last(); const b = await cell.boundingBox(); await cell.click({ force: true, position: { x: b.width / 2, y: b.height - 12 } }); await page.waitForTimeout(200); await page.locator('#trayW').click({ force: true }); await page.waitForTimeout(300); }
    await page.waitForTimeout(2300); });
  await page.shot('50-win-final');
});

const START = () => { const a = Array(24).fill(0); Object.assign(a, { 23: 9, 17: 2, 14: 2, 12: 1, 8: 1, 11: -9, 5: -2, 2: -2, 1: -1, 20: -1 }); return a; };
test('clip online: the opponent moves', async ({ page, sb }, info) => { only(info);
  const m = { id: 'm1', is_rated: true, status: 'active', creator_id: 'u2', white_id: 'u1', black_id: 'u2', board: { off: { '1': 0, '-1': 0 }, pts: START() }, turn: -1, dice: [6, 3], roll_nonce: 5, has_moved: { '1': true, '-1': true }, winner: null, mars: false, open_roll: null, move_ms: 12000, bank: { '1': 95000, '-1': 110000 }, turn_started_at: new Date().toISOString() };
  sb.matches = [m]; await page.signIn(); await page.goto('/online.html'); await page.waitForFunction(() => window.G && G.board && MATCH); await page.waitForTimeout(900);
  await page.clip('online', async () => { await page.waitForTimeout(500);
    await page.evaluate(() => { const p = MATCH.board.pts.slice(); p[11]++; p[5]--; p[20]++; p[17 - 0 + 0] += 0; p[16]--; onMatchUpdate(Object.assign({}, MATCH, { board: { off: { '1': 0, '-1': 0 }, pts: p }, turn: 1, dice: [5, 2], roll_nonce: 6, turn_started_at: new Date().toISOString() })); });
    await page.waitForTimeout(3000); });
});
test('speed on a slow phone', async ({ page }, info) => { only(info); const out = {};
  await guest(page); for (const [name, url] of [['narde', '/game.html?lvl=easy&to=1'], ['backgammon', '/bg_game.html?lvl=easy&to=1']]) {
    await page.goto(url); await waitMyTurn(page); const s = await page.context().newCDPSession(page); await s.send('Emulation.setCPUThrottlingRate', { rate: 6 });
    await page.evaluate(() => { window.__f = []; let p = performance.now(); (function f(t) { __f.push(t - p); p = t; requestAnimationFrame(f); })(p); window.__t = []; let was = G.turn, t0 = 0; setInterval(() => { const me = window.YOU !== undefined ? YOU : 1, mine = G.turn === me && G.dice && G.seqs.length && !G.animating; if (G.turn !== me && was === me) t0 = performance.now(); if (mine && t0) { const n = G.log[G.log.length - 1]; __t.push([Math.round(performance.now() - t0), n.p === 'engine' ? n.m.length : 0]); t0 = 0; } was = G.turn; }, 8); });
    for (let i = 0; i < 5; i++) await playOneTurn(page); await waitMyTurn(page); await page.waitForTimeout(200);
    out[name] = await page.evaluate(() => { const f = __f.slice(3).sort((a, b) => a - b); return { frames: f.length, median: f[f.length >> 1].toFixed(1), p95: f[Math.floor(f.length * .95)].toFixed(1), over50ms: f.filter(x => x > 50).length, over100ms: f.filter(x => x > 100).length, turns: __t }; });
    await s.send('Emulation.setCPUThrottlingRate', { rate: 1 }); }
  console.log('LOG ' + JSON.stringify(out));
});
