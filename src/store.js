import * as F from './fb.js';
import * as C from './crypto.js';
import { t } from './i18n.js';
import { kv, ms, uid, toast, shrink } from './util.js';
const { db, doc, collection, query, where, orderBy, limit, onSnapshot, setDoc, updateDoc, deleteDoc, getDoc, getDocs, serverTimestamp, deleteField, Timestamp } = F;

export const S = { me: null, sid: null, owner: null, users: {}, chats: {}, prefs: {}, status: [], calls: [], requests: [], open: null, priv: null };
export const bus = new EventTarget();
export const emit = (n, d) => bus.dispatchEvent(new CustomEvent(n, { detail: d }));
export const on = (n, f) => { bus.addEventListener(n, f); return () => bus.removeEventListener(n, f); };
export const D = (...p) => doc(db, ...p), Co = (...p) => collection(db, ...p);
const subs = []; const live = f => { subs.push(f); return f; };
const fail = e => { console.warn(e); if (e?.code !== 'permission-denied') toast(t('err', e.code || e.message)); };
export const isOwner = () => S.owner === S.me;
export const user = id => S.users[id] || { id, name: '…' };
export const nameOf = id => id === S.me ? t('you') : user(id).name;

// ---- Start after the session is active ----
export async function start(uidv, sid) {
  S.me = uidv; S.sid = sid;
  S.owner = (await getDoc(D('meta', 'owner'))).data()?.uid;
  S.priv = await kv.get('priv:' + uidv);
  if (!S.priv) {
    const vk = await kv.get('vk:' + uidv); if (!vk) throw new Error('vault');
    S.priv = await C.openVault(vk, (await getDoc(D('vault', uidv))).data());
    await kv.set('priv:' + uidv, S.priv);
  }
  await new Promise(r => live(onSnapshot(Co('users'), s => { s.forEach(d => S.users[d.id] = { id: d.id, ...d.data() }); r(); emit('users'); }, fail)));
  live(onSnapshot(D('prefs', S.me), s => { S.prefs = s.data() || {}; emit('chats'); emit('msgs'); }, fail));
  if (isOwner()) await ensureFamily();
  live(onSnapshot(query(Co('chats'), where('members', 'array-contains', S.me)), { includeMetadataChanges: true }, s => {
    // A new chat starts only after the server has it. Before that, the server refuses to read its messages.
    const ch = s.docChanges({ includeMetadataChanges: true }).filter(c => c.type === 'removed' || S.chats[c.doc.id] || !c.doc.metadata.hasPendingWrites);
    if (!ch.length) return;
    ch.forEach(c => c.type === 'removed' ? drop(c.doc.id) : upsert(c.doc.id, c.doc.data()));
    emit('chats');
  }, fail));
  live(onSnapshot(query(Co('users', S.me, 'calls'), orderBy('at', 'desc'), limit(50)), s => {
    S.calls = s.docs.map(d => ({ id: d.id, ...d.data({ serverTimestamps: 'estimate' }) })); emit('calls', s);
  }, fail));
  live(onSnapshot(query(Co('status'), where('at', '>', Timestamp.fromMillis(Date.now() - 864e5)), orderBy('at')), async s => {
    const k = await waitKey('family');
    S.status = (await Promise.all(s.docs.map(async d => { const x = { id: d.id, ...d.data({ serverTimestamps: 'estimate' }) }; try { x.b = await C.dec(k, x); return x; } catch { return null; } }))).filter(Boolean);
    emit('status');
  }, fail));
  if (isOwner()) live(onSnapshot(Co('requests'), s => { S.requests = s.docs.map(d => ({ id: d.id, ...d.data({ serverTimestamps: 'estimate' }) })); emit('requests', s); }, fail));
  const beat = () => setDoc(D('presence', S.me), { at: serverTimestamp(), off: document.hidden }, { merge: true }).catch(() => {});
  beat(); const iv = setInterval(() => document.hidden || beat(), 120000); document.addEventListener('visibilitychange', beat); live(() => clearInterval(iv));
  getDocs(query(Co('status'), where('from', '==', S.me))).then(s => s.forEach(d => ms(d.data().at) < Date.now() - 864e5 && delStatus({ id: d.id, ...d.data() }))).catch(() => {});
}
export function stop() { subs.splice(0).forEach(f => f()); Object.keys(S.chats).forEach(drop); }
const keyWait = {};
const waitKey = cid => S.chats[cid]?.key ? Promise.resolve(S.chats[cid].key) : new Promise(r => (keyWait[cid] ||= []).push(r));

