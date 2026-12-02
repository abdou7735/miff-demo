// Verrou de l'appli téléphone : Face ID, empreinte ou code du téléphone pour entrer.
// Demandé à l'ouverture, et au retour dans l'appli après plus d'une minute ailleurs.
// Rien sur le site web : seulement dans les applis iPhone et Android.

const cap = window.Capacitor;
const IN_APP = !!(cap && cap.isNativePlatform && cap.isNativePlatform());
const KEY = "miff-lock";            // "off" si la personne a désactivé le verrou
const AWAY_MS = 60 * 1000;
let bio = null, overlay = null, hiddenAt = 0, busy = false;

function plugin() {
  if (!bio && IN_APP && cap.registerPlugin) bio = cap.registerPlugin("BiometricAuthNative");
  return bio;
}

export const lockSupported = () => IN_APP;
export const lockEnabled = () => IN_APP && localStorage.getItem(KEY) !== "off";
export function setLockEnabled(on) { localStorage.setItem(KEY, on ? "on" : "off"); }

// Le téléphone a-t-il un Face ID, une empreinte ou au moins un code ?
export async function lockInfo() {
  const p = plugin();
  if (!p) return { ok: false, label: "" };
  try {
    const r = await p.checkBiometry();
    const t = String(r.biometryType);
    const label = t === "1" || /touch/i.test(t) ? "Touch ID" : t === "2" || /face/i.test(t) ? "Face ID"
      : t === "0" || /none/i.test(t) ? "le code du téléphone" : "l'empreinte ou le visage";
    return { ok: !!(r.isAvailable || r.deviceIsSecure), label };
  } catch { return { ok: false, label: "" }; }
}

async function ask() {
  const p = plugin();
  if (!p) return true;
  try {
    await p.internalAuthenticate({
      reason: "Déverrouillez MemoDoc",
      cancelTitle: "Annuler",
      allowDeviceCredential: true,
      androidTitle: "Déverrouiller MemoDoc",
      androidSubtitle: "Empreinte, visage ou code du téléphone",
      androidConfirmationRequired: false,
    });
    return true;
  } catch { return false; }
}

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
  const ok = await ask();
  busy = false;
  if (ok && overlay) { overlay.remove(); overlay = null; }
}

// À appeler au démarrage, avant d'afficher les données.
export async function lockAtStart() {
  if (!lockEnabled()) return;
  const info = await lockInfo();
  if (!info.ok) return;          // téléphone sans aucun verrou : on ne bloque pas
  show(); await unlock();
}

if (IN_APP) {
  document.addEventListener("visibilitychange", async () => {
    if (document.visibilityState === "hidden") { hiddenAt = Date.now(); return; }
    if (!lockEnabled() || !hiddenAt || Date.now() - hiddenAt < AWAY_MS || busy) return;
    hiddenAt = 0;
    if (!(await lockInfo()).ok) return;
    show(); unlock();
  });
}
