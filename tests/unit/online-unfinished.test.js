// The online "game" edge function (supabase/functions/game/index.ts), run in
// Node against an in-memory database: the move clock, losing on time, calling a
// game off before the first move, resigning, and closing games, invites and
// searches that were left behind.
import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { pageRules, boardKey } from '../helpers/rules.js';
import { resetDb, tables } from '../helpers/fake-supabase.mjs';

register('../helpers/fn-loader.mjs', import.meta.url);

// a clock the tests move by hand
const RealDate = Date;
let T = RealDate.parse('2026-12-24T10:00:00Z');
globalThis.Date = class extends RealDate { constructor(...a) { if (a.length) super(...a); else super(T); } static now() { return T; } };
const tick = ms => { T += ms; };

let handler;
globalThis.Deno = { env: { get: () => 'x' }, serve: h => { handler = h; } };
await import('../../supabase/functions/game/index.ts');
const clock = await import('../../supabase/functions/game/clock.ts');
const R = pageRules('online.html');

const A = 'alice', B = 'bob', C = 'carol';
async function call(uid, action, body = {}) {
  const res = await handler(new Request('http://fn/game', { method: 'POST', headers: { Authorization: 'Bearer ' + uid }, body: JSON.stringify({ action, ...body }) }));
  const j = await res.json();
  await new Promise(r => setTimeout(r, 0)); await new Promise(r => setTimeout(r, 0));   // let the background sweep finish
  return { status: res.status, ...j };
}
function fresh(extra = {}) {
  T = RealDate.parse('2026-12-24T10:00:00Z');
  resetDb({ profiles: [A, B, C].map(id => ({ id, username: id, rating: 1500, rating_games: 0, games: 0, wins: 0, losses: 0, mars: 0 })),
    games: [], matches: [], matchmaking_queue: [], ...extra });
}
const match = id => tables().matches.find(m => m.id === id);
const prof = id => tables().profiles.find(p => p.id === id);
async function ranked() {
  await call(A, 'quick_join'); const j = await call(B, 'quick_join');
  assert.equal(j.matched, true); return j.match;
}
// play the side to move's first legal turn
async function playTurn(m) {
  const uid = m.turn === 1 ? m.white_id : m.black_id;
  const bd = R.mkBoard(m.board.pts, m.board.off['1'], m.board.off['-1']);
  const hm = { 1: !!m.has_moved['1'], '-1': !!m.has_moved['-1'] };
  const legal = R.generate(bd, m.turn, m.dice, R.headLimitFor(hm, m.turn, m.dice));
  const b = legal.length ? legal[0].board : bd;
  const j = await call(uid, 'move', { match_id: m.id, board: { pts: b.pts, off: { '1': b.off[1], '-1': b.off[-1] } } });
  assert.equal(j.ok, true, JSON.stringify(j)); return j.match;
}

test('a ranked game starts with 12 s a move and a 2 minute bank each; a friend game with 30 s and 5 min', async () => {
  fresh();
  const m = await ranked();
  assert.equal(m.move_ms, 12000); assert.deepEqual(m.bank, { '1': 120000, '-1': 120000 });
  assert.equal(m.turn_started_at, new RealDate(T).toISOString());
  fresh();
  const i2 = await call(C, 'create_invite'); const j = await call(A, 'join_invite', { code: i2.code });
  assert.equal(j.match.move_ms, 30000); assert.deepEqual(j.match.bank, { '1': 300000, '-1': 300000 });
  assert.ok(j.now, 'answers carry the server time');
});

test('time over the move allowance comes out of the bank', async () => {
  fresh();
  let m = await ranked();
  const mover = String(m.turn);
  tick(20_000);                                   // 8 s over the 12 s allowance
  m = await playTurn(m);
  assert.equal(m.bank[mover], 112000);
  tick(10_000);                                   // inside the allowance: the bank is untouched
  const other = String(m.turn);
  m = await playTurn(m);
  assert.equal(m.bank[other], 120000);
});

