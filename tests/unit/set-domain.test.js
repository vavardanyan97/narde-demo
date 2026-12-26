import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { execFileSync } from 'node:child_process'; import { ROOT } from '../helpers/rules.js';
test('moving to an own address changes every page once and sends the old address on', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'dom-')); for (const f of [...fs.readdirSync(ROOT).filter(f => f.endsWith('.html')), 'vercel.json', '.github/workflows/qa.yml', 'tests/playwright.live.config.js']) { fs.mkdirSync(path.dirname(path.join(d, f)), { recursive: true }); fs.copyFileSync(path.join(ROOT, f), path.join(d, f)); }
  const old = /https:\/\/([^/"]+)\/icons\/share/.exec(fs.readFileSync(path.join(d, 'index.html'), 'utf8'))[1], run = a => execFileSync(process.execPath, [path.join(ROOT, 'tools/set-domain.mjs'), a], { env: { ...process.env, SITE_ROOT: d }, stdio: 'pipe' });
  assert.throws(() => run('not a domain')); run('nardeonline.example'); run('nardeonline.example');
  for (const f of fs.readdirSync(d).filter(f => f.endsWith('.html'))) assert.ok(!fs.readFileSync(path.join(d, f), 'utf8').includes('https://' + old), f);
  const r = JSON.parse(fs.readFileSync(path.join(d, 'vercel.json'), 'utf8')).redirects; assert.equal(r.length, 1); assert.equal(r[0].has[0].value, old); assert.equal(r[0].destination, 'https://nardeonline.example/:path*');
});
