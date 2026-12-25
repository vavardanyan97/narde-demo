/* Backgammon engine — standard (short) backgammon rules, a self-play trained
   neural net, and 1-ply / 2-ply search. Built from scratch for backgammon (it
   shares nothing with the Long Narde engine). Trained in C++ by TD(lambda)
   self-play (long-narde-engine/cpp/bg); cpp/bg/check_js.mjs checks that this
   port computes the same legal moves, features, net outputs and choices.

   Board: {c:[[25],[25]]}. c[s][0..23] = side s's checkers on its own points
   1..24 (index 0 = its 1-point), c[s][24] = its bar. Side 0 = White (moves
   first in the UI frame), side 1 = Black. Side s's index i is the opponent's
   index 23-i. A sub-move is {from, to, die, hit}: from 24 = bar, to -1 = off.
   API: BG.initial(), BG.generate(bd,s,d1,d2) -> [{moves, board}], BG.turns(bd,s,d1,d2) -> every move order, BG.result(bd,s),
        BG.load(url), BG.choose(bd,s,dice,opts), BG.analyzeTurn(...), BG.grade(loss). */
(function (root) {
  'use strict';
  function clone(b) { return { c: [b.c[0].slice(), b.c[1].slice()] }; }
  function initial() { var b = { c: [new Array(25).fill(0), new Array(25).fill(0)] };
    for (var s = 0; s < 2; s++) { b.c[s][23] = 2; b.c[s][12] = 5; b.c[s][7] = 3; b.c[s][5] = 5; } return b; }
  function off(b, s) { var n = 0, c = b.c[s]; for (var i = 0; i < 25; i++) n += c[i]; return 15 - n; }
  function pip(b, s) { var p = 0, c = b.c[s]; for (var i = 0; i < 25; i++) p += (i + 1) * c[i]; return p; }
  function allHome(b, s) { var c = b.c[s]; for (var i = 6; i < 25; i++) if (c[i]) return false; return true; }
  function result(b, s) { var o = 1 - s, i;
    if (off(b, s) === 15) { if (off(b, o)) return 1; for (i = 18; i < 25; i++) if (b.c[o][i]) return 3; return 2; }
    if (off(b, o) === 15) { if (off(b, s)) return -1; for (i = 18; i < 25; i++) if (b.c[s][i]) return -3; return -2; }
    return 0; }
  function key(b) { return b.c[0].join(',') + '|' + b.c[1].join(','); }
  function canSub(b, s, from, die) { var o = 1 - s, c = b.c[s]; if (!c[from]) return null; if (c[24] && from !== 24) return null;
    var to = from - die;
    if (to >= 0) { var oc = b.c[o][23 - to]; if (oc >= 2) return null; return { from: from, to: to, die: die, hit: oc === 1 }; }
    if (!allHome(b, s)) return null;
    if (to === -1) return { from: from, to: -1, die: die, hit: false };
    for (var i = from + 1; i < 6; i++) if (c[i]) return null;
    return { from: from, to: -1, die: die, hit: false }; }
  function applySub(b, s, m) { var n = clone(b); n.c[s][m.from]--; if (m.to >= 0) { n.c[s][m.to]++; if (m.hit) { n.c[1 - s][23 - m.to]--; n.c[1 - s][24]++; } } return n; }
  // same search order as C++ generate (dice order, then from 24 down to 0)
  function generate(b, s, d1, d2) {
    var dbl = d1 === d2, raw = [];
    (function expand(bd, pool, acc, maxfrom) { var any = false, tried = {};
      for (var k = 0; k < pool.length; k++) { var d = pool[k]; if (tried[d]) continue; tried[d] = 1;
        var rest = pool.slice(0, k).concat(pool.slice(k + 1));
        for (var from = 24; from >= 0; from--) { if (dbl && from > maxfrom) continue; var m = canSub(bd, s, from, d); if (!m) continue; any = true;
          expand(applySub(bd, s, m), rest, acc.concat([m]), dbl ? from : 24); } }
      if (!any) raw.push({ moves: acc, board: bd });
    })(b, dbl ? [d1, d1, d1, d1] : [d1, d2], [], 24);
    var mx = 0, i; for (i = 0; i < raw.length; i++) if (raw[i].moves.length > mx) mx = raw[i].moves.length;
    if (!mx) return [];
    var hi = Math.max(d1, d2), hiRule = false;
    if (!dbl && mx === 1) for (i = 0; i < raw.length; i++) if (raw[i].moves.length === 1 && raw[i].moves[0].die === hi) hiRule = true;
    var seen = {}, out = [];
    for (i = 0; i < raw.length; i++) { var t = raw[i]; if (t.moves.length !== mx) continue; if (hiRule && t.moves[0].die !== hi) continue;
      var kk = key(t.board); if (seen[kk]) continue; seen[kk] = 1; out.push(t); }
    return out; }

  // Every legal way to play the turn, move by move, for a person tapping checkers. generate() keeps
  // one move order per final position (and plays doubles from the back first), which is right for
  // the engine but would hide moves halfway through a turn. Same rules as generate(): use as many
  // dice as possible, and the higher die when only one can be played.
  function turns(b, s, d1, d2) {
    var dbl = d1 === d2, raw = [];
    (function expand(bd, pool, acc) { var any = false, tried = {};
      for (var k = 0; k < pool.length; k++) { var d = pool[k]; if (tried[d]) continue; tried[d] = 1;
        var rest = pool.slice(0, k).concat(pool.slice(k + 1));
        for (var from = 24; from >= 0; from--) { var m = canSub(bd, s, from, d); if (!m) continue; any = true;
          expand(applySub(bd, s, m), rest, acc.concat([m])); } }
      if (!any) raw.push({ moves: acc, board: bd });
    })(b, dbl ? [d1, d1, d1, d1] : [d1, d2], []);
    var mx = 0, i; for (i = 0; i < raw.length; i++) if (raw[i].moves.length > mx) mx = raw[i].moves.length;
    if (!mx) return [];
    var hi = Math.max(d1, d2), hiRule = false;
    if (!dbl && mx === 1) for (i = 0; i < raw.length; i++) if (raw[i].moves.length === 1 && raw[i].moves[0].die === hi) hiRule = true;
    return raw.filter(function (t) { return t.moves.length === mx && !(hiRule && t.moves[0].die !== hi); }); }

  // ---- features (same as C++ encode in cpp/bg/bgnet.hpp) ----
  var NF = 224, NOUT = 5, X = new Float32Array(NF);
  function srcOk(b, o, src) { if (src > 24) return false; if (b.c[o][24]) return src === 24; return src < 24 && b.c[o][src] > 0; }
  function shots(b, s) { var o = 1 - s, blot = [], i;
    for (i = 0; i < 24; i++) if (b.c[s][i] === 1 && blot.length < 15) blot.push(23 - i);
    if (!blot.length) return 0; var hits = 0;
    for (var d1 = 1; d1 <= 6; d1++) for (var d2 = 1; d2 <= 6; d2++) { var hit = false;
      for (var k = 0; k < blot.length && !hit; k++) { var t = blot[k];
        if (srcOk(b, o, t + d1) || srcOk(b, o, t + d2)) { hit = true; break; }
        if (d1 !== d2) { if (srcOk(b, o, t + d1 + d2) && (b.c[s][23 - (t + d1)] < 2 || b.c[s][23 - (t + d2)] < 2)) hit = true; }
        else for (var m = 2; m <= 4 && !hit; m++) { var src = t + d1 * m; if (src > 24) break; if (b.c[s][23 - (t + d1 * (m - 1))] >= 2) break; if (srcOk(b, o, src)) hit = true; } }
      if (hit) hits++; }
    return hits; }
  function longestPrime(b, s) { var best = 0, run = 0; for (var i = 0; i < 24; i++) { if (b.c[s][i] >= 2) { if (++run > best) best = run; } else run = 0; } return best; }
  function contact(b, s) { var o = 1 - s, mb = -1, ob = -1, i; for (i = 24; i >= 0; i--) if (b.c[s][i]) { mb = i; break; } for (i = 24; i >= 0; i--) if (b.c[o][i]) { ob = i; break; }
    return mb >= 0 && ob >= 0 && mb + ob > 23; }
  // ---- v2 strategic terms, for side t in t's own frame (same as C++ bgnet.hpp) ----
  function omade(b, t, i) { return i >= 0 && i < 24 && b.c[1 - t][23 - i] >= 2; }
  function escapes(b, t) { var i = -1, k, j; for (k = 24; k >= 0; k--) if (b.c[t][k]) { i = k; break; }
    if (i < 6) return 36;
    var low = -1; for (j = i - 1; j >= Math.max(0, i - 12); j--) if (omade(b, t, j)) low = j;
    var landOk = function (j) { return j >= 0 && !omade(b, t, j); }, esc = function (j) { return landOk(j) && (low < 0 || j < low); };
    var n = 0;
    for (var d1 = 1; d1 <= 6; d1++) for (var d2 = 1; d2 <= 6; d2++) { var e = false;
      if (d1 !== d2) e = esc(i - d1) || esc(i - d2) || ((landOk(i - d1) || landOk(i - d2)) && esc(i - d1 - d2));
      else for (var m = 1; m <= 4; m++) { j = i - d1 * m; if (!landOk(j)) break; if (esc(j)) { e = true; break; } }
      if (e) n++; }
    return n; }
  function rear(b, t) { for (var k = 24; k >= 0; k--) if (b.c[t][k]) return k; return -1; }
  function primeInFront(b, t) { var io = rear(b, 1 - t); if (io < 0) return 0; var k = io === 24 ? -1 : 23 - io, run = 0;
    for (var j = k + 1; j < 24 && b.c[t][j] >= 2; j++) run++; return run; }
  function trapped(b, t) { var n = 0; for (var i = 1; i < 25; i++) { if (!b.c[t][i]) continue; var run = 0; for (var j = i - 1; j >= 0 && omade(b, t, j); j--) run++; if (run >= 4) n += b.c[t][i]; } return n; }
  function behindPips(b, t) { var io = rear(b, 1 - t); if (io < 0) return 0; var k = io === 24 ? -1 : 23 - io, p = 0;
    for (var i = 24; i >= 0; i--) if (i > k && b.c[t][i]) p += (i - k) * b.c[t][i]; return p; }
  function blots(b, t) { var n = 0; for (var i = 0; i < 24; i++) if (b.c[t][i] === 1) n++; return n; }
  function enterFail(b, t) { if (!b.c[t][24]) return 0; var cl = 0; for (var i = 18; i < 24; i++) if (omade(b, t, i)) cl++; return (cl / 6) * (cl / 6); }
  function encode(b, s) { var o = 1 - s, x = X, i = 0, p, n;
    for (var side = 0; side < 2; side++) { var c = b.c[side ? o : s];
      for (p = 0; p < 24; p++) { n = c[p]; x[i++] = n >= 1 ? 1 : 0; x[i++] = n >= 2 ? 1 : 0; x[i++] = n >= 3 ? 1 : 0; x[i++] = n > 3 ? (n - 3) / 2 : 0; } }
    x[i++] = b.c[s][24] / 2; x[i++] = b.c[o][24] / 2; x[i++] = off(b, s) / 15; x[i++] = off(b, o) / 15;
    var ps = pip(b, s), po = pip(b, o); x[i++] = ps / 167; x[i++] = po / 167;
    x[i++] = contact(b, s) ? 1 : 0; x[i++] = (ps - po) / 50; x[i++] = shots(b, s) / 36; x[i++] = shots(b, o) / 36;
    x[i++] = longestPrime(b, s) / 6; x[i++] = longestPrime(b, o) / 6;
    var hs = 0, ho = 0; for (p = 0; p < 6; p++) { if (b.c[s][p] >= 2) hs++; if (b.c[o][p] >= 2) ho++; } x[i++] = hs / 6; x[i++] = ho / 6;
    var bs = 0, bo = 0; for (p = 18; p < 25; p++) { bs += b.c[s][p]; bo += b.c[o][p]; } x[i++] = bs / 15; x[i++] = bo / 15;
    var as = 0, ao = 0; for (p = 18; p < 24; p++) { if (b.c[s][p] >= 2) as++; if (b.c[o][p] >= 2) ao++; } x[i++] = as / 3; x[i++] = ao / 3;
    var ws = 0, wo = 0; for (p = 0; p < 24; p++) { if (b.c[s][p] > 1) ws += b.c[s][p] - 1; if (b.c[o][p] > 1) wo += b.c[o][p] - 1; }
    x[i++] = (15 - off(b, s) - b.c[s][24] - ws) / 15; x[i++] = (15 - off(b, o) - b.c[o][24] - wo) / 15;
    for (var q = 0; q < 2; q++) { var t = q ? o : s; x[i++] = enterFail(b, t); x[i++] = escapes(b, t) / 36; x[i++] = primeInFront(b, t) / 6;
      x[i++] = trapped(b, t) / 15; x[i++] = behindPips(b, t) / 100; x[i++] = blots(b, t) / 5; }
    return x; }

  var NET = null, HID = null, HID2 = null;
  // weights: one tanh hidden layer (h; v1, v2), or two ReLU hidden layers (h, h2; v3 and later)
  function setWeights(w) { if (w.nf > NF || w.nout !== NOUT) throw new Error('backgammon engine: wrong weights shape');
    var W1 = new Float32Array(NF * w.h); W1.set(w.W1);   // an older net with fewer inputs: the new ones get weight 0
    NET = { H: w.h, H2: w.h2 || 0, W1: W1, b1: Float32Array.from(w.b1), W2: Float32Array.from(w.W2), b2: Float32Array.from(w.b2), version: w.version || 1 };
    if (NET.H2) { NET.W3 = Float32Array.from(w.W3); NET.b3 = Float32Array.from(w.b3); }
    HID = new Float32Array(w.h); HID2 = new Float32Array(w.h2 || 1); }
  // [win, gammon win, backgammon win, gammon loss, backgammon loss] for s, who just moved
  function probs(b, s) { var x = encode(b, s), H = NET.H, W1 = NET.W1, hid = HID, h, i;
    for (h = 0; h < H; h++) hid[h] = NET.b1[h];
    for (i = 0; i < NF; i++) { var xi = x[i]; if (xi === 0) continue; var of = i * H; for (h = 0; h < H; h++) hid[h] += xi * W1[of + h]; }
    var out = [0, 0, 0, 0, 0], k;
    if (NET.H2) { var H2 = NET.H2, a2 = HID2, W2 = NET.W2, W3 = NET.W3, b2 = NET.b2, j;
      for (j = 0; j < H2; j++) a2[j] = b2[j];
      for (h = 0; h < H; h++) { var a = hid[h]; if (a <= 0) continue; var o1 = h * H2; for (j = 0; j < H2; j++) a2[j] += a * W2[o1 + j]; }
      for (k = 0; k < NOUT; k++) { var z3 = NET.b3[k], o3 = k * H2; for (j = 0; j < H2; j++) { var v = a2[j]; if (v > 0) z3 += W3[o3 + j] * v; } out[k] = 1 / (1 + Math.exp(-z3)); }
    } else {
      for (h = 0; h < H; h++) hid[h] = Math.tanh(hid[h]);
      for (k = 0; k < NOUT; k++) { var z = NET.b2[k], o2 = k * H; for (h = 0; h < H; h++) z += NET.W2[o2 + h] * hid[h]; out[k] = 1 / (1 + Math.exp(-z)); } }
    out[1] = Math.min(out[1], out[0]); out[2] = Math.min(out[2], out[1]); out[3] = Math.min(out[3], 1 - out[0]); out[4] = Math.min(out[4], out[3]);
    return out; }
  function eqOf(o) { return 2 * o[0] - 1 + o[1] - o[3] + o[2] - o[4]; }
  function termProbs(r) { return [r > 0 ? 1 : 0, r >= 2 ? 1 : 0, r === 3 ? 1 : 0, r <= -2 ? 1 : 0, r === -3 ? 1 : 0]; }
  function probsOrTerm(b, s) { var r = result(b, s); return r ? termProbs(r) : probs(b, s); }
  function equity(b, s) { var r = result(b, s); return r ? r : eqOf(probs(b, s)); }
  // average over the 21 opponent rolls of s's equity after the opponent's best (1-ply) reply
  function replyAvg(b, s, deadline) { var o = 1 - s, tot = 0;
    for (var d1 = 1; d1 <= 6; d1++) for (var d2 = d1; d2 <= 6; d2++) { if (deadline && Date.now() > deadline) return null;
      var w = d1 === d2 ? 1 / 36 : 2 / 36, tv = generate(b, o, d1, d2), val;
      if (!tv.length) val = equity(b, s);
      else { var best = -1e18; for (var i = 0; i < tv.length; i++) { var v = equity(tv[i].board, o); if (v > best) best = v; } val = -best; }
      tot += w * val; }
    return tot; }
  function replyProbs(b, s) { var o = 1 - s, acc = [0, 0, 0, 0, 0];
    for (var d1 = 1; d1 <= 6; d1++) for (var d2 = d1; d2 <= 6; d2++) { var w = d1 === d2 ? 1 / 36 : 2 / 36, tv = generate(b, o, d1, d2), q;
      if (!tv.length) q = probsOrTerm(b, s);
      else { var best = -1e18, bp = null; for (var i = 0; i < tv.length; i++) { var p = probsOrTerm(tv[i].board, o), e = eqOf(p); if (e > best) { best = e; bp = p; } }
        q = [1 - bp[0], bp[3], bp[4], bp[1], bp[2]]; }
      for (var k = 0; k < 5; k++) acc[k] += w * q[k]; }
    return acc; }
  function gauss() { var u = Math.random() + 1e-12, v = Math.random(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(6.283185307179586 * v); }
  // opts: {ply:1|2, K:8, margin:0.2, noise:0, budgetMs:0}. Returns {moves, board} or null when no move is possible.
  function choose(b, s, dice, opts) { opts = opts || {}; var ply = opts.ply || 2, K = opts.K || 8, margin = opts.margin != null ? opts.margin : 0.2, noise = opts.noise || 0;
    var budget = opts.budgetMs || 0, t0 = budget ? Date.now() : 0;
    var tv = generate(b, s, dice[0], dice[1]); if (!tv.length) return null; if (tv.length === 1) return tv[0];
    var sc = tv.map(function (t, j) { return { v: equity(t.board, s) + (noise ? noise * gauss() : 0), i: j }; }); sc.sort(function (a, c) { return c.v - a.v; });
    if (ply <= 1) return tv[sc[0].i];
    var best = -1e18, bi = sc[0].i;
    for (var i = 0; i < sc.length && i < K; i++) { if (sc[i].v < sc[0].v - margin && i >= 2) break;
      if (budget && i >= 1 && Date.now() - t0 > budget) break;
      var bd = tv[sc[i].i].board, r = result(bd, s), v = r ? r : replyAvg(bd, s, budget ? t0 + 2 * budget : 0);
      if (v === null) break; if (v > best) { best = v; bi = sc[i].i; } }
    return tv[bi]; }
  /* Grade one turn for the review: the top `top` moves by 1-ply plus the played
     move, each looked at 2-ply. loss = points (gammon 2, backgammon 3) given up
     versus the best move found. null for forced turns and turns where all moves score the same. */
  function analyzeTurn(b, s, dice, played, top) {
    var tv = generate(b, s, dice[0], dice[1]); if (tv.length < 2) return null;
    var pk = key(played), pi = -1, i; for (i = 0; i < tv.length; i++) if (key(tv[i].board) === pk) { pi = i; break; }
    if (pi < 0) return null;
    var sc = tv.map(function (t, j) { return { v: equity(t.board, s), i: j }; }); sc.sort(function (a, c) { return c.v - a.v; });
    var cand = []; for (i = 0; i < sc.length && i < (top || 4); i++) cand.push(sc[i].i); if (cand.indexOf(pi) < 0) cand.push(pi);
    var res = cand.map(function (j) { var bd = tv[j].board, p = result(bd, s) ? probsOrTerm(bd, s) : replyProbs(bd, s); return { i: j, moves: tv[j].moves, p: p, eq: eqOf(p) }; });
    var best = res[0], mine = null; for (i = 0; i < res.length; i++) { if (res[i].eq > best.eq) best = res[i]; if (res[i].i === pi) mine = res[i]; }
    var loss = Math.max(0, best.eq - mine.eq), worst = res[0].eq; for (i = 1; i < res.length; i++) if (res[i].eq < worst) worst = res[i].eq;
    if (best.eq - worst < 0.005) return null;
    return { nLegal: tv.length, best: best, played: mine, loss: loss, isBest: best.i === pi || loss < 1e-9, winDrop: Math.max(0, best.p[0] - mine.p[0]) }; }
  function grade(loss) { return loss <= 0.01 ? 'best' : loss <= 0.04 ? 'good' : loss <= 0.08 ? 'inacc' : loss <= 0.16 ? 'mist' : 'blun'; }
  // move notation from the mover's own point numbers: 24/21*, bar/22, 6/off
  function nota(moves) { if (!moves || !moves.length) return '—';
    return moves.map(function (m) { return (m.from === 24 ? 'bar' : (m.from + 1)) + '/' + (m.to < 0 ? 'off' : (m.to + 1)) + (m.hit ? '*' : ''); }).join(' '); }
  function load(url) { return fetch(url).then(function (r) { if (!r.ok) throw new Error('weights ' + r.status); return r.json(); }).then(setWeights); }
  root.BG = { initial: initial, clone: clone, off: off, pip: pip, result: result, key: key, generate: generate, turns: turns, applySub: applySub, canSub: canSub,
    encode: encode, probs: probs, equity: equity, choose: choose, analyzeTurn: analyzeTurn, grade: grade, nota: nota,
    load: load, setWeights: setWeights, ready: function () { return !!NET; }, version: function () { return NET ? NET.version : 0; } };
})(typeof window !== 'undefined' ? window : globalThis);
