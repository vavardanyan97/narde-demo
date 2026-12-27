// Network mocks for the QA suite: the site talks to Supabase (auth, REST, RPC,
// the "game" edge function, realtime) and loads supabase-js from jsDelivr.
// Tests never touch the real database. supabase-js itself is the real library,
// served from node_modules at the exact pinned jsDelivr URL, so the page's
// integrity (SRI) hash is checked against the real file too.
import { test as base, expect } from '@playwright/test';
import fs from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const SB_JS = fs.readFileSync(require.resolve('@supabase/supabase-js/dist/umd/supabase.js'));
export const SB_HOST = 'seisnfpeyptawraxagvb.supabase.co';
export const STORAGE_KEY = 'sb-seisnfpeyptawraxagvb-auth-token';

function b64url(o) { return Buffer.from(JSON.stringify(o)).toString('base64url'); }
export function fakeSession(user) {
  const exp = Math.floor(Date.now() / 1000) + 3600 * 24;
  const jwt = b64url({ alg: 'HS256', typ: 'JWT' }) + '.' + b64url({ sub: user.id, email: user.email, role: 'authenticated', aud: 'authenticated', exp }) + '.sig';
  return { access_token: jwt, refresh_token: 'r-' + user.id, token_type: 'bearer', expires_in: 86400, expires_at: exp,
    user: { id: user.id, is_anonymous: !!user.anon, aud: 'authenticated', role: 'authenticated', email: user.email, app_metadata: { provider: 'email' }, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' } };
}

export function defaultState() {
  return {
    user: null,                       // {id, email} => signed in
    profile: { username: 'tester', rating: 1500, peak_rating: 1520, games: 3, wins: 2, losses: 1, country: 'AM' },
    bgRating: { rating: 1500, peak_rating: 1500, games: 0 },
    games: [],                        // rows of public.games for the profile/home pages
    rpc: { submit_game_result: { new_rating: 1512, delta: 12 }, submit_bg_result: { new_rating: 1510, delta: 10, rated: true }, log_engine_game: { logged: true } },
    fn: null,                         // (action, body) => {status, json} for the edge function
    calls: [],                        // every Supabase request the page made
  };
}

function json(route, status, body, extra) {
  return route.fulfill({ status, contentType: 'application/json', headers: Object.assign({ 'access-control-allow-origin': '*' }, extra || {}), body: JSON.stringify(body) });
}

async function handleSupabase(route, state) {
  const req = route.request(); const url = new URL(req.url()); const method = req.method();
  if (method === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
  let body = null; try { body = req.postDataJSON(); } catch (e) { body = req.postData(); }
  const call = { method, path: url.pathname, query: Object.fromEntries(url.searchParams), body, auth: req.headers()['authorization'] || '' };
  state.calls.push(call);
  const single = (req.headers()['accept'] || '').includes('vnd.pgrst.object');
  const p = url.pathname;
  if (p.startsWith('/auth/v1/')) {
    if (p.endsWith('/user')) return state.user ? json(route, 200, fakeSession(state.user).user) : json(route, 401, { msg: 'no user' });
    if (p.endsWith('/logout')) { return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } }); }
    if (p.endsWith('/token')) {
      if (state.loginOk && body && body.email) { state.user = { id: 'u-login', email: body.email }; return json(route, 200, fakeSession(state.user)); }
      return json(route, 400, { error: 'invalid_grant', error_description: 'Invalid login credentials', code: 'invalid_credentials', msg: 'Invalid login credentials' });
    }
    // no email: an anonymous (guest) sign-in
    if (p.endsWith('/signup') && !(body && body.email)) { if (state.noGuests) return json(route, 422, { code: 422, error_code: 'anonymous_provider_disabled', msg: 'Anonymous sign-ins are disabled' });
      state.user = { id: state.guestId || 'guest-1', email: '', anon: true, name: body && body.data && body.data.username }; state.profile = { username: state.user.name || null, is_guest: true, rating: 1500 }; return json(route, 200, fakeSession(state.user)); }
    if (p.endsWith('/signup')) return json(route, 200, { id: 'u-new', email: body && body.email, identities: [{}], user_metadata: {} });
    if (p.endsWith('/recover')) return json(route, 200, {});
    return json(route, 200, {});
  }
  if (p.startsWith('/functions/v1/game')) {
    const r = state.fn ? await state.fn(body && body.action, body, state) : { status: 500, json: { error: 'no mock' } };
    return json(route, r.status || 200, r.json);
  }
  if (p.startsWith('/rest/v1/rpc/')) {
    const name = p.split('/').pop(); const r = state.rpc[name];
    return r === undefined ? json(route, 404, { message: 'no such function' }) : json(route, 200, r);
  }
  if (p.startsWith('/rest/v1/')) {
    const table = p.split('/').pop();
    if (method !== 'GET' && method !== 'HEAD') return route.fulfill({ status: 201, headers: { 'access-control-allow-origin': '*' } });
    let rows = [];
    const id = (url.searchParams.get('id') || '').replace(/^eq\./, '');
    if (table === 'profiles' && state.people && state.people[id]) rows = [Object.assign({ id }, state.people[id])];
    else if (table === 'profiles') rows = state.profile ? [Object.assign({ id: state.user ? state.user.id : 'x' }, state.profile)] : [];
    else if (table === 'game_ratings') rows = state.bgRating && (url.searchParams.get('game_type') || '').includes('backgammon') ? [state.bgRating] : [];
    else if (table === 'games') rows = state.games;
    else if (table === 'matches') rows = state.readMatches ? await state.readMatches(id, url.searchParams) : state.matches || [];
    if (single) return rows.length ? json(route, 200, rows[0]) : json(route, 406, { code: 'PGRST116', message: 'no rows' });
    return json(route, 200, rows, { 'content-range': '0-' + Math.max(0, rows.length - 1) + '/' + rows.length });
  }
  return json(route, 404, {});
}

