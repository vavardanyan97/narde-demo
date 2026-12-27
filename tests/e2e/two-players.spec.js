// Two browser pages play each other through the real game function: friend games by link without an
// account, in both games, to the end, and then again. Also ranked backgammon.
import { test, expect, mockPage, defaultState, pushRow, pushBroadcast } from '../helpers/mock.js';
import { spawn } from 'node:child_process'; import { fileURLToPath } from 'node:url'; import path from 'node:path';
const DIR = path.dirname(fileURLToPath(import.meta.url));
let proc, base;
test.beforeAll(async ({}, info) => { const PORT = 4300 + info.workerIndex; base = 'http://127.0.0.1:' + PORT;
  proc = spawn(process.execPath, ['--no-warnings', '--experimental-strip-types', path.join(DIR, '../helpers/game-server.mjs')], { env: { ...process.env, PORT } }); proc.stderr.on('data', d => console.log(String(d)));
  await new Promise((ok, no) => { proc.stdout.on('data', ok); proc.on('exit', () => no(new Error('game server stopped'))); }); });
test.afterAll(() => { proc && proc.kill(); });
const post = async (p, b) => (await fetch(base + p, { method: 'POST', body: JSON.stringify(b || {}) })).json();
let uid = 0; const NAMES = {};
/** two pages whose servers are the same game function; every change of a match reaches both */
async function pair(browser, info, users) { const S = [], P = [], errors = [], n = ++uid, g = { casts: [] }; let rows = [];
  const spread = now => { for (const m of now) { const old = rows.find(x => x.id === m.id); if (JSON.stringify(old) === JSON.stringify(m)) continue; for (const s of S) if (s.ws) pushRow(s, 'matches', m, old ? 'UPDATE' : 'INSERT'); } rows = now; };
  for (let i = 0; i < 2; i++) { const st = defaultState(); st.guestId = `guest-${info.workerIndex}-${n}-${i}`;
    st.fn = async (action, body, s) => { const r = await post('/call', { uid: s.user.id, action, body }); setTimeout(() => spread(r.matches), 20); return r; };
    st.readMatches = async (id, q) => { const all = (await post('/list')).matches; if (id) return all.filter(m => m.id === id); const me = s_id(st), many = (q.get('status') || '').startsWith('in.'); return all.filter(m => (many ? m.status !== 'waiting' && !m.is_rated : m.status === 'active') && (m.white_id === me || m.black_id === me)); };
    st.onBroadcast = (topic, event, payload) => { g.casts.push(payload); for (const o of S) if (o !== st) pushBroadcast(o, topic, event, payload); }; st.people = NAMES;
    const c = await browser.newContext({ ...info.project.use, timezoneId: 'UTC', locale: 'en-US' }), p = await c.newPage(); await mockPage(p, st, errors); await p.addInitScript(() => localStorage.setItem('game_speed', 'fast'));
    if (users) await p.signIn({ id: users[i] + '-' + n, email: users[i] + '@x.am' }); S.push(st); P.push(p); }
  return { S, P, errors, casts: g.casts, patch: async (id, set) => spread((await post('/patch', { id, set })).matches), close: () => Promise.all(P.map(p => p.context().close())) }; }
const s_id = s => s.user && s.user.id;
const mine = p => p.evaluate(() => isMyTurn() && !passing && !rolling && G.seqs.length > 0 && !G.submitting);
/** plays the turn by tapping, first legal choice; returns false when it isn't this page's turn */
async function tapTurn(p) { if (!(await mine(p))) return false;
  for (let i = 0; i < 6; i++) { const st = await p.evaluate(() => ({ pend: !!G.pend, my: isMyTurn() && !G.submitting, over: isFinished() })); if (st.over || !st.my) return true; if (st.pend) { await p.evaluate(() => $('doneBtn').click()); return true; }
    await p.evaluate(() => { const m = nextSubs()[0]; const src = cellEls[physIndex(MYCOLOR, m.fromRel)].el; const tap = e => { const r = e.getBoundingClientRect(), o = { bubbles: true, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, pointerId: 1 }; e.dispatchEvent(new PointerEvent('pointerdown', o)); document.dispatchEvent(new PointerEvent('pointerup', o)); };
      if (G.selected === null) tap(src); if (m.kind === 'off') $('trayMe').click(); else if (G.selected !== null) tap(cellEls[physIndex(MYCOLOR, m.toRel)].el); }); }
  return true; }
