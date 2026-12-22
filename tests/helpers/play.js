// Drives the board the way a player does: tap a glowing checker, then tap a
// marked point (or the tray to bear off). Works on game.html and bg_game.html,
// which share the board code (board.js) and the G game state.
export async function waitMyTurn(page, timeout = 45_000) {
  await page.waitForFunction(() => window.G && !window.gameOver && G.turn === (window.YOU !== undefined ? YOU : 1) && G.dice && G.seqs && G.seqs.length > 0 && !G.animating && !document.querySelector('#openOverlay.show'), null, { timeout });
}
export async function playOneTurn(page) {
  await waitMyTurn(page);
  const start = await page.evaluate(() => G.log.length);
  for (let step = 0; step < 6; step++) {
    const still = await page.evaluate(n => !window.gameOver && G.log.length === n && G.selected === null && G.dice, start);
    if (!still) break;
    await page.locator('.chk.glow').first().click({ force: true });
    await page.waitForFunction(() => G.selected !== null || window.gameOver);
    const tray = await page.evaluate(() => !!(G._destMap && Object.keys(G._destMap).length === 1 && G._destMap.off));
    if (tray) await page.locator('#trayW').click({ force: true });
    else await page.locator('.pt:has(.marker)').first().click({ force: true });
    await page.waitForFunction(() => G.selected === null || window.gameOver);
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