async function ensureFamily() {
  const d = await getDoc(D('chats', 'family')).catch(() => null);
  if (!d || d.exists()) return;
  const raw = C.rnd(32);
  await setDoc(D('chats', 'family'), { type: 'group', name: 'Отбасы', members: [S.me], admins: [S.me], by: S.me, at: serverTimestamp(), keys: { [S.me]: await C.wrapFor(raw, user(S.me).pub) } });
  await updateDoc(D('users', S.me), { approved: true });
}

// ---- Chats ----
function drop(id) { const c = S.chats[id]; if (!c) return; c.subs.forEach(f => f()); delete S.chats[id]; if (S.open === id) emit('gone', id); }
async function upsert(id, data) {
  let c = S.chats[id];
  if (c) { Object.assign(c, data); emit('chat', id); return; }
  c = S.chats[id] = { id, ...data, msgs: [], n: 40, subs: [], myRead: 0, fresh: true };
  try { c.raw = await C.unwrapRaw(data.keys[S.me], S.priv); c.key = await C.chatKey(c.raw); } catch (e) { console.warn('key', id, e); return; }
  if (S.chats[id] !== c) return;
  (keyWait[id] || []).splice(0).forEach(r => r(c.key));
  // Собеседник начал заново: даём ему ключ личного чата.
  const o = data.type === 'dm' && data.members.find(x => !data.keys[x]); if (o && S.users[o]?.pub) C.wrapFor(c.raw, S.users[o].pub).then(k => updateDoc(D('chats', id), { ['keys.' + o]: k })).catch(() => {});
  c.subs.push(onSnapshot(D('chats', id, 'live', S.me), s => { const x = s.data({ serverTimestamps: 'estimate' }); c.myRead = ms(x?.read); c.myDlv = ms(x?.dlv); emit('chats'); }, fail));
  listen(c);
}
const plain = new Map();
async function open1(c, d) {
  const m = { id: d.id, cid: c.id, ...d.data({ serverTimestamps: 'estimate' }), pend: d.metadata.hasPendingWrites };
  if (m.deleted) m.b = {};
  else {
    const k = m.id + m.iv; m.b = plain.get(k);
    if (!m.b) { try { m.b = await C.dec(c.key, m); plain.set(k, m.b); } catch { m.b = { bad: 1 }; } }
  }
  return m;
}
function listen(c) {
  c.msub?.(); let first = true, seq = 0;
  c.msub = onSnapshot(query(Co('chats', c.id, 'messages'), orderBy('at', 'desc'), limit(c.n)), { includeMetadataChanges: true }, async s => {
    const my = ++seq, news = first ? [] : s.docChanges().filter(x => x.type === 'added').map(x => x.doc.id), was = first; first = false;
    const list = await Promise.all(s.docs.map(d => open1(c, d)));
    if (my !== seq && !news.length) return;
    const now = Date.now();
    list.filter(m => m.exp && ms(m.exp) < now && !s.metadata.fromCache).forEach(purge);
    c.msgs = list.filter(m => !m.exp || ms(m.exp) > now).reverse();
    c.full = s.size < c.n; c.fresh = false;
    emit('msgs', c.id); emit('chats');
    const inc = c.msgs.filter(m => m.from !== S.me && m.type !== 'sys'), last = inc.at(-1);
    if (last && ms(last.at) > Math.max(c.myRead, c.myDlv || 0) && !(S.open === c.id && !document.hidden) && !s.metadata.fromCache) mark(c, 'dlv');
    if (!was) inc.filter(m => news.includes(m.id) && ms(m.at) > now - 60000).forEach(m => emit('incoming', { c, m }));
  }, fail);
  c.subs.push(() => c.msub());
}
const purge = m => { delBlob(['chats', m.cid], m.blob); deleteDoc(D('chats', m.cid, 'messages', m.id)).catch(() => {}); };
export const older = c => { if (!c.full && !c.busy) { c.busy = 1; c.n += 60; listen(c); setTimeout(() => c.busy = 0, 800); } };
export const mark = (c, f) => { const v = Date.now(); if (f === 'dlv') c.myDlv = v; else c.myRead = v; return setDoc(D('chats', c.id, 'live', S.me), { [f]: serverTimestamp() }, { merge: true }).catch(() => {}); };
export const visible = c => { const cl = ms(S.prefs.cleared?.[c.id]), hd = S.prefs.hidden || {}; return c.msgs.filter(m => ms(m.at) > cl && !hd[m.id]); };
export const unread = c => visible(c).filter(m => m.from !== S.me && m.type !== 'sys' && !m.deleted && ms(m.at) > c.myRead).length;
export const peer = c => c.type === 'dm' ? (c.members.find(x => x !== S.me) || S.me) : null;
export function face(c) {
  const p = peer(c); if (!p) return { id: c.id, name: c.name, avatar: c.avatar };
  const u = user(p); return p === S.me ? { ...u, name: t('self', u.name) } : u;
}
export const myAdmin = c => c.type === 'group' && (c.admins.includes(S.me) || isOwner());
export const pref = (f, id, v) => setDoc(D('prefs', S.me), { [f]: { [id]: v ?? deleteField() } }, { merge: true }).catch(fail);
export const prefTop = o => setDoc(D('prefs', S.me), o, { merge: true }).catch(fail);

