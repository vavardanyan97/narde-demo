// The Done button, sounds, Fast game and the settings a guest can reach.
import { test, expect } from '../helpers/mock.js';
import { playOneTurn, waitMyTurn } from '../helpers/play.js';
const ME = { 'game.html': 'WHITE', 'bg_game.html': 'YOU' };
/* plays all of the roll through the page's own move code, without ending the turn */
const withDone = p => p.addInitScript(() => localStorage.setItem('done_button', '1'));
const playAll = p => p.evaluate(() => { const m = G.seqs[0].moves.slice(); m.forEach(x => doChain([x])); return m.length; });
for (const f of ['game.html', 'bg_game.html']) {
  test(`${f}: the turn waits for Done; Undo takes it all back until then`, async ({ page, errors }) => {
    await withDone(page); await page.goto(`/${f}?lvl=easy&to=1`); await waitMyTurn(page);
    await expect(page.locator('#doneBtn')).toBeHidden();
    const start = await page.evaluate(() => JSON.stringify(G.board));
    const n0 = await page.evaluate(() => G.log.length);
    await playAll(page); await expect(page.locator('#doneBtn')).toBeVisible(); await expect(page.locator('#tlabel')).toHaveText('Tap Done to end your turn');
    await page.waitForTimeout(1500);
    expect(await page.evaluate(() => G.log.length)).toBe(n0);                       // the computer has not started
    await page.locator('#undoBtn').click(); await expect(page.locator('#doneBtn')).toBeHidden();
    expect(await page.evaluate(() => JSON.stringify(G.board))).toBe(start);
    await playAll(page); await page.locator('#doneBtn').click(); await expect(page.locator('#doneBtn')).toBeHidden();
    expect(await page.evaluate(() => G.log.length)).toBe(n0 + 1);
    await waitMyTurn(page); expect(errors).toEqual([]);
  });
  test(`${f}: a double tap on Done ends one turn, not two`, async ({ page }) => { await withDone(page);
    await page.goto(`/${f}?lvl=easy&to=1`); await waitMyTurn(page); const n0 = await page.evaluate(() => G.log.length);
    await playAll(page); await page.evaluate(() => { const b = document.getElementById('doneBtn'); b.click(); b.click(); });
    expect(await page.evaluate(() => G.log.length)).toBe(n0 + 1);
  });
  test(`${f}: time runs out with every die played: the turn counts, the game goes on`, async ({ page }) => { await withDone(page);
    await page.goto(`/${f}?lvl=easy&to=1&clk=standard`); await waitMyTurn(page);
    await playAll(page); await page.evaluate(() => { const d = Date.now; Date.now = () => d() + 200000; });
    await page.waitForFunction(() => !G.pend, null, { timeout: 5000 });
    expect(await page.evaluate(() => gameOver)).toBe(false);
  });
}
test('online: Done sends the turn once; before it nothing is sent', async ({ page, sb }) => { await withDone(page);
  const START = [0,0,0,0,0,0,0,0,0,0,0,-15,0,0,0,0,0,0,0,0,0,0,0,15];
  sb.matches = [{ id: 'm1', invite_code: null, is_rated: true, status: 'active', creator_id: 'u2', white_id: 'u1', black_id: 'u2', board: { off: { '1': 0, '-1': 0 }, pts: START }, turn: 1, dice: [5, 3], has_moved: { '1': false, '-1': false }, winner: null, mars: false, open_roll: null, move_ms: 12000, bank: { '1': 120000, '-1': 120000 }, turn_started_at: new Date().toISOString(), updated_at: new Date().toISOString() }];
  const moves = () => sb.calls.filter(c => c.path === '/functions/v1/game' && c.body?.action === 'move').length;
  await page.signIn(); await page.goto('/online.html'); await page.waitForFunction(() => G.seqs.length > 0 && !rolling);
  await playAll(page); await expect(page.locator('#doneBtn')).toBeVisible(); await page.waitForTimeout(700); expect(moves()).toBe(0);
  await page.locator('#doneBtn').click(); await expect.poll(moves).toBe(1);
});
test('online: the clock about to run out sends a finished turn by itself', async ({ page, sb }) => { await withDone(page);
  const START = [0,0,0,0,0,0,0,0,0,0,0,-15,0,0,0,0,0,0,0,0,0,0,0,15];
  sb.matches = [{ id: 'm1', invite_code: null, is_rated: true, status: 'active', creator_id: 'u2', white_id: 'u1', black_id: 'u2', board: { off: { '1': 0, '-1': 0 }, pts: START }, turn: 1, dice: [5, 3], has_moved: { '1': true, '-1': true }, winner: null, mars: false, open_roll: null, move_ms: 6000, bank: { '1': 0, '-1': 0 }, turn_started_at: new Date().toISOString(), updated_at: new Date().toISOString() }];
  await page.signIn(); await page.goto('/online.html'); await page.waitForFunction(() => G.seqs.length > 0 && !rolling); await playAll(page);
  await expect.poll(() => sb.calls.filter(c => c.path === '/functions/v1/game' && c.body?.action === 'move').length, { timeout: 9000 }).toBe(1);
});
test('sounds: each one is heard, short, and never clips; off means off', async ({ page }) => {
  await page.goto('/game.html?lvl=easy&to=1');
  const r = await page.evaluate(async () => { const o = {}; for (const k of NB.sound.kinds) { const d = await NB.sound.render(k, 1.6); let pk = 0, last = 0; d.forEach((v, i) => { const a = Math.abs(v); if (a > pk) pk = a; if (a > .01) last = i; }); o[k] = [pk, last / 44100]; } return o; });
  console.log(JSON.stringify(r));
  for (const k in r) { expect(r[k][0], k).toBeGreaterThan(.05); expect(r[k][0], k).toBeLessThan(1); }
  expect(r.put[1]).toBeLessThan(.2); expect(r.dice[1]).toBeLessThan(1.1);
  // a throw is over about when the picture is: the loudest part of a quick one comes early enough
  const loud = await page.evaluate(async () => { const o = []; for (let i = 0; i < 6; i++) { const d = await NB.sound.render('dice', 1.6, 380); let pk = 0; d.forEach(v => { pk = Math.max(pk, Math.abs(v)); }); let l = 0; d.forEach((v, j) => { if (Math.abs(v) > pk * .5) l = j / 44.1; }); o.push(l); } return o; });
  for (const l of loud) expect(l).toBeLessThan(480);
  await page.locator('#menuBtn').click(); const s = page.locator('[data-set=sound]'); await expect(s).toHaveAttribute('aria-checked', 'true'); await s.click();
  await expect(s).toHaveAttribute('aria-checked', 'false'); expect(await page.evaluate(() => [NB.sound.on(), localStorage.getItem('sound')])).toEqual([false, '0']);
});
for (const f of ['game.html', 'bg_game.html']) test(`${f}: without the button (as it comes) the turn ends by itself, and Undo works for a moment`, async ({ page, errors }) => {
  await page.goto(`/${f}?lvl=easy&to=1`); await waitMyTurn(page); const n0 = await page.evaluate(() => G.log.length), start = await page.evaluate(() => JSON.stringify(G.board));
  await playAll(page); await expect(page.locator('#doneBtn')).toBeHidden(); await page.evaluate(() => document.getElementById('undoBtn').click()); expect(await page.evaluate(() => JSON.stringify(G.board))).toBe(start);
  await page.waitForTimeout(900); expect(await page.evaluate(() => G.log.length)).toBe(n0);   // taken back: nothing ended
  await playAll(page); await expect.poll(() => page.evaluate(() => G.log.length), { timeout: 3000 }).toBeGreaterThan(n0); await waitMyTurn(page); expect(errors).toEqual([]);
});
test('the Done button is a setting: on at once, and switching it off ends a waiting turn', async ({ page }) => {
  await page.goto('/game.html?lvl=easy&to=1'); await waitMyTurn(page); const sw = page.locator('[data-set=done]');
  await page.locator('#menuBtn').click(); await expect(sw).toHaveAttribute('aria-checked', 'false'); await sw.click(); await page.keyboard.press('Escape');
  const n0 = await page.evaluate(() => G.log.length); await playAll(page); await expect(page.locator('#doneBtn')).toBeVisible(); await page.waitForTimeout(1200); expect(await page.evaluate(() => G.log.length)).toBe(n0);
  await page.locator('#menuBtn').click(); await sw.click(); expect(await page.evaluate(() => G.log.length)).toBe(n0 + 1);
});
test('online: without the button a played turn is sent once by itself', async ({ page, sb }) => {
  const START = [0,0,0,0,0,0,0,0,0,0,0,-15,0,0,0,0,0,0,0,0,0,0,0,15];
  sb.matches = [{ id: 'm1', is_rated: true, status: 'active', creator_id: 'u2', white_id: 'u1', black_id: 'u2', board: { off: { '1': 0, '-1': 0 }, pts: START }, turn: 1, dice: [5, 3], has_moved: { '1': false, '-1': false }, winner: null, mars: false, open_roll: null, move_ms: 12000, bank: { '1': 120000, '-1': 120000 }, turn_started_at: new Date().toISOString(), updated_at: new Date().toISOString() }];
  const moves = () => sb.calls.filter(c => c.path === '/functions/v1/game' && c.body?.action === 'move').length;
  await page.signIn(); await page.goto('/online.html'); await page.waitForFunction(() => G.seqs.length > 0 && !rolling); await playAll(page); await expect.poll(moves).toBe(1); await page.waitForTimeout(900); expect(moves()).toBe(1);
});
test('sounds play at the right moments', async ({ page }) => {
  await page.goto('/game.html?lvl=easy&to=1'); await page.evaluate(() => { window.heard = []; const p = NB.sound.play; NB.sound.play = (k, a) => { heard.push(k); p(k, a); }; });
  await playOneTurn(page); await waitMyTurn(page); const h = await page.evaluate(() => heard); expect(h).toContain('put'); expect(h).toContain('dice');
});
test('Fast game shortens the computer’s turn', async ({ page }) => {
  test.setTimeout(90_000);
  const time = async () => { await waitMyTurn(page); await playAll(page); const t = await page.evaluate(() => { window.t0 = performance.now(); document.getElementById('doneBtn').click(); return t0; }); await page.waitForFunction(() => G.turn === WHITE && G.dice, null, { polling: 20, timeout: 20000 }); return page.evaluate(() => performance.now() - t0); };
  await page.goto('/game.html?lvl=easy&to=1'); const a = [await time(), await time(), await time()].sort((x, y) => x - y)[1];
  await page.locator('#menuBtn').click(); await page.locator('[data-set=fast]').click(); await page.keyboard.press('Escape');
  const b = [await time(), await time(), await time()].sort((x, y) => x - y)[1]; console.log('computer turn ms', Math.round(a), '->', Math.round(b)); expect(b).toBeLessThan(a * .6);
});
test('a guest has a Profile with settings, and every lesson is open', async ({ page }) => {
  await page.goto('/home.html?guest=1'); await expect(page.locator('#learnS')).toHaveText('8 short lessons in pictures');
  await page.goto('/profile.html'); await expect(page.locator('.name')).toHaveText('Guest'); await expect(page.locator('#guestBox')).toBeVisible(); await expect(page.locator('#signout')).toBeHidden();
  await expect(page.locator('#boardSet .nbsw')).toHaveCount(6); await expect(page.locator('#boardSet .langpick')).toBeVisible();
  await page.goto('/learn.html'); await expect(page.locator('.lesson.locked')).toHaveCount(0); await page.locator('.lesson').nth(6).click(); await expect(page.locator('#lvTitle')).toHaveText('Mars');
});
test('the sign-in button on the online page is a full button', async ({ page }) => {
  await page.goto('/online.html'); const b = await page.locator('#authGate a.btn').boundingBox(); expect(b.height).toBeGreaterThan(44); expect(b.width).toBeGreaterThan(200);
});
test('the whole game menu can be reached on a small phone', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 600 }); await page.goto('/game.html?lvl=easy&to=1'); await waitMyTurn(page); await page.locator('#menuBtn').click();
  await expect(page.locator('.nbmenu .langpick')).toBeInViewport(); await page.locator('.nbmenu .nbsw').last().scrollIntoViewIfNeeded(); await expect(page.locator('.nbmenu .nbsw').last()).toBeInViewport({ ratio: 1 });
});
