import { t, locale } from './i18n.js';
export function h(tag, p, ...kids) {
  const [n, ...cls] = tag.split('.');
  const e = document.createElement(n || 'div');
  if (cls.length) e.className = cls.join(' ');
  for (const k in p || {}) {
    const v = p[k];
    if (v == null || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'style') e.style.cssText = v;
    else if (k in e && k !== 'list') e[k] = v; else e.setAttribute(k, v === true ? '' : v);
  }
  e.append(...kids.flat(9).filter(x => x != null && x !== false));
  return e;
}
export const $ = (s, r = document) => r.querySelector(s);
const P = {
  back: 'M15 5l-7 7 7 7', plus: 'M12 5v14M5 12h14', send: 'M4 12l16-8-6 16-3-7z', mic: 'M12 3a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM6 11a6 6 0 0 0 12 0M12 17v4',
  clip: 'M20 11l-8.5 8.5a5 5 0 0 1-7-7L13 4a3.4 3.4 0 0 1 5 5l-8.500 8.500a1.700 1.700 0 0 1-2.500-2.500L14.500 7.500', smile: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM8.500 14.500c1.500 2.300 5.500 2.300 7 0M9 9.500v.5M15 9.500v.5',
  phone: 'M6 3h3l2 5-2.500 1.500a11 11 0 0 0 6 6L16 13l5 2v3a3 3 0 0 1-3 3A15 15 0 0 1 3 6a3 3 0 0 1 3-3z', video: 'M3 7h11v10H3zM14 11l7-4v10l-7-4', dots: 'M12 5v.5M12 12v.5M12 19v.5',
  search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM16 16l5 5', chat: 'M4 5h16v11H10l-5 4v-4H4z', ring: 'M12 3a9 9 0 1 0 9 9M12 8a4 4 0 1 0 4 4M17 4h4v4M21 4l-5 5', gear: 'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM12 3v3M12 18v3M3 12h3M18 12h3M5.600 5.600l2.100 2.100M16.300 16.300l2.100 2.100M5.600 18.400l2.100-2.100M16.300 7.700l2.100-2.100',
  x: 'M6 6l12 12M18 6L6 18', check: 'M5 13l4 4L19 7', down: 'M6 10l6 6 6-6', pin: 'M9 4h6l-1 6 3 3H7l3-3zM12 13v7', star: 'M12 4l2.500 5.200 5.500.8-4 4 1 5.600-5-2.700-5 2.700 1-5.600-4-4 5.500-.8z', trash: 'M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13', flip: 'M4 9a8 8 0 0 1 14-3l2 2M20 4v4h-4M20 15a8 8 0 0 1-14 3l-2-2M4 20v-4h4', screen: 'M3 5h18v11H3zM8 20h8M12 9v4M10 11l2-2 2 2', micoff: 'M9 9v2a3 3 0 0 0 5 2M15 10V6a3 3 0 0 0-6-1M6 11a6 6 0 0 0 9 5M12 17v4M4 4l16 16', camoff: 'M3 7h8M14 12v5H3V7M14 11l7-4v10l-4-2M4 3l16 18', play: 'M8 5l11 7-11 7z', pause: 'M8 5v14M16 5v14', group: 'M9 5a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM3 20c0-4 3-6 6-6s6 2 6 6M16 5a3 3 0 0 1 0 6M17 14c3 .5 4 3 4 6', cam: 'M4 7h4l2-3h4l2 3h4v12H4zM12 10a3.500 3.500 0 1 0 0 7 3.500 3.500 0 0 0 0-7z', mute: 'M5 9h3l5-4v14l-5-4H5zM17 10l4 4M21 10l-4 4',
};
export function ic(n) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'ic'); s.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS(s.namespaceURI, 'path'); p.setAttribute('d', P[n] || ''); s.append(p); return s;
}
export const ib = (icon, label, fn, cls = '') => h('button.ib' + (cls ? '.' + cls : ''), { type: 'button', 'aria-label': label, title: label, onclick: fn }, ic(icon));
export const ms = x => x == null ? 0 : x.toMillis ? x.toMillis() : +x;
export const hm = x => new Date(ms(x)).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' });
export const day = x => {
  const d = new Date(ms(x)), n = new Date(), z = a => new Date(a.getFullYear(), a.getMonth(), a.getDate()).getTime(), k = Math.round((z(n) - z(d)) / 864e5);
  return k <= 0 ? t('today') : k === 1 ? t('yesterday') : d.toLocaleDateString(locale(), { day: 'numeric', month: 'long', year: d.getFullYear() === n.getFullYear() ? undefined : 'numeric' });
};
export const when = x => day(x) === t('today') ? hm(x) : day(x);
export const dur = s => { s = Math.max(0, Math.round(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
export const size = b => b > 1048576 ? (b / 1048576).toFixed(1) + ' MB' : Math.ceil(b / 1024) + ' KB';
export const hue = s => { let x = 0; for (const c of s || '') x = (x * 31 + c.charCodeAt(0)) >>> 0; return x % 360; };
export const uid = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), b => b.toString(36).padStart(2, '0')).join('').slice(0, 20);
export function avatar(o, cls = '') {
  const n = o?.name || '?';
  return h('div.av' + (cls ? '.' + cls : ''), { style: `--h:${hue(o?.id || n)}` }, o?.avatar ? h('img', { src: o.avatar, alt: '' }) : [...n][0].toUpperCase());
}
// WhatsApp text format: *bold* _italic_ ~strike~ ```mono``` and links.
export function rich(s) {
  const out = [], re = /(```[\s\S]+?```)|(https?:\/\/[^\s<]+)|(?<![\p{L}\d])\*([^*\n]+)\*(?![\p{L}\d])|(?<![\p{L}\d])_([^_\n]+)_(?![\p{L}\d])|(?<![\p{L}\d])~([^~\n]+)~(?![\p{L}\d])/gu;
  let i = 0;
  for (const m of s.matchAll(re)) {
    if (m.index > i) out.push(s.slice(i, m.index));
    out.push(m[1] ? h('code', null, m[1].slice(3, -3)) : m[2] ? h('a', { href: m[2], target: '_blank', rel: 'noopener noreferrer' }, m[2]) : m[3] ? h('b', null, rich(m[3])) : m[4] ? h('i', null, rich(m[4])) : h('s', null, rich(m[5])));
    i = m.index + m[0].length;
  }
  out.push(s.slice(i)); return out;
}
export function toast(s, keep) {
  let e = $('#toast'); if (!e) document.body.append(e = h('div', { id: 'toast', role: 'status' }));
  e.textContent = s; e.className = s ? 'on' : ''; clearTimeout(toast.t); if (!keep) toast.t = setTimeout(() => e.className = '', 2800);
}
export async function shrink(file, max, q = .82) {
  const img = await createImageBitmap(file, { imageOrientation: 'from-image' }), k = Math.min(1, max / Math.max(img.width, img.height));
  const c = h('canvas', { width: Math.round(img.width * k), height: Math.round(img.height * k) }), g = c.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
  return { w: c.width, h: c.height, url: c.toDataURL('image/jpeg', q), blob: await new Promise(r => c.toBlob(r, 'image/jpeg', q)) };
}
export async function square(file, n = 192) {
  const img = await createImageBitmap(file), s = Math.min(img.width, img.height), c = h('canvas', { width: n, height: n });
  c.getContext('2d').drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, n, n); return c.toDataURL('image/jpeg', .8);
}
export const pick = (accept, multiple, capture) => new Promise(r => {
  const i = h('input', { type: 'file', accept, multiple, style: 'display:none' }); if (capture) i.setAttribute('capture', capture);
  i.onchange = () => { r([...i.files]); i.remove(); }; i.oncancel = () => { r([]); i.remove(); }; document.body.append(i); i.click();
});
// Small key store in IndexedDB. CryptoKey values stay non-exportable.
const idb = () => new Promise((r, j) => { const q = indexedDB.open('otbasy-keys', 1); q.onupgradeneeded = () => q.result.createObjectStore('k'); q.onsuccess = () => r(q.result); q.onerror = () => j(q.error); });
const tx = async (m, f) => { const d = await idb(); return new Promise((r, j) => { const q = f(d.transaction('k', m).objectStore('k')); q.onsuccess = () => { r(q.result); d.close(); }; q.onerror = () => j(q.error); }); };
export const kv = { get: k => tx('readonly', s => s.get(k)), set: (k, v) => tx('readwrite', s => s.put(v, k)), clear: () => tx('readwrite', s => s.clear()) };