/** Sends a changed row to a page, the way Supabase realtime does. */
export function pushRow(state, table, row, type = 'UPDATE') {
  for (const c of state.channels || []) { const ids = c.pc.filter(x => x.table === table && (x.event === '*' || x.event === type) && (!x.filter || x.filter === x.filter.split('=')[0] + '=eq.' + row[x.filter.split('=')[0]])).map(x => x.id); if (!ids.length) continue;
    const payload = { ids, data: { schema: 'public', table, type, commit_timestamp: new Date().toISOString(), columns: [], record: row, old_record: {}, errors: null } };
    state.ws.send(JSON.stringify(c.arr ? [c.joinRef, null, c.topic, 'postgres_changes', payload] : { join_ref: c.joinRef, ref: null, topic: c.topic, event: 'postgres_changes', payload })); }
}

/** A message one page sent to the other, the way Supabase broadcast does. */
export function pushBroadcast(state, topic, event, payload) { const cs = (state.channels || []).filter(c => c.topic === topic), c = cs[cs.length - 1]; if (c && state.ws) state.ws.send(JSON.stringify(c.arr ? [c.joinRef, null, topic, 'broadcast', { type: 'broadcast', event, payload }] : { join_ref: c.joinRef, ref: null, topic, event: 'broadcast', payload: { type: 'broadcast', event, payload } })); }

/** Everything one browser page needs; two-player tests call it for a second page. */
export async function mockPage(page, sb, errors = []) {
    page.on('pageerror', e => errors.push('pageerror: ' + e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
    await page.route(/cdn\.jsdelivr\.net\/npm\/@supabase\/supabase-js/, r => r.fulfill({ status: 200, contentType: 'application/javascript', headers: { 'access-control-allow-origin': '*' }, body: SB_JS }));
    await page.route(/fonts\.(googleapis|gstatic)\.com/, r => r.fulfill({ status: 200, contentType: 'text/css', headers: { 'access-control-allow-origin': '*' }, body: '' }));
    await page.route(/raw\.githubusercontent\.com/, r => r.fulfill({ status: 404, body: '' }));
    await page.route(u => u.hostname === SB_HOST && u.protocol.startsWith('http'), r => handleSupabase(r, sb));
    // realtime: accept every channel join; tests can push postgres_changes through sb.pushRealtime
    await page.routeWebSocket(/supabase\.co\/realtime/, ws => {
      sb.ws = ws;
      ws.onMessage(m => {
        if (typeof m !== 'string') { const b = Buffer.from(m); if (b[0] === 3 && sb.onBroadcast) { let o = 7; const take = n => { const t = b.toString('utf8', o, o + n); o += n; return t; }; take(b[1]); take(b[2]); const topic = take(b[3]), event = take(b[4]); take(b[5]); sb.onBroadcast(topic, event, JSON.parse(b.toString('utf8', o))); } return; }
        let msg; try { msg = JSON.parse(m); } catch (e) { return; }
        const arr = Array.isArray(msg); const [joinRef, ref, topic, event, payload] = arr ? msg : [msg.join_ref, msg.ref, msg.topic, msg.event, msg.payload];
        if (event === 'phx_join' || event === 'heartbeat' || event === 'access_token' || event === 'presence') {
          const pc = (payload && payload.config && payload.config.postgres_changes || []).map((c, i) => Object.assign({ id: 1000 + i }, c));
          const reply = { status: 'ok', response: event === 'phx_join' ? { postgres_changes: pc } : {} };
          ws.send(JSON.stringify(arr ? [joinRef, ref, topic, 'phx_reply', reply] : { join_ref: joinRef, ref, topic, event: 'phx_reply', payload: reply }));
          if (event === 'phx_join') (sb.channels = sb.channels || []).push({ topic, joinRef, arr, pc });
        }
      });
    });
    page.signIn = async (user) => { sb.user = user || { id: 'u1', email: 'player@example.com' };
      await page.addInitScript(([k, v]) => { try { if (!sessionStorage.getItem('qa_signed_out')) localStorage.setItem(k, v); } catch (e) {} }, [STORAGE_KEY, JSON.stringify(fakeSession(sb.user))]); };
}

export const test = base.extend({
  sb: async ({}, use) => { await use(defaultState()); },
  errors: async ({}, use) => { await use([]); },
  page: async ({ page, sb, errors }, use) => { await mockPage(page, sb, errors); await use(page); },
});
export { expect };

// Errors the page may log that are not bugs of the site (the realtime socket
// mock is minimal; fonts are stubbed).
export function realErrors(errors) {
  return errors.filter(e => !/realtime|websocket|WebSocket|favicon/i.test(e));
}
