import { test } from './lib.js';
import { waitMyTurn } from '../helpers/play.js';
// the dice filmed at a quarter of their speed and four times their size, around the stop
for (const [name, cls, v, z] of [['white', 'w', [5, 2], 2], ['black', 'b', [6, 3], 2], ['double', 'w', [4, 4], 2], ['zoom', 'w', [5, 3], 4]]) test('dice ' + name, async ({ page }, info) => { test.skip(info.project.name !== 'phone');
  await page.clock.install(); await page.addInitScript(() => sessionStorage.setItem('narde_guest', '1')); await page.goto('/game.html?lvl=easy&to=1'); await waitMyTurn(page);
  await page.evaluate(() => { GEN++; G.lastBot = null; G.dice = null; G.seqs = []; G.prefix = []; G.selected = null; G.animating = false; render(); document.getElementById('dicelayer').style.display = 'block'; NB.fx.last(document.getElementById('board'), null); });
  await page.waitForTimeout(400);
  const f = await page.locator('.field').boundingBox(), opp = cls === 'b', x = f.x + f.width * (opp ? .25 : .75) - 75, y = f.y + f.height / 2 - 75 + (opp ? -18 : 18);
  page.filmClip = { x, y, width: 150, height: 150, scale: z }; page.filmStep = 1000 / 240;
  await page.film('dice-' + name, async film => { await page.evaluate(([v, cls]) => { const box = document.getElementById('dicebox');
      NB.fx.roll(box, v, { cls, opp: cls === 'b' }, () => { window.__stop = 1; box.innerHTML = ''; (v[0] === v[1] ? [v[0], v[0], v[0], v[0]] : v).forEach(n => box.appendChild(buildDie(n, false, false))); NB.fx.dress(box, { cls, opp: cls === 'b' }); }); }, [v, cls]);
    await film.steps(260); }); });
