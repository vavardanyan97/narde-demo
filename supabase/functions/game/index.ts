// ============================================================
// Long Narde and backgammon — 1v1 server-authoritative game engine (Supabase Edge Function)
//
// The ONLY place the game state may change. The client sends an intent
// (create / join / quick-match / move / resign); the server owns the board,
// rolls the dice with a cryptographic RNG, re-derives the legal moves itself,
// accepts a move only if it's genuinely legal, decides win/mars, and updates
// ELO. Nothing here trusts the browser — that's what makes 1v1 tamper-proof.
//
// Unfinished games (see clock.ts for the rules): every turn runs on a server
// clock; a player who runs out of time loses, or the game is called off if they
// never made a first move. Expired games, old invites and stale queue entries
// are closed by a sweep that runs alongside every request, so a game whose two
// players both left is still closed the next time anyone plays online.
// Needs supabase/unfinished_games.sql applied first (the clock columns).
//
// It also logs every game move by move (Dec 23, 2026): each turn it rolls goes
// into match_turns, and the finished game into game_logs (see log.ts and
// supabase/game_logs_v2.sql). Logging runs after the reply is sent, and a
// logging failure never changes the game.
//
// Guests (Supabase anonymous sign-in) can play friend games: create, join, move,
// resign, play again. Ranked games need an account. Needs supabase/online_v2.sql.
//
// Deploy as a function named "game" with index.ts, games.ts, rules.ts, backgammon.ts, log.ts and clock.ts.
// Env SUPABASE_URL / SUPABASE_ANON_KEY / SUPABASE_SERVICE_ROLE_KEY are
// injected by Supabase automatically.
// ============================================================
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { BLACK, WHITE } from "./rules.ts";
import { gameOf, typeOf, type Legal } from "./games.ts";
import { finishedLog, moveRows, startRows, type TurnRow } from "./log.ts";
import {
  CLOCKS, newClock, deadline, isExpired, charge, timeoutOutcome, resignOutcome, turnStart,
  INVITE_TTL_MS, QUEUE_TTL_MS, LEGACY_STALE_MS, type Outcome,
} from "./clock.ts";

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
// every answer carries the server's time, so the page can show the clock without trusting the phone's
const json = (body: Record<string, unknown>, status = 200) =>
  new Response(JSON.stringify({ ...body, now: new Date().toISOString() }), { status, headers: { ...CORS, "Content-Type": "application/json" } });
