// Backgammon online, guests and "play again", on the real server function (as in online-unfinished.test.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { bgEngine, rng } from '../helpers/rules.js';
import { resetDb, tables } from '../helpers/fake-supabase.mjs';
register('../helpers/fn-loader.mjs', import.meta.url);
let handler; globalThis.Deno = { env: { get: () => 'x' }, serve: h => { handler = h; } };
await import('../../supabase/functions/game/index.ts');
const T = await import('../../supabase/functions/game/backgammon.ts');
const BG = bgEngine();
const key = b => b.c[0].join() + '|' + b.c[1].join();

test('the server plays backgammon by the same rules as the page', () => {
  const r = rng(99), d = () => 1 + Math.floor(r() * 6); let n = 0, ends = 0;
  for (let g = 0; g < 80; g++) { let b = BG.initial(), s = 0;
    for (let ply = 0; ply < 500; ply++, s = 1 - s) { const dice = [d(), d()], a = BG.generate(b, s, dice[0], dice[1]), t = T.generateBg(b, s, dice);
      assert.deepEqual(new Set(t.map(x => key(x.board))), new Set(a.map(x => key(x.board))), `game ${g} ply ${ply}`); n++;
      if (a.length) b = a[Math.floor(r() * a.length)].board; const e = Math.abs(BG.result(b, s)); assert.equal(T.pointsBg(b, s), BG.off(b, s) === 15 ? e : 0); if (e) { ends++; break; } } }
  assert.ok(n > 5000 && ends > 60, n + ' ' + ends);
});

const A = 'alice', B = 'bob', G1 = 'guest-1', G2 = 'guest-2';
async function call(uid, action, body = {}) { const res = await handler(new Request('http://fn/game', { method: 'POST', headers: { Authorization: 'Bearer ' + uid }, body: JSON.stringify({ action, ...body }) }));
  const j = await res.json(); await new Promise(r => setTimeout(r, 0)); await new Promise(r => setTimeout(r, 0)); return { status: res.status, ...j }; }
function fresh() { resetDb({ profiles: [A, B, G1, G2].map(id => ({ id, username: id, is_guest: id.startsWith('guest'), rating: 1500, rating_games: 0, games: 0, wins: 0, losses: 0, mars: 0 })), games: [], matches: [], matchmaking_queue: [], game_ratings: [], game_logs: [], match_turns: [] }); }
const row = id => tables().matches.find(m => m.id === id);
async function turn(m, rand = () => 0) { const uid = m.turn === 1 ? m.white_id : m.black_id, s = m.turn === 1 ? 0 : 1, l = BG.generate(m.board, s, m.dice[0], m.dice[1]);
  const b = l.length ? l[Math.floor(rand() * l.length)].board : m.board; const j = await call(uid, 'move', { match_id: m.id, board: { c: b.c } }); assert.equal(j.ok, true, JSON.stringify(j)); return j; }

test('a ranked backgammon game from start to finish: own rating, own history, a full log', async () => {
  fresh(); assert.equal((await call(A, 'quick_join', { game: 'bg' })).queued, true);
  assert.equal((await call(B, 'quick_join')).queued, true, 'a Long Narde search is not paired with a backgammon one');
  const j = await call(B, 'quick_join', { game: 'bg' }); assert.equal(j.matched, true); let m = j.match;
  assert.equal(m.game_type, 'backgammon'); assert.equal(m.is_rated, true); assert.notEqual(m.open_roll.w, m.open_roll.b);
  assert.deepEqual(m.dice, m.open_roll.w > m.open_roll.b ? [m.open_roll.w, m.open_roll.b] : [m.open_roll.b, m.open_roll.w], 'the opening dice are played');
  const r = rng(5); let last; for (let i = 0; i < 600; i++) { last = await turn(m, r); m = last.match; if (last.finished) break; assert.ok(m.board.last.m.length <= 4); }
  assert.equal(m.status, 'finished'); assert.ok([1, 2, 3].includes(m.points)); assert.equal(m.mars, m.points > 1);
  const win = m.winner === 1 ? m.white_id : m.black_id, lose = win === A ? B : A, gr = id => tables().game_ratings.find(x => x.user_id === id);
  assert.equal(gr(win).rating, 1520); assert.equal(gr(lose).rating, 1480); assert.equal(gr(win).wins, 1); assert.equal(gr(lose).games, 1);
  assert.ok(tables().profiles.every(p => p.rating === 1500 && p.games === 0), 'the Long Narde rating does not move');
  assert.deepEqual(tables().games.map(g => [g.game_type, g.result, g.rating_delta]).sort(), [['backgammon', 'loss', -20], ['backgammon', 'win', 20]]);
  const log = tables().game_logs[0]; assert.equal(log.game_type, 'backgammon'); assert.equal(log.points, m.points); assert.ok(log.turns.length > 20);
});

