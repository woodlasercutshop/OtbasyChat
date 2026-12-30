// Кто и что может читать и писать. Перенос правил firestore.rules.
import { msOf, isT, same } from '../../shared/ops.js';
const size = d => JSON.stringify(d).length, str = (x, n) => typeof x === 'string' && x.length <= n;
const changed = (a, b) => [...new Set([...Object.keys(a), ...Object.keys(b)])].filter(k => !same(a[k], b[k]));
const only = (l, ok) => l.every(k => ok.includes(k));
const ownKey = (a, b, f, me) => only(changed(a[f] || {}, b[f] || {}), [me]);
const list = (x, n) => Array.isArray(x) && x.length <= n && x.every(v => str(v, 40)) && new Set(x).size === x.length;
export const SAFE = /^[\w-]{1,120}$/;
export const LIVE_CODE = 5 * 60000;

// get(path): нынешний документ. u: { uid, sid, phone }.
export function makeRules(get) {
  const member = async u => !!u.sid && (await get('sessions/' + u.sid))?.uid === u.uid;
  const ownerId = async () => (await get('meta/owner'))?.uid;
  const owner = async u => await member(u) && await ownerId() === u.uid;
  const inChat = async (u, cid) => await member(u) && !!(await get('chats/' + cid))?.members?.includes(u.uid);

  async function read(u, path, d) {
    const [a, b, c, e, x] = path.split('/'), me = u.uid;
    if (x !== undefined) return false;
    if (a === 'chats' && c) return ['messages', 'blobs', 'live'].includes(c) && inChat(u, b);
    if (a === 'users' && c) return c === 'calls' && b === me && member(u);
    if (a === 'status') return member(u);
    if (a === 'calls' && c) return c === 'signals' && await member(u) && (!d || d.to === me);
    switch (a) {
      case 'meta': return b === 'owner';
      case 'requests': return b === u.sid || owner(u);
      case 'codes': return owner(u);
      case 'attempts': return b === u.sid;
      case 'sessions': return !d || d.uid === me || owner(u);
      case 'users': return b === me || member(u);
      case 'vault': case 'prefs': return b === me && member(u);
      case 'presence': return member(u);
      case 'chats': return await member(u) && (!d || d.members.includes(me));
      case 'calls': return await member(u) && (!d || d.members.includes(me));
    }
    return false;
  }
  // Можно ли слушать всю коллекцию. Каждый документ проверяет read().
  async function listen(u, q) {
    const [a, b, c, x] = q.c.split('/'), me = u.uid, has = (f, s, v) => (q.w || []).some(w => w[0] === f && w[1] === s && w[2] === v);
    if (x !== undefined) return false;
    if (a === 'chats' && c) return ['messages', 'live'].includes(c) && inChat(u, b);
    if (a === 'users' && c) return c === 'calls' && b === me && member(u);
    if (a === 'calls' && c) return c === 'signals' && has('to', '==', me) && member(u);
    if (b !== undefined) return false;
    switch (a) {
      case 'users': case 'status': return member(u);
      case 'chats': return has('members', 'array-contains', me) && member(u);
      case 'requests': return owner(u);
      case 'sessions': return has('uid', '==', me) ? member(u) : owner(u);
    }
    return false;
  }
  // was: старый документ или null. d: новый документ или null (удаление).
  async function write(u, path, was, d, now) {
    const [a, b, c, e, x] = path.split('/'), me = u.uid, make = !was && !!d, del = !d, edit = !!was && !!d, diff = edit ? changed(was, d) : [];
    if (x !== undefined || !path.split('/').every(s => SAFE.test(s))) return false;
    if (d && size(d) > (await member(u) ? 400000 : 4000)) return false;
    const nowT = t => isT(t) && t.$t === now;

    if (a === 'chats' && c) {
      if (!e || !await inChat(u, b)) return false; const ch = await get('chats/' + b);
      if (c === 'live') return e === me && !del;
      if (c === 'blobs') return del && !!was && (was.from === me || (ch.admins || []).includes(me) || (isT(was.exp) && was.exp.$t < now));
      if (c !== 'messages') return false;
      if (make) return d.from === me && nowT(d.at) && str(d.type, 12) && (!ch.locked || (ch.admins || []).includes(me));
      if (del) return !!was && isT(was.exp) && was.exp.$t < now;
      return (was.from === me && only(diff, ['ct', 'iv', 'edited', 'deleted', 'type', 'blob']))
        || ((ch.admins || []).includes(me) && only(diff, ['ct', 'iv', 'deleted', 'type', 'blob']) && d.deleted === true)
        || ['react', 'votes', 'seen'].some(f => only(diff, [f]) && ownKey(was, d, f, me));
    }
    if (a === 'users' && c) {
      if (c !== 'calls' || !e || !await member(u)) return false;
      if (make) return d.from === me; if (del) return b === me;
      return (b === me || was.from === me) && only(diff, ['state']);
    }
    if (a === 'status') {
      if (c) return c === 'blobs' && del && await member(u) && was?.from === me;
      if (!await member(u)) return false;
      if (make) return d.from === me && nowT(d.at); if (del) return !!was && (was.from === me || msOf(was.at) < now - 864e5);
      return only(diff, ['seen']) && ownKey(was, d, 'seen', me);
    }
    if (a === 'calls' && c) {
      if (c !== 'signals' || !e || !await member(u)) return false;
      if (make) return d.from === me && !!(await get('calls/' + b))?.members.includes(me); return del && was?.to === me;
    }
    if (b === undefined || c !== undefined) return false;
    switch (a) {
      case 'requests':
        if (del) return b === u.sid || owner(u);
        if (make) return b === u.sid && d.uid === me && d.status === 'pending' && nowT(d.at) && only(Object.keys(d), ['uid', 'name', 'phone', 'device', 'status', 'at']) && str(d.name, 60) && d.phone === u.phone && str(d.device, 60);
        return (b === u.sid && only(diff, ['status', 'at']) && d.status === 'pending' && nowT(d.at)) || owner(u);
      case 'codes': return await owner(u) && (del || (nowT(d.at) && /^\d{6}$/.test(d.code) && str(d.id, 40)));
      case 'attempts': {
        if (del) return owner(u); if (b !== u.sid) return false; const code = await get('codes/' + b); if (!code || d.codeId !== code.id || !str(d.guess, 6)) return false;
        return make || was.codeId !== code.id ? d.n === 1 : d.n === was.n + 1 && d.n <= 5;
      }
      case 'sessions': {
        if (del) return !!was && (was.uid === me || await owner(u)); if (!make || b !== u.sid || d.uid !== me || !str(d.device, 60)) return false;
        const code = await get('codes/' + b), t = await get('attempts/' + b);
        return !!code && !!t && t.codeId === code.id && t.guess === code.code && t.n <= 5 && now < msOf(code.at) + LIVE_CODE;
      }
      case 'users':
        if (del) return false;
        if (make) return b === me && d.approved === false && str(d.name, 60) && d.phone === u.phone && str(d.pub, 200) && only(Object.keys(d), ['name', 'phone', 'pub', 'approved', 'about', 'at']);
        return (only(diff, ['approved']) && await owner(u)) || (b === me && await member(u) && only(diff, ['name', 'about', 'avatar']) && str(d.name, 60));
      case 'vault': return make && b === me;
      case 'prefs': return b === me && !del && member(u);
      case 'presence': return b === me && !del && member(u);
      case 'chats': {
        if (del || !await member(u) || !list(d.members, 200) || !Array.isArray(d.admins)) return false;
        if (make) return d.members.includes(me) && d.by === me && (d.type === 'dm' ? d.members.length <= 2 && b === 'dm_' + (d.members.length === 1 ? me + '_' + me : [...d.members].sort().join('_')) : d.type === 'group' && !b.startsWith('dm_') && (b !== 'family' || await ownerId() === me));
        if (!was.members.includes(me)) return false;
        if (only(diff, ['pin'])) return true;
        if (was.type === 'dm') return only(diff, ['pin', 'ttl']) || (only(diff, ['keys']) && changed(was.keys, d.keys).every(k => !was.keys[k] && was.members.includes(k)));
        if ((was.admins.includes(me) || await ownerId() === me) && only(diff, ['pin', 'ttl', 'name', 'about', 'avatar', 'members', 'admins', 'keys', 'locked'])) return true;
        const gone = was.members.filter(m => !d.members.includes(m));
        return b !== 'family' && only(diff, ['members', 'admins', 'keys']) && gone.length === 1 && gone[0] === me && d.members.length === was.members.length - 1 && d.admins.length > 0 && d.admins.every(x => was.members.includes(x)) && ownKey(was, d, 'keys', me);
      }
      case 'calls':
        if (!await member(u) || del) return false;
        if (make) { const chatOf = await get('chats/' + d.chat); return d.from === me && list(d.members, 200) && await inChat(u, d.chat) && d.members.every(m => chatOf.members.includes(m)); }
        return was.members.includes(me) && only(diff, ['joined', 'ended']) && ownKey(was, d, 'joined', me);
    }
    return false;
  }
  return { read, listen, write, member, owner, ownerId, inChat };
}
