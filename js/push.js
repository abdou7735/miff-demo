// Notifications sur le téléphone (écran verrouillé) : seulement dans l'appli iPhone.
// L'appli demande la permission une fois, puis donne au serveur l'adresse de ce téléphone chez Apple.
// Toucher une notification ouvre la bonne page (message, document, réglages…).
import { api, NATIVE } from "./api.js?v=1797563198";
import { report } from "./diag.js?v=1797563198";

const cap = window.Capacitor;
let plugin = null, started = false;

function P() {
  if (!plugin && NATIVE && cap?.registerPlugin && cap.getPlatform?.() === "ios" && cap.isPluginAvailable?.("PushNotifications") !== false) plugin = cap.registerPlugin("PushNotifications");
  return plugin;
}

export const pushSupported = () => !!P();

export async function pushState() {
  const p = P();
  if (!p) return "none";
  try { return (await p.checkPermissions()).receive; } catch { return "none"; }   // granted | denied | prompt…
}

export async function startPush({ ask = true } = {}) {
  const p = P();
  if (!p) {
    if (NATIVE) report("push", `module absent : plateforme=${cap?.getPlatform?.()} dispo=${cap?.isPluginAvailable?.("PushNotifications")}`);
    return "none";
  }
  if (!started) {
    started = true;
    p.addListener("registration", (t) => { localStorage.setItem("miff-push-token", t.value); api.post("/api/push/register", { token: t.value, platform: "ios" }).catch(() => {}); });
    p.addListener("registrationError", (e) => {
      const msg = String(e?.error || e?.message || JSON.stringify(e));
      localStorage.setItem("miff-push-last", msg);
      api.post("/api/push/client-log", { state: "registration-error", error: msg }).catch(() => {});
    });
    p.addListener("pushNotificationActionPerformed", (a) => {
      const link = a?.notification?.data?.link;
      if (link && link.startsWith("#/")) location.hash = link;
    });
  }
  let st = await pushState();
  if (st.startsWith("prompt") && ask) { try { st = (await p.requestPermissions()).receive; } catch { /* refusé */ } }
  let err = "";
  if (st === "granted") { try { await p.register(); } catch (e) { err = String(e?.message || e); localStorage.setItem("miff-push-last", err); } }
  api.post("/api/push/client-log", { state: String(st), error: err }).catch((e) => report("push", `client-log: ${e?.message || e}`));
  report("push", `état=${st}${err ? " erreur=" + err : ""}`);
  return st;
}

export async function stopPush() {
  const tok = localStorage.getItem("miff-push-token");
  if (tok) await api.post("/api/push/unregister", { token: tok }).catch(() => {});
}
