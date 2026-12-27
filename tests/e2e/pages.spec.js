// Every screen: sign-in, home, profile, learn, online lobby. Plus layout at
// phone and computer sizes, and the input-handling (XSS) checks.
import { test, expect, realErrors } from '../helpers/mock.js';

const XSS = '<img src=x onerror="window.__xss=1">';
const PAGES = ['auth.html', 'home.html?guest=1', 'play.html', 'game.html?lvl=easy', 'bg_game.html?lvl=easy', 'learn.html', 'learn.html?game=bg', 'review.html', 'bg_review.html', 'profile.html', 'online.html'];

test.describe('sign-in page', () => {
  test('"Play now" opens a guest home; the guest flag survives a trip into a game and back', async ({ page }) => {
    await page.goto('/auth.html');
    await page.locator('#guest').click();
    await expect(page).toHaveURL(/home\.html\?guest=1/);
    await expect(page.locator('#signinBtn')).toBeVisible();
    await expect(page.locator('#rankedD')).toHaveText('sign in first');
    await page.goto('/home.html');
    await expect(page).toHaveURL(/home\.html$/);
  });
  test('wrong password shows the error and stays on the page', async ({ page }) => {
    await page.goto('/auth.html?mode=signin');
    await page.locator('#email').fill('player@example.com');
    await page.locator('#pass').fill('wrong-password');
    await page.locator('#submit').click();
    await expect(page.locator('#toast')).toHaveText('Wrong email or password');
    await expect(page).toHaveURL(/auth\.html/);
  });
  test('right password goes home and shows the rating', async ({ page, sb }) => {
    sb.loginOk = true;
    await page.goto('/auth.html');
    await page.locator('#goSignin').click();
    await page.locator('#email').fill('player@example.com');
    await page.locator('#pass').fill('Correct-horse-9');
    await page.locator('#submit').click();
    await expect(page).toHaveURL(/home\.html/);
    await expect(page.locator('#rateV')).toHaveText('1500');
  });
  test('a bad email is caught before anything is sent', async ({ page, sb }) => {
    await page.goto('/auth.html?mode=signin');
    await page.locator('#email').fill('not-an-email');
    await page.locator('#pass').fill('x');
    await page.locator('#submit').click();
    await expect(page.locator('#toast')).toContainText('doesn’t look right');
    expect(sb.calls.filter(c => c.path.includes('/token')).length).toBe(0);
  });
  test('password reset links back to this site only', async ({ page, sb }) => {
    await page.goto('/auth.html?mode=signin');
    await page.locator('#email').fill('player@example.com');
    await page.locator('#forgot').click();
    await expect.poll(() => sb.calls.find(c => c.path.endsWith('/recover'))).toBeTruthy();
    const c = sb.calls.find(c => c.path.endsWith('/recover'));
    expect(new URL(c.query.redirect_to).origin).toBe(new URL(page.url()).origin);
  });
  test('signed-in visitors skip the sign-in page', async ({ page }) => {
    await page.signIn();
    await page.goto('/auth.html');
    await expect(page).toHaveURL(/home\.html/);
  });
});

