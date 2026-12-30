import * as F from './fb.js';
import { L } from './ls.js';
import * as C from './crypto.js';
import * as X from './store.js';
import { S, on, emit, user, nameOf, face, peer, unread, visible, pref, isOwner } from './store.js';
import { loginForm, codeStep, waitMove, langSwitch, wa } from './auth.js';
import { startCall, joinCall, watchCalls, beep, inCall, acceptCall } from './call.js';
import { N, initPush, subscribe, unsubscribe, syncKeys, pushOn } from './push.js';
import { t, lang, setLang } from './i18n.js';
import { h, $, ic, ib, ms, hm, day, when, dur, size, avatar, rich, toast, pick, shrink, square, kv, push, back, backAll, screen, sheet, menu, ask, prompt2 } from './util.js';
const INSTALL = new URL('install.html', document.baseURI).href;
let tab = 'chats', find = '', showArch = false;

// ---- Theme and app lock ----
const theme = () => { const m = L.theme || 'auto', d = m === 'dark' || (m === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches); document.documentElement.dataset.theme = d ? 'dark' : 'light'; $('meta[name=theme-color]').content = d ? '#10232b' : '#0b7285'; };
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', theme); theme();
let hiddenAt = 0;
function lock() {
  if (!L.pin || $('.lock')) return;
  const p = JSON.parse(L.pin), msg = h('p.err'), i = h('input.code', { type: 'password', inputMode: 'numeric', maxLength: 4, autocomplete: 'off', 'aria-label': t('pinAsk') });
  i.oninput = async () => { if (i.value.length < 4) return; const v = i.value; i.value = ''; if (await C.pinHash(v, p.s) === p.h) el.remove(); else msg.textContent = t('pinBad'); };
  const el = h('div.lock', null, h('img.logo', { src: 'icon.svg', alt: '' }), h('h2', null, t('pinAsk')), i, msg); document.body.append(el); i.focus();
}
document.addEventListener('visibilitychange', () => { if (document.hidden) hiddenAt = Date.now(); else { if (Date.now() - hiddenAt > 30000) lock(); if (S.open) readNow(); } });

// ---- Text of a message in lists ----
const LAB = { image: ['📷', 'photo'], video: ['🎬', 'video'], audio: ['🎤', 'voice'], file: ['📄', 'file'], loc: ['📍', 'loc'], contact: ['👤', 'contact'], poll: ['📊', 'poll'], sticker: ['', 'sticker'] };
const brief = m => m.deleted ? '🚫 ' + t('deleted') : m.b.bad ? '🔒 ' + t('undec') : m.type === 'sys' ? sysText(m) : m.type === 'text' ? m.b.text.replace(/([*_~])(\S[^*_~\n]*)\1/g, '$2') : m.type === 'sticker' ? m.b.text : `${m.b.once ? '①' : LAB[m.type][0]} ${m.b.once ? t('once') : m.b.text || m.b.q || m.b.name || t(LAB[m.type][1])}`;
const ttlName = v => t({ 0: 'off', 86400: 'd1', 604800: 'd7', 7776000: 'd90' }[v || 0]);
const sysText = m => t(m.b.k, ...(m.b.k === 'sysTtl' ? [m.b.a[0], ttlName(m.b.a[1])] : m.b.a));
const ticks = m => {
  if (m.pend) return h('span.tk', null, '🕓'); const c = S.chats[m.cid], o = c.members.filter(x => x !== S.me), a = ms(m.at), V1 = live[m.cid] || {};
  const rd = !o.length || o.every(u => ms(V1[u]?.read) >= a), dl = rd || o.every(u => Math.max(ms(V1[u]?.dlv), ms(V1[u]?.read)) >= a);
  return h('span.tk' + (rd ? '.rd' : ''), { title: t(rd ? 'readBy' : dl ? 'dlvBy' : 'sentTo') }, dl ? '✓✓' : '✓');
};
const live = {};

// ---- Home ----
function home() {
  document.body.classList.remove('gated'); $('#gate').replaceChildren();
  const nb = (id, icon) => h('button' + (tab === id ? '.on' : ''), { type: 'button', 'data-t': id, onclick: () => { tab = id; find = ''; showArch = false; home(); } }, h('span.nic', null, ic(icon), h('i.badge', { hidden: true })), t(id));
  const title = { chats: t('app'), status: t('status'), calls: t('calls'), settings: t('settings') }[tab];
  const q = h('input.find', { type: 'search', placeholder: t('search'), 'aria-label': t('search'), value: find, oninput: () => { find = q.value; list(); } });
  $('#home').replaceChildren(h('header.bar', null, h('h1.grow', null, title)), tab === 'chats' ? h('div.fwrap', null, q) : '', h('main', { id: 'list' }), h('nav', null, nb('chats', 'chat'), nb('status', 'ring'), nb('calls', 'phone'), nb('settings', 'gear')),
    tab === 'chats' ? h('button.fab', { type: 'button', 'aria-label': t('newChat'), onclick: newChat }, ic('plus')) : tab === 'status' ? h('button.fab', { type: 'button', 'aria-label': t('addStatus'), onclick: addStatus }, ic('plus')) : '');
  list1();
}
let lt; const list = () => { clearTimeout(lt); lt = setTimeout(list1, 20); };
function list1() {
  const box = $('#list'); if (!box) return;
  const all = Object.values(S.chats).filter(c => c.key), n = all.filter(c => unread(c) || S.prefs.unread?.[c.id]).length;
  const set = (id, v) => { const b = $(`nav [data-t=${id}] .badge`); if (b) { b.textContent = v || ''; b.hidden = !v; } };
  set('chats', n); set('status', S.status.filter(s => s.from !== S.me && !s.seen?.[S.me]).length); set('calls', S.calls.filter(c => c.state === 'missed' && ms(c.at) > +(L.callsSeen || 0)).length);
  const rq = S.requests.filter(r => r.status === 'pending').length; set('settings', rq);
  navigator.setAppBadge?.(n).catch(() => {}); document.title = (n ? `(${n}) ` : '') + t('app');
  if (tab === 'calls') L.callsSeen = Date.now();
  const y = box.scrollTop; box.replaceChildren(...{ chats: chatList, status: statusList, calls: callList, settings: settings }[tab](all).flat(9).filter(Boolean)); box.scrollTop = y;
}
const row = (o, cls, click, a, b, c, ctx) => h('button.item' + cls, { type: 'button', onclick: click, oncontextmenu: ctx && (e => { e.preventDefault(); ctx(); }) }, avatar(o), h('span.mid', null, h('span.l1', null, a), h('span.l2', null, b)), c);
const lastOf = c => visible(c).at(-1), stamp = c => ms(lastOf(c)?.at || c.at);
function chatList(all) {
  const f = find.trim().toLowerCase(), P = S.prefs, arch = all.filter(c => P.arch?.[c.id]);
  let cs = f ? all.filter(c => face(c).name.toLowerCase().includes(f)) : showArch ? arch : all.filter(c => !P.arch?.[c.id]);
  cs = cs.filter(c => c.type === 'group' || lastOf(c) || S.open === c.id || f).sort((a, b) => (P.pinned?.[b.id] ? 1 : 0) - (P.pinned?.[a.id] ? 1 : 0) || stamp(b) - stamp(a));
  const rq = S.requests.filter(r => r.status === 'pending');
  const out = [N && !f && fresh && h('button.banner', { onclick: () => N.out(new URL('otbasy-chat.apk', document.baseURI).href) }, t('newApp')), N && !f && !nativeOk() && h('button.banner.setup', { onclick: () => { tab = 'settings'; home(); } }, t('setUp')), rq.length && !f ? h('button.banner', { onclick: requests }, `${t('requests')}: ${rq.length}`) : null,
    showArch && !f ? h('button.arch', { onclick: () => { showArch = false; list(); } }, ic('back'), t('archived')) : arch.length && !f ? h('button.arch', { onclick: () => { showArch = true; list(); } }, t('archived'), h('span', null, arch.length)) : null,
    cs.map(c => { const m = lastOf(c), u = unread(c), o = face(c), who = m && c.type === 'group' && m.type !== 'sys' && m.from !== S.me ? user(m.from).name.split(' ')[0] + ': ' : '';
      return row(o, S.open === c.id ? '.sel' : '', () => openChat(c.id), [h('b', null, o.name), h('time' + (u ? '.hot' : ''), null, m ? when(m.at) : '')],
        [h('span.pv', null, m && m.from === S.me && !m.deleted && m.type !== 'sys' ? (c.type === 'dm' || live[c.id] ? ticks(m) : null) : null, who + (m ? brief(m) : t('e2e'))), P.muted?.[c.id] ? ic('mute') : null, P.pinned?.[c.id] ? ic('pin') : null, u || P.unread?.[c.id] ? h('i.badge', null, u || '•') : null], null, () => chatMenu(c)); })];
  if (f.length > 1) { const hits = all.flatMap(c => visible(c).filter(m => m.type !== 'sys' && !m.deleted && brief(m).toLowerCase().includes(f)).map(m => [c, m])).sort((a, b) => ms(b[1].at) - ms(a[1].at)).slice(0, 40);
    if (hits.length) out.push(h('h4', null, t('messages')), hits.map(([c, m]) => row(face(c), '', () => openChat(c.id, m.id), [h('b', null, face(c).name), h('time', null, when(m.at))], nameOf(m.from) + ': ' + brief(m)))); else if (!cs.length) out.push(h('p.empty', null, t('noFound'))); }
  else if (!cs.length) out.push(h('p.empty', null, f ? t('noFound') : t('noChats')));
  return out;
}
const tog = (f, c) => pref(f, c.id, S.prefs[f]?.[c.id] ? null : true);
function chatMenu(c) {
  const P = S.prefs;
  menu(face(c).name, [[t(P.pinned?.[c.id] ? 'unpin' : 'pin'), () => tog('pinned', c)], [t(P.muted?.[c.id] ? 'unmute' : 'mute'), () => tog('muted', c)], [t(P.arch?.[c.id] ? 'unarchive' : 'archive'), () => tog('arch', c)], [t('unread'), () => pref('unread', c.id, true)],
    [t('export'), () => exportChat(c)], [t('clear'), async () => await ask(t('clearQ'), t('clear'), true) && pref('cleared', c.id, F.serverTimestamp()), 'red'],
    c.type === 'group' && c.id !== 'family' && [t('leave'), () => leave(c), 'red']]);
}
const leave = async c => { if (await ask(t('leave') + '?', t('leave'), true)) { await backAll(); X.removeMember(c, S.me).catch(e => toast(t('err', e.code))); } };
function exportChat(c) { const s = visible(c).map(m => `${new Date(ms(m.at)).toLocaleString()} ${m.type === 'sys' ? '' : nameOf(m.from) + ': '}${brief(m)}`).join('\n'); save(new Blob([s], { type: 'text/plain' }), face(c).name + '.txt'); }
function save(blob, name) { if (N) { const r = new FileReader(); r.onload = () => N.save(name || 'file', blob.type.split(';')[0], r.result.split(',')[1]); return r.readAsDataURL(blob); } const a = h('a', { href: URL.createObjectURL(blob), download: name || 'file' }); document.body.append(a); a.click(); a.remove(); }
const people = () => Object.values(S.users).filter(u => u.approved && u.id !== S.me).sort((a, b) => a.name.localeCompare(b.name));
const uline = (u, extra, click, sub) => row(u, '', click || (() => {}), [h('b', null, u.name), extra], sub ?? (u.about || '+' + u.phone));

