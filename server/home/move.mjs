// Перенос прежнего чата из облака Google. Сервер читает облако только с пропуском самого участника:
// его даёт прежнее приложение, где участник уже вошёл. Правила облака решают, что участник видит.
// Сообщения и файлы остаются зашифрованными. Из облака сервер ничего не удаляет.
import crypto from 'node:crypto'; import fs from 'node:fs'; import { msOf } from '../../shared/ops.js';
const E = process.env, PROJECT = E.OLD_PROJECT || 'otbasychat', KEY = 'AIzaSyBkZ8E_yRvsTQHSdNrajc7G2tlvFSa6FXM', FS = E.OLD_FIRESTORE || 'https://firestore.googleapis.com', AUTH = E.OLD_AUTH || 'https://identitytoolkit.googleapis.com';
const ROOT = `projects/${PROJECT}/databases/(default)/documents`, SEG = /^[\w-]{1,120}$/, sha = s => crypto.createHash('sha256').update(s).digest('hex');
const val = x => { if (x == null || 'nullValue' in x) return null; if ('mapValue' in x) return Object.fromEntries(Object.entries(x.mapValue.fields || {}).map(([k, v]) => [k, val(v)])); if ('arrayValue' in x) return (x.arrayValue.values || []).map(val);
  if ('timestampValue' in x) return { $t: new Date(x.timestampValue).getTime() }; if ('integerValue' in x) return +x.integerValue; return Object.values(x)[0]; };
const row = d => ({ path: d.name.slice(d.name.indexOf('/documents/') + 11), data: val({ mapValue: { fields: d.fields || {} } }) });

