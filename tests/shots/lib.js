import { test as base, expect } from '../helpers/mock.js';
import fs from 'node:fs';
export { expect };
export const test = base.extend({ page: async ({ page }, use, info) => {
  await page.unroute(/fonts\.(googleapis|gstatic)\.com/);
  if (process.env.THEME) await page.addInitScript(t => localStorage.setItem('board_theme', t), process.env.THEME);
  const dir = 'out/' + info.project.name; fs.mkdirSync(dir, { recursive: true });
  page.shot = async (n, o) => { await page.waitForTimeout(250); await page.screenshot(Object.assign({ path: `${dir}/${n}.png` }, o || {})); };
  // frames with their real times, so the clip plays at the speed it really had
  page.clip = async (n, fn) => { const s = await page.context().newCDPSession(page), d = `${dir}/clip-${n}`; fs.mkdirSync(d, { recursive: true }); const list = []; let k = 0;
    s.on('Page.screencastFrame', f => { const name = String(k++).padStart(4, '0') + '.jpg'; fs.writeFileSync(`${d}/${name}`, Buffer.from(f.data, 'base64')); list.push([name, f.metadata.timestamp]); s.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {}); });
    await s.send('Page.startScreencast', { format: 'jpeg', quality: 88, everyNthFrame: 1 }); await fn(); await s.send('Page.stopScreencast'); fs.writeFileSync(`${d}/times.json`, JSON.stringify(list)); };
  // a clip at an even 60 frames a second whatever the machine: the page's clock and every
  // animation are moved on by hand, one frame at a time
  page.film = async (n, fn) => { const s = await page.context().newCDPSession(page), d = `${dir}/film-${n}`; fs.mkdirSync(d, { recursive: true }); let k = 0, at = 0;
    await page.clock.pauseAt(await page.evaluate(() => Date.now() + 40)); await page.evaluate(() => { window.__an = new Map(); });
    const wide = b => { for (let i = 2; i < b.length;) { if (b[i] === 0xff && b[i + 1] >= 0xc0 && b[i + 1] <= 0xc2) return b.readUInt16BE(i + 7); i += 2 + b.readUInt16BE(i + 2); } return 0; };
    const v = page.viewportSize(), cdp = async o => Buffer.from((await s.send('Page.captureScreenshot', Object.assign({ format: 'jpeg', quality: 92 }, o))).data, 'base64');
    const ways = [['clip2', () => cdp({ clip: { x: 0, y: 0, width: v.width, height: v.height, scale: 2 } })], ['page', () => page.screenshot({ type: 'jpeg', quality: 92, animations: 'allow', caret: 'initial', timeout: 5000 })], ['clip1', () => cdp({ clip: { x: 0, y: 0, width: v.width, height: v.height, scale: 1 } })]];
    let snap = null; for (const [name, w] of ways) { const t = Date.now(), got = await w().then(wide, () => -1); console.log('LOG snap ' + name + ' ' + got + ' px ' + (Date.now() - t) + ' ms'); if (!snap && got === v.width * 2) snap = w; } snap = snap || ways[0][1];
    if (page.filmClip) snap = () => cdp({ clip: page.filmClip });
    const frame = async () => { const ms = Math.round((k + 1) * (page.filmStep || 1000 / 60)) - at; at += ms; await page.clock.runFor(ms);
      await page.evaluate(ms => { for (const a of document.getAnimations()) { if (a.playState === 'finished') continue; if (!__an.has(a)) { const t = +a.currentTime || 0; a.pause(); a.currentTime = Math.min(t, 16); __an.set(a, +a.currentTime); continue; }
        const t = __an.get(a) + ms; __an.set(a, t); if (t >= a.effect.getComputedTiming().endTime) a.finish(); else a.currentTime = t; } }, ms);
      fs.writeFileSync(`${d}/${String(k++).padStart(4, '0')}.jpg`, await snap()); };
    const f = { steps: async n => { for (; n > 0; n--) await frame(); }, run: async ms => { for (let i = Math.round(ms * 60 / 1000); i > 0; i--) await frame(); },
      until: async (fn, max = 9000) => { for (let i = max * 60 / 1000; i > 0; i--) { if (await page.evaluate(fn)) return; await frame(); } console.log('LOG film ' + n + ': waited too long'); },
      tap: async (sel, top) => { const b = await page.locator(sel).first().boundingBox(); await page.mouse.click(b.x + b.width / 2, b.y + (top === undefined ? b.height / 2 : top ? 12 : b.height - 12)); } };
    await fn(f); console.log('LOG film ' + n + ': ' + k + ' frames'); };
  await use(page); } });
