// Backgammon rules for the "game" server function: the same rules as bg_engine.js,
// which the page plays with (tests/unit/online-backgammon.test.js compares the two).
// Board: c[0] = White's checkers on White's own points 1..24 (index 0 = the 1-point),
// c[0][24] = White's bar; c[1] = Black's, counted the same way from Black's side.
export type BG = { c: [number[], number[]] };
export type BgSub = { from: number; to: number; die: number; hit: boolean };
export type BgTurn = { moves: BgSub[]; board: BG };

const clone = (b: BG): BG => ({ c: [b.c[0].slice(), b.c[1].slice()] });
export function initialBg(): BG {
  const side = () => { const a = new Array(25).fill(0); a[23] = 2; a[12] = 5; a[7] = 3; a[5] = 5; return a; };
  return { c: [side(), side()] };
}
export const offBg = (b: BG, s: number) => 15 - b.c[s].reduce((n, v) => n + v, 0);
export const keyBg = (b: BG) => b.c[0].join(",") + "|" + b.c[1].join(",");
const allHome = (b: BG, s: number) => { for (let i = 6; i < 25; i++) if (b.c[s][i]) return false; return true; };

function sub(b: BG, s: number, from: number, die: number): BgSub | null {
  const c = b.c[s];
  if (!c[from] || (c[24] && from !== 24)) return null;
  const to = from - die;
  if (to >= 0) { const n = b.c[1 - s][23 - to]; return n >= 2 ? null : { from, to, die, hit: n === 1 }; }
  if (!allHome(b, s)) return null;
  if (to < -1) for (let i = from + 1; i < 6; i++) if (c[i]) return null;
  return { from, to: -1, die, hit: false };
}
function apply(b: BG, s: number, m: BgSub): BG {
  const n = clone(b); n.c[s][m.from]--;
  if (m.to >= 0) { n.c[s][m.to]++; if (m.hit) { n.c[1 - s][23 - m.to]--; n.c[1 - s][24]++; } }
  return n;
}
/** Every final position of a turn: as many dice as possible, and the higher one when only one can be played. */
export function generateBg(b: BG, s: number, dice: number[]): BgTurn[] {
  const [d1, d2] = dice, dbl = d1 === d2, raw: BgTurn[] = [];
  const expand = (bd: BG, pool: number[], acc: BgSub[], maxFrom: number) => {
    let any = false; const tried: Record<number, boolean> = {};
    for (let k = 0; k < pool.length; k++) {
      const d = pool[k]; if (tried[d]) continue; tried[d] = true;
      const rest = pool.slice(0, k).concat(pool.slice(k + 1));
      for (let from = dbl ? maxFrom : 24; from >= 0; from--) {
        const m = sub(bd, s, from, d); if (!m) continue;
        any = true; expand(apply(bd, s, m), rest, acc.concat([m]), dbl ? from : 24);
      }
    }
    if (!any) raw.push({ moves: acc, board: bd });
  };
  expand(b, dbl ? [d1, d1, d1, d1] : [d1, d2], [], 24);
  const mx = raw.reduce((n, t) => Math.max(n, t.moves.length), 0);
  if (!mx) return [];
  let best = raw.filter((t) => t.moves.length === mx);
  if (!dbl && mx === 1) { const hi = Math.max(d1, d2), h = best.filter((t) => t.moves[0].die === hi); if (h.length) best = h; }
  const seen = new Set<string>();
  return best.filter((t) => { const k = keyBg(t.board); if (seen.has(k)) return false; seen.add(k); return true; });
}
/** Points for the side that has just taken off its last checker: 1, 2 (gammon) or 3 (backgammon); 0 while playing. */
export function pointsBg(b: BG, s: number): number {
  if (offBg(b, s) !== 15) return 0;
  if (offBg(b, 1 - s)) return 1;
  for (let i = 18; i < 25; i++) if (b.c[1 - s][i]) return 3;
  return 2;
}
