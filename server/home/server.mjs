// «Отбасы чат» на домашнем сервере: страницы, база, живая связь, файлы, звонок для закрытого приложения.
import http from 'node:http'; import crypto from 'node:crypto'; import fs from 'node:fs'; import path from 'node:path'; import { promisify } from 'node:util';
import pg from 'pg'; import { WebSocketServer } from 'ws'; import * as webpush from 'web-push';
import { applyOp, fits, arrange, collOf, idOf, msOf, isT } from '../../shared/ops.js';
import { makeRules, SAFE } from './rules.mjs'; import { makeMove } from './move.mjs';

const E = process.env, FILES = E.SHOP_FILES, WWW = E.SHOP_WWW, OLD = 'https://woodlasercutshop.github.io', BASE = '/OtbasyChat', URL_ = E.SHOP_BASE || 'http://localhost' + BASE;
const scrypt = promisify(crypto.scrypt), rid = n => crypto.randomBytes(n).toString('base64url').replace(/[-_]/g, 'x'), sha = s => crypto.createHash('sha256').update(s).digest('hex');
const db = new pg.Pool({ host: E.SHOP_PGHOST || '/var/run/postgresql', port: +E.SHOP_PGPORT || 5432, database: E.SHOP_DB, user: E.SHOP_DB, max: 6 });
db.on('error', e => console.error('db', e.message));
const q = (t, a) => db.query(t, a), fault = (code, status = 400) => Object.assign(new Error(code), { code, status });
const kv = async (k, v) => { if (v === undefined) return (await q('select value from home.kv where key=$1', [k])).rows[0]?.value; await q('insert into home.kv values($1,$2) on conflict (key) do update set value=excluded.value', [k, v]); };

// ---- Документы ----
const cache = new Map();
async function get(p) {
  if (cache.has(p)) return cache.get(p)?.data || null;
  const r = (await q('select data, v, old from chat.docs where path=$1', [p])).rows[0] || null; keep(p, r && { data: r.data, v: +r.v, old: r.old }); return r?.data || null;
}
function keep(p, r) { cache.delete(p); cache.set(p, r); if (cache.size > 8000) for (const k of cache.keys()) { cache.delete(k); if (cache.size <= 7000) break; } }
const R = makeRules(get);
// Все записи и подписки идут по одной.
let tail = Promise.resolve();
const lock = f => { const r = tail.then(f); tail = r.catch(() => {}); return r; };
let last = 0; const clock = () => last = Math.max(Date.now(), last + 1);

async function save(changes, old = false, key = '') {
  const c = await db.connect();
  try {
    await c.query('begin');
    for (const x of changes) {
      if (x.data) x.v = +(await c.query(`insert into chat.docs(path, coll, at, data, v, old) values($1,$2,$3,$4,nextval('chat.ver'),$5) on conflict (path) do update set at=excluded.at, data=excluded.data, v=excluded.v, old=excluded.old returning v`, [x.path, collOf(x.path), isT(x.data.at) ? x.data.at.$t : null, JSON.stringify(x.data), old])).rows[0].v;
      else await c.query('delete from chat.docs where path=$1', [x.path]);
    }
    if (key) await c.query('insert into chat.ops(key) values($1) on conflict do nothing', [key]);
    await c.query('commit');
  } catch (e) { await c.query('rollback').catch(() => {}); throw e; } finally { c.release(); }
  for (const x of changes) keep(x.path, x.data && { data: x.data, v: x.v, old });
}
async function write(u, ops, key) {
  if (!Array.isArray(ops) || !ops.length || ops.length > 20) throw fault('invalid-argument');
  const out = () => Promise.all([...new Set(ops.map(o => o.p))].map(async p => [p, await get(p), cache.get(p)?.v || 0]));
  if (key && (await q('select 1 from chat.ops where key=$1', [u.uid + key])).rowCount) return out();
  const now = clock(), step = new Map(), ch = [];
  for (const o of ops) {
    if (typeof o.p !== 'string' || !['set', 'merge', 'update', 'del'].includes(o.o)) throw fault('invalid-argument');
    const was = step.has(o.p) ? step.get(o.p) : await get(o.p), d = applyOp(was, o, now);
    if (!was && !d) continue;
    if (!await R.write(u, o.p, was, d, now)) throw fault('permission-denied');
    step.set(o.p, d); ch.push({ path: o.p, was, data: d });
  }
  if (ch.length) { await save(ch, false, key && u.uid + key); await spread(ch); }
  return out();
}
const inner = ch => save(ch).then(() => spread(ch));

