// Long Narde rules: the rule code inside game.html (engine games), online.html
// (online games; its header says it is identical to the server's), learn.html
// (lessons) and engine_v3.js (Hard engine and the review) must all agree, and
// must follow the rules the site promises.
import test from 'node:test';
import assert from 'node:assert/strict';
import { pageRules, engineV3, boardKey, rng } from '../helpers/rules.js';

const R = pageRules('game.html');
const COPIES = { 'online.html': pageRules('online.html'), 'learn.html': pageRules('learn.html') };
const V3 = engineV3();
const W = 1, B = -1;

// build a board from {white:{rel:n}, black:{rel:n}} in each side's own point numbers
function pos(white, black, offW = 0, offB = 0) {
  const pts = new Array(24).fill(0);
  for (const [r, n] of Object.entries(white || {})) pts[R.physIndex(W, +r)] += n;
  for (const [r, n] of Object.entries(black || {})) pts[R.physIndex(B, +r)] -= n;
  return R.mkBoard(pts, offW, offB);
}
const keys = turns => new Set(turns.map(t => boardKey(t.board)));
const count = (bd, pl) => bd.pts.reduce((s, v) => s + (v * pl > 0 ? Math.abs(v) : 0), 0) + bd.off[pl];

test('start: 15 checkers on each head, 360 pips each', () => {
  const b = R.initialBoard();
  assert.equal(b.pts[R.physIndex(W, 24)], 15); assert.equal(b.pts[R.physIndex(B, 24)], -15);
  assert.equal(R.pip(b, W), 360); assert.equal(R.pip(b, B), 360);
});

test('head rule: one checker off the head per turn', () => {
  const b = R.initialBoard();
  for (const t of R.generate(b, W, [5, 2], 1)) assert.ok(t.moves.filter(m => m.fromRel === 24).length <= 1);
});

test('head rule: first-turn 6-6, 4-4 and 3-3 may take two off the head; 5-5 and later turns may not', () => {
  const b = R.initialBoard();
  for (const d of [6, 4, 3]) {
    const hl = R.headLimitFor({}, W, [d, d]); assert.equal(hl, 2, `limit for ${d}-${d}`);
    const t = R.generate(b, W, [d, d], hl); assert.ok(t.some(x => x.moves.filter(m => m.fromRel === 24).length === 2), `${d}-${d} uses two head checkers`);
  }
  assert.equal(R.headLimitFor({}, W, [5, 5]), 1);
  assert.equal(R.headLimitFor({ 1: true }, W, [6, 6]), 1);
  assert.equal(R.headLimitFor({}, W, [6, 5]), 1);
});

test('first-turn 6-6: the opponent head blocks 24-12, so exactly two checkers reach the 18-point', () => {
  // White's 6-6 from its head lands on 18; a second 6 would be 12 = Black's head
  const t = R.generate(R.initialBoard(), W, [6, 6], 2);
  assert.ok(t.length > 0);
  for (const x of t) { assert.equal(x.moves.length, 2); assert.equal(x.board.pts[R.physIndex(W, 18)], 2); }
});

test('no landing on a point the opponent holds, even with one checker', () => {
  const b = pos({ 20: 1, 24: 14 }, { 7: 1, 24: 14 });            // Black's 7 = White's 19
  const t = R.generate(b, W, [1, 3], 1);
  for (const x of t) for (const m of x.moves) assert.notEqual(m.toRel, 19);
});

test('both dice must be used when possible; with one playable, the higher die', () => {
  // White one checker on 7, all else home; roll 6-1: only legal full turn uses both
  const b = pos({ 7: 1, 1: 14 }, { 24: 15 });
  for (const x of R.generate(b, W, [6, 1], 1)) assert.equal(x.moves.length, 2);
  // a lone runner on 20 can play the 5 or the 4 but not both (Black holds White's 11): it must play the 5
  const one = pos({ 20: 1, 1: 14 }, { 23: 2, 24: 13 });
  assert.equal(one.pts[R.physIndex(W, 11)], -2);
  const t = R.generate(one, W, [4, 5], 1);
  assert.ok(t.length > 0);
  for (const x of t) { assert.equal(x.moves.length, 1); assert.equal(x.moves[0].die, 5); }
});

