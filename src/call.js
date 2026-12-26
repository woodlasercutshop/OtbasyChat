// Audio and video calls. Each pair of phones has a direct WebRTC connection. Up to 6 people.
import * as F from './fb.js';
import * as C from './crypto.js';
import { S, D, Co, on, user, face } from './store.js';
import { N, ping } from './push.js';
import { t } from './i18n.js';
import { h, ib, ic, avatar, toast, dur, ms, uid } from './util.js';
const { setDoc, updateDoc, deleteDoc, getDoc, onSnapshot, query, where, addDoc, serverTimestamp } = F;
const ICE = { iceServers: [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }, ...(F.cfg.turn || [])] };
let cur = null;
export const inCall = () => !!cur;

let ac, tone;
export function ring(kind) {
  stopRing(); try { ac ||= new AudioContext(); ac.resume(); } catch { return; }
  const play = () => { const seq = kind === 'in' ? [[659, 0], [784, .18], [988, .36], [784, .54]] : [[425, 0]];
    for (const [f, d] of seq) { const o = ac.createOscillator(), g = ac.createGain(), s = ac.currentTime + d, l = kind === 'in' ? .16 : 1; o.frequency.value = f; g.gain.setValueAtTime(0, s); g.gain.linearRampToValueAtTime(kind === 'in' ? .22 : .06, s + .02); g.gain.linearRampToValueAtTime(0, s + l); o.connect(g).connect(ac.destination); o.start(s); o.stop(s + l); } };
  play(); tone = setInterval(play, kind === 'in' ? 1600 : 3500); if (kind === 'in') navigator.vibrate?.([300, 200, 300, 200, 300]);
}
export const stopRing = () => { clearInterval(tone); tone = null; navigator.vibrate?.(0); };
export function beep() { try { ac ||= new AudioContext(); if (ac.state !== 'running') return; const o = ac.createOscillator(), g = ac.createGain(), s = ac.currentTime; o.frequency.setValueAtTime(740, s); o.frequency.setValueAtTime(988, s + .09); g.gain.setValueAtTime(.12, s); g.gain.linearRampToValueAtTime(0, s + .22); o.connect(g).connect(ac.destination); o.start(); o.stop(s + .23); } catch {} }
addEventListener('pointerdown', () => { try { ac ||= new AudioContext(); ac.resume(); } catch {} }, { once: true });

const media = video => navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true }, video: video ? { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } } : false });

export async function startCall(c, video) {
  if (cur) return toast(t('busy'));
  if (c.type === 'group' && c.members.length < 2) return;
  let st; try { st = await media(video); } catch { return toast(t('noMic')); }
  const id = uid(), others = c.members.filter(x => x !== S.me);
  cur = { id, c, video, st, out: true, peers: {}, nonce: uid(), rung: others };
  view(); ring('out');
  try {
    await setDoc(D('calls', id), { chat: c.id, from: S.me, members: c.members, video, at: serverTimestamp(), joined: { [S.me]: cur.nonce }, ended: false });
    const e = { chat: c.id, from: S.me, video, at: serverTimestamp() };
    await Promise.all([setDoc(D('users', S.me, 'calls', id), { ...e, state: 'out' }), ...others.map(u => setDoc(D('users', u, 'calls', id), { ...e, state: 'ringing' }))]);
    ping({ t: 'call', cid: c.id, id }); run();
  } catch (e) { toast(t('err', e.code)); hang(); }
  const k = cur; if (k) k.to = setTimeout(() => cur === k && !Object.keys(k.peers).length && hang(), 45000);
}
export async function joinCall(entry) {
  if (cur) return toast(t('busy'));
  const c = S.chats[entry.chat]; if (!c) return;
  let st; try { st = await media(entry.video); } catch { toast(t('noMic')); return; }
  const d = (await getDoc(D('calls', entry.id))).data();
  if (!d || d.ended || Object.keys(d.joined).length >= 6) { st.getTracks().forEach(x => x.stop()); updateDoc(D('users', S.me, 'calls', entry.id), { state: 'missed' }); return toast(d && !d.ended ? t('full') : t('ended')); }
  cur = { id: entry.id, c, video: entry.video, st, peers: {}, nonce: uid(), rung: [] }; view();
  await updateDoc(D('calls', cur.id), { ['joined.' + S.me]: cur.nonce });
  updateDoc(D('users', S.me, 'calls', cur.id), { state: 'answered' }); run();
}

