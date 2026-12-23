// Loads the Long Narde rule functions straight out of each page that carries
// its own copy (game.html, online.html, learn.html) plus engine_v3.js and
// bg_engine.js, so the unit tests check the code that actually ships.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');

export function pageRules(file) {
  const src = read(file);
  const a = src.indexOf('function physIndex(');
  const h = src.indexOf('function headLimitFor(', a);
  if (a < 0 || h < 0) throw new Error('rules not found in ' + file);
  const b = src.indexOf('\n', h);
  // online.html's copy uses its helper offN(); define it the same way the page does
  const code = 'var WHITE=1, BLACK=-1, HEAD=24;\nfunction offN(bd,pl){ return bd.off[pl]!=null?bd.off[pl]:bd.off[String(pl)]; }\n' + src.slice(a, b) + '\n';
  const ctx = vm.createContext({});
  vm.runInContext(code, ctx, { filename: file });
  return ctx;
}
export function engineV3() { const ctx = vm.createContext({}); vm.runInContext(read('engine_v3.js'), ctx); return ctx.NardeV3; }
export function bgEngine() { const ctx = vm.createContext({}); vm.runInContext(read('bg_engine.js'), ctx); return ctx.BG; }
export function loadJSON(f) { return JSON.parse(read(f)); }
export const boardKey = b => b.pts.join(',') + '|' + b.off[1] + '|' + b.off[-1];
export function rng(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
