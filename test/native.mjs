// Test with the Firebase emulators. Run: npm test
import { chromium } from 'playwright-core'; import http from 'http'; import { readFile } from 'fs/promises'; import { mkdirSync } from 'fs'; import assert from 'assert';
const SH = process.env.SHOTS; if (SH) mkdirSync(SH, { recursive: true });
const TY = { html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json', svg: 'image/svg+xml', png: 'image/png' };
const cfg = `window.OTBASY_CONFIG={ownerPhone:'77081241853',emulator:true,firebase:{apiKey:'x',projectId:'demo-otbasy',appId:'1:1:web:1'},push:'http://localhost:5555/push'}`;
const srv = http.createServer(async (q, r) => { const f = q.url.split('?')[0].slice(1) || 'index.html'; if (f === 'push') { let b = ''; for await (const c of q) b += c; if (b) pings.push(JSON.parse(b)); r.end('{}'); return; } try { const d = f === 'config.js' ? cfg : await readFile('public/' + f); r.setHeader('content-type', TY[f.split('.').pop()] || 'text/plain'); r.end(d); } catch { r.statusCode = 404; r.end(); } }).listen(5555);
const br = await chromium.launch({ executablePath: process.env.CHROME, args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--autoplay-policy=no-user-gesture-required', '--disable-features=WebRtcHideLocalIpsWithMdns'] });
const errs = [], pings = []; let step = 0; const ok = s => console.log(`ok ${++step} ${s}`);
async function phone(name, lang = 'ru') {
  const c = await br.newContext({ viewport: { width: 390, height: 800 }, hasTouch: true, isMobile: true, reducedMotion: 'reduce', bypassCSP: true, permissions: ['geolocation', 'notifications', 'camera', 'microphone', 'clipboard-read', 'clipboard-write'], geolocation: { latitude: 43.238949, longitude: 76.889709 } });
  await c.addInitScript(l => { if (!localStorage.lang) localStorage.lang = l; window.__open = []; window.open = u => { window.__open.push(u); }; }, lang);
  const p = await c.newPage(); p.setDefaultTimeout(12000); p.name = name; p.on('pageerror', e => errs.push(name + ': ' + e.message)); p.on('console', m => /warning|error/.test(m.type()) && errs.push(name + ' console: ' + m.text().slice(0, 300))); await p.goto('http://localhost:5555/index.html'); return p;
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
  await A.click('summary'); await A.fill('[name=key]', 'WRONG'); await A.locator('details .btn').click(); await text(A, 'Ключ неверный'); ok('wrong owner key is refused');
  await A.fill('[name=key]', 'TESTKEY'); await A.locator('details .btn').click(); await A.waitForSelector('nav'); await A.waitForSelector('.item:has-text("Отбасы")'); ok('owner activation, family group');

  B = await phone('B', 'kk'); await reg(B, 'Айгүл', '8 701 111 22 33'); await shot(B, 'code');
  // A user without a session has no access.
  let code = await activate(B); const wo = await B.evaluate(() => __open[0]); assert(wo.startsWith('https://wa.me/77081241853?text=')); ok('activation request opens WhatsApp of the developer');
  const bad = code === '000000' ? '111111' : '000000'; await B.fill('.code', bad); await B.locator('form .btn.wide:not(.wa)').first().click(); await text(B, 'Қалған әрекет: 4'); ok('wrong code is refused');
  await B.fill('.code', code); await B.locator('form .btn.wide:not(.wa)').first().click(); await B.waitForSelector('nav'); await B.waitForSelector('.item:has-text("Отбасы")'); ok('correct code opens the chat, Kazakh language');

  // The Android app: a stand-in for the phone functions.
  await B.addInitScript(() => { window.__n = JSON.parse(localStorage.__n || '{}'); window.OtbasyNative = { sync: j => localStorage.__sync = j, clear() {}, token: () => setTimeout(() => window.__token('TOKEN1'), 50), launch: () => { const l = localStorage.__launch || '{}'; delete localStorage.__launch; return l; }, read: c => localStorage.__read = c, call: (o, v) => localStorage.__call = o + ' ' + v, status: () => '{"notif":true,"full":true,"battery":false}', allow: w => localStorage.__allow = w, share() {}, save: (n, m, d) => localStorage.__save = n + '|' + d.length }; });
  await B.reload(); await B.waitForSelector('.item:has-text("Отбасы")');
  await B.waitForFunction(() => localStorage.__sync && JSON.parse(localStorage.__sync).chats.family?.k); const sy = JSON.parse(await B.evaluate(() => localStorage.__sync)); assert.equal(sy.lang, 'kk'); assert.equal(Object.keys(sy.users).length, 2); assert.equal(Buffer.from(sy.chats.family.k, 'base64').length, 32); ok('keys and names go to the Android app');
  await B.click('nav [data-t=settings]'); await B.click('.mi:has-text("Батарея")'); assert.equal(await B.evaluate(() => localStorage.__allow), 'battery'); ok('Android settings'); await B.click('nav [data-t=chats]');
  await A.click('.fab'); await A.click('.screen .item:has-text("Айгүл")'); await A.waitForSelector('.comp'); await say(A, 'Тест'); await B.waitForSelector('.item:has-text("Асхат")'); await A.click('[aria-label="Аудиозвонок"]'); await B.waitForSelector('.incoming');
  const id = await B.evaluate(() => __S.calls.find(c => c.state === 'ringing').id); await B.evaluate(i => { localStorage.__launch = JSON.stringify({ accept: i }); }, id); await B.reload();
  const up = p => p.waitForFunction(() => /^\d+:\d\d$/.test(document.querySelector('.ctop span')?.textContent)); await up(A); await up(B); assert.equal(await B.evaluate(() => localStorage.__call), 'true false'); ok('call accepted on the Android call screen starts after a cold start');
  await B.click('.cbar .red'); await A.waitForSelector('.call', { state: 'detached' }); assert.equal(await B.evaluate(() => localStorage.__call), 'false false'); ok('call end');
  const cid = await B.evaluate(() => Object.keys(__S.chats).find(x => x.startsWith('dm_'))); await B.evaluate(c => { localStorage.__launch = JSON.stringify({ open: c }); __launch(); }, cid); await B.waitForSelector('.m:has-text("Тест")'); await B.waitForFunction(c => localStorage.__read === c, cid); ok('tap on a notification opens the chat');
  assert(pings.some(p => p.t === 'msg' && p.ct && p.cid === cid)); assert(pings.some(p => p.t === 'call' && p.id === id)); assert(!pings.some(p => p.t === 'end')); ok('push requests');
  console.log('PASS', step);
} catch (e) { console.log('FAIL after', step, e.message.slice(0, 900)); for (const p of [A, B, C2]) if (p && SH) await p.screenshot({ path: `${SH}/fail-${p.name}.png` }).catch(() => {}); process.exitCode = 1; }
console.log([...new Set(errs)].slice(0, 25).join('\n')); await br.close(); srv.close();