function run() {
  const k = cur;
  k.u1 = onSnapshot(D('calls', k.id), s => {
    const d = s.data(); if (!d || cur !== k) return; if (d.ended) return hang(true);
    const j = d.joined || {}; k.joined = j;
    for (const u in k.peers) if (j[u] !== k.peers[u].n) closePeer(u);
    for (const u in j) if (u !== S.me && !k.peers[u]) mkPeer(u, j[u], S.me > u);
  }, () => cur === k && hang());
  k.u2 = onSnapshot(query(Co('calls', k.id, 'signals'), where('to', '==', S.me)), s => {
    s.docChanges().filter(x => x.type === 'added').map(x => ({ ref: x.doc.ref, ...x.doc.data({ serverTimestamps: 'estimate' }) })).sort((a, b) => ms(a.at) - ms(b.at))
      .forEach(m => { k.q = (k.q || Promise.resolve()).then(() => signal(k, m)).catch(e => console.warn('signal', e)); deleteDoc(m.ref).catch(() => {}); });
  });
}
async function sig(k, u, n, o) { await addDoc(Co('calls', k.id, 'signals'), { from: S.me, to: u, n: k.nonce, tn: n, at: serverTimestamp(), ...await C.enc(k.c.key, o) }); }
function mkPeer(u, n, offer) {
  const k = cur, pc = new RTCPeerConnection(ICE), p = k.peers[u] = { pc, n, cq: [], st: new MediaStream() };
  clearTimeout(k.to); stopRing(); k.t0 ||= Date.now();
  k.st.getTracks().forEach(x => pc.addTrack(x, k.st));
  let buf = [], tm;
  pc.onicecandidate = e => { if (!e.candidate) return; buf.push(e.candidate.toJSON()); clearTimeout(tm); tm = setTimeout(() => { sig(k, u, n, { c: buf }).catch(() => {}); buf = []; }, 250); };
  pc.ontrack = e => { p.st.addTrack(e.track); draw(); };
  pc.onconnectionstatechange = () => { p.on = pc.connectionState === 'connected'; if (pc.connectionState === 'failed') { if (k.c.type === 'dm') { toast(t('net')); hang(); } else closePeer(u); } draw(); };
  if (offer) (async () => { await pc.setLocalDescription(await pc.createOffer()); await sig(k, u, n, { d: pc.localDescription.toJSON() }); })().catch(console.warn);
  draw(); return p;
}
async function signal(k, m) {
  if (cur !== k || m.tn !== k.nonce) return;
  const o = await C.dec(k.c.key, m), p = k.peers[m.from] || mkPeer(m.from, m.n, false); if (p.n !== m.n) return;
  if (o.d) {
    await p.pc.setRemoteDescription(o.d); for (const c of p.cq.splice(0)) await p.pc.addIceCandidate(c).catch(() => {});
    if (o.d.type === 'offer') { await p.pc.setLocalDescription(await p.pc.createAnswer()); await sig(k, m.from, m.n, { d: p.pc.localDescription.toJSON() }); }
  } else for (const c of o.c) p.pc.remoteDescription ? await p.pc.addIceCandidate(c).catch(() => {}) : p.cq.push(c);
}
function closePeer(u) {
  const p = cur?.peers[u]; if (!p) return; p.pc.onconnectionstatechange = null; p.pc.close(); delete cur.peers[u];
  if (cur.c.type === 'dm' || (!Object.keys(cur.peers).length && Object.keys(cur.joined || {}).length < 2)) hang(); else draw();
}
export async function hang(remote) {
  const k = cur; if (!k) return; cur = null; N?.call(false, false); stopRing(); clearTimeout(k.to); clearInterval(k.iv); k.u1?.(); k.u2?.();
  k.st.getTracks().forEach(x => x.stop()); k.disp?.getTracks().forEach(x => x.stop());
  for (const u in k.peers) { k.peers[u].pc.onconnectionstatechange = null; k.peers[u].pc.close(); }
  k.el.remove(); toast(t('ended'));
  if (!remote) { const left = Object.keys(k.joined || {}).filter(u => u !== S.me).length; await updateDoc(D('calls', k.id), { ['joined.' + S.me]: F.deleteField(), ...(k.c.type === 'dm' || left < 2 ? { ended: true } : {}) }).catch(() => {}); }
  const miss = k.out ? k.rung.filter(u => !(u in (k.ever || {}))) : []; if (miss.length) ping({ t: 'end', cid: k.c.id, id: k.id, to: miss });
  if (k.out) for (const u of k.rung) if (!(u in (k.ever || {}))) updateDoc(D('users', u, 'calls', k.id), { state: 'missed' }).catch(() => {});
  if (k.t0) updateDoc(D('users', S.me, 'calls', k.id), { state: (k.out ? 'out' : 'answered') + ':' + Math.round((Date.now() - k.t0) / 1000) }).catch(() => {});
}
function view() {
  N?.call(true, !!cur.video);
  const k = cur, tg = (icon, off, label, kind) => { const b = ib(icon, label, () => { const tr = k.st[kind]()[0]; if (!tr) return; tr.enabled = !tr.enabled; b.replaceChildren(ic(tr.enabled ? icon : off)); b.classList.toggle('off', !tr.enabled); }); return b; };
  const swap = async tr => { for (const u in k.peers) await k.peers[u].pc.getSenders().find(s => s.track?.kind === 'video')?.replaceTrack(tr); const old = k.st.getVideoTracks()[0]; if (old) { k.st.removeTrack(old); old.stop(); } k.st.addTrack(tr); draw(); };
  const cam = async () => swap((await navigator.mediaDevices.getUserMedia({ video: { facingMode: k.face = k.face === 'environment' ? 'user' : 'environment' } })).getVideoTracks()[0]);
  const scr = async () => { try { k.disp = await navigator.mediaDevices.getDisplayMedia({ video: true }); const tr = k.disp.getVideoTracks()[0]; tr.onended = () => cur === k && cam(); await swap(tr); } catch {} };
  k.el = h('div.call', { role: 'dialog', 'aria-label': t(k.video ? 'vcall' : 'call') }, h('div.ctop', null, h('b', null, face(k.c).name), k.lab = h('span')), k.grid = h('div.cgrid'),
    h('div.cbar', null, tg('mic', 'micoff', t('mic'), 'getAudioTracks'), k.video && tg('video', 'camoff', t('cam'), 'getVideoTracks'), k.video && ib('flip', t('flip'), () => cam().catch(() => toast(t('noMic')))), k.video && navigator.mediaDevices.getDisplayMedia && !/Mobi|Android/.test(navigator.userAgent) && ib('screen', t('screen'), scr), ib('phone', t('hang'), () => hang(), 'red')));
  document.body.append(k.el); k.iv = setInterval(label, 1000); draw();
}
function label() { const k = cur; if (!k) return; const up = Object.values(k.peers).some(p => p.on); if (up) k.t1 ||= Date.now(); k.lab.textContent = up ? dur((Date.now() - k.t1) / 1000) : Object.keys(k.peers).length ? t('connecting') : k.out ? t('ringing') : t('connecting'); }
function draw() {
  const k = cur; if (!k) return; label();
  const tile = (key, u, st, mine) => {
    let e = k.grid.querySelector(`[data-u="${key}"]`);
    if (!e) { e = h('div.tile', { 'data-u': key }, avatar(user(u), 'xl'), h('video', { autoplay: true, playsInline: true }), h('span', null, u === S.me ? t('you') : user(u).name)); const v = e.querySelector('video'); v.muted = !!mine; k.grid.append(e); }
    const v = e.querySelector('video'); if (v.srcObject !== st) v.srcObject = st; v.play().catch(() => {});
    e.classList.toggle('vid', st.getVideoTracks().length > 0); e.classList.toggle('me', !!mine && !(k.face === 'environment') && !k.disp);
  };
  for (const u in k.peers) { (k.ever ||= {})[u] = 1; tile(u, u, k.peers[u].st); }
  if (k.video || !Object.keys(k.peers).length) tile('me', k.video || !k.out ? S.me : (k.c.members.find(x => x !== S.me)), k.st, true); else k.grid.querySelector('[data-u=me]')?.remove();
  k.grid.querySelectorAll('.tile').forEach(e => e.dataset.u !== 'me' && !k.peers[e.dataset.u] && e.remove());
  k.grid.dataset.n = k.grid.children.length;
}

