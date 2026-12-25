// Player messages (Dec 24, 2026): short, plain, one line on a phone. Covers the
// moments that used to have no message or a raw one: server errors, a lost
// connection, a friend joining, an expired invite, the rating change after a
// ranked game, sign-up with email confirmation, and notes in the turn line
// that stay through a re-render.
import { test, expect } from '../helpers/mock.js';

const START = [0,0,0,0,0,0,0,0,0,0,0,-15,0,0,0,0,0,0,0,0,0,0,0,15];
function match(extra = {}) {
  return Object.assign({ id: 'm1', invite_code: null, is_rated: true, status: 'active', creator_id: 'u2', white_id: 'u1', black_id: 'u2',
    board: { off: { '1': 0, '-1': 0 }, pts: START.slice() }, turn: 1, dice: [5, 3], has_moved: { '1': false, '-1': false },
    winner: null, mars: false, open_roll: null, move_ms: 12000, bank: { '1': 120000, '-1': 120000 },
    turn_started_at: new Date(Date.now() - 5000).toISOString(), updated_at: new Date().toISOString() }, extra);
}

test('a wrong friend code gets a plain message, not the server words', async ({ page, sb }) => {
  sb.fn = action => action === 'join_invite' ? { status: 404, json: { error: 'game not found' } } : { json: {} };
  await page.signIn();
  await page.goto('/online.html?join=ZZZZZZ');
  await expect(page.locator('#toast')).toHaveText('That code is wrong or has expired');
});

test('an unknown server error says something went wrong', async ({ page, sb }) => {
  sb.fn = () => ({ status: 500, json: {} });
  await page.signIn();
  await page.goto('/online.html?join=ABCDEF');
  await expect(page.locator('#toast')).toHaveText('Something went wrong. Try again');
});

test('a move sent with no connection says so and lets you try again', async ({ page, sb }) => {
  sb.matches = [match({ dice: [6, 6], has_moved: { '1': true, '-1': true } })];
  await page.signIn();
  await page.goto('/online.html');
  await expect(page.locator('#game')).toBeVisible();
  await page.route(/functions\/v1\/game/, r => r.abort());
  await page.evaluate(() => submitTurn());
  await expect(page.locator('#toast')).toHaveText('No connection. Try again');
  await expect(page.locator('#tlabel')).not.toHaveText('Sending…');
  expect(await page.evaluate(() => G.submitting)).toBe(false);
});

test('a lost connection shows a banner, and coming back says so', async ({ page, sb }) => {
  sb.matches = [match()];
  await page.signIn();
  await page.goto('/online.html');
  await expect(page.locator('#game')).toBeVisible();
  await page.waitForFunction(() => window.chan && chan.state === 'joined');
  await page.evaluate(() => setNet(false));
  await expect(page.locator('#dcBanner')).toBeVisible();
  await expect(page.locator('#dcText')).toHaveText('No connection. Reconnecting…');
  await page.evaluate(() => setNet(true));
  await expect(page.locator('#toast')).toHaveText('Back online');
});

test('the friend who made the invite is told when their friend joins', async ({ page, sb }) => {
  const waiting = match({ status: 'waiting', black_id: null, invite_code: 'Q7K2PZ', turn: null, dice: null, turn_started_at: null });
  sb.fn = action => action === 'create_invite' ? { json: { code: 'Q7K2PZ', match: waiting } } : { json: { ok: true } };
  await page.signIn();
  await page.goto('/online.html?go=friend');
  await expect(page.locator('#inviteCode')).toHaveText('Q7K2PZ');
  await page.evaluate(m => { window.__row = m; }, match({ is_rated: false }));
  await page.evaluate(() => { toast('Your friend joined'); enterMatch(window.__row); });   // same path as the realtime handler
  await expect(page.locator('#toast')).toHaveText('Your friend joined');
  await expect(page.locator('#matchlbl')).toHaveText('Friend game');
});

test('an invite that runs out says so instead of showing a game result', async ({ page, sb }) => {
  const waiting = match({ status: 'waiting', black_id: null, invite_code: 'Q7K2PZ', turn: null, dice: null, turn_started_at: null });
  sb.fn = action => action === 'create_invite' ? { json: { code: 'Q7K2PZ', match: waiting } } : { json: { ok: true } };
  await page.signIn();
  await page.goto('/online.html?go=friend');
  await expect(page.locator('#inviteCode')).toHaveText('Q7K2PZ');
  await page.evaluate(m => inviteGone(m), Object.assign({}, waiting, { status: 'expired', end_reason: 'expired' }));
  await expect(page.locator('#waitLine')).toHaveText('This invite expired. Make a new one from Play.');
  await expect(page.locator('#cancelWait')).toHaveText('Back');
  await expect(page.locator('#overlay')).not.toHaveClass(/show/);
});