const wait = (id, i = 0) => new Promise((r, j) => { const f = () => S.chats[id]?.key ? r(S.chats[id]) : ++i > 100 ? j(new Error('timeout')) : setTimeout(f, 80); f(); });
export async function openDm(other) {
  const pair = [S.me, other].sort(), id = 'dm_' + pair.join('_');
  if (!S.chats[id]) {
    const raw = C.rnd(32), keys = {}, members = [...new Set(pair)];
    for (const u of members) keys[u] = await C.wrapFor(raw, user(u).pub);
    const d = await getDoc(D('chats', id)); if (!d.exists()) await setDoc(D('chats', id), { type: 'dm', members, admins: [], by: S.me, at: serverTimestamp(), keys });
  }
  return wait(id);
}
export async function newGroup(name, ids, avatar) {
  const id = 'g_' + uid(), raw = C.rnd(32), keys = {}, members = [...new Set([S.me, ...ids])];
  for (const u of members) keys[u] = await C.wrapFor(raw, user(u).pub);
  await setDoc(D('chats', id), { type: 'group', name, avatar, members, admins: [S.me], by: S.me, at: serverTimestamp(), keys });
  const c = await wait(id); await sys(c, 'sysNew', user(S.me).name); return c;
}
export const sys = (c, k, ...a) => send(c, 'sys', { k, a });
export async function addMembers(c, ids) {
  for (const u of ids.filter(x => !c.members.includes(x))) {
    await updateDoc(D('chats', c.id), { members: F.arrayUnion(u), ['keys.' + u]: await C.wrapFor(c.raw, user(u).pub) });
    await sys(c, 'sysAdd', user(S.me).name, user(u).name);
  }
}
export async function removeMember(c, u) {
  if (u === S.me) await sys(c, 'sysLeft', user(u).name).catch(() => {});
  let admins = c.admins.filter(x => x !== u); const members = c.members.filter(x => x !== u);
  if (!members.length) { admins = c.admins; }
  else if (!admins.length) admins = u === S.me ? [members[0]] : [S.me];
  await updateDoc(D('chats', c.id), { members, admins, ['keys.' + u]: deleteField() });
  if (u !== S.me) await sys(c, 'sysDel', user(S.me).name, user(u).name);
}
export const setChat = (c, o) => updateDoc(D('chats', c.id), o).catch(fail);

