// Petit client pour parler au serveur MemoDoc (sur le NAS).
export class ApiError extends Error {
  constructor(status, msg) { super(msg); this.status = status; }
}

export const DEMO = !!window.MIFF_DEMO;
// Applis Apple/Android : l'appli est dans le téléphone, le serveur MemoDoc est ailleurs (NAS, PC, cloud).
export const NATIVE = !DEMO && !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
export const DEFAULT_SERVER = "https://memodoc-production.up.railway.app";
export const server = {
  // Par défaut, l'appli parle au MemoDoc en ligne : plus besoin de taper une adresse.
  // (« changer » dans l'écran de connexion permet encore d'en choisir une autre, ex. un MemoDoc à la maison.)
  get url() { if (!NATIVE) return ""; const v = localStorage.getItem("miff-server"); return v === null ? DEFAULT_SERVER : v; },
  set url(v) { localStorage.setItem("miff-server", v.replace(/\/+$/, "")); },
  get token() { return localStorage.getItem("miff-token") || ""; },
  set token(v) { if (v) localStorage.setItem("miff-token", v); else localStorage.removeItem("miff-token"); window.dispatchEvent(new Event("miff-token")); },
};
// Adresse d'une image ou d'un fichier du serveur, utilisable dans <img src> (avec la session pour les applis).
export function media(url) {
  if (!url || !NATIVE || !url.startsWith("/api/")) return url;
  return `${server.url}${url}${url.includes("?") ? "&" : "?"}auth=${encodeURIComponent(server.token)}`;
}
let demoBackend = null;

async function callDemo(method, url, body) {
  if (!demoBackend) demoBackend = await import("./demo/backend.js?v=1797173467");
  try { return await demoBackend.handle(method, url, body); }
  catch (e) {
    if (e.status === 401 && !url.startsWith("/api/login") && !url.startsWith("/api/me")) location.hash = "#/connexion";
    throw new ApiError(e.status || 500, e.message || "Erreur");
  }
}

async function call(method, url, body, isForm = false) {
  if (NATIVE && url === "/api/logout") { const r = call0(method, url, body, isForm).catch(() => ({})); server.token = ""; return r; }
  return call0(method, url, body, isForm);
}

async function call0(method, url, body, isForm = false) {
  if (DEMO) return callDemo(method, url, body);
  const opt = { method, headers: { "X-Miff": "1" }, credentials: NATIVE ? "omit" : "same-origin" };
  if (NATIVE) { opt.headers["X-Miff-App"] = "1"; if (server.token) opt.headers.Authorization = `Bearer ${server.token}`; url = server.url + url; }
  if (body !== undefined) {
    if (isForm) opt.body = body;
    else { opt.body = JSON.stringify(body); opt.headers["Content-Type"] = "application/json"; }
  }
  let r;
  // Jamais d'attente sans fin : au bout de 25 s, on abandonne et on le dit.
  // Envoi de fichiers : bien plus long permis (gros PDF, réseau lent).
  const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), isForm ? 10 * 60000 : 25000);
  opt.signal = ctl.signal;
  try { r = await fetch(url, opt); }
  catch {
    // Sur iPhone, juste au retour dans l'appli, la première demande échoue souvent (connexion coupée pendant la pause) :
    // on réessaie une fois, puis encore une fois un peu plus tard, avant d'afficher l'erreur.
    for (const wait of [400, 1500]) {
      if (ctl.signal.aborted || method !== "GET") break;
      await new Promise((ok) => setTimeout(ok, wait));
      try { r = await fetch(url, opt); break; } catch { /* encore raté */ }
    }
    if (!r) { clearTimeout(timer); throw new ApiError(0, ctl.signal.aborted ? "Le serveur MemoDoc met trop de temps à répondre. Réessayez dans un instant." : "Impossible de joindre le serveur MemoDoc. Êtes-vous connecté au réseau ?"); }
  }
  finally { clearTimeout(timer); }
  if (r.status === 401 && !url.includes("/api/login") && !url.includes("/api/me")) {
    // Session finie : on revient proprement à l'écran de connexion.
    if (NATIVE) server.token = "";
    window.dispatchEvent(new Event("miff-logout"));
  }
  const ct = r.headers.get("content-type") || "";
  if (!r.ok) {
    let msg = "Une erreur est survenue.";
    if (ct.includes("json")) {
      const j = await r.json();
      if (typeof j.detail === "string") msg = j.detail;
      else if (Array.isArray(j.detail)) msg = j.detail.map((d) => d.msg).join(" ");
    }
    // Messages techniques du serveur (en anglais) : on les dit en français.
    const FR = { "Not Found": "Cette page ou ce code n'existe pas.", "Method Not Allowed": "Action impossible ici.", "Internal Server Error": "Le serveur MemoDoc a eu un souci. Réessayez dans un instant.", "Too Many Requests": "Trop d'essais. Attendez quelques minutes." };
    if (FR[msg]) msg = FR[msg];
    throw new ApiError(r.status, msg);
  }
  if (ct.includes("json")) {
    const j = await r.json();
    if (NATIVE && j && j.token) server.token = j.token;
    return j;
  }
  return r.blob();
}

// Réponses gardées 4 secondes : la page préparée quand le doigt se pose sur un lien sert à l'affichage, et la même demande
// faite deux fois en même temps (préchargement + affichage) ne part qu'une fois.
// Toute modification (envoi, changement, suppression) vide ce petit cache.
const FRESH_MS = 4000;
const NO_CACHE = /\/status|\/badges|\/pending|\/messages|\/api\/chats\/|\/api\/me$|\/api\/join-|\/api\/setup/;
const gcache = new Map(), inflight = new Map();
function cachedGet(u) {
  if (DEMO || NO_CACHE.test(u)) return call("GET", u);
  const c = gcache.get(u);
  if (c && Date.now() - c.t < FRESH_MS) return Promise.resolve(c.v);
  if (inflight.has(u)) return inflight.get(u);
  const p = call("GET", u).then((v) => { if (!(v instanceof Blob)) gcache.set(u, { v, t: Date.now() }); return v; })
    .finally(() => inflight.delete(u));
  inflight.set(u, p);
  return p;
}
const write = (m) => (u, b, f) => call(m, u, b, f).finally(() => gcache.clear());
export const api = {
  get: cachedGet,
  fresh: (u) => { gcache.delete(u); return cachedGet(u); },
  prefetch: (u) => { cachedGet(u).catch(() => {}); },
  post: (u, b) => write("POST")(u, b),
  put: (u, b) => write("PUT")(u, b),
  patch: (u, b) => write("PATCH")(u, b),
  del: (u) => write("DELETE")(u),
  form: (u, fd) => write("POST")(u, fd, true),
};
