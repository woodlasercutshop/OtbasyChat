// End-to-end encryption. The server stores only encrypted text and files.
const te = new TextEncoder(), td = new TextDecoder(), S = crypto.subtle;
export const b64 = b => { const u = new Uint8Array(b); let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(s); };
export const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
export const rnd = n => crypto.getRandomValues(new Uint8Array(n));
const EC = { name: 'ECDH', namedCurve: 'P-256' };

async function pbk(pass, salt) {
  const k = await S.importKey('raw', te.encode(pass), 'PBKDF2', false, ['deriveBits']);
  return S.deriveBits({ name: 'PBKDF2', salt: te.encode(salt), iterations: 310000, hash: 'SHA-256' }, k, 256);
}
// The sign-in password and the vault key are different values. The server never gets the vault key.
export const authPass = async (pass, phone) => b64(await pbk(pass, 'otbasy-auth:' + phone));
export const vaultKey = async (pass, phone) => S.importKey('raw', await pbk(pass, 'otbasy-vault:' + phone), 'AES-GCM', false, ['encrypt', 'decrypt']);
export const pinHash = async (pin, salt) => b64(await pbk(pin, 'otbasy-pin:' + salt));

const seal = async (key, data) => { const iv = rnd(12); return { iv, ct: new Uint8Array(await S.encrypt({ name: 'AES-GCM', iv }, key, data)) }; };

export async function newIdentity(vk) {
  const p = await S.generateKey(EC, true, ['deriveBits']);
  const s = await seal(vk, await S.exportKey('pkcs8', p.privateKey));
  return { pub: b64(await S.exportKey('raw', p.publicKey)), vault: { iv: b64(s.iv), ct: b64(s.ct) } };
}
export async function openVault(vk, v) {
  const raw = await S.decrypt({ name: 'AES-GCM', iv: unb64(v.iv) }, vk, unb64(v.ct));
  return S.importKey('pkcs8', raw, EC, false, ['deriveBits']);
}
async function shared(priv, pubRaw) {
  const pub = await S.importKey('raw', pubRaw, EC, false, []);
  const bits = await S.deriveBits({ name: 'ECDH', public: pub }, priv, 256);
  const hk = await S.importKey('raw', bits, 'HKDF', false, ['deriveKey']);
  return S.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(), info: te.encode('otbasy-chat-key') }, hk, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
export async function wrapFor(raw, pub) {
  const e = await S.generateKey(EC, false, ['deriveBits']);
  const s = await seal(await shared(e.privateKey, unb64(pub)), raw);
  return [b64(await S.exportKey('raw', e.publicKey)), b64(s.iv), b64(s.ct)].join('.');
}
export async function unwrapRaw(w, priv) {
  const [e, iv, ct] = w.split('.').map(unb64);
  return new Uint8Array(await S.decrypt({ name: 'AES-GCM', iv }, await shared(priv, e), ct));
}
export const chatKey = raw => S.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
export async function enc(key, obj) { const s = await seal(key, te.encode(JSON.stringify(obj))); return { iv: b64(s.iv), ct: b64(s.ct) }; }
export async function dec(key, m) { return JSON.parse(td.decode(await S.decrypt({ name: 'AES-GCM', iv: unb64(m.iv) }, key, unb64(m.ct)))); }
export async function encBytes(key, u8) { const s = await seal(key, u8); const o = new Uint8Array(12 + s.ct.length); o.set(s.iv); o.set(s.ct, 12); return o; }
export async function decBytes(key, u8) { return new Uint8Array(await S.decrypt({ name: 'AES-GCM', iv: u8.slice(0, 12) }, key, u8.slice(12))); }
export async function safetyCode(a, b) {
  const h = new Uint8Array(await S.digest('SHA-256', te.encode([a, b].sort().join('|'))));
  return Array.from({ length: 8 }, (_, i) => String(((h[i * 3] << 16) | (h[i * 3 + 1] << 8) | h[i * 3 + 2]) % 100000).padStart(5, '0')).join(' ');
}
