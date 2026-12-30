// Связь с домашним сервером. Чат видит те же функции, что раньше давал Firestore.
// Документы лежат в памяти телефона: чат открывается без сети. Записи без сети ждут связи.
import { L } from './ls.js';
import { applyOp, fits, arrange, collOf, idOf } from '../shared/ops.js';
export const cfg = window.OTBASY_CONFIG || {}, ready = true, db = {};
const HOME = new URL('api/', document.baseURI).href;

// ---- Значения ----
export class Timestamp { constructor(ms) { this.t = ms; } toMillis() { return this.t; } valueOf() { return this.t; } static fromMillis(ms) { return new Timestamp(ms); } }
class Mark { constructor(o) { this.o = o; } }
export const serverTimestamp = () => new Mark({ $n: 1 }), deleteField = () => new Mark({ $d: 1 }), arrayUnion = (...a) => new Mark({ $u: a });
const out = v => v instanceof Timestamp ? { $t: v.t } : v instanceof Mark ? v.o : Array.isArray(v) ? v.map(out) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined).map(([k, x]) => [k, out(x)])) : v;
const inn = v => Array.isArray(v) ? v.map(inn) : v && typeof v === 'object' ? typeof v.$t === 'number' ? new Timestamp(v.$t) : Object.fromEntries(Object.entries(v).map(([k, x]) => [k, inn(x)])) : v;
const rid = () => Array.from(crypto.getRandomValues(new Uint8Array(20)), b => 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'[b % 62]).join('');
const ref = p => ({ path: p, id: idOf(p) });
export const doc = (at, ...p) => at.coll && !p.length ? ref(at.coll + '/' + rid()) : ref([...(at.coll ? [at.coll] : []), ...p].join('/'));
export const collection = (_, ...p) => ({ coll: p.join('/') });
export const where = (f, s, v) => ({ w: [f, s, out(v)] }), orderBy = (f, d = 'asc') => ({ o: [f, d] }), limit = n => ({ n });
export const query = (c, ...x) => ({ coll: c.coll, q: { c: c.coll, w: x.filter(y => y.w).map(y => y.w), ...(x.find(y => y.o) || {}), ...(x.find(y => y.n) || {}) } });
const Q = r => r.q || { c: r.coll, w: [] };

// ---- Память телефона ----
let idb0; const idb = () => idb0 ||= new Promise((r, j) => { const q = indexedDB.open('otbasy-home', 1); q.onupgradeneeded = () => { const d = q.result; d.createObjectStore('docs', { keyPath: 'p' }).createIndex('c', 'c'); d.createObjectStore('out', { keyPath: 'n' }); d.createObjectStore('blobs', { keyPath: 'p' }).createIndex('t', 't'); }; q.onsuccess = () => r(q.result); q.onerror = () => j(q.error); });
const tx = async (s, m, f) => { const d = await idb(); return new Promise((r, j) => { const t = d.transaction(s, m), q = f(t.objectStore(s)); t.oncomplete = () => r(q?.result); t.onerror = t.onabort = () => j(t.error); }); };
const mem = new Map(), loads = new Map();                       // коллекция: Map(путь: { d, v })
const load = c => { if (!loads.has(c)) loads.set(c, tx('docs', 'readonly', s => s.index('c').getAll(c)).then(l => { const m = coll(c); for (const x of l) if (!m.has(x.p)) m.set(x.p, { d: x.d, v: x.v }); }, () => {})); return loads.get(c); };
const coll = c => { if (!mem.has(c)) mem.set(c, new Map()); return mem.get(c); };
let puts = new Map(), pt; const flush = () => { const l = puts; puts = new Map(); pt = 0; tx('docs', 'readwrite', s => { for (const [p, x] of l) x ? s.put({ p, c: collOf(p), d: x.d, v: x.v }) : s.delete(p); }).catch(() => {}); };
function base(p, d, v) {
  const m = coll(collOf(p)), was = m.get(p); if (d) { if (was && was.v > v) return; m.set(p, { d, v }); puts.set(p, { d, v }); } else { m.delete(p); puts.set(p, null); }
  pt ||= setTimeout(flush, 150);
}
// Записи, которые сервер ещё не подтвердил.
const wait = []; let outN = Date.now(), shift = 0; const nowS = () => Date.now() + shift;
function view(p) { const b = coll(collOf(p)).get(p); let d = b?.d || null, pend = false; for (const w of wait) for (const o of w.w) if (o.p === p) { try { d = applyOp(d, o, w.t); pend = true; } catch {} } return d ? { p, d, v: b?.v || 0, pend } : null; }
function pick(q) { const m = coll(q.c), ps = new Set(m.keys()); for (const w of wait) for (const o of w.w) if (collOf(o.p) === q.c) ps.add(o.p); const l = []; for (const p of ps) { const x = view(p); if (x && fits(q, x.d)) l.push(x); } return arrange(q, l); }

// ---- Слушатели ----
const subs = new Map(); let subN = 0;
const snapD = (x, p, cached) => ({ id: idOf(p), ref: ref(p), exists: () => !!x, data: () => x ? inn(x.d) : undefined, metadata: { hasPendingWrites: !!x?.pend, fromCache: cached } });
function emit(s) {
  if (s.dead || (!s.server && !s.cached)) return; const cached = !s.server || !online();
  if (s.p) { const x = view(s.p), k = JSON.stringify([x && x.d, s.meta && x?.pend]); if (s.sent && s.k === k && (!s.meta || s.c === cached)) return; s.sent = true; s.k = k; s.c = cached; return s.cb(snapD(x, s.p, cached)); }
  const l = pick(s.q), now = new Map(l.map(x => [x.p, x])), was = s.last || new Map(), ch = [], key = x => x.k ||= JSON.stringify(x.d);
  for (const [p, x] of was) if (!now.has(p)) ch.push({ type: 'removed', doc: snapD(x, p, cached) });
  for (const [p, x] of now) { const o = was.get(p); if (!o) ch.push({ type: 'added', doc: snapD(x, p, cached) }); else if (key(o) !== key(x)) ch.push({ type: 'modified', doc: snapD(x, p, cached) }); else if (o.pend !== x.pend) ch.push({ type: 'modified', only: true, doc: snapD(x, p, cached) }); }
  const data = ch.filter(c => !c.only); if (s.sent && !(s.meta ? ch.length || s.c !== cached : data.length)) { s.last = now; return; }
  s.sent = true; s.c = cached; s.last = now; const docs = l.map(x => snapD(x, x.p, cached));
  s.cb({ docs, size: docs.length, empty: !docs.length, forEach: f => docs.forEach(f), docChanges: o => o?.includeMetadataChanges ? ch : data, metadata: { fromCache: cached, hasPendingWrites: l.some(x => x.pend) } });
}
const touch = paths => { const cs = new Set(paths.map(collOf)), ps = new Set(paths); for (const s of [...subs.values()]) if (s.p ? ps.has(s.p) : cs.has(s.q.c)) emit(s); };
export function onSnapshot(r, ...a) {
  const opt = typeof a[0] === 'function' ? {} : a.shift(), s = { id: ++subN, cb: a[0], err: a[1], meta: !!opt.includeMetadataChanges, ...(r.path ? { p: r.path } : { q: Q(r) }) }; subs.set(s.id, s);
  const c = s.p ? collOf(s.p) : s.q.c;
  load(c).then(() => { if (s.dead) return; const has = s.p ? view(s.p) : pick(s.q).length; if (has) { s.cached = true; emit(s); } else setTimeout(() => { if (!s.server && !online()) { s.cached = true; emit(s); } }, 4000); ask(s); });
  return () => { s.dead = true; subs.delete(s.id); if (online()) tell({ op: 'unsub', id: s.id }); };
}
async function ask(s) {
  if (!online() || s.dead) return; const l = s.p ? [view(s.p)].filter(Boolean) : pick(s.q), have = {}; for (const x of l) { const b = coll(collOf(x.p)).get(x.p); if (b) have[x.p] = b.v; }
  try {
    const r = await rpc({ op: 'sub', id: s.id, ...(s.p ? { p: s.p } : { q: s.q }), have }); if (s.dead) return; for (const [p, d, v] of r.docs) base(p, d, v); prune(s, r.ids); s.server = true; emit(s); touch(r.docs.map(x => x[0]));
  } catch (e) { if (e.code === 'net' || s.dead) return; subs.delete(s.id); s.dead = true; s.err?.(e); }
}
// Сервер назвал все документы запроса. Лишние документы памяти удаляем.
function prune(s, ids) {
  const ok = new Set(ids); if (s.p) { if (!ok.has(s.p)) base(s.p, null); return; } const m = coll(s.q.c), full = !s.q.n || ids.length < s.q.n, edge = full ? -Infinity : Math.min(...ids.map(p => m.get(p)?.d.at?.$t ?? 0));
  for (const [p, x] of [...m]) if (!ok.has(p) && fits(s.q, x.d) && (full || (x.d.at?.$t ?? 0) > edge)) base(p, null);
}

// ---- Соединение ----
let ws = null, open = false, me = null, n = 0, delay = 500, timer = 0, beat = 0, heard = 0; const calls = new Map(), waiting = [];
const online = () => open;
const tell = m => { try { ws.send(JSON.stringify(m)); } catch {} };
const fail = c => Object.assign(new Error(c), { code: c });
const rpc = m => new Promise((r, j) => { if (!ws || ws.readyState !== 1) return j(fail('net')); const i = ++n; calls.set(i, [r, j]); tell({ ...m, i }); });
export const net = new EventTarget();
function connect() {
  if (!me || ws) return; clearTimeout(timer); const w = ws = new WebSocket(HOME.replace(/^http/, 'ws') + 'live'); heard = Date.now();
  w.onopen = async () => {
    try { const r = await rpc({ op: 'hello', tok: me.tok }); shift = r.now - Date.now(); me.bell = r.bell; open = true; delay = 500; net.dispatchEvent(new Event('on')); waiting.splice(0).forEach(f => f()); send(); for (const s of [...subs.values()]) load(s.p ? collOf(s.p) : s.q.c).then(() => ask(s)); }
    catch (e) { if (e.code === 'unauthenticated') net.dispatchEvent(new Event('out')); w.close(); }
  };
  w.onmessage = e => { heard = Date.now(); const m = JSON.parse(e.data); if (m.i) { const c = calls.get(m.i); calls.delete(m.i); if (c) m.err ? c[1](fail(m.err)) : c[0](m.ok); return; } if (m.t === 'ch') { const s = subs.get(m.id); for (const [p, d, v] of m.set) base(p, d, v); for (const p of m.del) base(p, null); touch([...m.set.map(x => x[0]), ...m.del]); if (s && !s.sent) emit(s); } };
  w.onclose = () => { if (ws !== w) return; ws = null; const was = open; open = false; for (const [, c] of calls) c[1](fail('net')); calls.clear(); if (was) net.dispatchEvent(new Event('off')); timer = setTimeout(connect, delay); delay = Math.min(delay * 1.7, document.hidden ? 60000 : 8000); };
  clearInterval(beat); beat = setInterval(() => { if (!ws) return; if (Date.now() - heard > 45000) { const x = ws; x.onclose(); x.close(); return; } if (open) tell({ op: 'p' }); }, 18000);
}
const wake = () => { if (!me) return; delay = 500; if (!ws) connect(); else if (open) { const t = heard; tell({ op: 'p' }); setTimeout(() => { if (ws && heard === t) { const x = ws; x.onclose(); x.close(); clearTimeout(timer); connect(); } }, 4000); } };
document.addEventListener('visibilitychange', () => document.hidden || wake()); addEventListener('online', wake); addEventListener('pageshow', wake);
const up = ms => open ? Promise.resolve(true) : new Promise(r => { const t = setTimeout(() => r(false), ms); waiting.push(() => { clearTimeout(t); r(true); }); });

// ---- Записи ----
let sending = false;
async function send() {
  if (sending) return; sending = true;
  while (open) {
    const w = wait.find(x => !x.done); if (!w) break;
    try { const r = await rpc({ op: 'write', key: w.key, w: w.w }); for (const [p, d, v] of r) base(p, d, v); end(w); w.ok?.(); } catch (e) { if (e.code === 'net') break; end(w); w.no ? w.no(e) : console.warn('write', e.code); }
  }
  sending = false;
}
function end(w) { w.done = true; wait.splice(wait.indexOf(w), 1); tx('out', 'readwrite', s => s.delete(w.n)).catch(() => {}); touch(w.w.map(o => o.p)); }
function commit(ops) {
  const w = { n: ++outN, key: rid(), t: nowS(), w: ops.map(([o, r, d]) => ({ o, p: r.path, ...(d ? { d: out(d) } : {}) })) };
  const r = new Promise((ok, no) => { w.ok = ok; w.no = no; }); wait.push(w); tx('out', 'readwrite', s => s.put({ n: w.n, key: w.key, t: w.t, w: w.w })).catch(() => {});
  Promise.all(w.w.map(o => load(collOf(o.p)))).then(() => { if (!w.done) touch(w.w.map(o => o.p)); }); send(); return r;
}
export const setDoc = (r, d, o) => commit([[o?.merge ? 'merge' : 'set', r, d]]), updateDoc = (r, d) => commit([['update', r, d]]), deleteDoc = r => commit([['del', r]]);
export const addDoc = async (c, d) => { const r = doc(c); await setDoc(r, d); return r; };
export const writeBatch = () => { const l = []; return { set: (r, d) => l.push(['set', r, d]), update: (r, d) => l.push(['update', r, d]), delete: r => l.push(['del', r]), commit: () => commit(l) }; };

// ---- Одно чтение ----
export async function getDocFromCache(r) { await load(collOf(r.path)); const x = view(r.path); if (!x) throw fail('unavailable'); return snapD(x, r.path, true); }
export async function getDocFromServer(r) { if (!await up(9000)) throw fail('unavailable'); const a = await rpc({ op: 'get', p: r.path }); if (a.docs[0]) base(...a.docs[0]); else base(r.path, null); return snapD(view(r.path), r.path, false); }
const KEEP = /^(meta|vault|sessions)\//;
export async function getDoc(r) { if (KEEP.test(r.path) || !await up(5000)) { try { return await getDocFromCache(r); } catch (e) { if (!open && !await up(9000)) throw e; } } return getDocFromServer(r); }
export async function getDocs(r) { if (!await up(9000)) throw fail('unavailable'); const q = Q(r), a = await rpc({ op: 'get', q }); for (const [p, d, v] of a.docs) base(p, d, v); const docs = a.docs.map(([p, d]) => snapD({ d }, p, false)); return { docs, size: docs.length, forEach: f => docs.forEach(f) }; }

// ---- Файлы ----
const BLOB_MB = 300 * 1048576;
export async function putBlob(p, u8, exp) {
  for (let i = 0; ; i++) {
    try { const r = await fetch(HOME + 'blob/' + p, { method: 'PUT', headers: { authorization: 'Bearer ' + me.tok, 'content-type': 'application/octet-stream', ...(exp ? { 'x-exp': String(exp) } : {}) }, body: u8 }); if (r.ok) break; if (r.status < 500 || r.status === 507) throw fail((await r.json().catch(() => ({}))).err || 'internal'); } catch (e) { if (e.code || i > 30) throw e.code ? e : fail('unavailable'); }
    await new Promise(r => setTimeout(r, Math.min(8000, 600 * (i + 1))));
  }
  tx('blobs', 'readwrite', s => s.put({ p, d: u8, t: Date.now() })).catch(() => {});
}
export async function getBlob(p) {
  const c = await tx('blobs', 'readonly', s => s.get(p)).catch(() => null); if (c) return c.d;
  const r = await fetch(HOME + 'blob/' + p, { headers: { authorization: 'Bearer ' + me.tok } }); if (!r.ok) throw fail('not-found'); const d = new Uint8Array(await r.arrayBuffer()); tx('blobs', 'readwrite', s => s.put({ p, d, t: Date.now() })).then(trim, () => {}); return d;
}
let tr = 0; async function trim() { if (tr++ % 40) return; const l = await tx('blobs', 'readonly', s => s.index('t').getAllKeys()).catch(() => []); if (l.length * 450000 > BLOB_MB) tx('blobs', 'readwrite', s => { l.slice(0, l.length >> 2).forEach(k => s.delete(k)); }).catch(() => {}); }

// ---- Вход ----
export const auth = { currentUser: null }; const heardAuth = [];
export async function api(f, b = {}) {
  let r; try { r = await fetch(HOME + f, { method: 'POST', headers: { 'content-type': 'application/json', ...(me ? { authorization: 'Bearer ' + me.tok } : {}) }, body: JSON.stringify(b) }); } catch { throw fail('auth/network-request-failed'); }
  const j = await r.json().catch(() => ({})); if (!r.ok) throw fail(j.err || (r.status > 500 ? 'auth/network-request-failed' : 'internal')); return j;
}
function enter(u) { me = u; auth.currentUser = u; if (u) { L.user = JSON.stringify({ uid: u.uid, sid: u.sid, tok: u.tok, was: !!u.was, phone: u.phone }); connect(); } else { delete L.user; const w = ws; ws = null; open = false; w?.close(); } heardAuth.forEach(f => f(u)); }
export const signUp = async (phone, pass, device) => { const u = await api('register', { phone, pass, device }); enter({ ...u, phone }); return { user: auth.currentUser }; };
export const signIn = async (phone, pass, device) => { const u = await api('login', { phone, pass, device }); enter({ ...u, phone }); return { user: auth.currentUser }; };
export const signOut = async () => { if (me) await api('logout').catch(() => {}); enter(null); };
export const bell = () => me?.bell;
export function onAuthStateChanged(_, f) {
  heardAuth.push(f); let u = null; try { u = JSON.parse(L.user || 'null'); } catch {}
  tx('out', 'readonly', s => s.getAll()).catch(() => []).then(l => { if (u) for (const x of l) wait.push(x); if (u) { me = u; auth.currentUser = u; connect(); } f(u); });
}
export async function clearAll() { subs.clear(); wait.length = 0; mem.clear(); const w = ws; ws = null; me = null; open = false; w?.close(); try { (await idb()).close(); } catch {} idb0 = null; await new Promise(r => { const q = indexedDB.deleteDatabase('otbasy-home'); q.onsuccess = q.onerror = q.onblocked = r; }); }