export function makeMove({ get, lock, save, spread, q, kv, fault, FILES, isOld }) {
  async function call(url, opt, tries = 3) {
    for (let i = 1; ; i++) {
      try { const r = await fetch(url, { ...opt, signal: AbortSignal.timeout(60000) }); if (r.status < 500 && r.status !== 429) return r; if (i >= tries) throw fault('old-cloud', 502); } catch (e) { if (i >= tries) throw e.status ? e : fault('old-cloud', 502); }
      await new Promise(r => setTimeout(r, 800 * i));
    }
  }
  const cloud = tok => {
    const h = { authorization: 'Bearer ' + tok, 'content-type': 'application/json' };
    const one = async p => { const r = await call(`${FS}/v1/${ROOT}/${p}`, { headers: h }); if (r.status === 404) return null; if (!r.ok) throw fault(r.status === 401 ? 'unauthenticated' : 'permission-denied', 403); return row(await r.json()); };
    const all = async c => { const o = []; let next = ''; do { const r = await call(`${FS}/v1/${ROOT}/${c}?pageSize=300${next && '&pageToken=' + encodeURIComponent(next)}`, { headers: h }); if (!r.ok) throw fault('permission-denied', 403); const j = await r.json(); o.push(...(j.documents || []).map(row)); next = j.nextPageToken || ''; } while (next); return o; };
    const query = async (parent, from, where, order, limit) => { const r = await call(`${FS}/v1/${ROOT}${parent && '/' + parent}:runQuery`, { method: 'POST', headers: h, body: JSON.stringify({ structuredQuery: { from: [{ collectionId: from }], ...(where ? { where: { fieldFilter: where } } : {}), ...(order ? { orderBy: [{ field: { fieldPath: 'at' }, direction: order }] } : {}), ...(limit ? { limit } : {}) } }) }); if (!r.ok) throw fault('permission-denied', 403); return (await r.json()).filter(x => x.document).map(x => row(x.document)); };
    return { one, all, query };
  };
  // Пропуск настоящий, если облако открывает по нему сеанс этого участника.
  async function check(tok) {
    if (typeof tok !== 'string' || tok.length > 6000 || !/^[\w-]+\.[\w-]+\.[\w-]*$/.test(tok)) throw fault('unauthenticated', 401); let c;
    try { c = JSON.parse(Buffer.from(tok.split('.')[1], 'base64url')); } catch { throw fault('unauthenticated', 401); }
    const uid = c.user_id || c.sub, phone = /^p(\d{10,15})@otbasy\.chat$/.exec(c.email || '')?.[1]; if (!SEG.test(uid) || !phone || !Number.isInteger(c.auth_time)) throw fault('unauthenticated', 401);
    const g = cloud(tok), s = await g.one(`sessions/${uid}_${c.auth_time}`); if (s?.data.uid !== uid) throw fault('permission-denied', 403); return { uid, phone, g };
  }
  // Новые документы и документы, которые здесь ещё не меняли.
  async function store(rows) {
    let n = 0;
    for (let i = 0; i < rows.length; i += 200) await lock(async () => { const ch = []; for (const r of rows.slice(i, i + 200)) { if (!r || !r.path.split('/').every(s => SEG.test(s))) continue; const was = await get(r.path); if (!await isOld(r.path) || (was && JSON.stringify(was) === JSON.stringify(r.data))) continue; ch.push({ path: r.path, was, data: r.data, quiet: true }); } if (ch.length) { await save(ch, true); await spread(ch); n += ch.length; } });
    return n;
  }
  async function files(g, base, dir, list) {
    let n = 0;
    for (const { b, from, exp } of list) for (let i = 0; i < b.n; i++) {
      const id = `${b.id}_${i}`, f = `${FILES}/${dir}/${id}`; if (!SEG.test(id) || b.n > 60) continue; if (await get(`${base}/blobs/${id}`) && fs.existsSync(f)) continue;
      const d = await g.one(`${base}/blobs/${id}`).catch(() => null); if (!d || typeof d.data.d !== 'string') continue; const u8 = Buffer.from(d.data.d, 'base64');
      fs.mkdirSync(`${FILES}/${dir}`, { recursive: true }); fs.writeFileSync(f + '.tmp', u8); fs.renameSync(f + '.tmp', f); await store([{ path: `${base}/blobs/${id}`, data: { from: d.data.from || from, n: u8.length, ...(d.data.exp ? { exp: d.data.exp } : exp ? { exp } : {}) } }]); n++;
    }
    return n;
  }
  const busy = new Map();
  async function pull(tok) { const w = await check(tok); if (!busy.has(w.uid)) busy.set(w.uid, take(w).finally(() => busy.delete(w.uid))); return busy.get(w.uid); }
  async function take({ uid, phone, g }) {
    const [owner, vault, prefs, users, chats] = [await g.one('meta/owner'), await g.one('vault/' + uid), await g.one('prefs/' + uid), await g.all('users'), await g.query('', 'chats', { field: { fieldPath: 'members' }, op: 'ARRAY_CONTAINS', value: { stringValue: uid } })];
    if (!vault) throw fault('not-found', 404); const sum = { users: users.length, chats: chats.length, messages: 0, files: 0 };
    await q('insert into chat.accounts(uid, phone, old) values($1,$2,true) on conflict do nothing', [uid, phone]);
    if (owner && !await get('meta/owner')) await store([owner]);
    // Новый вход без старых сообщений: прежний ключ участника уже не нужен.
    const mine = await get('vault/' + uid); if (mine && !await isOld('vault/' + uid)) return { ok: 0, own: 1 };
    await store([...users, ...chats, ...(prefs ? [prefs] : [])]);
    for (const c of chats) {
      const key = `moved:${uid}:${c.path}`, from = +(await kv(key) || 0), live = await g.all(c.path + '/live'); let at = from;
      for (;;) {
        const l = await g.query(c.path, 'messages', { field: { fieldPath: 'at' }, op: 'GREATER_THAN', value: { timestampValue: new Date(at).toISOString() } }, 'ASCENDING', 300);
        await store(l); sum.messages += l.length; sum.files += await files(g, c.path, c.path, l.filter(m => m.data.blob).map(m => ({ b: m.data.blob, from: m.data.from, exp: m.data.exp })));
        if (l.length) at = Math.max(at + 1, msOf(l.at(-1).data.at)); if (l.length < 300) break;
      }
      await store(live); await kv(key, String(Math.max(0, at - 1000)));
      // Изменения старых сообщений: последние 300 сообщений берём ещё раз.
      if (from) await store(await g.query(c.path, 'messages', null, 'DESCENDING', 300));
    }
    await store(await g.all(`users/${uid}/calls`));
    const st = (await g.all('status')).filter(s => msOf(s.data.at) > Date.now() - 864e5); await store(st); for (const s of st) if (s.data.blob) sum.files += await files(g, s.path, s.path, [{ b: s.data.blob, from: s.data.from }]);
    await store([vault]);                      // ключ участника последним: вход открыт, когда всё на месте
    const have = await q(`select count(*) filter (where path like 'chats/%/messages/%') m, count(*) filter (where path like 'chats/%/blobs/%') f from chat.docs`);
    await kv('moved_at', String(Date.now())); return { ok: 1, ...sum, total: { messages: +have.rows[0].m, files: +have.rows[0].f } };
  }
  async function code(tok) {
    const { uid } = await check(tok); if (!await get('vault/' + uid)) throw fault('not-found', 404); const n = String(crypto.randomInt(1e6)).padStart(6, '0');
    await q(`insert into chat.pass(uid, hash, exp) values($1,$2, now() + interval '5 minutes') on conflict (uid) do update set hash=excluded.hash, exp=excluded.exp`, [uid, sha(uid + n)]); return { code: n, sec: 300 };
  }
  // Первый вход: облако проверяет прежний пароль. Сервер получает от телефона не пароль, а его отпечаток.
  // После переноса облако спрашиваем только о его прежних участниках, которые здесь ещё не входили.
  async function checkPass(phone, pass) {
    if (await kv('moved_at') && !(await q(`select 1 from chat.docs where coll='users' and data->>'phone'=$1`, [phone])).rowCount) return null;
    const r = await call(`${AUTH}/v1/accounts:signInWithPassword?key=${KEY}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: `p${phone}@otbasy.chat`, password: pass, returnSecureToken: true }) }, 2).catch(() => null);
    if (!r?.ok) { await r?.body?.cancel(); return null; } const j = await r.json(); return SEG.test(j.localId) ? j.localId : null;
  }
  async function forget(uid, inner) {
    const ch = [], add = async (p, f) => { const was = await get(p); if (was) ch.push({ path: p, was, data: f ? f(was) : null }); };
    await add('users/' + uid);
    for (const r of (await q(`select path from chat.docs where coll='chats' and data->'members' ? $1`, [uid])).rows) await add(r.path, was => { const keys = { ...was.keys }; delete keys[uid]; return was.type === 'dm' ? { ...was, keys } : { ...was, keys, members: was.members.filter(x => x !== uid), admins: was.admins.filter(x => x !== uid) }; });
    if (ch.length) await inner(ch); await q('update chat.accounts set old=false where uid=$1', [uid]);
  }
  return { pull, code, check: checkPass, forget };
}
