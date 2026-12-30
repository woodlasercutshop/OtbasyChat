// Сообщения для закрытого приложения. Android: приложение само держит связь с сервером. Браузер и iPhone: Web Push.
import * as F from './fb.js';
import { S, on, face } from './store.js';
import { lang } from './i18n.js';
import { b64 } from './crypto.js';
import { kv } from './util.js';
export const N = window.OtbasyNative;
let active = false; export const pushOn = () => active;
const pub = () => fetch('api/vapid').then(r => r.json()).then(j => j.pub);
export async function subscribe() {
  // Запасной звонок: Google только будит приложение. Текст сообщения Google не получает.
  if (N) { const key = await pub(); let left = 6;
    // Новый адрес Google начинает работать не сразу: сначала повторяем его, потом просим другой.
    window.__wake = u => u && F.api('push', { kind: 'wake', sub: { endpoint: u } }).catch(e => { if (e.code === 'gone' && left-- > 0) setTimeout(() => left % 2 || !N.wakeNew ? window.__wake(u) : N.wakeNew(key), 2000); });
    return N.wake(key); }
  if (!('PushManager' in window) || !('Notification' in window) || Notification.permission !== 'granted') return;
  const r = await navigator.serviceWorker.ready, key = Uint8Array.from(atob((await pub()).replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
  let s = await r.pushManager.getSubscription();
  if (s && b64(s.options.applicationServerKey) !== b64(key)) { await s.unsubscribe(); s = null; }
  s ||= await r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  await F.api('push', { kind: 'web', sub: s.toJSON() }); active = true;
}
export async function unsubscribe() {
  await F.api('push', {}).catch(() => {});
  if (N) N.clear(); else await navigator.serviceWorker?.getRegistration().then(r => r?.pushManager?.getSubscription()).then(s => s?.unsubscribe()).catch(() => {});
}
// Names and chat keys for the notification text. They stay on this device.
let tm, last = '';
export function syncKeys() {
  clearTimeout(tm); tm = setTimeout(async () => {
    if (!S.me || (N && !F.bell())) return; const cs = Object.values(S.chats).filter(c => c.key), users = Object.fromEntries(Object.values(S.users).map(u => [u.id, u.name]));
    const info = { me: S.me, lang, bell: N ? F.bell() || '' : undefined, users, chats: Object.fromEntries(cs.map(c => [c.id, { name: face(c).name, group: c.type === 'group', muted: !!S.prefs.muted?.[c.id] }])) }, j = JSON.stringify(info); if (j === last) return; last = j;
    if (N) { cs.forEach(c => info.chats[c.id].k = b64(c.raw)); N.sync(JSON.stringify(info)); }
    else { cs.forEach(c => info.chats[c.id].k = c.key); await kv.set('push', info); }
  }, 400);
}
export function initPush() { ['users', 'chats', 'chat'].forEach(e => on(e, syncKeys)); F.net.addEventListener('on', syncKeys); syncKeys(); subscribe().catch(e => console.warn('push', e.message)); }
