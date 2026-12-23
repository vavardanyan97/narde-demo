// The repository is public: nothing in it may be a secret. The Supabase
// publishable key is meant to be public; a secret key or service_role JWT
// would give full database access to anyone.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from '../helpers/rules.js';

function files(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (['.git', 'node_modules', 'test-results', 'playwright-report'].includes(e.name)) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) files(p, out); else if (/\.(html|js|mjs|json|sql|md|yml|yaml|css|txt|env)$|^\.env/.test(e.name) && fs.statSync(p).size < 2e6) out.push(p);
  }
  return out;
}
test('no secret keys, service_role tokens or private keys are committed', () => {
  const bad = [];
  for (const f of files(ROOT)) {
    const s = fs.readFileSync(f, 'utf8');
    if (/sb_secret_[A-Za-z0-9_-]{10,}/.test(s)) bad.push(f + ': Supabase secret key');
    if (/-----BEGIN [A-Z ]*PRIVATE KEY-----/.test(s)) bad.push(f + ': private key');
    for (const m of s.match(/eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]+/g) || []) {
      try { const c = JSON.parse(Buffer.from(m.split('.')[1], 'base64url')); if (c.role && c.role !== 'anon') bad.push(f + ': JWT with role ' + c.role); } catch (e) {}
    }
    if (/(ghp|gho|github_pat)_[A-Za-z0-9_]{20,}/.test(s)) bad.push(f + ': GitHub token');
  }
  assert.deepEqual(bad, []);
});
test('every page uses the same public (publishable) Supabase key', () => {
  const keys = new Set();
  for (const f of files(ROOT).filter(f => f.endsWith('.html'))) for (const m of fs.readFileSync(f, 'utf8').matchAll(/SB_KEY\s*=\s*"([^"]+)"/g)) keys.add(m[1]);
  assert.equal(keys.size, 1);
  assert.match([...keys][0], /^sb_publishable_/);
});
