// « Partager » depuis une autre appli du téléphone (PDF, photos) : les fichiers arrivent dans « Ajouter ».
import { state } from "./views.js?v=1797562388";
import { DEMO, server } from "./api.js?v=1797562388";
import { report } from "./diag.js?v=1797562388";

const cap = window.Capacitor;
const IN_APP = !!(cap && cap.isNativePlatform && cap.isNativePlatform());
let inbox = null;

function plugin() {
  if (!inbox && IN_APP && cap.registerPlugin) inbox = cap.registerPlugin("ShareInbox");
  return inbox;
}

function toFile(f) {
  const bin = atob(f.data), bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new File([bytes], f.name || "document", { type: f.type || "application/octet-stream" });
}

let busy = false;
export async function checkShared() {
  const p = plugin();
  if (!p || busy) return;
  busy = true;
  try {
    const r = await p.take();
    const files = (r && r.files || []).map(toFile);
    if (!files.length) return;
    state.shared = [...(state.shared || []), ...files];
    if (location.hash === "#/ajouter") window.dispatchEvent(new HashChangeEvent("hashchange"));
    else location.hash = "#/ajouter";
  } catch { /* pas de plugin (ancienne version de l'appli) */ } finally { busy = false; }
}

// iPhone : l'extension « Partager » envoie elle-même le fichier au serveur ; elle a besoin de l'adresse et de la session.
let synced = false;
async function syncAuth() {
  const p = plugin();
  if (!p || !p.setAuth) return;
  try {
    const r = await p.setAuth({ url: DEMO ? "" : server.url, token: DEMO ? "" : server.token });
    if (!synced) { synced = true; report("partage", `setAuth: ${r?.state || "ancienne version"} (session ${server.token ? "oui" : "non"})`); }
  } catch (e) { if (!synced) { synced = true; report("partage", `setAuth erreur: ${e?.message || e}`); } }
}

if (IN_APP) {
  syncAuth();
  window.addEventListener("miff-token", syncAuth);
  window.addEventListener("memodocShare", checkShared);
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") { setTimeout(checkShared, 300); syncAuth(); } });
}
