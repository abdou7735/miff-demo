// Outils d'affichage communs.
import { api, DEMO, media } from "./api.js?v=1797576987";
export function h(tag, attrs = {}, ...kids) {
  const el = document.createElementNS(tag === "svg" || attrs._svg ? "http://www.w3.org/2000/svg" : "http://www.w3.org/1999/xhtml", tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (k === "_svg" || v === false || v == null) continue;
    if (k === "onclick" && tag === "button") el.addEventListener("click", busyWrap(el, v));
    else if (k.startsWith("on")) el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === "html") el.innerHTML = v;
    else if (k === "value" && "value" in el) el.value = v;
    else if (k === "checked") el.checked = !!v;
    else el.setAttribute(k, v === true ? "" : v);
  }
  const plain = NO_ICONS.has(tag);
  for (const k of kids.flat(Infinity)) {
    if (k == null || k === false) continue;
    if (k instanceof Node) el.append(k);
    else if (tag === "option" || tag === "optgroup") el.append(document.createTextNode(String(k).replace(EMOJI_RE, (m, e) => (e.startsWith("➕") ? "＋ " : ""))));
    else if (plain) el.append(document.createTextNode(String(k)));
    else el.append(...withIcons(String(k)));
  }
  return el;
}

// Conseil « réagis en moins de 400 ms » : un bouton qui lance une action longue réagit tout de suite
// (il s'enfonce et montre qu'il travaille), et on ne peut pas le toucher deux fois.
function busyWrap(el, fn) {
  return (e) => {
    if (el.classList.contains("busy")) { e.preventDefault(); return; }
    const r = fn(e);
    if (r && typeof r.then === "function") {
      const t = setTimeout(() => el.classList.add("busy"), 120);
      r.finally(() => { clearTimeout(t); el.classList.remove("busy"); }).catch(() => {});
    }
    return r;
  };
}

// Conseil « icônes en fondu » : quand un contenu change (icône, valeur cachée/visible), il apparaît en fondu flou.
export function xfade(el, ...content) {
  el.replaceChildren(...content.flat().map((c) => (c instanceof Node ? c : document.createTextNode(String(c)))));
  el.classList.remove("xfade"); void el.offsetWidth; el.classList.add("xfade");
}

// Les émojis du texte sont remplacés par de vraies icônes, toutes dans le même style (trait fin, couleur du texte).
const NO_ICONS = new Set(["text", "tspan", "option", "optgroup", "textarea", "title", "code", "input", "select", "style", "script"]);
const EMOJI_RE = /(\p{Extended_Pictographic}\uFE0F?(?:\u200D\p{Extended_Pictographic}\uFE0F?)*|[✓✕➤⛶])\s?/gu;
const EMO = {
  "🔒": "lock", "🔐": "shield", "🔑": "key", "🗝": "key", "✉": "mail", "🗑": "trash", "🌳": "tree", "💬": "chat", "➕": "plus",
  "✏": "edit", "📝": "edit", "📷": "camera", "👁": "eye", "👪": "users", "🧑‍🤝‍🧑": "users", "🤝": "users", "💍": "heart", "📁": "folder",
  "🔢": "hash", "📇": "contact", "📥": "inbox", "⚠": "alert", "⛔": "ban", "❌": "ban", "✅": "check", "✓": "check", "✕": "x", "📧": "mail",
  "💾": "disk", "📦": "box", "⚡": "bolt", "📲": "phone", "📄": "doc", "🎂": "cake", "👶": "baby", "🎓": "grad", "🏠": "home",
  "➤": "send", "🔗": "link", "📎": "clip", "🖥": "server", "🗄": "server", "☁": "cloud", "🪪": "idcard", "🙂": "user", "👋": "user",
  "👤": "user", "🧑": "user", "👴": "user", "🖼": "image", "⛶": "expand", "🕘": "clock", "🐷": "coins", "💰": "coins",
};
function withIcons(text) {
  if (!EMOJI_RE.test(text)) return [document.createTextNode(text)];
  EMOJI_RE.lastIndex = 0;
  const out = [];
  let last = 0;
  for (const m of text.matchAll(EMOJI_RE)) {
    if (m.index > last) out.push(document.createTextNode(text.slice(last, m.index)));
    const name = EMO[m[1].replace(/\uFE0F/g, "")];
    if (name && P[name]) out.push(emo(name), document.createTextNode(m[0].length > m[1].length ? " " : ""));
    else out.push(document.createTextNode(m[0]));
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push(document.createTextNode(text.slice(last)));
  return out;
}
export function emo(name) {
  return s("svg", { class: "emo", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": "2", "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true" },
    s("path", { d: P[name] }));
}

export function s(tag, attrs = {}, ...kids) { return h(tag, { ...attrs, _svg: true }, ...kids); }

export function initials(m) {
  if (!m) return "?";
  const a = (m.first_name || "").trim()[0] || "";
  const b = (m.last_name || "").trim()[0] || ((m.first_name || "").trim()[1] || "");
  return (a + b).toUpperCase();
}

export function fullName(m) { return m ? `${m.first_name} ${m.last_name || ""}`.trim() : ""; }

export function years(m) {
  const b = (m.birth_date || "").slice(0, 4), d = (m.death_date || "").slice(0, 4);
  if (b && d) return `${b} – ${d}`;
  if (d) return `† ${d}`;
  if (m.deceased) return b ? `${b} – †` : "†";
  return b;
}

export function frDate(iso) {
  if (!iso) return "";
  if (/^\d{4}$/.test(iso)) return iso;
  const d = new Date(iso.length === 10 ? iso + "T12:00:00" : iso.replace(" ", "T") + "Z");
  if (isNaN(d)) return iso;
  return d.toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });
}

