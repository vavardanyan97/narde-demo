// Long Narde rules for the "game" server function (ported verbatim from
// game.html). Kept in its own file so the unit tests can play games with the
// exact code the server runs. No Deno or Supabase imports here.
export const WHITE = 1, BLACK = -1, HEAD = 24;
export type Board = { pts: number[]; off: Record<string, number> };
export type Sub = { fromRel: number; die: number; kind: string; toRel: number };
export type Turn = { moves: Sub[]; board: Board };

export const physIndex = (pl: number, rel: number) =>
  pl === WHITE ? rel - 1 : ((rel - 1 + 12) % 24);
export const toRel = (pl: number, phys: number) =>
  pl === WHITE ? phys + 1 : (((phys - 12) % 24) + 24) % 24 + 1;
const owner = (bd: Board, p: number) => {
  const v = bd.pts[p];
  return v > 0 ? WHITE : v < 0 ? BLACK : 0;
};
export const mkBoard = (pts: number[], offW: number, offB: number): Board => {
  const b: Board = { pts: pts.slice(), off: {} };
  b.off[WHITE] = offW;
  b.off[BLACK] = offB;
  return b;
};
const cloneBoard = (bd: Board) => mkBoard(bd.pts, bd.off[WHITE], bd.off[BLACK]);
export const initialBoard = () => {
  const pts = new Array(24).fill(0);
  pts[physIndex(WHITE, HEAD)] = WHITE * 15;
  pts[physIndex(BLACK, HEAD)] = BLACK * 15;
  return mkBoard(pts, 0, 0);
};
const occupiedRel = (bd: Board, pl: number) => {
  const o: number[] = [];
  for (let p = 0; p < 24; p++) if (owner(bd, p) === pl) o.push(toRel(pl, p));
  return o;
};
const canBearOff = (bd: Board, pl: number) => {
  for (let p = 0; p < 24; p++) if (owner(bd, p) === pl && toRel(pl, p) > 6) return false;
  return true;
};
function singleSubmoves(bd: Board, pl: number, die: number): Sub[] {
  const subs: Sub[] = [], opp = -pl, bear = canBearOff(bd, pl),
    occ = occupiedRel(bd, pl), hi = occ.length ? Math.max.apply(null, occ) : 0;
  for (let i = 0; i < occ.length; i++) {
    const r = occ[i], target = r - die;
    if (target >= 1) {
      const dest = physIndex(pl, target);
      if (owner(bd, dest) !== opp) subs.push({ fromRel: r, die, kind: "move", toRel: target });
    } else if (bear) {
      if (r === die) subs.push({ fromRel: r, die, kind: "off", toRel: 0 });
      else if (r < die && r === hi) subs.push({ fromRel: r, die, kind: "off", toRel: 0 });
    }
  }
  return subs;
}
function applySub(bd: Board, pl: number, s: Sub): Board {
  const nb = cloneBoard(bd);
  nb.pts[physIndex(pl, s.fromRel)] -= pl;
  if (s.kind === "off") nb.off[pl] += 1;
  else nb.pts[physIndex(pl, s.toRel)] += pl;
  return nb;
}
function violatesPrime(bd: Board, pl: number): boolean {
  const opp = -pl, owned: Record<number, boolean> = {};
  for (let p = 0; p < 24; p++) if (owner(bd, p) === pl) owned[toRel(opp, p)] = true;
  const pos: number[] = [];
  for (let q = 0; q < 24; q++) if (owner(bd, q) === opp) pos.push(toRel(opp, q));
  if (pos.length === 0) return false;
  for (let start = 1; start <= 19; start++) {
    let ok = true;
    for (let k = 0; k < 6; k++) if (!owned[start + k]) { ok = false; break; }
    if (!ok) continue;
    const end = start + 5;
    if (bd.off[opp] > 0) continue;
    let all = true;
    for (let j = 0; j < pos.length; j++) if (pos[j] <= end) { all = false; break; }
    if (all) return true;
  }
  return false;
}
function expand(bd: Board, pl: number, pool: number[], headUsed: number,
  headLimit: number, acc: Sub[], out: Turn[]) {
  if (pool.length === 0) { out.push({ moves: acc.slice(), board: bd }); return; }
  let extended = false; const tried: Record<number, number> = {};
  for (let i = 0; i < pool.length; i++) {
    const die = pool[i];
    if (tried[die]) continue;
    tried[die] = 1;
    const rest = pool.slice(0, i).concat(pool.slice(i + 1)), subs = singleSubmoves(bd, pl, die);
    for (let j = 0; j < subs.length; j++) {
      const s = subs[j], isHead = (s.fromRel === HEAD);
      if (isHead && headUsed + 1 > headLimit) continue;
      extended = true;
      expand(applySub(bd, pl, s), pl, rest, headUsed + (isHead ? 1 : 0), headLimit, acc.concat([s]), out);
    }
  }
  if (!extended) out.push({ moves: acc.slice(), board: bd });
}
export function generate(bd: Board, pl: number, dice: number[], headLimit: number): Turn[] {
  const doubles = dice[0] === dice[1],
    pool = doubles ? [dice[0], dice[0], dice[0], dice[0]] : [dice[0], dice[1]],
    out: Turn[] = [];
  expand(bd, pl, pool, 0, headLimit, [], out);
  let legal = out.filter((o) => !violatesPrime(o.board, pl));
  if (legal.length === 0) return [];
  let maxLen = 0;
  legal.forEach((o) => { if (o.moves.length > maxLen) maxLen = o.moves.length; });
  if (maxLen === 0) return [];
  legal = legal.filter((o) => o.moves.length === maxLen);
  if (!doubles && maxLen === 1) {
    const hi = Math.max(dice[0], dice[1]);
    if (legal.some((o) => o.moves[0].die === hi)) legal = legal.filter((o) => o.moves[0].die === hi);
  }
  return legal;
}
export const headLimitFor = (hasMoved: Record<string, boolean>, pl: number, dice: number[]) =>
  (!hasMoved[pl] && dice[0] === dice[1] && (dice[0] === 3 || dice[0] === 4 || dice[0] === 6)) ? 2 : 1;
// win = +/-1, mars (opponent borne off zero) = +/-2, else null
export const terminalRewardWhite = (bd: Board) =>
  bd.off[WHITE] === 15 ? (bd.off[BLACK] === 0 ? 2 : 1)
  : bd.off[BLACK] === 15 ? (bd.off[WHITE] === 0 ? -2 : -1) : null;

export const canonical = (bd: Board) =>
  bd.pts.join(",") + "|" + bd.off[WHITE] + "," + bd.off[BLACK];

// Roll for `pl`; if they have no legal move, pass to the opponent and re-roll,
// so the stored position is always one the player-to-move can actually act on.
// `skipped` lists each roll that was passed, so the game log keeps every die.
export function nextTurn(board: Board, pl: number, hasMoved: Record<string, boolean>, roll: () => number[]) {
  let turn = pl;
  const skipped: { player: number; dice: number[] }[] = [];
  for (let i = 0; i < 6; i++) {
    const dice = roll();
    const legal = generate(board, turn, dice, headLimitFor(hasMoved, turn, dice));
    if (legal.length > 0) return { turn, dice, skipped };
    skipped.push({ player: turn, dice });
    hasMoved[turn] = true; // this side is skipped (no legal move)
    turn = -turn;
  }
  return { turn, dice: roll(), skipped };
}
