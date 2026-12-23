// Replays a logged game turn by turn and checks every turn is legal for its
// dice, using the engines' own rule code (engine_v3.js for Long Narde,
// bg_engine.js for backgammon). Browser-written logs are untrusted study data,
// so anything that doesn't replay is reported and left out of the study.
//
// Narde turns: {p, d:[d1,d2], m:[{f,t,die,k}]}, f/t counted from the mover's own
//   start (1..24). opts.white names who plays White: 'you' for games against
//   the computer, 'w' for online games.
// Backgammon turns: {p:'you'|'engine', d, m:[{f,t,d,h}]}, 'you' is side 0.
// Returns {ok, error, board, steps:[{i, p, pl, dice, hl, before, after, nLegal}]}.

export function nardeInitial() {
  const pts = new Array(24).fill(0); pts[23] = 15; pts[11] = -15;   // both heads (each side's point 24)
  const off = {}; off[1] = 0; off[-1] = 0; return { pts, off };
}

export function replayNarde(V3, turns, opts = {}) {
  const white = opts.white || 'you';
  let bd = nardeInitial(); const moved = { 1: false, '-1': false }, steps = [];
  for (let i = 0; i < (turns || []).length; i++) {
    const t = turns[i], pl = t.p === white ? 1 : -1, d = t.d || [];
    if (d.length !== 2 || !d.every(x => Number.isInteger(x) && x >= 1 && x <= 6)) return { ok: false, error: `turn ${i}: bad dice`, board: bd, steps };
    const hl = (!moved[pl] && d[0] === d[1] && (d[0] === 3 || d[0] === 4 || d[0] === 6)) ? 2 : 1;
    const legal = V3.generate(bd, pl, d[0], d[1], hl);
    let after = bd;
    try { for (const m of t.m || []) after = V3.applySub(after, pl, { fromRel: m.f, toRel: m.t, die: m.die, kind: m.k }); }
    catch (e) { return { ok: false, error: `turn ${i}: bad move`, board: bd, steps }; }
    if (!(t.m || []).length) { if (legal.length) return { ok: false, error: `turn ${i}: passed with a legal move`, board: bd, steps }; }
    else if (!legal.some(o => V3.key(o.board) === V3.key(after))) return { ok: false, error: `turn ${i}: illegal move for ${d}`, board: bd, steps };
    steps.push({ i, p: t.p, pl, dice: d.slice(), hl, before: bd, after, nLegal: legal.length, moved: { 1: moved[1], '-1': moved[-1] } });
    moved[pl] = true; bd = after;
  }
  return { ok: true, board: bd, steps };
}

export function replayBackgammon(BG, turns) {
  let bd = BG.initial(); const steps = [];
  for (let i = 0; i < (turns || []).length; i++) {
    const t = turns[i], s = t.p === 'you' ? 0 : 1, d = t.d || [];
    if (d.length !== 2 || !d.every(x => Number.isInteger(x) && x >= 1 && x <= 6)) return { ok: false, error: `turn ${i}: bad dice`, board: bd, steps };
    const legal = BG.generate(bd, s, d[0], d[1]);
    let after = bd;
    try { for (const m of t.m || []) after = BG.applySub(after, s, { from: m.f, to: m.t, die: m.d, hit: !!m.h }); }
    catch (e) { return { ok: false, error: `turn ${i}: bad move`, board: bd, steps }; }
    if (!(t.m || []).length) { if (legal.length && legal[0].moves.length) return { ok: false, error: `turn ${i}: passed with a legal move`, board: bd, steps }; }
    else if (!legal.some(o => BG.key(o.board) === BG.key(after))) return { ok: false, error: `turn ${i}: illegal move for ${d}`, board: bd, steps };
    steps.push({ i, p: t.p, s, dice: d.slice(), before: bd, after, nLegal: legal.length });
    bd = after;
  }
  return { ok: true, board: bd, steps };
}
