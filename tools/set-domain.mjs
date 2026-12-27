// Moves the site to its own address: node tools/set-domain.mjs nardeonline.com
// Changes the link pictures and the daily check to the new address, and sends people from the old
// one to the new one. The address must already be connected to the Vercel project.
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const root = process.env.SITE_ROOT || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), to = (process.argv[2] || '').toLowerCase();
if (!/^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/.test(to)) { console.error('Say the address, for example: nardeonline.com'); process.exit(1); }
const from = /https:\/\/([^/"]+)\/icons\/share\.jpg/.exec(fs.readFileSync(path.join(root, 'index.html'), 'utf8'))[1];
if (from === to) { console.log('Already on ' + to); process.exit(0); }
const files = [...fs.readdirSync(root).filter(f => f.endsWith('.html')), '.github/workflows/qa.yml', 'tests/playwright.live.config.js']; let n = 0;
for (const f of files) { const p = path.join(root, f), s = fs.readFileSync(p, 'utf8'), t = s.replaceAll('https://' + from, 'https://' + to); if (t !== s) { fs.writeFileSync(p, t); n++; } }
const v = path.join(root, 'vercel.json'), j = JSON.parse(fs.readFileSync(v, 'utf8'));
j.redirects = (j.redirects || []).filter(r => !(r.has && r.has[0].value === to)); j.redirects.push({ source: '/:path*', has: [{ type: 'host', value: from }], destination: 'https://' + to + '/:path*', permanent: true });
fs.writeFileSync(v, JSON.stringify(j, null, 2) + '\n'); console.log(`${from} -> ${to}: ${n} files, and a redirect from the old address`);