// ---- Живая связь ----
const socks = new Set();
const put = (s, o) => { if (s.readyState === 1) s.send(JSON.stringify(o)); };
async function spread(ch) {
  dropFiles(ch);
  for (const s of socks) {
    if (!s.u) continue;
    for (const [id, sub] of s.subs) {
      const set = [], del = [];
      for (const x of ch) {
        if (sub.p ? sub.p !== x.path : sub.q.c !== collOf(x.path)) continue;
        if (x.data && (sub.p || fits(sub.q, x.data)) && await R.read(s.u, x.path, x.data)) set.push([x.path, x.data, x.v]);
        else if (sub.p || !x.was || fits(sub.q, x.was) || !x.data) del.push(x.path);
      }
      if (set.length || del.length) put(s, { t: 'ch', id, set, del });
    }
  }
  for (const x of ch) await bells(x).catch(e => console.error('bell', e.message));
}
async function find(qr) {
  const r = await q(`select path p, data d, v from chat.docs where coll=$1 ${qr.o ? `order by at ${qr.o[1] === 'desc' ? 'desc' : 'asc'} nulls last, path` : ''} ${qr.n ? 'limit ' + Math.min(5000, Math.max(1, qr.n | 0)) : ''}`, [qr.c]);
  return arrange(qr, r.rows.map(x => ({ p: x.p, d: x.d, v: +x.v })).filter(x => fits(qr, x.d)));
}
const goodQ = x => x && typeof x.c === 'string' && x.c.length < 200 && (!x.w || (Array.isArray(x.w) && x.w.length < 4)) && (!x.o || x.o[0] === 'at') && (!x.n || Number.isInteger(x.n));
async function onMsg(s, m) {
  if (m.op === 'p') return put(s, { t: 'p' });
  if (m.op === 'hello') {
    const a = await who(m.tok); if (!a) { put(s, { i: m.i, err: 'unauthenticated' }); return s.close(4001); }
    s.u = a; put(s, { i: m.i, ok: { now: Date.now(), bell: bellKey(a.sid) } }); return;
  }
  if (!s.u) throw fault('unauthenticated');
  if (m.op === 'write') return put(s, { i: m.i, ok: await write(s.u, m.w, String(m.key || '').slice(0, 40)) });
  if (m.op === 'unsub') return s.subs.delete(m.id);
  if (m.op === 'sub' || m.op === 'get') {
    let rows; const have = m.have || {};
    if (typeof m.p === 'string') { const d = await get(m.p); if (!await R.read(s.u, m.p, d)) throw fault('permission-denied'); rows = d ? [{ p: m.p, d, v: cache.get(m.p).v }] : []; }
    else { if (!goodQ(m.q) || !await R.listen(s.u, m.q)) throw fault('permission-denied'); rows = await find(m.q); }
    if (m.op === 'sub') { if (s.subs.size > 900) throw fault('resource-exhausted'); s.subs.set(m.id, { p: m.p, q: m.q }); }
    return put(s, { i: m.i, ok: { ids: rows.map(x => x.p), docs: rows.filter(x => have[x.p] !== x.v).map(x => [x.p, x.d, x.v]) } });
  }
  throw fault('invalid-argument');
}
const wss = new WebSocketServer({ noServer: true, maxPayload: 2 << 20, perMessageDeflate: { threshold: 2048 } });
wss.on('connection', s => {
  s.subs = new Map(); s.live = true; socks.add(s); s.on('pong', () => s.live = true); s.on('error', () => {}); s.on('close', () => socks.delete(s));
  const t = setTimeout(() => !s.u && s.close(4001), 15000); s.on('close', () => clearTimeout(t));
  s.on('message', b => { s.live = true; let m; try { m = JSON.parse(b); } catch { return s.close(1003); } lock(() => onMsg(s, m)).catch(e => { if (!e.code) console.error(e); put(s, { i: m.i, err: typeof e.code === 'string' && /^[a-z-]+$/.test(e.code) ? e.code : 'internal' }); }); });
});
setInterval(() => { for (const s of socks) { if (!s.live) { s.terminate(); continue; } s.live = false; try { s.ping(); } catch {} } }, 40000).unref();