// ---- Files. Each file is encrypted and split into parts under 1 MB. ----
const PART = 900000; export const MAX_MB = 50;
export async function putBlob(base, key, blob, exp) {
  const id = uid(), u8 = new Uint8Array(await blob.arrayBuffer()), n = Math.max(1, Math.ceil(u8.length / PART)); let next = 0, done = 0;
  const work = async () => { while (next < n) { const i = next++; await F.putBlob([...base, id + '_' + i].join('/'), await C.encBytes(key, u8.subarray(i * PART, (i + 1) * PART)), exp && ms(exp)); if (n > 1) toast(t('upload', Math.round(++done / n * 100)), true); } };
  if (n > 1) toast(t('upload', 0), true); try { await Promise.all([work(), work(), work()]); } finally { if (n > 1) toast(''); } return { id, n };
}
const urls = new Map();
export function getBlob(base, key, b, mime) {
  if (!urls.has(b.id)) urls.set(b.id, (async () => {
    const parts = [];
    for (let i = 0; i < b.n; i++) parts.push(await C.decBytes(key, await F.getBlob([...base, b.id + '_' + i].join('/'))));
    const bl = new Blob(parts, { type: mime }); return { blob: bl, url: URL.createObjectURL(bl) };
  })().catch(e => { urls.delete(b.id); throw e; }));
  return urls.get(b.id);
}
const delBlob = (base, b) => { for (let i = 0; i < (b?.n || 0); i++) deleteDoc(D(...base, 'blobs', b.id + '_' + i)).catch(() => {}); };
export const media = m => getBlob(['chats', m.cid], S.chats[m.cid].key, m.blob, m.b.mime);

// ---- Messages ----
export async function send(c, type, body, o = {}) {
  const e = await C.enc(c.key, body), r = doc(Co('chats', c.id, 'messages'));
  const p = setDoc(r, { from: S.me, at: serverTimestamp(), type, ...e, exp: c.ttl && type !== 'sys' ? Timestamp.fromMillis(Date.now() + c.ttl * 1000) : undefined, ...o });
  p.catch(fail); if (navigator.onLine && type === 'sys') await p; return r.id;
}
const vthumb = f => new Promise(r => {
  const v = document.createElement('video'), u = URL.createObjectURL(f); v.muted = v.playsInline = true; v.preload = 'auto'; v.src = u; const z = setTimeout(() => r({}), 5000);
  v.onloadeddata = () => { v.currentTime = Math.min(.2, v.duration / 2 || 0); };
  v.onseeked = () => { const k = 240 / Math.max(v.videoWidth, v.videoHeight), c = document.createElement('canvas'); c.width = v.videoWidth * k; c.height = v.videoHeight * k; c.getContext('2d').drawImage(v, 0, 0, c.width, c.height); clearTimeout(z); r({ thumb: c.toDataURL('image/jpeg', .5), w: v.videoWidth, h: v.videoHeight, sec: v.duration }); };
  v.onerror = () => { clearTimeout(z); r({}); };
});
export async function prepare(f, asFile) {
  if (!asFile && f.type.startsWith('image/') && f.type !== 'image/gif') { const a = await shrink(f, 1600), b = await shrink(f, 40, .4); return { type: 'image', blob: a.blob, body: { mime: 'image/jpeg', w: a.w, h: a.h, thumb: b.url } }; }
  if (!asFile && f.type === 'image/gif') { const b = await shrink(f, 40, .4), i = await createImageBitmap(f); return { type: 'image', blob: f, body: { mime: f.type, w: i.width, h: i.height, thumb: b.url } }; }
  if (!asFile && f.type.startsWith('video/')) return { type: 'video', blob: f, body: { mime: f.type, size: f.size, ...await vthumb(f) } };
  return { type: 'file', blob: f, body: { mime: f.type || 'application/octet-stream', name: f.name, size: f.size } };
}
export async function sendMedia(c, p, extra = {}, o = {}) {
  if (p.blob.size > MAX_MB * 1048576) return toast(t('tooBig', MAX_MB));
  try { const exp = c.ttl ? Timestamp.fromMillis(Date.now() + c.ttl * 1000) : undefined; return await send(c, p.type, { ...p.body, ...extra }, { blob: await putBlob(['chats', c.id], c.key, p.blob, exp), ...o }); } catch (e) { fail(e); }
}
const M = m => D('chats', m.cid, 'messages', m.id);
export const react = (m, e) => updateDoc(M(m), { ['react.' + S.me]: m.react?.[S.me] === e ? deleteField() : e }).catch(fail);
export const vote = (m, i) => {
  const cur = m.votes?.[S.me] || [], has = cur.includes(i), v = m.b.multi ? (has ? cur.filter(x => x !== i) : [...cur, i]) : has ? [] : [i];
  return updateDoc(M(m), { ['votes.' + S.me]: v }).catch(fail);
};
export const seenOnce = m => updateDoc(M(m), { ['seen.' + S.me]: true }).catch(fail);
export const edit = async (m, text) => updateDoc(M(m), { ...await C.enc(S.chats[m.cid].key, { ...m.b, text }), edited: true }).catch(fail);
export const delAll = async m => { delBlob(['chats', m.cid], m.blob); await updateDoc(M(m), { deleted: true, ct: '', iv: '', blob: deleteField() }).catch(fail); };
export async function forward(m, c) {
  const body = { ...m.b, fwd: true, reply: undefined }; delete body.once;
  if (!m.blob) return send(c, m.type, body);
  const { blob } = await media(m); return sendMedia(c, { type: m.type, blob, body });
}

