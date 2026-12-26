// i18n.js: the language each region starts with, and that every language file has
// the same phrases with the same numbers and gaps.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { ROOT } from '../helpers/rules.js';

function load() {
  const doc = { documentElement: {}, write() {} };
  const ctx = vm.createContext({ document: doc, navigator: { languages: ['en-US'] }, localStorage: { getItem: () => null }, Intl: { DateTimeFormat: () => ({ resolvedOptions: () => ({ timeZone: 'UTC' }) }) }, WeakMap, Object });
  ctx.window = ctx; vm.runInContext(fs.readFileSync(ROOT + '/i18n.js', 'utf8'), ctx); return ctx.L10N;
}
const L = load();
test('the region decides the language', () => {
  const want = { 'Asia/Yerevan': 'hy', 'Europe/Moscow': 'ru', 'Asia/Novosibirsk': 'ru', 'Asia/Tbilisi': 'ka', 'Asia/Baku': 'az', 'Europe/Kyiv': 'uk', 'Asia/Almaty': 'kk', 'Asia/Tashkent': 'uz', 'Europe/Istanbul': 'tr', 'Asia/Tehran': 'fa', 'Europe/Athens': 'el', 'Africa/Cairo': 'ar', 'Europe/Minsk': 'ru', 'Asia/Bishkek': 'ru', 'America/New_York': 'en', 'Europe/London': 'en' };
  for (const [z, l] of Object.entries(want)) assert.equal(L.choose(null, z, ['en-US']), l, z);
});
test('the phone chooses among the languages of its region; elsewhere the phone decides; a pick always wins', () => {
  assert.equal(L.choose(null, 'Asia/Yerevan', ['ru-RU', 'en']), 'ru');
  assert.equal(L.choose(null, 'Asia/Yerevan', ['fr-FR']), 'hy');
  assert.equal(L.choose(null, 'America/Los_Angeles', ['hy-AM', 'en']), 'hy');
  assert.equal(L.choose(null, 'Europe/Paris', ['fr-FR']), 'en');
  assert.equal(L.choose('en', 'Asia/Yerevan', ['hy']), 'en');
  assert.equal(L.choose('constructor', 'Asia/Yerevan', ['hy']), 'hy');
});
test('every language has every phrase, with the same gaps', () => {
  const D = {}; for (const f of fs.readdirSync(ROOT + '/i18n')) vm.runInNewContext(fs.readFileSync(ROOT + '/i18n/' + f, 'utf8'), { L10N: { add: (c, d) => { assert.equal(c + '.js', f); D[c] = d; } } });
  assert.deepEqual(Object.keys(D).sort(), Object.keys(L.names).filter(c => c !== 'en').sort());
  const keys = Object.keys(D.ru), gaps = s => (s.match(/\{\w\}/g) || []).sort().join();
  for (const c in D) { assert.deepEqual(Object.keys(D[c]), keys, c); for (const k of keys) { assert.ok(D[c][k].trim(), c + ': ' + k); assert.equal(gaps(D[c][k]), gaps(k), c + ': ' + k); assert.ok(!/[<>]/.test(D[c][k])); } }
});
