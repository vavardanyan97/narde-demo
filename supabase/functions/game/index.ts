// ============================================================
// Long Narde — 1v1 server-authoritative game engine (Supabase Edge Function)
//
// The ONLY place the game state may change. The client sends an intent
// (create / join / quick-match / move / resign); the server owns the board,
// rolls the dice with a cryptographic RNG, re-derives the legal moves itself,
// accepts a move only if it's genuinely legal, decides win/mars, and updates
// ELO. Nothing here trusts the browser — that's what makes 1v1 tamper-proof.
//
// It also logs every game move by move (Dec 23, 2026): each turn it rolls goes
// into match_turns, and the finished game into game_logs (see log.ts and
// supabase/game_logs_v2.sql). Logging runs after the reply is sent, and a
// logging failure never changes the game.
//
// Deploy as a function named "game" with index.ts, rules.ts and log.ts.
// Env SUPABASE_URL / SUPABASE_ANON_KEY / SUPABASE_SERVICE_ROLE_KEY are
// injected by Supabase automatically.
// ============================================================
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import {
  BLACK, type Board, canonical, generate, headLimitFor, initialBoard, nextTurn as nextTurnWith,
  terminalRewardWhite, WHITE,
} from "./rules.ts";
import { finishedLog, moveRows, startRows, type TurnRow } from "./log.ts";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

// ---------------- cryptographic dice (unbiased, unpredictable) ------------
function d6(): number {
  const a = new Uint8Array(1);
  do { crypto.getRandomValues(a); } while (a[0] >= 252); // reject to kill modulo bias
  return (a[0] % 6) + 1;
}
const roll = () => [d6(), d6()];
const nextTurn = (board: Board, pl: number, hasMoved: Record<string, boolean>) =>
  nextTurnWith(board, pl, hasMoved, roll);

// Opening roll: each side rolls ONE die, higher starts; ties re-roll.
// Stored on the match so both clients can show the same fair coin-flip.
function openingRoll() {
  let w: number, b: number;
  do { w = d6(); b = d6(); } while (w === b);
  return { w, b, starter: w > b ? WHITE : BLACK };
}

// ---------------- ELO ----------------------------------------------------
function eloDelta(rWin: number, rLose: number, gWin: number, gLose: number) {
  const eWin = 1 / (1 + Math.pow(10, (rLose - rWin) / 400));
  const kWin = gWin < 30 ? 40 : 20, kLose = gLose < 30 ? 40 : 20;
  return {
    win: Math.round(rWin + kWin * (1 - eWin)),
    lose: Math.round(rLose + kLose * (0 - (1 - eWin))),
  };
}

// ---------------- helpers ------------------------------------------------
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });
const code6 = () => {
  const A = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // no confusable chars
  const b = new Uint8Array(6); crypto.getRandomValues(b);
  return Array.from(b, (x) => A[x % A.length]).join("");
};
const pickColor = () => (crypto.getRandomValues(new Uint8Array(1))[0] & 1) ? WHITE : BLACK;