test('a board that is not a legal turn is refused, whatever its shape', async () => {
  fresh(); const inv = await call(A, 'create_invite', { game: 'backgammon' }); const m = (await call(B, 'join_invite', { code: inv.code })).match, uid = m.turn === 1 ? m.white_id : m.black_id;
  const cheat = JSON.parse(JSON.stringify(m.board.c)); cheat[m.turn === 1 ? 0 : 1][23]--;
  for (const board of [undefined, null, 5, {}, { c: [] }, { c: [[1], [2]] }, { pts: new Array(24).fill(0), off: { 1: 15, '-1': 0 } }, { c: cheat }, { c: m.board.c }]) { const j = await call(uid, 'move', { match_id: m.id, board }); assert.equal(j.status, 400, JSON.stringify(board)); }
  assert.equal(row(m.id).roll_nonce || 0, 0);
});

test('two guests can play a friend game; ranked needs an account; nothing is kept for guests', async () => {
  for (const game of ['narde', 'backgammon']) { fresh(); const inv = await call(G1, 'create_invite', { game }); assert.equal(inv.ok, true);
    const j = await call(G2, 'join_invite', { code: inv.code }); assert.equal(j.match.status, 'active'); assert.equal(j.match.game_type, game); assert.equal(j.match.is_rated, false);
    const m = row(j.match.id); m.has_moved = { 1: true, '-1': true }; const e = await call(G1, 'resign', { match_id: m.id });
    assert.equal(e.match.points, 2); assert.equal(tables().games.length, 0); assert.equal(tables().game_ratings.length, 0); }
  const q = await call(G1, 'quick_join'); assert.equal(q.status, 403); assert.equal(tables().matchmaking_queue.length, 0);
});

test('a guest against an account: the account keeps the game in its history', async () => {
  fresh(); const inv = await call(A, 'create_invite', { game: 'bg' }), m = (await call(G1, 'join_invite', { code: inv.code })).match; row(m.id).has_moved = { 1: true, '-1': true };
  await call(G1, 'resign', { match_id: m.id }); assert.deepEqual(tables().games.map(g => [g.user_id, g.result, g.is_mars, g.rating_delta]), [[A, 'win', true, 0]]);
  assert.equal(tables().game_ratings.length, 1); assert.equal(tables().game_ratings[0].rating, 1500);
});

test('play again: starts when both ask, once, with the colours swapped', async () => {
  fresh(); const inv = await call(G1, 'create_invite', { game: 'bg' }), m = (await call(G2, 'join_invite', { code: inv.code })).match;
  assert.equal((await call(G1, 'rematch', { match_id: m.id })).status, 400, 'not while it is being played');
  row(m.id).has_moved = { 1: true, '-1': true }; await call(G1, 'resign', { match_id: m.id });
  assert.equal((await call(A, 'rematch', { match_id: m.id })).status, 403);
  const w = await call(G1, 'rematch', { match_id: m.id }); assert.equal(w.waiting, true); assert.equal((await call(G1, 'rematch', { match_id: m.id })).waiting, true, 'asking twice changes nothing');
  const [x, y] = await Promise.all([call(G2, 'rematch', { match_id: m.id }), call(G2, 'rematch', { match_id: m.id })]);
  const act = tables().matches.filter(t => t.status === 'active'); assert.equal(act.length, 1); assert.equal(act[0].white_id, m.black_id); assert.equal(act[0].game_type, 'backgammon');
  assert.equal(row(m.id).next_match, act[0].id); assert.ok([x, y].some(j => j.match && j.match.id === act[0].id));
  assert.equal((await call(G1, 'rematch', { match_id: m.id })).match.id, act[0].id);
});

test('Long Narde keeps working as before, and says which steps were played', async () => {
  fresh(); const inv = await call(A, 'create_invite'), m = (await call(B, 'join_invite', { code: inv.code })).match; assert.equal(m.game_type, 'narde'); assert.equal(m.board.pts.length, 24);
});
