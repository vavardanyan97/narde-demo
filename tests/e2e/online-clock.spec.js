// Online games left unfinished (online.html): the move clock, a win when the
// opponent's time runs out, games called off before the first move, leaving
// before your first move, the search keeping its place only while the page is
// open, and going back to a game in progress instead of starting another.
import { test, expect } from '../helpers/mock.js';

const START = [0,0,0,0,0,0,0,0,0,0,0,-15,0,0,0,0,0,0,0,0,0,0,0,15];
function match(extra = {}) {
  return Object.assign({ id: 'm1', invite_code: null, is_rated: true, status: 'active', creator_id: 'u2', white_id: 'u1', black_id: 'u2',
    board: { off: { '1': 0, '-1': 0 }, pts: START.slice() }, turn: 1, dice: [5, 3], has_moved: { '1': false, '-1': false },
    winner: null, mars: false, open_roll: null, move_ms: 12000, bank: { '1': 120000, '-1': 120000 },
    turn_started_at: new Date(Date.now() - 5000).toISOString(), updated_at: new Date().toISOString() }, extra);
}
const fnCalls = (sb, action) => sb.calls.filter(c => c.path === '/functions/v1/game' && c.body && c.body.action === action);

test('your clock counts down the move allowance and shows the bank; the waiting side shows its bank', async ({ page, sb, errors }) => {
  sb.matches = [match()];
  await page.signIn();
  await page.goto('/online.html');
  await expect(page.locator('#game')).toBeVisible();
  await expect(page.locator('#myClock')).toContainText(/0:0[4-7]/);
  await expect(page.locator('#myClock .bank')).toHaveText('+2:00');
  await expect(page.locator('#oppClock')).toHaveText('2:00');
  expect(errors).toEqual([]);
});

test('when the opponent runs out of time the page asks the server, and shows the win on time', async ({ page, sb }) => {
  const m = match({ turn: -1, dice: [2, 2], has_moved: { '1': true, '-1': true }, bank: { '1': 120000, '-1': 0 },
    turn_started_at: new Date(Date.now() - 60000).toISOString() });
  sb.matches = [m];
  sb.fn = action => action === 'claim_timeout'
    ? { json: { ok: true, finished: true, now: new Date().toISOString(), match: Object.assign({}, m, { status: 'finished', winner: 1, end_reason: 'timeout', dice: null }) } }
    : { json: {} };
  await page.signIn();
  await page.goto('/online.html');
  await expect.poll(() => fnCalls(sb, 'claim_timeout').length).toBeGreaterThan(0);
  await expect(page.locator('#overlay')).toHaveClass(/show/);
  await expect(page.locator('#winTitle')).toHaveText('You won');
  await expect(page.locator('#winText')).toContainText('Your opponent ran out of time.');
});

test('a game whose opponent never made a first move is called off with no rating change', async ({ page, sb }) => {
  const m = match({ turn: -1, has_moved: { '1': true, '-1': false }, bank: { '1': 180000, '-1': 0 },
    turn_started_at: new Date(Date.now() - 60000).toISOString() });
  sb.matches = [m];
  sb.fn = action => action === 'claim_timeout'
    ? { json: { ok: true, finished: true, match: Object.assign({}, m, { status: 'aborted', winner: null, end_reason: 'no_first_move', dice: null }) } }
    : { json: {} };
  await page.signIn();
  await page.goto('/online.html');
  await expect(page.locator('#winTitle')).toHaveText('Game called off');
  await expect(page.locator('#winText')).toContainText('Your opponent didn’t make a first move');
  await expect(page.locator('#winText')).toContainText('No rating change.');
});

test('before your first move the button reads "Leave game" and leaving calls the game off', async ({ page, sb }) => {
  const m = match();
  sb.matches = [m];
  sb.fn = action => action === 'resign'
    ? { json: { ok: true, finished: true, match: Object.assign({}, m, { status: 'aborted', winner: null, end_reason: 'no_first_move', dice: null }) } }
    : { json: {} };
  await page.signIn();
  await page.goto('/online.html');
  await expect(page.locator('#resignBtn')).toHaveText('Leave');
  await page.locator('#resignBtn').click();
  await expect(page.locator('.nbconfirm .ct')).toHaveText('Leave this game?');
  await expect(page.locator('.nbconfirm .cx')).toContainText('won’t count');
  await page.locator('.nbconfirm .ok').click();
  await expect(page.locator('#winTitle')).toHaveText('Game called off');
  await expect(page.locator('#winText')).toContainText('before your first move');
});