test('a ranked win shows the new rating and the change', async ({ page, sb }) => {
  const m = match({ turn: -1, dice: [2, 2], has_moved: { '1': true, '-1': true }, bank: { '1': 120000, '-1': 0 },
    turn_started_at: new Date(Date.now() - 60000).toISOString() });
  sb.matches = [m];
  sb.fn = action => { if (action !== 'claim_timeout') return { json: {} }; sb.profile.rating = 1512;
    return { json: { ok: true, finished: true, now: new Date().toISOString(), match: Object.assign({}, m, { status: 'finished', winner: 1, end_reason: 'timeout', dice: null }) } }; };
  await page.signIn();
  await page.goto('/online.html');
  await expect(page.locator('#winTitle')).toHaveText('You won');
  await expect(page.locator('#winText')).toHaveText('Your opponent ran out of time. 1 point to you. Rating 1512 (+12).');
});

test('the tab title says it is your move while the page is in the background', async ({ page, sb }) => {
  sb.matches = [match()];
  await page.signIn();
  await page.goto('/online.html');
  await expect(page.locator('#game')).toBeVisible();
  await page.evaluate(() => { Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true }); document.dispatchEvent(new Event('visibilitychange')); });
  await expect(page).toHaveTitle('● Your move · Long Narde');
});

test('sign-up with email confirmation on tells you to check your email', async ({ page }) => {
  await page.goto('/auth.html?mode=signup');
  await page.locator('#name').fill('newbie');
  await page.locator('#email').fill('new@example.com');
  await page.locator('#pass').fill('Strong-pass-123');
  await page.locator('#confirm').fill('Strong-pass-123');
  await page.locator('#submit').click();
  await expect(page.locator('#toast')).toHaveText('Check your email and tap the link to finish');
  await expect(page).toHaveURL(/auth\.html/);
});

test('a password reset link opens a new-password form, not Home', async ({ page }) => {
  await page.goto('/auth.html#type=recovery');
  await expect(page.locator('#submit')).toHaveText('Save new password');
  await expect(page.locator('#f-confirm')).toBeVisible();
  await expect(page.locator('#email')).toBeHidden();
});

test('Play asks for the code when Join is tapped with none', async ({ page }) => {
  await page.goto('/play.html');
  await page.locator('#joinBtn').click();
  await expect(page.locator('#joinNote')).toBeVisible();
});

for (const [name, url] of [['Long Narde', '/game.html?lvl=easy&to=1'], ['backgammon', '/bg_game.html?lvl=easy&to=1']]) {
  test(`${name}: a note in the turn line stays through a re-render, then the turn text comes back`, async ({ page }) => {
    await page.goto(url);
    await page.waitForFunction(() => window.G && G.turn !== undefined);
    await page.evaluate(() => { NB.say('Thanks. Move sent for review', 1200); render(); });
    await expect(page.locator('#tlabel')).toHaveText('Thanks. Move sent for review');
    await expect(page.locator('#tlabel')).not.toHaveText('Thanks. Move sent for review', { timeout: 4000 });
  });
}

for (const p of ['/review.html', '/bg_review.html']) {
  test(`${p}: the line under the accuracy names the dice only for a loss with more accuracy`, async ({ page }) => {
    await page.goto(p);
    const line = (g, a, b) => page.evaluate(([g, a, b]) => window.reviewLuck(g, a, b), [g, a, b]);
    expect(await line({ youWon: true }, 61, 74)).toBe('Accuracy is only part of it. Dice matter too.');   // a win is never put down to the dice
    expect(await line({ youWon: false }, 82, 70)).toBe('You played better, but the dice decided it.');
    expect(await line({ youWon: true }, 80, 70)).toBe('Accuracy is only part of it. Dice matter too.');
    expect(await line({ youWon: false }, 60, 75)).toBe('Accuracy is only part of it. Dice matter too.');
    expect(await line({ youWon: false, resign: true }, 82, 70)).toBe('Accuracy is only part of it. Dice matter too.');
  });
}
