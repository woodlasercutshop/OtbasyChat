// Память этого приложения отдельная. Чужую память на том же адресе не трогаем.
const HOME = new URL('./', location.href).pathname, V = 'otbasychat-home-737fe413cb', FILES = ['./', 'index.html', 'install.html', 'app.js', 'install.js', 'style.css', 'protect.js', 'config.js', 'manifest.json', 'icon.svg', 'icon-192.png', 'icon-512.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(V).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('otbasychat-home-') && x !== V).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin || !u.pathname.startsWith(HOME) || /\/api\/|apk\.json$|\.apk$/.test(u.pathname)) return;
  e.respondWith(caches.open(V).then(c => c.match(e.request, { ignoreSearch: true })).then(r => r || fetch(e.request)));
});
self.addEventListener('notificationclick', e => { e.notification.close(); e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(l => { const cid = e.notification.data?.cid, w = l.find(x => new URL(x.url).pathname.startsWith(HOME)); if (w) { w.postMessage({ open: cid }); return w.focus(); } return self.clients.openWindow('index.html' + (cid ? '#chat=' + cid : '')); })); });

// Web Push. The text is decrypted here, on the device.
const data = () => new Promise(r => { const q = indexedDB.open('otbasy-keys', 1); q.onupgradeneeded = () => q.result.createObjectStore('k'); q.onerror = () => r(null); q.onsuccess = () => { const g = q.result.transaction('k').objectStore('k').get('push'); g.onsuccess = () => { r(g.result); q.result.close(); }; g.onerror = () => r(null); }; });
const un = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const LB = { image: ['📷 Фото', '📷 Фото'], video: ['🎬 Видео', '🎬 Видео'], audio: ['🎤 Голосовое сообщение', '🎤 Дауыстық хабарлама'], file: ['📄 Документ', '📄 Құжат'], loc: ['📍 Геопозиция', '📍 Орналасқан жер'], contact: ['👤 Контакт', '👤 Контакт'], poll: ['📊 Опрос', '📊 Сауалнама'] };
async function onPush(m) {
  const d = await data(); if (!d || d.me !== m.to) return;
  const wins = await self.clients.matchAll({ type: 'window' }), L = (a, b) => d.lang === 'kk' ? b : a, c = d.chats[m.cid], who = d.users[m.from] || 'Отбасы чат', icon = 'icon-192.png', show = (a, b, o) => self.registration.showNotification(a, { body: b, icon, badge: icon, renotify: true, vibrate: [120, 60, 120], data: { cid: m.cid }, ...o });
  if (wins.some(w => w.visibilityState === 'visible' && new URL(w.url).pathname.startsWith(HOME))) return;
  if (m.t === 'call') return show(who, m.video === '1' ? L('Входящий видеозвонок', 'Кіріс бейнеқоңырау') : L('Входящий звонок', 'Кіріс қоңырау'), { tag: 'call', requireInteraction: true, vibrate: [400, 200, 400, 200, 400, 200, 400], data: {} });
  if (m.t === 'end' && m.quiet) return self.registration.getNotifications({ tag: 'call' }).then(l => l.forEach(n => n.close()));
  if (m.t === 'end') return show(who, L('Пропущенный звонок', 'Қабылданбаған қоңырау'), { tag: 'call', silent: true, renotify: false, data: {} });
  if (c?.muted) return;
  let s = L('Новое сообщение', 'Жаңа хабарлама');
  if (c && m.ct) try { const b = JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: un(m.iv) }, c.k, un(m.ct)))); s = b.once ? L('① Один просмотр', '① Бір рет көру') : (LB[m.mt] ? L(...LB[m.mt]) + (b.text || b.q || b.name ? ': ' + (b.text || b.q || b.name) : '') : b.text) || s; } catch {}
  return show(c?.group ? c.name : who, c?.group ? who + ': ' + s : s, { tag: m.cid });
}
self.addEventListener('push', e => { let m; try { m = e.data.json(); } catch { return; } e.waitUntil(onPush(m)); });
