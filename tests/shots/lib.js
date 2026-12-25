import { test as base, expect } from '../helpers/mock.js';
import fs from 'node:fs';
export { expect };
export const test = base.extend({ page: async ({ page }, use, info) => {
  await page.unroute(/fonts\.(googleapis|gstatic)\.com/);
  const dir = 'out/' + info.project.name; fs.mkdirSync(dir, { recursive: true });
  page.shot = async (n, o) => { await page.waitForTimeout(250); await page.screenshot(Object.assign({ path: `${dir}/${n}.png` }, o || {})); };
  // frames with their real times, so the clip plays at the speed it really had
  page.clip = async (n, fn) => { const s = await page.context().newCDPSession(page), d = `${dir}/clip-${n}`; fs.mkdirSync(d, { recursive: true }); const list = []; let k = 0;
    s.on('Page.screencastFrame', f => { const name = String(k++).padStart(4, '0') + '.jpg'; fs.writeFileSync(`${d}/${name}`, Buffer.from(f.data, 'base64')); list.push([name, f.metadata.timestamp]); s.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {}); });
    await s.send('Page.startScreencast', { format: 'jpeg', quality: 88, everyNthFrame: 1 }); await fn(); await s.send('Page.stopScreencast'); fs.writeFileSync(`${d}/times.json`, JSON.stringify(list)); };
  await use(page); } });