const total = p => p.evaluate(() => { const b = G.board; const s = pl => b.pts.reduce((n, v) => n + Math.max(0, v * pl), 0) + offN(b, pl) + barN(b, pl); return [s(1), s(-1)]; });
const same = async P => { const k = p => p.evaluate(() => JSON.stringify([MATCH.board.pts || MATCH.board.c, MATCH.turn, MATCH.dice])); return (await k(P[0])) === (await k(P[1])); };
async function invite(P, game) {
  await P[0].goto('/home.html?guest=1'); if (game === 'bg') await P[0].locator('.gseg [data-g=bg]').click(); await P[0].locator('#friendTile').click();
  await expect(P[0].locator('#guestS')).toHaveText('No account needed.'); await P[0].locator('#guestName').fill('Aram'); await P[0].locator('#guestGo').click();
  await expect(P[0].locator('#inviteCode')).toHaveText(/^[A-Z0-9]{6}$/); const code = await P[0].locator('#inviteCode').textContent();
  await P[1].goto('/online.html?join=' + code); await expect(P[1].locator('#guestT')).toHaveText('Your friend is waiting'); await P[1].locator('#guestGo').click();
  await expect(P[1].locator('#game')).toBeVisible(); await expect(P[0].locator('#game')).toBeVisible({ timeout: 10000 }); }

for (const game of ['narde', 'bg']) test(`${game}: two friends without accounts play by link, give up, and play again`, async ({ browser }, info) => { test.setTimeout(150_000);
  const g = await pair(browser, info), { P } = g; await invite(P, game);
  for (const p of P) { await expect(p.locator('#game .gname')).toHaveText(game === 'bg' ? 'Backgammon' : 'Long Narde'); await expect(p.locator('#matchlbl')).toHaveText('Friend game'); expect(await total(p)).toEqual([15, 15]); }
  for (let t = 0, i = 0; t < 8 && i < 400; i++) { let any = false; for (const p of P) if (await tapTurn(p)) { any = true; t++; await expect.poll(() => same(P), { timeout: 8000 }).toBe(true); for (const q of P) expect(await total(q)).toEqual([15, 15]); } if (!any) await P[0].waitForTimeout(120); }
  if (process.env.SHOT) for (let i = 0; i < 2; i++) await P[i].screenshot({ path: `${process.env.SHOT}${game}-${i}-${info.project.name}.png` });
  await P[0].locator('#resignBtn').click(); await expect(P[0].locator('.nbconfirm .cx')).toHaveText(`Resigning counts as ${game === 'bg' ? 'a gammon' : 'mars'}: 2 points to your opponent.`); await P[0].locator('.nbconfirm .ok').click();
  await expect(P[0].locator('#ptsBadge')).toHaveText('−2'); await expect(P[1].locator('#ptsBadge')).toHaveText('+2'); await expect(P[1].locator('#winText')).toContainText('Your opponent resigned.');
  const first = await P[0].evaluate(() => MATCH.id); await P[1].locator('#againBtn').click(); await expect(P[1].locator('#againBtn')).toHaveText('Waiting for your friend…'); await expect(P[0].locator('#againBtn')).toHaveText('Your friend wants to play again');
  await P[0].locator('#againBtn').click(); for (const p of P) { await expect(p.locator('#overlay')).not.toHaveClass(/show/, { timeout: 10000 }); await expect.poll(() => p.evaluate(() => MATCH.status + (MATCH.id !== window.__f), first)).toBe('activetrue'); }
  expect(await P[0].evaluate(() => MATCH.id)).toBe(await P[1].evaluate(() => MATCH.id)); expect(await P[0].evaluate(() => MATCH.id)).not.toBe(first);
  expect(g.errors.filter(e => !/realtime|WebSocket/i.test(e))).toEqual([]); await g.close();
});

