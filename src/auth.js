import * as F from './fb.js';
import * as C from './crypto.js';
import { t, lang, setLang } from './i18n.js';
import { h, kv, toast, dur, ms, $ } from './util.js';
const { db, doc, setDoc, getDoc, getDocFromServer, onSnapshot, serverTimestamp, deleteDoc, updateDoc } = F;
const D = (...p) => doc(db, ...p);
export const OWNER = F.cfg.ownerPhone || '77081241853';
export const wa = (phone, text) => `https://wa.me/${phone}?text=${encodeURIComponent(text)}`;
export const digits = s => { let d = s.replace(/\D/g, ''); if (d.length === 11 && d[0] === '8') d = '7' + d.slice(1); if (d.length === 10) d = '7' + d; return d; };
export const device = () => { const u = navigator.userAgent; return (/Android/.test(u) ? 'Android' : /iPhone|iPad/.test(u) ? 'iPhone' : /Windows/.test(u) ? 'Windows' : /Mac/.test(u) ? 'Mac' : 'Linux') + ' · ' + (/Edg/.test(u) ? 'Edge' : /SamsungBrowser/.test(u) ? 'Samsung' : /Firefox/.test(u) ? 'Firefox' : /Chrome|CriOS/.test(u) ? 'Chrome' : 'Safari'); };
export const sidOf = u => u.sid;
const root = () => $('#gate');
export const langSwitch = redraw => h('div.langs', null, [['kk', 'Қазақша'], ['ru', 'Русский']].map(([k, n]) => h('button' + (lang === k ? '.on' : ''), { type: 'button', onclick: () => { setLang(k); redraw(); } }, n)));
const shell = (redraw, ...k) => { document.body.classList.add('gated'); root().replaceChildren(h('div.gate', null, langSwitch(redraw), h('img.logo', { src: 'icon.svg', alt: '' }), h('h1', null, t('app')), k)); };

export function noConfig() { shell(noConfig, h('p.lead', null, t('noCfg')), h('p.muted', null, t('noCfgH'))); }

// Участник прежнего чата вошёл раньше, чем его чат перенесли на сервер.
function notMoved(user, vk, phone) {
  let tm; const go = () => { clearInterval(tm); location.reload(); }, see = () => F.api('ready').then(r => r.ready && go(), () => {});
  const draw = () => shell(draw, h('div.card.nm', null, h('h2', null, t('nmH')), h('p', null, t('nm1')), h('p', null, t('nm2')), h('p', null, t('nm3')), h('button.btn.wide', { type: 'button', onclick: see }, t('next'))),
    h('button.link', { type: 'button', onclick: async () => { if (!confirm(t('nmQ'))) return; clearInterval(tm); try { await F.api('fresh'); await profile(user, vk, '+' + phone, phone); go(); } catch (x) { toast(t('err', x.code)); } } }, t('nmNo')),
    h('button.link', { type: 'button', onclick: async () => { await F.signOut(); go(); } }, t('logout'))); draw(); tm = setInterval(see, 5000);
}
export const waitMove = (user, vk) => notMoved(user, vk, user.phone);

async function profile(user, vk, name, phone) {
  const id = await C.newIdentity(vk), b = F.writeBatch(db);
  b.set(D('vault', user.uid), id.vault);
  b.set(D('users', user.uid), { name, phone, pub: id.pub, approved: false, about: '', at: serverTimestamp() });
  await b.commit();
}

export function loginForm(mode = 'register', keep = {}) {
  const v = n => $(`[name=${n}]`, root())?.value ?? keep[n] ?? '';
  const redraw = m => loginForm(m || mode, { name: v('name'), phone: v('phone'), pass: v('pass') });
  const err = h('p.err', { role: 'alert' }), btn = h('button.btn.wide', null, t('next'));
  const f = h('form.card', { onsubmit: async e => {
    e.preventDefault(); err.textContent = '';
    const phone = digits(v('phone')), pass = v('pass'), name = v('name').trim();
    if (mode === 'register' && !name) return err.textContent = t('badName');
    if (phone.length < 10 || phone.length > 15) return err.textContent = t('badPhone');
    if (pass.length < 8) return err.textContent = t('badPass');
    btn.disabled = true; btn.textContent = t('wait');
    try {
      const [ap, vk] = await Promise.all([C.authPass(pass, phone), C.vaultKey(pass, phone)]);
      loginForm.busy = true;
      if (mode === 'register') {
        const { user } = await F.signUp(phone, ap, device());
        await kv.set('vk:' + user.uid, vk);
        await profile(user, vk, name, phone);
        loginForm.busy = false; loginForm.done(user);
      } else {
        const { user } = await F.signIn(phone, ap, device());
        await kv.set('vk:' + user.uid, vk);
        if (!user.ready) { loginForm.busy = false; return notMoved(user, vk, phone); }
        // A lost connection during registration can leave an account with no profile.
        if (!(await getDocFromServer(D('users', user.uid))).exists()) await profile(user, vk, '+' + phone, phone);
        loginForm.busy = false; loginForm.done(user);
      }
    } catch (x) {
      loginForm.busy = false; console.warn(x.code || x);
      err.textContent = /email-already/.test(x.code) ? t('exists') : /credential|user-not-found|wrong-password/.test(x.code) ? t('badLogin') : /network/.test(x.code) ? t('net') : t('err', x.code || x.message);
      btn.disabled = false; btn.textContent = t('next');
    }
  } },
    h('div.tabs2', { role: 'tablist' }, ['register', 'signin'].map(m => h('button' + (m === mode ? '.on' : ''), { type: 'button', role: 'tab', 'aria-selected': String(m === mode), onclick: () => redraw(m) }, t(m)))),
    mode === 'register' && h('label', null, t('name'), h('input', { name: 'name', autocomplete: 'name', maxLength: 60, value: keep.name || '' })),
    h('label', null, t('phone'), h('input', { name: 'phone', type: 'tel', autocomplete: 'tel', placeholder: '+7 7__ ___ __ __', value: keep.phone || '' })),
    h('label', null, t('password'), h('input', { name: 'pass', type: 'password', autocomplete: mode === 'register' ? 'new-password' : 'current-password', value: keep.pass || '' })),
    mode === 'register' && h('p.muted', null, t('passHint')), err, btn);
  shell(() => redraw(), h('p.lead', null, t('tagline')), f);
}

