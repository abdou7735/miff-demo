// Verrou de MemoDoc : Face ID (ou empreinte, ou code du téléphone) et/ou un code PIN propre à MemoDoc.
// Demandé à l'ouverture, et au retour dans l'appli après plus de 15 secondes ailleurs.
// Face ID : seulement dans les applis iPhone et Android. Code PIN : partout (appli et site), propre à cet appareil.
import { report } from "./diag.js?v=1797559793";

const cap = window.Capacitor;
const IN_APP = !!(cap && cap.isNativePlatform && cap.isNativePlatform());
const KEY = "miff-lock";          // "off" si la personne a désactivé Face ID
const PIN = "miff-pin";           // empreinte du code PIN (jamais le code lui-même)
const AWAY_MS = 15 * 1000;
let bio = null, overlay = null, hiddenAt = 0, busy = false, done = null;

function plugin() {
  if (!bio && IN_APP && cap.registerPlugin) bio = cap.registerPlugin("BiometricAuthNative");
  return bio;
}

export const lockSupported = () => IN_APP;
export const lockEnabled = () => IN_APP && localStorage.getItem(KEY) !== "off";
export function setLockEnabled(on) { localStorage.setItem(KEY, on ? "on" : "off"); }

// ---------- Code PIN ----------
export const pinEnabled = () => !!localStorage.getItem(PIN);
async function digest(code) {
  const salt = (localStorage.getItem(PIN) || "").split(":")[0] || Math.random().toString(36).slice(2, 12);
  const data = new TextEncoder().encode(`${salt}:${code}:memodoc`);
  let hex;
  if (window.crypto?.subtle) {
    const buf = await crypto.subtle.digest("SHA-256", data);
    hex = [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
  } else {   // très vieux téléphones : empreinte simple
    let x = 5381; for (const b of data) x = ((x << 5) + x + b) >>> 0; hex = x.toString(16);
  }
  return `${salt}:${hex}`;
}
export async function setPin(code) {
  if (!code) { localStorage.removeItem(PIN); return; }
  localStorage.removeItem(PIN);
  localStorage.setItem(PIN, await digest(code));
}
async function pinOk(code) { return (await digest(code)) === localStorage.getItem(PIN); }

// ---------- Face ID ----------
// Le téléphone a-t-il un Face ID, une empreinte ou au moins un code ?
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
    return { ok: !noLock, label, why: r.reason || "", face: label === "Face ID" };
  } catch (e) {
    report("faceid", `checkBiometry: ${e?.code || ""} ${e?.message || e}`);
    return { ok: true, label: "Face ID ou le code du téléphone", why: String(e?.message || e) };
  }
}

const NO_LOCK = /passcodeNotSet|biometryNotEnrolled|biometryNotAvailable|not ?implemented|UNIMPLEMENTED/i;
const AGAIN = /systemCancel|appCancel|notInteractive|invalidContext/i;   // l'appli n'était pas encore au premier plan
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const visible = () => document.visibilityState === "visible" ? Promise.resolve()
  : new Promise((r) => document.addEventListener("visibilitychange", function f() { if (document.visibilityState === "visible") { document.removeEventListener("visibilitychange", f); r(); } }));

async function askBio(tries = 2) {
  const p = plugin();
  if (!p) return "none";
  await visible(); await wait(350);   // Face ID refuse de s'afficher tant que l'appli n'est pas vraiment à l'écran
  try {
    await p.internalAuthenticate({
      reason: "Déverrouiller MemoDoc",
      cancelTitle: "Annuler",
      iosFallbackTitle: "Utiliser le code",
      allowDeviceCredential: true,
      androidTitle: "Déverrouiller MemoDoc",
      androidSubtitle: "Empreinte, visage ou code du téléphone",
      androidConfirmationRequired: false,
    });
    localStorage.removeItem("miff-lock-last");
    return "ok";
  } catch (e) {
    const c = `${e?.code || ""} ${e?.message || ""}`.trim();
    localStorage.setItem("miff-lock-last", c);
    report("faceid", `authenticate: ${c}`);
    if (AGAIN.test(c) && tries > 1) { await wait(800); return askBio(tries - 1); }
    if (/userCancel|userFallback/i.test(c)) return "cancel";
    return NO_LOCK.test(c) ? "none" : "fail";
  }
}

export async function testLock() { return askBio(); }

// ---------- Écran verrouillé ----------
function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }

function close() {
  if (overlay) { overlay.classList.add("out"); const o = overlay; setTimeout(() => o.remove(), 220); overlay = null; }
  busy = false;
  const d = done; done = null; d?.();
}