function newChat() {
  screen(t('newChat'), [h('button.item', { onclick: newGroup }, h('div.av', null, ic('group')), h('span.mid', null, h('b', null, t('newGroup')))), isOwner() && h('button.item', { onclick: requests }, h('div.av', null, ic('plus')), h('span.mid', null, h('b', null, t('requests')))),
    h('button.item', { onclick: invite }, h('div.av', null, ic('send')), h('span.mid', null, h('b', null, t('invite')))), h('h4', null, t('people')), uline({ ...user(S.me), name: t('self', user(S.me).name) }, null, () => dm(S.me)), people().map(u => uline(u, null, () => dm(u.id)))]);
}
const dm = async u => { try { const c = await X.openDm(u); await backAll(); openChat(c.id); } catch (e) { toast(t('err', e.code || e.message)); } };
function choose(title, items, done, btn) {
  const sel = new Set(), go = h('button.btn.wide', { onclick: async () => { await back(); done([...sel]); } }, btn || t('done'));
  sheet(title, [h('div.pickl', null, items.map(o => { const cb = h('input', { type: 'checkbox', onchange: () => cb.checked ? sel.add(o.id) : sel.delete(o.id) }); return h('label.item', null, avatar(o), h('span.mid', null, h('b', null, o.name)), cb); })), go]);
}
function newGroup() { choose(t('members'), people(), async ids => { const n = await prompt2(t('groupName'), '', { ok: t('create') }); if (!n) return; try { const c = await X.newGroup(n, ids); await backAll(); openChat(c.id); } catch (e) { toast(t('err', e.code || e.message)); } }, t('next')); }
const invite = () => N ? N.share(t('inviteT', INSTALL)) : navigator.share ? navigator.share({ text: t('inviteT', INSTALL) }).catch(() => {}) : window.open('https://wa.me/?text=' + encodeURIComponent(t('inviteT', INSTALL)), '_blank', 'noopener');

