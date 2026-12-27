// The Supabase library is served from our own site: an outside service that is down or blocked must not
// leave a page blank. The copy is the exact published file, and every page uses the same one.
import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '../..'), pages = fs.readdirSync(root).filter(f => f.endsWith('.html'));
test('pages load no script from another site, and the library file exists', () => {
  let n = 0;
  for (const p of pages) for (const [, src] of fs.readFileSync(path.join(root, p), 'utf8').matchAll(/<script[^>]*\ssrc="([^"]+)"/g)) { assert.ok(!/^https?:/.test(src), `${p}: ${src}`); if (/supabase/.test(src)) { n++; assert.ok(fs.existsSync(path.join(root, src)), src); } }
  assert.ok(n >= 7);
});
test('our copy is the published file', () => {
  const v = JSON.parse(fs.readFileSync(path.join(root, 'tests/node_modules/@supabase/supabase-js/package.json'))).version;
  assert.equal(fs.readFileSync(path.join(root, `lib/supabase-${v}.js`), 'utf8'), fs.readFileSync(path.join(root, 'tests/node_modules/@supabase/supabase-js/dist/umd/supabase.js'), 'utf8'));
});
