// Правила записи документа. Один и тот же код работает на сервере и на телефоне.
// Время: {$t: мс}. Метки: {$n: 1} время сервера, {$d: 1} удалить поле, {$u: [...]} добавить в список.
const obj = x => x && typeof x === 'object' && !Array.isArray(x);
export const isT = x => obj(x) && typeof x.$t === 'number';
export const msOf = x => isT(x) ? x.$t : 0;
const BAD = k => k === '__proto__' || k === 'constructor' || k === 'prototype';
function val(v, cur, now) {
  if (Array.isArray(v)) return v.filter(x => x !== undefined).map(x => val(x, undefined, now));
  if (!obj(v)) return v;
  if (v.$n) return { $t: now };
  if (isT(v)) return { $t: v.$t };
  if (v.$u) { const a = Array.isArray(cur) ? cur : []; return [...a, ...v.$u.filter(x => !a.includes(x))]; }
  const o = {}; for (const k in v) if (!BAD(k) && v[k] !== undefined && !v[k]?.$d) o[k] = val(v[k], undefined, now); return o;
}
function merge(cur, v, now) {
  const o = obj(cur) && !isT(cur) ? { ...cur } : {};
  for (const k in v) { if (BAD(k) || v[k] === undefined) continue; const x = v[k]; if (x?.$d) delete o[k]; else o[k] = obj(x) && !x.$n && !isT(x) && !x.$u ? merge(o[k], x, now) : val(x, o[k], now); }
  return o;
}
export function applyOp(cur, op, now) {
  if (op.o === 'del') return null;
  if (op.o === 'set') return val(op.d, undefined, now);
  if (op.o === 'merge') return merge(cur, op.d, now);
  if (!cur) { const e = new Error('not-found'); e.code = 'not-found'; throw e; }
  const o = { ...cur };
  for (const k in op.d) {
    const way = k.split('.'); if (way.some(BAD) || op.d[k] === undefined) continue; let at = o;
    for (const p of way.slice(0, -1)) at = at[p] = obj(at[p]) ? { ...at[p] } : {};
    const last = way.at(-1); if (op.d[k]?.$d) delete at[last]; else at[last] = val(op.d[k], at[last], now);
  }
  return o;
}
export const same = (a, b) => a === b || (Array.isArray(a) ? Array.isArray(b) && a.length === b.length && a.every((x, i) => same(x, b[i])) : obj(a) && obj(b) && !Array.isArray(b) && Object.keys(a).length === Object.keys(b).length && Object.keys(a).every(k => k in b && same(a[k], b[k])));
// Запрос: { c: коллекция, w: [[поле, знак, значение]], o: [поле, 'asc'|'desc'], n: число }
export const fits = (q, d) => (q.w || []).every(([f, s, v]) => { const x = d[f]; return s === '==' ? same(x, v) : s === 'array-contains' ? Array.isArray(x) && x.includes(v) : s === '>' ? isT(x) && x.$t > msOf(v) : false; });
export function arrange(q, list) {
  if (q.o) { const [f, dir] = q.o, k = dir === 'desc' ? -1 : 1; list.sort((a, b) => k * (msOf(a.d[f]) - msOf(b.d[f]) || (a.p < b.p ? -1 : 1))); }
  else list.sort((a, b) => a.p < b.p ? -1 : 1);
  return q.n ? list.slice(0, q.n) : list;
}
export const collOf = p => p.slice(0, p.lastIndexOf('/'));
export const idOf = p => p.slice(p.lastIndexOf('/') + 1);