function show(useBio, bioLabel) {
  if (overlay) return;
  overlay = el("div", "lockscreen");
  const logo = el("img", "logo"); logo.src = "icons/icon-192.png"; logo.alt = "";
  overlay.append(logo, el("h1", "", "MemoDoc est verrouillé"));
  const sub = el("p", "muted", pinEnabled() ? "Entrez votre code MemoDoc." : `Utilisez ${bioLabel || "Face ID"} ou le code de votre téléphone.`);
  overlay.append(sub);
  if (pinEnabled()) {
    let code = "", fails = Number(sessionStorage.getItem("miff-pin-fails") || 0);
    const dots = el("div", "pindots");
    const paint = () => { dots.replaceChildren(...Array.from({ length: 6 }, (_, i) => el("i", i < code.length ? "on" : ""))); };
    paint();
    const tryCode = async () => {
      if (code.length < 4) return;
      if (await pinOk(code)) { sessionStorage.removeItem("miff-pin-fails"); close(); return; }
      if (code.length < 6) return;        // le code peut faire de 4 à 6 chiffres : on attend la suite
      bad();
    };
    const bad = () => {
      fails++; sessionStorage.setItem("miff-pin-fails", String(fails));
      dots.classList.remove("shake"); void dots.offsetWidth; dots.classList.add("shake");
      try { navigator.vibrate?.(60); } catch {}
      code = ""; paint();
      if (fails >= 5) { sub.textContent = "Trop d'essais : attendez 30 secondes."; pad.classList.add("off"); setTimeout(() => { pad.classList.remove("off"); sub.textContent = "Entrez votre code MemoDoc."; fails = 3; }, 30000); }
      else sub.textContent = "Code incorrect, réessayez.";
    };
    const pad = el("div", "pinpad");
    const key = (label, fn, cls = "") => { const b = el("button", `pinkey ${cls}`, label); b.type = "button"; b.onclick = fn; return b; };
    for (const n of ["1", "2", "3", "4", "5", "6", "7", "8", "9"]) pad.append(key(n, () => { if (code.length < 6) { code += n; paint(); tryCode(); } }));
    pad.append(useBio ? key(bioLabel === "Touch ID" ? "Touch ID" : "Face ID", () => unlockBio(), "bio") : el("span"),
      key("0", () => { if (code.length < 6) { code += "0"; paint(); tryCode(); } }),
      key("⌫", () => { code = code.slice(0, -1); paint(); }, "del"));
    // Valider un code de 4 ou 5 chiffres sans attendre le 6e
    const ok = el("button", "linkbtn", "Valider"); ok.type = "button";
    ok.onclick = async () => { if (code.length >= 4) { if (await pinOk(code)) { sessionStorage.removeItem("miff-pin-fails"); close(); } else bad(); } };
    const forgot = el("button", "linkbtn", "Code oublié ?"); forgot.type = "button";
    forgot.onclick = () => {
      if (!confirmForgot()) return;
      localStorage.removeItem(PIN); localStorage.removeItem("miff-token");
      location.hash = "#/connexion"; location.reload();
    };
    overlay.append(dots, pad, el("div", "pinlinks"));
    overlay.lastChild.append(ok, forgot);
  } else {
    const btn = el("button", "btn", "Déverrouiller"); btn.type = "button";
    btn.onclick = () => unlockBio();
    overlay.append(btn);
  }
  document.body.append(overlay);
}
// Pas de fenêtre système : on demande une seconde touche pour confirmer.
let forgotAt = 0;
function confirmForgot() {
  if (Date.now() - forgotAt < 4000) return true;
  forgotAt = Date.now();
  const s = overlay?.querySelector("p.muted");
  if (s) s.textContent = "Code oublié : touchez encore une fois pour vous reconnecter avec votre mot de passe (le code sera effacé).";
  return false;
}

async function unlockBio() {
  if (busy) return; busy = true;
  const r = await askBio();
  busy = false;
  // Face ID réussi, ou téléphone sans aucun verrou (on ne bloque pas la personne dehors, sauf si un code PIN existe).
  if (r === "ok" || (r === "none" && !pinEnabled())) close();
}

function lockNow(info) {
  const useBio = lockEnabled() && info?.ok;
  if (!useBio && !pinEnabled()) return Promise.resolve();
  return new Promise((res) => {
    done = res;
    show(useBio, info?.label);
    if (useBio) unlockBio();
  });
}

// À appeler au démarrage, avant d'afficher les données.
export async function lockAtStart() {
  if (!lockEnabled() && !pinEnabled()) return;
  const info = lockEnabled() ? await lockInfo() : null;
  if (info) report("faceid", `start: ${info.label} ok=${info.ok} ${info.why || ""}`.trim());
  // On n'attend pas : l'appli se prépare derrière l'écran verrouillé.
  lockNow(info);
}

// Quand on quitte l'appli puis qu'on y revient.
function away() { if (!hiddenAt) hiddenAt = Date.now(); }
async function back() {
  if (!hiddenAt) return;
  const gone = Date.now() - hiddenAt;
  hiddenAt = 0;
  if ((!lockEnabled() && !pinEnabled()) || gone < AWAY_MS || busy || overlay) return;
  lockNow(lockEnabled() ? await lockInfo() : null);
}
if (IN_APP) {
  document.addEventListener("pause", away);
  document.addEventListener("resume", back);
}
document.addEventListener("visibilitychange", () => document.visibilityState === "hidden" ? away() : back());
