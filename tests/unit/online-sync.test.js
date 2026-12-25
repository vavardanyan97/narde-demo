// online.html: the same match row can arrive twice (the reply to your own move
// and the realtime echo). A repeat or an older row must not reset a turn you
// have already started; a newer row must always be applied.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs'; import path from 'node:path'; import vm from 'node:vm';
import { ROOT } from '../helpers/rules.js';

const src = fs.readFileSync(path.join(ROOT, 'online.html'), 'utf8');
const a = src.indexOf('function sameOrOlderMatch('), e = src.indexOf('\nfunction onMatchUpdate(', a);
const ctx = vm.createContext({}); vm.runInContext(src.slice(a, e), ctx);
const same = ctx.sameOrOlderMatch;
const row = o => Object.assign({ id: 'm1', status: 'active', roll_nonce: 5, turn: 1, dice: [3, 4] }, o);

test('a repeat of the row you already have is ignored', () => assert.equal(same(row(), row()), true));
test('an older row is ignored', () => assert.equal(same(row(), row({ roll_nonce: 4, turn: -1, dice: [6, 6] })), true));
test('a newer row is applied', () => assert.equal(same(row(), row({ roll_nonce: 6, turn: -1, dice: [2, 1] })), false));
test('the game ending is applied even though the roll count did not change', () => assert.equal(same(row(), row({ status: 'finished', dice: null })), false));
test('a repeat of the finished row is ignored, so the result shows once', () => assert.equal(same(row({ status: 'finished', dice: null }), row({ status: 'finished', dice: null })), true));
test('another match is never treated as the same', () => assert.equal(same(row(), row({ id: 'm2' })), false));
test('no current match: apply', () => assert.equal(same(null, row()), false));
