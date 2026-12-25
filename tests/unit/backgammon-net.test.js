// The backgammon net in bg_engine.json (v3: two hidden ReLU layers) must compute exactly what the C++ engine does.
// Fixture: 60 positions dumped by long-narde-engine cpp/bg/jsdump from the same weights (features, outputs, 1-ply and 2-ply choice).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { bgEngine } from '../helpers/rules.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const W = JSON.parse(fs.readFileSync(path.join(root, 'bg_engine.json'), 'utf8'));
const P = fs.readFileSync(path.join(root, 'tests/fixtures/bg_net_v3_cpp.jsonl'), 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l));
const BG = bgEngine(); BG.setWeights(W);

test('weights are the v3 two-layer net', () => {
  assert.equal(W.version, 3); assert.equal(W.nf, 224); assert.equal(W.h, 160); assert.equal(W.h2, 96); assert.equal(W.nout, 5);
  assert.equal(W.W1.length, 224 * 160); assert.equal(W.W2.length, 160 * 96); assert.equal(W.W3.length, 5 * 96);
  assert.equal(BG.version(), 3);
});

test('net outputs match the C++ engine on 60 positions', () => {
  for (const o of P) { const p = BG.probs({ c: [o.c0, o.c1] }, o.s); for (let k = 0; k < 5; k++) assert.ok(Math.abs(p[k] - o.p[k]) < 1e-4, `output ${k}: ${p[k]} vs ${o.p[k]}`); }
});

test('1-ply and 2-ply move choices match the C++ engine', () => {
  for (const o of P) { const b = { c: [o.c0, o.c1] };
    assert.equal(BG.key(BG.choose(b, o.s, o.d, { ply: 1 }).board), o.c1ply);
    assert.equal(BG.key(BG.choose(b, o.s, o.d, { ply: 2 }).board), o.c2ply); }
});

test('outputs stay consistent: backgammon <= gammon <= win, and the same on the loss side', () => {
  for (const o of P) { const p = BG.probs({ c: [o.c0, o.c1] }, o.s);
    assert.ok(p[2] <= p[1] + 1e-9 && p[1] <= p[0] + 1e-9 && p[4] <= p[3] + 1e-9 && p[3] <= 1 - p[0] + 1e-9); }
});
