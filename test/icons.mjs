import { chromium } from 'playwright-core'; import { readFileSync, writeFileSync } from 'fs';
const svg = readFileSync('public/icon.svg', 'utf8'), b = await chromium.launch({ executablePath: process.env.CHROME, args: ['--no-sandbox', '--headless=shell'] }), p = await b.newPage();
for (const [n, s, m] of [['icon-192', 192, 0], ['icon-512', 512, 0], ['maskable-512', 512, 1]]) { await p.setViewportSize({ width: s, height: s }); await p.setContent(`<body style="margin:0;background:${m ? '#d9480f' : 'transparent'}">${svg.replace('<svg', `<svg width="${s}" height="${s}" style="display:block;${m ? 'transform:scale(.82)' : ''}"`)}`); writeFileSync(`public/${n}.png`, await p.screenshot({ omitBackground: !m })); }
// Передний слой значка Android: без фона, с полями.
await p.setViewportSize({ width: 432, height: 432 }); await p.setContent(`<body style="margin:0">${svg.replace(/<rect[^>]*>/, '').replace('<svg', '<svg width="432" height="432" style="display:block;transform:scale(.7)"')}`); writeFileSync('android/app/src/main/res/drawable-nodpi/ic_fg.png', await p.screenshot({ omitBackground: true }));
await b.close();
