// Halfway through a turn, every checker that can still legally move must stay
// tappable. The boards keep the turns a player can choose from in G.seqs and
// offer, after each partial move, the next moves of the turns that match it.
// So G.seqs must hold every legal move order, not one per final position.
// Backgammon: BG.turns (bg_game.html, learn.html). Long Narde: generate() in
// game.html, online.html and learn.html.
import test from 'node:test';
import assert from 'node:assert/strict';
import { bgEngine, pageRules, boardKey, rng } from '../helpers/rules.js';

const BG = bgEngine();
const NARDE = { 'game.html': pageRules('game.html'), 'online.html': pageRules('online.html'), 'learn.html': pageRules('learn.html') };

function pos(me, opp) {
  const b = { c: [new Array(25).fill(0), new Array(25).fill(0)] };
  for (const [p, n] of Object.entries(me)) b.c[0][p === 'bar' ? 24 : +p - 1] = n;
  for (const [p, n] of Object.entries(opp)) b.c[1][p === 'bar' ? 24 : +p - 1] = n;
  return b;
}
const same = (a, b) => a.from === b.from && a.to === b.to && a.die === b.die;
// the board's own selection logic (bg_game.html consistentSeqs + nextSubs)
function nextMoves(seqs, prefix) {
  const out = new Map();
  for (const sq of seqs) {
    if (!prefix.every((m, i) => same(m, sq.moves[i]))) continue;
    const s = sq.moves[prefix.length]; if (s) out.set(s.from + '/' + s.to, s);
  }
  return out;
}
const pts = moves => [...moves.keys()].map(k => k.split('/').map(v => +v === 24 ? 'bar' : +v < 0 ? 'off' : +v + 1).join('/')).sort();
const seqKey = t => t.moves.map(m => m.from + '>' + m.to + ':' + m.die + (m.hit ? '*' : '')).join(' ');

// Independent check: every order the dice can physically be played in, kept
// when it plays as many dice as generate() does and ends on a position
// generate() allows. That is the full list of legal move orders.
function bgOracle(b, s, d1, d2) {
  const ref = BG.generate(b, s, d1, d2); if (!ref.length) return [];
  const mx = ref[0].moves.length, ok = new Set(ref.map(t => BG.key(t.board))), out = [];
  (function walk(bd, pool, acc) {
    if (acc.length === mx) { if (ok.has(BG.key(bd))) out.push({ moves: acc, board: bd }); return; }
    const tried = new Set();
    pool.forEach((d, k) => { if (tried.has(d)) return; tried.add(d);
      for (let from = 24; from >= 0; from--) { const m = BG.canSub(bd, s, from, d); if (m) walk(BG.applySub(bd, s, m), pool.filter((_, j) => j !== k), [...acc, m]); } });
  })(b, d1 === d2 ? [d1, d1, d1, d1] : [d1, d2], []);
  // with one die playable, the higher one: generate's kept positions already say which
  return out.filter(t => mx !== 1 || ref.some(r => same(r.moves[0], t.moves[0])));
}

test('screenshot (5-5, one 5 left): 13/8, 8/3 and 6/1 are all offered, 24/19 is blocked', () => {
  // the reported game, before the turn; the player then played 13/8, 8/3, 6/1
  const b = pos({ 24: 2, 13: 4, 8: 2, 6: 4, 4: 2, 1: 1 }, { 6: 4, 4: 2, 8: 2, 13: 5, 18: 2 });
  const played = [{ from: 12, to: 7, die: 5 }, { from: 7, to: 2, die: 5 }, { from: 5, to: 0, die: 5 }];
  // the old list (one order per position, doubles from the back) offered only 6/1
  assert.deepEqual(pts(nextMoves(BG.generate(b, 0, 5, 5), played)), ['6/1']);
  const seqs = BG.turns(b, 0, 5, 5);
  assert.deepEqual(pts(nextMoves(seqs, played)), ['13/8', '6/1', '8/3']);
  // the position on the screen: 134 pips, one 5 left
  let bd = b; for (const m of played) bd = BG.applySub(bd, 0, m);
  assert.equal(BG.pip(bd, 0), 134); assert.equal(BG.pip(bd, 1), 149);
});

test('doubles: the four moves can be played in any order', () => {
  const b = pos({ 13: 2, 8: 2, 6: 2 }, { 6: 5, 8: 5, 13: 5 });
  const seqs = BG.turns(b, 0, 3, 3);
  // start with a front checker, then still move a back one
  const first = { from: 5, to: 2, die: 3 };
  assert.ok(pts(nextMoves(seqs, [first])).includes('13/10'));
  assert.ok(pts(nextMoves(seqs, [first])).includes('8/5'));
  const two = [first, { from: 7, to: 4, die: 3 }];
  assert.deepEqual(pts(nextMoves(seqs, two)), ['13/10', '5/2', '6/3', '8/5']);
});

test('4-2: either die can go first, and a checker can use both in either order', () => {
  const b = pos({ 13: 5, 8: 3, 6: 5, 24: 2 }, { 13: 5, 8: 3, 6: 5, 24: 2 });
  const first = pts(nextMoves(BG.turns(b, 0, 4, 2), []));
  for (const m of ['13/9', '13/11', '8/4', '8/6', '6/2', '6/4', '24/20', '24/22']) assert.ok(first.includes(m), m);
});

test('6-2 mid-turn: after 21/15 with the 6, 23/21 with the 2 is still offered', () => {
  // 21/15 then 23/21 ends where 23/17/15 does, so the old list kept only one of them
  const b = pos({ 23: 1, 21: 1, 6: 13 }, { 6: 15 });
  const first = [{ from: 20, to: 14, die: 6 }];
  const old = BG.generate(b, 0, 6, 2).concat(BG.generate(b, 0, 2, 6));
  assert.ok(!pts(nextMoves(old, first)).includes('23/21'), 'the old list hid it');
  assert.ok(pts(nextMoves(BG.turns(b, 0, 6, 2), first)).includes('23/21'));
});

