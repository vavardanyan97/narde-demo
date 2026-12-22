// Backgammon rules in bg_engine.js (used by bg_game.html, bg_review.html and learn.html).
import test from 'node:test';
import assert from 'node:assert/strict';
import { bgEngine, rng } from '../helpers/rules.js';

const BG = bgEngine();
// side s's checkers on its own points 1..24 (index 0..23), bar at index 24
function pos(me, opp) {
  const b = { c: [new Array(25).fill(0), new Array(25).fill(0)] };
  for (const [p, n] of Object.entries(me)) b.c[0][p === 'bar' ? 24 : +p - 1] = n;
  for (const [p, n] of Object.entries(opp)) b.c[1][p === 'bar' ? 24 : +p - 1] = n;
  return b;
}
const total = (b, s) => b.c[s].reduce((a, v) => a + v, 0) + BG.off(b, s);

test('start: 2-5-3-5 setup, 167 pips each side', () => {
  const b = BG.initial();
  for (const s of [0, 1]) { assert.equal(BG.pip(b, s), 167); assert.equal(total(b, s), 15); }
});

test('a checker on the bar must come in before anything else moves', () => {
  const b = pos({ bar: 1, 6: 14 }, { 6: 15 });
  for (const t of BG.generate(b, 0, 3, 1)) assert.equal(t.moves[0].from, 24);
});

test('cannot enter or land on a point the opponent holds with two or more', () => {
  // opponent's 6-point is my 19 (index 18): entering with a 6 needs my 19 free; block it
  const b = pos({ bar: 1, 6: 14 }, { 6: 15 });
  for (const t of BG.generate(b, 0, 6, 6)) assert.equal(t.moves.length, 0);
  assert.equal(BG.generate(b, 0, 6, 6).length === 0 || BG.generate(b, 0, 6, 6).every(t => t.moves.length === 0), true);
});

test('hitting a lone checker sends it to the bar', () => {
  const b = pos({ 13: 1, 6: 14 }, { 6: 14, 15: 1 });   // opponent's 15 = my 10
  const t = BG.generate(b, 0, 3, 1).find(x => x.moves.some(m => m.hit));
  assert.ok(t, 'a hitting play exists');
  assert.equal(t.board.c[1][24], 1);
  assert.equal(total(t.board, 1), 15);
});

test('bearing off needs every checker home, and a high die only takes the highest checker', () => {
  const out = pos({ 7: 1, 2: 14 }, { 6: 15 });
  for (const t of BG.generate(out, 0, 6, 5)) assert.ok(!t.moves.some(m => m.to === -1 && m.from === 1 && m.die === 6 && t.moves.indexOf(m) === 0));
  const home = pos({ 4: 1, 2: 1 }, { 6: 15 });
  const t = BG.generate(home, 0, 6, 5);
  assert.ok(t.length && t.every(x => BG.off(x.board, 0) === 15));
});

test('result: single game 1, gammon 2, backgammon 3', () => {
  const done = pos({}, { 6: 15 }); done.c[1][5] = 14; done.c[1][0] = 0;
  const single = pos({}, { 6: 14 });                     // opponent bore one off
  assert.equal(BG.result(single, 0), 1);
  const gammon = pos({}, { 7: 15 });                     // none off, none in my home
  assert.equal(BG.result(gammon, 0), 2);
  const bgm = pos({}, { 20: 1, 7: 14 });                 // a checker still in my home board (its 19-24)
  assert.equal(BG.result(bgm, 0), 3);
  const bar = pos({}, { bar: 1, 7: 14 });
  assert.equal(BG.result(bar, 0), 3);
  assert.equal(BG.result(single, 1), -1);
});

test('must use both dice when both can be played', () => {
  // the rules engine itself is checked move-for-move against GNU Backgammon in long-narde-engine's CI
  const b = pos({ 13: 1, 2: 14 }, { 6: 15 });
  const t = BG.generate(b, 0, 6, 5);
  assert.ok(t.length > 0);
  for (const x of t) assert.equal(x.moves.length, 2);
});

test('random games: checkers are never lost, every play is unique, games end', () => {
  const rand = rng(777); let ended = 0;
  for (let g = 0; g < 150; g++) {
    let b = BG.initial(), s = 0;
    for (let ply = 0; ply < 600; ply++) {
      if (BG.result(b, 0)) { ended++; break; }
      const d1 = 1 + Math.floor(rand() * 6), d2 = 1 + Math.floor(rand() * 6);
      const t = BG.generate(b, s, d1, d2);
      const seen = new Set(t.map(x => BG.key(x.board))); assert.equal(seen.size, t.length, 'duplicate plays');
      if (t.length) b = t[Math.floor(rand() * t.length)].board;
      assert.equal(total(b, 0), 15); assert.equal(total(b, 1), 15);
      for (let i = 0; i < 24; i++) assert.ok(!(b.c[0][i] && b.c[1][23 - i]), 'two colours on one point');
      s = 1 - s;
    }
  }
  assert.ok(ended >= 145, 'games ended: ' + ended);
});