test('running out of time before your first move calls the game off: no winner, no rating change', async () => {
  fresh();
  const m = await ranked();
  const waiter = m.turn === 1 ? m.black_id : m.white_id;
  tick(12_000 + 120_000);                         // allowance + bank, still inside the grace
  let j = await call(waiter, 'claim_timeout', { match_id: m.id });
  assert.equal(j.status, 409);
  tick(6_000);
  j = await call(waiter, 'claim_timeout', { match_id: m.id });
  assert.equal(j.match.status, 'aborted'); assert.equal(j.match.end_reason, 'no_first_move'); assert.equal(j.match.winner, null);
  assert.equal(tables().games.length, 0);
  assert.equal(prof(A).rating, 1500); assert.equal(prof(B).rating, 1500); assert.equal(prof(A).games, 0);
});

test('running out of time after moving loses on time, and ranked ratings move', async () => {
  fresh();
  let m = await ranked();
  m = await playTurn(m); m = await playTurn(m);    // both have moved
  const loserColor = m.turn, loser = loserColor === 1 ? m.white_id : m.black_id, winner = loser === A ? B : A;
  tick(12_000 + 120_000 + 5_001);
  const j = await call(winner, 'claim_timeout', { match_id: m.id });
  assert.equal(j.match.status, 'finished'); assert.equal(j.match.end_reason, 'timeout'); assert.equal(j.match.winner, -loserColor);
  assert.ok(prof(winner).rating > 1500); assert.ok(prof(loser).rating < 1500);
  assert.deepEqual(tables().games.map(g => [g.user_id, g.result, g.end_reason]).sort(), [[loser, 'loss', 'timeout'], [winner, 'win', 'timeout']].sort());
});

test('a move sent after the time ran out loses on time instead of being played', async () => {
  fresh();
  let m = await ranked();
  m = await playTurn(m); m = await playTurn(m);
  tick(12_000 + 120_000 + 6_000);
  const uid = m.turn === 1 ? m.white_id : m.black_id;
  const j = await call(uid, 'move', { match_id: m.id, board: m.board });
  assert.equal(j.finished, true); assert.equal(j.match.end_reason, 'timeout'); assert.equal(j.match.winner, -m.turn);
});

test('a game nobody comes back to is closed by the next request from anyone', async () => {
  fresh();
  let m = await ranked();
  m = await playTurn(m); m = await playTurn(m);
  tick(10 * 60_000);
  await call(C, 'cancel_queue');                  // an unrelated player's request
  assert.equal(match(m.id).status, 'finished'); assert.equal(match(m.id).end_reason, 'timeout');
  assert.equal(tables().games.length, 2);
});

test('both players claiming at once scores the game once', async () => {
  fresh();
  let m = await ranked();
  m = await playTurn(m); m = await playTurn(m);
  tick(4 * 60_000);
  await Promise.all([call(A, 'claim_timeout', { match_id: m.id }), call(B, 'claim_timeout', { match_id: m.id })]);
  assert.equal(tables().games.length, 2);
  assert.equal(prof(A).rating_games + prof(B).rating_games, 2);
});

test('resigning before your first move calls the game off; after it, it is always mars', async () => {
  fresh();
  let m = await ranked();
  const first = m.turn === 1 ? m.white_id : m.black_id;
  let j = await call(first, 'resign', { match_id: m.id });
  assert.equal(j.match.status, 'aborted'); assert.equal(tables().games.length, 0);

  fresh();
  m = await ranked(); m = await playTurn(m); m = await playTurn(m);
  const quitter = m.turn === 1 ? m.white_id : m.black_id, qc = m.turn;
  match(m.id).board.off = { [String(qc)]: 0, [String(-qc)]: 3 };
  j = await call(quitter, 'resign', { match_id: m.id });
  assert.equal(j.match.end_reason, 'resign'); assert.equal(j.match.winner, -qc); assert.equal(j.match.mars, true);

  fresh();
  m = await ranked(); m = await playTurn(m); m = await playTurn(m);
  const q2 = m.turn === 1 ? m.white_id : m.black_id;
  match(m.id).board.off = { [String(m.turn)]: 5, [String(-m.turn)]: 0 };
  j = await call(q2, 'resign', { match_id: m.id });
  assert.equal(j.match.mars, true);
});

test('you cannot start a second online game while one is going: you are taken back to it', async () => {
  fresh();
  const m = await ranked();
  const again = await call(A, 'quick_join');
  assert.equal(again.resumed, true); assert.equal(again.match.id, m.id);
  const inv = await call(A, 'create_invite');
  assert.equal(inv.resumed, true); assert.equal(inv.match.id, m.id);
  assert.equal(tables().matches.length, 1);
});