let toastT;
const OK_RE = /enregistr|ajout|copi|supprim|renomm|activ|envoy|modifi|cré|partag|mis à jour|changé|déplac|importé|rangé|accept|invit|^c'est fait/i;
const BAD_RE = /impossible|erreur|échou|refus|introuvable|pas |n'a pas|souci/i;
export function toast(msg) {
  const t = document.getElementById("toast");
  const ok = OK_RE.test(msg) && !BAD_RE.test(msg);
  t.replaceChildren(...(ok ? [s("svg", { class: "tcheck", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": "3", "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true" }, s("path", { d: "M5 12.5l4.5 4.5L19 7.5" }))] : []), document.createTextNode(msg));
  t.classList.remove("show"); void t.offsetWidth; t.classList.add("show");
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove("show"), 2800);
}

export function sheet(...content) {
  const close = () => {
    if (wrap.classList.contains("out")) return;
    wrap.classList.add("out");
    setTimeout(() => wrap.remove(), matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 180);
  };
  const x = h("button", { class: "sheetx", type: "button", "aria-label": "Fermer", onclick: () => close() }, "✕");
  const panel = h("div", { role: "dialog" }, x, ...content);
  const wrap = h("div", { class: "sheet", onclick: (e) => { if (e.target === wrap) close(); } }, panel);
  // Glisser la fenêtre vers le bas pour la fermer (quand elle est tout en haut de son contenu).
  let y0 = null, dy = 0;
  panel.addEventListener("touchstart", (e) => { y0 = panel.scrollTop <= 0 ? e.touches[0].clientY : null; dy = 0; }, { passive: true });
  panel.addEventListener("touchmove", (e) => {
    if (y0 === null) return;
    dy = e.touches[0].clientY - y0;
    if (dy > 0) { panel.style.transition = "none"; panel.style.transform = `translateY(${dy}px)`; } else { y0 = null; panel.style.transform = ""; }
  }, { passive: true });
  panel.addEventListener("touchend", () => {
    if (y0 === null) return;
    panel.style.transition = "transform .2s"; panel.style.transform = "";
    if (dy > 110) { panel.style.transform = "translateY(100%)"; close(); }
    y0 = null;
  });
  // Changer de page ferme la fenêtre.
  const onHash = () => { close(); window.removeEventListener("hashchange", onHash); };
  window.addEventListener("hashchange", onHash);
  document.body.append(wrap);
  return close;
}

export function errBox(e) { return h("div", { class: "err" }, e?.message || String(e)); }

const P = {
  tree: "M12 3v6M5 13v-2h14v2M5 13v4M12 9v8M19 13v4M12 3a2 2 0 1 0 0 .01M5 19a2 2 0 1 0 0 .01M12 19a2 2 0 1 0 0 .01M19 19a2 2 0 1 0 0 .01",
  doc: "M7 3h7l5 5v13H7zM14 3v5h5M10 13h6M10 17h6",
  plus: "M12 5v14M5 12h14",
  gear: "M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1",
  scan: "M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3M4 12h16",
  upload: "M12 16V4M7 9l5-5 5 5M5 20h14",
  back: "M15 18l-6-6 6-6",
  lock: "M6 11h12v10H6zM8 11V7a4 4 0 0 1 8 0v4",
  users: "M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21a7 7 0 0 1 14 0M17 11a3 3 0 1 0 0-6M22 21a6 6 0 0 0-5-6",
  home: "M3 11l9-8 9 8M5 9v12h14V9",
  chat: "M4 5h16v11H9l-5 4zM8 9h8M8 12h5",
  search: "M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-4-4",
  edit: "M4 20h4L19 9l-4-4L4 16zM14 6l4 4",
  bell: "M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 20a2 2 0 0 0 4 0",
  key: "M15 13a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM12.2 11.8 3 21M6 18l2.5 2.5M9 15l2 2",
  mail: "M3 6h18v12H3zM3 7l9 6 9-6",
  trash: "M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3",
  camera: "M4 8h3l2-3h6l2 3h3v11H4zM12 16.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z",
  eye: "M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z",
  heart: "M12 20s-7-4.4-9-8.7A4.8 4.8 0 0 1 12 7a4.8 4.8 0 0 1 9 4.3C19 15.6 12 20 12 20z",
  folder: "M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z",
  hash: "M5 9h14M5 15h14M10 4 8 20M16 4l-2 16",
  contact: "M5 3h14a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM12 12a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM7.5 18a4.5 4.5 0 0 1 9 0",
  inbox: "M3 13h5l2 3h4l2-3h5M3 13l3-8h12l3 8v6H3z",
  alert: "M12 3 2 20h20zM12 10v4M12 17h.01",
  ban: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM5.6 5.6l12.8 12.8",
  check: "M5 12.5l4.5 4.5L19 7.5",
  x: "M6 6l12 12M18 6 6 18",
  disk: "M5 3h11l3 3v13a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2zM8 3v5h7V3M8 21v-6h8v6",
  box: "M3 7.5 12 3l9 4.5v9L12 21l-9-4.5zM3 7.5l9 4.5 9-4.5M12 12v9",
  bolt: "M13 2 4 14h7l-1 8 9-12h-7z",
  shield: "M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6zM9 12l2 2 4-4",
  phone: "M8 2h8a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2zM11 18h2",
  cake: "M4 21h16v-8H4zM4 16.5c2.7 1.5 5.3-1.5 8 0s5.3 1.5 8 0M12 13V9M12 6.5a1.5 1.5 0 0 0 1-2.6L12 2.5l-1 1.4a1.5 1.5 0 0 0 1 2.6z",
  baby: "M12 21a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM9.5 12h.01M14.5 12h.01M10 15.5a3 3 0 0 0 4 0M12 5c0-1.2.8-2 2-2",
  grad: "M2 9l10-5 10 5-10 5zM6 11v5c3.3 2 8.7 2 12 0v-5M22 9v5",
  send: "M4 12 20 4l-6 16-3-7z",
  link: "M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1",
  clip: "M20 11l-8.5 8.5a5 5 0 0 1-7-7L13 4a3.5 3.5 0 0 1 5 5l-8.5 8.5a2 2 0 0 1-3-3L14 7",
  server: "M4 4h16v6H4zM4 14h16v6H4zM8 7h.01M8 17h.01",
  cloud: "M7 19a5 5 0 1 1 .9-9.9A6.5 6.5 0 0 1 20 11a4 4 0 0 1-2 8z",
  idcard: "M3 5h18v14H3zM9 12a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM5.5 16.5a3.5 3.5 0 0 1 7 0M15 9h3M15 13h3",
  user: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0",
  image: "M3 5h18v14H3zM3 16l5-5 4 4 3-3 6 6M15.5 9.5h.01",
  expand: "M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5",
  clock: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2",
  reply: "M9 15 4 10l5-5M4 10h10a6 6 0 0 1 6 6v3",
  copy: "M9 9h11v11H9zM5 15H4V4h11v1",
  pin: "M9 4h6l-1 6 4 4H6l4-4zM12 14v7",
  coins: "M2 8a6 6 0 1 0 12 0 6 6 0 1 0-12 0M18.09 10.37A6 6 0 1 1 10.34 18M7 6h1v4M16.71 13.88l.7.71-2.82 2.82",
};
export function icon(name) {
  return s("svg", { viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": "2", "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true" },
    s("path", { d: P[name] }));
}

const FOLDER_COLORS = ["#7fae9a", "#86bba3", "#8db7ad", "#9dbb8a", "#7fa9a6", "#9097a1", "#a3b0a8"];
export function folderIcon(i) {
  const c = FOLDER_COLORS[i % FOLDER_COLORS.length];
  return s("svg", { viewBox: "0 0 44 36", class: "folder", "aria-hidden": "true" },
    s("path", { d: "M2 6a3 3 0 0 1 3-3h12l4 4h18a3 3 0 0 1 3 3v3H2z", fill: c, opacity: ".35" }),
    s("rect", { x: "2", y: "11", width: "40", height: "23", rx: "3", fill: c }));
}

export const VIS_LABEL = { private: "Privé", family: "Toute la famille", custom: "Certaines personnes" };

// Image ou fichier servi par le serveur MemoDoc (dans la démo : par le navigateur lui-même).
export function apiImg(url, attrs = {}) {
  if (!DEMO) return h("img", { ...attrs, src: media(url) });
  const img = h("img", attrs);
  api.get(url).then((b) => { img.src = URL.createObjectURL(b); }).catch(() => { img.alt = "Aperçu indisponible"; });
  return img;
}

export function apiLink(url, attrs, label, filename) {
  if (!DEMO) return h("a", { ...attrs, href: media(url), target: filename ? null : "_blank" }, label);
  return h("a", { ...attrs, href: "#", onclick: async (e) => {
    e.preventDefault();
    const b = await api.get(url);
    const u = URL.createObjectURL(b);
    if (filename) { const a = h("a", { href: u, download: filename }); document.body.append(a); a.click(); a.remove(); }
    else window.open(u, "_blank");
  } }, label);
}

// Demande de confirmation (remplace confirm(), qui ne marche pas partout).
export function ask(question, yes = "Oui", no = "Annuler") {
  return new Promise((resolve) => {
    let close;
    const done = (v) => { close(); resolve(v); };
    close = sheet(h("h2", {}, question), h("button", { class: "btn", onclick: () => done(true) }, yes), h("button", { class: "btn ghost", onclick: () => done(false) }, no));
  });
}

// Photo de profil : carré centré, 320 pixels, en JPEG (léger pour l'arbre et le chat).
export async function squareJpeg(file, size = 320) {
  const bmp = await createImageBitmap(file, { imageOrientation: "from-image" }).catch(() => createImageBitmap(file));
  const c = Math.min(bmp.width, bmp.height);
  const cv = document.createElement("canvas"); cv.width = cv.height = size;
  cv.getContext("2d").drawImage(bmp, (bmp.width - c) / 2, (bmp.height - c) / 2, c, c, 0, 0, size, size);
  return await new Promise((ok) => cv.toBlob(ok, "image/jpeg", 0.86));
}

// Réduit une photo (sans la recadrer) : plus légère à envoyer, toujours lisible.
export async function fitJpeg(file, max = 2400) {
  const bmp = await createImageBitmap(file, { imageOrientation: "from-image" }).catch(() => createImageBitmap(file));
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const cv = document.createElement("canvas"); cv.width = Math.round(bmp.width * k); cv.height = Math.round(bmp.height * k);
  cv.getContext("2d").drawImage(bmp, 0, 0, cv.width, cv.height);
  return await new Promise((ok) => cv.toBlob(ok, "image/jpeg", 0.92));
}

// Petits sons du chat : « envoyé » (bref) et « reçu » (deux notes). Joués avec le haut-parleur du téléphone, sans fichier.
let actx = null;
function audio() {
  const C = window.AudioContext || window.webkitAudioContext;
  if (!C) return null;
  if (!actx) actx = new C();
  if (actx.state === "suspended") actx.resume().catch(() => {});
  return actx;
}
// iPhone : le son n'est permis qu'après un premier toucher de l'écran.
["touchstart", "pointerdown", "keydown"].forEach((ev) => document.addEventListener(ev, () => audio(), { once: true, passive: true }));
export function chime(kind = "in") {
  try {
    const a = audio(); if (!a) return;
    const notes = kind === "out" ? [[880, 0, 0.09]] : [[660, 0, 0.12], [990, 0.13, 0.18]];
    for (const [f, t0, d] of notes) {
      const o = a.createOscillator(), g = a.createGain(), t = a.currentTime + t0;
      o.type = "sine"; o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.25, t + 0.015); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
      o.connect(g).connect(a.destination); o.start(t); o.stop(t + d + 0.02);
    }
  } catch {}
}

// Chaque bouton réagit au toucher : une onde part du doigt.
const RIP = "button,.btn,a.card,.doc,.chatrow,.tabs a,.chip,.menuitem,.choice,.chatback,.linkbtn";
document.addEventListener("pointerdown", (e) => {
  const b = e.target.closest?.(RIP);
  if (!b || b.disabled || b.closest(".treetools,.ctx")) return;
  const r = b.getBoundingClientRect();
  if (!r.width || r.width > 700) return;
  if (getComputedStyle(b).position === "static") b.style.position = "relative";
  const wrap = document.createElement("span"); wrap.className = "rip";
  const dot = document.createElement("i");
  const d = Math.hypot(r.width, r.height) * 2;
  dot.style.cssText = `width:${d}px;height:${d}px;left:${e.clientX - r.left - d / 2}px;top:${e.clientY - r.top - d / 2}px`;
  wrap.append(dot); b.append(wrap);
  setTimeout(() => wrap.remove(), 650);
}, { passive: true });
