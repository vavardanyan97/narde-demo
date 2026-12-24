// Unfinished games against the engine (game.html and bg_game.html): a game is
// kept on the device after every roll and every move, so leaving and coming back
// can't buy a new roll or take back a move, and opening a new game while one is
// unfinished asks whether to continue it or resign it.
import { test, expect } from '../helpers/mock.js';
import { playOneTurn, waitMyTurn } from '../helpers/play.js';

const nardeRpc = sb => sb.calls.filter(c => c.path === '/rest/v1/rpc/submit_game_result');
const bgRpc = sb => sb.calls.filter(c => c.path === '/rest/v1/rpc/submit_bg_result');
const saved = (page, key) => page.evaluate(k => JSON.parse(localStorage.getItem(k) || 'null'), key);

for (const [name, url, key] of [['Long Narde', '/game.html', 'narde_saved'], ['backgammon', '/bg_game.html', 'bg_saved']]) {
  test(`${name}: reloading after the roll shows the same dice`, async ({ page, errors }) => {
    await page.goto(url + '?lvl=easy&to=1');
    await playOneTurn(page);                       // a game is kept once a move has been made
    await waitMyTurn(page);
    const dice = await page.evaluate(() => G.dice.slice());
    expect((await saved(page, key)).dice).toEqual(dice);
    for (let i = 0; i < 3; i++) {
      await page.goto(url + '?resume=1&lvl=easy&to=1');
      await waitMyTurn(page);
      expect(await page.evaluate(() => G.dice.slice())).toEqual(dice);
    }
    expect(errors).toEqual([]);
  });

  test(`${name}: reloading while the engine thinks keeps your move`, async ({ page }) => {
    await page.goto(url + '?lvl=easy&to=1');
    await playOneTurn(page);
    await waitMyTurn(page);
    // hold the engine back so the page is left mid engine-turn
    await page.evaluate(() => { window.startBotTurn = function () {}; });
    await playOneTurn(page);
    const s = await saved(page, key);
    const mine = await page.evaluate(() => G.log.length);
    expect(s.log.length).toBe(mine);               // your second move is saved
    expect(s.log[s.log.length - 1].p).toBe('you');
    await page.goto(url + '?resume=1&lvl=easy&to=1');
    // the engine takes its turn from your saved move, and your move is still there
    await page.waitForFunction(n => G.log.length > n, mine);
    const log = await page.evaluate(() => G.log.map(t => t.p));
    expect(log[mine - 1]).toBe('you');
    expect(log[mine]).toBe('engine');
  });

  test(`${name}: a game with no moves yet is not kept`, async ({ page }) => {
    await page.goto(url + '?lvl=easy&to=1');
    await page.waitForFunction(() => window.G && G.log && !document.querySelector('#openOverlay.show'));
    expect(await saved(page, key)).toBeNull();
    await page.goto(url + '?lvl=easy&to=1');
    await expect(page.locator('.nbchoose')).toHaveCount(0);
  });

  test(`${name}: a new game while one is unfinished offers Continue, which keeps it`, async ({ page, sb }) => {
    await page.signIn();
    await page.goto(url + '?lvl=easy&to=5');
    await playOneTurn(page);
    await waitMyTurn(page);
    const before = await page.evaluate(() => G.log.length);
    await page.goto(url + '?lvl=easy&to=5');
    await expect(page.locator('.nbchoose')).toBeVisible();
    await expect(page.locator('.nbchoose .ct')).toHaveText('You have an unfinished game');
    await page.getByRole('button', { name: 'Continue' }).click();
    await waitMyTurn(page);
    expect(await page.evaluate(() => G.log.length)).toBe(before);
    expect(nardeRpc(sb).length + bgRpc(sb).length).toBe(0);
  });

  test(`${name}: resigning the unfinished game records one loss and starts fresh`, async ({ page, sb }) => {
    await page.signIn();
    await page.goto(url + '?lvl=easy&to=5');
    await playOneTurn(page);
    await waitMyTurn(page);
    await page.goto(url + '?lvl=easy&to=5');
    await page.getByRole('button', { name: 'Resign it' }).click();
    await expect(page.locator('#overlay')).toHaveClass(/show/);
    await expect.poll(() => nardeRpc(sb).length + bgRpc(sb).length).toBe(1);
    const call = [...nardeRpc(sb), ...bgRpc(sb)][0];
    expect(call.body.p_won).toBe(false);
    expect(await saved(page, key)).toBeNull();
    await page.locator('#againBtn').click();
    await page.waitForFunction(() => window.G && G.log && G.log.length === 0 && !window.gameOver);
  });

  test(`${name}: an unfinished game keeps its own level when continued`, async ({ page }) => {
    await page.goto(url + '?lvl=easy&to=3');
    await playOneTurn(page);
    await waitMyTurn(page);
    await page.goto(url + '?lvl=hard&to=1');
    await page.getByRole('button', { name: 'Continue' }).click();
    await page.waitForURL(/resume=1&lvl=easy&to=3/);
    await waitMyTurn(page);
    expect(await page.evaluate(() => BOT_LEVEL)).toBe('easy');
  });
}

test('Home offers to continue an unfinished game however old it is', async ({ page }) => {
  await page.goto('/home.html?guest=1');
  await page.evaluate(() => localStorage.setItem('narde_saved', JSON.stringify({ pts: new Array(24).fill(0), offW: 0, offB: 0, hm: [true, true], turn: 1, dice: null,
    log: [{ p: 'you', d: [3, 1], m: [] }], flags: [], sy: 0, se: 0, to: 1, lvl: 'easy', at: Date.now() - 40 * 86400000 })));
  await page.reload();
  await expect(page.locator('#contCard')).toBeVisible();
});
