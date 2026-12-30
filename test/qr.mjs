// Writes public/qr.svg with the installer address.
import q from 'qrcode-generator'; import { writeFileSync } from 'fs';
const c = q(0, 'M'); c.addData('https://admin-home-pc.tail1934ef.ts.net:10000/OtbasyChat/install.html'); c.make(); const n = c.getModuleCount(); let d = ''; for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (c.isDark(y, x)) d += `M${x + 4} ${y + 4}h1v1h-1z`;
writeFileSync('public/qr.svg', `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n + 8} ${n + 8}" width="240" height="240" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="#fff"/><path d="${d}"/></svg>`);
