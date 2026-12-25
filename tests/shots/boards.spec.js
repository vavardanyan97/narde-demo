import { test } from './lib.js';
import { waitMyTurn } from '../helpers/play.js';
const guest = p => p.addInitScript(() => { sessionStorage.setItem('narde_guest', '1'); });
for (const th of ['wood', 'walnut', 'ararat', 'club']) {
  test('board narde ' + th, async ({ page }, info) => { test.skip(info.project.name !== 'phone'); await guest(page); await page.addInitScript(t => localStorage.setItem('board_theme', t), th);
    await page.goto('/game.html?lvl=hard&to=1'); await waitMyTurn(page);
    // same position on every board: the computer has just played 5 and 3
    await page.evaluate(() => { GEN++; NB.fx.last(document.getElementById('board'), null); const a = Array(24).fill(0); Object.assign(a, { 23: 6, 19: 2, 17: 2, 15: 1, 13: 1, 9: 2, 7: 1, 11: -6, 6: -1, 5: -3, 3: -2, 1: -2, 20: -1 }); G.board = mkBoard(a, 0, 0); G.hasMoved[1] = G.hasMoved[-1] = true;
      G.lastBot = [{ fromRel: null }]; G.log = [{ p: 'engine', d: [5, 3], m: [] }]; const rel = p => { for (let r = 0; r <= 25; r++) if (physIndex(BLACK, r) === p) return r; }; G.lastBot = [{ fromRel: rel(11), toRel: rel(6), kind: 'move', die: 5 }, { fromRel: rel(6 + 0), toRel: rel(3), kind: 'move', die: 3 }]; G.lastBot[1].fromRel = rel(11); G.lastBot[1].toRel = rel(5);
      G.dice = null; G.seqs = []; G.prefix = []; G.selected = null; G.turn = WHITE; G.animating = false; render(); onRoll([6, 4]); });
    await waitMyTurn(page); await page.waitForTimeout(500); await page.shot('b-narde-' + th);
    const c = page.locator('.pt:has(.chk.glow)').nth(2); const b = await c.boundingBox(), top = await c.evaluate(e => e.classList.contains('top')); await page.mouse.click(b.x + b.width / 2, top ? b.y + 12 : b.y + b.height - 12); await page.waitForTimeout(400); await page.shot('b-narde-' + th + '-pick');
    console.log('LOG ' + th + ' narde checker ' + await page.evaluate(() => document.querySelector('.board .chk').offsetWidth)); });
  test('board backgammon ' + th, async ({ page }, info) => { test.skip(info.project.name !== 'phone'); await guest(page); await page.addInitScript(t => localStorage.setItem('board_theme', t), th);
    await page.goto('/bg_game.html?lvl=hard&to=1'); await waitMyTurn(page);
    await page.evaluate(() => { GEN++; NB.fx.last(document.getElementById('board'), null); const y = Array(25).fill(0), e = Array(25).fill(0); y[5] = 4; y[7] = 3; y[12] = 4; y[23] = 2; y[3] = 2; e[23 - 18] = 4; e[23 - 16] = 3; e[23 - 11] = 4; e[23 - 0] = 2; e[23 - 20] = 1; e[23 - 9] = 1; G.board = { c: [y, e] };
      G.log = [{ p: 'engine', d: [4, 2], m: [] }]; G.lastBot = [{ from: 23 - 16, to: 23 - 20, die: 4 }, { from: 23 - 11 + 0, to: 23 - 9 - 0, die: 2 }]; G.lastBot[1] = { from: 23 - 11, to: 23 - 9, die: 2 }; G.dice = null; G.seqs = []; G.prefix = []; G.selected = null; G.turn = YOU; G.animating = false; render(); G.dice = [6, 3]; animateRoll(() => beginHumanMoves([6, 3])); });
    await waitMyTurn(page); await page.waitForTimeout(500); await page.shot('b-bg-' + th);
    const c = page.locator('.pt:has(.chk.glow)').first(); const b = await c.boundingBox(), top = await c.evaluate(e => e.classList.contains('top')); await page.mouse.click(b.x + b.width / 2, top ? b.y + 12 : b.y + b.height - 12); await page.waitForTimeout(400); await page.shot('b-bg-' + th + '-pick'); });
}