// ---- Screens and sheets. The Android back button closes the top layer. ----
const stack = [], waits = [];
const pop = () => { const s = stack.pop(); if (s) { s.el.remove(); s.off?.(); } };
// back() removes the layer at once. The browser history follows later. A new layer can open in between.
addEventListener('popstate', () => { const w = waits.shift(); if (w) w(); else pop(); layout(); });
export const layout = () => document.body.classList.toggle('has-screen', stack.some(s => s.main));
export function push(el, off, main = true) { stack.push({ el, off, main }); (main ? $('#pane') : document.body).append(el); history.pushState({ n: stack.length }, ''); layout(); return el; }
export const back = () => new Promise(r => { if (!stack.length) return r(); pop(); layout(); waits.push(r); history.back(); });
export const backAll = () => new Promise(r => { const n = stack.length; if (!n) return r(); while (stack.length) pop(); layout(); waits.push(r); history.go(-n); });
export function screen(title, body, opt = {}) {
  return push(h('section.screen', null, h('header.bar', null, ib('back', t('back'), () => back()), h('h2.grow', null, title), opt.actions), h('div.body', null, body)), opt.off);
}
export function sheet(title, kids, off) {
  const el = h('div.veil', { onclick: e => e.target === el && back() }, h('div.sheet', { role: 'dialog', 'aria-label': title || '' }, title && h('h3', null, title), kids));
  return push(el, off, false);
}
export const menu = (title, items) => sheet(title, items.filter(Boolean).map(([label, fn, cls]) => h('button.mi' + (cls ? '.' + cls : ''), { type: 'button', onclick: async () => { await back(); fn(); } }, label)));
export const ask = (text, label, danger) => new Promise(r => {
  let v = false; sheet(null, [h('p', null, text), h('div.row.end', null, h('button.btn.flat', { onclick: () => back() }, t('cancel')), h('button.btn' + (danger ? '.red' : ''), { onclick: () => { v = true; back(); } }, label || t('ok')))], () => setTimeout(() => r(v)));
});
export const prompt2 = (title, val = '', o = {}) => new Promise(r => {
  let v = null; const i = h(o.area ? 'textarea' : 'input', { value: val, maxLength: o.max || 60, type: o.type || 'text', 'aria-label': title }); if (o.mode) i.inputMode = o.mode;
  sheet(title, h('form', { onsubmit: e => { e.preventDefault(); v = i.value.trim(); back(); } }, i, h('div.row.end', null, h('button.btn.flat', { type: 'button', onclick: () => back() }, t('cancel')), h('button.btn', null, o.ok || t('save')))), () => setTimeout(() => r(v)));
  setTimeout(() => i.focus(), 50);
});