test('backgammon: a hit checker goes to the bar on both screens and has to come in first', async ({ browser }, info) => { test.setTimeout(90_000);
  const g = await pair(browser, info), { P } = g; for (const p of P) await p.addInitScript(() => localStorage.setItem('done_button', '1')); await invite(P, 'bg'); const m = await P[0].evaluate(() => MATCH);
  // White hits a lone black checker with an exact 3, and Black must bring it in
  const z = () => new Array(25).fill(0), w = z(), b = z(); w[23] = 2; w[7] = 13; b[23 - 4] = 1; b[5] = 14;
  await g.patch(m.id, { board: { c: [w, b], off: { 1: 0, '-1': 0 } }, turn: 1, dice: [3, 1], roll_nonce: 40, has_moved: { 1: true, '-1': true }, turn_started_at: new Date().toISOString() });
  const W = m.white_id.endsWith('-0') ? P[0] : P[1], B = W === P[0] ? P[1] : P[0]; await expect.poll(() => mine(W), { timeout: 10000 }).toBe(true); await expect.poll(() => B.evaluate(() => MATCH.roll_nonce)).toBe(40);
  await W.evaluate(() => { doChain([nextSubs().find(s => s.die === 3 && s.hit)]); }); await expect(W.locator('#barTop .barchk.b')).toHaveCount(1);
  await W.locator('#undoBtn').click(); await expect(W.locator('#barTop .barchk')).toHaveCount(0); await W.evaluate(() => { doChain([nextSubs().find(s => s.die === 3 && s.hit)]); doChain([nextSubs()[0]]); }); await W.locator('#doneBtn').click();
  await expect.poll(() => B.evaluate(() => MATCH.roll_nonce)).toBe(41); await expect(B.locator('#barBot .barchk.b')).toHaveCount(1); await expect.poll(() => mine(B), { timeout: 10000 }).toBe(true);
  expect(await B.evaluate(() => nextSubs().every(s => s.fromRel === 25))).toBe(true); await expect(B.locator('#barBot .barchk.glow')).toHaveCount(1);
  await B.locator('#barBot').click(); await expect(B.locator('.marker').first()).toBeAttached(); const to = await B.evaluate(() => { const k = Object.keys(G._destMap)[0]; return physIndex(MYCOLOR, G._destMap[k].toRel); });
  await B.locator(`.pt[data-phys="${to}"]`).click(); await expect(B.locator('#barBot .barchk')).toHaveCount(0); expect(await total(B)).toEqual([15, 15]); await g.close();
});

