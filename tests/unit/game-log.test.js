// Game logs (supabase/game_logs_v2.sql, supabase/functions/game/log.ts).
// 1. The server's rules file (rules.ts) agrees with the site's rules.
// 2. Online games played through the server's own turn and log code produce a
//    log that replays move by move, with the engine's rules, to the same final
//    board, and that keeps every roll, passes included.
// 3. Logs from the computer pages (Narde and backgammon) replay the same way.
import test from 'node:test';
import assert from 'node:assert/strict';
import { pageRules, engineV3, bgEngine, boardKey, rng } from '../helpers/rules.js';
import * as S from '../../supabase/functions/game/rules.ts';
import { startRows, moveRows, finishedLog } from '../../supabase/functions/game/log.ts';
import { replayNarde, replayBackgammon } from '../../tools/engine-study/replay.mjs';

const R = pageRules('game.html');
const V3 = engineV3();
const BG = bgEngine();
const W = 1, B = -1;
const keys = turns => new Set(turns.map(t => boardKey(t.board)));

test('the server rules file matches the site rules over random games', () => {
  const rand = rng(777); let positions = 0;
  for (let g = 0; g < 60; g++) {
    let b = R.initialBoard(), pl = W, moved = {};
    for (let ply = 0; ply < 400 && b.off[W] < 15 && b.off[B] < 15; ply++) {
      const dice = [1 + Math.floor(rand() * 6), 1 + Math.floor(rand() * 6)], hl = R.headLimitFor(moved, pl, dice);
      const ref = R.generate(b, pl, dice, hl);
      assert.equal(S.headLimitFor(moved, pl, dice), hl);
      assert.deepEqual(keys(S.generate(b, pl, dice, hl)), keys(ref), `rules.ts differs at game ${g} ply ${ply}`);
      positions++;
      if (ref.length) b = ref[Math.floor(rand() * ref.length)].board;
      moved[pl] = true; pl = -pl;
    }
  }
  assert.ok(positions > 5000);
});

const steps = l => l.map(s => ({ f: s.fromRel, t: s.toRel, die: s.die, k: s.kind }));   // as games.ts hands them over
// One online match, driven the way index.ts drives it: join, then "move" calls.
function playOnline(seed, resignAt) {
  const rand = rng(seed), roll = () => [1 + Math.floor(rand() * 6), 1 + Math.floor(rand() * 6)];
  const id = 'm' + seed, rows = [], hm = { '1': false, '-1': false };
  let board = S.initialBoard(), nonce = 0;
  const starter = rand() < 0.5 ? W : B;
  let nt = S.nextTurn(board, starter, hm, roll);
  rows.push(...startRows(id, nt.skipped));
  for (let call = 0; call < 500; call++) {
    const color = nt.turn, dice = nt.dice;
    if (resignAt !== undefined && call === resignAt) {
      const m = { id, white_id: 'w', black_id: 'b', is_rated: true, open_roll: { w: 3, b: 1 } };
      return { log: finishedLog(m, rows, -color, false, color), board };
    }
    const legal = S.generate(board, color, dice, S.headLimitFor(hm, color, dice));
    const pick = legal.length ? legal[Math.floor(rand() * legal.length)] : { moves: [], board };
    board = pick.board; hm[color] = true;
    const term = S.terminalRewardWhite(board);
    if (term !== null) {
      rows.push(...moveRows(id, nonce, color, dice, steps(pick.moves), []));
      const m = { id, white_id: 'w', black_id: 'b', is_rated: false, open_roll: null };
      return { log: finishedLog(m, rows.reverse(), term > 0 ? W : B, Math.abs(term) === 2, null), board };
    }
    nt = S.nextTurn(board, -color, hm, roll);
    rows.push(...moveRows(id, nonce, color, dice, steps(pick.moves), nt.skipped));
    nonce++;
  }
  throw new Error('game did not end');
}

test('online logs replay with the engine rules to the server final board, every roll kept', () => {
  let passes = 0;
  for (let s = 1; s <= 40; s++) {
    const { log, board } = playOnline(s);
    assert.equal(log.source, 'online'); assert.equal(log.server_checked, true); assert.equal(log.meta.complete, true);
    const r = replayNarde(V3, log.turns, { white: 'w' });
    assert.equal(r.ok, true, `game ${s}: ${r.error}`);
    assert.equal(boardKey(r.board), boardKey(board), `game ${s} final board`);
    assert.equal(log.result === 'win', board.off[W] === 15);
    assert.equal(log.points, log.is_mars ? 2 : 1);
    for (const t of log.turns) assert.equal(t.d.length, 2);
    passes += log.turns.filter(t => !t.m.length).length;
  }
  assert.ok(passes > 0, 'some games had passed rolls, and they are in the log');
});

test('a resigned online game keeps its turns and says who resigned', () => {
  const { log } = playOnline(99, 30);
  assert.equal(log.resigned, true); assert.equal(log.points, 1);
  assert.ok(['w', 'b'].includes(log.meta.resigned_by)); assert.notEqual(log.meta.winner, log.meta.resigned_by);
  assert.equal(replayNarde(V3, log.turns, { white: 'w' }).ok, true);
});

test('a tampered log is caught by the replay (illegal move or wrong dice)', () => {
  const { log } = playOnline(5);
  const bad = JSON.parse(JSON.stringify(log.turns));
  const t = bad.find(x => x.m.length); t.d = [t.d[0] === 6 ? 5 : 6, t.d[1]]; t.d[1] = t.d[0];
  assert.equal(replayNarde(V3, bad, { white: 'w' }).ok, false);
});

test('a Narde log in the computer page format replays (you = White)', () => {
  // build the log exactly as game.html's logTurn does
  const rand = rng(4242), turns = []; let b = R.initialBoard(), pl = W, moved = {};
  for (let ply = 0; ply < 400 && b.off[W] < 15 && b.off[B] < 15; ply++) {
    const dice = [1 + Math.floor(rand() * 6), 1 + Math.floor(rand() * 6)], hl = R.headLimitFor(moved, pl, dice);
    const legal = R.generate(b, pl, dice, hl), pick = legal.length ? legal[Math.floor(rand() * legal.length)] : { moves: [], board: b };
    turns.push({ p: pl === W ? 'you' : 'engine', d: dice, m: pick.moves.map(m => ({ f: m.fromRel, t: m.toRel, die: m.die, k: m.kind })) });
    b = pick.board; moved[pl] = true; pl = -pl;
  }
  const r = replayNarde(V3, turns, { white: 'you' });
  assert.equal(r.ok, true, r.error); assert.equal(boardKey(r.board), boardKey(b));
});

test('a backgammon log in the computer page format replays', () => {
  const rand = rng(31337), turns = []; let b = BG.initial(), s = 0;
  for (let ply = 0; ply < 600 && BG.result(b, 0) === 0 && BG.result(b, 1) === 0; ply++) {
    const d = [1 + Math.floor(rand() * 6), 1 + Math.floor(rand() * 6)], legal = BG.generate(b, s, d[0], d[1]);
    const pick = legal.length ? legal[Math.floor(rand() * legal.length)] : { moves: [], board: b };
    turns.push({ p: s === 0 ? 'you' : 'engine', d, m: pick.moves.map(m => ({ f: m.from, t: m.to, d: m.die, h: m.hit ? 1 : 0 })) });
    b = pick.board; s = 1 - s;
  }
  const r = replayBackgammon(BG, turns);
  assert.equal(r.ok, true, r.error); assert.equal(BG.key(r.board), BG.key(b));
});
