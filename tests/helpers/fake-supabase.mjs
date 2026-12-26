// A small in-memory stand-in for supabase-js, enough for the "game" edge
// function: from(table).select/insert/update/delete/upsert with the filters the
// function uses, and auth.getUser() that reads the caller from "Bearer <uid>".
// Tests reach the shared tables through globalThis.__FAKE_DB__.
const DB = globalThis.__FAKE_DB__ ||= { tables: {}, seq: 0 };
export function resetDb(seed = {}) { DB.tables = {}; for (const [t, rows] of Object.entries(seed)) DB.tables[t] = rows.map(r => ({ ...r })); }
export const tables = () => DB.tables;
const clone = v => (v === undefined ? v : JSON.parse(JSON.stringify(v)));
const uuid = () => 'm' + String(++DB.seq).padStart(4, '0');

function cmp(a, b) { if (a == null && b == null) return 0; if (a == null) return -1; if (b == null) return 1;
  const ta = Date.parse(a), tb = Date.parse(b);
  if (typeof a === 'string' && typeof b === 'string' && isFinite(ta) && isFinite(tb) && /\d{4}-\d\d-\d\dT/.test(a)) return ta - tb;
  return a < b ? -1 : a > b ? 1 : 0; }

class Query {
  constructor(table) { this.t = table; this.filters = []; this.op = 'select'; this.payload = null; this.wantRows = false; this.one = false; this.lim = null; this.ord = null; }
  rows() { return (DB.tables[this.t] ||= []); }
  select() { if (this.op === 'select') this.wantRows = true; else this.wantRows = true; return this; }
  insert(v) { this.op = 'insert'; this.payload = v; return this; }
  update(v) { this.op = 'update'; this.payload = v; return this; }
  delete() { this.op = 'delete'; return this; }
  upsert(v, o) { this.op = 'upsert'; this.payload = v; this.upsertOpts = o; return this; }
  eq(c, v) { this.filters.push(r => r[c] === v); return this; }
  neq(c, v) { this.filters.push(r => r[c] !== v); return this; }
  gt(c, v) { this.filters.push(r => cmp(r[c], v) > 0); return this; }
  lt(c, v) { this.filters.push(r => r[c] != null && cmp(r[c], v) < 0); return this; }
  is(c, v) { this.filters.push(r => (v === null ? r[c] == null : r[c] === v)); return this; }
  not(c, op, v) { if (op !== 'is' || (v !== null && v !== 'null')) throw new Error('fake: not ' + op); this.filters.push(r => r[c] != null); return this; }
  in(c, vs) { this.filters.push(r => vs.includes(r[c])); return this; }
  or(expr) { const parts = expr.split(',').map(p => { const [c, o, ...v] = p.split('.'); if (o !== 'eq') throw new Error('fake or'); return [c, v.join('.')]; });
    this.filters.push(r => parts.some(([c, v]) => r[c] === v)); return this; }
  order(c, o) { this.ord = [c, o && o.ascending === false ? -1 : 1]; return this; }
  limit(n) { this.lim = n; return this; }
  single() { this.one = true; return this; }
  match(r) { return this.filters.every(f => f(r)); }
  run() {
    const all = this.rows(); let out;
    if (this.op === 'insert') {
      const list = (Array.isArray(this.payload) ? this.payload : [this.payload]).map(r => {
        const row = { id: uuid(), created_at: new Date().toISOString(), updated_at: new Date().toISOString(), ...clone(r) };
        if (this.t === 'matches') row.roll_nonce ??= 0;
        all.push(row); return row; });
      out = list;
    } else if (this.op === 'upsert') {
      const keys = (this.upsertOpts && this.upsertOpts.onConflict ? this.upsertOpts.onConflict.split(',') : ['user_id']);
      out = (Array.isArray(this.payload) ? this.payload : [this.payload]).map(v => { const r = clone(v);
        const i = all.findIndex(x => keys.every(k => x[k] === r[k]));
        if (i >= 0) { if (!(this.upsertOpts && this.upsertOpts.ignoreDuplicates)) all[i] = { ...all[i], ...r }; } else all.push(r); return r; });
    } else if (this.op === 'update') {
      out = all.filter(r => this.match(r)); out.forEach(r => Object.assign(r, clone(this.payload)));
    } else if (this.op === 'delete') {
      out = all.filter(r => this.match(r)); DB.tables[this.t] = all.filter(r => !this.match(r));
    } else {
      out = all.filter(r => this.match(r));
      if (this.ord) { const [c, d] = this.ord; out = out.slice().sort((a, b) => d * cmp(a[c], b[c])); }
      if (this.lim != null) out = out.slice(0, this.lim);
    }
    out = clone(out);
    if (this.one) return out.length === 1 ? { data: out[0], error: null } : { data: null, error: out.length ? { message: 'multiple rows' } : { message: 'no rows' } };
    if (this.op !== 'select' && !this.wantRows) return { data: null, error: null };
    return { data: out, error: null };
  }
  then(res, rej) { try { return Promise.resolve(this.run()).then(res, rej); } catch (e) { return Promise.reject(e).then(res, rej); } }
}

export function createClient(_url, _key, opts) {
  const auth = opts && opts.global && opts.global.headers && opts.global.headers.Authorization;
  const uid = auth && auth.startsWith('Bearer ') ? auth.slice(7) : null;
  return {
    from: t => new Query(t),
    rpc: async () => ({ data: null, error: null }),
    auth: { getUser: async () => ({ data: { user: uid ? { id: uid, is_anonymous: uid.startsWith('guest') } : null } }) },
  };
}
