// Verrou de l'appli téléphone : Face ID, empreinte ou code du téléphone pour entrer.
// Demandé à l'ouverture, et au retour dans l'appli après plus de 15 secondes ailleurs.
// Rien sur le site web : seulement dans les applis iPhone et Android.

const cap = window.Capacitor;
const IN_APP = !!(cap && cap.isNativePlatform && cap.isNativePlatform());
const KEY = "miff-lock";            // "off" si la personne a désactivé le verrou
const AWAY_MS = 15 * 1000;   // au-delà de 15 s hors de l'appli, on redemande Face ID
let bio = null, overlay = null, hiddenAt = 0, busy = false;

function plugin() {
  if (!bio && IN_APP && cap.registerPlugin) bio = cap.registerPlugin("BiometricAuthNative");
  return bio;
}

export const lockSupported = () => IN_APP;
export const lockEnabled = () => IN_APP && localStorage.getItem(KEY) !== "off";
export function setLockEnabled(on) { localStorage.setItem(KEY, on ? "on" : "off"); }

// Le téléphone a-t-il un Face ID, une empreinte ou au moins un code ?
// En cas de doute (réponse incomplète ou erreur), on considère que oui : c'est la demande de Face ID elle-même
// qui dira s'il n'y a vraiment aucun verrou sur le téléphone (on laisse alors entrer).
export async function lockInfo() {
  const p = plugin();
  if (!p) return { ok: false, label: "" };
  try {
    const r = await p.checkBiometry();
    const t = String(r.biometryType);
    const label = t === "1" || /touch/i.test(t) ? "Touch ID" : t === "2" || /face/i.test(t) ? "Face ID"
      : t === "4" || /optic/i.test(t) ? "Optic ID"
      : t === "0" || /none/i.test(t) ? "le code du téléphone" : "l'empreinte ou le visage";
    const noLock = r.isAvailable === false && r.deviceIsSecure === false;
    return { ok: !noLock, label, why: noLock ? (r.reason || r.code || "") : "" };
  } catch (e) { return { ok: true, label: "Face ID ou le code du téléphone", why: String(e?.message || e) }; }
}

const NO_LOCK = /passcodeNotSet|biometryNotEnrolled|biometryNotAvailable|not ?implemented|UNIMPLEMENTED/i;

async function ask() {
  const p = plugin();
  if (!p) return "none";
  try {
    await p.internalAuthenticate({
      reason: "Déverrouillez MemoDoc",
      cancelTitle: "Annuler",
      allowDeviceCredential: true,
      androidTitle: "Déverrouiller MemoDoc",
      androidSubtitle: "Empreinte, visage ou code du téléphone",
      androidConfirmationRequired: false,
    });
    return "ok";
  } catch (e) {
    // Téléphone sans aucun code ni Face ID, ou module absent : on ne bloque pas la personne dehors.
    const c = `${e?.code || ""} ${e?.message || ""}`;
    localStorage.setItem("miff-lock-last", c.trim());
    return NO_LOCK.test(c) ? "none" : "fail";
  }
}

export async function testLock() { return ask(); }

function show() {
  if (overlay) return overlay;
  const btn = document.createElement("button");
  btn.className = "btn"; btn.textContent = "Déverrouiller";
  btn.onclick = () => unlock();
  overlay = document.createElement("div");
  overlay.className = "lockscreen";
  overlay.innerHTML = '<img class="logo" src="icons/icon-192.png" alt=""><h1>MemoDoc est verrouillé</h1><p class="muted">Utilisez Face ID, votre empreinte ou le code de votre téléphone.</p>';
  overlay.append(btn);
  document.body.append(overlay);
  return overlay;
}

async function unlock() {
  if (busy) return; busy = true;
  const r = await ask();
  busy = false;
  if (r !== "fail" && overlay) { overlay.remove(); overlay = null; }
}

// À appeler au démarrage, avant d'afficher les données.
export async function lockAtStart() {
  if (!lockEnabled()) return;
  const info = await lockInfo();
  if (!info.ok) return;          // téléphone sans aucun verrou : on ne bloque pas
  show(); await unlock();
}

// Quand on quitte l'appli puis qu'on y revient. Sur iPhone, l'appli reste souvent ouverte en arrière-plan :
// on écoute donc les événements « pause » / « resume » de Capacitor (fiables), et aussi visibilitychange.
function away() { if (!hiddenAt) hiddenAt = Date.now(); }
async function back() {
  if (!hiddenAt) return;
  const gone = Date.now() - hiddenAt;
  hiddenAt = 0;
  if (!lockEnabled() || gone < AWAY_MS || busy || overlay) return;
  if (!(await lockInfo()).ok) return;
  show(); unlock();
}
if (IN_APP) {
  document.addEventListener("pause", away);
  document.addEventListener("resume", back);
  document.addEventListener("visibilitychange", () => document.visibilityState === "hidden" ? away() : back());
}
