import { chromium } from 'playwright-core'; import { readFileSync, writeFileSync } from 'fs';
const svg = readFileSync('public/icon.svg', 'utf8'), b = await chromium.launch({ executablePath: process.env.CHROME }), p = await b.newPage();
for (const [n, s, m] of [['icon-192', 192, 0], ['icon-512', 512, 0], ['maskable-512', 512, 1]]) { await p.setViewportSize({ width: s, height: s }); await p.setContent(`<body style="margin:0;background:${m ? '#0b7285' : 'transparent'}">${svg.replace('<svg', `<svg width="${s}" height="${s}" style="display:block;${m ? 'transform:scale(.82)' : ''}"`)}`); writeFileSync(`public/${n}.png`, await p.screenshot({ omitBackground: !m })); }
await b.close();
