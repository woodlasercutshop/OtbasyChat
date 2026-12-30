import qrcode from 'qrcode-generator';
import { lang, setLang } from './i18n.js';
import { h } from './util.js';
const L = {
  apk: ['Скачать для Android', 'Android үшін жүктеп алу'], apkT: ['Приложение Android (APK)', 'Android қолданбасы (APK)'], apkN: ['Сообщения и звонки сразу появляются поверх экрана. Приложение может быть закрыто.', 'Хабарламалар мен қоңыраулар бірден экран үстінде шығады. Қолданба жабық болуы мүмкін.'],
  apkS: [['Нажмите «Скачать для Android».', 'Откройте файл otbasy-chat.apk.', 'Разрешите установку из этого источника.', 'Нажмите «Установить».', 'Откройте приложение.', 'Разрешите уведомления.'], ['«Android үшін жүктеп алу» түймесін басыңыз.', 'otbasy-chat.apk файлын ашыңыз.', 'Осы көзден орнатуға рұқсат беріңіз.', '«Орнату» түймесін басыңыз.', 'Қолданбаны ашыңыз.', 'Хабарландыруларға рұқсат беріңіз.']], web: ['Версия для браузера', 'Браузерге арналған нұсқа'],
  lead: ['Личный чат вашей семьи', 'Отбасыңыздың жеке чаты'], btn: ['Установить', 'Орнату'], open: ['Открыть чат', 'Чатты ашу'], done: ['Приложение установлено. Откройте его с главного экрана.', 'Қолданба орнатылды. Оны басты экраннан ашыңыз.'],
  qr: ['Наведите камеру другого телефона на QR-код.', 'Басқа телефонның камерасын QR-кодқа бағыттаңыз.'], share: ['Отправить ссылку', 'Сілтемені жіберу'], how: ['Установка вручную', 'Қолмен орнату'],
  ios: [['Откройте эту страницу в Safari.', 'Нажмите «Поделиться».', 'Выберите «На экран „Домой“».', 'Нажмите «Добавить».'], ['Осы бетті Safari-де ашыңыз.', '«Бөлісу» түймесін басыңыз.', '«Басты экранға» дегенді таңдаңыз.', '«Қосу» түймесін басыңыз.']],
  and: [['Откройте эту страницу в Chrome.', 'Откройте меню «⋮».', 'Выберите «Установить приложение» или «Добавить на главный экран».', 'Нажмите «Установить».'], ['Осы бетті Chrome-да ашыңыз.', '«⋮» мәзірін ашыңыз.', '«Қолданбаны орнату» немесе «Басты экранға қосу» дегенді таңдаңыз.', '«Орнату» түймесін басыңыз.']],
};
let ev = null, ok = false; const url = new URL('install.html', document.baseURI).href, ios = /iPhone|iPad/.test(navigator.userAgent), T = k => L[k][lang === 'kk' ? 1 : 0];
function draw() {
  const q = qrcode(0, 'M'); q.addData(url); q.make(); const n = q.getModuleCount(); let d = ''; for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) d += `M${x + 4} ${y + 4}h1v1h-1z`;
  const box = h('div.qr'); box.innerHTML = `<svg viewBox="0 0 ${n + 8} ${n + 8}" role="img" aria-label="QR" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="#fff"/><path d="${d}" fill="#0b2b33"/></svg>`;
  const lb = (k, s) => h('button' + (lang === k ? '.on' : ''), { type: 'button', onclick: () => { setLang(k); draw(); } }, s);
  document.getElementById('inst').replaceChildren(...[h('div.langs', null, lb('kk', 'Қазақша'), lb('ru', 'Русский')), h('img.logo', { src: 'icon.svg', alt: '' }), h('h1', null, 'Отбасы чат'), h('p.lead', null, T('lead')),
    !ios && h('div.card', null, h('h2', null, T('apkT')), h('p', null, T('apkN')), h('a.btn.wide', { href: 'otbasy-chat.apk', download: 'otbasy-chat.apk' }, T('apk')), h('ol', null, T('apkS').map(s => h('li', null, s)))), !ios && h('h2', null, T('web')),
    ok ? h('p.okk', { role: 'status' }, T('done')) : ev ? h('button.btn.wide.flat', { id: 'go', onclick: async () => { ev.prompt(); const r = await ev.userChoice; ev = null; ok = r.outcome === 'accepted'; draw(); } }, T('btn')) : h('div.card', null, h('h2', null, T('how') + (ios ? ' · iPhone' : ' · Android')), h('ol', null, T(ios ? 'ios' : 'and').map(s => h('li', null, s)))),
    h('a.btn.wide.flat', { href: 'index.html' }, T('open')), h('div.card.qrc', null, box, h('p', null, T('qr')), h('a', { href: url, 'data-copy-ok': '' }, url.replace('https://', '')), navigator.share && h('button.btn.wide.flat', { onclick: () => navigator.share({ title: 'Отбасы чат', url }).catch(() => {}) }, T('share')))].filter(Boolean));
}
addEventListener('beforeinstallprompt', e => { e.preventDefault(); ev = e; draw(); }); addEventListener('appinstalled', () => { ok = true; draw(); });
document.documentElement.dataset.theme = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
navigator.serviceWorker?.register('sw.js'); draw();
