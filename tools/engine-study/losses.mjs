#!/usr/bin/env node
// Engine study: finds the positions where the engine most likely went wrong in
// games it lost, from the move-by-move game logs (supabase/game_logs_v2.sql).
//
//   node tools/engine-study/losses.mjs LOGS.json [--out DIR] [--all] [--min 0.04]
//
// LOGS.json is a list of game_logs rows. To get one, run export.sql in the
// Supabase SQL editor (or ask Claude, who can run it), and save the result.
// --all studies every game, not only the engine's losses.
// --min is the smallest loss (points per game) a move needs to be listed.
//
// For each engine turn it measures, with the current engine at 2-ply:
//   played_loss   points the move it played gave up against the best move found
//   now_loss      the same for the move today's Hard engine would play there
// A position where now_loss is still high is a weakness the current engine
// still has: the most useful kind for training. Logs that don't replay as legal
// games are counted and skipped (browser logs are untrusted).
//
// Writes DIR/positions.json (every listed position, ready to feed to analysis
// or training: board, player, dice, moves) and DIR/report.md.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { replayNarde, replayBackgammon } from './replay.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');

export function loadEngines() {
  const c1 = vm.createContext({}); vm.runInContext(read('engine_v3.js'), c1); const V3 = c1.NardeV3;
  V3.setWeights(JSON.parse(read('engine_v3.json'))); try { V3.setBearoff(JSON.parse(read('bearoff.json'))); } catch (e) { /* optional */ }
  const c2 = vm.createContext({}); vm.runInContext(read('bg_engine.js'), c2); const BG = c2.BG;
  BG.setWeights(JSON.parse(read('bg_engine.json')));
  return { V3, BG };
}

const nardeNota = ms => (ms || []).map(m => (m.fromRel ?? m.f) + '/' + ((m.kind ?? m.k) === 'off' ? 'off' : (m.toRel ?? m.t))).join(' ') || '—';

export function study(logs, { all = false, min = 0.04, top = 6 } = {}, engines = loadEngines()) {
  const { V3, BG } = engines;
  const out = { games: 0, skipped: [], positions: [], byVersion: {} };
  for (const g of logs) {
    const source = g.source || 'computer';
    if (source !== 'computer') continue;                       // online games have no engine
    if (!all && g.result !== 'win') continue;                  // result is the player's: 'win' = engine lost
    const bg = g.game_type === 'backgammon';
    const r = bg ? replayBackgammon(BG, g.turns) : replayNarde(V3, g.turns, { white: 'you' });
    if (!r.ok) { out.skipped.push({ id: g.id, error: r.error }); continue; }
    out.games++;
    const vk = (bg ? 'backgammon' : 'narde') + ' v' + (g.engine_version ?? '?') + (g.level ? ' ' + g.level : '');
    const v = out.byVersion[vk] = out.byVersion[vk] || { games: 0, positions: 0, lossSum: 0 };
    v.games++;
    const flagged = new Set(g.flags || []);
    for (const st of r.steps) {
      if (st.p !== 'engine' || st.nLegal < 2) continue;
      let a, now, nowA;
      if (bg) {
        a = BG.analyzeTurn(st.before, st.s, st.dice, st.after, top);
        now = BG.choose(st.before, st.s, st.dice, { ply: 2 });
        nowA = now ? BG.analyzeTurn(st.before, st.s, st.dice, now.board, top) : null;
      } else {
        a = V3.analyzeTurn(st.before, st.pl, st.dice, st.hl, st.after, top);
        now = V3.choose(st.before, st.pl, st.dice, st.hl, { ply: 2 });
        nowA = now ? V3.analyzeTurn(st.before, st.pl, st.dice, st.hl, now.board, top) : null;
      }
      if (!a) continue;
      v.lossSum += a.loss;
      if (a.loss < min && !flagged.has(st.i)) continue;
      v.positions++;
      out.positions.push({
        game_id: g.id, created_at: g.created_at, game_type: bg ? 'backgammon' : 'narde', engine_version: g.engine_version ?? null,
        level: g.level ?? null, turn: st.i, flagged_by_player: flagged.has(st.i),
        player: bg ? st.s : st.pl, dice: st.dice, head_limit: bg ? undefined : st.hl, board: st.before,
        played: bg ? BG.nota(g.turns[st.i].m.map(m => ({ from: m.f, to: m.t, die: m.d, hit: !!m.h }))) : nardeNota(g.turns[st.i].m),
        best: bg ? BG.nota(a.best.moves) : nardeNota(a.best.moves),
        played_loss: +a.loss.toFixed(4), win_drop: +a.winDrop.toFixed(4),
        now_hard: now ? (bg ? BG.nota(now.moves) : nardeNota(now.moves)) : null,
        now_loss: nowA ? +nowA.loss.toFixed(4) : 0,
      });
    }
  }
  out.positions.sort((x, y) => y.played_loss - x.played_loss);
  return out;
}

