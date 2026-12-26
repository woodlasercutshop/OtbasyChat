// Notifications for a closed app. Android app: Firebase Cloud Messaging. Browser and iPhone: Web Push.
import * as F from './fb.js';
import { S, on, D, face, user } from './store.js';
import { t, lang } from './i18n.js';
import { b64 } from './crypto.js';
import { kv, uid, ms } from './util.js';
export const N = window.OtbasyNative, URL_ = F.cfg.push;
const dev = () => localStorage.dev ||= 'd' + uid();
let active = false; export const pushOn = () => active;

export async function ping(b) {
  if (!URL_) return;
  try { const k = await F.auth.currentUser.getIdToken(); await fetch(URL_, { method: 'POST', keepalive: true, headers: { authorization: 'Bearer ' + k, 'content-type': 'application/json' }, body: JSON.stringify(b) }); } catch (e) { console.warn('push', e.message); }
}
const saveSub = (k, v) => F.setDoc(D('presence', S.me), { push: { [dev()]: { k, t: v } } }, { merge: true }).then(() => { active = true; });
export async function subscribe() {
  if (!URL_) return;
  if (N) { window.__token = x => x && saveSub('fcm', x).catch(() => {}); return N.token(); }
  if (!('PushManager' in window) || !('Notification' in window) || Notification.permission !== 'granted') return;
  const { pub } = await (await fetch(URL_)).json(); if (!pub) return;
  const r = await navigator.serviceWorker.ready, key = Uint8Array.from(atob(pub.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
  let s = await r.pushManager.getSubscription();
  if (s && b64(s.options.applicationServerKey) !== b64(key)) { await s.unsubscribe(); s = null; }
  s ||= await r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  await saveSub('web', JSON.stringify(s));
}
export async function unsubscribe() {
  await F.updateDoc(D('presence', S.me), { ['push.' + dev()]: F.deleteField() }).catch(() => {});
  if (N) N.clear(); else await navigator.serviceWorker?.getRegistration().then(r => r?.pushManager?.getSubscription()).then(s => s?.unsubscribe()).catch(() => {});
}
// Names and chat keys for the notification text. They stay on this device.
let tm, last = '';
export function syncKeys() {
  clearTimeout(tm); tm = setTimeout(async () => {
    if (!S.me) return; const cs = Object.values(S.chats).filter(c => c.key), users = Object.fromEntries(Object.values(S.users).map(u => [u.id, u.name]));
    const info = { me: S.me, lang, users, chats: Object.fromEntries(cs.map(c => [c.id, { name: face(c).name, group: c.type === 'group', muted: !!S.prefs.muted?.[c.id] }])) }, j = JSON.stringify(info); if (j === last) return; last = j;
    if (N) { cs.forEach(c => info.chats[c.id].k = b64(c.raw)); N.sync(JSON.stringify(info)); }
    else { cs.forEach(c => info.chats[c.id].k = c.key); await kv.set('push', info); }
  }, 400);
}
export function initPush() { ['users', 'chats', 'chat'].forEach(e => on(e, syncKeys)); syncKeys(); subscribe().catch(e => console.warn('push', e.message)); }
