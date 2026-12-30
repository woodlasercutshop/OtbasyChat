// Проверка чата с настоящим сервером и учебной базой: npm test
import { chromium } from 'playwright-core'; import { mkdirSync } from 'fs'; import assert from 'assert';
const SH = process.env.SHOTS; if (SH) mkdirSync(SH, { recursive: true });
import { spawn, execSync } from 'child_process'; import { rmSync, writeFileSync } from 'fs'; import crypto from 'crypto';
const PG = process.env.PGTMP || '/tmp/otb-pg', psql = q => execSync(`psql -h ${PG} -p 5499 -U shop_otbasy -XqAt shop_otbasy`, { input: q }).toString().trim(), URL0 = 'http://localhost:5555/OtbasyChat/';
rmSync('/tmp/otb-files', { recursive: true, force: true }); writeFileSync('home/www/config.js', "window.OTBASY_CONFIG={ownerPhone:'77081241853',test:true};");
const srv = spawn('node', ['home/server.mjs'], { stdio: 'inherit', env: { ...process.env, PORT: '5555', SHOP_PGHOST: PG, SHOP_PGPORT: '5499', SHOP_DB: 'shop_otbasy', SHOP_FILES: '/tmp/otb-files', SHOP_WWW: 'home/www', SHOP_BASE: 'http://localhost:5555/OtbasyChat', OLD_AUTH: 'http://127.0.0.1:1', OLD_FIRESTORE: 'http://127.0.0.1:1' } }); await new Promise(r => setTimeout(r, 1500));
psql(`insert into home.kv values('mode','live') on conflict (key) do update set value='live'; insert into home.kv values ('owner_code', '${crypto.createHash('sha256').update('owner12345678').digest('hex')}|${Date.now() + 9e5}') on conflict (key) do update set value=excluded.value`);
const br = await chromium.launch({ executablePath: process.env.CHROME, args: [...(process.env.CHROME_ARGS || '').split(' ').filter(Boolean), '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--autoplay-policy=no-user-gesture-required', '--disable-features=WebRtcHideLocalIpsWithMdns'] });
const errs = []; let step = 0; const ok = s => console.log(`ok ${++step} ${s}`);
async function phone(name, lang = 'ru') {
  const c = await br.newContext({ viewport: { width: 390, height: 800 }, hasTouch: true, isMobile: true, reducedMotion: 'reduce', bypassCSP: true, permissions: ['geolocation', 'notifications', 'camera', 'microphone', 'clipboard-read', 'clipboard-write'], geolocation: { latitude: 43.238949, longitude: 76.889709 } });
  await c.addInitScript(l => { if (!localStorage['otb.lang']) localStorage['otb.lang'] = l; window.__open = []; window.open = u => { window.__open.push(u); }; }, lang);
  const p = await c.newPage(); p.setDefaultTimeout(12000); p.name = name; p.on('pageerror', e => errs.push(name + ': ' + e.message)); p.on('console', m => /warning|error/.test(m.type()) && errs.push(name + ' console: ' + m.text().slice(0, 300))); await p.goto(URL0); return p;
}
const shot = (p, n) => SH && p.screenshot({ path: `${SH}/${n}.png` });
async function reg(p, n, ph, pw = 'password1') { await p.fill('[name=name]', n); await p.fill('[name=phone]', ph); await p.fill('[name=pass]', pw); await p.click('.card .btn.wide'); await p.waitForSelector('.code'); }
const text = (p, s) => p.waitForSelector(`text=${s}`);
const say = async (p, s) => { await p.fill('.comp textarea', s); await p.click('.comp .main:not([hidden])'); };
const long = async (p, s) => { await p.locator(`.m:has-text("${s}") .bub`).last().click({ button: 'right' }); await p.waitForSelector('.sheet'); };
const first = async (p, s) => { await p.locator(`.m:has-text("${s}") .bub`).first().click({ button: 'right' }); await p.waitForSelector('.sheet'); };
const mi = (p, s) => p.locator(`.mi:has-text("${s}")`).first().click();
const bk = async p => { await p.locator('.screen').last().locator('.bar .ib').first().click(); await p.waitForTimeout(150); };
async function activate(p, id) {
  await p.click('.wa'); await A.waitForSelector('.banner'); await A.click('.banner'); await A.locator('.rq2').first().waitFor(); await A.click('.rq2 .btn >> nth=0'); await A.waitForSelector('.bigcode');
  const code = await A.textContent('.bigcode'); await bk(A); await p.waitForSelector('text=/Осталось|қалды/'); return code;
}
let A, B, C2;
try {
  A = await phone('A'); await shot(A, 'login'); await reg(A, 'Асхат', '+7 708 124 18 53');
  await A.click('summary'); await A.fill('[name=key]', '11111111'); await A.locator('details .btn').click(); await text(A, 'Код неверный'); ok('wrong owner key is refused');
  await A.fill('[name=key]', '12345678'); await A.locator('details .btn').click(); await A.waitForSelector('nav'); await A.waitForSelector('.item:has-text("Отбасы")'); ok('owner activation, family group');

  B = await phone('B', 'kk'); await reg(B, 'Айгүл', '8 701 111 22 33'); await shot(B, 'code');
  // A user without a session has no access.
  let code = await activate(B); const wo = await B.evaluate(() => __open[0]); assert(wo.startsWith('https://wa.me/77081241853?text=')); ok('activation request opens WhatsApp of the developer');
  const bad = code === '000000' ? '111111' : '000000'; await B.fill('.code', bad); await B.locator('form .btn.wide:not(.wa)').first().click(); await text(B, 'Қалған әрекет: 4'); ok('wrong code is refused');
  await B.fill('.code', code); await B.locator('form .btn.wide:not(.wa)').first().click(); await B.waitForSelector('nav'); await B.waitForSelector('.item:has-text("Отбасы")'); ok('correct code opens the chat, Kazakh language');

  C2 = await phone('C'); await reg(C2, 'Данияр', '+7 702 333 44 55'); code = await activate(C2); const wrong = code === '000000' ? '111111' : '000000';
  for (let i = 0; i < 5; i++) { await C2.fill('.code', wrong); await C2.locator('form .btn.wide:not(.wa)').first().click(); await text(C2, i < 4 ? 'попыток: ' + (4 - i) : 'Попыток больше нет'); }
  await C2.locator('text=Запросить новый код').click(); await A.waitForSelector('.banner'); await A.click('.banner'); await A.click('.rq2 .btn >> nth=0'); await A.waitForSelector('.bigcode'); code = await A.textContent('.bigcode'); await bk(A); await C2.waitForSelector('text=Осталось 4'); await C2.fill('.code', code); await C2.locator('form .btn.wide:not(.wa)').first().click(); await C2.waitForSelector('nav'); ok('5 wrong tries block the code, a new code works');

  for (const p of [A, B, C2]) { await p.click('.item:has-text("Отбасы")'); await p.waitForSelector('.comp'); }
  await say(A, 'Сәлем, *отбасы*!'); await B.waitForSelector('.m:has-text("Сәлем") b:text("отбасы")'); await C2.waitForSelector('.m:has-text("Сәлем")'); await A.waitForSelector('.mine .rd'); ok('group message, format, read ticks');
  await B.fill('.comp textarea', 'Я'); await B.locator('.comp textarea').press('End'); await text(A, 'Айгүл печатает'); ok('typing');
  await long(B, 'Сәлем'); await mi(B, 'Жауап беру'); await say(B, 'Жауап'); await A.waitForSelector('.m .rq'); ok('reply');
  await long(A, 'Жауап'); await A.click('.reacts button >> nth=1'); await B.waitForSelector('.rc:has-text("❤️")'); ok('reaction');
  await say(A, 'Ошибка в слове'); await long(A, 'Ошибка в слове'); await mi(A, 'Изменить'); await say(A, 'Слово исправлено'); await B.waitForSelector('.m:has-text("Слово исправлено"):has-text("өзгертілді")'); ok('edit');
  await long(A, 'Слово исправлено'); await mi(A, 'Удалить у всех'); await B.waitForSelector('.m:has-text("Хабарлама жойылды")'); ok('delete for all');

  const png = await A.screenshot(); let fc = A.waitForEvent('filechooser'); await A.click('[aria-label="Вложение"]'); await A.click('.att button >> nth=0'); await (await fc).setFiles([{ name: 'a.png', mimeType: 'image/png', buffer: png }]); await A.fill('.sheet input', 'Наше фото'); await A.click('.sheet .btn'); await B.waitForSelector('.pic img[src^=blob]'); ok('encrypted photo');
  const big = Buffer.alloc(2500000, 7); fc = A.waitForEvent('filechooser'); await A.click('[aria-label="Вложение"]'); await A.click('.att button >> nth=3'); await (await fc).setFiles([{ name: 'док.pdf', mimeType: 'application/pdf', buffer: big }]); await B.waitForSelector('.fl:has-text("док.pdf")'); const dl = B.waitForEvent('download'); await B.click('.fl:has-text("док.pdf")'); const { readFileSync } = await import('fs'); assert(readFileSync(await (await dl).path()).equals(big)); ok('2.5 MB file is equal after download');
  fc = A.waitForEvent('filechooser'); await A.click('.cbox [aria-label="Камера"]'); await (await fc).setFiles([{ name: 'a.png', mimeType: 'image/png', buffer: png }]); await A.click('.sheet input[type=checkbox]'); await A.click('.sheet .btn'); await B.click('.once'); await B.waitForSelector('.viewer img'); await B.click('.viewer .ib'); await B.waitForSelector('.once:disabled'); ok('one-time photo');
  await A.click('.comp > [aria-label="Голосовое сообщение"]'); await A.waitForTimeout(1600); await A.click('.recbar .main'); await B.waitForSelector('.vo'); await B.click('.vo .ib'); await B.waitForSelector('.wv .on'); ok('voice message plays');
  await A.click('[aria-label="Вложение"]'); await A.click('.att button >> nth=6'); await A.fill('.sheet input >> nth=0', 'Қайда барамыз?'); await A.fill('.sheet input >> nth=1', 'Тау'); await A.fill('.sheet input >> nth=2', 'Көл'); await A.click('.sheet .btn'); await B.click('.poll button:has-text("Тау")'); await text(A, 'Голосов: 1'); ok('poll');
  await A.click('[aria-label="Вложение"]'); await A.click('.att button >> nth=4'); await B.waitForSelector('a.fl[href*="43.238949"]'); ok('location');
  await A.click('.cbox .ib >> nth=0'); await A.click('.sheet .tabs2 button >> nth=1'); await A.click('.emo button >> nth=3'); await B.waitForSelector('.stk'); ok('sticker');
  await first(A, 'Сәлем'); await mi(A, 'Закрепить'); await B.waitForSelector('.pinbar:has-text("Сәлем")'); ok('pin'); await first(A, 'Сәлем'); await mi(A, 'В избранное'); await A.waitForSelector('.meta:has-text("★")'); ok('star');
  await shot(A, 'group'); await shot(B, 'group-kk');

  // Direct chat, disappearing messages, unread.
  await bk(B); await bk(A); await A.click('.fab'); await A.click('.item:has-text("Айгүл")'); await A.waitForSelector('.comp'); await say(A, 'Личное письмо'); await B.waitForSelector('.item:has-text("Асхат") .badge'); ok('direct chat, unread badge');
  await A.click('.who'); await mi(A, 'Исчезающие'); await A.locator('.mi:has-text("24 часа")').last().click(); await B.click('.item:has-text("Асхат")'); await B.waitForSelector('.msgs:has-text("24 сағат")'); await bk(A); await say(A, 'Исчезнет'); await B.waitForSelector('.m:has-text("⏱")'); ok('disappearing messages');
  await long(B, 'Личное письмо'); await mi(B, 'Қайта жіберу'); await B.locator('.sheet label:has-text("Отбасы") input').check(); await B.click('.sheet .btn'); await C2.waitForSelector('.m:has-text("Личное письмо"):has-text("Переслано")'); ok('forward');
  await A.click('.who'); await mi(A, 'Код безопасности'); const s1 = await A.textContent('.safety'); await A.mouse.click(195, 20); await B.click('.who'); await mi(B, 'Қауіпсіздік коды'); assert.equal(s1, await B.textContent('.safety')); await B.mouse.click(195, 20); ok('safety code is equal'); await A.waitForTimeout(300); await bk(A); await bk(B);

  // Calls
  await A.click('[aria-label="Видеозвонок"]'); await B.waitForSelector('.incoming'); await shot(B, 'incoming'); await B.click('.incoming .green');
  const up = p => p.waitForFunction(() => /^\d+:\d\d$/.test(document.querySelector('.ctop span')?.textContent) && [...document.querySelectorAll('.tile:not([data-u=me]) video')].some(v => v.videoWidth > 0 && v.currentTime > 0)); await up(A); await up(B); await A.waitForTimeout(800); await shot(A, 'call'); await A.click('.cbar .red'); await B.waitForSelector('.call', { state: 'detached' }); ok('video call connects and ends');
  await A.waitForTimeout(400); await A.click('[aria-label="Аудиозвонок"]'); await B.waitForSelector('.incoming'); await B.click('.incoming .red'); await A.waitForSelector('.call', { state: 'detached' }); ok('declined call ends');
  await bk(A); await bk(B); await A.click('.item:has-text("Отбасы")'); await A.click('[aria-label="Аудиозвонок"]'); for (const p of [B, C2]) { await p.waitForSelector('.incoming'); await p.click('.incoming .green'); } for (const p of [A, B, C2]) await p.waitForFunction(() => document.querySelectorAll('.tile:not([data-u=me])').length === 2 && /^\d+:\d\d$/.test(document.querySelector('.ctop span').textContent)); ok('group call with 3 people'); for (const p of [A, B]) await p.click('.cbar .red'); await C2.waitForSelector('.call', { state: 'detached' });
  await A.waitForTimeout(300); await bk(A); await bk(C2); await A.click('nav [data-t=calls]'); await A.waitForSelector('.item:has-text("Исходящий")'); await shot(A, 'calls'); ok('call list');

  // Status, group, settings
  await A.click('nav [data-t=status]'); await A.click('.fab'); await mi(A, 'Текст'); await A.fill('.sheet textarea', 'Жаңа жыл құтты болсын!'); await A.click('.sheet .btn:not(.flat)'); await B.click('nav [data-t=status]'); await B.click('.nw'); await B.waitForSelector('.sttext:has-text("құтты")'); await shot(B, 'status'); await A.click('.item:has-text("Мой статус")'); await A.waitForSelector('.views:has-text("1")'); await A.click('.story .ib >> nth=0'); await B.click('.story .ib >> nth=0'); ok('status and views');
  await A.click('nav [data-t=chats]'); await A.click('.fab'); await A.click('.item:has-text("Новая группа")'); for (const n of ['Айгүл', 'Данияр']) await A.locator(`.sheet label:has-text("${n}") input`).check(); await A.click('.sheet .btn'); await A.fill('.sheet input', 'Той'); await A.click('.sheet .btn:not(.flat)'); await A.waitForSelector('.comp'); await C2.waitForSelector('.item:has-text("Той")'); await C2.click('.item:has-text("Той")'); await C2.waitForSelector('.comp');
  await A.click('.who'); await A.click('.sw input'); await C2.waitForSelector('.comp', { state: 'hidden' }); ok('group for admins only'); await A.click('.item:has-text("Данияр")'); await mi(A, 'Удалить из группы'); await C2.waitForSelector('.item:has-text("Той")', { state: 'detached' }); ok('group member removal'); await shot(A, 'info'); await bk(A); await bk(A); await A.waitForTimeout(200); await shot(A, 'chats');
  await A.fill('.find', 'письмо'); await A.waitForSelector('.item:has-text("Личное письмо")'); ok('search'); await A.click('nav [data-t=settings]'); await shot(A, 'settings');

  // Second sign-in needs a second code. The first device stays active.
  const B2 = await phone('B2', 'kk'); await B2.click('.tabs2 button >> nth=1'); await B2.fill('[name=phone]', '87011112233'); await B2.fill('[name=pass]', 'badpassword'); await B2.click('.card .btn.wide'); await text(B2, 'құпиясөз қате'); await B2.fill('[name=pass]', 'password1'); await B2.click('.card .btn.wide'); await B2.waitForSelector('.code'); ok('new device needs a code'); await A.click('nav [data-t=chats]');
  code = await activate(B2); await B2.fill('.code', code); await B2.locator('form .btn.wide:not(.wa)').first().click(); await B2.click('.item:has-text("Отбасы")'); await B2.waitForSelector('.m:has-text("Сәлем")'); ok('new device reads old messages');
  await B2.evaluate(() => { const r = indexedDB.databases; }); await B2.reload(); await B2.waitForSelector('.item:has-text("Отбасы")'); ok('reload keeps the session');
  await A.click('nav [data-t=settings]'); await A.locator('.mi:has-text("Участники чата")').click(); await A.click('.screen .item:has-text("Данияр")'); await A.click('.sheet .red'); await C2.waitForSelector('[name=phone]'); ok('owner closes access');
  await C2.click('.tabs2 button >> nth=1'); await C2.fill('[name=phone]', '77023334455'); await C2.fill('[name=pass]', 'password1'); await C2.click('.card .btn.wide'); await C2.waitForSelector('.code'); ok('closed user cannot enter without a code');
  console.log('PASS', step);
} catch (e) { console.log('FAIL after', step, e.message.slice(0, 900)); for (const p of [A, B, C2]) if (p && SH) await p.screenshot({ path: `${SH}/fail-${p.name}.png` }).catch(() => {}); process.exitCode = 1; }
console.log([...new Set(errs)].slice(0, 25).join('\n')); await br.close(); srv.kill();
