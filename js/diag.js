// Signale au serveur les erreurs et les blocages vus sur le téléphone (jamais le contenu des messages ni des documents).
import { api } from "./api.js?v=1797302341";
let sent = 0;
const where = () => (location.hash || "#/").replace(/[\w-]+:[\d-]+/g, "x").slice(0, 60);
const ua = () => (navigator.userAgent.match(/(iPhone|iPad|Android)[^;)]*/)?.[0] || navigator.platform || "").slice(0, 80);
export function report(kind, msg) {
  if (sent > 20) return;
  sent++;
  api.post("/api/diag", { kind, msg: String(msg || "").slice(0, 380), where: where(), ua: ua() }).catch(() => {});
}
addEventListener("error", (e) => report("erreur", `${e.message} @${(e.filename || "").split("/").pop()}:${e.lineno}`));
addEventListener("unhandledrejection", (e) => { const r = e.reason; if (r && r.status) return; report("promesse", r?.stack?.split("\n").slice(0, 2).join(" ") || r); });
// Blocage : si une seconde dure beaucoup plus qu'une seconde, l'appli a été figée.
let last = Date.now();
setInterval(() => {
  const now = Date.now(), gap = now - last; last = now;
  if (gap > 3500 && document.visibilityState === "visible") report("blocage", `${Math.round(gap)} ms`);
}, 1000);
document.addEventListener("visibilitychange", () => { last = Date.now(); });
