// Long Narde move rules checked against an independent implementation written
// from the rules (helpers/ref_narde.js), not copied from the site. For random
// games and positions, every page copy must offer exactly the same complete
// turns and, after each checker moved, exactly the same next moves (the
// partial-turn choices the board shows). This catches bugs like a move order
// the board refuses even though it is legal.
import test from 'node:test';
import assert from 'node:assert/strict';
import { pageRules, rng } from '../helpers/rules.js';
import * as R from '../helpers/ref_narde.js';

const COPIES = { 'game.html': pageRules('game.html'), 'online.html': pageRules('online.html'), 'learn.html': pageRules('learn.html') };
const key = b => b.pts.join(',') + '|' + b.off[1] + '|' + b.off[-1];
const mk = m => m.fromRel + '>' + m.toRel + '/' + m.die;
function nextSet(ts, prefix) { const s = new Set(); for (const t of ts) if (prefix.every((x, i) => mk(t.moves[i]) === x) && t.moves[prefix.length]) s.add(mk(t.moves[prefix.length])); return [...s].sort().join(); }
function start() { const p = new Array(24).fill(0); p[23] = 15; p[11] = -15; return { pts: p, off: { 1: 0, '-1': 0 } }; }
function randomHome(rnd) { const pts = new Array(24).fill(0), off = { 1: 0, '-1': 0 };
  for (const pl of [1, -1]) { let n = 1 + Math.floor(rnd() * 15); off[pl] = 15 - n; while (n) { const p = R.ph(pl, 1 + Math.floor(rnd() * 6)); if (pts[p] * pl < 0) continue; pts[p] += pl; n--; } }
  return { pts, off }; }

test('every page offers the same turns and partial moves as an independent rules implementation', () => {
  const rnd = rng(20261223); let turns = 0;
  for (let g = 0; g < 24; g++) {
    let b = g % 4 === 3 ? randomHome(rnd) : start(); const first = { 1: g % 4 !== 3, '-1': g % 4 !== 3 }; let pl = g % 2 ? 1 : -1;
    for (let ply = 0; ply < 300 && b.off[1] < 15 && b.off[-1] < 15; ply++) {
      const dice = [1 + Math.floor(rnd() * 6), 1 + Math.floor(rnd() * 6)], hl = R.headLimit(first[pl], dice);
      const ref = R.turns(b, pl, dice, hl), refKeys = [...new Set(ref.map(t => key(t.board)))].sort().join(';'); turns++;
      for (const [name, C] of Object.entries(COPIES)) {
        const hl2 = C.headLimitFor({ 1: !first[1], '-1': !first[-1] }, pl, dice);
        assert.equal(hl2, hl, `${name}: head limit for ${dice}`);
        const got = C.generate(C.mkBoard(b.pts, b.off[1], b.off[-1]), pl, dice, hl2);
        assert.equal([...new Set(got.map(t => key(t.board)))].sort().join(';'), refKeys, `${name}: turns for ${dice} at ${key(b)}`);
        if (ref.length) { const path = ref[Math.floor(rnd() * ref.length)].moves.map(mk);
          for (let k = 0; k < path.length; k++) assert.equal(nextSet(got, path.slice(0, k)), nextSet(ref, path.slice(0, k)), `${name}: next moves after ${path.slice(0, k)} with ${dice} at ${key(b)}`); }
      }
      first[pl] = false; if (ref.length) b = ref[Math.floor(rnd() * ref.length)].board; pl = -pl;
    }
  }
  assert.ok(turns > 1500, 'enough turns checked: ' + turns);
});

test('the independent reference itself follows the key rules', () => {
  // six in a row is refused while no opponent checker is past it
  const pts = new Array(24).fill(0); for (let r = 13; r <= 18; r++) pts[R.ph(1, r)] = 2; pts[R.ph(1, 24)] = 3; pts[R.ph(-1, 24)] = -15;
  assert.equal(R.illegalBlock({ pts, off: { 1: 0, '-1': 0 } }, 1), true);
  const pts2 = pts.slice(); pts2[R.ph(-1, 24)] = -14; pts2[R.ph(-1, 1)] = -1;   // one black checker already past the block
  assert.equal(R.illegalBlock({ pts: pts2, off: { 1: 0, '-1': 0 } }, 1), false);
  assert.equal(R.headLimit(true, [6, 6]), 2); assert.equal(R.headLimit(true, [5, 5]), 1); assert.equal(R.headLimit(false, [6, 6]), 1);
});
