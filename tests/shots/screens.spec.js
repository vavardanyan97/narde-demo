import { test, expect } from './lib.js';
import { playOneTurn, waitMyTurn } from '../helpers/play.js';
const guest = p => p.addInitScript(() => { sessionStorage.setItem('guest', '1'); });
const P = o => { const a = Array(24).fill(0); for (const k in o) a[k] = o[k]; return a; };

test('tabs', async ({ page, sb }) => {
  await page.goto('/auth.html'); await page.shot('01-auth');
  await page.goto('/auth.html?mode=signup'); await page.shot('02-signup');
  await page.goto('/home.html?guest=1'); await page.shot('03-home-guest', { fullPage: true });
  await page.goto('/play.html'); await page.shot('04-play', { fullPage: true });
  await page.locator('.gseg button[data-g=bg]').click(); await page.shot('05-play-bg', { fullPage: true });
  await page.goto('/learn.html'); await page.shot('06-learn', { fullPage: true });
  await page.goto('/profile.html'); await page.shot('07-profile-guest', { fullPage: true });
});
test('signed in tabs', async ({ page, sb }) => {
  sb.games = [{ result: 'win', is_mars: true, rating_delta: 14, game_type: 'narde', opponent: 'Areg', created_at: new Date(Date.now() - 3e6).toISOString() }, { result: 'loss', is_mars: false, rating_delta: -9, game_type: 'narde', opponent: 'Sona', created_at: new Date(Date.now() - 9e7).toISOString() }, { result: 'win', is_mars: false, rating_delta: 0, game_type: 'narde', created_at: new Date(Date.now() - 2e8).toISOString() }];
  await page.signIn(); await page.goto('/home.html'); await page.waitForTimeout(600); await page.shot('08-home-signed', { fullPage: true });
  await page.goto('/profile.html'); await page.waitForTimeout(600); await page.shot('09-profile', { fullPage: true });
});
test('narde', async ({ page }) => {
  await guest(page); await page.goto('/game.html?lvl=easy&to=3'); await page.waitForTimeout(1300); await page.shot('10-opening');
  await waitMyTurn(page); await page.shot('11-narde-first');
  for (let i = 0; i < 3; i++) await playOneTurn(page);
  await waitMyTurn(page); await page.shot('12-narde-turn');
  await page.locator('.pt:has(.chk.glow)').first().click({ force: true, position: { x: 8, y: 8 } }); await page.shot('13-narde-selected');
  await page.locator('#menuBtn').click(); await page.shot('14-menu'); await page.keyboard.press('Escape');
  await page.evaluate(() => { G.board = mkBoard(Array(24).fill(0).map((_, i) => i < 6 ? [2, 1, 3, 1, 0, 2][i] : (i >= 12 && i < 18 ? -[1, 2, 0, 2, 1, 1][i - 12] : 0)), 6, 8); G.dice = [6, 6]; G.seqs = generate(G.board, WHITE, G.dice, 1); G.maxLen = G.seqs[0].moves.length; G.prefix = []; G.selected = null; render(); });
  await page.shot('15-narde-bearoff');
  await page.evaluate(() => endGame(WHITE)); await page.waitForTimeout(900); await page.shot('16-narde-win');
  await page.evaluate(() => { nextGame(); G.board.off[BLACK] = 15; endGame(BLACK); }); await page.waitForTimeout(1700); await page.shot('17-narde-loss');
});
test('backgammon', async ({ page }) => {
  await guest(page); await page.goto('/bg_game.html?lvl=easy&to=3&clk=standard'); await waitMyTurn(page); await page.shot('20-bg-first');
  await playOneTurn(page); await playOneTurn(page); await waitMyTurn(page); await page.shot('21-bg-turn');
  await page.evaluate(() => { G.board.c[YOU][24] = 1; for (let i = 0; i < 24; i++) if (G.board.c[YOU][i] > 1) { G.board.c[YOU][i]--; break; } G.board.c[ENG][24] = 1; for (let i = 0; i < 24; i++) if (G.board.c[ENG][i] > 1) { G.board.c[ENG][i]--; break; } G.dice = [3, 4]; G.seqs = BG.turns(G.board, YOU, 3, 4); G.maxLen = G.seqs.length ? G.seqs[0].moves.length : 0; G.prefix = []; G.selected = 24; render(); });
  await page.shot('22-bg-bar');
});
test('online', async ({ page, sb }) => {
  sb.matches = [{ id: 'm1', is_rated: true, status: 'active', creator_id: 'u2', white_id: 'u1', black_id: 'u2', board: { off: { '1': 0, '-1': 0 }, pts: P({ 23: 11, 17: 2, 14: 1, 12: 1, 11: -11, 5: -2, 2: -1, 1: -1 }) }, turn: 1, dice: [5, 3], has_moved: { '1': true, '-1': true }, winner: null, mars: false, open_roll: null, move_ms: 12000, bank: { '1': 95000, '-1': 110000 }, turn_started_at: new Date(Date.now() - 3000).toISOString() }];
  await page.signIn(); await page.goto('/online.html'); await page.waitForTimeout(1200); await page.shot('30-online');
});
test('review and lesson', async ({ page }) => {
  await guest(page); await page.goto('/game.html?lvl=easy&to=1'); for (let i = 0; i < 5; i++) await playOneTurn(page);
  await waitMyTurn(page); await page.evaluate(() => endGame(BLACK, { resign: true })); await page.waitForTimeout(3000);
  await page.goto('/review.html'); await page.waitForTimeout(6000); await page.shot('40-review');
  await page.goto('/learn.html'); await page.waitForTimeout(300); const l = page.locator('button, a').filter({ hasText: /board|1/i }).first(); await l.click().catch(() => {}); await page.waitForTimeout(500); await page.shot('41-lesson');
});

test('backgammon review', async ({ page }) => {
  await guest(page); await page.goto('/bg_game.html?lvl=easy&to=1'); for (let i = 0; i < 5; i++) await playOneTurn(page);
  await waitMyTurn(page); await page.evaluate(() => endGame(ENG, { resign: true })); await page.goto('/bg_review.html'); await expect(page.locator('#luck')).toBeVisible({ timeout: 60000 }); await page.locator('#mistBtn').click({ timeout: 2000 }).catch(() => {}); await page.waitForTimeout(1300); await page.shot('42-bg-review');
});