// Step 2: the code from the developer. The rules on the server check the code, 5 minutes and 5 tries.
export async function codeStep(user, sid, done) {
  const me = (await getDoc(D('users', user.uid))).data() || {}, isDev = me.phone === OWNER;
  let req = null, tick, off, dead = '';
  const draw = () => {
    clearInterval(tick);
    const err = h('p.err', { role: 'alert' }), timer = h('p.lead'), inp = h('input.code', { inputMode: 'numeric', autocomplete: 'one-time-code', maxLength: 6, placeholder: '••••••', 'aria-label': t('step2') });
    const ok = h('button.btn.wide', null, t('confirm')), again = h('button.btn.wide.flat', { type: 'button', onclick: () => ask(true) }, t('again'));
    const upd = () => {
      if (req?.status === 'issued') { const s = 300 - (Date.now() - ms(req.issuedAt)) / 1000; timer.textContent = s > 0 ? t('issued', dur(s)) : t('expired'); const no = s <= 0 || dead === req.codeId; again.hidden = !no; ok.disabled = no; }
      else { timer.textContent = req ? t('waiting') : ''; again.hidden = true; ok.disabled = true; }
    };
    const ask = async renew => {
      window.open(wa(OWNER, t('waReq', me.name, me.phone, device())), '_blank', 'noopener');
      if (!req) await setDoc(D('requests', sid), { uid: user.uid, name: me.name, phone: me.phone, device: device(), status: 'pending', at: serverTimestamp() }).catch(e => err.textContent = t('err', e.code));
      else if (renew || req.status !== 'issued') await updateDoc(D('requests', sid), { status: 'pending', at: serverTimestamp() }).catch(e => err.textContent = t('err', e.code));
    };
    const form = h('form.card', { onsubmit: async e => {
      e.preventDefault(); err.textContent = ''; const guess = inp.value.replace(/\D/g, ''); if (guess.length !== 6) return;
      ok.disabled = true; const a = D('attempts', sid), old = (await getDocFromServer(a).catch(() => null))?.data(), n = old?.codeId === req.codeId ? old.n + 1 : 1;
      if (n > 5) { dead = req.codeId; err.textContent = t('noTries'); again.hidden = false; return; }
      try { await setDoc(a, { codeId: req.codeId, n, guess }); } catch (x) { err.textContent = t('err', x.code); ok.disabled = false; return; }
      try { await setDoc(D('sessions', sid), { uid: user.uid, device: device(), at: serverTimestamp() }); finish(); }
      catch { if (n >= 5) dead = req.codeId; err.textContent = n >= 5 ? t('noTries') : t('badCode', 5 - n); again.hidden = n < 5; ok.disabled = n >= 5; inp.value = ''; inp.focus(); }
    } }, h('h2', null, t('step2')), h('p', null, t('step2a')), h('button.btn.wide.wa', { type: 'button', onclick: () => ask() }, t('askWa')), h('p', null, t('step2b')), h('p', null, t('step2c')), timer, inp, err, ok, again);
    const key = isDev && h('details.card', null, h('summary', null, t('ownerKeyH')), h('form', { onsubmit: async e => {
      e.preventDefault(); const kerr = $('.err', e.target); kerr.textContent = '';
      try {
        await F.api('claim', { code: e.target.key.value, device: device() }); finish();
      } catch (x) { console.warn(x.code); kerr.textContent = t('badKey'); }
    } }, h('p.muted', null, t('ownerHow')), h('label', null, t('ownerKey'), h('input', { name: 'key', autocomplete: 'off', inputMode: 'numeric' })), h('p.err'), h('button.btn.wide', null, t('confirm'))));
    const pass = user.was && h('form.card.pass', { onsubmit: async e => { e.preventDefault(); const perr = $('.err', e.target); perr.textContent = ''; try { await F.api('pass', { code: e.target.pcode.value, device: device() }); finish(); } catch (x) { perr.textContent = /network/.test(x.code) ? t('net') : t('badKey'); } } }, h('h2', null, t('passH')), h('p', null, t('passT')), h('p.muted', null, t('passS')), h('input.code', { name: 'pcode', inputMode: 'numeric', maxLength: 6, placeholder: '••••••', autocomplete: 'off', 'aria-label': t('passH') }), h('p.err'), h('button.btn.wide', null, t('confirm')));
    shell(draw, pass, form, key, h('button.link', { onclick: async () => { stop(); await deleteDoc(D('requests', sid)).catch(() => {}); await F.signOut(); location.reload(); } }, t('logout')));
    upd(); tick = setInterval(upd, 1000);
  };
  const stop = () => { clearInterval(tick); off?.(); }, finish = () => { stop(); deleteDoc(D('requests', sid)).catch(() => {}); done(); };
  off = onSnapshot(D('requests', sid), s => { const n = s.data({ serverTimestamps: 'estimate' }) || null, ch = n?.status !== req?.status || n?.codeId !== req?.codeId; req = n; if (ch) draw(); }, () => {});
  draw();
}