// ---- Вход ----
const tokens = new Map();
async function who(tok) {
  if (typeof tok !== 'string' || tok.length < 20 || tok.length > 100) return null; const h = sha(tok);
  if (!tokens.has(h)) { const r = (await q('select t.uid, t.sid, a.phone from chat.tokens t join chat.accounts a on a.uid=t.uid where t.hash=$1', [h])).rows[0]; if (!r) return null; tokens.set(h, r); q('update chat.tokens set seen=now() where hash=$1', [h]).catch(() => {}); }
  return tokens.get(h);
}
async function dropToken(sid) { await q('delete from chat.tokens where sid=$1', [sid]); await q('delete from chat.push where sid=$1', [sid]); for (const [h, t] of tokens) if (t.sid === sid) tokens.delete(h); for (const b of streams) if (b.sid === sid) b.res.end(); }
const tries = new Map();
function limit(k, n, min) { const now = Date.now(), a = (tries.get(k) || []).filter(t => t > now - min * 60000); if (a.length >= n) throw fault('auth/too-many-requests', 429); a.push(now); tries.set(k, a); if (tries.size > 5000) tries.clear(); }
const hash = async (pass, salt) => (await scrypt(pass, salt, 32, { N: 16384, r: 8, p: 1 })).toString('hex');
async function open(uid, device) { const tok = rid(32), sid = uid + '_' + rid(9); await q('insert into chat.tokens(hash, uid, sid, device) values($1,$2,$3,$4)', [sha(tok), uid, sid, String(device || '').slice(0, 60)]); return { uid, sid, tok }; }
const phoneOf = x => { if (!/^\d{10,15}$/.test(x?.phone)) throw fault('auth/invalid-phone'); if (typeof x.pass !== 'string' || x.pass.length < 40 || x.pass.length > 60) throw fault('auth/invalid-credential'); return x.phone; };
const move = makeMove({ get, lock, save, spread, q, kv, fault, FILES, isOld: async p => { await get(p); const c = cache.get(p); return !c || c.old; } });
const account = async phone => (await q('select * from chat.accounts where phone=$1', [phone])).rows[0];
const ready = async uid => !!await get('vault/' + uid);
const api = {
  async register(b, ip) {
    const phone = phoneOf(b); limit('r' + ip, 6, 60); limit('r', 40, 60);
    if (await account(phone)) throw fault('auth/email-already-in-use');
    // Участник прежнего чата входит с прежним паролем.
    if ((await q(`select 1 from chat.docs where coll='users' and data->>'phone'=$1`, [phone])).rowCount || await move.check(phone, b.pass)) throw fault('auth/email-already-in-use');
    const uid = rid(20).slice(0, 26), salt = rid(16);
    await q('insert into chat.accounts(uid, phone, salt, hash) values($1,$2,$3,$4)', [uid, phone, salt, await hash(b.pass, salt)]); return { ...await open(uid, b.device), ready: true };
  },
  async login(b, ip) {
    const phone = phoneOf(b); limit('l' + ip, 20, 10); limit('l' + phone, 10, 10); let a = await account(phone);
    if (!a || !a.hash) {                                       // первый вход участника прежнего чата
      const uid = await move.check(phone, b.pass); if (!uid || (a && a.uid !== uid)) throw fault('auth/invalid-credential'); const salt = rid(16);
      await q('insert into chat.accounts(uid, phone, salt, hash, old) values($1,$2,$3,$4,true) on conflict (uid) do update set salt=excluded.salt, hash=excluded.hash', [uid, phone, salt, await hash(b.pass, salt)]); a = { uid };
      return { ...await open(uid, b.device), ready: await ready(uid), was: true };
    }
    const h = await hash(b.pass, a.salt); if (!crypto.timingSafeEqual(Buffer.from(h), Buffer.from(a.hash))) throw fault('auth/invalid-credential');
    const was = (await q(`select old from chat.accounts where uid=$1`, [a.uid])).rows[0].old; return { ...await open(a.uid, b.device), ready: await ready(a.uid) || !was, was };
  },
  async ready(b, ip, u) { return { ready: await ready(u.uid) }; },
  async logout(b, ip, u) { await lock(async () => { const p = 'sessions/' + u.sid, was = await get(p); if (was) await inner([{ path: p, was, data: null }]); await dropToken(u.sid); }); return { ok: 1 }; },
  // Код владельца: команда sudo otbasy code на ноутбуке.
  async claim(b, ip, u) {
    limit('c' + u.uid, 6, 15); limit('c', 30, 60); const [h, exp] = String(await kv('owner_code') || '').split('|'), code = String(b.code || '').replace(/\D/g, '');
    if (!h || Date.now() > +exp || u.phone !== (E.OWNER_PHONE || '77081241853') || sha('owner' + code) !== h) throw fault('bad-code');
    await lock(async () => { const o = await get('meta/owner'); if (o && o.uid !== u.uid) throw fault('bad-code'); await kv('owner_code', ''); if (!o) await inner([{ path: 'meta/owner', was: null, data: { uid: u.uid } }]); await activate(u, b.device); }); return { ok: 1 };
  },
  // Код перехода: его показывает прежний чат, где участник уже вошёл.
  async pass(b, ip, u) {
    limit('p' + u.uid, 5, 10); const r = (await q('delete from chat.pass where uid=$1 and hash=$2 and exp > now() returning uid', [u.uid, sha(u.uid + String(b.code || '').replace(/\D/g, ''))])).rowCount; if (!r) throw fault('bad-code');
    await lock(() => activate(u, b.device)); return { ok: 1 };
  },
  // Старого телефона нет: участник начинает без прежних сообщений.
  async fresh(b, ip, u) { limit('f' + u.uid, 3, 60); await lock(async () => { if (await ready(u.uid)) throw fault('permission-denied'); await move.forget(u.uid, inner); }); return { ok: 1 }; },
  async push(b, ip, u) {
    if (!await R.member(u)) throw fault('permission-denied', 403); const s = b.sub; if (!s) { await q('delete from chat.push where sid=$1', [u.sid]); return { ok: 1 }; }
    if (!['web', 'wake'].includes(b.kind) || !HOSTS.test(s.endpoint) || s.endpoint.length > 1000 || (b.kind === 'web' && !(s.keys?.p256dh && s.keys?.auth))) throw fault('invalid-argument');
    await q('delete from chat.push where endpoint=$1 and sid<>$2', [s.endpoint, u.sid]);
    await q('insert into chat.push(sid, uid, kind, endpoint, keys) values($1,$2,$3,$4,$5) on conflict (sid) do update set kind=excluded.kind, endpoint=excluded.endpoint, keys=excluded.keys', [u.sid, u.uid, b.kind, s.endpoint, JSON.stringify(s.keys || null)]);
    // Адрес для запасного сигнала проверяем сразу: Google отвергает негодный адрес.
    if (b.kind === 'wake') { await send({ sid: u.sid, endpoint: s.endpoint }, null, 60, 'test'); if (!(await q('select 1 from chat.push where sid=$1', [u.sid])).rowCount) { console.log('wake: gone'); throw fault('gone'); } }
    return { ok: 1 };
  },
};
const activate = (u, device) => inner([{ path: 'sessions/' + u.sid, was: null, data: { uid: u.uid, device: String(device || '').slice(0, 60), at: { $t: clock() } } }]);
const OPEN = new Set(['register', 'login']);

