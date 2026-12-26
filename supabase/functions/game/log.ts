// Game log for online matches (see supabase/game_logs_v2.sql).
// While a match runs, the server writes one match_turns row per turn it rolls:
// the turn a player moved, and every roll a player had to pass. When the match
// ends, the rows become one game_logs row that both players can read.
// No Deno or Supabase imports here, so the unit tests can run it.
import { WHITE } from "./rules.ts";
import type { Step } from "./games.ts";

export type TurnRow = { match_id: string; n: number; player: number; dice: number[]; moves: unknown[] };

// Turn numbers: a pass rolled when the match starts gets 1..6; the turn moved
// with the k-th "move" call (k = roll_nonce before it, from 0) gets 10*(k+1),
// and passes rolled right after it 10*(k+1)+1.. . Unique and in play order.
export const startRows = (matchId: string, skipped: { player: number; dice: number[] }[]): TurnRow[] =>
  skipped.map((s, i) => ({ match_id: matchId, n: i + 1, player: s.player, dice: s.dice.slice(), moves: [] }));

export function moveRows(matchId: string, rollNonce: number, player: number, dice: number[], moves: Step[],
  skipped: { player: number; dice: number[] }[]): TurnRow[] {
  const base = 10 * ((rollNonce || 0) + 1);
  const rows: TurnRow[] = [{
    match_id: matchId, n: base, player, dice: dice.slice(),
    moves,
  }];
  skipped.forEach((s, i) => rows.push({ match_id: matchId, n: base + 1 + i, player: s.player, dice: s.dice.slice(), moves: [] }));
  return rows;
}

// The finished game as a game_logs row. Turns use the same shape as games
// against the computer ({p, d, m}), with p 'w' or 'b'.
export type MatchRow = { id: string; white_id: string; black_id: string; is_rated?: boolean; open_roll?: unknown; game_type?: string };

export function finishedLog(m: MatchRow, rows: { n: number; player: number; dice: number[]; moves: unknown[] }[],
  winner: number, mars: boolean, resignedBy: number | null, endReason?: string, points?: number) {
  const sorted = rows.slice().sort((a, b) => a.n - b.n);
  const turns = sorted.map((r) => ({ p: r.player === WHITE ? "w" : "b", d: r.dice, m: r.moves || [] }));
  return {
    user_id: m.white_id, opponent_id: m.black_id, match_id: m.id,
    source: "online", server_checked: true, game_type: m.game_type || "narde", engine_version: null, level: null,
    result: winner === WHITE ? "win" : "loss", is_mars: mars, points: points || (mars ? 2 : 1),
    resigned: resignedBy !== null, turns, flags: [],
    meta: {
      log: 1, user: "white", winner: winner === WHITE ? "w" : "b",
      resigned_by: resignedBy === null ? null : (resignedBy === WHITE ? "w" : "b"),
      rated: !!m.is_rated, open_roll: m.open_roll || null,
      // how it ended: bear_off | resign | timeout (games called off aren't logged)
      end_reason: endReason || (resignedBy !== null ? "resign" : "bear_off"),
      // false when the match began before logging existed, so early turns are missing
      complete: sorted.length > 0 && sorted[0].n <= 10,
    },
  };
}