// ---- Status ----
export async function addStatus(type, body, blob) {
  const c = S.chats.family, r = doc(Co('status')); let b;
  if (blob) {
    if (blob.size > MAX_MB * 1048576) return toast(t('tooBig', MAX_MB));
    b = await putBlob(['status', r.id], c.key, blob);
  }
  await setDoc(r, { from: S.me, at: serverTimestamp(), type, ...await C.enc(c.key, body), blob: b, seen: {} }).catch(fail);
}
export const statusMedia = s => getBlob(['status', s.id], S.chats.family.key, s.blob, s.b.mime);
export const seeStatus = s => s.from !== S.me && !s.seen?.[S.me] && updateDoc(D('status', s.id), { ['seen.' + S.me]: serverTimestamp() }).catch(() => {});
export const delStatus = s => { delBlob(['status', s.id], s.blob); return deleteDoc(D('status', s.id)).catch(() => {}); };

// ---- Owner: activation ----
export async function issue(r) {
  const n = crypto.getRandomValues(new Uint32Array(1))[0] % 1000000, code = String(n).padStart(6, '0'), id = uid();
  await setDoc(D('codes', r.id), { code, id, at: serverTimestamp() });
  await updateDoc(D('requests', r.id), { status: 'issued', codeId: id, issuedAt: serverTimestamp() });
  const u = S.users[r.uid] || (await getDoc(D('users', r.uid))).data(), f = await wait('family');
  if (!u.approved) await updateDoc(D('users', r.uid), { approved: true });
  if (!f.members.includes(r.uid)) { S.users[r.uid] = { id: r.uid, ...u, ...S.users[r.uid], approved: true }; await addMembers(f, [r.uid]); }
  return code;
}
export const getCode = async r => (await getDoc(D('codes', r.id))).data();
export const reject = async r => { await deleteDoc(D('codes', r.id)).catch(() => {}); await deleteDoc(D('requests', r.id)).catch(fail); };
export async function revoke(u) {
  for (const d of (await getDocs(query(Co('sessions'), where('uid', '==', u)))).docs) { await deleteDoc(D('codes', d.id)); await deleteDoc(d.ref); }
  await updateDoc(D('users', u), { approved: false });
  for (const r of S.requests.filter(r => r.uid === u)) await reject(r);
  const f = S.chats.family; if (f?.members.includes(u)) await removeMember(f, u);
}
export const sessions = async () => (await getDocs(query(Co('sessions'), where('uid', '==', S.me)))).docs.map(d => ({ id: d.id, ...d.data() }));
export const endSession = id => deleteDoc(D('sessions', id));