test('the search only pairs players whose search page is still open', async () => {
  fresh();
  await call(A, 'quick_join');                     // Alice searches, then closes the page
  tick(60_000);
  const j = await call(B, 'quick_join');
  assert.equal(j.matched, false);
  assert.deepEqual(tables().matchmaking_queue.map(q => q.user_id), [B]);
  // while the page is open it refreshes its place every 15 s and stays matchable
  tick(15_000); await call(B, 'quick_join'); tick(15_000); await call(B, 'quick_join'); tick(15_000);
  const k = await call(C, 'quick_join');
  assert.equal(k.matched, true);
});

test('invites: one open at a time, can be cancelled, and expire after a day', async () => {
  fresh();
  const i1 = await call(C, 'create_invite');
  const i2 = await call(C, 'create_invite');
  assert.equal(match(i1.match.id).status, 'expired');
  await call(C, 'cancel_invite');
  assert.equal(match(i2.match.id).status, 'expired');
  assert.equal((await call(A, 'join_invite', { code: i2.code })).status, 404);
  const i3 = await call(C, 'create_invite');
  tick(25 * 3600_000);
  assert.equal((await call(A, 'join_invite', { code: i3.code })).status, 404);
  assert.equal(match(i3.match.id).status, 'expired');
});

test('games left open from before the clock are called off after a day, without touching ratings', async () => {
  fresh({ matches: [{ id: 'old', status: 'active', is_rated: true, white_id: A, black_id: B, turn: 1, board: { pts: [], off: { '1': 0, '-1': 0 } },
    has_moved: { '1': true, '-1': true }, updated_at: '2026-07-17T08:19:36Z', created_at: '2026-07-16T10:46:54Z' }] });
  await call(C, 'cancel_queue');
  assert.equal(match('old').status, 'aborted'); assert.equal(match('old').end_reason, 'abandoned');
  assert.equal(prof(A).rating, 1500); assert.equal(tables().games.length, 0);
});

test('a game from before the clock that is still being played gets a clock from its next move', async () => {
  const pts = new Array(24).fill(0); pts[R.physIndex(1, 24)] = 15; pts[R.physIndex(-1, 24)] = -15;
  fresh({ matches: [{ id: 'mid', status: 'active', is_rated: false, white_id: A, black_id: B, turn: 1, dice: [3, 1], roll_nonce: 0,
    board: { pts, off: { '1': 0, '-1': 0 } }, has_moved: { '1': false, '-1': false }, updated_at: new RealDate(T - 60_000).toISOString() }] });
  const m = await playTurn(match('mid'));
  assert.equal(m.move_ms, 30000); assert.ok(m.turn_started_at);
});

test('clock rules on their own', () => {
  const base = { status: 'active', turn: 1, turn_started_at: '2026-12-24T10:00:00Z', move_ms: 45000, bank: { '1': 1000, '-1': 0 }, has_moved: { '1': true, '-1': true }, board: { off: { '1': 0, '-1': 2 } } };
  assert.equal(clock.deadline(base), RealDate.parse('2026-12-24T10:00:00Z') + 45000 + 1000 + clock.GRACE_MS);
  assert.deepEqual(clock.timeoutOutcome(base), { kind: 'loss', loser: 1, winner: -1, mars: true, reason: 'timeout' });
  assert.equal(clock.timeoutOutcome({ ...base, has_moved: { '1': false, '-1': true } }).kind, 'abort');
  assert.equal(clock.marsOnTimeout({ '1': 0, '-1': 0 }, 1), false);
  assert.equal(clock.deadline({ ...base, status: 'finished' }), null);
  assert.equal(clock.deadline({ ...base, turn_started_at: null }), null);
});

