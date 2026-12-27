// Drives the board the way a player does: tap a glowing checker, then tap a
// marked point (or the tray to bear off). Works on game.html and bg_game.html,
// which share the board code (board.js) and the G game state.
export async function waitMyTurn(page, timeout = 45_000) {
  await page.waitForFunction(() => window.G && !window.gameOver && G.turn === (window.YOU !== undefined ? YOU : 1) && G.dice && G.seqs && G.seqs.length > 0 && !G.animating && !document.querySelector('#openOverlay.show'), null, { timeout });
}
// tap a point near its outer edge, the way a thumb does: the dice sit over
// the middle of the board and catch taps there (see the report)
async function tapEdge(page, cell) {
  const box = await cell.boundingBox(); const top = await cell.evaluate(e => e.classList.contains('top'));
  await cell.click({ force: true, position: { x: box.width / 2, y: top ? 12 : box.height - 12 } });
}
export async function playOneTurn(page) {
  await waitMyTurn(page);
  const start = await page.evaluate(() => G.log.length);
  for (let step = 0; step < 6; step++) {
    const still = await page.evaluate(n => !window.gameOver && G.log.length === n && G.dice && G.turn === (window.YOU !== undefined ? YOU : 1), start);
    if (!still) break;
    // the board pre-selects a checker when only one can move (e.g. from the bar)
    if (await page.evaluate(() => G.selected === null)) {
      const onBar = await page.evaluate(() => !!(G.board.c && G.board.c[YOU][24] > 0));
      if (onBar) await page.locator('#barBot').click({ force: true });
      else await tapEdge(page, page.locator('.pt:has(.chk.glow)').first());
      await page.waitForFunction(() => G.selected !== null || window.gameOver);
    }
    const before = await page.evaluate(() => G.prefix.length);
    const tray = await page.evaluate(() => !!(G._destMap && Object.keys(G._destMap).length === 1 && G._destMap.off));
    if (tray) await page.locator('#trayW').click({ force: true });
    else {
      // tap the marked point near its outer edge, the way a thumb does; the dice sit over the board's middle
      await tapEdge(page, page.locator('.pt:has(.marker)').first());
    }
    await page.waitForFunction(b => window.gameOver || G.prefix.length !== b || G.turn !== (window.YOU !== undefined ? YOU : 1), before);
    // every die played: the turn ends by itself, or with Done when that is switched on
    if (await page.locator('#doneBtn').isVisible()) { await page.locator('#doneBtn').click(); break; }
    if (await page.evaluate(() => !!G.pend)) break;
  }
  await page.waitForFunction(n => window.gameOver || G.log.length > n, start);
}
// every page draws 15 + 15 checkers (on points, bars and trays)
export async function checkerTotals(page) {
  return page.evaluate(() => {
    const b = G.board;
    if (b.c) { const off = s => 15 - b.c[s].reduce((a, v) => a + v, 0); return [b.c[0].reduce((a, v) => a + v, 0) + off(0), b.c[1].reduce((a, v) => a + v, 0) + off(1)]; }
    let w = b.off[1], k = b.off[-1]; for (const v of b.pts) { if (v > 0) w += v; else k -= v; } return [w, k];
  });
}