test('the opponent’s turn is seen as it is played: lifted, moved, taken back, finished once', async ({ browser }, info) => { test.setTimeout(90_000);
  const g = await pair(browser, info), { P } = g; for (const p of P) await p.addInitScript(() => localStorage.setItem('done_button', '1')); await invite(P, 'narde'); const m = await P[0].evaluate(() => MATCH);
  const pts = new Array(24).fill(0); pts[23] = 10; pts[17] = 5; pts[11] = -15;
  await g.patch(m.id, { board: { pts, off: { 1: 0, '-1': 0 } }, turn: 1, dice: [3, 1], roll_nonce: 40, has_moved: { 1: true, '-1': true }, turn_started_at: new Date().toISOString() });
  const W = m.white_id.endsWith('-0') ? P[0] : P[1], B = W === P[0] ? P[1] : P[0], at = p => p.evaluate(() => G.board.pts.slice()); await expect.poll(() => mine(W), { timeout: 10000 }).toBe(true); await expect.poll(() => B.evaluate(() => MATCH.roll_nonce === 40 && !rolling)).toBe(true);
  await W.evaluate(() => { G.selected = 18; render(); }); await expect(B.locator('.pt[data-phys="17"] .chk.sel')).toHaveCount(1);
  await W.evaluate(() => { doChain([nextSubs().find(s => s.die === 3 && s.fromRel === 18)]); }); await expect.poll(async () => (await at(B))[14]).toBe(1); expect(await at(B)).toEqual(await at(W)); await expect(B.locator('#dicebox .die.used')).toHaveCount(1); await expect(B.locator('.chk.sel')).toHaveCount(0); await expect(B.locator('.chk.glow')).toHaveCount(0);
  if (process.env.SHOT) await B.screenshot({ path: `${process.env.SHOT}live-${info.project.name}.png` });
  await W.locator('#undoBtn').click(); await expect.poll(() => at(B)).toEqual(pts); await expect(B.locator('#dicebox .die.used')).toHaveCount(0);
  // steps that are not legal, for another roll, or nonsense change nothing
  const bad = await B.evaluate(() => { const b = G.board.pts.join(); [{ n: 40, s: null, p: [[18, 12, 6, 'move']] }, { n: 39, s: null, p: [[18, 15, 3, 'move']] }, { n: 40, p: 'x' }, null, { n: 40, s: 99, p: [null] }].forEach(onLive); return b === G.board.pts.join(); }); expect(bad).toBe(true);
  await W.evaluate(() => { doChain([nextSubs().find(s => s.die === 1 && s.fromRel === 24)]); doChain([nextSubs().find(s => s.die === 3 && s.fromRel === 18)]); }); await expect.poll(() => B.evaluate(() => LIVE.length)).toBe(2);
  await B.evaluate(() => { window.__again = 0; const f = NB.fx.play; NB.fx.play = (mv, o) => { if (mv.length) window.__again++; return f(mv, o); }; }); await W.locator('#doneBtn').click();
  await expect.poll(() => B.evaluate(() => MATCH.roll_nonce)).toBe(41); await expect.poll(() => mine(B), { timeout: 10000 }).toBe(true); expect(await B.evaluate(() => window.__again)).toBe(0); expect(await B.evaluate(() => LASTOPP.length)).toBe(2); expect(await at(B)).toEqual(await at(W));
  expect(g.errors.filter(e => !/realtime|WebSocket/i.test(e))).toEqual([]); await g.close();
});

test('a rematch finds a friend who went Home; the one who asked is told they left', async ({ browser }, info) => { test.setTimeout(90_000);
  const g = await pair(browser, info), { P } = g; await invite(P, 'narde'); const m = await P[0].evaluate(() => MATCH); await g.patch(m.id, { has_moved: { 1: true, '-1': true } });
  await P[0].locator('#resignBtn').click(); await P[0].locator('.nbconfirm .ok').click(); for (const p of P) await expect(p.locator('#againBtn')).toBeVisible();
  NAMES[await P[0].evaluate(() => ME.id)] = { username: 'Aram', is_guest: true };
  await P[1].locator('#resHome').click(); await expect(P[1].locator('#friendTile')).toBeVisible(); await expect(P[1].locator('.againcard')).toHaveCount(0);
  await P[0].locator('#againBtn').click(); await expect(P[1].locator('.againcard')).toContainText('Your friend wants to play again', { timeout: 10000 }); await expect(P[1].locator('.againcard b')).toHaveText('Aram');
  await expect(P[0].locator('#againNote')).toBeVisible({ timeout: 6000 }); await expect(P[0].locator('#againLink')).toHaveText('Send the link');
  if (process.env.SHOT) for (let i = 0; i < 2; i++) await P[i].screenshot({ path: `${process.env.SHOT}rematch-${i}-${info.project.name}.png` });
  await P[1].locator('.againcard .go').click(); for (const p of P) { await expect(p.locator('#game')).toBeVisible({ timeout: 10000 }); await expect.poll(() => p.evaluate(() => MATCH && MATCH.status)).toBe('active'); } expect(await P[0].evaluate(() => MATCH.id)).toBe(await P[1].evaluate(() => MATCH.id)); expect(await P[0].evaluate(() => MATCH.id)).not.toBe(m.id); await expect(P[0].locator('#overlay')).not.toHaveClass(/show/);
  await g.close();
});
test('whoever asked and went Home hears that the new game has started; the card can be closed', async ({ browser }, info) => { test.setTimeout(90_000);
  const g = await pair(browser, info), { P } = g; await invite(P, 'bg'); const m = await P[0].evaluate(() => MATCH); await g.patch(m.id, { has_moved: { 1: true, '-1': true } });
  await P[0].locator('#resignBtn').click(); await P[0].locator('.nbconfirm .ok').click(); await P[0].locator('#againBtn').click(); await expect(P[1].locator('#againBtn')).toHaveText('Your friend wants to play again'); await expect(P[1].locator('#againBtn')).toHaveClass(/wants/);
  await P[0].locator('#resHome').click(); await expect(P[0].locator('#friendTile')).toBeVisible(); await P[0].waitForTimeout(800); await expect(P[0].locator('.againcard')).toHaveCount(0);
  await P[1].locator('#againBtn').click(); await expect(P[0].locator('.againcard')).toContainText('Your friend joined', { timeout: 10000 }); await P[0].locator('.againcard .x').click(); await expect(P[0].locator('.againcard')).toHaveCount(0); await g.close();
});

