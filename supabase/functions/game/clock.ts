// ============================================================
// Online game clock and the rules for games that are left unfinished.
// Pure functions (no database), shared by the "game" edge function and the tests.
//
// The rules, in plain words:
// - Each move has its own allowance (12 s ranked, 30 s with a friend). Time
//   beyond it comes out of a time bank for the whole game (2 min ranked,
//   5 min with a friend). The clock is kept by the server, so it keeps
//   running while a player is offline; a few seconds of grace cover a slow
//   connection.
//   Ranked follows the Russian sport rules for long narde (Minsport 2024,
//   art. 42: 8-12 s a move plus 2 min for each point of the match; one online
//   game is one point) and the usual backgammon servers (10-12 s a move).
//   One ranked clock only: with few players online, two ranked speeds would
//   split the search queue.
// - Run out of time after you have moved at least once: you lose, scored like
//   a resignation (mars if you have no checkers off and your opponent has
//   started bearing off). Ranked ratings move as for any loss.
// - Run out of time, or leave, before your first move: the game is called off
//   (aborted). Nobody wins, ratings and stats don't change.
// - Invites nobody joined expire after a day; the search queue only keeps
//   players whose search page is still open.
// ============================================================
export const WHITE = 1, BLACK = -1;

export type Clock = { move_ms: number; bank: Record<string, number> };

export const CLOCKS = {
  ranked: { move_ms: 12_000, bank_ms: 120_000 },
  casual: { move_ms: 30_000, bank_ms: 300_000 },
};
export const GRACE_MS = 5_000;                 // network and animation slack, never shown
export const INVITE_TTL_MS = 24 * 3600_000;    // an invite nobody joins expires after a day
export const QUEUE_TTL_MS = 45_000;            // the search page refreshes its place every 15 s
export const LEGACY_STALE_MS = 24 * 3600_000;  // games from before the clock, untouched this long

export function newClock(rated: boolean): Clock {
  const c = rated ? CLOCKS.ranked : CLOCKS.casual;
  return { move_ms: c.move_ms, bank: { "1": c.bank_ms, "-1": c.bank_ms } };
}

// A roll with no legal move is passed by the server. Both boards show it (the dice, then why)
// before the next roll, so the next player's clock starts only after that.
export const PASS_SHOW_MS = 3_400;
export const turnStart = (now: number, passes: number): string => new Date(now + passes * PASS_SHOW_MS).toISOString();

type MatchLike = {
  status: string; turn: number | null; turn_started_at: string | null;
  move_ms: number | null; bank: Record<string, number> | null;
  has_moved: Record<string, boolean> | null; board?: { off: Record<string, number> } | null;
  updated_at?: string | null; created_at?: string | null;
};

const ms = (t: string | null | undefined) => (t ? Date.parse(t) : NaN);

/** When the side to move runs out of time (epoch ms, grace included), or null if no clock runs. */
export function deadline(m: MatchLike): number | null {
  if (m.status !== "active" || !m.turn || !m.turn_started_at || m.move_ms == null || !m.bank) return null;
  const start = ms(m.turn_started_at);
  if (!isFinite(start)) return null;
  return start + m.move_ms + Math.max(0, m.bank[String(m.turn)] ?? 0) + GRACE_MS;
}

export function isExpired(m: MatchLike, now: number): boolean {
  const d = deadline(m);
  return d !== null && now > d;
}

/** Charge the mover for the time this turn took. Returns the new bank and whether the move came too late. */
export function charge(m: MatchLike, now: number): { bank: Record<string, number>; late: boolean } {
  const bank = { ...(m.bank || {}) };
  const d = deadline(m);
  if (d === null || !m.turn) return { bank, late: false };
  const key = String(m.turn);
  const used = now - ms(m.turn_started_at);
  const over = Math.max(0, used - (m.move_ms || 0));
  const left = (bank[key] ?? 0) - over;
  bank[key] = Math.max(0, Math.round(left));
  return { bank, late: now > d };
}

/** Mars on a resignation or a timeout: the loser has no checkers off and the winner has started bearing off. */
export function marsOnConcede(off: Record<string, number>, loser: number): boolean {
  const lo = off[String(loser)] ?? 0, wi = off[String(-loser)] ?? 0;
  return lo === 0 && wi > 0;
}

export type Outcome =
  | { kind: "abort"; reason: "no_first_move" }
  | { kind: "loss"; loser: number; winner: number; mars: boolean; reason: "timeout" | "resign" };

/** What happens when the side to move runs out of time. */
export function timeoutOutcome(m: MatchLike): Outcome {
  const loser = m.turn as number;
  if (!m.has_moved || !m.has_moved[String(loser)]) return { kind: "abort", reason: "no_first_move" };
  const off = (m.board && m.board.off) || {};
  return { kind: "loss", loser, winner: -loser, mars: marsOnConcede(off, loser), reason: "timeout" };
}

/** What happens when a player gives up: before their first move it is called off, after it a loss. */
export function resignOutcome(m: MatchLike, color: number): Outcome {
  if (!m.has_moved || !m.has_moved[String(color)]) return { kind: "abort", reason: "no_first_move" };
  const off = (m.board && m.board.off) || {};
  return { kind: "loss", loser: color, winner: -color, mars: marsOnConcede(off, color), reason: "resign" };
}

/** A game from before the clock existed (no turn_started_at), untouched for a day. */
export function isStaleLegacy(m: MatchLike, now: number): boolean {
  return m.status === "active" && !m.turn_started_at && now - ms(m.updated_at) > LEGACY_STALE_MS;
}
