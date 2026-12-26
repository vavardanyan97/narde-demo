// The two games the "game" function referees, behind one interface. Players are
// WHITE (1) and BLACK (-1) in both. No Deno or Supabase imports here.
import * as N from "./rules.ts";
import * as B from "./backgammon.ts";

export type GameType = "narde" | "backgammon";
/** A checker's step: f and t are the mover's own points (25 = the bar, 0 = off); h = it hit a checker. */
export type Step = { f: number; t: number; die: number; k: string; h?: number };
export type Legal = { key: string; state: unknown; steps: Step[] };
type Skipped = { player: number; dice: number[] }[];
type Moved = Record<string, boolean>;

export interface Game {
  initial(): unknown;
  /** the position in a match row, and back to what the row stores */
  read(stored: unknown): unknown;
  store(state: unknown): Record<string, unknown>;
  /** the key of a board a page sent, or null if it isn't one */
  keyOf(sent: unknown): string | null;
  legal(state: unknown, pl: number, dice: number[], moved: Moved): Legal[];
  /** who has won, and for how many points */
  end(state: unknown): { winner: number; points: number } | null;
  /** dice of the very first turn */
  first(state: unknown, op: { w: number; b: number; starter: number }, moved: Moved, roll: () => number[]): { turn: number; dice: number[]; skipped: Skipped };
  /** the next turn: rolls nobody can play are passed */
  next(state: unknown, pl: number, moved: Moved, roll: () => number[]): { turn: number; dice: number[]; skipped: Skipped };
}

function passOn(g: Game, state: unknown, pl: number, moved: Moved, roll: () => number[]) {
  let turn = pl; const skipped: Skipped = [];
  for (let i = 0; i < 6; i++) {
    const dice = roll();
    if (g.legal(state, turn, dice, moved).length) return { turn, dice, skipped };
    skipped.push({ player: turn, dice }); moved[turn] = true; turn = -turn;
  }
  return { turn, dice: roll(), skipped };
}
const num = (v: unknown) => typeof v === "number" && Number.isInteger(v);
const nums = (a: unknown, n: number) => Array.isArray(a) && a.length === n && a.every(num);

const narde: Game = {
  initial: () => N.initialBoard(),
  // deno-lint-ignore no-explicit-any
  read: (s: any) => N.mkBoard(s.pts, s.off["1"], s.off["-1"]),
  // deno-lint-ignore no-explicit-any
  store: (b: any) => ({ pts: b.pts, off: b.off }),
  // deno-lint-ignore no-explicit-any
  keyOf: (s: any) => s && nums(s.pts, 24) && s.off ? N.canonical(N.mkBoard(s.pts, s.off["1"], s.off["-1"])) : null,
  legal: (b, pl, dice, moved) => N.generate(b as N.Board, pl, dice, N.headLimitFor(moved, pl, dice))
    .map((o) => ({ key: N.canonical(o.board), state: o.board, steps: o.moves.map((s) => ({ f: s.fromRel, t: s.toRel, die: s.die, k: s.kind })) })),
  end: (b) => { const r = N.terminalRewardWhite(b as N.Board); return r === null ? null : { winner: r > 0 ? N.WHITE : N.BLACK, points: Math.abs(r) }; },
  first: (b, op, moved, roll) => passOn(narde, b, op.starter, moved, roll),
  next: (b, pl, moved, roll) => passOn(narde, b, pl, moved, roll),
};

const side = (pl: number) => (pl === N.WHITE ? 0 : 1);
const backgammon: Game = {
  initial: () => B.initialBg(),
  // deno-lint-ignore no-explicit-any
  read: (s: any) => ({ c: [s.c[0].slice(), s.c[1].slice()] }),
  // deno-lint-ignore no-explicit-any
  store: (b: any) => ({ c: b.c, off: { "1": B.offBg(b, 0), "-1": B.offBg(b, 1) } }),
  // deno-lint-ignore no-explicit-any
  keyOf: (s: any) => s && Array.isArray(s.c) && nums(s.c[0], 25) && nums(s.c[1], 25) ? B.keyBg(s) : null,
  legal: (b, pl, dice) => B.generateBg(b as B.BG, side(pl), dice)
    .map((o) => ({ key: B.keyBg(o.board), state: o.board, steps: o.moves.map((m) => ({ f: m.from + 1, t: m.to + 1, die: m.die, k: m.to < 0 ? "off" : "move", ...(m.hit ? { h: 1 } : {}) })) })),
  end: (b) => { for (const pl of [N.WHITE, N.BLACK]) { const p = B.pointsBg(b as B.BG, side(pl)); if (p) return { winner: pl, points: p }; } return null; },
  // the opening dice are the first turn's dice; every such roll can be played
  first: (_b, op) => ({ turn: op.starter, dice: op.starter === N.WHITE ? [op.w, op.b] : [op.b, op.w], skipped: [] }),
  next: (b, pl, moved, roll) => passOn(backgammon, b, pl, moved, roll),
};

export const typeOf = (v: unknown): GameType => (v === "backgammon" || v === "bg" ? "backgammon" : "narde");
export const gameOf = (v: unknown): Game => (typeOf(v) === "backgammon" ? backgammon : narde);