// Incoming calls
let box = null, want = '';
// The call screen of the Android app accepted this call.
export const acceptCall = id => { want = id; if (box?.id === id) box.yes(); setTimeout(() => { if (want === id) { want = ''; toast(t('ended')); } }, 30000); };
document.addEventListener('visibilitychange', () => { if (N && !document.hidden && box) ring('in'); });
export function watchCalls(notify) {
  on('calls', () => {
    const now = Date.now(), r = S.calls.find(x => x.state === 'ringing' && x.from !== S.me && now - ms(x.at) < 50000);
    S.calls.filter(x => x.state === 'ringing' && now - ms(x.at) >= 50000).forEach(x => updateDoc(D('users', S.me, 'calls', x.id), { state: 'missed' }).catch(() => {}));
    if (box && box.id !== r?.id) { box.el.remove(); clearTimeout(box.t); box = null; stopRing(); }
    if (!r || box || cur?.id === r.id) return;
    const end = async state => { box?.el.remove(); clearTimeout(box?.t); box = null; stopRing(); if (state) { updateDoc(D('users', S.me, 'calls', r.id), { state }); if (S.chats[r.chat]?.type === 'dm') updateDoc(D('calls', r.id), { ended: true }).catch(() => {}); } };
    if (want === r.id) { want = ''; return joinCall(r); }
    if (cur) return updateDoc(D('users', S.me, 'calls', r.id), { state: 'missed' });
    const g = S.chats[r.chat], el = h('div.incoming', { role: 'alertdialog', 'aria-label': t('inCall') }, avatar(user(r.from), 'xl'), h('h2', null, user(r.from).name), g?.type === 'group' && h('p', null, g.name), h('p', null, t('inCall') + ' · ' + t(r.video ? 'video' : 'call')),
      h('div.row', null, ib('phone', t('decline'), () => end('declined'), 'red'), ib(r.video ? 'video' : 'phone', t('accept'), () => box.yes(), 'green')));
    box = { id: r.id, el, yes: async () => { want = ''; await end(); joinCall(r); }, t: setTimeout(() => end('missed'), 48000) }; document.body.append(el); if (!(N && document.hidden)) ring('in');
    notify(user(r.from).name, t('inCall'), 'call');
  });
}