// ---- Chat ----
let V = null;
const readNow = () => { const c = S.chats[S.open]; if (!c || document.hidden || $('.lock')) return; if (S.prefs.unread?.[c.id]) pref('unread', c.id); if (unread(c) && !readNow.t) { X.mark(c, 'read'); N?.read(c.id); readNow.t = setTimeout(() => { readNow.t = 0; readNow(); }, 1200); emit('chats'); } };
async function openChat(id, focus) {
  if (S.open === id && V) return focus && jump(focus);
  await backAll(); const c = S.chats[id]; if (!c) return;
  S.open = id; const o = face(c), p = peer(c);
  const sub = h('small'), msgs = h('div.msgs', { onscroll: () => { if (msgs.scrollTop < 60) X.older(c); V.jump.hidden = msgs.scrollHeight - msgs.scrollTop - msgs.clientHeight < 200; } });
  const ta = h('textarea', { rows: 1, placeholder: t('msgPh'), 'aria-label': t('msgPh'), value: L['draft:' + id] || '' });
  const bSend = ib('send', t('send'), sendText, 'main'), bMic = ib('mic', t('voice'), record, 'main');
  const comp = h('form.comp', { onsubmit: e => { e.preventDefault(); sendText(); } }, h('div.cbox', null, ib('smile', t('sticker'), emojiPanel), ta, ib('clip', t('attach'), attach), ib('cam', t('camera'), async () => mediaPreview(c, await pick('image/*', false, 'environment')))), bMic, bSend);
  const el = h('section.screen.chat', { 'data-wp': S.prefs.wp || '1' }, h('header.bar', null, ib('back', t('back'), () => back(), 'bk'), h('button.who', { type: 'button', onclick: () => info(c) }, avatar(o, 'sm'), h('span', null, h('b', null, o.name), sub)),
    p !== S.me && ib('video', t('vcall'), () => startCall(c, true)), p !== S.me && ib('phone', t('call'), () => startCall(c, false)), ib('dots', t('more'), () => more(c))),
    h('div.pinbar', { hidden: true }), msgs, h('button.jump', { hidden: true, type: 'button', 'aria-label': '↓', onclick: () => msgs.scrollTop = 1e9 }, ic('down')), h('div.quote', { hidden: true }), comp);
  V = { c, el, msgs, ta, sub, comp, bSend, bMic, nodes: new Map(), jump: $('.jump', el), ends: true, un: c.myRead, unN: unread(c) };
  const v = V; let lastType = 0, seenType = {}, offs = [];
  ta.oninput = () => { grow(); L['draft:' + id] = ta.value; if (Date.now() - lastType > 5000 && ta.value) { lastType = Date.now(); F.setDoc(X.D('chats', id, 'live', S.me), { typ: F.serverTimestamp() }, { merge: true }).catch(() => {}); } };
  ta.onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey && matchMedia('(pointer:fine)').matches) { e.preventDefault(); sendText(); } };
  ta.onpaste = e => { const f = [...e.clipboardData.files]; if (f.length) { e.preventDefault(); mediaPreview(c, f); } };
  el.ondragover = e => e.preventDefault(); el.ondrop = e => { e.preventDefault(); mediaPreview(c, [...e.dataTransfer.files]); };
  const typers = {}; let pres = 0, away = false;
  v.head = () => { const now = Date.now(), ty = Object.keys(typers).filter(u => typers[u] > now); sub.classList.toggle('ty', !!ty.length);
    sub.textContent = ty.length ? (c.type === 'group' ? user(ty[0]).name + ' ' : '') + t('typing') : c.type === 'group' ? c.members.map(nameOf).join(', ') : p === S.me ? '' : !away && now - pres < 150000 ? t('online') : pres ? t('seenAt', t('at', day(pres), hm(pres))) : '';
    $('.who b', el).textContent = face(c).name; const lk = c.locked && !c.admins.includes(S.me); comp.hidden = lk; el.classList.toggle('locked', !!lk); };
  if (p && p !== S.me) offs.push(F.onSnapshot(X.D('presence', p), s => { pres = ms(s.data()?.at); away = !!s.data()?.off; v.head(); }, () => {}));
  offs.push(F.onSnapshot(X.Co('chats', id, 'live'), s => { live[id] = {}; s.forEach(d => { const x = d.data({ serverTimestamps: 'estimate' }); live[id][d.id] = x; const y = ms(x.typ); if (d.id !== S.me && y && seenType[d.id] !== undefined && seenType[d.id] !== y) typers[d.id] = Date.now() + 6500; seenType[d.id] = y || 0; }); v.head(); draw(); }, () => {}));
  const iv = setInterval(v.head, 2000);
  push(el, () => { clearInterval(iv); offs.forEach(f => f()); v.rec?.(); S.open = null; V = null; list(); });
  const grow = () => { ta.style.height = 'auto'; ta.style.height = Math.min(130, ta.scrollHeight) + 'px'; bSend.hidden = !ta.value.trim() && !V.edit; bMic.hidden = !bSend.hidden; };
  v.grow = grow; grow(); v.head(); draw(); msgs.scrollTop = 1e9; readNow(); list(); if (focus) setTimeout(() => jump(focus), 100);
  if (matchMedia('(pointer:fine)').matches) ta.focus();
}
function quote(m, edit) {
  const q = $('.quote', V.el); V.reply = edit ? null : m; V.edit = edit ? m : null; q.hidden = !m;
  q.replaceChildren(...(m ? [h('div', null, h('b', null, edit ? t('edit') : nameOf(m.from)), h('span', null, brief(m))), ib('x', t('cancel'), () => { if (V.edit) V.ta.value = ''; quote(null); })] : []));
  if (edit) V.ta.value = m.b.text || ''; V.grow(); if (m) V.ta.focus();
}
const rep = () => { const m = V?.reply; return m ? { id: m.id, from: m.from, text: brief(m).slice(0, 140) } : undefined; };
function sendText() {
  const s = V.ta.value.trim(), c = V.c; if (V.edit) { const m = V.edit; quote(null); V.ta.value = ''; V.grow(); if (s && s !== m.b.text) X.edit(m, s); return; }
  if (!s) return; X.send(c, 'text', { text: s, reply: rep() }); V.ta.value = ''; delete L['draft:' + c.id]; quote(null); V.ends = true; V.ta.focus(); setTimeout(() => V && (V.msgs.scrollTop = 1e9), 60);
}
const EMO = '😀😂🤣😊😍🥰😘😎🤗🤔😴😢😭😡👍👎👏🙏💪🤝❤️💙💛💚🎉🎂🎁🌹🌷⭐🔥☕🍞🥟🐎🦅🏔️🏠🚗✈️⚽🎵📞✅❌❗❓👶👧👦👩👨👵👴👨‍👩‍👧‍👦🐱🐶🐑🌙☀️🇰🇿';
const emojis = [...new Intl.Segmenter().segment(EMO)].map(x => x.segment);
function emojiPanel() {
  const c = V.c; let big = false; const g = h('div.emo', null, emojis.map(e => h('button', { type: 'button', onclick: async () => { if (big) { const r = rep(); await back(); X.send(c, 'sticker', { text: e, reply: r }); quote(null); } else { V.ta.setRangeText(e, V.ta.selectionStart, V.ta.selectionEnd, 'end'); V.grow(); } } }, e)));
  const bs = [['😊 Emoji', false], [t('sticker'), true]].map(([n, b]) => h('button' + (b ? '' : '.on'), { type: 'button', onclick: ev => { big = b; g.classList.toggle('big', b); bs.forEach(x => x.classList.toggle('on', x === ev.currentTarget)); } }, n));
  sheet(null, [h('div.tabs2', null, bs), g]);
}
function attach() {
  const c = V.c; const it = (e, l, f) => h('button', { type: 'button', onclick: async () => { await back(); f(); } }, h('span', null, e), l);
  sheet(t('attach'), h('div.att', null, it('🖼️', t('gallery'), async () => mediaPreview(c, await pick('image/*,video/*', true))), it('📷', t('camera'), async () => mediaPreview(c, await pick('image/*', false, 'environment'))), it('🎬', t('video'), async () => mediaPreview(c, await pick('video/*', false, 'environment'))),
    it('📄', t('file'), async () => { for (const f of await pick('*/*', true)) await X.sendMedia(c, await X.prepare(f, true)); }), it('📍', t('loc'), () => navigator.geolocation.getCurrentPosition(p => X.send(c, 'loc', { lat: +p.coords.latitude.toFixed(6), lng: +p.coords.longitude.toFixed(6) }), () => toast(t('noLoc')), { enableHighAccuracy: true, timeout: 15000 })),
    it('👤', t('contact'), () => choose(t('contact'), people(), ids => ids.forEach(i => X.send(c, 'contact', { uid: i, name: user(i).name, phone: user(i).phone })), t('send'))), it('📊', t('poll'), () => pollForm(c))));
}
function pollForm(c) {
  const q = h('input', { placeholder: t('question'), maxLength: 200, 'aria-label': t('question') }), box = h('div'), mu = h('input', { type: 'checkbox' });
  const add = () => { const n = box.children.length; if (n < 10) box.append(h('input', { placeholder: t('option', n + 1), 'aria-label': t('option', n + 1), maxLength: 100, oninput: e => e.target === box.lastChild && add() })); }; add(); add();
  sheet(t('poll'), h('form', { onsubmit: async e => { e.preventDefault(); const o = [...box.children].map(i => i.value.trim()).filter(Boolean); if (!q.value.trim() || o.length < 2) return; await back(); X.send(c, 'poll', { q: q.value.trim(), o, multi: mu.checked }); } }, q, box, h('label.sw', null, t('multi'), mu), h('button.btn.wide', null, t('send'))));
}
async function mediaPreview(c, files) {
  if (!files.length) return; const cap = h('input', { placeholder: t('caption'), 'aria-label': t('caption'), maxLength: 1000 }), once = h('input', { type: 'checkbox' }), r = rep(), us = files.map(f => URL.createObjectURL(f));
  sheet(null, h('form', { onsubmit: async e => { e.preventDefault(); const text = cap.value.trim(), on1 = once.checked; await back(); if (V) quote(null);
    for (const [i, f] of files.entries()) { const p = await X.prepare(f).catch(() => X.prepare(f, true)); if (on1) delete p.body.thumb; await X.sendMedia(c, p, { text: i ? undefined : text || undefined, reply: i ? undefined : r, once: on1 && p.type !== 'file' || undefined }); } } },
    h('div.prev', null, files.map((f, i) => f.type.startsWith('image/') ? h('img', { src: us[i], alt: '' }) : f.type.startsWith('video/') ? h('video', { src: us[i], controls: true }) : h('p', null, '📄 ' + f.name))), cap, h('label.sw', null, t('onceQ'), once), h('button.btn.wide', null, t('send'))), () => us.forEach(URL.revokeObjectURL));
}
async function record() {
  let st; const v = V; try { st = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch { return toast(t('noMic')); }
  if (V !== v) return st.getTracks().forEach(x => x.stop());
  const type = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm'].find(x => MediaRecorder.isTypeSupported(x)), mr = new MediaRecorder(st, { mimeType: type, audioBitsPerSecond: 32000 }), parts = [], t0 = Date.now(); let ok = false;
  const ax = new AudioContext(), an = ax.createAnalyser(), wave = []; ax.createMediaStreamSource(st).connect(an); const buf = new Uint8Array(an.fftSize), lab = h('b.grow', null, t('rec', '0:00'));
  const iv = setInterval(() => { an.getByteTimeDomainData(buf); let m = 0; for (const x of buf) m = Math.max(m, Math.abs(x - 128)); wave.push(m); lab.textContent = t('rec', dur((Date.now() - t0) / 1000)); if (Date.now() - t0 > 9e5) end(true); }, 100);
  const bar = h('div.recbar', null, ib('trash', t('cancel'), () => end(false)), h('i.dot'), lab, ib('send', t('send'), () => end(true), 'main'));
  const end = s => { ok = s; if (mr.state !== 'inactive') mr.stop(); };
  mr.ondataavailable = e => parts.push(e.data);
  mr.onstop = () => { clearInterval(iv); ax.close(); st.getTracks().forEach(x => x.stop()); bar.remove(); v.comp.hidden = false; v.rec = null; const sec = (Date.now() - t0) / 1000; if (!ok || sec < .7) return;
    const n = 36, w = Array.from({ length: n }, (_, i) => { const a = wave.slice(Math.floor(i * wave.length / n), Math.floor((i + 1) * wave.length / n) + 1); return Math.min(9, Math.round(Math.max(0, ...a) / 9)); }).join('');
    X.sendMedia(v.c, { type: 'audio', blob: new Blob(parts, { type }), body: { mime: type, sec, w } }, { reply: v.reply ? { id: v.reply.id, from: v.reply.from, text: brief(v.reply).slice(0, 140) } : undefined }); if (V === v) quote(null); };
  v.comp.hidden = true; v.comp.after(bar); v.rec = () => end(false); mr.start(500);
}

// ---- Messages on the screen ----
let dt; const draw = () => { clearTimeout(dt); dt = setTimeout(draw1, 15); };
function draw1() {
  if (!V) return; const { c, msgs, nodes } = V, near = msgs.scrollHeight - msgs.scrollTop - msgs.clientHeight < 120, H = msgs.scrollHeight, Y = msgs.scrollTop, first = visible(c)[0]?.id;
  const out = [h('p.note', null, '🔒 ' + t('e2e'))]; let pd = '', pf = '', bar = V.unN > 0, F0 = V.first;
  for (const m of visible(c)) {
    const d = day(m.at); if (d !== pd) { out.push(h('p.day', null, d)); pd = d; pf = ''; }
    if (bar && m.from !== S.me && m.type !== 'sys' && ms(m.at) > V.un) { out.push(h('p.newl', null, t('messages') + ' ↓')); bar = false; pf = ''; }
    const tk = m.from === S.me ? ticks(m).className + ticks(m).textContent : '', sg = JSON.stringify([m.iv, m.pend, m.type, m.deleted, m.edited, m.react, m.votes, m.seen, tk, !!S.prefs.star?.[m.id], pf === m.from, lang, c.type === 'group' && user(m.from).name]);
    let n = nodes.get(m.id); if (!n || n.sg !== sg) { n = { sg, el: bubble(c, m, pf === m.from) }; nodes.set(m.id, n); }
    out.push(n.el); pf = m.type === 'sys' ? '' : m.from;
  }
  if (c.locked && !c.admins.includes(S.me)) out.push(h('p.day', null, t('lockedH')));
  const same = out.length === msgs.children.length && out.every((e, i) => e === msgs.children[i] || (!e.dataset.id && msgs.children[i].textContent === e.textContent && !msgs.children[i].dataset.id));
  if (!same) { msgs.replaceChildren(...out); V.first = first; if (F0 && F0 !== first && !near) msgs.scrollTop = Y + msgs.scrollHeight - H; else if (near || V.ends) msgs.scrollTop = 1e9; else msgs.scrollTop = Y; if (c.msgs.length) V.ends = false; }
  const pb = $('.pinbar', V.el), pm = c.pin && c.msgs.find(m => m.id === c.pin); pb.hidden = !c.pin; if (c.pin) pb.replaceChildren(ic('pin'), h('button', { onclick: () => jump(c.pin) }, h('b', null, t('pinned')), h('span', null, pm ? brief(pm) : '…')), ib('x', t('unpin'), () => X.setChat(c, { pin: null })));
}
function jump(id) { const e = V?.nodes.get(id)?.el; if (!e?.isConnected) { if (V && !V.c.full && (V.tries = (V.tries || 0) + 1) < 12) { X.older(V.c); setTimeout(() => jump(id), 900); } return; } V.tries = 0; e.scrollIntoView({ block: 'center' }); e.classList.add('flash'); setTimeout(() => e.classList.remove('flash'), 1400); }
function bubble(c, m, cont) {
  if (m.type === 'sys') return h('p.day.sys', { 'data-id': m.id }, m.b.bad ? '…' : sysText(m));
  const mine = m.from === S.me, B = m.b, kids = [];
  if (c.type === 'group' && !mine && !cont) kids.push(h('b.from', { style: `--h:${hueOf(m.from)}` }, user(m.from).name));
  if (m.deleted || B.bad) kids.push(h('i.gone', null, brief(m)));
  else {
    if (B.fwd) kids.push(h('i.fw', null, '↪ ' + t('forwarded')));
    if (B.reply) kids.push(h('button.rq', { type: 'button', style: `--h:${hueOf(B.reply.from)}`, onclick: e => { e.stopPropagation(); jump(B.reply.id); } }, h('b', null, nameOf(B.reply.from)), h('span', null, B.reply.text)));
    kids.push(body(c, m)); if (B.text && m.type !== 'sticker') { const only = m.type === 'text' && /^(\p{Extended_Pictographic}|\p{Emoji_Component}){1,8}$/u.test(B.text) && !/\d/.test(B.text); kids.push(h('span.tx' + (only ? '.bigE' : ''), null, rich(B.text))); }
  }
  kids.push(h('span.meta', null, S.prefs.star?.[m.id] && '★ ', m.exp && '⏱ ', m.edited && !m.deleted && t('edited') + ' ', hm(m.at), mine && !m.deleted && ticks(m)));
  const r = {}; Object.values(m.react || {}).forEach(e => r[e] = (r[e] || 0) + 1);
  if (Object.keys(r).length) kids.push(h('button.rc', { type: 'button', onclick: e => { e.stopPropagation(); sheet(null, Object.entries(m.react).map(([u, e]) => h('p.rr', null, e + '  ' + nameOf(u)))); } }, Object.entries(r).map(([e, n]) => e + (n > 1 ? n : ''))));
  const el = h('div.m' + (mine ? '.mine' : '') + (cont ? '.cont' : '') + (m.type === 'sticker' && !m.deleted ? '.stk' : ''), { 'data-id': m.id }, h('div.bub', { tabIndex: 0, onkeydown: e => e.key === 'Enter' && e.target === e.currentTarget && msgMenu(c, m) }, kids));
  let tm, x0 = null, dx = 0; const bub = el.firstChild;
  el.oncontextmenu = e => { e.preventDefault(); clearTimeout(tm); msgMenu(c, m); };
  el.ondblclick = () => !m.deleted && X.react(m, '❤️');
  el.ontouchstart = e => { x0 = [e.touches[0].clientX, e.touches[0].clientY]; dx = 0; };
  el.ontouchmove = e => { if (!x0) return; const a = e.touches[0].clientX - x0[0], b = Math.abs(e.touches[0].clientY - x0[1]); if (b > 24) { x0 = null; bub.style.transform = ''; return; } dx = Math.max(0, Math.min(70, a)); if (dx > 12) bub.style.transform = `translateX(${dx}px)`; };
  el.ontouchend = () => { bub.style.transform = ''; if (x0 && dx > 55 && !m.deleted) quote(m); x0 = null; };
  return el;
}
const hueOf = id => { let x = 0; for (const ch of id) x = (x * 31 + ch.charCodeAt(0)) >>> 0; return x % 360; };
const playing = { a: null };
function body(c, m) {
  const B = m.b;
  if (B.once) { const seen = m.seen?.[S.me], mine = m.from === S.me; return h('button.once', { type: 'button', disabled: !!seen || mine, onclick: async () => { try { const x = await X.media(m); X.seenOnce(m); viewer(x.url, m.type, ''); } catch { toast(t('net')); } } }, '① ' + (seen ? t('onceSeen') : t('once') + ' · ' + t(LAB[m.type][1]))); }
  if (m.type === 'image') { const i = h('img', { alt: t('photo'), src: B.thumb, class: 'ld' }), b = h('button.pic', { type: 'button', style: `aspect-ratio:${B.w || 4}/${B.h || 3}`, onclick: async () => { const x = await X.media(m).catch(() => 0); x ? viewer(x.url, 'image', B.text, x.blob) : toast(t('net')); } }, i); i.className = 'ld'; X.media(m).then(x => { i.src = x.url; i.className = ''; }, () => {}); return b; }
  if (m.type === 'video') return h('button.pic.vd', { type: 'button', style: `aspect-ratio:${B.w || 16}/${B.h || 9}`, onclick: async () => { toast('…', true); const x = await X.media(m).catch(() => 0); toast(''); x ? viewer(x.url, 'video', B.text, x.blob) : toast(t('net')); } }, B.thumb && h('img', { src: B.thumb, alt: t('video') }), h('span.pl', null, ic('play')), h('small', null, size(B.size || 0)));
  if (m.type === 'audio') {
    const bars = h('span.wv', null, [...(B.w || '4'.repeat(36))].map(x => h('i', { style: `height:${4 + x * 2.4}px` }))), tm = h('small', null, dur(B.sec)), sp = h('button.sp', { type: 'button', onclick: () => { a.playbackRate = a.playbackRate === 1 ? 1.5 : a.playbackRate === 1.5 ? 2 : 1; sp.textContent = a.playbackRate + '×'; } }, '1×'), a = new Audio();
    const pb = ib('play', t('voice'), async () => { if (!a.src) { try { a.src = (await X.media(m)).url; } catch { return toast(t('net')); } } if (a.paused) { playing.a?.pause(); playing.a = a; a.play().catch(e => toast(t('err', e.name))); } else a.pause(); });
    a.onplay = () => pb.replaceChildren(ic('pause')); a.onpause = () => pb.replaceChildren(ic('play')); a.ontimeupdate = () => { const k = a.currentTime / B.sec; [...bars.children].forEach((x, i, l) => x.className = i / l.length < k ? 'on' : ''); tm.textContent = dur(a.currentTime); }; a.onended = () => { [...bars.children].forEach(x => x.className = ''); tm.textContent = dur(B.sec); };
    bars.onclick = e => { if (a.src) a.currentTime = B.sec * (e.offsetX / bars.clientWidth); }; return h('div.vo', null, pb, bars, tm, sp);
  }
  if (m.type === 'file') return h('button.fl', { type: 'button', onclick: async () => { toast('…', true); const x = await X.media(m).catch(() => 0); toast(''); x ? save(x.blob, B.name) : toast(t('net')); } }, h('span', null, '📄'), h('span.mid', null, h('b', null, B.name), h('small', null, size(B.size))));
  if (m.type === 'loc') return h('a.fl', { href: `https://maps.google.com/?q=${+B.lat},${+B.lng}`, target: '_blank', rel: 'noopener' }, h('span', null, '📍'), h('span.mid', null, h('b', null, t('loc')), h('small', null, `${B.lat}, ${B.lng}`)));
  if (m.type === 'contact') return h('button.fl', { type: 'button', onclick: () => S.users[B.uid] ? dm(B.uid) : (location.href = 'tel:+' + B.phone) }, avatar(S.users[B.uid] || B, 'sm'), h('span.mid', null, h('b', null, B.name), h('small', null, '+' + B.phone)));
  if (m.type === 'sticker') return h('span.st', null, B.text);
  if (m.type === 'poll') { const all = Object.entries(m.votes || {}), tot = all.filter(([, v]) => v.length).length; return h('div.poll', null, h('b', null, B.q), B.o.map((o, i) => { const w = all.filter(([, v]) => v.includes(i)); return h('button' + (m.votes?.[S.me]?.includes(i) ? '.on' : ''), { type: 'button', title: w.map(([u]) => nameOf(u)).join(', '), onclick: () => X.vote(m, i) }, h('span', null, o), h('em', null, w.length || ''), h('i', { style: `width:${tot ? w.length / tot * 100 : 0}%` })); }), h('small', null, t('votes', tot))); }
  return null;
}
function viewer(url, type, cap, blob) { push(h('div.viewer', null, h('header', null, ib('back', t('back'), () => back()), h('span.grow'), blob && ib('down', t('download'), () => save(blob, type === 'image' ? 'photo.jpg' : 'video.mp4'))), type === 'image' ? h('img', { src: url, alt: '' }) : h('video', { src: url, controls: true, autoplay: true, playsInline: true }), cap && h('p', null, cap)), null, false); }
function msgMenu(c, m) {
  if (m.pend || m.type === 'sys') return; const mine = m.from === S.me, adm = X.myAdmin(c) && c.admins.includes(S.me), ok = !m.deleted && !m.b.bad;
  const it = (l, f, cls) => h('button.mi' + (cls || ''), { type: 'button', onclick: async () => { await back(); f(); } }, l);
  sheet(null, [ok && h('div.reacts', null, ['👍', '❤️', '😂', '😮', '😢', '🙏', '🎉'].map(e => h('button' + (m.react?.[S.me] === e ? '.on' : ''), { type: 'button', onclick: async () => { await back(); X.react(m, e); } }, e))),
    ok && it(t('reply'), () => quote(m)), ok && !m.b.once && it(t('forward'), () => choose(t('forward'), Object.values(S.chats).filter(x => x.key).map(x => ({ ...face(x), id: x.id })), ids => ids.forEach(i => X.forward(m, S.chats[i])), t('send'))),
    ok && m.b.text && it(t('copy'), () => navigator.clipboard.writeText(m.b.text).then(() => toast(t('copied')))), ok && mine && m.type === 'text' && Date.now() - ms(m.at) < 9e5 && it(t('edit'), () => quote(m, true)),
    ok && it(t(S.prefs.star?.[m.id] ? 'unstar' : 'star'), () => pref('star', m.id, S.prefs.star?.[m.id] ? null : c.id)), ok && it(t(c.pin === m.id ? 'unpin' : 'pin'), () => X.setChat(c, { pin: c.pin === m.id ? null : m.id })),
    ok && mine && it(t('info'), () => { const V1 = live[c.id] || {}, a = ms(m.at), o = c.members.filter(u => u !== S.me), rd = o.filter(u => ms(V1[u]?.read) >= a), dl = o.filter(u => !rd.includes(u) && ms(V1[u]?.dlv) >= a), rest = o.filter(u => !rd.includes(u) && !dl.includes(u)); sheet(t('info'), [['readBy', rd], ['dlvBy', dl], ['sentTo', rest]].filter(x => x[1].length).map(([k, l]) => [h('h4', null, t(k)), l.map(u => h('p.rr', null, user(u).name))])); }),
    it(t('delMe'), () => pref('hidden', m.id, true), '.red'), ok && (mine || adm) && it(t('delAll'), () => X.delAll(m), '.red')]);
}
function more(c) { menu(null, [[t('info'), () => info(c)], [t('search'), () => findIn(c)], [t(S.prefs.muted?.[c.id] ? 'unmute' : 'mute'), () => tog('muted', c)], [t('wallpaper'), wallpaper], [t('export'), () => exportChat(c)], [t('clear'), async () => await ask(t('clearQ'), t('clear'), true) && pref('cleared', c.id, F.serverTimestamp()), 'red']]); }
function findIn(c) { const r = h('div.pickl'), i = h('input', { type: 'search', placeholder: t('search'), 'aria-label': t('search'), oninput: () => { const f = i.value.trim().toLowerCase(); r.replaceChildren(...(f ? visible(c).filter(m => m.type !== 'sys' && !m.deleted && brief(m).toLowerCase().includes(f)).reverse().slice(0, 50).map(m => h('button.mi', { onclick: async () => { await back(); jump(m.id); } }, h('small', null, `${nameOf(m.from)} · ${when(m.at)}`), h('br'), brief(m))) : [])); } }); sheet(t('search'), [i, r]); setTimeout(() => i.focus(), 60); }
const wallpaper = () => sheet(t('wallpaper'), h('div.wps', null, ['1', '2', '3', '4', '5', '6'].map(w => h('button', { 'data-wp': w, 'aria-label': w, onclick: () => { X.prefTop({ wp: w }); if (V) V.el.dataset.wp = w; back(); } }))));

async function info(c) {
  const p = peer(c), g = c.type === 'group', adm = X.myAdmin(c); const box = h('div'); const off = on('chat', () => S.chats[c.id] && fill());
  const fill = () => { const o = face(c), md = visible(c).filter(m => ['image', 'video', 'file'].includes(m.type) && !m.deleted && !m.b.once).reverse();
    box.replaceChildren(...[h('div.prof', null, h('button.plain', { type: 'button', onclick: async () => { if (g && adm) { const [f] = await pick('image/*'); if (f) X.setChat(c, { avatar: await square(f) }); } else if (o.avatar) viewer(o.avatar, 'image'); } }, avatar(o, 'xl')), h('h2', null, o.name), h('p.muted', null, g ? c.about || '' : '+' + o.phone), !g && h('p', null, o.about)),
      g && adm && h('div.sec', null, h('button.mi', { onclick: async () => { const n = await prompt2(t('groupName'), c.name); if (n) { await X.setChat(c, { name: n }); X.sys(c, 'sysName', user(S.me).name, n); } } }, t('groupName')), h('button.mi', { onclick: async () => { const n = await prompt2(t('aboutG'), c.about || '', { max: 300, area: 1 }); if (n != null) X.setChat(c, { about: n }); } }, t('aboutG')), h('label.mi.sw', null, t('lockG'), h('input', { type: 'checkbox', checked: !!c.locked, onchange: e => X.setChat(c, { locked: e.target.checked }) }))),
      h('div.sec', null, h('button.mi', { disabled: g && !adm, onclick: () => menu(t('ttl'), [0, 86400, 604800, 7776000].map(v => [(v === (c.ttl || 0) ? '✓ ' : '') + ttlName(v), async () => { await X.setChat(c, { ttl: v }); X.sys(c, 'sysTtl', user(S.me).name, v); }])) }, t('ttl'), h('small', null, ttlName(c.ttl))), !g && p !== S.me && h('button.mi', { onclick: async () => sheet(t('safety'), [h('p.safety', null, await C.safetyCode(user(p).pub, user(S.me).pub)), h('p.muted', null, t('safetyH'))]) }, t('safety'))),
      md.length ? h('div.sec', null, h('h4', null, t('media')), h('div.mgrid', null, md.filter(m => m.type !== 'file').slice(0, 30).map(m => body(c, m))), md.filter(m => m.type === 'file').slice(0, 20).map(m => body(c, m))) : null,
      g && h('div.sec', null, h('h4', null, `${t('members')}: ${c.members.length}`), adm && h('button.mi', { onclick: () => choose(t('addM'), people().filter(u => !c.members.includes(u.id)), ids => X.addMembers(c, ids).catch(e => toast(t('err', e.code))), t('addM')) }, '+ ' + t('addM')),
        c.members.map(u => uline(u === S.me ? { ...user(u), name: t('self', user(u).name) } : user(u), c.admins.includes(u) && h('em.adm', null, t('admin')), () => u !== S.me && menu(user(u).name, [[t('messages'), () => dm(u)], adm && [t(c.admins.includes(u) ? 'rmAdmin' : 'mkAdmin'), () => { const a = c.admins.includes(u) ? c.admins.filter(x => x !== u) : [...c.admins, u]; if (a.length) X.setChat(c, { admins: a }); }], adm && c.id !== 'family' && [t('removeM'), () => X.removeMember(c, u).catch(e => toast(t('err', e.code))), 'red']]))),
        c.id !== 'family' && h('button.mi.red', { onclick: () => leave(c) }, t('leave')))].filter(Boolean)); };
  fill(); screen(t('info'), box, { off });
}

// ---- Status ----
const byUser = () => { const o = {}; S.status.forEach(s => (o[s.from] ||= []).push(s)); return o; };
function statusList() {
  const g = byUser(), one = (u, l) => { const nw = l.some(s => s.from !== S.me && !s.seen?.[S.me]); return row({ ...user(u) }, nw ? '.nw' : '.ow', () => story(l), h('b', null, u === S.me ? t('myStatus') : user(u).name), t('at', day(l.at(-1).at), hm(l.at(-1).at))); };
  const ot = Object.entries(g).filter(([u]) => u !== S.me);
  return [g[S.me] ? one(S.me, g[S.me]) : row(user(S.me), '', addStatus, h('b', null, t('myStatus')), t('addStatus')), h('p.muted.pad', null, t('stH')), ot.length ? ot.map(([u, l]) => one(u, l)) : h('p.empty', null, t('noStatus'))];
}
function addStatus() { menu(t('addStatus'), [[t('textStatus'), async () => { const s = await prompt2(t('textStatus'), '', { area: 1, max: 500, ok: t('send') }); if (s) X.addStatus('text', { text: s, bg: Math.floor(Math.random() * 5) }); }], ...[[t('photo') + ' / ' + t('video'), 'image/*,video/*'], [t('camera'), 'image/*', 1]].map(([l, a, cap]) => [l, async () => { const [f] = await pick(a, false, cap && 'environment'); if (!f) return; const text = await prompt2(t('caption'), '', { max: 300, ok: t('send') }); if (text == null) return; const p = await X.prepare(f); if (p.type !== 'file') { await X.addStatus(p.type, { ...p.body, text }, p.blob); } }])]); }
const views = s => Object.entries((S.status.find(x => x.id === s.id) || s).seen || {});
function story(l) {
  let i = Math.max(0, l.findIndex(s => s.from !== S.me && !s.seen?.[S.me])), tm; const el = h('div.story', { onclick: e => { if (e.target.closest('button,input,form')) return; e.clientX < innerWidth / 3 ? go(i - 1) : go(i + 1); } });
  const go = async k => { clearTimeout(tm); if (k >= l.length) return back(); i = Math.max(0, k); const s = l[i], mine = s.from === S.me; X.seeStatus(s); let c, hold = 6000;
    if (s.type === 'text') c = h('div.sttext', { 'data-bg': s.b.bg }, rich(s.b.text)); else { c = h('div.sttext', null, '…'); }
    const seen = views(s), inp = h('input', { placeholder: t('reply'), 'aria-label': t('reply'), onfocus: () => clearTimeout(tm) });
    el.replaceChildren(h('div.segs', null, l.map((_, j) => h('i' + (j < i ? '.dn' : j === i ? '.cur' : '')))), h('header', null, ib('back', t('back'), () => back()), avatar(user(s.from), 'sm'), h('span.grow', null, h('b', null, nameOf(s.from)), h('small', null, hm(s.at))), mine && ib('trash', t('del'), async () => { await back(); X.delStatus(s); })), c, s.type !== 'text' && s.b.text ? h('p.cap', null, s.b.text) : '',
      mine ? h('button.views', { onclick: () => { clearTimeout(tm); const seen = views(s); sheet(t('views', seen.length), seen.map(([u, at]) => h('p.rr', null, `${user(u).name} · ${hm(at)}`))); } }, '👁 ' + seen.length) : h('form.srep', { onsubmit: async e => { e.preventDefault(); const v = inp.value.trim(); if (!v) return; const ch = await X.openDm(s.from); X.send(ch, 'text', { text: v, reply: { id: '', from: s.from, text: t('status') + ': ' + (s.b.text || t(LAB[s.type]?.[1] || 'status')) } }); toast(t('sentTo')); back(); } }, inp, ib('send', t('send'), e => e.currentTarget.closest('form').requestSubmit(), 'main')));
    if (s.type !== 'text') { try { const x = await X.statusMedia(s); if (l[i] !== s || !el.isConnected) return; const m = s.type === 'image' ? h('img.stm', { src: x.url, alt: '' }) : h('video.stm', { src: x.url, autoplay: true, playsInline: true }); if (s.type === 'video') { hold = 0; m.onended = () => go(i + 1); } c.replaceWith(m); } catch { c.textContent = t('net'); } }
    if (hold && el.isConnected) tm = setTimeout(() => go(i + 1), hold); };
  const off = on('status', () => { const b = $('.views', el); if (b) b.textContent = '👁 ' + views(l[i]).length; });
  push(el, () => { clearTimeout(tm); off(); }, false); go(i);
}

// ---- Calls ----
function callList() {
  return S.calls.length ? S.calls.map(x => { const c = S.chats[x.chat], out = x.from === S.me, [st, sec] = x.state.split(':'), ms1 = !out && ['missed', 'declined', 'ringing'].includes(st), o = c ? face(c) : user(x.from);
    return row(o, ms1 ? '.miss' : '', () => c && startCall(c, x.video), [h('b', null, o.name), h('time', null, when(x.at))], `${out ? '↗ ' + t('outgoing') : ms1 ? '↙ ' + t('missed') : '↙ ' + t('incoming')}${sec ? ' · ' + dur(+sec) : ''}`, ic(x.video ? 'video' : 'phone')); }) : [h('p.empty', null, t('noCalls'))];
}

// ---- Settings ----
function settings() {
  const u = user(S.me), it = (l, f, s, cls) => h('button.mi' + (cls || ''), { type: 'button', onclick: f }, l, s != null && h('small', null, s)), n = S.requests.filter(r => r.status === 'pending').length, up = o => F.updateDoc(X.D('users', S.me), o).catch(e => toast(t('err', e.code)));
  return [h('div.prof', null, h('button.plain', { type: 'button', 'aria-label': t('change'), onclick: async () => { const [f] = await pick('image/*'); if (f) up({ avatar: await square(f) }); } }, avatar(u, 'xl')), h('h2', null, u.name), h('p.muted', null, '+' + u.phone)),
    h('div.sec', null, it(t('name'), async () => { const v = await prompt2(t('name'), u.name); if (v) up({ name: v }); }, u.name), it(t('about'), async () => { const v = await prompt2(t('about'), u.about, { max: 140 }); if (v != null) up({ about: v }); }, u.about || '—')),
    isOwner() && h('div.sec', null, it(t('requests'), requests, n || ''), it(t('people'), manage, people().length)),
    h('div.sec', null, it(t('starred'), starred), it(t('devices'), devices), it(t('invite'), invite)),
    h('div.sec', null, h('div.mi', null, t('lang'), langSwitch(() => { home(); syncKeys(); })), it(t('theme'), () => menu(t('theme'), ['auto', 'light', 'dark'].map(m => [(m === (L.theme || 'auto') ? '✓ ' : '') + t(m), () => { L.theme = m; theme(); list(); }])), t(L.theme || 'auto')), it(t('wallpaper'), wallpaper),
      N ? nativeRows(it) : [it(t('notif'), async () => { const p = 'Notification' in window ? await Notification.requestPermission() : 'denied'; toast(p === 'granted' ? t('on') : t('notifNo')); subscribe().catch(() => {}); list(); }, 'Notification' in window && Notification.permission === 'granted' ? t('on') : t('off')), h('p.muted.pad', null, t('notifH'))],
      it(t('pinLock'), async () => { if (L.pin) { delete L.pin; toast(t('off')); } else { const v = await prompt2(t('pinNew'), '', { mode: 'numeric', type: 'password', max: 4 }); if (/^\d{4}$/.test(v || '')) { const s = C.b64(C.rnd(12)); L.pin = JSON.stringify({ s, h: await C.pinHash(v, s) }); toast(t('on')); } } list(); }, t(L.pin ? 'on' : 'off'))),
    h('div.sec', null, it(t('logout'), async () => await ask(t('logoutQ'), t('logout'), true) && logout(), null, '.red')), h('p.muted.pad', null, '🔒 ' + t('e2e'))];
}
const nst = () => { try { return JSON.parse(N.status()); } catch { return {}; } };
function nativeRows(it) {
  const s = nst(), r = (k, l) => it(t(l), () => N.allow(k), t(s[k] ? 'on' : 'off'));
  return [r('notif', 'notif'), r('pop', 'popOver'), r('full', 'fullCall'), r('battery', 'noSleep'), s.auto && it(t('autoRun'), () => N.allow('auto'), '›'), it(t('linkOn'), () => N.link(), t(s.link ? 'yes' : 'no')), h('p.muted.pad', null, t('nativeH'))];
}
const nativeOk = () => { const s = nst(); return s.notif && s.pop && s.full && s.battery; };
let fresh = false; const newer = () => N && fetch('apk.json', { cache: 'no-store' }).then(r => r.json()).then(j => { fresh = j.code > N.ver(); list(); }, () => {});
async function starred() { const out = []; for (const [id, cid] of Object.entries(S.prefs.star || {})) { const m = S.chats[cid]?.msgs.find(x => x.id === id); if (m && !m.deleted) out.push(m); } out.sort((a, b) => ms(b.at) - ms(a.at)); screen(t('starred'), out.length ? out.map(m => row(user(m.from), '', () => openChat(m.cid, m.id), [h('b', null, nameOf(m.from)), h('time', null, when(m.at))], brief(m))) : h('p.empty', null, t('noFound'))); }
async function devices() { const l = await X.sessions(); screen(t('devices'), h('div.sec', null, l.sort((a, b) => ms(b.at) - ms(a.at)).map(s => h('button.mi', { onclick: async () => { if (s.id === S.sid) return; if (await ask(t('logout') + ': ' + s.device + '?', t('logout'), true)) { await X.endSession(s.id); await back(); devices(); } } }, s.device, h('small', null, s.id === S.sid ? t('thisDev') : t('at', day(s.at), hm(s.at))))))); }
function manage() { screen(t('people'), people().map(u => uline(u, null, async () => { if (await ask(t('revokeQ', u.name), t('revoke'), true)) { await X.revoke(u.id).catch(e => toast(t('err', e.code))); await back(); manage(); } }, '+' + u.phone))); }
function requests() {
  const box = h('div'), codes = {};
  const fill = async () => { const l = [...S.requests].filter(r => r.status === 'pending' || Date.now() - ms(r.issuedAt) < 300000).sort((a, b) => ms(b.at) - ms(a.at));
    for (const r of l) if (r.status === 'issued' && codes[r.id]?.id !== r.codeId) codes[r.id] = await X.getCode(r).catch(() => null);
    box.replaceChildren(...(l.length ? l.map(r => { const cd = r.status === 'issued' && codes[r.id]?.code, left = 300 - (Date.now() - ms(r.issuedAt)) / 1000;
      return h('div.card.rq2', null, h('b', null, r.name), h('p.muted', null, `+${r.phone} · ${r.device} · ${hm(r.at)}`), cd && h('p.bigcode', null, cd), cd && h('p.lead', null, t('left', dur(left))),
        cd && h('a.btn.wide.wa', { href: wa(r.phone, t('waCode', cd)), target: '_blank', rel: 'noopener' }, t('sendCode')), h('button.btn.wide' + (cd ? '.flat' : ''), { onclick: async e => { e.currentTarget.disabled = true; try { await X.issue(r); } catch (x) { console.warn(x); toast(t('err', x.code || x.message)); fill(); } } }, t(cd ? 'newCode' : 'mkCode')), h('button.btn.wide.flat.redt', { onclick: () => X.reject(r) }, t('reject'))); }) : [h('p.empty', null, t('noReq'))])); };
  const off = on('requests', fill), iv = setInterval(() => box.querySelector('.bigcode') && fill(), 1000); fill(); screen(t('requests'), box, { off: () => { off(); clearInterval(iv); } });
}
async function logout() { await unsubscribe(); try { await X.endSession(S.sid); } catch {} X.stop(); await F.signOut(); await wipe(); }
async function wipe() { N?.clear(); await kv.clear(); Object.keys(L).filter(k => k.startsWith('draft:') || k === 'pin').forEach(k => { delete L[k]; }); await F.clearAll().catch(() => {}); location.reload(); }

// ---- Notifications ----
// Новое сообщение появляется сверху, если открыт другой чат или другой экран.
let ptm; function popup(c, m) {
  $('.pop')?.remove(); clearTimeout(ptm); const o = face(c), el = h('button.pop', { type: 'button', role: 'alert', onclick: () => { el.remove(); openChat(c.id); } }, avatar(o, 'sm'), h('span.mid', null, h('b', null, o.name), h('span', null, (c.type === 'group' ? user(m.from).name + ': ' : '') + brief(m))));
  let y0 = 0; el.ontouchstart = e => { y0 = e.touches[0].clientY; }; el.ontouchmove = e => { if (y0 - e.touches[0].clientY > 18) el.remove(); };
  document.body.append(el); navigator.vibrate?.(60); ptm = setTimeout(() => el.remove(), 6000);
}
async function notify(title, text, tag) { if (!('Notification' in window) || Notification.permission !== 'granted' || !document.hidden || pushOn()) return; const r = await navigator.serviceWorker?.getRegistration(); const o = { body: text, tag, icon: 'icon-192.png', badge: 'icon-192.png', renotify: true }; r ? r.showNotification(title, o) : new Notification(title, o); }
on('incoming', e => { const { c, m } = e.detail; if (S.prefs.muted?.[c.id]) return; if (S.open !== c.id || document.hidden) { if (!inCall() && !(N && document.hidden)) { beep(); if (!document.hidden && !$('.lock')) popup(c, m); } const o = face(c); notify(o.name, (c.type === 'group' ? user(m.from).name + ': ' : '') + brief(m), c.id); } });
on('users', () => { list(); draw(); V?.head(); }); on('chats', list); on('status', list); on('calls', list);
on('requests', e => { list(); const s = e.detail; if (s?.docChanges().some(x => x.type !== 'removed' && x.doc.data().status === 'pending') && !s.metadata.fromCache) { beep(); notify(t('requests'), S.requests.find(r => r.status === 'pending')?.name || '', 'req'); } });
on('msgs', e => { if (!V) return; if (!e.detail || e.detail === V.c.id) { draw(); setTimeout(readNow, 300); } });
on('chat', e => { if (V?.c.id === e.detail) { V.head(); draw(); } list(); }); on('gone', () => backAll());
addEventListener('unhandledrejection', e => console.warn('unhandled', e.reason));

// Opens a chat or a call from a notification.
const toChat = async (id, i = 0) => S.chats[id]?.key ? openChat(id) : i < 60 && setTimeout(() => toChat(id, i + 1), 150);
function launch() {
  if (N) { const l = JSON.parse(N.launch()); if (l.accept) acceptCall(l.accept); else if (l.open) toChat(l.open); return; }
  const m = /^#chat=([\w-]+)$/.exec(location.hash); if (m) { history.replaceState(null, '', location.pathname); toChat(m[1]); }
}
window.__launch = () => S.me && launch(); window.__status = () => list();
navigator.serviceWorker?.addEventListener('message', e => e.data?.open && toChat(e.data.open));
document.addEventListener('visibilitychange', () => N && !document.hidden && list());

// ---- Start ----
const kicked = () => { X.stop(); F.signOut().then(wipe); };
F.net.addEventListener('out', kicked);
async function boot(u) {
  boot.on = 1; // After sign-out the page reloads.
  const sid = u.sid, ref = X.D('sessions', sid);
  const go = async () => {
    try { await X.start(u.uid, sid); } catch (e) { console.warn(e); if (e.message === 'vault') { await F.signOut(); return wipe(); } toast(t('net'), true); return setTimeout(() => location.reload(), 6000); }
    F.onSnapshot(ref, s => { if (!s.exists() && !s.metadata.fromCache) kicked(); }, () => {});
    home(); watchCalls(notify); initPush(); lock(); launch(); newer(); if (N && !nst().notif && !L.asked) { L.asked = 1; N.allow('notif'); }
  };
  let s; try { s = await F.getDoc(ref); } catch { s = null; }
  if (!s) { toast(t('offline'), true); return setTimeout(() => boot(u), 4000); } toast('');
  if (s.exists()) return go(); const vk = await kv.get('vk:' + u.uid); if (u.was && !(await F.api('ready').catch(() => ({ ready: true }))).ready && vk) return waitMove(u, vk); codeStep(u, sid, go);
}
if ('serviceWorker' in navigator && !F.cfg.test) navigator.serviceWorker.register('sw.js');
{ loginForm.done = boot; F.onAuthStateChanged(F.auth, u => { if (loginForm.busy) return; if (boot.on) return; if (u) boot(u); else loginForm(); }); }
if (F.cfg.test) window.__S = S;