test.describe('home and play', () => {
  test('a first visit to Home goes to the welcome page', async ({ page }) => {
    await page.goto('/home.html'); await expect(page).toHaveURL(/auth\.html/);
  });
  test('each game shows its own rating on home, people can be played in both, and the choice is remembered', async ({ page, sb }) => {
    sb.profile.rating = 1634; sb.bgRating.rating = 1488;
    await page.signIn();
    await page.goto('/home.html');
    await expect(page.locator('#rateV')).toHaveText('1634');
    await page.locator('.gseg button[data-g="bg"]').click();
    await expect(page.locator('#rateV')).toHaveText('1488');
    await expect(page.locator('#friendTile')).toHaveAttribute('href', 'online.html?go=friend&game=bg'); await expect(page.locator('#rankedTile')).toHaveAttribute('href', 'online.html?go=quick&game=bg');
    await page.reload();
    await expect(page.locator('.gseg button[data-g="bg"]')).toHaveClass(/on/);
  });
  test('one-tap levels on home open the right game', async ({ page }) => {
    await page.signIn();
    await page.goto('/home.html');
    await page.locator('#qp a').nth(2).click();
    await expect(page).toHaveURL(/game\.html\?lvl=hard&to=1/);
  });
  test('Play screen: six computer games, says they are practice, people need an account', async ({ page }) => {
    await page.goto('/play.html');
    await expect(page.locator('#cpu a')).toHaveCount(6);
    await expect(page.locator('.note').first()).toContainText('practice');
    await expect(page.locator('#rankedD')).toHaveText('sign in first');
    await page.locator('#cpu a').nth(4).click();
    await expect(page).toHaveURL(/game\.html\?lvl=medium&to=5/);
  });
  test('recent games: an engine game shows no rating change; an online one shows its change', async ({ page, sb }) => {
    sb.games = [{ result: 'win', is_mars: true, rating_delta: 0, opponent: 'Narde Engine v20 (hard)', game_type: 'narde', created_at: new Date().toISOString() },
      { result: 'loss', is_mars: false, rating_delta: -14, opponent: 'Aram', game_type: 'narde', created_at: new Date(Date.now() - 6e4).toISOString() }];
    await page.signIn();
    await page.goto('/home.html');
    await expect(page.locator('#recent .gr')).toHaveCount(2);
    await expect(page.locator('#recent .gr').first()).toContainText('mars');
    await expect(page.locator('#recent .gr').first().locator('.dl')).toHaveText('');
    await expect(page.locator('#recent .gr').nth(1).locator('.dl')).toHaveText('-14');
  });
});

test.describe('profile', () => {
  test('a username or country with HTML in it is shown as text, never run', async ({ page, sb, errors }) => {
    sb.profile.username = XSS; sb.profile.country = '<b>AM</b>';
    sb.games = [{ result: 'loss', is_mars: false, rating_delta: -9, opponent: '<img src=y onerror="window.__xss=2">', created_at: new Date().toISOString() }];
    await page.signIn();
    await page.goto('/profile.html');
    await expect(page.locator('.name')).toContainText('<img');
    await expect(page.locator('#glist')).toContainText('<img');
    await page.waitForTimeout(500);
    expect(await page.evaluate(() => window.__xss)).toBeUndefined();
    expect(await page.locator('.name img, #glist img, .name b').count()).toBe(0);
  });
  test('history, win rate and backgammon rating', async ({ page, sb }) => {
    sb.profile.games = 4; sb.profile.wins = 3;
    sb.games = [{ result: 'win', is_mars: false, rating_delta: 11, created_at: new Date().toISOString() },
      { result: 'loss', is_mars: true, rating_delta: -15, game_type: 'backgammon', created_at: new Date(Date.now() - 86400e3).toISOString() }];
    await page.signIn();
    await page.goto('/profile.html');
    await expect(page.locator('.stats .stat .v').nth(1)).toHaveText('75%');
    await expect(page.locator('#bgRating b')).toHaveText('1500');
    await expect(page.locator('#glist .grow')).toHaveCount(2);
    await expect(page.locator('#glist .grow').nth(1)).toContainText('Gammon');
  });
  test('sign out clears the session and returns to sign-in', async ({ page, sb }) => {
    await page.signIn();
    await page.goto('/profile.html');
    await page.evaluate(() => sessionStorage.setItem('qa_signed_out', '1'));
    await page.locator('#signout').click();
    await expect(page).toHaveURL(/auth\.html/);
    expect(await page.evaluate(k => localStorage.getItem(k), 'sb-seisnfpeyptawraxagvb-auth-token')).toBeNull();
  });
});

