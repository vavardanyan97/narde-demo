// The real "game" function (supabase/functions/game) on an in-memory database, as a small web server,
// so two browser pages can play each other in a test. POST /call {uid, action, body}; GET /matches.
import http from 'node:http'; import { register } from 'node:module';
register('./fn-loader.mjs', import.meta.url);
let handler; globalThis.Deno = { env: { get: () => 'x' }, serve: h => { handler = h; } };
const { tables, resetDb } = await import('./fake-supabase.mjs'); await import('../../supabase/functions/game/index.ts');
resetDb({ profiles: [], games: [], matches: [], matchmaking_queue: [], game_ratings: [], game_logs: [], match_turns: [] });
http.createServer(async (req, res) => { let t = ''; for await (const c of req) t += c; const j = t ? JSON.parse(t) : {}; let out;
  if (req.url === '/call') { if (!tables().profiles.some(p => p.id === j.uid)) tables().profiles.push({ id: j.uid, username: j.uid, is_guest: j.uid.startsWith('guest'), rating: 1500, rating_games: 0, games: 0, wins: 0, losses: 0, mars: 0 });
    const r = await handler(new Request('http://fn/game', { method: 'POST', headers: { Authorization: 'Bearer ' + j.uid }, body: JSON.stringify({ ...j.body, action: j.action }) })); out = { status: r.status, json: await r.json() }; }
  else if (req.url === '/patch') { Object.assign(tables().matches.find(m => m.id === j.id), j.set); out = {}; }
  out = { ...out, matches: tables().matches }; res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(out)); }).listen(+process.env.PORT, () => console.log('ready'));
