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
