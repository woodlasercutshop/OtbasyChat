// Память настроек этого приложения. На одном адресе работают и другие приложения, поэтому имена начинаются с «otb.».
const K = 'otb.', S = window.localStorage;
export const L = new Proxy({}, { get: (_, k) => S.getItem(K + k) ?? undefined, set: (_, k, v) => { S.setItem(K + k, v); return true; }, deleteProperty: (_, k) => { S.removeItem(K + k); return true; }, ownKeys: () => Object.keys(S).filter(k => k.startsWith(K)).map(k => k.slice(K.length)), getOwnPropertyDescriptor: () => ({ enumerable: true, configurable: true }) });
