import { build } from 'esbuild';
import { readFileSync, writeFileSync, cpSync, rmSync, mkdirSync, existsSync, copyFileSync } from 'fs';
import { createHash } from 'crypto';
// home/ - готовые файлы для ноутбука: программа сервера, база и страницы.
const web = { bundle: true, minify: true, format: 'iife', target: ['chrome100', 'safari15.4', 'firefox110'], legalComments: 'none', charset: 'utf8' };
rmSync('home/www', { recursive: true, force: true }); mkdirSync('home/db', { recursive: true }); cpSync('public', 'home/www', { recursive: true });
await build({ ...web, entryPoints: ['src/main.js'], outfile: 'home/www/app.js' }); await build({ ...web, entryPoints: ['src/install.js'], outfile: 'home/www/install.js' });
const files = ['app.js', 'install.js', 'style.css', 'index.html', 'install.html', 'config.js', 'protect.js', 'manifest.json'], h = createHash('sha256');
files.forEach(f => h.update(readFileSync('home/www/' + f)));
writeFileSync('home/www/sw.js', readFileSync('src/sw.js', 'utf8').replace('__V__', h.digest('hex').slice(0, 10)));
copyFileSync('server/home/db.sql', 'home/db/010_chat.sql');
await build({ entryPoints: ['server/home/server.mjs'], bundle: true, platform: 'node', format: 'esm', target: 'node20', outfile: 'home/server.mjs', legalComments: 'none', charset: 'utf8', external: ['pg-native', 'bufferutil', 'utf-8-validate'], banner: { js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" } });