test('order matters for a hit: 6-1 from the 8, hitting on the 7 only by playing the 1 first', () => {
  const b = pos({ 8: 1, 6: 14 }, { 6: 14, 18: 1 });   // opponent's 18 = my 7
  const seqs = BG.turns(b, 0, 6, 1);
  const hitFirst = seqs.filter(t => t.moves[0].from === 7 && t.moves[0].to === 6);
  assert.ok(hitFirst.some(t => t.moves[0].hit), 'the 1 first hits on the 7');
  assert.ok(seqs.some(t => t.moves[0].from === 7 && t.moves[0].to === 1), 'the 6 first is offered too');
});

test('only the higher die when just one can be played, in either list', () => {
  // only the checker on 13 can move; 13/7 or 13/8 is open, but the 2 and the 1 are held
  const b = pos({ 13: 1, 6: 14 }, { 23: 2, 24: 2, 6: 11 });
  assert.equal(BG.generate(b, 0, 5, 6).length, 1);
  for (const t of BG.turns(b, 0, 5, 6)) { assert.equal(t.moves.length, 1); assert.equal(t.moves[0].die, 6); }
});

test('random backgammon games: the list holds exactly every legal move order, and each prefix offers every legal next move', () => {
  const rand = rng(4242); let checked = 0, prefixes = 0;
  for (let g = 0; g < 60; g++) {
    let b = BG.initial(), s = 0;
    for (let ply = 0; ply < 400 && !BG.result(b, 0); ply++) {
      const d1 = 1 + Math.floor(rand() * 6), d2 = 1 + Math.floor(rand() * 6);
      const seqs = BG.turns(b, s, d1, d2), want = bgOracle(b, s, d1, d2);
      assert.deepEqual(new Set(seqs.map(seqKey)), new Set(want.map(seqKey)), `game ${g} ply ${ply}`);
      assert.equal(new Set(seqs.map(seqKey)).size, seqs.length, 'no repeated orders');
      assert.deepEqual(new Set(seqs.map(t => BG.key(t.board))), new Set(BG.generate(b, s, d1, d2).map(t => BG.key(t.board))), 'same positions as the engine');
      // walk every prefix the way a player would and compare the offered moves with the oracle's
      const seen = new Set();
      for (const t of want) for (let k = 0; k < t.moves.length; k++) {
        const pre = t.moves.slice(0, k), key = seqKey({ moves: pre }); if (seen.has(key)) continue; seen.add(key);
        const exp = new Set(want.filter(w => pre.every((m, i) => same(m, w.moves[i]))).map(w => w.moves[k].from + '/' + w.moves[k].to));
        assert.deepEqual(new Set(nextMoves(seqs, pre).keys()), exp); prefixes++;
      }
      if (seqs.length) b = seqs[Math.floor(rand() * seqs.length)].board;
      s = 1 - s; checked++;
    }
  }
  assert.ok(checked > 3000 && prefixes > 10000, `checked ${checked} turns, ${prefixes} prefixes`);
});

// ---- Long Narde ----
const nSame = (a, b) => a.fromRel === b.fromRel && a.die === b.die && a.kind === b.kind && a.toRel === b.toRel;
const nKey = t => t.moves.map(m => m.fromRel + '>' + (m.kind === 'off' ? 'off' : m.toRel) + ':' + m.die).join(' ');
function nardeOracle(R, b, pl, dice, hl) {
  const ref = R.generate(b, pl, dice, hl); if (!ref.length) return [];
  const mx = ref[0].moves.length, ok = new Set(ref.map(t => boardKey(t.board))), out = [];
  (function walk(bd, pool, acc, head) {
    if (acc.length === mx) { if (ok.has(boardKey(bd))) out.push({ moves: acc, board: bd }); return; }
    const tried = new Set();
    pool.forEach((d, k) => { if (tried.has(d)) return; tried.add(d);
      for (const m of R.singleSubmoves(bd, pl, d)) { const h = head + (m.fromRel === 24 ? 1 : 0); if (h > hl) continue;
        walk(R.applySub(bd, pl, m), pool.filter((_, j) => j !== k), [...acc, m], h); } });
  })(b, dice[0] === dice[1] ? [dice[0], dice[0], dice[0], dice[0]] : dice.slice(), [], 0);
  return out.filter(t => mx !== 1 || ref.some(r => nSame(r.moves[0], t.moves[0])));
}

test('random Long Narde games: every copy of the rules lists every legal move order', () => {
  const R = NARDE['game.html'], rand = rng(9090); let checked = 0;
  for (let g = 0; g < 25; g++) {
    let b = R.initialBoard(), pl = 1, moved = {};
    for (let ply = 0; ply < 400 && b.off[1] < 15 && b.off[-1] < 15; ply++) {
      const dice = [1 + Math.floor(rand() * 6), 1 + Math.floor(rand() * 6)], hl = R.headLimitFor(moved, pl, dice);
      const want = new Set(nardeOracle(R, b, pl, dice, hl).map(nKey));
      for (const [name, C] of Object.entries(NARDE)) assert.deepEqual(new Set(C.generate(b, pl, dice, hl).map(nKey)), want, `${name} game ${g} ply ${ply}`);
      const ref = R.generate(b, pl, dice, hl); if (ref.length) b = ref[Math.floor(rand() * ref.length)].board;
      moved[pl] = true; pl = -pl; checked++;
    }
  }
  assert.ok(checked > 2000, 'checked ' + checked + ' turns');
});
