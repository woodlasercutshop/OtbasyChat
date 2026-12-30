// Переезд на домашний сервер. Пока сервер закрыт, этот файл ничего не показывает и ничего не отправляет.
// Сервер получает временный пропуск участника и сам читает из облака то, что видит участник. Тексты остаются зашифрованными.
import * as F from './fb.js';
import { t } from './i18n.js';
import { h, sheet, toast } from './util.js';
import { N } from './push.js';
const HOME = F.cfg.home; export const M = { st: '' }; let draw = () => {}, busy = 0, seen = 0;
const ask = async (p, body) => { const r = await fetch(HOME + p, { method: body ? 'POST' : 'GET', cache: 'no-store', credentials: 'omit', signal: AbortSignal.timeout(body ? 600000 : 60000), ...(body ? { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {}) }), j = await r.json(); if (!r.ok) throw Object.assign(new Error(j.err), { code: j.err }); return j; };
const tok = () => F.auth.currentUser.getIdToken();
async function look() {
  if (busy || document.hidden || Date.now() - seen < 60000) return; busy = 1; seen = Date.now();
  try {
    const s = await ask('api/state'); if (!s.open) { M.st = ''; return; }
    if (M.st !== 'done') { M.st = 'copy'; draw(); } M.live = s.live; await ask('api/move', { token: await tok() }); M.st = 'done';
    if (s.live && !localStorage.movedSeen) { localStorage.movedSeen = 1; moveSheet(); }
  } catch (e) { if (M.st === 'copy') M.st = e.code ? 'fail' : ''; console.info('move', e.code || e.name); } finally { busy = 0; draw(); }
}
export function startMove(redraw) { if (!HOME) return; draw = redraw; look(); setInterval(look, 300000); document.addEventListener('visibilitychange', look); }
export const moveBanner = () => M.st && h('button.banner', { type: 'button', onclick: () => M.st === 'fail' ? (seen = 0, look()) : M.st === 'done' && moveSheet() }, t({ copy: 'mvCopy', done: 'mvDone', fail: 'mvFail' }[M.st]));
export function moveSheet() {
  const out = h('div', { 'aria-live': 'polite' }), url = HOME + 'install.html'; let iv;
  const btn = h('button.btn.wide.flat', { type: 'button', style: 'margin-top:8px', onclick: async () => {
    btn.disabled = true; clearInterval(iv);
    try { const c = await ask('api/move/code', { token: await tok() }), end = Date.now() + c.sec * 1000, left = h('p.muted'), see = () => { const s = Math.round((end - Date.now()) / 1000); left.textContent = s > 0 ? t('issued', `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`) : t('expired'); if (s <= 0) clearInterval(iv); }; out.replaceChildren(h('div.bigcode', null, c.code), left); see(); iv = setInterval(see, 1000); }
    catch (e) { toast(e.code ? t('err', e.code) : t('net')); } btn.disabled = false;
  } }, t('mvCode'));
  sheet(t('mvT'), [h('ol.steps', null, h('li', null, t('mv1')), h('li', null, t('mv2')), h('li', null, t('mv3')), h('li', null, t('mv4'))),
    h('button.btn.wide', { type: 'button', onclick: () => N?.out ? N.out(url) : window.open(url, '_blank', 'noopener') }, t('mvOpen')), btn, out, h('p.muted', null, t('mvOld'))], () => clearInterval(iv));
}