// ---- Звонок для закрытого приложения ----
// Приложение Android держит свою связь с этим сервером. Браузер и iPhone получают Web Push.
const HOSTS = /^https:\/\/([\w.-]+\.)?(fcm\.googleapis\.com|push\.apple\.com|push\.services\.mozilla\.com|notify\.windows\.com)\//;
let secret = '', vapid; const streams = new Set(), acked = new Map(), rings = new Map();
const bellKey = sid => sid + '.' + crypto.createHmac('sha256', secret).update(sid).digest('base64url');
async function bellUser(k) { const [sid, m] = String(k || '').split('.'); if (!SAFE.test(sid) || !m) return null; const w = bellKey(sid); if (w.length !== k.length || !crypto.timingSafeEqual(Buffer.from(w), Buffer.from(k))) return null; const s = await get('sessions/' + sid); return s && { uid: s.uid, sid, phone: '' }; }
async function ringBell(uid, d, ttl) {
  const id = ttl ? +(await q(`insert into chat.events(uid, data, exp) values($1,$2, now() + $3 * interval '1 second') returning id`, [uid, JSON.stringify(d), ttl])).rows[0].id : 0;
  const line = `data: ${JSON.stringify({ ...d, to: uid, id })}\n\n`; for (const b of streams) if (b.uid === uid) b.res.write(line);
  if (d.t === 'read') return;
  for (const s of (await q('select sid, kind, endpoint, keys from chat.push where uid=$1', [uid])).rows) {
    if (s.kind === 'web') { const small = d.ct && d.ct.length > 2600 ? { ...d, ct: undefined, iv: undefined } : d; send(s, JSON.stringify({ ...small, to: uid }), ttl, d.t); }
    else setTimeout(() => { if ((acked.get(s.sid) || 0) < id) send(s, null, ttl, d.t); }, [...streams].some(b => b.sid === s.sid) ? 3500 : 0);
  }
}
async function send(s, body, ttl, t) {
  try { await webpush.sendNotification({ endpoint: s.endpoint, keys: s.keys || undefined }, body, { TTL: Math.min(ttl || 60, 604800), urgency: 'high', vapidDetails: { subject: 'mailto:otbasy@' + (new URL(URL_).hostname || 'localhost'), publicKey: vapid.publicKey, privateKey: vapid.privateKey }, timeout: 10000 }); }
  catch (e) { if (e.statusCode === 404 || e.statusCode === 410) await q('delete from chat.push where sid=$1', [s.sid]).catch(() => {}); else console.error('push', t, e.statusCode || e.message); }
}
async function bells({ path: p, was, data: d, quiet }) {
  if (quiet) return;
  const [a, b, c, e] = p.split('/');
  if (a === 'chats' && c === 'messages' && !was && d && d.type !== 'sys') {
    const ch = await get('chats/' + b);
    for (const u of ch.members) { if (u === d.from || !(await get('users/' + u))?.approved || (await get('prefs/' + u))?.muted?.[b]) continue; await ringBell(u, { t: 'msg', cid: b, mid: e, from: d.from, mt: d.type, at: msOf(d.at), ...(d.ct.length < 60000 ? { ct: d.ct, iv: d.iv } : {}) }, 604800); }
  }
  if (a === 'chats' && c === 'live' && d && msOf(d.read) !== msOf(was?.read)) await ringBell(e, { t: 'read', cid: b }, 0);
  if (a === 'calls' && !c) {
    if (!was && d) { rings.set(b, new Set([d.from])); setTimeout(() => rings.delete(b), 36e5).unref(); for (const u of d.members) if (u !== d.from) await ringBell(u, { t: 'call', id2: b, cid: d.chat, from: d.from, video: d.video ? '1' : '0', at: msOf(d.at) }, 45); }
    if (was && d) {
      const was1 = rings.get(b) || new Set([d.from]);
      for (const u of Object.keys(d.joined || {})) if (!was1.has(u)) { was1.add(u); await ringBell(u, { t: 'end', id2: b, quiet: 1 }, 45); }
      if (d.ended && !was.ended) for (const u of d.members) if (!was1.has(u)) await ringBell(u, { t: 'end', id2: b, cid: d.chat, from: d.from, ...((await get(`users/${u}/calls/${b}`))?.state === 'declined' ? { quiet: 1 } : {}) }, 604800);
    }
  }
  if (a === 'sessions' && was && !d) await dropToken(b);
}
async function bell(req, res, url) {
  const u = await bellUser((req.headers.authorization || '').slice(7)); if (!u) throw fault('unauthenticated', 401);
  const act = url.pathname.slice(9);
  if (!act) {
    const lastId = Math.max(0, +url.searchParams.get('last') | 0);
    await lock(async () => {
      res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', 'x-accel-buffering': 'no' });
      const top = +(await q('select coalesce(max(id),0) m from chat.events')).rows[0].m; res.write(`data: ${JSON.stringify({ t: 'hi', top })}\n\n`);
      // Первое подключение телефона: старые сообщения не всплывают.
      if (lastId) for (const r of (await q('select id, data from chat.events where uid=$1 and id>$2 and exp>now() order by id limit 200', [u.uid, lastId])).rows) {
        if (r.data.t === 'msg') { const rd = await get(`chats/${r.data.cid}/live/${u.uid}`); if (msOf(rd?.read) >= r.data.at) continue; const m = await get(`chats/${r.data.cid}/messages/${r.data.mid}`); if (!m || m.deleted) continue; }
        res.write(`data: ${JSON.stringify({ ...r.data, to: u.uid, id: +r.id })}\n\n`);
      }
      const b = { uid: u.uid, sid: u.sid, res }; for (const x of streams) if (x.sid === u.sid) x.res.end(); streams.add(b); res.on('close', () => streams.delete(b));
    }); return;
  }
  if (req.method !== 'POST') throw fault('method', 405); const b = JSON.parse(await body(req, 1 << 20) || '{}'); let out = { ok: 1 };
  if (act === '/ack') {
    const to = +b.last | 0, from = acked.get(u.sid) || 0; if (to > from) { acked.set(u.sid, to);
      // Телефон получил сообщения: у отправителя появляются две галочки.
      const cids = [...new Set((await q(`select data->>'cid' cid from chat.events where uid=$1 and id>$2 and id<=$3 and data->>'t'='msg'`, [u.uid, from || to - 1, to])).rows.map(r => r.cid))];
      await lock(async () => { for (const cid of cids) { const p = `chats/${cid}/live/${u.uid}`, was = await get(p); if ((await get('chats/' + cid))?.members.includes(u.uid)) await inner([{ path: p, was, data: { ...was, dlv: { $t: clock() } } }]); } }); }
  } else if (act === '/decline') {
    await lock(async () => { const c = await get('calls/' + b.id); if (!c || !c.members.includes(u.uid) || c.joined?.[u.uid]) return; const p = `users/${u.uid}/calls/${b.id}`, was = await get(p), ch = []; if (was) ch.push({ path: p, was, data: { ...was, state: 'declined' } }); if (c.chat.startsWith('dm_') && !c.ended) ch.push({ path: 'calls/' + b.id, was: c, data: { ...c, ended: true } }); if (ch.length) await inner(ch); });
  } else if (act === '/read') await lock(() => write(u, [{ o: 'merge', p: `chats/${b.cid}/live/${u.uid}`, d: { read: { $n: 1 } } }]));
  else if (act === '/send') {
    if (!SAFE.test(b.cid) || !SAFE.test(b.key) || typeof b.ct !== 'string') throw fault('invalid-argument');
    await lock(async () => { const c = await get('chats/' + b.cid); await write(u, [{ o: 'set', p: `chats/${b.cid}/messages/${b.key}`, d: { from: u.uid, at: { $n: 1 }, type: 'text', ct: b.ct, iv: b.iv, ...(c?.ttl ? { exp: { $t: Date.now() + c.ttl * 1000 } } : {}) } }, { o: 'merge', p: `chats/${b.cid}/live/${u.uid}`, d: { read: { $n: 1 } } }], b.key); });
  } else throw fault('not-found', 404);
  json(res, out);
}
setInterval(() => { for (const b of streams) b.res.write(':\n\n'); }, 100000).unref();

