// Used by unit/narde-reference.test.js. Kept apart from the site code on purpose.
// Independent Long Narde reference written from the rules (not from game.html).
// Board {pts[24] (white +, black -), off:{1:n,'-1':n}}. White: rel r at phys r-1. Black: rel r at phys (r+11)%24.
export const W = 1, B = -1;
export const ph = (pl, r) => pl === W ? r - 1 : (r + 11) % 24;
const cnt = (b, pl, r) => { const v = b.pts[ph(pl, r)]; return v * pl > 0 ? Math.abs(v) : 0; };
const oppAt = (b, pl, r) => { const v = b.pts[ph(pl, r)]; return v * pl < 0; };
export function clone(b) { return { pts: b.pts.slice(), off: { 1: b.off[1], '-1': b.off[-1] } }; }
function allHome(b, pl) { for (let r = 7; r <= 24; r++) if (cnt(b, pl, r)) return false; return true; }
export function singles(b, pl, die) {
  const out = [], home = allHome(b, pl); let hi = 0; for (let r = 24; r >= 1; r--) if (cnt(b, pl, r)) { hi = r; break; }
  for (let r = 1; r <= 24; r++) { if (!cnt(b, pl, r)) continue; const t = r - die;
    if (t >= 1) { if (!oppAt(b, pl, t)) out.push({ fromRel: r, die, kind: 'move', toRel: t }); }
    else if (home && (t === 0 || r === hi)) out.push({ fromRel: r, die, kind: 'off', toRel: 0 }); }
  return out;
}
export function apply(b, pl, m) { const n = clone(b); n.pts[ph(pl, m.fromRel)] -= pl; if (m.kind === 'off') n.off[pl]++; else n.pts[ph(pl, m.toRel)] += pl; return n; }
// six-block rule: pl may not hold 6 points in a row unless at least one opponent checker is already past that block
export function illegalBlock(b, pl) {
  const o = -pl; // in opponent's rel numbering, opponent moves from 24 down; "past" the block = lower rel than block's lowest
  let oppMin = 25; for (let r = 1; r <= 24; r++) if (cnt(b, o, r)) { oppMin = Math.min(oppMin, r); }
  const hold = r => { const v = b.pts[ph(o, r)]; return v * pl > 0; };
  if (b.off[o] > 0) return false; // some opponent checker already left the board, so is past every block
  for (let s = 1; s <= 19; s++) { let ok = true; for (let k = 0; k < 6; k++) if (!hold(s + k)) { ok = false; break; }
    if (ok && !(oppMin < s)) return true; }
  return false;
}
// enumerate complete turns (all orders kept), with head-limit and final-board block rule
export function turns(b, pl, dice, headLimit) {
  const pool = dice[0] === dice[1] ? [dice[0], dice[0], dice[0], dice[0]] : [dice[0], dice[1]], out = [];
  (function rec(bd, rest, head, acc) { let moved = false; const tried = new Set();
    for (let i = 0; i < rest.length; i++) { const d = rest[i]; if (tried.has(d)) continue; tried.add(d);
      const r2 = rest.slice(0, i).concat(rest.slice(i + 1));
      for (const m of singles(bd, pl, d)) { const h = head + (m.fromRel === 24 ? 1 : 0); if (h > headLimit) continue; moved = true; rec(apply(bd, pl, m), r2, h, acc.concat([m])); } }
    if (!moved) out.push({ moves: acc, board: bd }); })(b, pool, 0, []);
  let legal = out.filter(t => !illegalBlock(t.board, pl));
  const mx = Math.max(0, ...legal.map(t => t.moves.length)); if (!mx) return [];
  legal = legal.filter(t => t.moves.length === mx);
  if (dice[0] !== dice[1] && mx === 1) { const hi = Math.max(...dice); if (legal.some(t => t.moves[0].die === hi)) legal = legal.filter(t => t.moves[0].die === hi); }
  return legal;
}
export const headLimit = (firstTurn, dice) => firstTurn && dice[0] === dice[1] && [3, 4, 6].includes(dice[0]) ? 2 : 1;
