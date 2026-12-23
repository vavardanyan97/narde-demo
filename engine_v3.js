/* Long Narde Engine v3 — neural-net evaluation + 2-ply expectimax.
   Board format is the same as game.html: {pts:[24 signed], off:{1:n, -1:n}}.
   Trained by TD(lambda) self-play in C++ (long-narde-engine/cpp). The C++ and
   this JS port are checked against each other on fixed positions (features,
   net outputs and chosen moves) by long-narde-engine/cpp/check_js.mjs.
   API: NardeV3.load(url) -> Promise; NardeV3.ready(); NardeV3.choose(bd,pl,dice,hl)
        -> {moves, board} or null. */
(function (root) {
  'use strict';
  var WHITE = 1, BLACK = -1, HEAD = 24;
  var PHYS = { 1: new Int8Array(25), '-1': new Int8Array(25) }, REL = { 1: new Int8Array(24), '-1': new Int8Array(24) };
  for (var r = 1; r <= 24; r++) { PHYS[1][r] = r - 1; PHYS[-1][r] = (r - 1 + 12) % 24; }
  for (var p = 0; p < 24; p++) { REL[1][p] = p + 1; REL[-1][p] = (((p - 12) % 24) + 24) % 24 + 1; }

  function at(bd, pl, r) { var v = bd.pts[PHYS[pl][r]] * pl; return v > 0 ? v : 0; }
  function oppAt(bd, pl, r) { return bd.pts[PHYS[pl][r]] * pl < 0; }
  function pip(bd, pl) { var s = 0; for (var r = 1; r <= 24; r++) s += r * at(bd, pl, r); return s; }
  function canBearOff(bd, pl) { for (var r = 7; r <= 24; r++) if (at(bd, pl, r)) return false; return true; }
  function term(bd) { if (bd.off[WHITE] === 15) return bd.off[BLACK] === 0 ? 2 : 1; if (bd.off[BLACK] === 15) return bd.off[WHITE] === 0 ? -2 : -1; return null; }
  function key(bd) { return bd.pts.join(',') + '|' + bd.off[WHITE] + '|' + bd.off[BLACK]; }
  function applySub(bd, pl, s) { var nb = { pts: bd.pts.slice(), off: {} }; nb.off[WHITE] = bd.off[WHITE]; nb.off[BLACK] = bd.off[BLACK];
    nb.pts[PHYS[pl][s.fromRel]] -= pl; if (s.kind === 'off') nb.off[pl] += 1; else nb.pts[PHYS[pl][s.toRel]] += pl; return nb; }
  function violatesPrime(bd, pl) { var opp = -pl, owned = new Array(26).fill(false), minpos = 99, any = false;
    for (var p = 0; p < 24; p++) { var v = bd.pts[p]; if (!v) continue; var ro = REL[opp][p]; if (v * pl > 0) owned[ro] = true; else { any = true; if (ro < minpos) minpos = ro; } }
    if (!any || bd.off[opp] > 0) return false;
    for (var s = 1; s < 20; s++) if (owned[s] && owned[s + 1] && owned[s + 2] && owned[s + 3] && owned[s + 4] && owned[s + 5] && minpos > s + 5) return true;
    return false; }
  function subs(bd, pl, die) { var out = [], bear = true, hi = 0;
    for (var r = 24; r >= 1; r--) if (at(bd, pl, r)) { if (!hi) hi = r; if (r > 6) bear = false; }
    for (r = 1; r <= 24; r++) { if (!at(bd, pl, r)) continue; var t = r - die;
      if (t >= 1) { if (!oppAt(bd, pl, t)) out.push({ fromRel: r, die: die, kind: 'move', toRel: t }); }
      else if (bear && (r === die || (r < die && r === hi))) out.push({ fromRel: r, die: die, kind: 'off', toRel: 0 }); }
    return out; }
  // all maximal legal turns, one entry per distinct resulting board (same rules as game.html generate)
  function generate(bd, pl, d1, d2, hl, noMoves) {
    var dbl = d1 === d2, pool = dbl ? [d1, d1, d1, d1] : [d1, d2], raw = [];
    (function expand(b, pool, headUsed, acc, maxsrc) {
      if (!pool.length) { raw.push({ moves: acc, board: b }); return; }
      var extended = false, tried = {};
      for (var i = 0; i < pool.length; i++) { var die = pool[i]; if (tried[die]) continue; tried[die] = 1;
        var rest = pool.slice(0, i).concat(pool.slice(i + 1)), ss = subs(b, pl, die);
        for (var j = 0; j < ss.length; j++) { var s = ss[j], isHead = s.fromRel === HEAD; if (isHead && headUsed + 1 > hl) continue;
          extended = true; if (dbl && s.fromRel > maxsrc) continue;
          expand(applySub(b, pl, s), rest, headUsed + (isHead ? 1 : 0), noMoves ? acc + 1 : acc.concat([s]), dbl ? s.fromRel : 99); } }
      if (!extended) raw.push({ moves: acc, board: b });
    })(bd, pool, 0, noMoves ? 0 : [], 99);
    var maxLen = -1, i;
    if (noMoves) for (i = 0; i < raw.length; i++) raw[i].n = raw[i].moves; else for (i = 0; i < raw.length; i++) raw[i].n = raw[i].moves.length;
    for (i = 0; i < raw.length; i++) { if (violatesPrime(raw[i].board, pl)) raw[i].bad = true; else if (raw[i].n > maxLen) maxLen = raw[i].n; }
    if (maxLen <= 0) return [];
    var hiRule = false, hi = Math.max(d1, d2);
    // the higher-die rule only matters for non-doubles with one playable die; it needs the moves
    if (!dbl && maxLen === 1 && noMoves) return generate(bd, pl, d1, d2, hl, false);
    if (!dbl && maxLen === 1) for (i = 0; i < raw.length; i++) if (!raw[i].bad && raw[i].n === 1 && raw[i].moves[0].die === hi) hiRule = true;
    var seen = {}, res = [];
    for (i = 0; i < raw.length; i++) { var o = raw[i]; if (o.bad || o.n !== maxLen) continue; if (hiRule && o.moves[0].die !== hi) continue;
      var k = key(o.board); if (seen[k]) continue; seen[k] = 1; res.push(o); }
    return res;
  }

  // ---- features (same as C++ encode in cpp/net.hpp) ----
  function blockCalc(block, atv) { var longest = 0, trapped = 0, restr = 0, front = 0, roMax = 0;
    for (var k = 2; k <= 24; k++) { var n = atv[k]; if (!n) continue; if (k > roMax) roMax = k; var run = 0, blk = 0, consec = true;
      for (var d = 1; d <= 6; d++) { if (k - d >= 1 && block[k - d]) { blk++; if (consec) run++; } else consec = false; }
      if (run > longest) longest = run; if (run >= 6) trapped += n; restr += n * blk; }
    if (roMax) for (d = 1; d <= 6; d++) if (roMax - d >= 1 && block[roMax - d]) front++;
    return [longest, trapped, front, restr]; }

  var NF = 236, X = new Float32Array(NF);
  var OWN = new Int32Array(26), OPP = new Int32Array(26), OWNO = new Int32Array(26), OPPO = new Int32Array(26), OBL = new Int32Array(26);
  var STK = [0, 0, 0, 0.15, 0.4, 0.85, 1.6];
  // block score of the side whose occupied points (in the victim's frame) are `blk`, against victim counts `vic`
  function bscore(blk, vic) { var val = 0; for (var ro = 2; ro <= 24; ro++) { var n = vic[ro]; if (!n) continue; var run = 0;
      for (var k = 1; k <= 6; k++) { if (ro - k >= 1 && blk[ro - k]) run++; else break; } val += n * run * 0.25; if (run >= 6) val += n * 1.2; } return val; }
  function longest(blk) { var best = 0, run = 0; for (var r = 1; r <= 24; r++) { if (blk[r]) { run++; if (run > best) best = run; } else run = 0; } return best; }
  // trap risk, stuck and move-deficit (as felt by the side with counts `mine`, blocked by `blk`, both in that side's frame)
  function pressure(mine, blk, out) { var trap = 0, stk = 0, def = 0;
    for (var r = 1; r <= 24; r++) { var c = mine[r]; if (!c) continue; var bl = 0;
      for (var d = 1; d <= 6; d++) { if (r - d >= 1 && blk[r - d]) { bl++; def += c * ((7 - d) / 6); } }
      if (r >= 13) trap += c * bl; if (bl >= 3) stk += c * STK[bl]; }
    out[0] = trap; out[1] = stk; out[2] = def; }
  var PR1 = [0, 0, 0], PR2 = [0, 0, 0];
  function encode(bd, pl) {
    var o = -pl, own = OWN, opp = OPP, ownO = OWNO, oppO = OPPO, x = X, i = 0, r;
    own.fill(0); opp.fill(0); ownO.fill(0); oppO.fill(0);
    var relP = REL[pl], relO = REL[o];
    var myPip = 0, opPip = 0, myCross = 0, opCross = 0, myHome = 0, opHome = 0, myHi = 0, myLo = 0, opHi = 0, opLo = 0, myTop = 0, opTop = 0, myD = 0, opD = 0, myOver = 0, opOver = 0, myBear = 1, opBear = 1;
    for (var p = 0; p < 24; p++) { var v = bd.pts[p]; if (!v) continue; var c = v * pl, ro;
      if (c > 0) { r = relP[p]; own[r] = c; ownO[relO[p]] = 1; myPip += r * c; myCross += ((r - 1) / 6 | 0) * c; if (r <= 6) myHome += c;
        if (r >= 4 && r <= 6) myHi += c; else if (r <= 3) myLo += c; if (r > myTop) myTop = r; myD++; if (c > 3) myOver += c - 3; if (r > 6) myBear = 0; }
      else { var cc = -c; r = relP[p]; ro = relO[p]; opp[r] = cc; oppO[ro] = cc; opPip += ro * cc; opCross += ((ro - 1) / 6 | 0) * cc; if (ro <= 6) opHome += cc;
        if (ro >= 4 && ro <= 6) opHi += cc; else if (ro <= 3) opLo += cc; if (ro > opTop) opTop = ro; opD++; if (cc > 3) opOver += cc - 3; if (ro > 6) opBear = 0; } }
    var obl = OBL; for (r = 0; r < 26; r++) obl[r] = opp[r] ? 1 : 0;
    var a = blockCalc(ownO, oppO), b = blockCalc(obl, own);
    for (r = 1; r <= 24; r++) { var n = own[r]; x[i++] = n >= 1 ? 1 : 0; x[i++] = n >= 2 ? 1 : 0; x[i++] = n >= 3 ? 1 : 0; x[i++] = n > 3 ? (n - 3) / 12 : 0;
      n = opp[r]; x[i++] = n >= 1 ? 1 : 0; x[i++] = n >= 2 ? 1 : 0; x[i++] = n >= 3 ? 1 : 0; x[i++] = n > 3 ? (n - 3) / 12 : 0; }
    x[i++] = bd.off[pl] / 15; x[i++] = bd.off[o] / 15; x[i++] = myPip / 167; x[i++] = opPip / 167; x[i++] = (167 - myPip) / 167; x[i++] = (167 - opPip) / 167;
    x[i++] = myBear; x[i++] = opBear; x[i++] = myCross / 45; x[i++] = opCross / 45; x[i++] = a[0] / 6; x[i++] = b[0] / 6; x[i++] = a[1] / 15; x[i++] = b[1] / 15;
    x[i++] = myHome / 15; x[i++] = opHome / 15; x[i++] = myTop / 24; x[i++] = opTop / 24; x[i++] = a[2] / 6; x[i++] = b[2] / 6; x[i++] = a[3] / 90; x[i++] = b[3] / 90;
    x[i++] = myD / 15; x[i++] = opD / 15; x[i++] = myOver / 12; x[i++] = opOver / 12; x[i++] = myHi / 15; x[i++] = myLo / 15; x[i++] = opHi / 15; x[i++] = opLo / 15;
    // strategic terms: pl's blocks are ownO (opp frame), opp's blocks are obl (pl frame)
    pressure(own, obl, PR1);      // what pl suffers: trap, stuck, and opp's move-deficit on pl
    pressure(oppO, ownO, PR2);    // what opp suffers
    x[i++] = bscore(ownO, oppO) / 10; x[i++] = bscore(obl, own) / 10; x[i++] = longest(ownO) / 6; x[i++] = longest(obl) / 6;
    x[i++] = PR1[1] / 10; x[i++] = PR2[1] / 10; x[i++] = PR1[0] / 40; x[i++] = PR2[0] / 40;
    x[i++] = PR2[2] / 40; x[i++] = PR1[2] / 40;
    var opBack = 0; for (r = 24; r >= 1; r--) if (oppO[r]) { opBack = r; break; }
    var contact = 0; for (r = 1; r <= 24; r++) if (own[r] && (((r + 11) % 24) + 1) < opBack) { contact = 1; break; }
    x[i++] = contact; x[i++] = (myPip - opPip) / 50; x[i++] = myD / 15; x[i++] = opD / 15;
    return x;
  }

  var NET = null, HID = null;
  function setWeights(w) { // w: {nf, h, nout, W1 (nf*h, row = input), b1, W2 (nout*h), b2}
    if (w.nf !== NF || w.nout !== 3) throw new Error('engine v3: wrong weights shape');
    NET = { H: w.h, W1: Float32Array.from(w.W1), b1: Float32Array.from(w.b1), W2: Float32Array.from(w.W2), b2: Float32Array.from(w.b2) };
    HID = new Float32Array(w.h); }
  function probs(bd, pl) { var x = encode(bd, pl), H = NET.H, W1 = NET.W1, hid = HID, h, i;
    for (h = 0; h < H; h++) hid[h] = NET.b1[h];
    for (i = 0; i < NF; i++) { var xi = x[i]; if (xi === 0) continue; var off = i * H; for (h = 0; h < H; h++) hid[h] += xi * W1[off + h]; }
    for (h = 0; h < H; h++) hid[h] = Math.tanh(hid[h]);
    var out = [0, 0, 0]; for (var k = 0; k < 3; k++) { var z = NET.b2[k], o2 = k * H; for (h = 0; h < H; h++) z += NET.W2[o2 + h] * hid[h]; out[k] = 1 / (1 + Math.exp(-z)); }
    return out; }
  function equity(bd, pl) { var t = term(bd); if (t !== null) return pl === WHITE ? t : -t; var o = probs(bd, pl); return 2 * o[0] - 1 + o[1] - o[2]; }
  // average over all 21 opponent rolls; returns null if `deadline` (ms) passes first
  function replyAvg(bd, pl, deadline) { var opp = -pl, tot = 0;
    for (var d1 = 1; d1 <= 6; d1++) for (var d2 = d1; d2 <= 6; d2++) { if (deadline && Date.now() > deadline) return null;
      var w = d1 === d2 ? 1 / 36 : 2 / 36, tv = generate(bd, opp, d1, d2, 1, true), val;
      if (!tv.length) val = equity(bd, pl);
      else { var best = -1e18; for (var i = 0; i < tv.length; i++) { var v = equity(tv[i].board, opp); if (v > best) best = v; } val = -best; }
      tot += w * val; }
    return tot; }

  // like replyAvg, but returns pl's [P(win), P(mars win), P(mars loss)] averaged over opponent rolls
  function replyProbs(bd, pl) { var opp = -pl, acc = [0, 0, 0];
    for (var d1 = 1; d1 <= 6; d1++) for (var d2 = d1; d2 <= 6; d2++) { var w = d1 === d2 ? 1 / 36 : 2 / 36, tv = generate(bd, opp, d1, d2, 1, true), q;
      if (!tv.length) q = probsOrTerm(bd, pl);
      else { var best = -1e18, bp = null; for (var i = 0; i < tv.length; i++) { var p = probsOrTerm(tv[i].board, opp), e = 2 * p[0] - 1 + p[1] - p[2]; if (e > best) { best = e; bp = p; } }
        q = [1 - bp[0], bp[2], bp[1]]; }
      acc[0] += w * q[0]; acc[1] += w * q[1]; acc[2] += w * q[2]; }
    return acc; }
  function probsOrTerm(bd, pl) { var t = term(bd); if (t === null) return probs(bd, pl); var r = pl === WHITE ? t : -t; return [r > 0 ? 1 : 0, r === 2 ? 1 : 0, r === -2 ? 1 : 0]; }
  function eqOf(p) { return 2 * p[0] - 1 + p[1] - p[2]; }

  /* Grade one turn for the game review. played: the board after the move that was
     made. Looks at the top `top` moves by 1-ply plus the played move, each at 2-ply
     (every opponent roll and best reply). Returns null for forced turns and turns where every move scores the same.
     loss = points (mars counts 2) given up versus the best move found. */
  function analyzeTurn(bd, pl, dice, hl, played, top) {
    var tv = generate(bd, pl, dice[0], dice[1], hl); if (tv.length < 2) return null;
    var pk = key(played), pi = -1, i;
    for (i = 0; i < tv.length; i++) if (key(tv[i].board) === pk) { pi = i; break; }
    if (pi < 0) return null;
    var sc = tv.map(function (t, j) { return { v: equity(t.board, pl), i: j }; }); sc.sort(function (a, b) { return b.v - a.v; });
    var cand = []; for (i = 0; i < sc.length && i < (top || 4); i++) cand.push(sc[i].i); if (cand.indexOf(pi) < 0) cand.push(pi);
    var res = cand.map(function (j) { var b = tv[j].board, p = term(b) !== null ? probsOrTerm(b, pl) : replyProbs(b, pl); return { i: j, moves: tv[j].moves, p: p, eq: eqOf(p) }; });
    var best = res[0], mine = null; for (i = 0; i < res.length; i++) { if (res[i].eq > best.eq) best = res[i]; if (res[i].i === pi) mine = res[i]; }
    var loss = Math.max(0, best.eq - mine.eq), worst = res[0].eq; for (i = 1; i < res.length; i++) if (res[i].eq < worst) worst = res[i].eq;
    // nothing to choose: every candidate scores the same (game already decided, or moves equivalent)
    if (best.eq - worst < 0.005) return null;
    return { nLegal: tv.length, best: best, played: mine, loss: loss, isBest: best.i === pi || loss < 1e-9, winDrop: Math.max(0, best.p[0] - mine.p[0]) };
  }
  // the review's categories (points lost per move)
  function grade(loss) { return loss <= 0.01 ? 'best' : loss <= 0.04 ? 'good' : loss <= 0.08 ? 'inacc' : loss <= 0.16 ? 'mist' : 'blun'; }

  var BEAROFF = null;
  function homeKey(bd, pl) { var s = []; for (var r = 1; r <= 6; r++) s.push(at(bd, pl, r)); return s.join(','); }

  // opts: {ply:1|2, K:8, margin:0.25, bearoff: table or null}
  function choose(bd, pl, dice, hl, opts) {
    opts = opts || {}; var ply = opts.ply || 2, K = opts.K || 8, margin = opts.margin != null ? opts.margin : 0.25;
    var budget = opts.budgetMs || 0, t0 = budget ? Date.now() : 0;
    var tv = generate(bd, pl, dice[0], dice[1], hl); if (!tv.length) return null; if (tv.length === 1) return tv[0];
    var bo = opts.bearoff !== undefined ? opts.bearoff : BEAROFF, i;
    if (bo && canBearOff(bd, pl)) { var bb = null, be = Infinity; for (i = 0; i < tv.length; i++) { var e = bo[homeKey(tv[i].board, pl)]; if (e !== undefined && e < be) { be = e; bb = tv[i]; } } if (bb) return bb; }
    var sc = tv.map(function (t, j) { return { v: equity(t.board, pl), i: j }; }); sc.sort(function (a, b) { return b.v - a.v; });
    if (ply <= 1) return tv[sc[0].i];
    var best = -1e18, bi = sc[0].i;
    for (i = 0; i < sc.length && i < K; i++) { if (sc[i].v < sc[0].v - margin && i >= 2) break;
      if (budget && i >= 1 && Date.now() - t0 > budget) break;   // keep slow phones responsive
      // hard stop at twice the budget, even inside a candidate; a candidate that
      // can't finish is skipped, and if none finished the 1-ply best is played
      var b = tv[sc[i].i].board, t = term(b), v = t !== null ? (pl === WHITE ? t : -t) : replyAvg(b, pl, budget ? t0 + 2 * budget : 0);
      if (v === null) break;
      if (v > best) { best = v; bi = sc[i].i; } }
    return tv[bi];
  }
  function load(url, bearoffTable) { if (bearoffTable) BEAROFF = bearoffTable;
    return fetch(url).then(function (r) { if (!r.ok) throw new Error('weights ' + r.status); return r.json(); }).then(setWeights); }
  root.NardeV3 = { load: load, setWeights: setWeights, setBearoff: function (t) { BEAROFF = t; }, ready: function () { return !!NET; },
    choose: choose, generate: generate, encode: encode, probs: probs, equity: equity, VERSION: 20,
    analyzeTurn: analyzeTurn, grade: grade, applySub: applySub, key: key, canBearOff: canBearOff };
})(typeof window !== 'undefined' ? window : globalThis);