// ---- Файлы: каждая часть зашифрована на телефоне ----
const PARTS = /^(chats|status)\/([\w-]{1,120})\/([\w-]{1,120})$/;
const fileOf = m => `${FILES}/${m[1]}/${m[2]}/${m[3]}`;
async function blob(req, res, name) {
  const m = PARTS.exec(name), u = await who((req.headers.authorization || '').slice(7)); if (!u) throw fault('unauthenticated', 401); if (!m) throw fault('not-found', 404);
  const p = `${m[1]}/${m[2]}/blobs/${m[3]}`, f = fileOf(m), allowed = m[1] === 'chats' ? await R.inChat(u, m[2]) : await R.member(u); if (!allowed) throw fault('permission-denied', 403);
  if (req.method === 'GET') { if (!await get(p) || !fs.existsSync(f)) throw fault('not-found', 404); res.writeHead(200, { 'content-type': 'application/octet-stream', 'content-length': fs.statSync(f).size, 'cache-control': 'no-store' }); return fs.createReadStream(f).pipe(res); }
  if (req.method !== 'PUT') throw fault('method', 405); limit('b' + u.uid, 3000, 60);
  const st = fs.statfsSync(FILES); if (st.bavail * st.bsize < 3e9) throw fault('no-space', 507);
  const d = await body(req, 1100000, true); if (d.length < 28) throw fault('invalid-argument'); const was = await get(p); if (was && was.from !== u.uid) throw fault('permission-denied', 403);
  fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f + '.tmp', d); fs.renameSync(f + '.tmp', f); const exp = +req.headers['x-exp'];
  await lock(() => inner([{ path: p, was, data: { from: u.uid, n: d.length, ...(exp > Date.now() ? { exp: { $t: exp } } : {}) } }])); json(res, { ok: 1 });
}
function dropFiles(ch) { for (const x of ch) if (!x.data) { const m = PARTS.exec(x.path.replace('/blobs/', '/')); if (m && x.path.includes('/blobs/')) fs.rm(fileOf(m), { force: true }, () => {}); } }