test.describe('learn', () => {
  for (const g of ['narde', 'bg']) {
    test(`${g}: every lesson listed and open; a lesson opens and its first step shows a board`, async ({ page, errors }) => {
      await page.goto('/learn.html?game=' + g);
      await expect(page.locator('#lessonList .lesson')).toHaveCount(g === 'bg' ? 7 : 8);
      await expect(page.locator('#lessonList .lesson.locked')).toHaveCount(0);
      await page.locator('#lessonList .lesson').first().click();
      await expect(page.locator('#lessonView')).toBeVisible();
      expect(await page.locator('#lessonView .chk').count()).toBeGreaterThan(0);
      expect(errors).toEqual([]);
    });
  }
});

test.describe('online', () => {
  const MATCH = { id: 'm1', invite_code: 'ABC123', is_rated: false, status: 'active', creator_id: 'u2', white_id: 'u1', black_id: 'u2',
    board: { off: { '1': 0, '-1': 0 }, pts: [0,0,0,0,0,0,0,0,0,0,0,-15,0,0,0,0,0,0,0,0,0,0,0,15] }, turn: 1, dice: [5, 3],
    has_moved: { '1': false, '-1': false }, winner: null, mars: false, open_roll: null };
  test('signed out: ranked asks to sign in, a friend game asks only for a name', async ({ page }) => {
    await page.goto('/online.html?go=quick'); await expect(page.locator('#authGate')).toBeVisible();
    await page.goto('/online.html?go=friend'); await expect(page.locator('#guestGate')).toBeVisible();
  });
  test('play a friend: shows the invite code from the server', async ({ page, sb }) => {
    sb.fn = action => action === 'create_invite' ? { json: { code: 'Q7K2PZ', match: Object.assign({}, MATCH, { status: 'waiting', black_id: null }) } } : { json: {} };
    await page.signIn();
    await page.goto('/online.html?go=friend');
    await expect(page.locator('#inviteCode')).toHaveText('Q7K2PZ');
  });
  test('join by code: board shows, a tapped move is sent as a legal board, opponent name is text', async ({ page, sb }) => {
    sb.fn = (action, body) => {
      if (action === 'join_invite') return { json: { match: MATCH } };
      if (action === 'move') return { json: { match: Object.assign({}, MATCH, { turn: -1, dice: null, board: body.board }) } };
      return { json: {} };
    };
    sb.profile.username = XSS;
    await page.signIn();
    await page.goto('/online.html?join=abc123');
    await expect(page.locator('#game')).toBeVisible();
    const join = sb.calls.find(c => c.path === '/functions/v1/game' && c.body.action === 'join_invite');
    expect(join.body.code).toBe('ABC123');
    expect(join.auth).toMatch(/^Bearer /);
    await expect(page.locator('#oppName')).toContainText('<img');
    for (let i = 0; i < 2 && !sb.calls.some(c => c.body && c.body.action === 'move'); i++) {
      await page.locator('.chk.glow').first().click({ force: true });
      await page.locator('.pt:has(.marker)').first().click({ force: true });
      await page.waitForTimeout(300);
      if (await page.evaluate(() => !!G.pend)) break;   // the whole roll is played: the turn sends itself a moment later
    }
    await expect.poll(() => sb.calls.some(c => c.body && c.body.action === 'move')).toBe(true);
    const move = sb.calls.find(c => c.body && c.body.action === 'move');
    const legal = await page.evaluate(m => generate({ pts: m.board.pts, off: { 1: 0, '-1': 0 } }, 1, [5, 3], 1).map(t => t.board.pts.join(',')), MATCH);
    expect(legal).toContain(move.body.board.pts.join(','));
    expect(await page.evaluate(() => window.__xss)).toBeUndefined();
  });
});

for (const p of PAGES) {
  test(`layout: ${p} fits the screen with no sideways scrolling and no errors`, async ({ page, errors }) => {
    if (p.startsWith('profile')) await page.signIn();
    await page.goto('/' + p);
    await page.waitForTimeout(1200);
    const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(over).toBeLessThanOrEqual(1);
    expect(realErrors(errors)).toEqual([]);
  });
}
