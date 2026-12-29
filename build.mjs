import { build } from 'esbuild';
import { readFileSync, writeFileSync } from 'fs';
import { createHash } from 'crypto';
await build({ entryPoints: ['src/main.js'], bundle: true, minify: true, format: 'iife', target: ['chrome100', 'safari15.4', 'firefox110'], outfile: 'public/app.js', legalComments: 'none' });
await build({ entryPoints: ['src/install.js'], bundle: true, minify: true, format: 'iife', target: ['chrome100', 'safari15.4', 'firefox110'], outfile: 'public/install.js', legalComments: 'none' });
const files = ['app.js', 'install.js', 'style.css', 'index.html', 'install.html', 'config.js', 'protect.js', 'manifest.json'], h = createHash('sha256');
files.forEach(f => h.update(readFileSync('public/' + f)));
writeFileSync('public/sw.js', readFileSync('src/sw.js', 'utf8').replace('__V__', h.digest('hex').slice(0, 10)));