// ---- Уборка: исчезающие сообщения, статусы старше суток ----
async function sweep() {
  const now = Date.now(), rows = (await q(`select path p, data d from chat.docs where (data ? 'exp' and (data->'exp'->>'$t')::bigint < $1) or (coll='status' and at < $2) or (path like 'status/%/blobs/%' and not exists (select 1 from chat.docs s where s.path = 'status/' || split_part(chat.docs.path,'/',2)) and v < (select max(v) - 200 from chat.docs)) or (path like 'calls/%' and coalesce(at, 0) < $2) limit 2000`, [now, now - 864e5])).rows;
  for (let i = 0; i < rows.length; i += 50) await lock(() => inner(rows.slice(i, i + 50).map(r => ({ path: r.p, was: r.d, data: null }))));
  await q(`delete from chat.events where exp < now()`); await q(`delete from chat.ops where at < now() - interval '14 days'`); await q('delete from chat.pass where exp < now()');
  await q(`delete from chat.tokens t where made < now() - interval '2 days' and not exists (select 1 from chat.docs where path = 'sessions/' || t.sid)`);
}

// ---- HTTP ----
const json = (res, o, status = 200) => { res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(o)); };
const body = (req, max, raw) => new Promise((r, j) => { const a = []; let n = 0; req.on('data', d => { n += d.length; if (n > max) { j(fault('too-big', 413)); req.destroy(); } else a.push(d); }); req.on('end', () => r(raw ? Buffer.concat(a) : Buffer.concat(a).toString())); req.on('error', j); });
const TY = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', json: 'application/json', svg: 'image/svg+xml', png: 'image/png', apk: 'application/vnd.android.package-archive' };
let mode = 'check';
const ipOf = req => String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || 'x').split(',')[0].trim();
const wall = req => mode !== 'live' && !!req.headers['tailscale-funnel-request'];
const strip = u => { const x = new URL(u, 'http://x'); if (x.pathname === BASE || x.pathname.startsWith(BASE + '/')) x.pathname = x.pathname.slice(BASE.length) || '/'; return x; };
const srv = http.createServer(async (req, res) => {
  try {
    const url = strip(req.url), p = url.pathname; res.setHeader('x-content-type-options', 'nosniff');
    if (p === '/health') { await q('select 1'); return json(res, { ok: true }); }
    const cors = /^\/api\/(state|move|move\/code)$/.test(p) && req.headers.origin === (E.OLD_ORIGIN || OLD);
    if (cors) { res.setHeader('access-control-allow-origin', req.headers.origin); res.setHeader('access-control-allow-headers', 'content-type'); res.setHeader('access-control-allow-private-network', 'true'); if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); } }
    if (p === '/api/state') return json(res, { open: !wall(req), live: mode === 'live' });
    if (wall(req)) { res.writeHead(503, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' }); return res.end('Чат ещё не открыт.'); }
    if (p === '/api/vapid') return json(res, { pub: vapid.publicKey });
    if (p === '/api/move' || p === '/api/move/code') { if (req.method !== 'POST') throw fault('method', 405); limit('m' + ipOf(req), 60, 10); const b = JSON.parse(await body(req, 8000)); return json(res, p === '/api/move' ? await move.pull(b.token) : await move.code(b.token)); }
    if (p.startsWith('/api/blob/')) return await blob(req, res, p.slice(10));
    if (p === '/api/bell' || p.startsWith('/api/bell/')) return await bell(req, res, url);
    if (p.startsWith('/api/')) {
      const f = p.slice(5); if (req.method !== 'POST' || !Object.hasOwn(api, f)) throw fault('not-found', 404); const u = OPEN.has(f) ? null : await who((req.headers.authorization || '').slice(7)); if (!u && !OPEN.has(f)) throw fault('unauthenticated', 401);
      return json(res, await api[f](JSON.parse(await body(req, 8000) || '{}'), ipOf(req), u));
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') throw fault('method', 405);
    const name = p === '/' ? 'index.html' : decodeURIComponent(p.slice(1)), ext = name.split('.').pop(); if (!/^(?:[\w-]+\/)*[\w-][\w.-]*$/.test(name) || !TY[ext]) throw fault('not-found', 404);
    const file = `${WWW}/${name}`; if (!fs.existsSync(file)) throw fault('not-found', 404); const data = fs.readFileSync(file), tag = '"' + sha(data).slice(0, 20) + '"';
    const head = { 'content-type': TY[ext], 'cache-control': 'no-cache', etag: tag, 'referrer-policy': 'no-referrer', 'x-frame-options': 'DENY', ...(ext === 'apk' ? { 'content-disposition': 'attachment; filename="otbasy-chat.apk"' } : {}) };
    if (req.headers['if-none-match'] === tag) { res.writeHead(304, head); return res.end(); } res.writeHead(200, { ...head, 'content-length': data.length }); res.end(req.method === 'HEAD' ? undefined : data);
  } catch (e) {
    if (!e.status) { if (typeof e.code !== 'string' || !/^[a-z/-]+$/.test(e.code)) console.error(req.method, String(req.url).split('?')[0], e.message); }
    if (res.headersSent) return res.destroy(); const code = typeof e.code === 'string' && /^[a-z/-]+$/.test(e.code) ? e.code : 'internal'; json(res, { err: code }, e.status || (code === 'internal' ? 500 : 400));
  }
});
srv.on('upgrade', (req, s, head) => { if (strip(req.url).pathname !== '/api/live' || wall(req)) return s.destroy(); const o = req.headers.origin; if (o && new URL(o).host !== new URL(URL_).host && !E.ANY_ORIGIN) return s.destroy(); wss.handleUpgrade(req, s, head, w => wss.emit('connection', w, req)); });
srv.keepAliveTimeout = 65000; srv.requestTimeout = 120000;

const modeNow = async () => { mode = await kv('mode') || 'check'; };
secret = await kv('secret') || (await kv('secret', rid(48)), await kv('secret')); vapid = JSON.parse(await kv('vapid') || 'null') || webpush.generateVAPIDKeys(); await kv('vapid', JSON.stringify(vapid)); await modeNow(); last = +(await q('select coalesce(max(at),0) m from chat.docs')).rows[0].m; if (last > Date.now() + 6e5) last = 0;
fs.mkdirSync(FILES, { recursive: true });
setInterval(() => modeNow().catch(() => {}), 4000).unref(); setInterval(() => sweep().catch(e => console.error('sweep', e.message)), 6e5).unref(); setTimeout(() => sweep().catch(e => console.error('sweep', e.message)), 20000).unref();
if (E.SHOP_SOCK) { try { fs.unlinkSync(E.SHOP_SOCK); } catch {} process.umask(0o007); srv.listen(E.SHOP_SOCK, () => fs.chmodSync(E.SHOP_SOCK, 0o660)); } else srv.listen(+E.PORT || 8080);
for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => { for (const b of streams) b.res.end(); for (const w of socks) w.close(1012); srv.close(); setTimeout(() => process.exit(0), 300); });
console.log('Отбасы чат: сервер работает.');