test('after your first move, resigning warns that it is mars', async ({ page, sb }) => {
  const m = match({ has_moved: { '1': true, '-1': true }, board: { off: { '1': 2, '-1': 0 }, pts: START.slice() } });
  sb.matches = [m];
  await page.signIn();
  await page.goto('/online.html');
  await expect(page.locator('#resignBtn')).toHaveText('Resign');
  await page.locator('#resignBtn').click();
  await expect(page.locator('.nbconfirm .cx')).toHaveText('Resigning counts as mars: 2 points to your opponent.');
  await page.locator('.nbconfirm .cancel').click();
  expect(fnCalls(sb, 'resign').length).toBe(0);
});

test('a ranked search keeps its place every 15 s while the page is open', async ({ page, sb }) => {
  await page.clock.install();
  sb.fn = action => action === 'quick_join' ? { json: { ok: true, matched: false, queued: true } } : { json: { ok: true } };
  await page.signIn();
  await page.goto('/online.html?go=quick');
  await expect.poll(() => fnCalls(sb, 'quick_join').length).toBe(1);
  await page.clock.runFor(31000);
  await expect.poll(() => fnCalls(sb, 'quick_join').length).toBe(3);
  await page.locator('#cancelSearch').click();
  await expect.poll(() => fnCalls(sb, 'cancel_queue').length).toBe(1);
  await page.clock.runFor(31000);
  expect(fnCalls(sb, 'quick_join').length).toBe(3);
});

test('cancelling a friend invite withdraws it', async ({ page, sb }) => {
  sb.fn = action => action === 'create_invite'
    ? { json: { code: 'Q7K2PZ', match: match({ status: 'waiting', black_id: null, invite_code: 'Q7K2PZ', turn: null, dice: null, turn_started_at: null }) } }
    : { json: { ok: true } };
  await page.signIn();
  await page.goto('/online.html?go=friend');
  await expect(page.locator('#inviteCode')).toHaveText('Q7K2PZ');
  await page.locator('#cancelWait').click();
  await expect.poll(() => fnCalls(sb, 'cancel_invite').length).toBe(1);
});

test('Cancel stays on the page until the server has answered, then goes home', async ({ page, sb }) => {
  sb.fn = action => action === 'quick_join' ? { json: { ok: true, matched: false, queued: true } } : { json: { ok: true } };
  await page.signIn();
  await page.goto('/online.html?go=quick');
  await expect.poll(() => fnCalls(sb, 'quick_join').length).toBe(1);
  await page.evaluate(() => { const f = window.fetch; window.__held = []; window.fetch = (u, o) => /cancel_queue/.test((o && o.body) || '') ? new Promise(r => { window.__held.push(() => r(f(u, o))); }) : f(u, o); });
  await page.locator('#cancelSearch').click(); await page.waitForTimeout(400);
  expect(page.url()).toContain('online.html'); expect(await page.evaluate(() => window.__held.length)).toBe(1);
  await page.evaluate(() => window.__held[0]()); await page.waitForURL(/home\.html/);
  expect(fnCalls(sb, 'cancel_queue').length).toBe(1);
});

test('starting a ranked game while one is going takes you back to it', async ({ page, sb }) => {
  sb.matches = [match()];
  await page.signIn();
  await page.goto('/online.html?go=quick');
  await expect(page.locator('#game')).toBeVisible();
  expect(fnCalls(sb, 'quick_join').length).toBe(0);
});

for (const page_ of ['home.html', 'play.html']) {
  test(`${page_} shows an online game in progress with the time left on your clock`, async ({ page, sb }) => {
    sb.matches = [match()];
    await page.signIn();
    await page.goto('/' + page_);
    await expect(page.locator('#liveCard')).toBeVisible();
    await expect(page.locator('#liveSub')).toContainText(/Your move · 2:0\d left$/);
    await expect(page.locator('#liveCard')).toHaveAttribute('href', 'online.html');
  });
}