export function report(res, { min }) {
  const still = res.positions.filter(p => p.now_loss >= min);
  const L = [];
  L.push('# Engine study: where the engine went wrong', '');
  L.push(`Games studied: ${res.games}. Logs skipped because they don't replay as legal games: ${res.skipped.length}.`);
  L.push(`Engine moves listed (gave up at least ${min} points against the best move found, or flagged by the player): ${res.positions.length}.`);
  L.push(`Of those, today's Hard engine would still play a move that loses at least ${min}: ${still.length}.`, '');
  L.push('| Engine | Games | Moves listed | Points given up per game |', '|---|---|---|---|');
  for (const [k, v] of Object.entries(res.byVersion)) L.push(`| ${k} | ${v.games} | ${v.positions} | ${(v.lossSum / v.games).toFixed(3)} |`);
  const row = p => `| ${p.game_type} v${p.engine_version ?? '?'} | ${String(p.game_id).slice(0, 8)} #${p.turn} | ${p.dice.join('-')} | ${p.played} | ${p.best} | ${p.played_loss.toFixed(3)} | ${p.now_hard ?? '—'} | ${p.now_loss.toFixed(3)} |`;
  const head = ['| Engine | Game, turn | Dice | Played | Best found | Lost | Hard today | Hard today loses |', '|---|---|---|---|---|---|---|---|'];
  L.push('', '## Weaknesses today\'s engine still has (biggest first)', '', ...head, ...still.slice().sort((a, b) => b.now_loss - a.now_loss).slice(0, 30).map(row));
  L.push('', '## Biggest mistakes in the lost games', '', ...head, ...res.positions.slice(0, 30).map(row));
  if (res.skipped.length) L.push('', '## Skipped logs', '', ...res.skipped.slice(0, 50).map(s => `- ${s.id}: ${s.error}`));
  L.push('', 'Moves are written from the mover\'s own point numbers (24 is the start). Full positions are in positions.json.');
  return L.join('\n') + '\n';
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2), file = args.find(a => !a.startsWith('--') && !/^\d/.test(a));
  if (!file) { console.error('usage: node tools/engine-study/losses.mjs LOGS.json [--out DIR] [--all] [--min 0.04]'); process.exit(2); }
  const opt = n => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : undefined; };
  const min = +(opt('--min') ?? 0.04), dir = opt('--out') || 'engine-study-out', all = args.includes('--all');
  let logs = JSON.parse(fs.readFileSync(file, 'utf8')); if (!Array.isArray(logs)) logs = logs.rows || logs.data || [];
  const res = study(logs, { all, min });
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'positions.json'), JSON.stringify(res.positions, null, 1));
  fs.writeFileSync(path.join(dir, 'report.md'), report(res, { min }));
  console.log(`studied ${res.games} games, skipped ${res.skipped.length}, listed ${res.positions.length} positions -> ${dir}/report.md`);
}
