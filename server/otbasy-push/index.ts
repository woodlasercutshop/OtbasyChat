// Sends notifications of "Отбасы чат". The function gets only encrypted text and stores nothing.
// One secret: OTBASY_FCM_KEY, the JSON key of the Firebase service account.
import webpush from "npm:web-push@3.6.7";
import { createECDH, createHmac, createSign, hkdfSync, timingSafeEqual } from "node:crypto";

const ORIGIN = "https://woodlasercutshop.github.io", URL_SELF = Deno.env.get("SUPABASE_URL") + "/functions/v1/otbasy-push";
const CORS = { "Access-Control-Allow-Origin": ORIGIN, "Access-Control-Allow-Headers": "authorization, content-type", "Access-Control-Allow-Methods": "GET, POST, OPTIONS", "Access-Control-Max-Age": "86400" };
const out = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...CORS, "content-type": "application/json" } });
const b64u = (b: Uint8Array | string) => btoa(typeof b === "string" ? b : String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const SAFE = /^[\w-]{1,120}$/;

type Key = { project_id: string; client_email: string; private_key: string };
let K: { sa: Key; pub: string; prv: string; mac: Uint8Array; base: string } | null = null;
function keys() {
  if (K) return K;
  const raw = Deno.env.get("OTBASY_FCM_KEY"); if (!raw) return null;
  const sa = JSON.parse(raw) as Key, d = (s: string) => new Uint8Array(hkdfSync("sha256", sa.private_key, "", s, 32));
  const e = createECDH("prime256v1"); e.setPrivateKey(d("otbasy-vapid"));
  return K = { sa, pub: b64u(new Uint8Array(e.getPublicKey())), prv: b64u(d("otbasy-vapid")), mac: d("otbasy-decline"), base: `projects/${sa.project_id}/databases/(default)/documents` };
}
let tok = { v: "", exp: 0 };
async function google(sa: Key) {
  const now = Math.floor(Date.now() / 1000); if (tok.exp > now + 60) return tok.v;
  const p = b64u(JSON.stringify({ alg: "RS256", typ: "JWT" })) + "." + b64u(JSON.stringify({ iss: sa.client_email, scope: "https://www.googleapis.com/auth/firebase.messaging https://www.googleapis.com/auth/datastore", aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600 }));
  const s = createSign("RSA-SHA256"); s.update(p);
  const r = await fetch("https://oauth2.googleapis.com/token", { method: "POST", body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: p + "." + b64u(new Uint8Array(s.sign(sa.private_key))) }) });
  const j = await r.json(); if (!r.ok) throw new Error("google token " + j.error); tok = { v: j.access_token, exp: now + j.expires_in }; return tok.v;
}
// deno-lint-ignore no-explicit-any
const val = (x: any): any => x == null ? undefined : "mapValue" in x ? Object.fromEntries(Object.entries(x.mapValue.fields || {}).map(([k, v]) => [k, val(v)])) : "arrayValue" in x ? (x.arrayValue.values || []).map(val) : Object.values(x)[0];
const FS = "https://firestore.googleapis.com/v1/";
// Reads with the token of the user. The Firestore rules decide what the user can read.
async function get(paths: string[], auth: string, base: string) {
  const r = await fetch(FS + base + ":batchGet", { method: "POST", headers: { authorization: auth, "content-type": "application/json" }, body: JSON.stringify({ documents: paths.map((p) => base + "/" + p) }) });
  if (!r.ok) { await r.body?.cancel(); return null; }
  // deno-lint-ignore no-explicit-any
  const o: Record<string, any> = {}; for (const x of await r.json()) if (x.found) o[x.found.name.split("/documents/")[1]] = val({ mapValue: { fields: x.found.fields } }); return o;
}
const mac = (k: Uint8Array, s: string) => createHmac("sha256", k).update(s).digest("hex");
const HOSTS = /^https:\/\/([\w.-]+\.)?(fcm\.googleapis\.com|push\.apple\.com|push\.services\.mozilla\.com|notify\.windows\.com)\//;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  try {
    const k = keys(); if (!k) return out({ error: "no key" }, 503);
    if (req.method === "GET") return out({ pub: k.pub });
    const text = await req.text(); if (text.length > 8000) return out({ error: "size" }, 413);
    const b = JSON.parse(text);

    if (b.t === "decline") {
      if (!SAFE.test(b.id) || !SAFE.test(b.me)) return out({ error: "id" }, 400);
      const a = new TextEncoder().encode(mac(k.mac, b.id + "|" + b.me)), c = new TextEncoder().encode(String(b.rt));
      if (a.length !== c.length || !timingSafeEqual(a, c)) return out({ error: "sign" }, 403);
      const g = "Bearer " + await google(k.sa), d = await get(["calls/" + b.id], g, k.base), call = d?.["calls/" + b.id]; if (!call) return out({ ok: 0 });
      const patch = (p: string, f: string, v: unknown) => fetch(`${FS}${k.base}/${p}?updateMask.fieldPaths=${f}&currentDocument.exists=true`, { method: "PATCH", headers: { authorization: g, "content-type": "application/json" }, body: JSON.stringify({ fields: { [f]: v } }) }).then((r) => r.body?.cancel());
      if (call.joined?.[b.me]) return out({ ok: 0 });
      await Promise.all([patch(`users/${b.me}/calls/${b.id}`, "state", { stringValue: "declined" }), String(call.chat).startsWith("dm_") ? patch("calls/" + b.id, "ended", { booleanValue: true }) : null]);
      return out({ ok: 1 });
    }

    const auth = req.headers.get("authorization") || ""; if (!/^Bearer [\w-]+\.[\w-]+\.[\w-]+$/.test(auth) || !["msg", "call", "end"].includes(b.t) || !SAFE.test(b.cid) || (b.id && !SAFE.test(b.id))) return out({ error: "bad" }, 400);
    const need = ["chats/" + b.cid]; if (b.t !== "msg") need.push("calls/" + b.id);
    const d = await get(need, auth, k.base), chat = d?.["chats/" + b.cid], call = d?.["calls/" + b.id]; if (!chat) return out({ error: "access" }, 403);
    // Firestore accepted the token, so its content is true.
    const me = JSON.parse(atob(auth.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))).user_id as string;
    if (b.t !== "msg" && (!call || call.from !== me || call.chat !== b.cid)) return out({ error: "call" }, 403);
    const to = (chat.members as string[]).filter((u) => u !== me && !(b.t === "end" && (call.joined?.[u] || !(Array.isArray(b.to) && b.to.includes(u))))).slice(0, 100); if (!to.length) return out({ sent: 0 });
    const p = await get(to.flatMap((u) => ["presence/" + u, "users/" + u]), auth, k.base) || {};
    const data: Record<string, string> = { t: b.t, cid: b.cid, from: me };
    if (b.t === "msg") { data.mt = String(b.mt || "text").slice(0, 10); if (typeof b.ct === "string" && b.ct.length < 2600) { data.ct = b.ct; data.iv = String(b.iv).slice(0, 40); } }
    else { data.id = b.id; data.video = call.video ? "1" : "0"; data.url = URL_SELF; }
    const ttl = b.t === "msg" ? 604800 : 40, g = await google(k.sa); let sent = 0;
    await Promise.all(to.flatMap((u) => p["users/" + u]?.approved ? Object.entries(p["presence/" + u]?.push || {}).slice(0, 10).map(async ([dev, x]) => {
      const s = x as { k: string; t: string }, m: Record<string, string> = { ...data, to: u }; if (b.t === "call") m.rt = mac(k.mac, b.id + "|" + u); let gone = false;
      try {
        if (s.k === "fcm") {
          const r = await fetch(`https://fcm.googleapis.com/v1/projects/${k.sa.project_id}/messages:send`, { method: "POST", headers: { authorization: "Bearer " + g, "content-type": "application/json" }, body: JSON.stringify({ message: { token: s.t, data: m, android: { priority: "HIGH", ttl: ttl + "s" } } }) });
          if (r.ok) sent++; else { const e = await r.text(); gone = r.status === 404 && e.includes("UNREGISTERED"); if (!gone) console.log("fcm", r.status, e.slice(0, 300)); }
        } else if (s.k === "web") {
          const sub = JSON.parse(s.t); if (!HOSTS.test(sub.endpoint)) return;
          await webpush.sendNotification(sub, JSON.stringify(m), { TTL: ttl, urgency: "high", vapidDetails: { subject: ORIGIN + "/OtbasyChat/", publicKey: k.pub, privateKey: k.prv } }); sent++;
        }
      } catch (e) { const c = (e as { statusCode?: number }).statusCode; gone = c === 404 || c === 410; if (!gone) console.log("push", c, String(e).slice(0, 200)); }
      if (gone && SAFE.test(dev)) await fetch(`${FS}${k.base}/presence/${u}?updateMask.fieldPaths=${encodeURIComponent("push.`" + dev + "`")}&currentDocument.exists=true`, { method: "PATCH", headers: { authorization: "Bearer " + g, "content-type": "application/json" }, body: "{}" }).then((r) => r.body?.cancel());
    }) : []));
    return out({ sent });
  } catch (e) { console.log("error", String(e).slice(0, 300)); return out({ error: "server" }, 500); }
});