test('six-block rule: no wall of 6 with every opponent checker behind it', () => {
  // White holds 2..6 with a spare on 8; 8->7 with the 1 would close 2..7 while all of Black is on its head
  const b = pos({ 2: 2, 3: 2, 4: 2, 5: 2, 6: 2, 8: 1, 24: 4 }, { 24: 15 });
  const wall = x => [2, 3, 4, 5, 6, 7].every(r => x.board.pts[R.physIndex(W, r)] > 0);
  const t = R.generate(b, W, [1, 3], 1);
  assert.ok(t.length > 0);
  assert.ok(!t.some(wall), 'wall 2-7 must not be allowed');
  for (const x of t) assert.equal(R.violatesPrime(x.board, W), false);
});

test('six-block rule: the wall is fine once an opponent checker is past it', () => {
  // the same, with one Black checker already past the wall (Black's 10-point)
  const b = pos({ 2: 2, 3: 2, 4: 2, 5: 2, 6: 2, 8: 1, 24: 4 }, { 24: 14, 10: 1 });
  const t = R.generate(b, W, [1, 3], 1);
  assert.ok(t.some(x => [2, 3, 4, 5, 6, 7].every(r => x.board.pts[R.physIndex(W, r)] > 0)), 'wall allowed with a black checker past it');
});

test('bearing off: exact die, a higher die from the highest point, never with a checker outside home', () => {
  const home = pos({ 3: 1, 2: 1 }, { 24: 15 }, 13, 0);
  const t6 = R.generate(home, W, [6, 5], 1);
  assert.ok(t6.length && t6.every(x => x.board.off[W] === 15), 'both checkers come off with 6-5');
  const outside = pos({ 7: 1, 2: 1 }, { 24: 15 }, 13, 0);
  for (const x of R.generate(outside, W, [1, 6], 1)) assert.equal(x.moves[0].kind === 'off' && x.moves[0].fromRel === 2 && x.moves[0].die === 6, false);
  const gap = pos({ 5: 1, 2: 1 }, { 24: 15 }, 13, 0);
  for (const x of R.generate(gap, W, [6, 1], 1)) {    // a 6 may bear off only the highest checker left at that moment
    let bd = gap;
    for (const m of x.moves) {
      if (m.kind === 'off' && m.die > m.fromRel) {
        const higher = R.occupiedRel(bd, W).filter(r => r > m.fromRel); assert.equal(higher.length, 0, 'bore off ' + m.fromRel + ' with ' + m.die + ' past a higher checker');
      }
      bd = R.applySub(bd, W, m);
    }
  }
});

test('doubles play four times when possible', () => {
  const b = pos({ 24: 1, 13: 14 }, { 24: 15 });
  const t = R.generate(b, W, [2, 2], 1);
  assert.ok(t.length && t.every(x => x.moves.length === 4));
});

test('random games: every copy of the rules agrees, checkers are never lost, no illegal wall', () => {
  const rand = rng(12345); let positions = 0, maxGames = 120;
  for (let g = 0; g < maxGames; g++) {
    let b = R.initialBoard(), pl = W, moved = {};
    for (let ply = 0; ply < 400; ply++) {
      if (b.off[W] === 15 || b.off[B] === 15) break;
      const dice = [1 + Math.floor(rand() * 6), 1 + Math.floor(rand() * 6)];
      const hl = R.headLimitFor(moved, pl, dice);
      const ref = R.generate(b, pl, dice, hl); const want = keys(ref);
      for (const [name, C] of Object.entries(COPIES)) assert.deepEqual(keys(C.generate(b, pl, dice, hl)), want, `${name} differs at game ${g} ply ${ply}`);
      assert.deepEqual(keys(V3.generate(b, pl, dice[0], dice[1], hl)), want, `engine_v3.js differs at game ${g} ply ${ply}`);
      positions++;
      if (ref.length) {
        b = ref[Math.floor(rand() * ref.length)].board;
        assert.equal(count(b, W), 15); assert.equal(count(b, B), 15);
        assert.equal(R.violatesPrime(b, pl), false);
      }
      moved[pl] = true; pl = -pl;
    }
  }
  assert.ok(positions > 10000, 'checked ' + positions + ' positions');
});