test('the move-by-move log marks how a game ended; a game called off leaves no log behind', async () => {
  fresh({ match_turns: [], game_logs: [] });
  let m = await ranked();
  m = await playTurn(m); m = await playTurn(m);
  tick(4 * 60_000);
  await call(A, 'claim_timeout', { match_id: m.id });
  await new Promise(r => setTimeout(r, 5));
  assert.equal(tables().game_logs.length, 1);
  assert.equal(tables().game_logs[0].meta.end_reason, 'timeout');
  assert.equal(tables().game_logs[0].resigned, false);
  assert.ok(tables().game_logs[0].turns.length >= 2);

  fresh({ match_turns: [], game_logs: [] });
  m = await ranked(); m = await playTurn(m);
  const waiter = m.turn === 1 ? m.black_id : m.white_id;   // the second player never moves
  tick(4 * 60_000);
  await call(waiter === A ? B : A, 'claim_timeout', { match_id: m.id });
  await new Promise(r => setTimeout(r, 5));
  assert.equal(match(m.id).status, 'aborted');
  assert.equal(tables().game_logs.length, 0);
  assert.equal(tables().match_turns.filter(t => t.match_id === m.id).length, 0);
});

test('the same winning move sent twice at once ends the game and moves ratings once', async () => {
  fresh({ match_turns: [], game_logs: [] });
  let m = await ranked(); m = await playTurn(m); m = await playTurn(m);
  // one checker left for the side to move, on its 1-point: any roll bears it off
  const c = m.turn, row = match(m.id), pts = new Array(24).fill(0);
  pts[R.physIndex(c, 1)] = c; pts[R.physIndex(-c, 20)] = -c * 15;
  row.board = { pts, off: { [String(c)]: 14, [String(-c)]: 0 } };
  const uid = c === 1 ? row.white_id : row.black_id;
  const after = { pts: new Array(24).fill(0), off: { [String(c)]: 15, [String(-c)]: 0 } }; after.pts[R.physIndex(-c, 20)] = -c * 15;
  const [x, y] = await Promise.all([call(uid, 'move', { match_id: m.id, board: after }), call(uid, 'move', { match_id: m.id, board: after })]);
  assert.ok([x, y].some(j => j.finished), JSON.stringify([x, y]));
  await new Promise(r => setTimeout(r, 5));
  assert.equal(match(m.id).status, 'finished'); assert.equal(match(m.id).end_reason, 'bear_off');
  assert.equal(tables().games.length, 2);
  assert.equal(prof(A).rating_games + prof(B).rating_games, 2);
  assert.equal(tables().game_logs.length, 1);
});

test('a resignation sent twice at once is scored once', async () => {
  fresh({ match_turns: [], game_logs: [] });
  let m = await ranked(); m = await playTurn(m); m = await playTurn(m);
  await Promise.all([call(A, 'resign', { match_id: m.id }), call(A, 'resign', { match_id: m.id })]);
  await new Promise(r => setTimeout(r, 5));
  assert.equal(tables().games.length, 2);
  assert.equal(prof(A).rating_games, 1); assert.equal(prof(B).rating_games, 1);
  assert.equal(prof(A).losses, 1);
  assert.equal(tables().game_logs.length, 1);
});

test('a passed roll travels with the board, and the next clock starts after it was shown', async () => {
  for (let run = 0; run < 60; run++) {
    fresh();
    const m = await ranked(), row = match(m.id);
    // black (starting on point 12 of the list) stands behind a wall and can rarely move; white has a free checker
    const pts = Array(24).fill(0); pts[11] = -15; for (const p of [10, 9, 8, 7, 6]) pts[p] = 2; pts[23] = 5;
    Object.assign(row, { board: { pts, off: { '1': 0, '-1': 0 } }, turn: 1, dice: [2, 1], has_moved: { '1': true, '-1': true } });
    const next = await playTurn(row), passed = next.board.passed;
    if (!passed) { assert.equal(RealDate.parse(next.turn_started_at), T); assert.equal('passed' in next.board, false); continue; }
    assert.equal(passed[0].player, -1); assert.equal(passed[0].dice.length, 2);
    passed.forEach(p => { const bd = R.mkBoard(next.board.pts, 0, 0); assert.equal(R.generate(bd, p.player, p.dice, 1).length, 0); });
    assert.equal(RealDate.parse(next.turn_started_at), T + passed.length * clock.PASS_SHOW_MS);
    // an answer sent while the pass is still on the screen costs no time
    const mover = String(next.turn), bank = next.bank[mover]; const after = await playTurn(next); assert.equal(after.bank[mover], bank);
    assert.equal(!!after.board.passed && after.board.passed === passed, false);   // it belongs to one turn only
    return;
  }
  assert.fail('no roll was passed in 60 tries');
});
