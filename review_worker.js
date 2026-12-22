/* Background move grader for the game review (Engine v3). Runs off the page's
   main thread, so grading never makes the board or the engine's own moves slow.
   Messages in:  {gid, i, before, pl, dice, hl, after}  (boards as {pts, off:{1:n,-1:n}})
   Messages out: {gid, i, res}  where res is null (nothing to grade) or
                 {loss, g, best:{moves}, winDrop}                                  */
importScripts('engine_v3.js');
var ready = fetch('engine_v3.json').then(function (r) { return r.json(); }).then(function (w) { NardeV3.setWeights(w); });
function fix(b) { var o = { pts: b.pts.slice(), off: {} }; o.off[1] = b.off[1]; o.off[-1] = b.off[-1]; return o; }
onmessage = function (e) {
  var j = e.data;
  ready.then(function () {
    var res = null;
    try {
      if (j.dice && j.dice.length === 2) {
        var a = NardeV3.analyzeTurn(fix(j.before), j.pl, j.dice, j.hl, fix(j.after), 4);
        if (a) res = { loss: a.loss, g: a.isBest ? 'best' : NardeV3.grade(a.loss), best: { moves: a.best.moves }, winDrop: a.winDrop };
      }
    } catch (err) { res = null; }
    postMessage({ gid: j.gid, i: j.i, res: res });
  }).catch(function () { postMessage({ gid: j.gid, i: j.i, res: null, failed: true }); });
};