// Run logging after the reply when the runtime allows it, so it adds no wait.
// deno-lint-ignore no-explicit-any
const later = (p: Promise<unknown>) => { const er = (globalThis as any).EdgeRuntime; if (er && er.waitUntil) er.waitUntil(p); else return p; };

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  try {
    const url = Deno.env.get("SUPABASE_URL")!;
    const anon = Deno.env.get("SUPABASE_ANON_KEY")!;
    const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const authHeader = req.headers.get("Authorization") || "";

    // who is calling
    const userClient = createClient(url, anon, { global: { headers: { Authorization: authHeader } } });
    const { data: uData } = await userClient.auth.getUser();
    const uid = uData?.user?.id;
    if (!uid) return json({ error: "not signed in" }, 401);

    // authoritative DB access
    const db = createClient(url, service);
    const body = await req.json().catch(() => ({}));
    const action = body.action as string;

    const loadMatch = async (id: string) => {
      const { data } = await db.from("matches").select("*").eq("id", id).single();
      return data;
    };
    // ---- game log (never allowed to break a game) ----
    const logTurns = (rows: TurnRow[]) => rows.length ? later((async () => {
      try { await db.from("match_turns").upsert(rows, { onConflict: "match_id,n", ignoreDuplicates: true }); }
      catch (e) { console.error("log turns", e); }
    })()) : undefined;
    // deno-lint-ignore no-explicit-any
    const logFinished = (m: any, winner: number, mars: boolean, resignedBy: number | null, last?: TurnRow[]) => later((async () => {
      try {
        if (last && last.length) await db.from("match_turns").upsert(last, { onConflict: "match_id,n", ignoreDuplicates: true });
        const { data: rows } = await db.from("match_turns").select("n,player,dice,moves").eq("match_id", m.id).order("n");
        const { error } = await db.from("game_logs").insert(finishedLog(m, rows || [], winner, mars, resignedBy));
        if (!error) await db.from("match_turns").delete().eq("match_id", m.id);
        else console.error("log game", error.message);
      } catch (e) { console.error("log game", e); }
    })());

    // Finish a match: update the row, apply ELO (if rated), bump each player's
    // profile stats, and write a row into `games` for BOTH players so the game
    // shows up under Profile > Recent games. Returns the updated match row.
    // deno-lint-ignore no-explicit-any
    const finishMatch = async (m: any, winner: number, mars: boolean, resultBoard?: Board) => {
      const winnerId = winner === WHITE ? m.white_id : m.black_id;
      const loserId  = winner === WHITE ? m.black_id : m.white_id;
      const { data: ps } = await db.from("profiles")
        .select("id,username,rating,rating_games,games,wins,losses,mars").in("id", [winnerId, loserId]);
      // deno-lint-ignore no-explicit-any
      const pw = ps?.find((p: any) => p.id === winnerId);
      // deno-lint-ignore no-explicit-any
      const pl = ps?.find((p: any) => p.id === loserId);
      let winNew = pw?.rating ?? null, loseNew = pl?.rating ?? null, winDelta = 0, loseDelta = 0;

      if (m.is_rated && pw && pl) {
        const d = eloDelta(pw.rating, pl.rating, pw.rating_games || 0, pl.rating_games || 0);
        winDelta = d.win - pw.rating; loseDelta = d.lose - pl.rating; winNew = d.win; loseNew = d.lose;
        await db.from("profiles").update({ rating: d.win, rating_games: (pw.rating_games || 0) + 1,
          games: (pw.games || 0) + 1, wins: (pw.wins || 0) + 1, mars: (pw.mars || 0) + (mars ? 1 : 0) }).eq("id", winnerId);
        await db.from("profiles").update({ rating: d.lose, rating_games: (pl.rating_games || 0) + 1,
          games: (pl.games || 0) + 1, losses: (pl.losses || 0) + 1 }).eq("id", loserId);
      } else {
        if (pw) await db.from("profiles").update({ games: (pw.games || 0) + 1, wins: (pw.wins || 0) + 1,
          mars: (pw.mars || 0) + (mars ? 1 : 0) }).eq("id", winnerId);
        if (pl) await db.from("profiles").update({ games: (pl.games || 0) + 1, losses: (pl.losses || 0) + 1 }).eq("id", loserId);
      }

      await db.from("games").insert([
        { user_id: winnerId, opponent: pl?.username || "Opponent", result: "win",
          is_mars: mars, rating_delta: m.is_rated ? winDelta : 0,  new_rating: m.is_rated ? winNew : null },
        { user_id: loserId,  opponent: pw?.username || "Opponent", result: "loss",
          is_mars: mars, rating_delta: m.is_rated ? loseDelta : 0, new_rating: m.is_rated ? loseNew : null },
      ]);

      // deno-lint-ignore no-explicit-any
      const patch: any = { status: "finished", winner, mars, dice: null, updated_at: new Date().toISOString() };
      if (resultBoard) patch.board = { pts: resultBoard.pts, off: resultBoard.off };
      const { data } = await db.from("matches").update(patch).eq("id", m.id).select().single();
      return data;
    };

    // ---- create an invite (friend, casual) ----
    if (action === "create_invite") {
      const color = pickColor();
      const invite = code6();
      const board = initialBoard();
      // deno-lint-ignore no-explicit-any
      const row: any = {
        invite_code: invite, is_rated: false, status: "waiting",
        creator_id: uid, board: { pts: board.pts, off: board.off },
        has_moved: { "1": false, "-1": false },
      };
      if (color === WHITE) row.white_id = uid; else row.black_id = uid;
      const { data, error } = await db.from("matches").insert(row).select().single();
      if (error) return json({ error: error.message }, 400);
      return json({ ok: true, match: data, code: invite });
    }

    // ---- join an invite ----
    if (action === "join_invite") {
      const invite = String(body.code || "").toUpperCase();
      const { data: m } = await db.from("matches").select("*").eq("invite_code", invite).eq("status", "waiting").single();
      if (!m) return json({ error: "game not found" }, 404);
      if (m.creator_id === uid) return json({ error: "that's your own game" }, 400);
      // deno-lint-ignore no-explicit-any
      const patch: any = { status: "active" };
      if (!m.white_id) patch.white_id = uid; else patch.black_id = uid;
      const board = { pts: m.board.pts, off: { [WHITE]: m.board.off["1"], [BLACK]: m.board.off["-1"] } } as Board;
      const hm = { "1": false, "-1": false };
      const op = openingRoll();
      const nt = nextTurn(board, op.starter, hm);
      patch.turn = nt.turn; patch.dice = nt.dice; patch.has_moved = hm;
      patch.open_roll = { w: op.w, b: op.b }; patch.updated_at = new Date().toISOString();
      const { data, error } = await db.from("matches").update(patch).eq("id", m.id).select().single();
      if (error) return json({ error: error.message }, 400);
      logTurns(startRows(m.id, nt.skipped));
      return json({ ok: true, match: data });
    }

    // ---- quick match (ranked): pair with a queued player, else queue ----
    if (action === "quick_join") {
      const { data: me } = await db.from("profiles").select("rating,rating_games").eq("id", uid).single();
      const myRating = me?.rating ?? 1200;
      const { data: q } = await db.from("matchmaking_queue").select("*").neq("user_id", uid).order("enqueued_at", { ascending: true }).limit(1);
      const opp = q && q[0];
      if (opp) {
        await db.from("matchmaking_queue").delete().in("user_id", [uid, opp.user_id]);
        const meWhite = pickColor() === WHITE;
        const board = initialBoard();
        const hm = { "1": false, "-1": false };
        const op = openingRoll();
        const nt = nextTurn(board, op.starter, hm);
        // deno-lint-ignore no-explicit-any
        const row: any = {
          is_rated: true, status: "active", creator_id: opp.user_id,
          white_id: meWhite ? uid : opp.user_id, black_id: meWhite ? opp.user_id : uid,
          board: { pts: board.pts, off: board.off }, turn: nt.turn, dice: nt.dice, has_moved: hm,
          open_roll: { w: op.w, b: op.b },
        };
        const { data, error } = await db.from("matches").insert(row).select().single();
        if (error) return json({ error: error.message }, 400);
        logTurns(startRows(data.id, nt.skipped));
        return json({ ok: true, matched: true, match: data });
      }
      await db.from("matchmaking_queue").upsert({ user_id: uid, rating: myRating, enqueued_at: new Date().toISOString() });
      return json({ ok: true, matched: false, queued: true });
    }

    if (action === "cancel_queue") {
      await db.from("matchmaking_queue").delete().eq("user_id", uid);
      return json({ ok: true });
    }

    // ---- make a move ----
    if (action === "move") {
      const m = await loadMatch(body.match_id);
      if (!m || m.status !== "active") return json({ error: "match not active" }, 400);
      const color = m.white_id === uid ? WHITE : m.black_id === uid ? BLACK : 0;
      if (!color) return json({ error: "not your match" }, 403);
      if (m.turn !== color) return json({ error: "not your turn" }, 409);

      const board = { pts: m.board.pts.slice(), off: { [WHITE]: m.board.off["1"], [BLACK]: m.board.off["-1"] } } as Board;
      const hm = { "1": !!m.has_moved["1"], "-1": !!m.has_moved["-1"] };
      const dice = m.dice as number[];
      const legal = generate(board, color, dice, headLimitFor(hm, color, dice));

      let result = board;
      let played: typeof legal[number]["moves"] = [];
      if (legal.length > 0) {
        const sub = body.board; // client sends the resulting board it chose
        if (!sub || !Array.isArray(sub.pts)) return json({ error: "no board submitted" }, 400);
        const want = { pts: sub.pts, off: { [WHITE]: sub.off["1"] ?? sub.off[1], [BLACK]: sub.off["-1"] ?? sub.off[-1] } } as Board;
        const key = canonical(want);
        const match = legal.find((o) => canonical(o.board) === key);
        if (!match) return json({ error: "illegal move" }, 400); // rejected: not a legal turn
        result = match.board;
        played = match.moves;
      } // else: no legal move for this player — the submit is a pass

      hm[color] = true;
      const term = terminalRewardWhite(result);
      if (term !== null) {
        const winner = term > 0 ? WHITE : BLACK;
        const mars = Math.abs(term) === 2;
        const data = await finishMatch(m, winner, mars, result);
        logFinished(m, winner, mars, null, moveRows(m.id, m.roll_nonce, color, dice, played, []));
        return json({ ok: true, finished: true, match: data });
      }
      const nt = nextTurn(result, -color, hm);
      const { data, error } = await db.from("matches").update({
        board: { pts: result.pts, off: result.off }, turn: nt.turn, dice: nt.dice,
        has_moved: hm, roll_nonce: (m.roll_nonce || 0) + 1, updated_at: new Date().toISOString(),
      }).eq("id", m.id).select().single();
      if (error) return json({ error: error.message }, 400);
      logTurns(moveRows(m.id, m.roll_nonce, color, dice, played, nt.skipped));
      return json({ ok: true, match: data });
    }

    // ---- resign ----
    if (action === "resign") {
      const m = await loadMatch(body.match_id);
      if (!m || m.status !== "active") return json({ error: "match not active" }, 400);
      const color = m.white_id === uid ? WHITE : m.black_id === uid ? BLACK : 0;
      if (!color) return json({ error: "not your match" }, 403);
      const winner = -color;
      // A resignation is a normal 1-point loss for the resigner — never a mars.
      const data = await finishMatch(m, winner, false);
      logFinished(m, winner, false, color);
      return json({ ok: true, finished: true, match: data });
    }

    return json({ error: "unknown action" }, 400);
  } catch (e) {
    return json({ error: String(e) }, 500);
  }
});