test('ranked backgammon: found by both, played to the last checker, own rating', async ({ browser }, info) => { test.setTimeout(120_000);
  const g = await pair(browser, info, ['ani', 'ben']), { P } = g; for (const p of P) await p.goto('/online.html?go=quick&game=bg'); await P[0].evaluate(() => 0);
  for (const p of P) await expect(p.locator('#game')).toBeVisible({ timeout: 25000 }); await expect(P[0].locator('#matchlbl')).toHaveText('Ranked game'); const m = await P[0].evaluate(() => MATCH);
  const z = () => new Array(25).fill(0), w = z(), b = z(); w[0] = 1; b[22] = 1; b[0] = 14;   // White has one left, Black has one far back and none off
  await g.patch(m.id, { board: { c: [w, b], off: { 1: 14, '-1': 0 } }, turn: 1, dice: [2, 1], roll_nonce: 70, has_moved: { 1: true, '-1': true }, turn_started_at: new Date().toISOString() });
  const W = m.white_id.startsWith('ani') ? P[0] : P[1], B = W === P[0] ? P[1] : P[0]; for (const p of P) await expect.poll(() => p.evaluate(() => MATCH.roll_nonce)).toBe(70); await expect.poll(() => tapTurn(W), { timeout: 10000 }).toBe(true);   // again if the dice were just being rolled
  await expect(W.locator('#winTitle')).toHaveText('Backgammon!'); await expect(W.locator('#ptsBadge')).toHaveText('+3'); await expect(B.locator('#winTitle')).toHaveText('Backgammon. You lost'); await expect(B.locator('#winText')).toContainText('3 points to your opponent.'); await expect(W.locator('#againBtn')).toBeHidden(); await g.close();
});

test('if guests are switched off, a friend link still leads to signing in', async ({ page, sb }) => { sb.noGuests = true; await page.goto('/online.html?join=ABC123'); await page.locator('#guestGo').click(); await expect(page.locator('#authGate')).toBeVisible(); await expect(page.getByText('Something went wrong')).toHaveCount(0); });
test('a guest is not an account: Home asks to sign in, ranked asks to sign in', async ({ page, sb }) => { sb.fn = () => ({ json: { ok: true, match: { id: 'm1', status: 'waiting' }, code: 'ABCDEF' } });
  await page.goto('/online.html?go=friend'); await page.locator('#guestGo').click(); await expect(page.locator('#inviteCode')).toHaveText('ABCDEF'); await page.goto('/home.html'); await expect(page.locator('#signinBtn')).toBeVisible(); await expect(page.locator('#rateChip')).toBeHidden();
  await page.goto('/online.html?go=quick'); await expect(page.locator('#authGate')).toBeVisible(); await page.goto('/auth.html?mode=signin'); await expect(page.locator('#email')).toBeVisible(); });