const code6 = () => {
  const A = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // no confusable chars
  const b = new Uint8Array(6); crypto.getRandomValues(b);
  return Array.from(b, (x) => A[x % A.length]).join("");
};
const pickColor = () => (crypto.getRandomValues(new Uint8Array(1))[0] & 1) ? WHITE : BLACK;
const iso = (t: number) => new Date(t).toISOString();
// The columns that start a game between two players: the opening roll, the first turn and the clock.
function opening(type: string, rated: boolean) {
  const g = gameOf(type), state = g.initial(), hm = { "1": false, "-1": false }, op = openingRoll();
  const nt = g.first(state, op, hm, roll);
  return { row: { status: "active", game_type: typeOf(type), is_rated: rated, board: g.store(state), turn: nt.turn, dice: nt.dice, has_moved: hm,
    open_roll: { w: op.w, b: op.b }, updated_at: new Date().toISOString(), ...startClock(rated) }, skipped: nt.skipped };
}
// A clock for a turn that starts now (a new match, or an old one getting its first clock).
const startClock = (rated: boolean) => {
  const c = newClock(rated);
  return { move_ms: c.move_ms, bank: c.bank, turn_started_at: new Date().toISOString() };
};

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
    const guest = !!uData?.user?.is_anonymous;

    // authoritative DB access
    const db = createClient(url, service);
    const body = await req.json().catch(() => ({}));
    const action = body.action as string;

    const loadMatch = async (id: string) => {
      const { data } = await db.from("matches").select("*").eq("id", id).single();
      return data;
    };
    const activeMatchOf = async (userId: string) => {
      const { data } = await db.from("matches").select("*").eq("status", "active")
        .or(`white_id.eq.${userId},black_id.eq.${userId}`).order("created_at", { ascending: false }).limit(1);
      return data && data[0];
    };
    // ---- game log (never allowed to break a game) ----
    const logTurns = (rows: TurnRow[]) => rows.length ? later((async () => {
      try { await db.from("match_turns").upsert(rows, { onConflict: "match_id,n", ignoreDuplicates: true }); }
      catch (e) { console.error("log turns", e); }
    })()) : undefined;
    // deno-lint-ignore no-explicit-any
    const logFinished = (m: any, winner: number, points: number, resignedBy: number | null, last?: TurnRow[], endReason?: string) => later((async () => {
      try {
        if (last && last.length) await db.from("match_turns").upsert(last, { onConflict: "match_id,n", ignoreDuplicates: true });
        const { data: rows } = await db.from("match_turns").select("n,player,dice,moves").eq("match_id", m.id).order("n");
        const { error } = await db.from("game_logs").insert(finishedLog(m, rows || [], winner, points >= 2, resignedBy, endReason, points));
        if (!error) await db.from("match_turns").delete().eq("match_id", m.id);
        else console.error("log game", error.message);
      } catch (e) { console.error("log game", e); }
    })());

    // Finish a match. The row is claimed first (only one request can move it out
    // of "active"), so a game can never be scored or logged twice. Then ELO (if
    // rated), each player's profile stats, a row in `games` for both players, and
    // the move-by-move log. `reason`: bear_off | resign | timeout.
    // deno-lint-ignore no-explicit-any
    const finishMatch = async (m: any, winner: number, points: number, reason: string, resultBoard?: Record<string, unknown>, last?: TurnRow[]) => {
      const mars = points >= 2, type = typeOf(m.game_type), bg = type === "backgammon";
      // deno-lint-ignore no-explicit-any
      const patch: any = { status: "finished", winner, mars, points, dice: null, end_reason: reason, updated_at: new Date().toISOString() };
      if (resultBoard) patch.board = resultBoard;
      const { data: claimed } = await db.from("matches").update(patch).eq("id", m.id).eq("status", "active").select();
      if (!claimed || !claimed.length) return await loadMatch(m.id); // someone else finished it first

      const winnerId = winner === WHITE ? m.white_id : m.black_id;
      const loserId  = winner === WHITE ? m.black_id : m.white_id;
      const { data: ps } = await db.from("profiles")
        .select("id,username,is_guest,rating,rating_games,games,wins,losses,mars").in("id", [winnerId, loserId]);
      // deno-lint-ignore no-explicit-any
      const pw = ps?.find((p: any) => p.id === winnerId);
      // deno-lint-ignore no-explicit-any
      const pl = ps?.find((p: any) => p.id === loserId);
      let winNew = pw?.rating ?? null, loseNew = pl?.rating ?? null, winDelta = 0, loseDelta = 0;

      if (bg) {
        // backgammon has its own rating and totals (game_ratings)
        const { data: gr } = await db.from("game_ratings").select("*").eq("game_type", type).in("user_id", [winnerId, loserId]);
        // deno-lint-ignore no-explicit-any
        const of = (id: string) => gr?.find((g: any) => g.user_id === id) || { user_id: id, game_type: type, rating: 1500, peak_rating: 1500, games: 0, wins: 0, gammons: 0 };
        const w = of(winnerId), l = of(loserId); winNew = w.rating; loseNew = l.rating;
        if (m.is_rated) {
          const d = eloDelta(w.rating, l.rating, w.games || 0, l.games || 0);
          winDelta = d.win - w.rating; loseDelta = d.lose - l.rating; winNew = d.win; loseNew = d.lose;
        }
        const at = new Date().toISOString(), rows = [];
        if (!pw?.is_guest) rows.push({ user_id: winnerId, game_type: type, rating: winNew, peak_rating: Math.max(w.peak_rating || winNew, winNew),
          games: (w.games || 0) + 1, wins: (w.wins || 0) + 1, gammons: (w.gammons || 0) + (mars ? 1 : 0), updated_at: at });
        if (!pl?.is_guest) rows.push({ user_id: loserId, game_type: type, rating: loseNew, peak_rating: l.peak_rating || loseNew,
          games: (l.games || 0) + 1, wins: l.wins || 0, gammons: l.gammons || 0, updated_at: at });
        if (rows.length) await db.from("game_ratings").upsert(rows, { onConflict: "user_id,game_type" });
      } else if (m.is_rated && pw && pl) {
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

      // the history belongs to accounts: a guest has none to read it from
      const hist = [
        { user_id: winnerId, game_type: type, opponent: pl?.username || "Guest", result: "win", end_reason: reason,
          is_mars: mars, rating_delta: winDelta, new_rating: m.is_rated ? winNew : null },
        { user_id: loserId, game_type: type, opponent: pw?.username || "Guest", result: "loss", end_reason: reason,
          is_mars: mars, rating_delta: loseDelta, new_rating: m.is_rated ? loseNew : null },
      ].filter((_, i) => !(i ? pl : pw)?.is_guest);
      if (hist.length) await db.from("games").insert(hist);
      logFinished(m, winner, points, reason === "resign" ? -winner : null, last, reason);
      return claimed[0];
    };
    // Call a game off: no winner, no rating change, nothing added to anyone's
    // stats or history. Its few logged turns are dropped.
    // deno-lint-ignore no-explicit-any
    const abortMatch = async (m: any, reason: string) => {
      const { data } = await db.from("matches").update({ status: "aborted", winner: null, dice: null, end_reason: reason,
        updated_at: new Date().toISOString() }).eq("id", m.id).eq("status", "active").select();
      if (data && data.length) later((async () => { try { await db.from("match_turns").delete().eq("match_id", m.id); } catch (_e) { /* ignore */ } })());
      return (data && data[0]) || await loadMatch(m.id);
    };
    // deno-lint-ignore no-explicit-any
    const applyOutcome = (m: any, o: Outcome) =>
      o.kind === "abort" ? abortMatch(m, o.reason) : finishMatch(m, o.winner, o.mars ? 2 : 1, o.reason);

    // Close what was left behind. Runs alongside every request and never blocks it.
    const sweep = async () => {
      const now = Date.now();
      await db.from("matches").update({ status: "expired", end_reason: "expired", updated_at: iso(now) })
        .eq("status", "waiting").lt("created_at", iso(now - INVITE_TTL_MS));
      await db.from("matchmaking_queue").delete().lt("enqueued_at", iso(now - QUEUE_TTL_MS));
      await db.from("matches").update({ status: "aborted", end_reason: "abandoned", dice: null, updated_at: iso(now) })
        .eq("status", "active").is("turn_started_at", null).lt("updated_at", iso(now - LEGACY_STALE_MS));
      // the shortest possible allowance is the ranked one; anything that started later can't be over yet
      const { data: old } = await db.from("matches").select("*").eq("status", "active")
        .not("turn_started_at", "is", null).lt("turn_started_at", iso(now - CLOCKS.ranked.move_ms)).limit(20);
      for (const m of old || []) if (isExpired(m, Date.now())) await applyOutcome(m, timeoutOutcome(m));
    };
    later(sweep().catch((e) => console.error("sweep", e)));
    // now and then, forget guests who haven't been here for a month
    if (crypto.getRandomValues(new Uint8Array(1))[0] === 0) later((async () => { try { await db.rpc("cleanup_guests"); } catch (e) { console.error("guests", e); } })());

    // ---- create an invite (friend, casual) ----
    if (action === "create_invite") {
      const cur = await activeMatchOf(uid);
      if (cur) return json({ ok: true, resumed: true, match: cur });
      // one open invite at a time: an older one of yours is withdrawn
      await db.from("matches").update({ status: "expired", end_reason: "cancelled", updated_at: new Date().toISOString() })
        .eq("creator_id", uid).eq("status", "waiting");
      const color = pickColor();
      const invite = code6();
      const type = typeOf(body.game), g = gameOf(type);
      // deno-lint-ignore no-explicit-any
      const row: any = {
        invite_code: invite, is_rated: false, status: "waiting", game_type: type,
        creator_id: uid, board: g.store(g.initial()),
        has_moved: { "1": false, "-1": false },
      };
      if (color === WHITE) row.white_id = uid; else row.black_id = uid;
      const { data, error } = await db.from("matches").insert(row).select().single();
      if (error) return json({ error: error.message }, 400);
      return json({ ok: true, match: data, code: invite });
    }

    if (action === "cancel_invite") {
      await db.from("matches").update({ status: "expired", end_reason: "cancelled", updated_at: new Date().toISOString() })
        .eq("creator_id", uid).eq("status", "waiting");
      return json({ ok: true });
    }

    // ---- join an invite ----
    if (action === "join_invite") {
      const cur = await activeMatchOf(uid);
      if (cur) return json({ ok: true, resumed: true, match: cur });
      const invite = String(body.code || "").toUpperCase();
      const { data: m } = await db.from("matches").select("*").eq("invite_code", invite).eq("status", "waiting").single();
      if (!m || Date.now() - Date.parse(m.created_at) > INVITE_TTL_MS) return json({ error: "game not found" }, 404);
      if (m.creator_id === uid) return json({ error: "that's your own game" }, 400);
      if (await activeMatchOf(m.creator_id)) return json({ error: "your friend is already in another game" }, 409);
      const o = opening(m.game_type, false);
      const patch = { ...o.row, ...(m.white_id ? { black_id: uid } : { white_id: uid }) };
      const { data, error } = await db.from("matches").update(patch).eq("id", m.id).eq("status", "waiting").select().single();
      if (error || !data) return json({ error: error ? error.message : "game not found" }, 400);
      logTurns(startRows(m.id, o.skipped));
      return json({ ok: true, match: data });
    }

    // ---- play a friend again: the first to ask waits, the second starts the game ----
    if (action === "rematch") {
      const m = await loadMatch(body.match_id);
      if (!m || (m.white_id !== uid && m.black_id !== uid)) return json({ error: "not your match" }, 403);
      if (m.is_rated || !m.white_id || !m.black_id || (m.status !== "finished" && m.status !== "aborted")) return json({ error: "match not active" }, 400);
      if (m.next_match) return json({ ok: true, match: await loadMatch(m.next_match) });
      const other = m.white_id === uid ? m.black_id : m.white_id;
      const cur = await activeMatchOf(uid);
      if (cur) return json({ ok: true, match: cur });
      if (await activeMatchOf(other)) return json({ error: "your friend is already in another game" }, 409);
      if (m.rematch_by !== other) {
        await db.from("matches").update({ rematch_by: uid, updated_at: new Date().toISOString() }).eq("id", m.id).is("next_match", null);
        // both may have asked in the same moment: whoever reads the other's request starts the game
        const again = await loadMatch(m.id);
        if (again.next_match) return json({ ok: true, match: await loadMatch(again.next_match) });
        return json({ ok: true, waiting: true, match: again });
      }
      const id = crypto.randomUUID();
      const { data: won } = await db.from("matches").update({ next_match: id, updated_at: new Date().toISOString() }).eq("id", m.id).is("next_match", null).select();
      if (!won || !won.length) return json({ ok: true, match: await loadMatch((await loadMatch(m.id)).next_match) });
      const o = opening(m.game_type, false);
      const { data, error } = await db.from("matches").insert({ id, ...o.row, creator_id: uid, white_id: m.black_id, black_id: m.white_id }).select().single();
      if (error || !data) { await db.from("matches").update({ next_match: null }).eq("id", m.id); return json({ error: "game not found" }, 400); }
      logTurns(startRows(id, o.skipped));
      return json({ ok: true, match: data });
    }

    // ---- quick match (ranked): pair with a queued player, else queue ----
    // The search page calls this again every 15 s while it is open: that keeps
    // its place in the queue and retries the pairing.
    if (action === "quick_join") {
      const cur = await activeMatchOf(uid);
      if (cur) {
        await db.from("matchmaking_queue").delete().eq("user_id", uid);
        return json({ ok: true, matched: true, resumed: true, match: cur });
      }
      if (guest) return json({ error: "ranked needs an account" }, 403);
      const type = typeOf(body.game);
      const { data: me } = type === "backgammon"
        ? await db.from("game_ratings").select("rating").eq("user_id", uid).eq("game_type", type).single()
        : await db.from("profiles").select("rating").eq("id", uid).single();
      const myRating = me?.rating ?? 1500;
      const { data: q } = await db.from("matchmaking_queue").select("*").eq("game_type", type).neq("user_id", uid)
        .gt("enqueued_at", iso(Date.now() - QUEUE_TTL_MS)).order("enqueued_at", { ascending: true }).limit(5);
      for (const opp of q || []) {
        // take the opponent out of the queue; if someone else already took them, try the next one
        const { data: took } = await db.from("matchmaking_queue").delete().eq("user_id", opp.user_id).select();
        if (!took || !took.length) continue;
        if (await activeMatchOf(opp.user_id)) continue;
        await db.from("matchmaking_queue").delete().eq("user_id", uid);
        const meWhite = pickColor() === WHITE;
        const o = opening(type, true);
        const row = { ...o.row, creator_id: opp.user_id, white_id: meWhite ? uid : opp.user_id, black_id: meWhite ? opp.user_id : uid };
        const { data, error } = await db.from("matches").insert(row).select().single();
        if (error) return json({ error: error.message }, 400);
        logTurns(startRows(data.id, o.skipped));
        return json({ ok: true, matched: true, match: data });
      }
      await db.from("matchmaking_queue").upsert({ user_id: uid, game_type: type, rating: myRating, enqueued_at: new Date().toISOString() });
      return json({ ok: true, matched: false, queued: true });
    }

    if (action === "cancel_queue") {
      await db.from("matchmaking_queue").delete().eq("user_id", uid);
      return json({ ok: true });
    }

    // ---- make a move ----
    if (action === "move") {
      const m = await loadMatch(body.match_id);
      if (!m || m.status !== "active") return json({ error: "match not active", match: m || null }, 400);
      const color = m.white_id === uid ? WHITE : m.black_id === uid ? BLACK : 0;
      if (!color) return json({ error: "not your match" }, 403);
      if (m.turn !== color) return json({ error: "not your turn" }, 409);

      // the clock: a move that arrives after the time ran out loses on time instead
      const clk = charge(m, Date.now());
      if (clk.late) {
        const data = await applyOutcome(m, timeoutOutcome(m));
        return json({ ok: true, finished: true, match: data });
      }

      const g = gameOf(m.game_type), state = g.read(m.board);
      const hm = { "1": !!m.has_moved["1"], "-1": !!m.has_moved["-1"] };
      const dice = m.dice as number[];
      const legal = g.legal(state, color, dice, hm);

      let result = state;
      let played: Legal["steps"] = [];
      if (legal.length > 0) {
        const key = g.keyOf(body.board); // the page sends the resulting board it chose
        if (key === null) return json({ error: "no board submitted" }, 400);
        const match = legal.find((o) => o.key === key);
        if (!match) return json({ error: "illegal move" }, 400); // rejected: not a legal turn
        result = match.state;
        played = match.steps;
      } // else: no legal move for this player — the submit is a pass

      hm[color] = true;
      // the steps travel with the board, so the other page can show them
      const stored = { ...g.store(result), last: { p: color, m: played } };
      const over = g.end(result);
      if (over) {
        const data = await finishMatch(m, over.winner, over.points, "bear_off", stored, moveRows(m.id, m.roll_nonce, color, dice, played, []));
        return json({ ok: true, finished: true, match: data });
      }
      const nt = g.next(result, -color, hm, roll);
      const { data, error } = await db.from("matches").update({
        // rolls that were passed on the way to this turn travel with the board, so both players see them
        board: { ...stored, ...(nt.skipped.length ? { passed: nt.skipped } : {}) }, turn: nt.turn, dice: nt.dice,
        has_moved: hm, roll_nonce: (m.roll_nonce || 0) + 1, updated_at: new Date().toISOString(),
        // a game from before the clock gets one from its next move on
        ...(m.move_ms == null ? (({ turn_started_at: _t, ...c }) => c)(startClock(!!m.is_rated)) : { bank: clk.bank }),
        turn_started_at: turnStart(Date.now(), nt.skipped.length),
        // only one write per turn: if the row changed underneath us (a timeout, a double tap), nothing is applied
      }).eq("id", m.id).eq("status", "active").eq("roll_nonce", m.roll_nonce || 0).select();
      if (error) return json({ error: error.message }, 400);
      if (!data || !data.length) return json({ error: "the game changed, please try again", match: await loadMatch(m.id) }, 409);
      logTurns(moveRows(m.id, m.roll_nonce, color, dice, played, nt.skipped));
      return json({ ok: true, match: data[0] });
    }

    // ---- the side to move ran out of time: either player may report it, the server checks ----
    if (action === "claim_timeout") {
      const m = await loadMatch(body.match_id);
      if (!m) return json({ error: "match not found" }, 404);
      if (m.white_id !== uid && m.black_id !== uid) return json({ error: "not your match" }, 403);
      if (m.status !== "active") return json({ ok: true, finished: true, match: m });
      if (!isExpired(m, Date.now())) return json({ error: "time is not up yet", deadline: deadline(m), match: m }, 409);
      const data = await applyOutcome(m, timeoutOutcome(m));
      return json({ ok: true, finished: true, match: data });
    }

    // ---- resign (or leave before your first move, which calls the game off) ----
    // Resigning always counts as mars: 2 points, as it does against the computer.
    if (action === "resign") {
      const m = await loadMatch(body.match_id);
      if (!m || m.status !== "active") return json({ error: "match not active", match: m || null }, 400);
      const color = m.white_id === uid ? WHITE : m.black_id === uid ? BLACK : 0;
      if (!color) return json({ error: "not your match" }, 403);
      const data = await applyOutcome(m, resignOutcome(m, color));
      return json({ ok: true, finished: true, match: data });
    }

    return json({ error: "unknown action" }, 400);
  } catch (e) {
    return json({ error: String(e) }, 500);
  }
});
