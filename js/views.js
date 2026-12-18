// Les écrans de l'appli.
import { api } from "./api.js?v=1797576987";
import { openScanner } from "./scanner.js?v=1797576987";
import { lockEnabled, lockInfo, lockSupported, pinEnabled, setLockEnabled, setPin, testLock } from "./lock.js?v=1797576987";
import { pushState, pushSupported, startPush, stopPush } from "./push.js?v=1797576987";
import { drawTree, familyView } from "./tree.js?v=1797576987";
import { mySavings, savingsPill } from "./epargne.js?v=1797576987";
import { api as _a, DEFAULT_SERVER, DEMO, NATIVE, media, server } from "./api.js?v=1797576987";
import { apiImg, apiLink, ask, chime, errBox, fitJpeg, folderIcon, frDate, fullName, h, icon, initials, sheet, squareJpeg, toast, VIS_LABEL, xfade, years } from "./ui.js?v=1797576987";

export const state = { shared: null, me: null, members: [], groups: null, treeScale: null, docTab: "dossiers", generation: null, pending: null };

export async function loadMembers() {
  state.members = await api.get("/api/members");
  return state.members;
}
const M = (id) => state.members.find((m) => m.id === id);

function av(m, cls = "") {
  const dead = m && (m.deceased || m.death_date);
  const photo = m && (m.photo || M(m.id)?.photo);
  return h("span", { class: `av ${m && state.me && m.id === state.me.member.id ? "self" : dead ? "dead" : ""} ${photo ? "pic" : ""} ${cls}`,
    style: photo ? `background-image:url("${media(photo)}")` : null }, photo ? "" : initials(m));
}

// ================================================================ WhatsApp

async function whatsappCard() {
  const wa = await api.get("/api/whatsapp").catch(() => null);
  if (!wa) return null;
  const num = h("input", { class: "field", type: "tel", placeholder: "+974 5000 0000", value: wa.my_number ? "+" + wa.my_number : "" });
  const saveNum = h("button", { class: "btn sec", onclick: async () => {
    try { const r = await api.put("/api/whatsapp/me", { number: num.value }); num.value = r.my_number ? "+" + r.my_number : ""; toast(r.my_number ? "Numéro relié" : "Numéro retiré"); } catch (e) { toast(e.message); }
  } }, "Enregistrer mon numéro");
  const head = [h("h3", {}, "📲 Envoyer un document par WhatsApp"),
    h("p", { class: "small muted", style: "margin:0" }, "Envoyez une photo ou un PDF au numéro de MemoDoc sur WhatsApp : il est lu, rangé dans le bon dossier, et vous recevez une réponse. Écrivez un titre en légende si vous voulez.")];
  if (wa.demo) {
    const file = h("input", { type: "file", accept: "image/*,application/pdf", hidden: true });
    const caption = h("input", { class: "field", placeholder: "Légende (facultatif), ex. Bulletin de Maya 2025" });
    const convo = h("div", { class: "wachat" });
    file.onchange = async () => {
      const f = file.files[0]; if (!f) return;
      convo.append(h("div", { class: "wame" }, "📎 ", f.name, caption.value ? h("div", {}, caption.value) : null));
      const wait = h("div", { class: "wabot" }, "… lecture du document");
      convo.append(wait);
      try {
        const fd = new FormData(); fd.append("file", f, f.name); fd.append("caption", caption.value);
        const r = await api.form("/api/whatsapp/simulate", fd);
        wait.replaceChildren(r.reply, h("div", {}, h("a", { href: "#/a-verifier" }, "Vérifier maintenant")));
      } catch (e) { wait.replaceChildren(h("span", {}, "❌ " + e.message)); }
      file.value = ""; caption.value = "";
    };
    return h("div", { class: "card" }, head,
      h("p", { class: "small", style: "margin:10px 0 0" }, "Dans la démo, essayez comme si vous l'envoyiez sur WhatsApp :"),
      caption, h("button", { class: "btn", onclick: () => file.click() }, "Envoyer une photo au bot"), file, convo);
  }
  if (!wa.enabled) return h("div", { class: "card" }, head, h("p", { class: "small", style: "margin:10px 0 0" }, state.me.is_admin
    ? "Le bot n'est pas encore activé sur ce NAS. Suivez le guide « Bot WhatsApp » pour le relier à votre numéro WhatsApp Business."
    : "Le bot n'est pas encore activé. Demandez à l'administrateur de la famille."));
  return h("div", { class: "card" }, head,
    wa.bot_number ? h("p", {}, "Numéro de MemoDoc : ", h("a", { href: `https://wa.me/${wa.bot_number.replace(/\D/g, "")}`, target: "_blank", rel: "noopener" }, h("b", {}, wa.bot_number))) : null,
    h("label", { class: "lbl" }, "Mon numéro WhatsApp (avec l'indicatif)"), num, saveNum);
}

// ================================================================ Anniversaires

function localISO(d) { return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; }

// Les anniversaires des prochains jours (personnes en vie dont on connaît la date de naissance).
export function upcomingBirthdays(days = 30) {
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const out = [];
  for (const m of state.members || []) {
    if (!m.birth_date || m.deceased || m.death_date) continue;
    const [y, mo, d] = m.birth_date.split("-").map(Number);
    if (!y || !mo || !d) continue;
    let next = new Date(today.getFullYear(), mo - 1, d);
    if (next < today) next = new Date(today.getFullYear() + 1, mo - 1, d);
    const inDays = Math.round((next - today) / 86400000);
    if (inDays <= days) out.push({ m, inDays, age: next.getFullYear() - y });
  }
  return out.sort((a, b) => a.inDays - b.inDays || a.m.first_name.localeCompare(b.m.first_name));
}
const whenTxt = (n) => (n === 0 ? "Aujourd'hui" : n === 1 ? "Demain" : `Dans ${n} jours`);

function wishButton(m, label = "Lui souhaiter") {
  if (m.id === state.me.member.id || !m.has_account) return null;
  const key = dmKey(state.me.member.id, m.id);
  return h("a", { class: "btn sec small", href: `#/chat/${key}`, onclick: () => { state.draft = { key, text: `Joyeux anniversaire ${m.first_name} ! 🎂` }; } }, label);
}

function birthdayBanner() {
  const list = upcomingBirthdays(1);
  if (!list.length) return null;
  return h("div", { class: "bday" }, list.map(({ m, inDays, age }) => h("div", { class: "bdayrow" },
    h("span", { class: "bdayic" }, "🎂"),
    h("a", { href: `#/personne/${m.id}` }, av(m)),
    h("span", { class: "bdaytxt" }, m.id === state.me.member.id ? (inDays ? "Demain, c'est ton anniversaire !" : "Joyeux anniversaire ! Toute la famille pense à toi.")
      : [h("b", {}, whenTxt(inDays)), `, ${m.first_name} fête ses ${age} ans`]),
    inDays === 0 ? wishButton(m) : null)));
}

export function birthdaysToday() {
  if (localStorage.getItem("miff-bday-seen") === localISO(new Date())) return 0;
  return upcomingBirthdays(0).filter((b) => b.m.id !== state.me?.member.id).length;
}

function photoSheet(p) {
  const input = h("input", { type: "file", accept: "image/*", hidden: true, onchange: async () => {
    const f = input.files[0]; if (!f) return;
    try {
      const fd = new FormData(); fd.append("photo", await squareJpeg(f), "photo.jpg");
      const r = await api.form(`/api/members/${p.id}/photo`, fd); close(); toast("Photo enregistrée");
      if (p.id === state.me.member.id) state.me.member.photo = r.photo;
      await loadMembers(); window.dispatchEvent(new HashChangeEvent("hashchange"));
    } catch (e) { toast(e.message); }
  } });
  const close = sheet(h("h2", {}, p.id === state.me.member.id ? "Ma photo" : `Photo de ${p.first_name}`),
    h("p", { class: "muted" }, "Elle remplace les initiales dans l'arbre, sur la fiche et dans le chat."),
    input,
    h("button", { class: "btn", onclick: () => input.click() }, p.photo ? "Changer la photo" : "Choisir une photo"),
    p.photo ? h("button", { class: "btn ghost", onclick: async () => {
      try { await api.del(`/api/members/${p.id}/photo`); close(); toast("Photo retirée"); if (p.id === state.me.member.id) state.me.member.photo = ""; await loadMembers(); window.dispatchEvent(new HashChangeEvent("hashchange")); } catch (e) { toast(e.message); }
    } }, "Retirer la photo") : null,
    h("button", { class: "btn ghost", onclick: () => close() }, "Annuler"));
}
function personChip(id) {
  const m = M(id); if (!m) return null;
  return h("a", { class: "person", href: `#/personne/${id}` }, av(m), m.first_name);
}

// ================================================================ Connexion / installation

export function viewLogin() {
  const err = h("div");
  const u = h("input", { class: "field", autocomplete: "username", autocapitalize: "none", id: "u" });
  const p = h("input", { class: "field", type: "password", autocomplete: "current-password", id: "p" });
  const code = h("input", { class: "field", id: "otp", inputmode: "numeric", autocomplete: "one-time-code", placeholder: "123 456" });
  const codeLbl = h("label", { class: "lbl", for: "otp" }, "Code de l'appli d'authentification");
  const codeHelp = h("p", { class: "small muted", style: "margin:4px 0 0" }, "Téléphone perdu ? Tapez un code de secours, ou demandez à un autre chef de famille de débloquer votre compte.");
  const codeBox = h("div", { hidden: true }, codeLbl, code, codeHelp);
  const go = async (e) => {
    e.preventDefault(); err.replaceChildren();
    try { await api.post("/api/login", { username: u.value, password: p.value, code: code.value }); location.hash = "#/arbre"; location.reload(); }
    catch (x) {
      if (x.status === 428) {
        const first = /Première connexion/.test(x.message);
        codeLbl.textContent = first ? "Code de sécurité (donné par votre chef de famille)" : "Code de l'appli d'authentification";
        codeHelp.hidden = first;
        codeBox.hidden = false; code.focus(); err.replaceChildren(h("div", { class: "hint" }, x.message)); return; }
      err.replaceChildren(errBox(x));
      if (x.status === 403) {
        const st = await api.post("/api/join-status", { username: u.value, password: p.value }).catch(() => null);
        if (st && st.status === "info") document.querySelector("#app").replaceChildren(joinReplyView(u.value, p.value, st));
      }
    }
  };
  return h("form", { class: "login", onsubmit: go },
    h("img", { class: "logo", src: "icons/icon-192.png", alt: "" }),
    h("h1", {}, "Bienvenue sur MemoDoc"),
    h("p", {}, "Les papiers de la famille, rangés. Et aussi l'arbre et les nouvelles de chacun, au même endroit."),
    h("label", { class: "lbl", for: "u" }, "Identifiant, e-mail ou numéro"), u,
    h("label", { class: "lbl", for: "p" }, "Mot de passe"), p, codeBox,
    err, h("button", { class: "btn", type: "submit" }, "Se connecter"),
    codeLoginBtn(u, err),
    h("button", { type: "button", class: "linkbtn", onclick: () => forgotSheet(u.value) }, "Mot de passe oublié ?"),
    NATIVE ? h("p", { class: "small muted", style: "margin-top:14px" }, "Serveur : ", server.url, " · ", h("a", { href: "#", onclick: (e) => { e.preventDefault(); localStorage.setItem("miff-server", ""); location.reload(); } }, "changer")) : null,
    DEMO ? h("div", { class: "hint" }, "Démonstration : identifiant ", h("b", {}, "ambdoulhafour"), " (ou youssra, ibrahim, ines), mot de passe ", h("b", {}, "demo1234"), ".")
      : null,
    h("a", { class: "btn ghost", href: "#/rejoindre", style: "margin-top:14px" }, "J'ai un code famille"));
}

// « Recevoir un code » : on tape son e-mail (ou son numéro), on reçoit un code à 6 chiffres, et on entre sans mot de passe.
function codeLoginBtn(u, err) {
  const btn = h("button", { type: "button", class: "btn sec", hidden: true, style: "margin-top:10px" }, "📩 Recevoir un code par e-mail");
  api.get("/api/login/methods").then((m) => {
    if (!m.email && !m.phone) return;
    btn.hidden = false;
    btn.textContent = m.email && m.phone ? "Recevoir un code (e-mail ou téléphone)" : m.email ? "Recevoir un code par e-mail" : "Recevoir un code sur mon téléphone";
  }).catch(() => {});
  btn.onclick = async () => {
    err.replaceChildren();
    const login = u.value.trim();
    if (!/@/.test(login) && login.replace(/\D/g, "").length < 8) {
      err.replaceChildren(h("div", { class: "hint" }, "Tapez d'abord votre adresse e-mail (ou votre numéro) dans la première case, puis touchez « Recevoir un code »."));
      u.focus(); return;
    }
    try { await api.post("/api/login/code", { login }); } catch (x) { err.replaceChildren(errBox(x)); return; }
    codeStep(login);
  };
  return btn;
}
function codeStep(login) {
  const err = h("div");
  const code = h("input", { class: "field", inputmode: "numeric", autocomplete: "one-time-code", placeholder: "123 456", id: "c6" });
  const totp = h("input", { class: "field", inputmode: "numeric", placeholder: "123 456" });
  const totpBox = h("div", { hidden: true }, h("label", { class: "lbl" }, "Code de l'appli d'authentification"), totp);
  const go = async (e) => {
    e.preventDefault(); err.replaceChildren();
    try { await api.post("/api/login/code/verify", { login, code: code.value, totp: totp.value }); location.hash = "#/arbre"; location.reload(); }
    catch (x) { if (x.status === 428) { totpBox.hidden = false; totp.focus(); } err.replaceChildren(errBox(x)); }
  };
  const again = h("button", { type: "button", class: "linkbtn", onclick: async () => {
    try { await api.post("/api/login/code", { login }); toast("Nouveau code envoyé"); } catch (x) { err.replaceChildren(errBox(x)); } } }, "Renvoyer un code");
  document.querySelector("#app").replaceChildren(h("form", { class: "login", onsubmit: go },
    h("img", { class: "logo", src: "icons/icon-192.png", alt: "" }),
    h("h1", {}, "Tapez votre code"),
    h("p", {}, /@/.test(login) ? `Si un compte MemoDoc a l'adresse ${login}, un code à 6 chiffres vient d'y être envoyé. Regardez aussi dans les courriers indésirables.`
      : `Si un compte MemoDoc a le numéro ${login}, un code à 6 chiffres vient de lui être envoyé.`),
    h("label", { class: "lbl", for: "c6" }, "Code reçu"), code, totpBox,
    err, h("button", { class: "btn", type: "submit" }, "Entrer"), again,
    h("button", { type: "button", class: "btn ghost", style: "margin-top:14px", onclick: () => location.reload() }, "Retour")));
  setTimeout(() => code.focus(), 100);
}

// E-mail et numéro de téléphone : au moins l'un des deux, pour se connecter et retrouver son compte.
function contactFields(v = {}) {
  const email = h("input", { class: "field", type: "email", inputmode: "email", autocomplete: "email", autocapitalize: "none", placeholder: "ex. prenom@gmail.com", value: v.email || "" });
  const phone = h("input", { class: "field", type: "tel", inputmode: "tel", autocomplete: "tel", placeholder: "ex. +61 412 345 678", value: v.phone || "" });
  return {
    el: h("div", {}, h("label", { class: "lbl" }, "Adresse e-mail"), email,
      h("label", { class: "lbl" }, "Numéro de téléphone"), phone,
      h("p", { class: "small muted", style: "margin:4px 0 0" }, "Au moins l'un des deux. Il sert à vous connecter et à retrouver votre compte si vous oubliez votre mot de passe.")),
    values: () => ({ email: email.value.trim(), phone: phone.value.trim() }),
    ok: () => { if (email.value.trim() || phone.value.trim()) return true; email.focus(); throw new Error("Indiquez votre adresse e-mail ou votre numéro de téléphone (au moins l'un des deux)."); },
  };
}

// Page « Mon e-mail et mon numéro » (aussi ouverte depuis le rappel).
export async function viewContact() {
  const cur = await api.get("/api/me/contact");
  const cf = contactFields(cur);
  const err = h("div");
  return h("form", { class: "card", onsubmit: async (e) => {
    e.preventDefault(); err.replaceChildren();
    try { cf.ok(); await api.put("/api/me/contact", cf.values()); state.me.needs_contact = false; toast("Enregistré"); location.hash = "#/profil"; }
    catch (x) { err.replaceChildren(errBox(x)); }
  } },
    h("h3", { style: "margin-top:0" }, "📧 Mon e-mail et mon numéro"),
    h("p", { class: "small muted" }, "Vous pourrez vous connecter avec l'un ou l'autre (en plus de votre identifiant). Ils ne sont visibles que par vous, sauf si vous choisissez de les montrer sur votre fiche."),
    cf.el, err, h("button", { class: "btn", type: "submit" }, "Enregistrer"));
}

export function viewSetup() {
  const f = {};
  const inp = (k, attrs = {}) => (f[k] = h("input", { class: "field", id: k, ...attrs }));
  const err = h("div");
  const cf = contactFields();
  const go = async (e) => {
    e.preventDefault(); err.replaceChildren();
    try {
      cf.ok();
      await api.post("/api/setup", { first_name: f.first.value, last_name: f.last.value, sex: f.sex.value, username: f.user.value, password: f.pass.value, ...cf.values() });
      location.hash = "#/ajouter-famille"; location.reload();
    } catch (x) { err.replaceChildren(errBox(x)); err.scrollIntoView({ behavior: "smooth" }); }
  };
  return h("form", { class: "login", onsubmit: go },
    h("img", { class: "logo", src: "icons/icon-192.png", alt: "" }),
    h("h1", {}, "Créer ma famille"),
    h("p", {}, "Vous serez le chef de famille. Juste vous pour commencer : vous ajouterez vos proches juste après, ou plus tard."),
    h("label", { class: "lbl", for: "first" }, "Prénom"), inp("first", { required: true }),
    h("label", { class: "lbl", for: "last" }, "Nom de famille"), inp("last"),
    h("label", { class: "lbl", for: "sex" }, "Vous êtes"), (f.sex = h("select", { class: "field", id: "sex" }, h("option", { value: "M" }, "Un homme"), h("option", { value: "F" }, "Une femme"))),
    h("label", { class: "lbl", for: "user" }, "Identifiant de connexion"), inp("user", { required: true, autocapitalize: "none", placeholder: "ex. ibra" }),
    h("label", { class: "lbl", for: "pass" }, "Mot de passe (8 caractères minimum)"), inp("pass", { type: "password", required: true, minlength: 8, autocomplete: "new-password" }),
    cf.el, err, h("button", { class: "btn", type: "submit" }, "Créer ma famille"),
    h("div", { class: "card", style: "margin-top:18px" }, h("h3", {}, "Rejoindre une famille"),
      h("p", { class: "small muted", style: "margin:0" }, "Un proche vous a invité ? Ouvrez le lien d'invitation ou le lien « code famille » qu'il vous a envoyé : il vous mène directement à sa famille.")),
    importBox());
}

export async function viewInvite(token) {
  let info;
  try { info = await api.get(`/api/invites/${encodeURIComponent(token)}`); }
  catch (e) { return h("div", { class: "login" }, h("h1", {}, "Lien d'invitation"), errBox(e), h("a", { class: "btn", href: "#/connexion" }, "Aller à la connexion")); }
  const u = h("input", { class: "field", id: "u", autocapitalize: "none", value: info.first_name.toLowerCase().normalize("NFD").replace(/[^a-z0-9]/g, "") });
  const p = h("input", { class: "field", id: "p", type: "password", minlength: 8, required: true, autocomplete: "new-password" });
  const err = h("div");
  const cf = contactFields();
  return h("form", { class: "login", onsubmit: async (e) => {
    e.preventDefault(); err.replaceChildren();
    try { cf.ok(); await api.post(`/api/invites/${encodeURIComponent(token)}/accept`, { username: u.value, password: p.value, ...cf.values() }); location.hash = "#/arbre"; location.reload(); }
    catch (x) { err.replaceChildren(errBox(x)); }
  } },
    h("img", { class: "logo", src: "icons/icon-192.png", alt: "" }),
    h("h1", {}, `Bonjour ${info.first_name} !`),
    h("p", {}, "La famille vous invite sur MemoDoc. Choisissez votre identifiant et votre mot de passe."),
    h("label", { class: "lbl", for: "u" }, "Identifiant"), u,
    h("label", { class: "lbl", for: "p" }, "Mot de passe (8 caractères minimum)"), p,
    cf.el, err, h("button", { class: "btn", type: "submit" }, "Créer mon compte"));
}

// ================================================================ Arbre et fiches

export async function viewTree() {
  await loadMembers();
  const meId = state.me.member.id;
  if (!state.tree) state.tree = { focus: null, center: meId };
  const st = state.tree;
  if (!M(st.center)) st.center = meId;
  if (st.focus && !M(st.focus)) st.focus = null;
  const world = h("div", { class: "treeworld" });
  const box = h("div", { class: "treecanvas", "aria-label": "Arbre : glissez pour vous déplacer, pincez ou utilisez la molette pour zoomer" }, world);
  const pick = (id) => (location.hash = `#/personne/${id}`);
  const banner = h("div");
  const svBox = h("div");
  const info = h("div", { class: "hint" });
  // La vue : décalage (x, y) et zoom (k). L'arbre est dessiné une fois, on le déplace en entier.
  const v = { x: 0, y: 0, k: 1 };
  let svg = null, W = 0, H = 0, anim = null;
  const MAX = 2.5, M_ = 8;
  const dims = () => [box.clientWidth || Math.min(window.innerWidth, 560), box.clientHeight || 480];
  // Zoom « tout voir » : tout l'arbre tient dans le cadre.
  const fitK = () => { const [bw, bh] = dims(); return Math.min(1, (bw - 2 * M_) / W, (bh - 2 * M_) / H); };
  // On peut dézoomer encore un peu plus que « tout voir ».
  const minK = () => Math.max(0.15, fitK() * 0.5);
  const KEEP = 80; // on se déplace librement, mais un bout de l'arbre reste toujours visible
  const apply = () => {
    const [bw, bh] = dims();
    v.k = Math.min(MAX, Math.max(minK(), v.k));
    const w = W * v.k, hh = H * v.k, kx = Math.min(KEEP, w), ky = Math.min(KEEP, hh);
    v.x = Math.min(bw - kx, Math.max(kx - w, v.x));
    v.y = Math.min(bh - ky, Math.max(ky - hh, v.y));
    world.style.transform = `translate(${v.x}px, ${v.y}px) scale(${v.k})`;
  };
  const zoomAt = (k, cx, cy) => {
    k = Math.min(MAX, Math.max(minK(), k));
    v.x = cx - (cx - v.x) * (k / v.k); v.y = cy - (cy - v.y) * (k / v.k); v.k = k; apply();
  };
  const centerOn = (id, fit) => {
    const [bw, bh] = dims();
    if (fit) { v.k = fitK(); v.x = (bw - W * v.k) / 2; v.y = (bh - H * v.k) / 2; apply(); return; }
    const p = svg._pos(id);
    v.x = p ? bw / 2 - p.x * v.k : (bw - W * v.k) / 2;
    v.y = p ? bh / 2 - p.y * v.k : M_;
    apply();
  };
  function render(recenter) {
    const openFamily = (id) => { st.focus = id; st.center = id; anim = "zin"; render(true); };
    svg = drawTree(state.members, meId, pick, { scale: 1, focus: st.focus, onFamily: openFamily });
    W = Number(svg.getAttribute("width")); H = Number(svg.getAttribute("height"));
    world.replaceChildren(svg);
    if (anim) { svg.classList.add(anim); anim = null; }
    // Le cadre prend la hauteur de l'arbre en entier (sans grand vide), dans la limite de l'écran.
    requestAnimationFrame(() => {
      if (box.classList.contains("full")) return;
      const bw = box.clientWidth || 360, need = H * Math.min(1, (bw - 2 * M_) / W) + 2 * M_;
      box.style.height = `${Math.round(Math.max(340, Math.min(need, window.innerHeight * 0.7)))}px`;
      apply();
    });
    const f = st.focus && M(st.focus);
    const sp = f && (f.spouses || []).map(M).filter(Boolean)[0];
    svBox.replaceChildren(savingsPill(f ? { scope: "branch", ref: f.id } : { scope: "all" }));
    banner.replaceChildren(...(f ? [h("div", { class: "centerbar" },
      h("button", { onclick: () => { const back = st.focus; st.focus = null; st.center = back; anim = "zout"; render(true); } }, "← Toute la famille"),
      h("span", {}, "Famille de ", h("b", {}, f.first_name), sp ? [" & ", h("b", {}, sp.first_name)] : null))] : []));
    const shown = svg.querySelectorAll(".node").length;
    info.textContent = `Glissez pour vous déplacer, pincez (ou molette) pour zoomer. Touchez une personne pour ouvrir sa fiche. Touchez le petit rond à côté de quelqu'un de marié pour voir sa famille.`;
    if (recenter) requestAnimationFrame(() => centerOn(st.center, true));
    else apply();
  }

  // Glisser avec un doigt ou la souris, pincer avec deux doigts.
  const pts = new Map();
  let drag = null, moved = false;
  const local = (e) => { const r = box.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  const startGesture = () => {
    const ps = [...pts.values()];
    if (ps.length === 1) drag = { mode: "pan", x: ps[0][0], y: ps[0][1], vx: v.x, vy: v.y };
    else if (ps.length === 2) drag = { mode: "pinch", d: Math.hypot(ps[0][0] - ps[1][0], ps[0][1] - ps[1][1]), k: v.k,
      cx: (ps[0][0] + ps[1][0]) / 2, cy: (ps[0][1] + ps[1][1]) / 2, vx: v.x, vy: v.y };
  };
  box.addEventListener("pointerdown", (e) => {
    if (e.button && e.button !== 0) return;
    pts.set(e.pointerId, local(e)); moved = false; startGesture();
    box.classList.add("grabbing");
  });
  window.addEventListener("pointermove", (e) => {
    if (!pts.has(e.pointerId) || !drag) return;
    pts.set(e.pointerId, local(e));
    const ps = [...pts.values()];
    if (drag.mode === "pan" && ps.length === 1) {
      const dx = ps[0][0] - drag.x, dy = ps[0][1] - drag.y;
      if (Math.abs(dx) + Math.abs(dy) > 6) moved = true;
      if (moved) { v.x = drag.vx + dx; v.y = drag.vy + dy; apply(); }
    } else if (drag.mode === "pinch" && ps.length === 2) {
      moved = true;
      const d = Math.hypot(ps[0][0] - ps[1][0], ps[0][1] - ps[1][1]);
      const cx = (ps[0][0] + ps[1][0]) / 2, cy = (ps[0][1] + ps[1][1]) / 2;
      const k = Math.min(MAX, Math.max(minK(), drag.k * d / drag.d));
      // Le point entre les deux doigts reste sous les doigts.
      v.x = cx - (drag.cx - drag.vx) * (k / drag.k); v.y = cy - (drag.cy - drag.vy) * (k / drag.k); v.k = k; apply();
    }
  });
  const end = (e) => {
    if (!pts.has(e.pointerId)) return;
    pts.delete(e.pointerId);
    if (pts.size) startGesture(); else { drag = null; box.classList.remove("grabbing"); }
  };
  window.addEventListener("pointerup", end);
  window.addEventListener("pointercancel", end);
  // Après un glissement, on n'ouvre pas la fiche par erreur.
  box.addEventListener("click", (e) => { if (moved) { e.stopPropagation(); e.preventDefault(); moved = false; } }, true);
  box.addEventListener("wheel", (e) => {
    e.preventDefault();
    const [cx, cy] = local(e);
    if (e.ctrlKey || e.metaKey || Math.abs(e.deltaY) >= 40 && !e.deltaX) zoomAt(v.k * Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015)), cx, cy);
    else { v.x -= e.deltaX; v.y -= e.deltaY; apply(); }
  }, { passive: false });
  box.addEventListener("dblclick", (e) => { const [cx, cy] = local(e); zoomAt(v.k * 1.6, cx, cy); });
  const zoomBtn = (f) => zoomAt(v.k * f, box.clientWidth / 2, box.clientHeight / 2);
  const full = () => {
    const on = !box.classList.contains("full");
    box.classList.toggle("full", on); document.body.classList.toggle("treefull", on);
    requestAnimationFrame(() => centerOn(st.center, true));
  };
  const tools = h("div", { class: "treetools" },
    h("button", { "aria-label": "Dézoomer", onclick: () => zoomBtn(1 / 1.3) }, "−"),
    h("button", { "aria-label": "Zoomer", onclick: () => zoomBtn(1.3) }, "+"),
    h("button", { "aria-label": "Voir tout l'arbre", onclick: () => centerOn(st.center, true) }, "◎"),
    h("button", { "aria-label": "Plein écran", onclick: full }, "⛶"));
  box.append(tools, h("button", { class: "treeadd", "aria-label": "Ajouter un membre de la famille", onclick: () => addMemberSheet() }, h("span", {}, "+"), "Ajouter"));
  // Le cadre ne doit jamais défiler tout seul (Safari le fait en ouvrant ou fermant une fenêtre) : on se déplace seulement avec le zoom.
  box.addEventListener("scroll", () => { if (box.scrollLeft || box.scrollTop) { box.scrollLeft = 0; box.scrollTop = 0; } });
  window.addEventListener("keydown", (e) => { if (e.key === "Escape" && box.classList.contains("full")) full(); });
  window.addEventListener("resize", () => { if (box.isConnected && svg) apply(); });
  window.addEventListener("hashchange", () => document.body.classList.remove("treefull"), { once: true });

  const results = h("div", { class: "wrapchips", style: "margin-top:8px" });
  const search = h("input", { class: "field", type: "search", placeholder: "Chercher quelqu'un (prénom)", "aria-label": "Chercher quelqu'un dans l'arbre", oninput: () => {
    const q = norm(search.value.trim());
    results.replaceChildren(...(q ? state.members.filter((m) => norm(fullName(m)).includes(q)).slice(0, 6).map((m) =>
      h("button", { class: "chip", onclick: () => { goTo(m.id); search.value = ""; results.replaceChildren(); } }, m.first_name, m.relation && m.relation !== "Moi" ? ` · ${m.relation.toLowerCase()}` : "")) : []));
  } });
  // Aller à quelqu'un : dans toute la famille si on l'y voit, sinon dans le foyer qui le contient.
  const goTo = (id) => {
    st.center = id;
    for (const focus of [null, ...homesOf(id)]) {
      if (familyView(state.members, meId, focus).shown.has(id)) { st.focus = focus; break; }
    }
    render(false);
    requestAnimationFrame(() => { v.k = Math.max(fitK(), 1); centerOn(id, false); });
  };
  // Les foyers qui peuvent contenir quelqu'un : le sien, puis celui de ses parents, grands-parents…
  const homesOf = (id) => {
    const out = [], x0 = M(id);
    if (x0 && (x0.spouses?.length || state.members.some((k) => k.father_id === id || k.mother_id === id))) out.push(id);
    for (let x = x0; x; ) {
      const ps = [x.father_id, x.mother_id].map(M).filter(Boolean);
      const blood = ps.find((p) => p.father_id || p.mother_id) || ps[0];
      if (blood) out.push(blood.id);
      x = blood;
    }
    return out;
  };
  render(true);
  const me = M(meId);
  return [
    birthdayBanner(),
    banner,
    svBox,
    box,
    h("div", { class: "legend" }, h("span", {}, h("i", { class: "me" }), "Moi"), h("span", {}, h("i", { style: "background:#d6f0e0" }), h("i", { style: "background:#d6e7fa;margin-left:-4px" }), h("i", { style: "background:#fadbe5;margin-left:-4px" }), "Une couleur par famille"), h("span", {}, h("i", { class: "dead" }), "Décédé")),
    info, search, results,
    h("button", { class: "btn", onclick: () => birthSheet() }, "👶 Annoncer une naissance"),
    h("button", { class: "btn sec", style: "margin-top:10px", onclick: () => addMemberSheet() }, "+ Ajouter un membre de la famille"),
  ];
}

function norm(t) { return (t || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, ""); }

export async function viewPerson(id) {
  await loadMembers();
  let p;
  try { p = await api.get(`/api/members/${id}`); } catch (e) { return errBox(e); }
  const isMe = p.id === state.me.member.id;
  const rel = (label, ids) => ids.length ? [h("dt", {}, label), h("dd", {}, h("div", { class: "people" }, ids.map(personChip)))] : [];
  const infos = [];
  const priv = new Set(p.private_fields || []);
  const lock = (k) => (p.can_edit && priv.has(k) ? h("span", { class: "privtag" }, "🔒 privé") : null);
  const info = (k, label, value) => { if (value) infos.push(h("dt", {}, label), h("dd", {}, value, lock(k))); };
  info("birth_date", "Naissance", frDate(p.birth_date));
  info("birth_place", "Lieu de naissance", p.birth_place);
  if (p.death_date || p.deceased) infos.push(h("dt", {}, "Décès"), h("dd", {}, frDate(p.death_date) || "Oui"));
  if (p.birth_name) infos.push(h("dt", {}, "Nom de naissance"), h("dd", {}, p.birth_name));
  info("city", "Habite à", p.city);
  if (p.username) infos.push(h("dt", {}, "Identifiant"), h("dd", {}, h("b", { style: "user-select:all" }, p.username), isMe ? "" : h("small", { class: "muted" }, " · pour se connecter")));
  info("job", "Métier", p.job);
  info("phone", "Téléphone", p.phone && h("a", { href: `tel:${p.phone.replace(/\s/g, "")}` }, p.phone));
  info("email", "E-mail", p.email && h("a", { href: `mailto:${p.email}` }, p.email));
  // Les actions, rangées en quelques petits boutons ; chacun ouvre un menu court.
  const menu = (title, items) => {
    const list = items.filter(Boolean);
    const close = sheet(h("h2", {}, title), h("div", { class: "menulist" }, list.map(([ic, label, fn, danger]) =>
      h("button", { class: `menuitem ${danger ? "danger" : ""}`, onclick: () => { close(); fn(); } }, h("span", { class: "mi" }, ic), label))),
      h("button", { class: "btn ghost", onclick: () => close() }, "Fermer"));
  };
  const growUp = async () => {
    if (!await ask(p.child ? `${p.first_name} est assez grand pour avoir son compte ? Sa fiche deviendra la sienne.`
      : `Créer le compte de ${p.first_name} ? Vous aurez son identifiant et un mot de passe provisoire à lui envoyer. Il complétera sa fiche lui-même.`)) return;
    try {
      const r = await api.post(`/api/family/${p.id}/account`, {});
      const text = `Bienvenue sur MemoDoc ! Adresse : ${location.origin}/ · Identifiant : ${r.username} · Mot de passe provisoire : ${r.password}. Je te donne le code de sécurité à part.`;
      const btn = navigator.share ? h("button", { class: "chip", onclick: () => navigator.share({ title: "MemoDoc", text }).catch(() => {}) }, "Envoyer")
        : h("button", { class: "chip", onclick: async () => { await navigator.clipboard?.writeText(text); toast("Copié"); } }, "Copier");
      sheet(h("div", {}, h("h2", {}, `Le compte de ${p.first_name}`), accountBox(r, btn)));
    } catch (e) { toast(e.message); }
  };
  const remove = async () => {
    if (!await ask(`Retirer ${p.first_name} de l'arbre ?`)) return;
    try { await api.del(`/api/members/${p.id}`); toast("Personne retirée"); location.hash = "#/arbre"; } catch (e) { toast(e.message); }
  };
  const admin = state.me.is_admin;
  const accountItems = [
    admin && !p.has_account && p.child ? ["🎓", `Créer le compte de ${p.first_name} (il a grandi)`, growUp] : null,
    admin && !p.has_account && !p.child && !p.deceased ? ["🔑", `Créer le compte de ${p.first_name} (identifiant et mot de passe)`, growUp] : null,
    admin && !p.has_account && !p.child && !p.deceased ? ["✉️", `Envoyer une invitation à ${p.first_name} (il crée lui-même son compte)`, () => inviteSheet(p)] : null,
    admin && p.has_account && p.user_id && !isMe ? ["🔑", `Nouveau mot de passe pour ${p.first_name}`, async () => {
      if (!await ask(`Donner un mot de passe provisoire à ${p.first_name} ? Son ancien mot de passe ne marchera plus.`)) return;
      try {
        const r = await api.post(`/api/accounts/${p.user_id}/reset`);
        sheet(h("h2", {}, "Mot de passe provisoire"), h("p", {}, `Donnez-les à ${p.first_name}. Il changera le mot de passe dans ses réglages.`),
          h("div", { class: "linkbox" }, `Identifiant : ${p.username}`), h("div", { class: "linkbox", style: "margin-top:8px;user-select:all" }, `Mot de passe : ${r.temporary_password}`));
      } catch (x) { toast(x.message); }
    }] : null,
    admin && !isMe ? ["🗑", p.has_account ? "Supprimer ce profil (doublon…)" : "Retirer de l'arbre", () => deleteProfileSheet(p), true] : null,
  ].filter(Boolean);
  const tile = (ic, label, fn) => h("button", { class: "acttile", onclick: fn }, h("span", { class: "ai" }, ic), h("span", {}, label));
  const actions = [h("div", { class: "acttiles" },
    tile("🌳", "Arbre", () => { state.tree = { focus: (p.spouses.length || p.children.length) ? p.id : null, center: p.id }; location.hash = "#/arbre"; }),
    !isMe && p.has_account ? tile("💬", "Écrire", () => { location.hash = `#/chat/${dmKey(state.me.member.id, p.id)}`; }) : null,
    tile("➕", "Ajouter", () => addMemberSheet(p.id)),
    p.can_edit ? tile("✏️", "Modifier", () => menu(isMe ? "Ma fiche" : `La fiche de ${p.first_name}`, [
      ["✏️", "Modifier les informations", () => editPerson(p)],
      ["📷", "Changer la photo", () => photoSheet(p)],
      ["👁", isMe ? "Ce que la famille voit" : "Infos visibles par la famille", () => privacySheet(p, isMe)],
      admin ? ["🌳", "Changer sa place dans l'arbre", () => placeSheet(p)] : null,
    ])) : null,
    accountItems.length ? tile("⋯", "Plus", () => menu(p.first_name, accountItems)) : null)];
  return [
    h("div", { class: "prof" }, p.can_edit ? h("button", { class: "avbtn", "aria-label": "Changer la photo", onclick: () => photoSheet(p) }, av(p, "big"), h("span", { class: "avedit" }, "📷")) : av(p, "big"), h("div", {}, h("h2", {}, fullName(p)),
      h("div", { class: "muted" }, [p.relation, years(p), p.has_account ? "a un compte" : p.child ? "enfant · fiche gérée par la famille proche" : p.deceased ? null : "pas encore de compte"].filter(Boolean).join(" · ")))),
    ...actions,
    infos.length ? h("div", { class: "card" }, h("dl", { class: "rel", style: "margin:0" }, infos)) : null,
    p.notes ? h("div", { class: "hint" }, p.notes, lock("notes")) : null,
    lazy(infosPart(p, isMe)),
    isMe ? lazy(mySavings()) : null,
    !p.can_edit && p.hidden_count ? h("p", { class: "muted small" }, `🔒 ${p.first_name} garde ${p.hidden_count > 1 ? p.hidden_count + " infos" : "une info"} pour ${p.sex === "F" ? "elle" : "lui"}.`) : null,
    h("h2", {}, isMe ? "Mes documents" : `Documents de ${p.first_name}`),
    (() => {
      const normal = h("div", {}, isMe ? recentPart(p.documents) : null,
        isMe && p.documents.length ? h("h3", { style: "margin:16px 0 8px" }, "📁 Par dossier") : null,
        p.documents.length ? docsByFolder(p.documents) : h("div", { class: "hint" }, "Aucun document visible pour vous."));
      const sb = searchBar({ person: p.id, placeholder: isMe ? "Chercher dans mes documents et infos" : `Chercher chez ${p.first_name}`,
        onQuery: (on) => { normal.hidden = on; } });
      return [sb.bar, sb.results, normal];
    })(),
    h("h2", {}, "Sa famille"),
    h("div", { class: "card" }, h("dl", { class: "rel", style: "margin:0" },
      rel("Parents", p.parents), rel(p.spouses.length > 1 ? "Conjoints" : "Conjoint", p.spouses), rel("Frères et sœurs", p.siblings), rel("Enfants", p.children)),
      !p.parents.length && !p.spouses.length && !p.siblings.length && !p.children.length ? h("p", { class: "muted", style: "margin:0" }, "Pas encore de liens dans l'arbre.") : null),
  ];
}

// « Mes informations » : numéros et renseignements gardés sans document (TFN, ABN, contacts…),
// rangés dans un ou plusieurs dossiers choisis par la personne.
const INFO_SUGG = ["TFN", "ABN", "Medicare", "Numéro de passeport", "Permis de conduire", "BSB", "Numéro de compte", "IBAN", "myGov", "Mutuelle"];

function infoRow(i, p, { showPerson = false } = {}) {
  const copy = async (t) => { try { await navigator.clipboard.writeText(t); toast("Copié"); } catch { toast("Appuyez longuement sur la valeur pour la copier"); } };
  const mask = (v) => (v.length <= 4 ? "••••" : "•".repeat(Math.min(8, v.length - 4)) + v.slice(-4));
  const contact = i.category === "contacts";
  const tel = contact && /^[+\d][\d\s().-]{5,}$/.test(i.value);
  let shown = contact;
  // Toucher la valeur la montre ou la cache ; le reste est dans le menu « ⋯ ».
  const val = h("button", { class: "infoval", title: "Voir / cacher", onclick: () => { shown = !shown; xfade(val, shown ? i.value : mask(i.value)); } }, contact ? i.value : mask(i.value));
  const where = [showPerson && i.person_name, ...(i.folders || []).map((f) => `📁 ${f.name}`), i.shared ? "👪 famille" : "🔒 privé"].filter(Boolean).join(" · ");
  const del = async () => {
    if (!(await ask(`Supprimer « ${i.label} » ?`))) return;
    rowEl?.classList.add("gone");   // disparaît tout de suite, le serveur suit
    try { await api.del(`/api/infos/${i.id}`); toast("Information supprimée"); } catch (x) { rowEl?.classList.remove("gone"); toast(x.message); return; }
    rerender();
  };
  const more = () => {
    const items = [
      contact ? null : ["👁", shown ? "Cacher" : "Voir", () => { shown = !shown; xfade(val, shown ? i.value : mask(i.value)); }],
      ["📎", "Copier", () => copy(i.value)],
      tel ? ["📲", "Appeler", () => { location.href = `tel:${i.value.replace(/[^\d+]/g, "")}`; }] : null,
      i.mine ? ["✏️", "Modifier", () => infoSheet(p || { id: i.member_id }, i)] : null,
      i.mine ? ["🗑", "Supprimer", del, true] : null,
    ].filter(Boolean);
    const close = sheet(h("h2", {}, i.label), i.note ? h("p", { class: "small muted", style: "margin-top:0" }, i.note) : null,
      h("div", { class: "menulist" }, items.map(([ic, label, fn, danger]) =>
        h("button", { class: `menuitem ${danger ? "danger" : ""}`, onclick: () => { close(); fn(); } }, h("span", { class: "mi" }, ic), label))),
      h("button", { class: "btn ghost", onclick: () => close() }, "Fermer"));
  };
  let rowEl;
  rowEl = h("div", { class: "inforow compact" },
    h("div", { class: "infomain" },
      h("b", {}, contact ? `📇 ${i.label}` : i.label), val,
      h("small", { class: "muted" }, where)),
    h("button", { class: "infomore", "aria-label": `Options pour ${i.label}`, onclick: more }, "⋯"));
  return longPress(rowEl, more);
}

async function infosPart(p, isMe) {
  const r = await api.get(`/api/members/${p.id}/infos`);
  if (!r.infos.length && !r.can_add) return null;
  // Comme dans un dossier : une seule ligne « Informations », qui se déroule quand on la touche.
  const list = h("div", { class: "infofold", hidden: true },
    r.infos.length ? h("div", { class: "card", style: "margin-top:8px" }, r.infos.map((i) => infoRow(i, p)))
      : h("p", { class: "small muted", style: "margin:8px 0 0" },
        "Gardez ici vos numéros importants sans avoir besoin d'un document : TFN, ABN, Medicare, passeport, contacts… Rangez-les dans vos dossiers. Ils restent privés et sont gardés chiffrés."),
    r.can_add ? h("button", { class: "btn ghost", style: "margin-top:8px", onclick: () => infoSheet(p, null) }, "＋ Ajouter une information") : null);
  const btn = h("button", { class: "card infobtn", onclick: () => { list.hidden = !list.hidden; btn.classList.toggle("open", !list.hidden); } },
    h("b", {}, "🔢 Informations"), h("span", { class: "muted small" }, r.infos.length ? `${r.infos.length} · ${isMe ? "mes numéros et contacts" : "numéros et contacts"}` : "TFN, ABN, contacts… sans document"), h("em", {}, "›"));
  return [h("h2", {}, isMe ? "Mes informations" : `Informations de ${p.first_name}`), btn, list];
}

// Choisir un ou plusieurs dossiers (avec la possibilité d'en créer un). Renvoie { el, ids() }.
async function folderPicker(selected = [], { exclude = () => null } = {}) {
  let tops = (await api.get("/api/folders")).folders;
  const chosen = [...selected];
  const box = h("div");
  // Seulement les grands dossiers (Identité, Logement…) et les sous-dossiers créés par la famille.
  const nameOf = (id) => { for (const t of tops) { if (t.id === id) return t.name; for (const c of t.children) if (c.id === id) return c.name === t.name ? c.name : `${t.name} › ${c.name}`; } return "?"; };
  const options = () => tops.flatMap((t) => [{ id: t.id, label: t.name },
    ...t.children.filter((c) => c.custom && c.name !== t.name).map((c) => ({ id: c.id, label: `      ↳ ${c.name}` }))]);
  const render = () => {
    const ex = exclude();
    const sel = h("select", { class: "field", onchange: async () => {
      if (sel.value === "new") {
        const r = await folderSheet(tops);
        if (r) { tops = (await api.get("/api/folders")).folders; if (!chosen.includes(r.id)) chosen.push(r.id); }
      } else if (sel.value) chosen.push(Number(sel.value));
      render();
    } }, h("option", { value: "" }, chosen.length ? "＋ Ajouter un autre dossier…" : "＋ Choisir un dossier…"),
      options().filter((o) => !chosen.includes(o.id) && o.id !== ex).map((o) => h("option", { value: o.id }, o.label)),
      h("option", { value: "new" }, "➕ Créer un nouveau dossier…"));
    box.replaceChildren(
      chosen.length ? h("div", { class: "wrapchips", style: "margin-bottom:8px" }, chosen.filter((id) => id !== ex).map((id) =>
        h("button", { type: "button", class: "chip on", title: "Retirer", onclick: () => { chosen.splice(chosen.indexOf(id), 1); render(); } }, `📁 ${nameOf(id)} ✕`))) : "",
      sel);
  };
  render();
  return { el: box, ids: () => chosen.filter((id) => id !== exclude()), refresh: render };
}

async function infoSheet(p, i, preset = [], { choosePerson = false } = {}) {
  if (choosePerson) await loadMembers();
  const who = choosePerson ? h("select", { class: "field" }, state.members.filter((m) => !m.deceased).sort((a, b) =>
    (b.id === state.me.member.id) - (a.id === state.me.member.id) || a.first_name.localeCompare(b.first_name))
    .map((m) => h("option", { value: m.id, selected: m.id === p.id }, fullName(m) + (m.id === state.me.member.id ? " (moi)" : "")))) : null;
  let contact = i?.category === "contacts";
  const label = h("input", { class: "field", required: true, maxlength: 80, value: i?.label || "" });
  const value = h("input", { class: "field", required: true, maxlength: 5000, autocomplete: "off", autocapitalize: "off", spellcheck: false, value: i?.value || "" });
  const note = h("input", { class: "field", maxlength: 500, placeholder: "ex. donné par l'ATO en 2024", value: i?.note || "" });
  const shared = h("input", { type: "checkbox", checked: !!i?.shared });
  const picker = await folderPicker(i ? i.folders.map((f) => f.id) : preset);
  const kind = h("div", { class: "wrapchips" });
  const sugg = h("div", { class: "wrapchips" });
  const lblName = h("label", { class: "lbl" });
  const lblVal = h("label", { class: "lbl" });
  const refresh = () => {
    kind.replaceChildren(...[[false, "🔢 Numéro ou info"], [true, "📇 Contact"]].map(([c, l]) =>
      h("button", { type: "button", class: `chip ${contact === c ? "on" : ""}`, onclick: () => { contact = c; refresh(); } }, l)));
    lblName.textContent = contact ? "Nom du contact" : "Nom";
    lblVal.textContent = contact ? "Numéro de téléphone ou e-mail" : "Numéro ou information";
    label.placeholder = contact ? "ex. Comptable, Dr Martin" : "ex. TFN";
    value.placeholder = contact ? "ex. +61 400 000 000" : "Le numéro ou l'information";
    value.inputMode = contact ? "tel" : "text";
    const chipOf = (t) => h("button", { type: "button", class: "chip", onclick: () => { label.value = t; value.focus(); } }, t);
    const more = h("button", { type: "button", class: "chip ghostchip", onclick: () => { more.replaceWith(...INFO_SUGG.slice(5).map(chipOf)); } }, "Autres…");
    sugg.replaceChildren(...(contact ? [] : [...INFO_SUGG.slice(0, 5).map(chipOf), more]));
  };
  refresh();
  const close = sheet(h("form", { onsubmit: async (e) => {
    e.preventDefault();
    const body = { category: contact ? "contacts" : "autre", label: label.value, value: value.value, note: note.value, shared: shared.checked, folder_ids: picker.ids() };
    try {
      if (i) await api.put(`/api/infos/${i.id}`, body); else await api.post(`/api/members/${who ? who.value : p.id}/infos`, body);
      close(); toast("Information enregistrée"); rerender();
    } catch (err) { toast(err.message); }
  } }, h("h2", {}, i ? "Modifier l'information" : "Nouvelle information"),
    kind, who ? [h("label", { class: "lbl" }, "Dans la fiche de"), who] : null, lblName, label, sugg, lblVal, value,
    h("label", { class: "lbl" }, "Dans quels dossiers ? ", h("small", { class: "muted" }, "(un ou plusieurs)")), picker.el,
    h("label", { class: "lbl" }, "Note (facultatif)"), note,
    h("div", { class: "set", style: "margin-top:12px" }, h("span", {}, "Visible par la famille"), h("label", { class: "switch" }, shared, h("span", {}))),
    h("p", { class: "small muted", style: "margin:4px 0 12px" }, "Sinon, vous seul la voyez. Elle est gardée chiffrée."),
    h("button", { class: "btn", type: "submit" }, "Enregistrer")));
}

// « Récents » : documents ouverts sur cet appareil et documents ajoutés ces derniers temps.
const SEEN_KEY = "miff-recents";
function rememberSeen(d) {
  try {
    const keep = ["id", "title", "folder_name", "parent_folder_name", "person_id", "person_name", "year", "visibility", "targets", "mine", "owner_name", "created_at", "expires_on"];
    const item = Object.fromEntries(keep.map((k) => [k, d[k]]));
    const list = JSON.parse(localStorage.getItem(SEEN_KEY) || "[]").filter((x) => x.d.id !== d.id);
    list.unshift({ t: Date.now(), d: item });
    localStorage.setItem(SEEN_KEY, JSON.stringify(list.slice(0, 20)));
  } catch { /* stockage plein : tant pis */ }
}
function recentPart(docs) {
  let seen = [];
  try { seen = JSON.parse(localStorage.getItem(SEEN_KEY) || "[]"); } catch {}
  const at = (iso) => new Date(String(iso).replace(" ", "T") + "Z").getTime() || 0;
  const items = new Map();
  for (const d of docs) if (!d.locked && d.created_at) items.set(d.id, { t: at(d.created_at), d, why: "ajouté" });
  for (const x of seen) { const cur = items.get(x.d.id); if (!cur || x.t > cur.t) items.set(x.d.id, { t: x.t, d: cur ? cur.d : x.d, why: "ouvert" }); }
  const list = [...items.values()].sort((a, b) => b.t - a.t).slice(0, 5);
  if (!list.length) return null;
  return [h("h3", { style: "margin:4px 0 8px" }, "🕘 Récents"), h("div", { class: "card" }, list.map((x) => docRow(x.d)))];
}

// Mots-clés d'un document (« identité », « Australie »…) : on les tape, ou on touche une suggestion.
const KW_SUGG = ["Identité", "Impôts", "Banque", "Santé", "Travail", "Logement", "École", "Voiture", "Australie", "Important"];
function keywordPicker(initial = []) {
  let words = [...initial];
  const chips = h("div", { class: "wrapchips" });
  const sugg = h("div", { class: "wrapchips" });
  const input = h("input", { class: "field", placeholder: "Taper un mot-clé puis Entrée", enterkeyhint: "done",
    onkeydown: (e) => { if (e.key === "Enter" || e.key === ",") { e.preventDefault(); add(input.value); } },
    onblur: () => add(input.value) });
  function add(v) {
    for (const w of String(v).split(",").map((x) => x.trim()).filter(Boolean))
      if (!words.some((o) => o.toLowerCase() === w.toLowerCase())) words.push(w.slice(0, 40));
    input.value = ""; draw();
  }
  function draw() {
    chips.replaceChildren(...words.map((w) => h("button", { type: "button", class: "chip on", title: "Retirer", onclick: () => { words = words.filter((x) => x !== w); draw(); } }, `${w} ✕`)));
    const left = KW_SUGG.filter((k) => !words.some((w) => w.toLowerCase() === k.toLowerCase())).slice(0, 5);
    sugg.replaceChildren(...left.map((k) => h("button", { type: "button", class: "chip ghostchip", onclick: () => add(k) }, `＋ ${k}`)));
  }
  draw();
  return { el: h("div", {}, chips, input, sugg), words: () => { add(input.value); return words; } };
}

// Une recherche pour les documents ET les informations : « ABN » montre l'info ABN et les documents qui en parlent
// (titre, mots-clés, dossier, personne, texte lu). Sans accents, avec petites fautes de frappe permises.
function searchBar({ scope = "all", person = null, placeholder = "Rechercher un document ou une info (ex. ABN, passeport…)", onQuery }) {
  const results = h("div");
  let n = 0;
  const run = debounce(async () => {
    const q = input.value.trim(), my = ++n;
    onQuery?.(!!q);
    if (!q) { results.replaceChildren(); return; }
    let r;
    try { r = await api.get(`/api/search?q=${encodeURIComponent(q)}&scope=${typeof scope === "function" ? scope() : scope}${person ? `&person=${person}` : ""}`); }
    catch (e) { if (my === n) results.replaceChildren(errBox(e)); return; }
    if (my !== n) return;
    results.replaceChildren(...[
      r.infos.length ? [h("h3", { style: "margin:14px 0 6px" }, `🔢 Informations (${r.infos.length})`),
        h("div", { class: "card", style: "margin-top:0" }, r.infos.map((i) => infoRow(i, { id: i.member_id }, { showPerson: !person })))] : null,
      r.docs.length ? [h("h3", { style: "margin:14px 0 6px" }, `📄 Documents (${r.docs.length})`), h("div", { class: "card", style: "margin-top:0" }, r.docs.map(docRow))] : null,
      !r.infos.length && !r.docs.length ? h("div", { class: "empty" }, `Rien trouvé pour « ${q} ». Essayez un autre mot, ou ajoutez des mots-clés à vos documents.`) : null].flat().filter(Boolean));
  }, 250);
  const input = h("input", { type: "search", placeholder, "aria-label": "Rechercher", oninput: run });
  return { bar: h("label", { class: "searchbar", style: "margin-top:12px" }, icon("search"), input), results, input };
}

// Documents d'une fiche rangés par dossier (Identité, Logement…) : on touche un dossier pour l'ouvrir.
function docsByFolder(docs) {
  const groups = new Map();
  for (const d of docs) {
    const k = d.parent_folder_name || d.folder_name || "Autres";
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(d);
  }
  return h("div", { class: "card" }, [...groups.entries()].map(([name, ds], i) =>
    h("details", { class: "fgroup" },
      h("summary", { class: "frow" }, folderIcon(i), h("span", {}, h("b", {}, name),
        h("small", {}, [...new Set(ds.map((d) => d.folder_name).filter((n) => n && n !== name))].join(", "))), h("em", {}, ds.length)),
      h("div", { class: "fgroupdocs" }, ds.map(docRow)))));
}

// Supprimer une fiche, par exemple quelqu'un qui s'est inscrit deux fois. On choisit la bonne fiche à garder :
// ses documents, ses informations (et son compte, si la bonne fiche n'en a pas) y passent.
async function deleteProfileSheet(p) {
  await loadMembers();
  let info;
  try { info = await api.get(`/api/members/${p.id}/delete-info`); } catch (x) { toast(x.message); return; }
  const same = (m) => m.first_name.trim().toLowerCase() === p.first_name.trim().toLowerCase();
  const others = state.members.filter((m) => m.id !== p.id).sort((a, b) => same(b) - same(a) || a.first_name.localeCompare(b.first_name));
  const keep = h("select", { class: "field" }, h("option", { value: "" }, "Aucune : tout supprimer avec cette fiche"),
    others.map((m) => h("option", { value: m.id, selected: same(m) && others.filter(same).length === 1 }, `${fullName(m)}${m.has_account ? " (a un compte)" : ""}`)));
  const what = [info.has_account ? `son compte (identifiant ${info.username})` : null, info.docs_about + info.docs_owned ? `${info.docs_about + info.docs_owned} document(s)` : null,
    info.infos ? `${info.infos} information(s)` : null].filter(Boolean);
  const err = h("div");
  const close = sheet(h("h2", {}, `Supprimer la fiche de ${p.first_name}`),
    h("p", { class: "small" }, what.length ? `Cette fiche a : ${what.join(", ")}.` : "Cette fiche n'a ni compte, ni document."),
    h("label", { class: "lbl" }, "C'est un doublon de… (la bonne fiche, qu'on garde)"), keep,
    h("p", { class: "small muted" }, "Si vous choisissez la bonne fiche, tout ce qui est ci-dessus y passe, ainsi que les liens de famille qui lui manquent. Sinon, tout est effacé."),
    err,
    h("button", { class: "btn danger", onclick: async () => {
      const into = Number(keep.value) || null;
      if (!await ask(into ? `Supprimer cette fiche et tout reporter sur ${fullName(others.find((m) => m.id === into))} ?` : `Supprimer la fiche de ${p.first_name} et tout ce qu'elle contient ? On ne peut pas revenir en arrière.`)) return;
      try { await api.del(`/api/members/${p.id}${into ? `?into=${into}` : ""}`); close(); toast("Fiche supprimée"); state.members = null; location.hash = into ? `#/personne/${into}` : "#/arbre"; }
      catch (x) { err.replaceChildren(errBox(x)); }
    } }, "Supprimer cette fiche"),
    h("button", { class: "btn ghost", onclick: () => close() }, "Annuler"));
}

// Corriger la place d'une personne dans l'arbre (ex. ajoutée comme mère alors que c'est l'épouse).
function placeSheet(p) {
  const F = p.sex === "F";
  const rels = [["spouse", F ? "Épouse de" : p.sex === "M" ? "Époux de" : "Conjoint(e) de"], ["child", F ? "Fille de" : p.sex === "M" ? "Fils de" : "Enfant de"],
    ["parent", F ? "Mère de" : "Père de"], ["sibling", F ? "Sœur de" : p.sex === "M" ? "Frère de" : "Frère ou sœur de"]];
  let rel = "spouse";
  const relBox = h("div", { class: "wrapchips" });
  const renderRel = () => relBox.replaceChildren(...rels.map(([k, l]) => h("button", { type: "button", class: `chip ${rel === k ? "on" : ""}`, onclick: () => { rel = k; renderRel(); } }, l)));
  renderRel();
  const who = h("select", { class: "field" }, state.members.filter((m) => m.id !== p.id).sort((a, b) =>
    (b.id === state.me.member.id) - (a.id === state.me.member.id) || a.first_name.localeCompare(b.first_name))
    .map((m) => h("option", { value: m.id }, fullName(m) + (m.id === state.me.member.id ? " (moi)" : ""))));
  const names = (ids) => ids.map((i) => M(i)?.first_name).filter(Boolean).join(", ");
  const lost = [
    p.parents.length ? `${F ? "fille" : "enfant"} de ${names(p.parents)}` : "",
    p.spouses.length ? `${F ? "conjointe" : "conjoint"} de ${names(p.spouses)}` : "",
    p.children.length ? `${F ? "mère" : "parent"} de ${names(p.children)}` : "",
  ].filter(Boolean);
  const err = h("div");
  const close = sheet(h("h2", {}, `Place de ${p.first_name} dans l'arbre`),
    lost.length ? h("div", { class: "hint" }, `Aujourd'hui, ${p.first_name} est ${lost.join(" ; ")}. Ces liens seront retirés et remplacés par le nouveau.`) : null,
    h("label", { class: "lbl" }, `${p.first_name} est`), relBox,
    who, err,
    h("button", { class: "btn", onclick: async (e) => {
      e.target.disabled = true;
      try {
        await api.post(`/api/members/${p.id}/place`, { relation: rel, to: Number(who.value) });
        close(); await loadMembers(); toast("Arbre corrigé"); window.dispatchEvent(new HashChangeEvent("hashchange"));
      } catch (x) { err.replaceChildren(errBox(x)); e.target.disabled = false; }
    } }, "Enregistrer"),
    h("button", { class: "btn ghost", onclick: () => close() }, "Annuler"));
}

const INFO_LABELS = [["birth_date", "Date de naissance"], ["birth_place", "Lieu de naissance"], ["city", "Ville"], ["job", "Métier"],
  ["phone", "Téléphone"], ["email", "E-mail"], ["notes", "Notes, souvenirs"]];

function memberBody(p, extra = {}) {
  const k = ["first_name", "last_name", "birth_name", "sex", "birth_date", "birth_place", "death_date", "deceased", "notes",
    "phone", "email", "city", "job", "father_id", "mother_id"];
  return { ...Object.fromEntries(k.map((x) => [x, p[x] ?? ""])), father_id: p.father_id, mother_id: p.mother_id, deceased: !!p.deceased, ...extra };
}

function privacySheet(p, isMe) {
  const priv = new Set(p.private_fields || []);
  const boxes = INFO_LABELS.map(([k, label]) => {
    const cb = h("input", { type: "checkbox", checked: !priv.has(k) });
    cb.dataset.k = k;
    return h("label", { class: "privrow" }, h("span", {}, h("b", {}, label), h("small", { class: "muted" }, p[k] ? (k === "birth_date" ? frDate(p[k]) : String(p[k]).slice(0, 40)) : "pas rempli")), cb);
  });
  const err = h("div");
  const close = sheet(h("h2", {}, isMe ? "Ce que la famille voit" : `Infos de ${p.first_name} visibles par la famille`),
    h("p", { class: "muted" }, "Coché : toute la famille le voit sur ta fiche. Décoché : seulement toi (et l'administrateur)."),
    h("div", { class: "card" }, boxes),
    err,
    h("button", { class: "btn", onclick: async () => {
      const private_fields = boxes.map((b) => b.querySelector("input")).filter((c) => !c.checked).map((c) => c.dataset.k);
      try { await api.patch(`/api/members/${p.id}`, memberBody(p, { private_fields })); close(); toast("C'est enregistré"); window.dispatchEvent(new HashChangeEvent("hashchange")); }
      catch (x) { err.replaceChildren(errBox(x)); }
    } }, "Enregistrer"),
    h("button", { class: "btn ghost", onclick: () => close() }, "Annuler"));
}

function childDefaults(p) {
  const o = {};
  if (p.sex === "F") o.mother_id = p.id; else o.father_id = p.id;
  const sp = p.spouses[0];
  if (sp) { const s = M(sp); if (s) { if (p.sex === "F") o.father_id = s.id; else o.mother_id = s.id; } }
  return o;
}

function editPerson(p, preset = {}) {
  const isNew = !p;
  p = p || { first_name: "", last_name: "", birth_name: "", sex: "", birth_date: "", birth_place: "", death_date: "", deceased: false, notes: "", phone: "", email: "", city: "", job: "", father_id: null, mother_id: null, ...preset };
  const f = {};
  const field = (k, label, attrs = {}) => [h("label", { class: "lbl", for: "e-" + k }, label), (f[k] = h("input", { class: "field", id: "e-" + k, value: p[k] || "", ...attrs }))];
  const peopleSelect = (k, sex) => {
    f[k] = h("select", { class: "field", id: "e-" + k }, h("option", { value: "" }, "Inconnu(e)"),
      state.members.filter((m) => m.id !== p.id && (!m.sex || m.sex === sex)).sort((a, b) => a.first_name.localeCompare(b.first_name))
        .map((m) => h("option", { value: m.id, selected: p[k] === m.id }, fullName(m))));
    return f[k];
  };
  let title = isNew ? "Ajouter une personne" : `Modifier ${p.first_name}`;
  if (preset.parent_of) title = `Ajouter un parent de ${M(preset.parent_of)?.first_name}`;
  if (preset.spouse_of) title = `Ajouter le conjoint de ${M(preset.spouse_of)?.first_name}`;
  if (preset.sibling_of) title = `Ajouter un frère ou une sœur`;
  const err = h("div");
  const showParents = !preset.parent_of && !preset.sibling_of && !preset.spouse_of;
  const close = sheet(h("form", { onsubmit: async (e) => {
    e.preventDefault();
    const body = {
      first_name: f.first_name.value, last_name: f.last_name.value, birth_name: f.birth_name.value, sex: f.sex.value,
      birth_date: f.birth_date.value, birth_place: f.birth_place.value, death_date: f.death_date.value, deceased: f.deceased.checked,
      child: f.child ? f.child.checked && !f.deceased.checked : undefined,
      notes: f.notes.value, phone: f.phone.value, email: f.email.value, city: f.city.value, job: f.job.value,
      father_id: showParents ? (Number(f.father_id.value) || null) : p.father_id,
      mother_id: showParents ? (Number(f.mother_id.value) || null) : p.mother_id,
      parent_of: preset.parent_of, spouse_of: preset.spouse_of, sibling_of: preset.sibling_of,
    };
    try {
      if (isNew) {
        const r = await api.post("/api/members", body); close();
        location.hash = `#/personne/${r.id}`;
        if (f.account && f.account.checked && !body.child && !body.deceased) {
          // Le compte est créé tout de suite : identifiant, mot de passe provisoire et code de sécurité.
          try {
            const a = await api.post(`/api/family/${r.id}/account`, {});
            const text = `Bienvenue sur MemoDoc ! Adresse : ${location.origin}/ · Identifiant : ${a.username} · Mot de passe provisoire : ${a.password}. Je te donne le code de sécurité à part.`;
            const btn = navigator.share ? h("button", { class: "chip", onclick: () => navigator.share({ title: "MemoDoc", text }).catch(() => {}) }, "Envoyer")
              : h("button", { class: "chip", onclick: async () => { await navigator.clipboard?.writeText(text); toast("Copié"); } }, "Copier");
            await new Promise((ok) => setTimeout(ok, 700));  // la fiche s'affiche d'abord, puis la fenêtre du compte
            sheet(h("div", {}, h("h2", {}, `Le compte de ${body.first_name}`), h("p", { class: "small muted" }, "Envoyez-lui son identifiant et son mot de passe. Il les changera à sa première connexion."), accountBox(a, btn)));
          } catch (x) { toast(x.message); }
        } else toast("Personne ajoutée");
      }
      else { await api.patch(`/api/members/${p.id}`, body); close(); toast("Fiche enregistrée"); window.dispatchEvent(new HashChangeEvent("hashchange")); }
    } catch (x) { err.replaceChildren(errBox(x)); }
  } },
    h("h2", {}, title),
    field("first_name", "Prénom", { required: true }), field("last_name", "Nom"),
    h("label", { class: "lbl", for: "e-sex" }, "Sexe"),
    (f.sex = h("select", { class: "field", id: "e-sex" }, [["", "—"], ["M", "Homme"], ["F", "Femme"]].map(([v, l]) => h("option", { value: v, selected: p.sex === v }, l)))),
    field("birth_date", "Date de naissance", { type: "date" }), field("birth_place", "Lieu de naissance"),
    field("birth_name", "Nom de naissance (si différent)"),
    field("city", "Ville où il ou elle habite"), field("job", "Métier"),
    field("phone", "Téléphone", { type: "tel" }), field("email", "E-mail", { type: "email" }),
    showParents ? [h("label", { class: "lbl", for: "e-father_id" }, "Père"), peopleSelect("father_id", "M"), h("label", { class: "lbl", for: "e-mother_id" }, "Mère"), peopleSelect("mother_id", "F")] : null,
    p.has_account ? null : h("label", { class: "lbl" }, (f.child = h("input", { type: "checkbox", checked: !!p.child })),
      "Enfant, trop jeune pour un compte ", h("small", { class: "muted" }, "(fiche et papiers gérés par votre génération et celle de vos parents)")),
    h("label", { class: "lbl" }, (f.deceased = h("input", { type: "checkbox", checked: !!p.deceased })), "Décédé(e)"),
    field("death_date", "Date de décès", { type: "date" }),
    isNew && state.me.is_admin ? h("label", { class: "lbl" }, (f.account = h("input", { type: "checkbox", checked: true })),
      "Lui créer son compte maintenant ", h("small", { class: "muted" }, "(identifiant et mot de passe, sauf pour un enfant ou une personne décédée)")) : null,
    h("label", { class: "lbl", for: "e-notes" }, "Notes, souvenirs"), (f.notes = h("textarea", { class: "field", id: "e-notes" }, p.notes || "")),
    err, h("button", { class: "btn", type: "submit" }, "Enregistrer"), h("button", { class: "btn ghost", type: "button", onclick: () => close() }, "Annuler")));
}

async function inviteSheet(p) {
  try {
    const { token } = await api.post("/api/invites", { member_id: p.id });
    const url = appLink(`#/invitation/${token}`);
    const text = `${p.first_name}, voici ton lien pour rejoindre MemoDoc, l'appli de la famille : ${url}`;
    sheet(h("h2", {}, `Inviter ${p.first_name}`),
      h("p", {}, "Envoyez ce lien à la personne (WhatsApp, SMS…). Il est valable 14 jours et ne sert qu'une fois."),
      h("div", { class: "linkbox" }, url),
      await qrBox(url, `QR code d'invitation pour ${p.first_name}`),
      h("p", { class: "small muted", style: "text-align:center;margin:0" }, "Ou faites scanner ce QR code avec l'appareil photo du téléphone."),
      navigator.share ? h("button", { class: "btn", onclick: () => navigator.share({ title: "MemoDoc", text }).catch(() => {}) }, "Partager le lien") : null,
      h("button", { class: "btn sec", onclick: () => navigator.clipboard?.writeText(url).then(() => toast("Lien copié")) }, "Copier le lien"),
      h("a", { class: "btn ghost", href: `https://wa.me/?text=${encodeURIComponent(text)}`, target: "_blank", rel: "noopener" }, "Envoyer par WhatsApp"));
  } catch (e) { toast(e.message); }
}

// ================================================================ Documents

function visBadge(d) {
  let txt = VIS_LABEL[d.visibility] || "Privé";
  if (d.visibility === "custom" && d.targets?.length) txt = targetsLabel(d.targets);
  return h("span", { class: `badge b-${d.visibility}` }, d.visibility === "private" ? "🔒 " : "", txt);
}

function targetsLabel(targets) {
  const names = targets.map((t) => {
    const [k, v] = t.split(":");
    if (k === "rel") return (state.me.relation_groups[v] || v).replace(/^Mes |^Mon /, "").replace(/^./, (c) => c.toUpperCase());
    if (k === "mem") return M(Number(v))?.first_name || "?";
    if (k === "grp") return state.groups?.custom.find((g) => g.id === Number(v))?.name || "Groupe";
    return t;
  });
  return names.slice(0, 3).join(", ") + (names.length > 3 ? "…" : "");
}

// Document qui expire bientôt (ou déjà expiré).
function expiryInfo(d) {
  if (!d.expires_on) return null;
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const days = Math.round((new Date(d.expires_on + "T00:00:00") - today) / 86400000);
  if (days > 120) return null;
  if (days < 0) return { cls: "exp-red", txt: `Expiré depuis le ${frDate(d.expires_on)}`, short: "⛔ Expiré" };
  const when = days === 0 ? "aujourd'hui" : days < 31 ? `dans ${days} jour${days > 1 ? "s" : ""}` : `dans ${Math.round(days / 30)} mois`;
  return { cls: days < 31 ? "exp-red" : "exp-warn", txt: `Expire ${when} (le ${frDate(d.expires_on)})`, short: `⚠️ Expire ${when}` };
}
function expiryBadge(d) { const e = expiryInfo(d); return e ? h("span", { class: `badge ${e.cls}` }, e.short) : null; }

/** Documents d'un dossier rangés par année, avec la date bien visible (quittances, factures, bulletins…). */
function datedList(ds) {
  const key = (d) => (d.year || d.created_at.slice(0, 10));
  const groups = new Map();
  for (const d of ds.slice().sort((a, b) => key(b).localeCompare(key(a)))) {
    const y = d.locked ? "Privés" : key(d).slice(0, 4);
    if (!groups.has(y)) groups.set(y, []);
    groups.get(y).push(d);
  }
  return [...groups.entries()].map(([y, items]) => [h("div", { class: "yearhead" }, y), h("div", { class: "card", style: "margin-top:0" }, items.map(datedRow))]);
}

function dateTile(d) {
  const m = (d.year || "").match(/^(\d{4})(?:-(\d{2}))?(?:-(\d{2}))?$/);
  if (!m || !m[2]) return h("span", { class: "dtile" }, h("b", {}, m ? m[1] : "—"), h("small", {}, m ? "année" : "sans date"));
  const mo = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."][Number(m[2]) - 1];
  return h("span", { class: "dtile" }, h("b", {}, m[3] ? String(Number(m[3])) : mo), h("small", {}, m[3] ? `${mo} ${m[1]}` : m[1]));
}

function datedRow(d) {
  if (d.locked) return docRow(d);
  const meta = [d.person_name, !d.mine && d.owner_name ? `ajouté par ${d.owner_name}` : ""].filter(Boolean).join(" · ");
  const row = h("a", { class: "doc dated withmore", href: `#/document/${d.id}` }, dateTile(d),
    h("span", {}, h("b", {}, d.title), meta ? h("span", { class: "m" }, meta) : null, h("br"), visBadge(d), " ", expiryBadge(d)),
    h("button", { class: "docmore", type: "button", "aria-label": `Options pour ${d.title}`, onclick: (e) => { e.preventDefault(); e.stopPropagation(); docMenu(d); } }, "⋯"));
  return longPress(row, () => docMenu(d));
}

// Appui long (avec une petite animation qui « charge ») : ouvre le menu d'un élément. Le simple toucher garde son effet.
// Le doigt qui se lève après un appui long ne doit pas « toucher » le menu qui vient de s'ouvrir dessous.
let swallowUntil = 0;
document.addEventListener("click", (e) => { if (Date.now() < swallowUntil && !e.target.closest?.(".doc,.inforow")) { e.preventDefault(); e.stopPropagation(); } }, true);
function longPress(el, open) {
  let t = 0, x0 = 0, y0 = 0, fired = false;
  const stop = () => { clearTimeout(t); el.classList.remove("holding"); };
  el.addEventListener("touchstart", (e) => {
    fired = false; const p = e.touches[0]; x0 = p.clientX; y0 = p.clientY;
    el.classList.add("holding");
    t = setTimeout(() => { fired = true; swallowUntil = Date.now() + 600; el.classList.remove("holding"); el.classList.add("held"); setTimeout(() => el.classList.remove("held"), 300); try { navigator.vibrate?.(12); } catch {} open(); }, 450);
  }, { passive: true });
  el.addEventListener("touchmove", (e) => { const p = e.touches[0]; if (Math.abs(p.clientX - x0) > 8 || Math.abs(p.clientY - y0) > 8) stop(); }, { passive: true });
  el.addEventListener("touchend", stop); el.addEventListener("touchcancel", stop);
  el.addEventListener("click", (e) => { if (fired) { e.preventDefault(); e.stopPropagation(); fired = false; } }, true);
  el.addEventListener("contextmenu", (e) => { e.preventDefault(); if (!fired) open(); });
  return el;
}

// Menu d'un document : voir, renommer, modifier, déplacer, privé / famille, supprimer.
function docMenu(d) {
  const reload = () => window.dispatchEvent(new HashChangeEvent("hashchange"));
  const fam = d.visibility === "family";
  const items = [
    ["👁", "Voir", () => { location.hash = `#/document/${d.id}`; }],
    d.mine ? ["✏️", "Renommer", () => renameDocSheet(d, reload)] : null,
    d.mine ? ["📝", "Modifier les infos", () => { location.hash = `#/modifier/${d.id}`; }] : null,
    d.mine ? ["📁", "Déplacer", () => moveDocSheet(d, reload)] : null,
    d.mine ? [fam ? "🔒" : "👪", fam ? "Verrouiller (privé)" : "Partager avec toute la famille", async () => {
      try { await api.patch(`/api/documents/${d.id}`, { visibility: fam ? "private" : "family", targets: [] }); toast(fam ? "Document verrouillé : vous seul le voyez" : "Partagé avec toute la famille"); reload(); } catch (x) { toast(x.message); }
    }] : null,
    d.mine ? ["🗑", "Supprimer", async () => {
      if (!(await ask(`Supprimer « ${d.title} » ? Ça ne peut pas être annulé.`, "Supprimer"))) return;
      try { await api.del(`/api/documents/${d.id}`); toast("Document supprimé"); reload(); } catch (x) { toast(x.message); }
    }, true] : null,
  ].filter(Boolean);
  const close = sheet(h("h2", {}, d.title), h("p", { class: "small muted", style: "margin-top:0" }, [d.folder_name, d.person_name].filter(Boolean).join(" · ")),
    d.mine ? null : h("p", { class: "small muted" }, `Ajouté par ${d.owner_name || "quelqu'un d'autre"} : seule cette personne peut le renommer, le déplacer ou le supprimer.`),
    h("div", { class: "menulist" }, items.map(([ic, label, fn, danger]) =>
      h("button", { class: `menuitem ${danger ? "danger" : ""}`, onclick: () => { close(); fn(); } }, h("span", { class: "mi" }, ic), label))),
    h("button", { class: "btn ghost", onclick: () => close() }, "Fermer"));
}
function renameDocSheet(d, done) {
  const f = h("input", { class: "field", value: d.title, maxlength: 150 });
  const close = sheet(h("h2", {}, "Renommer"), f,
    h("button", { class: "btn", style: "margin-top:12px", onclick: async () => {
      const v = f.value.trim(); if (!v) return;
      try { await api.patch(`/api/documents/${d.id}`, { title: v }); close(); toast("Renommé"); done(); } catch (x) { toast(x.message); }
    } }, "Enregistrer"));
  setTimeout(() => { f.focus(); f.select(); }, 250);
}
async function moveDocSheet(d, done) {
  const tops = (await api.get("/api/folders")).folders;
  const pick = async (fid, name) => {
    try { await api.patch(`/api/documents/${d.id}`, { folder_id: fid }); close(); toast(`Déplacé dans « ${name} »`); done(); } catch (x) { toast(x.message); }
  };
  const close = sheet(h("h2", {}, "Déplacer vers…"),
    h("div", { class: "menulist movelist" }, tops.flatMap((t) => {
      const lone = t.children.length === 1 && t.children[0].name === t.name;
      if (lone) return [h("button", { class: `menuitem ${t.children[0].id === d.folder_id ? "on" : ""}`, onclick: () => pick(t.children[0].id, t.name) }, h("span", { class: "mi" }, "📁"), t.name)];
      return [h("div", { class: "movecat" }, t.name), ...t.children.map((c) => h("button", { class: `menuitem sub ${c.id === d.folder_id ? "on" : ""}`, onclick: () => pick(c.id, c.name) }, h("span", { class: "mi" }, "📂"), c.name))];
    })),
    h("button", { class: "btn sec", onclick: async () => { close(); const r = await folderSheet(tops); if (r) { await api.patch(`/api/documents/${d.id}`, { folder_id: r.id }).catch((x) => toast(x.message)); toast(`Déplacé dans « ${r.name} »`); done(); } } }, "＋ Nouveau dossier"),
    h("button", { class: "btn ghost", onclick: () => close() }, "Annuler"));
}

function docRow(d) {
  if (d.locked) {
    const st = d.request?.status === "pending" ? "Demande envoyée" : d.request?.status === "refused" ? "Demande refusée" : "Demander l'accès";
    return h("a", { class: "doc locked", href: `#/document/${d.id}` },
      h("span", { class: "ic lock" }, icon("lock")),
      h("span", {}, h("b", {}, d.title), h("span", { class: "m" }, [d.folder_name, d.person_name, d.owner_name ? `ajouté par ${d.owner_name}` : ""].filter(Boolean).join(" · ")), h("br"),
        h("span", { class: "badge b-private" }, "🔒 ", st)));
  }
  const meta = [d.person_name, docDate(d.year), !d.mine && d.owner_name ? `ajouté par ${d.owner_name}` : ""].filter(Boolean).join(" · ");
  const row = h("a", { class: "doc withmore", href: `#/document/${d.id}` },
    h("span", { class: "ic" }, "PDF"),
    h("span", {}, h("b", {}, d.title), h("span", { class: "m" }, [d.folder_name, meta].filter(Boolean).join(" · ")), h("br"), visBadge(d), " ", expiryBadge(d)),
    h("button", { class: "docmore", type: "button", "aria-label": `Options pour ${d.title}`, onclick: (e) => { e.preventDefault(); e.stopPropagation(); docMenu(d); } }, "⋯"));
  return longPress(row, () => docMenu(d));
}

// Créer un dossier (dans une catégorie, ou une nouvelle catégorie). Renvoie le dossier créé, ou null.
function folderSheet(folders, parentId = null) {
  return new Promise((done) => {
    const name = h("input", { class: "field", placeholder: "ex. Assurance habitation", maxlength: 60 });
    const cat = h("select", { class: "field" }, folders.map((t) => h("option", { value: t.id, selected: t.id === parentId }, t.name)),
      h("option", { value: "" }, "➕ Nouvelle catégorie (même nom que le dossier)"));
    const err = h("div");
    let finished = false;
    const close = sheet(h("h2", {}, "Nouveau dossier"),
      h("label", { class: "lbl" }, "Nom du dossier"), name,
      h("label", { class: "lbl" }, "Dans la catégorie"), cat,
      h("p", { class: "small muted" }, "Le dossier est visible par toute la famille ; chaque document garde sa propre visibilité."),
      err,
      h("button", { class: "btn", onclick: async (e) => {
        e.target.disabled = true;
        try {
          const r = await api.post("/api/folders", { name: name.value, parent_id: cat.value ? Number(cat.value) : null });
          finished = true; close(); toast("Dossier créé"); done(r);
        } catch (x) { err.replaceChildren(errBox(x)); e.target.disabled = false; }
      } }, "Créer le dossier"),
      h("button", { class: "btn ghost", onclick: () => { close(); if (!finished) done(null); } }, "Annuler"));
    setTimeout(() => name.focus(), 50);
  });
}

export async function viewDocuments() {
  if (!state.groups) state.groups = await api.get("/api/groups").catch(() => null);
  const box = h("div");
  const tabs = h("div", { class: "sub" });
  const gens = h("div", { class: "chips" });
  // Une barre de recherche par onglet : Dossiers = tout, Les miens = mes documents, Partagés = ceux des autres.
  const sb = searchBar({ scope: () => (state.docTab === "mine" || state.docTab === "shared" ? state.docTab : "all"),
    onQuery: (on) => { box.hidden = on; } });
  const setPh = () => { sb.input.placeholder = state.docTab === "mine" ? "Chercher dans mes documents et infos" : state.docTab === "shared" ? "Chercher dans les documents partagés" : "Rechercher un document ou une info (ex. ABN, passeport…)"; };
  let data;
  async function render() {
    const gq = state.generation == null ? "" : `generation=${state.generation}`;
    data = await api.get(`/api/folders?${gq}`);
    tabs.replaceChildren(...[["dossiers", "Dossiers"], ["mine", `Les miens (${data.mine_count})`], ["shared", `Partagés (${data.shared_count})`]].map(([k, l]) =>
      h("button", { class: state.docTab === k ? "on" : "", onclick: () => { state.docTab = k; render(); } }, l)));
    gens.replaceChildren(h("button", { class: `chip ${state.generation == null ? "on" : ""}`, onclick: () => { state.generation = null; render(); } }, "Toute la famille"),
      ...data.generations.map((g) => h("button", { class: `chip ${state.generation === g.value ? "on" : ""}`, onclick: () => { state.generation = g.value; render(); } }, g.label)));
    setPh();
    if (sb.input.value.trim()) sb.input.dispatchEvent(new Event("input"));
    if (state.docTab === "dossiers") {
      box.replaceChildren(h("div", { class: "folderhead" }, h("b", {}, "Dossiers"), h("button", { class: "chip newfolder", onclick: async () => { const r = await folderSheet(data.folders); if (r) location.hash = `#/dossier/${r.id}`; } }, "＋ Nouveau dossier")),
        h("div", { class: "card" }, data.folders.map((f, i) =>
        h("a", { class: "frow", href: `#/dossier/${f.id}` }, folderIcon(i), h("span", {}, h("b", {}, f.name), h("small", {}, [f.infos ? `🔢 ${f.infos} information${f.infos > 1 ? "s" : ""}` : "", f.children.filter((c) => c.name !== f.name).map((c) => c.name).join(", ")].filter(Boolean).join(" · "))), h("em", {}, f.count)))),
        h("div", { class: "hint" }, "Les documents sont rangés automatiquement. Vous ne voyez que ceux qui vous sont partagés. Choisissez une génération pour ne voir que ses documents."));
    } else {
      const docs = await api.get(`/api/documents?scope=${state.docTab}&${gq}`);
      // Mes dossiers à moi (créés par moi, ou avec mes informations), même sans document dedans.
      const extraRows = [];
      if (state.docTab === "mine") {
        const seen = new Set(docs.map((d) => d.folder_id));
        for (const t of data.folders) {
          const lone = t.children.length === 1 && t.children[0].name === t.name;
          for (const f of [t, ...(lone ? [] : t.children)]) {
            const infos = f === t && !lone ? f.infos - t.children.reduce((a, c) => a + c.infos, 0) : f.infos;
            if (seen.has(f.id) || (lone && seen.has(t.children[0].id)) || !(f.mine || infos > 0)) continue;
            extraRows.push(h("a", { class: "frow", href: `#/dossier/${f.id}` }, folderIcon(extraRows.length + 4),
              h("span", {}, h("b", {}, f.name), h("small", {}, [f === t ? "" : t.name, infos ? `${infos} information${infos > 1 ? "s" : ""}` : "vide pour l'instant"].filter(Boolean).join(" · "))),
              h("em", {}, f.count)));
          }
        }
      }
      if (!docs.length && extraRows.length) { box.replaceChildren(h("div", { class: "card" }, extraRows)); return; }
      if (!docs.length) { box.replaceChildren(h("div", { class: "empty" }, state.docTab === "mine" ? "Vous n'avez encore ajouté aucun document." : "Personne ne vous a encore partagé de document.")); return; }
      // D'abord les dossiers (ex. « Quittances de loyer · 12 »), puis les documents dedans, du plus récent au plus ancien.
      const byFolder = new Map();
      for (const d of docs) { if (!byFolder.has(d.folder_id)) byFolder.set(d.folder_id, []); byFolder.get(d.folder_id).push(d); }
      box.replaceChildren(h("div", { class: "card" }, [...byFolder.entries()].map(([fid, ds], i) =>
        h("a", { class: "frow", href: `#/dossier/${fid}/${state.docTab}` }, folderIcon(i + 2),
          h("span", {}, h("b", {}, ds[0].folder_name), h("small", {}, [ds[0].parent_folder_name, `dernier : ${docDate(ds[0].year) || frDate(ds[0].created_at.slice(0, 10))}`].filter(Boolean).join(" · "))),
          h("em", {}, ds.length))), extraRows));
    }
  }
  await render();
  const todo = await api.get("/api/review").catch(() => []);
  const reviewCard = todo.length ? h("a", { class: "card autolink reviewbar", href: "#/a-verifier" },
    h("b", {}, `📥 ${todo.length} document${todo.length > 1 ? "s" : ""} à vérifier`),
    h("small", { class: "muted" }, " · reçus par WhatsApp, encore privés. Confirmez, corrigez ou supprimez.")) : null;
  return [reviewCard, tabs, gens, sb.bar, sb.results, box];
}

export async function viewFolder(id, scope = "") {
  if (!state.groups) state.groups = await api.get("/api/groups").catch(() => null);
  const gq = state.generation == null ? "" : `&generation=${state.generation}`;
  const data = await api.get(`/api/folders?${gq.slice(1)}`);
  const top = data.folders.find((f) => f.id === id) || data.folders.find((f) => f.children.some((c) => c.id === id));
  if (!top) return errBox("Dossier introuvable");
  const sub = top.id === id ? null : top.children.find((c) => c.id === id);
  const [docs, infos] = await Promise.all([api.get(`/api/documents?folder=${id}${gq}${scope ? `&scope=${scope}` : ""}`),
    api.get(`/api/folders/${id}/infos`).catch(() => [])]);
  const here = [id];
  const lone = !sub && top.children.length === 1 && top.children[0].name === top.name;
  const infoList = h("div", { hidden: true }, infos.length ? h("div", { class: "card", style: "margin-top:8px" }, infos.map((i) => infoRow(i, null, { showPerson: true })))
    : h("p", { class: "small muted" }, "Aucune information dans ce dossier pour l'instant."),
    h("button", { class: "btn ghost", style: "margin-top:8px", onclick: () => infoSheet({ id: state.me.member.id }, null, here) }, "＋ Ajouter une information ici"));
  const infoBtn = h("button", { class: "card infobtn", onclick: () => { infoList.hidden = !infoList.hidden; infoBtn.classList.toggle("open", !infoList.hidden); } },
    h("b", {}, "🔢 Informations"), h("span", { class: "muted small" }, infos.length ? `${infos.length} · numéros et contacts rangés ici` : "TFN, ABN, contacts… sans document"), h("em", {}, "›"));
  const people = [...new Set(docs.map((d) => d.person_id).filter(Boolean))];
  const list = h("div");
  const show = (pid) => {
    const ds = pid ? docs.filter((d) => d.person_id === pid) : docs;
    list.replaceChildren(...(ds.length ? datedList(ds).flat() : [h("div", { class: "empty" }, "Aucun document ici pour le moment.")]));
  };
  const chips = people.length > 1 ? h("div", { class: "chips" }, h("button", { class: "chip on", onclick: (e) => pick(e, null) }, "Tous"),
    people.map((pid) => h("button", { class: "chip", onclick: (e) => pick(e, pid) }, M(pid)?.first_name || "?"))) : null;
  function pick(e, pid) { chips.querySelectorAll(".chip").forEach((c) => c.classList.remove("on")); e.target.classList.add("on"); show(pid); }
  show(null);
  return [
    h("div", { class: "crumb" }, h("a", { href: "#/documents" }, scope === "mine" ? "Mes documents" : scope === "shared" ? "Partagés avec moi" : "Documents"), "›", sub ? [h("a", { href: `#/dossier/${top.id}` }, top.name), "›", h("span", {}, sub.name)] : h("span", {}, top.name)),
    h("h2", { class: "foldertitle" }, (sub || top).name, h("small", {}, ` ${docs.filter((d) => !d.locked).length} document${docs.filter((d) => !d.locked).length > 1 ? "s" : ""}`)),
    infoBtn, infoList,
    !sub && !lone ? h("div", { class: "card" }, top.children.map((c, i) => h("a", { class: "frow", href: `#/dossier/${c.id}` }, folderIcon(i + 2), h("span", {}, h("b", {}, c.name)), h("em", {}, c.count)))) : null,
    h("button", { class: "btn sec", onclick: async () => { const r = await folderSheet(data.folders, top.id); if (r) location.hash = `#/dossier/${r.id}`; } }, `＋ Nouveau dossier dans ${top.name}`),
    sub && sub.can_edit ? h("div", { class: "row", style: "gap:8px;margin:4px 0 10px" },
      h("button", { class: "chip", onclick: async () => {
        const v = prompt("Nouveau nom du dossier", sub.name); if (!v || v.trim() === sub.name) return;
        try { await api.patch(`/api/folders/${sub.id}`, { name: v }); toast("Dossier renommé"); window.dispatchEvent(new HashChangeEvent("hashchange")); } catch (x) { toast(x.message); }
      } }, "✏️ Renommer"),
      h("button", { class: "chip", onclick: async () => {
        if (!(await ask(`Supprimer le dossier « ${sub.name} » ? Il doit être vide.`))) return;
        try { await api.del(`/api/folders/${sub.id}`); toast("Dossier supprimé"); location.hash = "#/documents"; } catch (x) { toast(x.message); }
      } }, "🗑 Supprimer")) : null,
    docs.length ? h("h2", {}, "Documents") : null,
    chips, list,
  ];
}

// Partager un document : jamais le fichier lui-même. La personne choisie reçoit l'accès dans MemoDoc
// et un message avec le document dans sa discussion ; elle l'ouvre dans son appli MemoDoc.
async function shareDocSheet(d) {
  await loadMembers();
  const me = state.me.member.id;
  const people = state.members.filter((m) => m.has_account && m.id !== me);
  const already = new Set((d.targets || []).filter((t) => t.startsWith("mem:")).map((t) => Number(t.slice(4))));
  const send = async (m, btn) => {
    btn.disabled = true; btn.classList.add("busy");
    try {
      if (d.visibility !== "family" && !already.has(m.id)) {
        const targets = d.visibility === "custom" ? [...(d.targets || []), `mem:${m.id}`] : [`mem:${m.id}`];
        await api.patch(`/api/documents/${d.id}`, { visibility: "custom", targets });
        d.visibility = "custom"; d.targets = targets; already.add(m.id);
      }
      const fd = new FormData(); fd.append("text", ""); fd.append("doc_id", d.id);
      await api.form(`/api/chats/${encodeURIComponent(dmKey(me, m.id))}`, fd);
      btn.classList.remove("busy"); btn.classList.add("done"); btn.querySelector(".st").textContent = "✓ Envoyé";
      toast(`${m.first_name} peut l'ouvrir dans son MemoDoc`);
    } catch (x) { btn.disabled = false; btn.classList.remove("busy"); toast(x.message); }
  };
  const link = appLink(`#/document/${d.id}`);
  const close = sheet(h("h2", {}, "Partager dans MemoDoc"),
    h("p", { class: "small muted", style: "margin-top:0" }, "La personne reçoit l'accès et un message avec le document. Elle l'ouvre dans son appli MemoDoc : le fichier ne quitte pas MemoDoc."),
    people.length ? h("div", { class: "sharelist" }, people.map((m) => {
      const has = d.visibility === "family" || already.has(m.id);
      const b = h("button", { class: "sharerow", onclick: () => send(m, b) }, av(m), h("span", { class: "n" }, h("b", {}, `${m.first_name} ${m.last_name || ""}`.trim()), h("small", {}, has ? "A déjà accès" : "Recevra l'accès")), h("span", { class: "st" }, "Envoyer"));
      return b;
    })) : h("p", { class: "small muted" }, "Personne d'autre n'a encore de compte MemoDoc. Invitez-les depuis Réglages › Lien pour rejoindre la famille."),
    h("button", { class: "btn sec", style: "margin-top:12px", onclick: async () => {
      try { await navigator.clipboard.writeText(link); toast("Lien MemoDoc copié : seuls ceux qui ont accès pourront l'ouvrir"); } catch { toast(link); }
    } }, "🔗 Copier le lien MemoDoc"),
    h("button", { class: "btn ghost", onclick: () => close() }, "Fermer"));
}

export async function viewDocument(id) {
  if (!state.groups) state.groups = await api.get("/api/groups").catch(() => null);
  let d;
  try { d = await api.get(`/api/documents/${id}`); } catch (e) { return errBox(e); }
  if (d.locked) return lockedDocView(d);
  rememberSeen(d);
  const fileUrl = `/api/documents/${id}/file`;
  const fields = Object.values(d.fields || {});
  const info = [
    ["Date", docDate(d.year) || "—"],
    ["Dossier", [d.parent_folder_name, d.folder_name].filter(Boolean).join(" › ")],
    d.extra_folders?.length ? ["Aussi dans", d.extra_folders.map((f) => f.name).join(", ")] : null,
    d.keywords?.length ? ["Mots-clés", d.keywords.join(", ")] : null,
    d.person_name ? ["Concerne", d.person_name] : null,
    ["Type", d.doc_type_label],
    ["Pages", String(d.pages)],
    ["Ajouté", `le ${frDate(d.created_at.slice(0, 10))}${!d.mine && d.owner_name ? ` par ${d.owner_name}` : ""}`],
    ...fields.map((f) => [f.label, f.value]),
  ].filter(Boolean);
  const share = d.mine ? h("button", { class: "btn sec", onclick: () => shareDocSheet(d) }, "Partager") : null;
  const out = [
    h("div", { class: "crumb" }, h("a", { href: "#/documents" }, "Documents"), "›", h("a", { href: `#/dossier/${d.folder_id}` }, d.folder_name)),
    h("div", { class: "dochead" }, dateTile(d), h("div", {}, h("h2", {}, d.title), h("div", {}, visBadge(d), " ", expiryBadge(d)))),
    (() => { const e = expiryInfo(d); return e ? h("div", { class: `expbox ${e.cls}` }, e.cls === "exp-red" ? "⛔ " : "⚠️ ", e.txt, ". Pensez à le renouveler.") : null; })(),
    h("div", { class: "docactions" }, apiLink(fileUrl, { class: "btn" }, "Ouvrir en grand"), apiLink(fileUrl + "?download=1", { class: "btn sec" }, "Télécharger", d.title + (d.mime === "application/pdf" ? ".pdf" : ".jpg")), share,
      d.mine ? h("a", { class: "btn sec", href: `#/modifier/${id}` }, "Modifier") : null),
    h("div", { class: "docview" }, Array.from({ length: Math.min(d.pages, 30) }, (_, i) =>
      h("figure", {}, apiImg(`/api/documents/${id}/page/${i + 1}`, { alt: `Page ${i + 1}`, loading: i ? "lazy" : "eager" }),
        d.pages > 1 ? h("figcaption", {}, `Page ${i + 1} / ${d.pages}`) : null))),
    h("div", { class: "card" }, h("h3", {}, "Informations"), h("dl", { class: "rel", style: "margin:0" }, info.map(([k, v]) => [h("dt", {}, k), h("dd", {}, v)]))),
    d.seen_by ? h("div", { class: "seen" }, `Visible par : ${d.seen_by.join(", ") || "personne d'autre"}`) : null,
  ];
  if (d.granted_until !== undefined) out.splice(3, 0, h("div", { class: "seen" }, d.granted_until ? `Accès accordé jusqu'au ${frDate(d.granted_until)}` : "Accès accordé sans limite de durée"));
  if (d.mine && d.pending_requests?.length) out.push(h("h2", {}, "Demandes en attente"), ...d.pending_requests.map((r) => requestCard(r)));
  if (d.mine && d.grants?.length) out.push(h("div", { class: "card" }, h("h3", {}, "Accès accordés à la demande"),
    d.grants.map((g) => h("div", { class: "set" }, h("span", {}, h("b", {}, g.name), " · ", g.until ? `jusqu'au ${frDate(g.until)}` : "sans limite"),
      h("button", { class: "linkbtn", onclick: async () => { if (!await ask(`Retirer l'accès de ${g.name} ?`)) return; await api.del(`/api/documents/${id}/grants/${g.member_id}`); toast("Accès retiré"); window.dispatchEvent(new HashChangeEvent("hashchange")); } }, "Retirer")))));
  if (d.mine) {
    out.push(h("button", { class: "btn ghost", onclick: () => location.hash = `#/modifier/${id}` }, "Modifier la date, le dossier ou qui le voit"));
    out.push(h("button", { class: "btn danger", onclick: async () => {
      if (!await ask("Supprimer définitivement ce document ?")) return;
      await api.del(`/api/documents/${id}`); toast("Document supprimé"); location.hash = "#/documents";
    } }, "Supprimer"));
  }
  return out;
}

// ================================================================ Ajouter (scanner, importer, vérifier)

export function viewAdd() {
  const fileIn = h("input", { type: "file", accept: "application/pdf,image/*", multiple: true, hidden: true,
    onchange: (e) => { const fs = [...e.target.files]; e.target.value = ""; if (fs.length) analyze(fs); } });
  const status = h("div");
  const waiting = h("div");
  // Envoi seulement : la lecture continue sur le serveur, même si on quitte la page ou ferme l'appli.
  async function analyze(files) {
    status.replaceChildren(h("div", { class: "card", style: "text-align:center" }, h("div", { class: "spinner" }), h("b", {}, "Envoi du document…"),
      h("p", { class: "muted small" }, "Juste le temps d'envoyer le fichier. Ensuite, vous pourrez faire autre chose pendant la lecture.")));
    const fd = new FormData();
    for (const [i, f] of files.entries()) {
      // Photos du téléphone : réduites avant l'envoi (bien plus rapide, la lecture reste aussi bonne).
      let b = f;
      if (/^image\/(jpeg|png|webp)$/.test(f.type) && f.size > 1500000) b = (await fitJpeg(f, 2400).catch(() => null)) || f;
      fd.append("files", b, (f.name || `page-${i + 1}.jpg`).replace(/\.(png|webp)$/i, b === f ? ".$1" : ".jpg"));
    }
    try {
      const r = await api.form("/api/uploads/background", fd);
      const n = (r.uploads || [r]).length;
      if (n === 1) { location.hash = `#/verifier/${r.upload_id}`; return; }
      // Plusieurs documents : chacun est lu et rangé tout seul ; on les voit dans « En attente de rangement ».
      status.replaceChildren(h("div", { class: "card", style: "text-align:center" }, h("b", {}, `✅ ${n} documents envoyés`),
        h("p", { class: "small muted" }, "Chacun est lu puis rangé tout seul (privé et « à vérifier »). Vous pouvez quitter la page : une notification vous prévient pour chacun.")));
      toast(`${n} documents envoyés`);
      setTimeout(() => { if (location.hash === "#/ajouter") window.dispatchEvent(new HashChangeEvent("hashchange")); }, 1500);
    } catch (e) { status.replaceChildren(errBox(e)); }
  }
  // Documents envoyés mais pas encore rangés (lecture en cours, ou prêts à vérifier).
  api.get("/api/uploads/pending").then((list) => {
    if (!list.length) return;
    waiting.replaceChildren(h("div", { class: "card", style: "margin-top:14px" },
      h("h3", { style: "margin:0 0 8px" }, "📥 En attente de rangement"),
      ...list.map((j) => h("a", { class: "row autolink", href: `#/verifier/${j.upload_id}`, style: "display:flex;justify-content:space-between;gap:10px;padding:10px 0;color:inherit;text-decoration:none;border-top:1px solid #eef2ef" },
        h("span", {}, j.title || j.filename),
        h("span", { class: "muted small" }, j.state === "processing" ? "⏳ lecture…" : j.state === "ready" ? "À vérifier ›" : "⚠️ erreur")))));
  }).catch(() => {});
  // Fichiers reçus par « Partager » depuis une autre appli du téléphone.
  if (state.shared && state.shared.length) { const fs = state.shared; state.shared = null; setTimeout(() => analyze(fs)); }
  return [
    h("button", { class: "scanbig", onclick: () => openScanner({ onDone: (blobs) => analyze(blobs.map((b, i) => new File([b], `scan-page-${i + 1}.jpg`, { type: "image/jpeg" }))) }) },
      icon("scan"), h("span", {}, h("b", {}, "Scanner un document"), h("small", {}, "Avec l'appareil photo. Bords détectés, plusieurs pages, un seul PDF."))),
    h("button", { class: "scanbig alt", style: "margin-top:12px", onclick: () => fileIn.click() },
      icon("upload"), h("span", {}, h("b", {}, "Importer un fichier"), h("small", {}, "PDF ou photos déjà sur le téléphone. Vous pouvez en choisir plusieurs : chacun devient un document."))),
    h("button", { class: "scanbig alt", style: "margin-top:12px", onclick: () => infoSheet({ id: state.me.member.id }, null, [], { choosePerson: true }) },
      icon("edit"), h("span", {}, h("b", {}, "Entrer une information"), h("small", {}, "Sans document : TFN, ABN, Medicare, un contact… Rangée dans votre fiche et dans les dossiers de votre choix."))),
    fileIn, status, waiting,
    h("div", { class: "hint" }, "Après l'envoi, MemoDoc reconnaît le document (bulletin, acte de naissance…), remplit les cases et propose le bon dossier. Vous pouvez quitter la page pendant la lecture : une notification vous prévient quand c'est prêt."),
  ];
}

// Un document envoyé : on attend la fin de la lecture (sans bloquer), puis on vérifie et on range.
let jobPoll = 0;
// Un document envoyé : la lecture continue sur le serveur, puis il est rangé tout seul.
// Pendant ce temps, on peut quitter la page, ou choisir soi-même où le ranger.
export async function viewVerifyJob(uid) {
  const hash = location.hash, me = ++jobPoll;
  const st = await api.get(`/api/uploads/${uid}/status`);
  if (st.state === "filed") {
    // Lu par MemoDoc et pas encore confirmé : on montre tout de suite ce qu'il a trouvé, modifiable, avec Confirmer / Refuser.
    const d = st.chosen ? null : await api.get(`/api/documents/${st.doc_id}`).catch(() => null);
    if (!d || !d.review) { location.replace(`#/document/${st.doc_id}`); return []; }
    await loadMembers();
    const form = await docForm({
      header: h("div", { class: "detected" }, h("b", {}, "✓ Document lu"),
        d.doc_type_label ? `Reconnu : ${String(d.doc_type_label).toLowerCase()}. Vérifiez ce que MemoDoc a rempli, changez ce qui ne va pas, puis confirmez.`
          : "Vérifiez ce que MemoDoc a rempli, changez ce qui ne va pas, puis confirmez."),
      preview: `/api/documents/${d.id}/page/1`,
      values: { title: d.title, folder_id: d.folder_id, extra_folder_ids: (d.extra_folders || []).map((f) => f.id), keywords: d.keywords || [], person_id: d.person_id, year: d.year, fields: d.fields, visibility: d.visibility, targets: d.targets, hidden: d.hidden },
      warn: {}, submitLabel: "✓ Confirmer et ranger",
      onSubmit: async (body) => {
        const r = await api.post(`/api/uploads/${uid}/choice`, body);
        toast("Document rangé"); location.hash = `#/document/${r.doc_id || d.id}`;
      },
    });
    const refuse = h("button", { class: "btn danger", style: "margin-top:10px;width:100%", onclick: async () => {
      if (!(await ask(`Refuser « ${d.title} » ? Le document est retiré de MemoDoc.`, "Refuser"))) return;
      try { await api.del(`/api/documents/${d.id}`); await api.del(`/api/uploads/${uid}`).catch(() => {}); toast("Document retiré"); location.hash = "#/ajouter"; } catch (x) { toast(x.message); }
    } }, "✕ Refuser ce document");
    return [form, refuse].flat();
  }
  if (st.state === "error") {
    return [h("div", { class: "card" }, h("b", {}, "⚠️ " + st.error),
      h("div", { style: "display:flex;gap:8px;margin-top:12px" },
        h("a", { class: "btn", href: "#/ajouter" }, "Renvoyer un document"),
        h("button", { class: "btn ghost", onclick: async () => { await api.del(`/api/uploads/${uid}`); location.hash = "#/ajouter"; } }, "Retirer")))];
  }
  const manual = h("div");
  const box = h("div", { class: "card", style: "text-align:center" }, h("div", { class: "spinner" }), h("b", {}, "Lecture du document…"),
    h("p", { class: "muted small" }, `« ${st.filename} »`),
    h("p", { class: "small" }, st.chosen ? "Votre choix est noté : le document sera rangé là dès la fin de la lecture."
      : "Il sera rangé automatiquement à la fin. Vous pouvez quitter cette page ou fermer l'appli : une notification vous préviendra."),
    st.chosen ? null : h("button", { class: "btn", style: "margin-top:6px", onclick: () => showManual() }, "Choisir moi-même maintenant"),
    h("a", { class: "btn ghost", style: "margin-top:8px", href: "#/arbre" }, "Faire autre chose"));
  async function showManual() {
    await loadMembers();
    const form = await docForm({
      header: h("div", { class: "detected" }, h("b", {}, st.filename), "Choisissez où ranger ce document. La lecture continue en arrière-plan."),
      preview: null,
      values: { title: st.filename.replace(/\.[a-z0-9]+$/i, "").replace(/[_-]+/g, " "), folder_id: null, person_id: state.me.member.id, year: "", fields: {}, visibility: "private", targets: [] },
      warn: {}, submitLabel: "Ranger ici",
      onSubmit: async (body) => {
        const r = await api.post(`/api/uploads/${uid}/choice`, body);
        if (r.state === "filed") { toast("Document rangé"); location.hash = `#/document/${r.doc_id}`; }
        else { toast("C'est noté : il sera rangé là dès la fin de la lecture"); location.hash = "#/documents"; }
      },
    });
    box.hidden = true;
    manual.replaceChildren(...[form].flat());
  }
  const poll = async () => {
    if (location.hash !== hash || me !== jobPoll) return;
    let s2;
    try { s2 = await api.get(`/api/uploads/${uid}/status`); } catch { setTimeout(poll, 4000); return; }
    if (location.hash !== hash || me !== jobPoll) return;
    if (s2.state === "processing") { setTimeout(poll, 1200); return; }
    if (manual.childNodes.length && s2.state === "filed") {
      // La personne remplit le formulaire : on la laisse finir, son choix corrigera le rangement.
      return;
    }
    window.dispatchEvent(new HashChangeEvent("hashchange"));
  };
  setTimeout(poll, 1500);
  return [box, manual];
}

export async function viewVerify() {
  const pend = state.pending;
  if (!pend) { location.hash = "#/ajouter"; return []; }
  const s = pend.suggestion;
  await loadMembers();
  return docForm({
    header: h("div", { class: "detected" }, h("b", {}, pend.filename + (pend.pages > 1 ? ` (${pend.pages} pages)` : "")),
      s.recognized ? `Reconnu : ${s.doc_type_label.toLowerCase()}. Les cases sont remplies avec ce qui a été lu sur le document.`
        : pend.text_found ? "Type de document non reconnu : choisissez le dossier vous-même." : "Aucun texte lisible : remplissez les cases vous-même."),
    preview: `/api/uploads/${pend.upload_id}/preview`,
    values: { title: s.title, folder_id: s.folder_id, person_id: s.person_id, year: s.year, fields: s.fields, doc_type: s.doc_type, visibility: s.visibility.visibility, targets: s.visibility.targets },
    warn: { title: s.type_confidence < 0.6, folder_id: s.type_confidence < 0.6, person_id: s.person_confidence < 0.6 },
    submitLabel: "Valider et ranger",
    onSubmit: async (body) => {
      const r = await api.post("/api/documents", { ...body, upload_id: pend.upload_id, doc_type: s.doc_type });
      state.pending = null; toast("Document rangé"); location.hash = `#/document/${r.id}`;
    },
  });
}

export async function viewEditDoc(id) {
  const d = await api.get(`/api/documents/${id}`);
  await loadMembers();
  return docForm({
    header: null, preview: null,
    values: { title: d.title, folder_id: d.folder_id, extra_folder_ids: (d.extra_folders || []).map((f) => f.id), keywords: d.keywords || [], person_id: d.person_id, year: d.year, fields: d.fields, visibility: d.visibility, targets: d.targets, hidden: d.hidden },
    warn: {}, submitLabel: "Enregistrer",
    onSubmit: async (body) => { await api.patch(`/api/documents/${id}`, body); toast("Modifications enregistrées"); location.hash = `#/document/${id}`; },
  });
}

async function docForm({ header, preview, values, warn, submitLabel, onSubmit }) {
  const fdata = await api.get("/api/folders");
  if (!state.groups) state.groups = await api.get("/api/groups");
  const groups = state.groups;
  const tag = (on) => on ? h("span", { class: "tag warn" }, "À vérifier") : null;
  const title = h("input", { class: `field ${warn.title ? "warn" : ""}`, id: "d-title", value: values.title || "", required: true });
  const fillFolders = (sel) => folder.replaceChildren(
    ...fdata.folders.map((t) => h("optgroup", { label: t.name }, t.children.map((c) => h("option", { value: c.id, selected: c.id === sel }, c.name)))),
    h("option", { value: "new" }, "➕ Créer un nouveau dossier…"));
  let lastFolder = values.folder_id;
  const folder = h("select", { class: `field ${warn.folder_id ? "warn" : ""}`, id: "d-folder", onchange: async () => {
    if (folder.value !== "new") { lastFolder = Number(folder.value); return; }
    const r = await folderSheet(fdata.folders);
    if (r) { const fresh = await api.get("/api/folders"); fdata.folders = fresh.folders; lastFolder = r.id; }
    fillFolders(lastFolder);
  } });
  fillFolders(values.folder_id);
  const extra = await folderPicker(values.extra_folder_ids || [], { exclude: () => Number(folder.value) || null });
  const kw = keywordPicker(values.keywords || []);
  folder.addEventListener("change", () => extra.refresh());
  const person = h("select", { class: `field ${warn.person_id ? "warn" : ""}`, id: "d-person" }, h("option", { value: "" }, "Personne en particulier"),
    state.members.slice().sort((a, b) => a.first_name.localeCompare(b.first_name)).map((m) => h("option", { value: m.id, selected: m.id === values.person_id }, fullName(m) + (m.id === state.me.member.id ? " (moi)" : ""))));
  // Date du document (facultative) : un jour, un mois (quittance, facture, fiche de paie) ou une année (bulletin).
  const dv = values.year || "";
  let dmode = /^\d{4}-\d{2}-\d{2}$/.test(dv) ? "day" : /^\d{4}-\d{2}$/.test(dv) ? "month" : "year";
  const dIn = h("div");
  const dateBox = h("div");
  let year = { value: dv };
  const renderDate = (keep) => {
    const old = keep ? year.value : "";
    const conv = (v) => dmode === "year" ? v.slice(0, 4) : dmode === "month" ? (v.length >= 7 ? v.slice(0, 7) : "") : (v.length === 10 ? v : "");
    year = dmode === "day" ? h("input", { class: "field", id: "d-year", type: "date", value: conv(old) })
      : dmode === "month" ? h("input", { class: "field", id: "d-year", type: "month", value: conv(old), placeholder: "AAAA-MM" })
      : h("input", { class: "field", id: "d-year", inputmode: "numeric", maxlength: 4, value: conv(old), placeholder: "ex. 2013" });
    dIn.replaceChildren(year);
    dateBox.replaceChildren(...[["day", "Un jour"], ["month", "Un mois"], ["year", "Une année"]].map(([k, l]) =>
      h("button", { type: "button", class: `chip ${dmode === k ? "on" : ""}`, onclick: () => { dmode = k; renderDate(true); } }, l)),
      h("button", { type: "button", class: "chip", onclick: () => { year.value = ""; } }, "Effacer"));
  };
  renderDate(true);
  // Date d'expiration (carte d'identité, passeport…) : MemoDoc prévient avant qu'elle arrive.
  const hasExp = values.fields && values.fields.expiration;
  const expIn = hasExp ? null : h("input", { class: "field", id: "d-exp", type: "date" });
  const fieldInputs = {};
  const fieldsBox = Object.entries(values.fields || {}).map(([k, f]) => {
    const low = f.confidence != null && f.confidence < 0.6;
    fieldInputs[k] = { label: f.label, el: h("input", { class: `field ${low ? "warn" : ""}`, value: f.value }) };
    return [h("label", { class: "lbl" }, f.label, tag(low)), fieldInputs[k].el];
  });

  // Qui peut voir ?
  let vis = values.visibility || "private";
  const targets = new Set(values.targets || []);
  const optsBox = h("div", { class: "opts" });
  const customBox = h("div");
  const seen = h("div", { class: "seen" });
  let hidden = !!values.hidden;
  const hideBox = h("div");
  const renderVis = () => {
    hideBox.replaceChildren(vis === "family" ? null : h("label", { class: "lbl", style: "font-weight:500" }, h("input", { type: "checkbox", checked: hidden, onchange: (e) => { hidden = e.target.checked; } }),
      "Cacher complètement aux autres (sans cadenas, on ne peut pas le demander)"));
    optsBox.replaceChildren(...[["private", "Privé", "Moi seulement (et la personne concernée)"], ["custom", "Certaines personnes", "Un groupe ou des personnes choisies"], ["family", "Toute la famille", "Tous les membres de MemoDoc"]].map(([k, l, d]) =>
      h("label", { class: `opt ${vis === k ? "on" : ""}` }, h("input", { type: "radio", name: "vis", checked: vis === k, onchange: () => { vis = k; renderVis(); } }), h("span", {}, h("b", {}, l), h("small", {}, d)))));
    if (vis !== "custom") { customBox.replaceChildren(); return; }
    const chip = (key, label) => h("button", { type: "button", class: `chip ${targets.has(key) ? "on" : ""}`, onclick: () => { targets.has(key) ? targets.delete(key) : targets.add(key); renderVis(); } }, label);
    customBox.replaceChildren(
      h("div", { class: "lbl" }, "Groupes"),
      h("div", { class: "wrapchips" }, groups.relations.map((g) => chip(`rel:${g.key}`, g.name)), groups.custom.map((g) => chip(`grp:${g.id}`, g.name))),
      h("div", { class: "lbl" }, "Ou des personnes"),
      h("div", { class: "wrapchips" }, state.members.filter((m) => m.id !== state.me.member.id).sort((a, b) => a.first_name.localeCompare(b.first_name)).map((m) => chip(`mem:${m.id}`, m.first_name))),
      seen);
    const ids = new Set();
    for (const t of targets) {
      const [k, v] = t.split(":");
      if (k === "rel") (groups.relations.find((g) => g.key === v)?.member_ids || []).forEach((i) => ids.add(i));
      if (k === "grp") (groups.custom.find((g) => g.id === Number(v))?.member_ids || []).forEach((i) => ids.add(i));
      if (k === "mem") ids.add(Number(v));
    }
    seen.textContent = ids.size ? `Le verront : ${[...ids].map((i) => M(i)?.first_name).filter(Boolean).join(", ")}` : "Choisissez au moins un groupe ou une personne.";
  };
  renderVis();
  const err = h("div");
  const btn = h("button", { class: "btn", type: "submit" }, submitLabel);
  return h("form", { onsubmit: async (e) => {
    e.preventDefault(); err.replaceChildren();
    if (vis === "custom" && !targets.size) { err.replaceChildren(errBox("Choisissez qui peut voir le document.")); return; }
    const fields = {};
    for (const [k, f] of Object.entries(fieldInputs)) fields[k] = { label: f.label, value: f.el.value };
    if (expIn && expIn.value) { const [y, mo, d] = expIn.value.split("-"); fields.expiration = { label: "Date d'expiration", value: `${d}/${mo}/${y}` }; }
    btn.disabled = true;
    try {
      await onSubmit({ title: title.value, folder_id: Number(folder.value), person_id: Number(person.value) || null, year: year.value, fields, visibility: vis, targets: [...targets], hidden: vis !== "family" && hidden, extra_folder_ids: extra.ids(), keywords: kw.words() });
    } catch (x) { err.replaceChildren(errBox(x)); btn.disabled = false; }
  } },
    header,
    preview ? h("details", { style: "margin-top:12px", open: true }, h("summary", { class: "muted" }, "Voir le document"), h("div", { class: "pageimgs" }, apiImg(preview, { alt: "Première page" }))) : null,
    fieldsBox.length ? [h("div", { class: "lbl", style: "margin-top:18px" }, "Informations lues sur le document"), h("div", { class: "card", style: "margin-top:0" }, fieldsBox)] : null,
    h("label", { class: "lbl", for: "d-title" }, "Titre", tag(warn.title)), title,
    h("label", { class: "lbl", for: "d-folder" }, "Dossier", tag(warn.folder_id)), folder,
    h("label", { class: "lbl" }, "Aussi dans d'autres dossiers ", h("small", { class: "muted" }, "(facultatif)")), extra.el,
    h("label", { class: "lbl" }, "Mots-clés ", h("small", { class: "muted" }, "(pour le retrouver en cherchant)")), kw.el,
    h("label", { class: "lbl", for: "d-person" }, "Ce document concerne", tag(warn.person_id)), person,
    h("label", { class: "lbl", for: "d-year" }, "Date du document ", h("small", { class: "muted" }, "(facultatif : pour le retrouver plus vite)")),
    h("div", { class: "wrapchips", style: "margin-bottom:6px" }, dateBox), dIn,
    expIn ? [h("label", { class: "lbl", for: "d-exp" }, "Date d'expiration (si le document en a une)"), expIn] : null,
    h("div", { class: "lbl", style: "margin-top:22px" }, "Qui peut voir ce document ?"), optsBox, customBox, hideBox,
    err, btn);
}

// ================================================================ Réglages

// ================================================================ Visibilité par défaut (page à part)

export async function viewVisibility() {
  const defaults = await api.get("/api/settings/defaults");
  state.groups = await api.get("/api/groups");
  await loadMembers();
  const relOpts = [["private", "Privé"], ["family", "Toute la famille"],
    ...state.groups.relations.map((g) => [`custom:rel:${g.key}`, g.name]),
    ...(state.groups.relations.some((g) => g.key === "siblings") && state.groups.relations.some((g) => g.key === "parents") ? [["custom:rel:siblings,rel:parents", "Frères, sœurs et parents"]] : []),
    ...state.groups.custom.map((g) => [`custom:grp:${g.id}`, g.name])];
  const sel = (sub) => {
    const opts = relOpts.some(([v]) => v === sub.value) ? relOpts : [...relOpts, [sub.value, "Personnalisé"]];
    return h("select", { class: "field", "aria-label": sub.name, onchange: async (e) => {
      await api.put("/api/settings/defaults", { values: { [sub.id]: e.target.value } }); toast("Enregistré");
    } }, opts.map(([v, l]) => h("option", { value: v, selected: v === sub.value }, l)));
  };
  return [
    h("h2", {}, "Visibilité par défaut, dossier par dossier"),
    h("p", { class: "small muted", style: "margin:0" }, "C'est le choix proposé quand vous ajoutez un document. Vous pouvez toujours le changer au moment de l'envoi."),
    ...defaults.map((t) => h("div", { class: "card" }, h("h3", {}, t.name), t.children.map((c) => h("div", { class: "set" }, h("span", {}, c.name), sel(c))))),
    h("h2", {}, "Mes groupes"),
    h("p", { class: "small muted", style: "margin:0" }, "Les groupes « frères et sœurs », « parents », « cousins »… sont calculés tout seuls à partir de l'arbre. Vous pouvez aussi créer les vôtres."),
    h("div", { class: "card" }, state.groups.relations.map((g) => h("div", { class: "set" }, h("b", {}, g.name), h("span", { class: "small muted" }, g.member_ids.map((i) => M(i)?.first_name).join(", ")))),
      state.groups.custom.map((g) => h("div", { class: "set" }, h("b", {}, g.name), h("span", { class: "small muted" }, g.member_ids.map((i) => M(i)?.first_name).join(", "), " ",
        h("button", { class: "chip", onclick: async () => { if (await ask(`Supprimer le groupe « ${g.name} » ?`)) { await api.del(`/api/groups/${g.id}`); rerender(); } } }, "Supprimer"))))),
    h("button", { class: "btn sec", onclick: newGroup }, "+ Créer un groupe"),
  ];
}

// « Mes clés » : codes et clés privés de la personne connectée (gardés chiffrés sur le serveur).
export async function viewKeys() {
  const keys = await api.get("/api/me/keys");
  const copy = async (t) => { try { await navigator.clipboard.writeText(t); toast("Copié"); } catch { toast("Appuyez longuement sur la valeur pour la copier"); } };
  const mask = (v) => (v.length <= 4 ? "••••" : "•".repeat(Math.min(12, v.length - 4)) + v.slice(-4));
  const row = (k) => {
    const val = h("code", { class: "keyval" }, mask(k.value));
    let shown = false;
    const eye = h("button", { class: "chip", onclick: () => { shown = !shown; val.textContent = shown ? k.value : mask(k.value); eye.textContent = shown ? "Cacher" : "Voir"; } }, "Voir");
    return h("div", { class: "card" },
      h("h3", { style: "margin:0 0 4px" }, k.name),
      k.note ? h("p", { class: "small muted", style: "margin:0 0 6px" }, k.note) : null,
      val,
      h("div", { class: "wrapchips", style: "margin-top:8px" }, eye,
        h("button", { class: "chip", onclick: () => copy(k.value) }, "Copier"),
        h("button", { class: "chip", onclick: () => keySheet(k) }, "Modifier"),
        h("button", { class: "chip", onclick: async () => { if (await ask(`Supprimer la clé « ${k.name} » ?`)) { await api.del(`/api/me/keys/${k.id}`); toast("Clé supprimée"); rerender(); } } }, "Supprimer")));
  };
  return [
    h("h2", {}, "🗝 Mes clés"),
    h("p", { class: "small muted", style: "margin:0" }, "Rangez ici vos codes et clés (Google, Apple, Supabase…) pour les retrouver facilement. Vous seul les voyez", DEMO ? " (dans la démo, elles restent sur cet appareil)." : ", et elles sont gardées chiffrées."),
    h("button", { class: "btn", onclick: () => keySheet(null) }, "+ Ajouter une clé"),
    ...(keys.length ? keys.map(row) : [h("p", { class: "muted" }, "Aucune clé pour l'instant.")]),
  ];
}

function keySheet(k) {
  const name = h("input", { class: "field", required: true, maxlength: 80, placeholder: "ex. Apple, identifiant de la clé", value: k?.name || "" });
  const value = h("textarea", { class: "field", required: true, placeholder: "Collez la clé ici", autocomplete: "off", autocapitalize: "off", spellcheck: false }, k?.value || "");
  const note = h("input", { class: "field", maxlength: 500, placeholder: "ex. App Store Connect, créée le 1er décembre", value: k?.note || "" });
  const close = sheet(h("form", { onsubmit: async (e) => {
    e.preventDefault();
    const body = { name: name.value, value: value.value, note: note.value };
    if (k) await api.put(`/api/me/keys/${k.id}`, body); else await api.post("/api/me/keys", body);
    close(); toast("Clé enregistrée"); rerender();
  } }, h("h2", {}, k ? "Modifier la clé" : "Nouvelle clé"),
    h("label", { class: "lbl" }, "Nom"), name, h("label", { class: "lbl" }, "Valeur"), value, h("label", { class: "lbl" }, "Note (facultatif)"), note,
    h("button", { class: "btn", type: "submit" }, "Enregistrer")));
}

// Verrou de l'appli (seulement dans les applis iPhone et Android).
// Notifications sur l'écran verrouillé de l'iPhone.
async function pushCard() {
  if (!pushSupported()) return null;
  const st = await pushState();
  const srv = await api.get("/api/push/status").catch(() => ({ configured: false, devices: 0 }));
  const on = st === "granted";
  const line = !srv.configured ? "Bientôt disponible : le serveur n'est pas encore relié à Apple."
    : on ? (srv.devices ? "Activées : vous recevez les messages et les nouvelles de la famille, même téléphone verrouillé." : "Autorisées, en cours de branchement…")
    : st === "denied" ? "Refusées. Pour les activer : Réglages de l'iPhone › MemoDoc › Notifications › Autoriser."
    : "Pas encore activées.";
  return h("div", { class: "card" }, h("h3", { style: "margin:0" }, "🔔 Notifications sur le téléphone"),
    h("p", { class: "small muted", style: "margin:4px 0 8px" }, line),
    !on && st !== "denied" ? h("button", { class: "btn sec", style: "margin-top:0", onclick: async () => { await startPush({ ask: true }); rerender(); } }, "Activer les notifications") : null,
    on && srv.configured ? h("button", { class: "chip", onclick: async () => {
      await startPush({ ask: false });
      const r = await api.post("/api/push/test").catch((x) => ({ ok: false, reason: x.message }));
      toast(r.ok ? "Envoyée : regardez en haut de l'écran" : (r.reason || `Pas envoyée (${(r.results || []).join(", ") || "aucun téléphone enregistré"})`));
    } }, "M'envoyer une notification d'essai") : null,
    localStorage.getItem("miff-push-last") ? h("p", { class: "small muted", style: "margin:6px 0 0;opacity:.7" }, `Détail technique : ${localStorage.getItem("miff-push-last")}`) : null);
}

async function lockCard() {
  const info = lockSupported() ? await lockInfo() : null;
  const box = h("input", { type: "checkbox", checked: lockEnabled(), "aria-label": "Verrouiller MemoDoc avec Face ID", onchange: (e) => {
    setLockEnabled(e.target.checked); toast(e.target.checked ? `${info?.label || "Face ID"} activé` : `${info?.label || "Face ID"} désactivé`);
  } });
  const last = localStorage.getItem("miff-lock-last");
  return h("div", { class: "card" },
    h("h3", { style: "margin:0 0 6px" }, "🔒 Protéger l'ouverture de MemoDoc"),
    info ? [
      h("div", { class: "set" }, h("b", {}, info.label === "le code du téléphone" ? "Code du téléphone" : info.label || "Face ID"), h("label", { class: "switch" }, box, h("span", {}))),
      h("p", { class: "small muted", style: "margin:4px 0 0" }, info.ok
        ? `À l'ouverture, et quand vous revenez après plus de 15 secondes, MemoDoc demande ${info.label} (ou le code du téléphone).`
        : "Votre téléphone n'a ni code, ni empreinte, ni Face ID : activez-en un dans les réglages du téléphone, ou utilisez le code MemoDoc ci-dessous."),
      h("button", { class: "chip", style: "margin-top:8px", onclick: async () => { const r = await testLock(); toast(r === "ok" ? "Ça marche : MemoDoc vous le demandera à l'ouverture" : r === "none" ? "Aucun verrou trouvé sur ce téléphone" : r === "cancel" ? "Annulé" : "Pas reconnu"); rerender(); } }, `Essayer ${info.label === "Face ID" ? "Face ID" : ""} maintenant`),
      last ? h("p", { class: "small muted", style: "margin:4px 0 0;opacity:.7" }, `Détail technique : ${last}`) : null,
      h("hr", { style: "border:0;border-top:1px solid var(--line);margin:12px 0" })] : null,
    h("div", { class: "set" }, h("b", {}, "Code MemoDoc (4 à 6 chiffres)"), h("span", { class: `pillst ${pinEnabled() ? "ok" : ""}` }, pinEnabled() ? "Activé" : "Désactivé")),
    h("p", { class: "small muted", style: "margin:4px 0 8px" }, "Un code à taper à l'ouverture de MemoDoc sur cet appareil, en plus ou à la place de Face ID. Il n'est gardé que sur cet appareil."),
    h("div", { class: "row" },
      h("button", { class: "btn sec small", onclick: () => pinSheet() }, pinEnabled() ? "Changer le code" : "Choisir un code"),
      pinEnabled() ? h("button", { class: "btn ghost small", onclick: async () => { await setPin(""); toast("Code MemoDoc retiré"); rerender(); } }, "Retirer le code") : null));
}
function pinSheet() {
  const f1 = h("input", { class: "field", type: "password", inputmode: "numeric", pattern: "[0-9]*", maxlength: 6, autocomplete: "off", placeholder: "Nouveau code (4 à 6 chiffres)", "aria-label": "Nouveau code" });
  const f2 = h("input", { class: "field", type: "password", inputmode: "numeric", pattern: "[0-9]*", maxlength: 6, autocomplete: "off", placeholder: "Le même code, encore une fois", "aria-label": "Confirmer le code" });
  const err = h("p", { class: "small", style: "color:var(--red);margin:6px 0 0", hidden: true });
  const close = sheet(h("h2", {}, "Code MemoDoc"),
    h("p", { class: "small muted", style: "margin-top:0" }, "Choisissez un code facile à retenir pour vous, difficile à deviner pour les autres (évitez 1234 ou votre année de naissance)."),
    f1, h("div", { style: "height:8px" }), f2, err,
    h("button", { class: "btn", style: "margin-top:12px", onclick: async () => {
      const a = f1.value.trim(), b = f2.value.trim();
      const bad = !/^\d{4,6}$/.test(a) ? "Le code doit faire de 4 à 6 chiffres." : a !== b ? "Les deux codes ne sont pas pareils." : /^(\d)\1+$|^(0123|1234|2345|3456|4567|5678|6789|123456|654321)$/.test(a) ? "Ce code est trop facile à deviner." : "";
      if (bad) { err.textContent = bad; err.hidden = false; return; }
      await setPin(a); close(); toast("Code MemoDoc activé"); rerender();
    } }, "Enregistrer le code"));
  setTimeout(() => f1.focus(), 250);
}

// Morceau de page qui se remplit quand il est prêt, sans faire attendre le reste.
function lazy(promise) {
  const box = h("div", { class: "lazy" });
  // Si c'est prêt avant que la page soit affichée, on attend que la case soit bien à l'écran pour la remplacer.
  const put = (nodes, n = 0) => { if (box.parentNode) box.replaceWith(...nodes); else if (n < 120) requestAnimationFrame(() => put(nodes, n + 1)); };
  Promise.resolve(promise).then((v) => put([v].flat(Infinity).filter(Boolean)))
    .catch((e) => { console.error("lazy", e); box.remove(); });
  return box;
}

export async function viewSettings() {
  const me = state.me;
  const membersReady = loadMembers();   // en parallèle : la page s'affiche tout de suite
  const demoBlock = [];
  if (DEMO) {
    const users = await _a.get("/api/demo/users");
    demoBlock.push(h("div", { class: "card" }, h("h3", {}, "Démonstration : essayer l'appli comme…"),
      h("p", { class: "small muted", style: "margin:0 0 8px" }, "Changez de personne pour voir que chacun ne voit que les documents qui lui sont partagés. Par exemple, Inès (une cousine) ne voit pas l'acte de naissance que Youssra partage avec ses frères, sœurs et parents."),
      h("div", { class: "wrapchips" }, users.map((u) => h("button", { class: `chip ${u.is_me ? "on" : ""}`, onclick: async () => { await _a.post("/api/demo/switch", { user_id: u.id }); location.hash = "#/arbre"; location.reload(); } }, u.first_name))),
      h("button", { class: "btn ghost", onclick: async () => { if (!await ask("Effacer vos essais et remettre la démo à zéro ?")) return; await _a.post("/api/demo/reset"); location.hash = "#/arbre"; location.reload(); } }, "Remettre la démo à zéro"),
      window.Capacitor ? h("button", { class: "btn sec", onclick: () => { localStorage.removeItem("miff-mode"); location.hash = "#/"; location.reload(); } }, "Quitter la démo et relier le MemoDoc de ma famille") : null));
  }
  const out = [
    ...demoBlock,
    h("div", { class: "prof" }, av(me.member, "big"), h("div", {}, h("h2", {}, fullName(me.member)), h("div", { class: "muted" }, `Identifiant : ${me.username}${me.is_admin ? " · administrateur" : ""}`))),
    h("a", { class: `card autolink ${me.needs_contact ? "warnbar" : ""}`, href: "#/contact" }, h("h3", { style: "margin:0" }, "📧 Mon e-mail et mon numéro"),
      h("p", { class: "small muted", style: "margin:4px 0 0" }, "Pour vous connecter avec l'un ou l'autre, et retrouver votre compte.")),
    lazy(pushCard()),
    lazy(lockCard()),
    me.is_admin ? h("a", { class: "card autolink", href: "#/stockage" }, h("h3", { style: "margin:0" }, "💾 Où ranger les documents"),
      h("p", { class: "small muted", style: "margin:4px 0 0" }, "NAS, PC, Supabase ou cloud : choisissez l'espace de stockage de la famille et ses sauvegardes.")) : null,
    me.is_admin ? h("a", { class: "card autolink", href: "#/ajouter-famille" }, h("h3", { style: "margin:0" }, "👪 Ajouter un membre à la famille"),
      h("p", { class: "small muted", style: "margin:4px 0 0" }, "Ajout rapide (avec comptes provisoires), fiche complète, ou lien à envoyer."))
      : h("a", { class: "card autolink", href: "#/ajouter-famille" }, h("h3", { style: "margin:0" }, "💍 Ajouter mon conjoint ou mes enfants"),
        h("p", { class: "small muted", style: "margin:4px 0 0" }, "Votre mari, votre femme, vos enfants : ils apparaissent tout de suite dans l'arbre.")),
    me.is_admin ? lazy(joinCodeCard()) : null,
    me.is_admin ? h("a", { class: "card autolink", href: "#/comptes" }, h("h3", { style: "margin:0" }, "🔑 Comptes et mots de passe"),
      h("p", { class: "small muted", style: "margin:4px 0 0" }, "Sur MemoDoc ou chez Supabase (avec « mot de passe oublié » par mail).")) : null,
    me.is_admin ? h("a", { class: "card autolink", href: "#/demenager" }, h("h3", { style: "margin:0" }, "📦 Déménager MemoDoc"),
      h("p", { class: "small muted", style: "margin:4px 0 0" }, "Exporter toute la famille dans un fichier, pour passer sur un NAS ou un autre hébergement.")) : null,
    h("a", { class: "card autolink", href: "#/automatisations" }, h("h3", { style: "margin:0" }, "⚡ Automatisations"),
      h("p", { class: "small muted", style: "margin:4px 0 0" }, "Relier ma boîte mail : la quittance de loyer, les factures, les fiches de paie… rangées toutes seules chaque mois.")),
    lazy(whatsappCard()),
    installCard(),
    h("a", { class: "card autolink", href: "#/cles" }, h("h3", { style: "margin:0" }, "🗝 Mes clés"),
      h("p", { class: "small muted", style: "margin:4px 0 0" }, "Mon petit carnet privé : codes, clés et identifiants de mes comptes. Moi seul les vois.")),
    h("a", { class: "card autolink", href: "#/visibilite" }, h("h3", { style: "margin:0" }, "👁 Visibilité par défaut"),
      h("p", { class: "small muted", style: "margin:4px 0 0" }, "Qui voit mes documents, dossier par dossier. Et mes groupes (frères et sœurs, parents, cousins…).")),
  ];
  if (me.is_admin) out.push(lazy((async () => { const part = []; await adminPart(part); return part; })()));
  out.push(h("h2", {}, "Sécurité"), lazy(emailCard()), lazy(twofaCard()), h("button", { class: "btn ghost", onclick: changePassword }, "Changer mon mot de passe"),
    h("button", { class: "btn danger", onclick: async () => { await stopPush(); await api.post("/api/logout"); location.hash = "#/connexion"; location.reload(); } }, "Se déconnecter"),
    h("button", { class: "btn ghost", style: "color:#b3261e", onclick: deleteMeSheet }, "Supprimer mon compte"),
    h("p", { class: "small muted", style: "text-align:center;margin-top:20px" }, `MemoDoc ${me.ocr ? "· lecture automatique active" : "· lecture automatique indisponible (Tesseract manquant)"}`));
  return out;
  async function adminPart(out) {
    const [accs] = await Promise.all([api.get("/api/accounts"), membersReady]);
    const without = state.members.filter((m) => !m.has_account && !m.deceased && !m.death_date);
    out.push(h("h2", {}, "Faire entrer la famille"),
      h("p", { class: "small muted", style: "margin:0" }, "Trois façons : le lien pour rejoindre la famille (en haut de cette page), l'ajout rapide, ou une invitation personnelle (fiche de la personne › « Inviter »)."),
      h("h2", {}, "Comptes de la famille"),
      h("p", { class: "small muted", style: "margin:0" }, "Les chefs de famille invitent, acceptent les nouveaux et gèrent les comptes. Nommez-en un par branche (une tante, un oncle, la belle-famille…)."),
      h("div", { class: "card" }, accs.map((a) => h("div", { class: "set acct" }, h("span", {}, `${a.first_name} ${a.last_name}`.trim(), " ", h("small", { class: "muted" }, `· ${a.username}`)),
        h("span", { class: "row acctctl" },
        h("label", { class: "chefl small" }, "Chef", h("span", { class: "switch" }, h("input", { type: "checkbox", checked: !!a.is_admin, "aria-label": `${a.first_name} chef de famille`, onchange: async (e) => {
          try { await api.put(`/api/accounts/${a.id}/admin`, { is_admin: e.target.checked }); toast(e.target.checked ? `${a.first_name} est chef de famille` : "C'est noté"); if (a.member_id === me.member.id && !e.target.checked) location.reload(); }
          catch (x) { e.target.checked = !e.target.checked; toast(x.message); }
        } }), h("span", {}))),
        a.has_2fa && a.member_id !== me.member.id ? h("button", { class: "chip", title: "Téléphone perdu : retirer sa double sécurité", onclick: async () => {
          if (!await ask(`${a.first_name} a perdu son téléphone ? Retirer sa double sécurité ? Il pourra la réactiver ensuite.`)) return;
          try { await api.post(`/api/accounts/${a.id}/2fa-reset`); toast("Double sécurité retirée"); window.dispatchEvent(new HashChangeEvent("hashchange")); } catch (x) { toast(x.message); }
        } }, "🔐 Débloquer") : null,
        a.member_id === me.member.id ? null : h("button", { class: "chip", title: "Supprimer ce compte", onclick: async () => {
          if (!await ask(`Supprimer le compte de ${a.first_name} ? Ses documents et ses messages seront effacés. Sa fiche reste dans l'arbre. On ne peut pas revenir en arrière.`)) return;
          try { await api.del(`/api/accounts/${a.id}`); toast("Compte supprimé"); rerender(); } catch (x) { toast(x.message); }
        } }, "🗑"),
        a.member_id === me.member.id ? h("span", { class: "small muted" }, "vous") : h("button", { class: "chip", onclick: async () => {
          if (!await ask(`Donner un mot de passe provisoire à ${a.first_name} ?`)) return;
          const r = await api.post(`/api/accounts/${a.id}/reset`);
          sheet(h("h2", {}, "Mot de passe provisoire"), h("p", {}, `Donnez ce mot de passe à ${a.first_name}. Il pourra le changer dans ses réglages.`), h("div", { class: "linkbox" }, r.temporary_password));
        } }, "Mot de passe oublié"))))),
      without.length ? h("div", { class: "hint" }, "Pas encore de compte : ", without.map((m) => m.first_name).join(", "), ". Ouvrez leur fiche dans l'arbre et touchez « Inviter ».") : null);
  }
}

function rerender() { window.dispatchEvent(new HashChangeEvent("hashchange")); }

function newGroup() {
  const name = h("input", { class: "field", required: true, placeholder: "ex. Succession de grand-père" });
  const chosen = new Set();
  const box = h("div", { class: "wrapchips" });
  const render = () => box.replaceChildren(...state.members.filter((m) => m.id !== state.me.member.id).sort((a, b) => a.first_name.localeCompare(b.first_name))
    .map((m) => h("button", { type: "button", class: `chip ${chosen.has(m.id) ? "on" : ""}`, onclick: () => { chosen.has(m.id) ? chosen.delete(m.id) : chosen.add(m.id); render(); } }, m.first_name)));
  render();
  const close = sheet(h("form", { onsubmit: async (e) => {
    e.preventDefault();
    if (!chosen.size) return toast("Choisissez au moins une personne");
    await api.post("/api/groups", { name: name.value, member_ids: [...chosen] }); close(); toast("Groupe créé"); rerender();
  } }, h("h2", {}, "Nouveau groupe"), h("label", { class: "lbl" }, "Nom du groupe"), name, h("div", { class: "lbl" }, "Personnes"), box,
    h("button", { class: "btn", type: "submit" }, "Créer le groupe")));
}

function deleteMeSheet() {
  const pw = h("input", { class: "field", id: "del-pw", type: "password", autocomplete: "current-password", required: true });
  const err = h("div");
  const close = sheet(h("form", { onsubmit: async (e) => {
    e.preventDefault(); err.replaceChildren();
    if (!await ask("Dernière vérification : supprimer votre compte pour de bon ?")) return;
    try { await api.post("/api/me/delete", { password: pw.value }); close(); location.hash = "#/connexion"; location.reload(); }
    catch (x) { err.replaceChildren(errBox(x)); }
  } },
    h("h2", {}, "Supprimer mon compte"),
    h("p", {}, "Votre compte, vos documents, vos messages et votre boîte mail reliée seront effacés. Votre fiche reste dans l'arbre de la famille (prénom et liens), sans compte."),
    h("p", { class: "small muted" }, "On ne peut pas revenir en arrière."),
    h("label", { class: "lbl", for: "del-pw" }, "Mon mot de passe"), pw, err,
    h("button", { class: "btn danger", type: "submit" }, "Supprimer mon compte"),
    h("button", { class: "btn ghost", type: "button", onclick: () => close() }, "Annuler")));
}

function changePassword() {
  const o = h("input", { class: "field", type: "password", autocomplete: "current-password", required: true });
  const n = h("input", { class: "field", type: "password", autocomplete: "new-password", minlength: 8, required: true });
  const err = h("div");
  const close = sheet(h("form", { onsubmit: async (e) => {
    e.preventDefault();
    try { await api.post("/api/me/password", { old: o.value, new: n.value }); close(); toast("Mot de passe changé"); } catch (x) { err.replaceChildren(errBox(x)); }
  } }, h("h2", {}, "Changer mon mot de passe"), h("label", { class: "lbl" }, "Mot de passe actuel"), o, h("label", { class: "lbl" }, "Nouveau mot de passe (8 caractères minimum)"), n, err,
    h("button", { class: "btn", type: "submit" }, "Changer")));
}

// Installer l'appli sur le téléphone
let deferredPrompt = null;
window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); deferredPrompt = e; });

function installCard() {
  const standalone = matchMedia("(display-mode: standalone)").matches || navigator.standalone;
  if (standalone) return null;
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  return h("div", { class: "card install" }, h("h3", {}, "📲 Installer MemoDoc sur ce téléphone"),
    deferredPrompt ? h("button", { class: "btn", style: "margin-top:4px", onclick: async () => { deferredPrompt.prompt(); await deferredPrompt.userChoice; deferredPrompt = null; rerender(); } }, "Installer l'appli") : null,
    ios ? h("div", {}, "Sur iPhone, dans Safari :", h("ol", {}, h("li", {}, "touchez le bouton Partager (le carré avec une flèche) ;"), h("li", {}, "choisissez « Sur l'écran d'accueil » ;"), h("li", {}, "touchez « Ajouter ». L'icône MemoDoc apparaît avec vos applis.")))
      : h("div", {}, "Sur Android, dans Chrome :", h("ol", {}, h("li", {}, "touchez le menu ⋮ en haut à droite ;"), h("li", {}, "choisissez « Installer l'application » (ou « Ajouter à l'écran d'accueil »)."))));
}

function debounce(fn, ms) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; }

// ================================================================ Documents à cadenas et demandes d'accès

const DURATIONS = [["once", "Une seule fois", "24 heures"], ["7d", "7 jours", "puis l'accès s'arrête"], ["always", "Pour toujours", "jusqu'à ce qu'il le retire"]];
const durLabel = (k) => (DURATIONS.find((d) => d[0] === k) || DURATIONS[1])[1].toLowerCase();

function lockedDocView(d) {
  const r = d.request;
  const status = !r ? null
    : r.status === "pending" ? h("div", { class: "detected" }, h("b", {}, "Demande envoyée"), `${d.owner_name || "Le propriétaire"} a été prévenu. Vous recevrez une notification avec sa réponse.`)
    : r.status === "refused" ? h("div", { class: "err" }, `Demande refusée${r.answer ? ` : « ${r.answer} »` : "."}`)
    : null;
  return [
    h("div", { class: "crumb" }, h("a", { href: "#/documents" }, "Documents"), "›", h("span", {}, d.parent_folder_name), "›", h("a", { href: `#/dossier/${d.folder_id}` }, d.folder_name)),
    h("div", { class: "lockhero" }, h("span", { class: "ic lock big" }, icon("lock")),
      h("h2", {}, d.title), h("div", { class: "muted small" }, [d.person_name, d.owner_name ? `ajouté par ${d.owner_name}` : ""].filter(Boolean).join(" · ")),
      h("p", {}, `Ce document est privé. Vous pouvez demander à ${d.owner_name || "son propriétaire"} de vous le montrer, en expliquant pourquoi.`)),
    status,
    !r || r.status !== "pending" ? h("button", { class: "btn", onclick: () => requestSheet(d) }, r?.status === "refused" ? "Redemander l'accès" : "Demander l'accès") : null,
  ];
}

function requestSheet(d) {
  let dur = "7d";
  const reason = h("textarea", { class: "field", id: "rq-reason", placeholder: "Ex. : j'en ai besoin pour mon dossier de bourse", maxlength: 500 });
  const opts = h("div", { class: "opts" });
  const renderOpts = () => opts.replaceChildren(...DURATIONS.map(([k, l, s2]) => h("label", { class: `opt ${dur === k ? "on" : ""}` },
    h("input", { type: "radio", name: "dur", checked: dur === k, onchange: () => { dur = k; renderOpts(); } }), h("span", {}, h("b", {}, l), h("small", {}, s2)))));
  renderOpts();
  const err = h("div");
  const close = sheet(h("form", { onsubmit: async (e) => {
    e.preventDefault(); err.replaceChildren();
    try { await api.post(`/api/documents/${d.id}/request`, { reason: reason.value, duration: dur }); close(); toast("Demande envoyée"); window.dispatchEvent(new HashChangeEvent("hashchange")); }
    catch (x) { err.replaceChildren(errBox(x)); }
  } },
    h("h2", {}, "Demander l'accès"),
    h("p", { class: "muted", style: "margin-top:0" }, `${d.title}${d.person_name ? " · " + d.person_name : ""}`),
    h("label", { class: "lbl", for: "rq-reason" }, "Pourquoi en avez-vous besoin ?"), reason,
    h("div", { class: "lbl" }, "Pendant combien de temps ?"), opts,
    err, h("button", { class: "btn", type: "submit" }, "Envoyer la demande"), h("button", { class: "btn ghost", type: "button", onclick: () => close() }, "Annuler")));
  setTimeout(() => reason.focus(), 50);
}

function requestCard(r, after) {
  const answer = (accept) => answerSheet(r, accept, after);
  return h("div", { class: "card req" },
    h("div", { class: "reqhead" }, av(M(r.from_member)), h("span", {}, h("b", {}, r.from_name), " demande à voir ", h("a", { href: `#/document/${r.doc_id}` }, r.doc_title))),
    h("blockquote", {}, r.reason),
    h("div", { class: "small muted" }, `Durée demandée : ${durLabel(r.duration)} · ${frDate(r.at)}`),
    h("div", { class: "row" }, h("button", { class: "btn", onclick: () => answer(true) }, "Accepter"), h("button", { class: "btn ghost", onclick: () => answer(false) }, "Refuser")));
}

function answerSheet(r, accept, after) {
  const refresh = () => (after ? after() : window.dispatchEvent(new HashChangeEvent("hashchange")));
  {
    let dur = r.duration;
    const msg = h("input", { class: "field", placeholder: accept ? "Un petit mot (facultatif)" : "Pourquoi ? (facultatif)" });
    const opts = h("div", { class: "opts" });
    const renderOpts = () => opts.replaceChildren(...DURATIONS.map(([k, l, s2]) => h("label", { class: `opt ${dur === k ? "on" : ""}` },
      h("input", { type: "radio", name: "adur", checked: dur === k, onchange: () => { dur = k; renderOpts(); } }), h("span", {}, h("b", {}, l), h("small", {}, s2)))));
    renderOpts();
    const close = sheet(h("h2", {}, accept ? `Montrer le document à ${r.from_name}` : `Refuser la demande de ${r.from_name}`),
      accept ? [h("div", { class: "lbl" }, "Pendant combien de temps ?"), opts] : null,
      msg,
      h("button", { class: accept ? "btn" : "btn danger", onclick: async () => {
        try { await api.post(`/api/requests/${r.id}/answer`, { accept, duration: dur, message: msg.value }); close(); toast(accept ? "Accès accordé" : "Demande refusée"); refresh(); }
        catch (x) { toast(x.message); }
      } }, accept ? "Accepter" : "Refuser"),
      h("button", { class: "btn ghost", onclick: () => close() }, "Annuler"));
  }
}

// ================================================================ Notifications

export async function viewNotifications() {
  await loadMembers();
  const data = await api.get("/api/notifications");
  api.post("/api/notifications/read").then(() => refreshBadges()).catch(() => {});
  const stLabel = { pending: "en attente", accepted: "acceptée", refused: "refusée" };
  localStorage.setItem("miff-bday-seen", localISO(new Date()));
  const bdays = upcomingBirthdays(30);
  const exp = await api.get("/api/expiring").catch(() => []);
  const joins = await joinRequestCards();
  return [
    joins,
    exp.length ? [h("h2", { style: "margin-top:4px" }, "📄 Documents à renouveler"), h("div", { class: "card" }, exp.map((d) => {
      const e = expiryInfo(d) || { txt: "" };
      return h("a", { class: "notif new", href: `#/document/${d.id}` }, h("span", { class: "nic" }, e.cls === "exp-red" ? "⛔" : "⚠️"),
        h("span", {}, h("b", {}, d.title), h("small", {}, e.txt)));
    }))] : null,
    data.requests.length ? [h("h2", { style: "margin-top:4px" }, "À vous de répondre"), ...data.requests.map((r) => requestCard(r))] : null,
    bdays.length ? [h("h2", { style: "margin-top:4px" }, "🎂 Anniversaires à venir"), h("div", { class: "card" }, bdays.map(({ m, inDays, age }) =>
      h("div", { class: `notif ${inDays === 0 ? "new" : ""}` }, h("a", { href: `#/personne/${m.id}` }, av(m)),
        h("span", {}, h("a", { href: `#/personne/${m.id}`, class: "plain" }, h("b", {}, fullName(m))), h("small", {}, `${whenTxt(inDays)} · ${age} ans · ${frDate(m.birth_date).replace(/ \d{4}$/, "")}`)),
        inDays === 0 ? wishButton(m, "Souhaiter") : null)))] : null,
    h("h2", {}, "Notifications"),
    data.notifications.length ? h("div", { class: "card" }, data.notifications.map((n) => h("a", { class: `notif ${n.read ? "" : "new"}`, href: n.link || "#/arbre" },
      h("span", { class: "nic" }, { birth: "👶", request: "🔑", answer: "✉️", join: "👋", auto: "⚡", whatsapp: "📲", shared: "📄", upload: "📥", saving: "💰" }[n.kind] || "•"), h("span", {}, n.text, h("small", {}, frDate(n.at))))))
      : h("div", { class: "empty" }, "Rien de nouveau pour le moment."),
    data.my_requests.length ? [h("h2", {}, "Mes demandes"), h("div", { class: "card" }, data.my_requests.map((r) => h("a", { class: "notif", href: `#/document/${r.doc_id}` },
      h("span", { class: "nic" }, r.status === "accepted" ? "✅" : r.status === "refused" ? "⛔" : "⏳"),
      h("span", {}, `${r.doc_title} · ${stLabel[r.status]}`, h("small", {}, r.status === "accepted" ? (r.until ? `jusqu'au ${frDate(r.until)}` : "sans limite") : r.answer ? `« ${r.answer} »` : frDate(r.at))))))] : null,
  ];
}

export async function refreshBadges() {
  try {
    const b = await api.get("/api/badges");
    if (!state.members.length && state.me) await loadMembers().catch(() => {});
    b.notifs = (b.notifs || 0) + birthdaysToday();
    document.querySelectorAll("[data-badge]").forEach((el) => { const n = b[el.dataset.badge] || 0; el.textContent = n > 9 ? "9+" : n; el.hidden = !n; });
    const n = b.chats || 0;
    if (n > lastChats && !document.hidden) showMessageBanner().catch(() => {});
    lastChats = n;
  } catch {}
}

// Nouveau message : un bandeau en haut de l'écran, même sans les notifications du téléphone.
let lastChats = 0, bannerTimer = 0;
async function showMessageBanner() {
  const chats = await api.get("/api/chats");
  const c = chats.find((x) => x.unread > 0 && location.hash !== "#/chat/" + x.key);
  if (!c) return;
  document.querySelector(".msgbanner")?.remove();
  const close = () => { el.classList.add("out"); setTimeout(() => el.remove(), 250); };
  const el = h("a", { class: "msgbanner", href: "#/chat/" + c.key, onclick: () => close() },
    h("span", { class: "mb-ico" }, icon("chat")),
    h("span", { class: "mb-txt" }, h("b", {}, c.unread > 1 ? `${c.name} · ${c.unread} nouveaux messages` : c.name), h("span", {}, c.last_text || "Nouveau message")));
  document.body.append(el);
  chime("in");
  try { navigator.vibrate?.(60); } catch {}
  clearTimeout(bannerTimer); bannerTimer = setTimeout(close, 6000);
}

// ================================================================ Naissance

export function birthSheet() {
  const me = M(state.me.member.id);
  const kids = state.members.filter((x) => x.father_id === me.id || x.mother_id === me.id);
  const spouse = (me.spouses || []).map(M).find(Boolean);
  const f = {};
  const fatherDef = me.sex === "F" ? spouse?.id : me.id, motherDef = me.sex === "F" ? me.id : spouse?.id;
  const peopleSelect = (k, sex, def) => (f[k] = h("select", { class: "field", id: "b-" + k }, h("option", { value: "" }, "—"),
    state.members.filter((x) => !x.sex || x.sex === sex).sort((a, b) => a.first_name.localeCompare(b.first_name)).map((x) => h("option", { value: x.id, selected: x.id === def }, fullName(x)))));
  const today = new Date().toISOString().slice(0, 10);
  const photo = h("input", { type: "file", accept: "image/*", id: "b-photo" });
  const err = h("div");
  const btn = h("button", { class: "btn", type: "submit" }, "Annoncer la naissance");
  const close = sheet(h("form", { onsubmit: async (e) => {
    e.preventDefault(); err.replaceChildren(); btn.disabled = true;
    const fd = new FormData();
    for (const k of ["first_name", "last_name", "sex", "birth_date", "birth_place", "father_id", "mother_id", "message"]) fd.append(k, f[k].value);
    if (photo.files[0]) fd.append("photo", photo.files[0]);
    try { const r = await api.form("/api/births", fd); close(); toast("Naissance annoncée à toute la famille"); state.tree = null; location.hash = `#/personne/${r.id}`; }
    catch (x) { err.replaceChildren(errBox(x)); btn.disabled = false; }
  } },
    h("h2", {}, "Annoncer une naissance"),
    h("p", { class: "muted small", style: "margin-top:0" }, "Le bébé sera ajouté à l'arbre et toute la famille sera prévenue dans le chat."),
    h("label", { class: "lbl", for: "b-first_name" }, "Prénom du bébé"), (f.first_name = h("input", { class: "field", id: "b-first_name", required: true })),
    h("label", { class: "lbl", for: "b-sex" }, "C'est"), (f.sex = h("select", { class: "field", id: "b-sex" }, h("option", { value: "F" }, "Une fille"), h("option", { value: "M" }, "Un garçon"))),
    h("label", { class: "lbl", for: "b-birth_date" }, "Date de naissance"), (f.birth_date = h("input", { class: "field", id: "b-birth_date", type: "date", value: today, max: today })),
    h("label", { class: "lbl", for: "b-birth_place" }, "Lieu de naissance"), (f.birth_place = h("input", { class: "field", id: "b-birth_place", placeholder: "ex. Mamoudzou" })),
    h("label", { class: "lbl", for: "b-father_id" }, "Père"), peopleSelect("father_id", "M", fatherDef),
    h("label", { class: "lbl", for: "b-mother_id" }, "Mère"), peopleSelect("mother_id", "F", motherDef),
    h("label", { class: "lbl", for: "b-last_name" }, "Nom de famille"), (f.last_name = h("input", { class: "field", id: "b-last_name", value: (me.sex === "F" ? spouse?.last_name : me.last_name) || me.last_name || "" })),
    h("label", { class: "lbl", for: "b-photo" }, "Une photo (facultatif)"), photo,
    h("label", { class: "lbl", for: "b-message" }, "Un mot pour la famille (facultatif)"), (f.message = h("textarea", { class: "field", id: "b-message", placeholder: kids.length ? "" : "ex. La maman et le bébé vont bien !" })),
    err, btn, h("button", { class: "btn ghost", type: "button", onclick: () => close() }, "Annuler")));
}

// ================================================================ Chat

export const dmKey = (a, b) => `dm:${Math.min(a, b)}-${Math.max(a, b)}`;

// ---- Chat : petits outils
// Un bouton de la barre d'écriture qui ne ferme pas le clavier quand on le touche (Envoyer).
function keepKb(btn, act) {
  btn.addEventListener("mousedown", (e) => e.preventDefault());
  btn.addEventListener("touchend", (e) => { e.preventDefault(); act(); });
  return btn;
}
// Animation « la bulle vole » : de l'endroit d'où vient le message (champ, document choisi) jusqu'à sa place.
function flyIn(el, from) {
  if (!from || matchMedia("(prefers-reduced-motion: reduce)").matches || !el.animate) return;
  const to = el.getBoundingClientRect();
  if (!to.width) return;
  const dx = from.left + from.width / 2 - (to.left + to.width / 2), dy = from.top + from.height / 2 - (to.top + to.height / 2);
  const sc = Math.max(0.35, Math.min(1, from.width / to.width));
  el.animate([
    { transform: `translate(${dx}px, ${dy}px) scale(${sc})`, opacity: 0.6, borderRadius: "18px" },
    { transform: "translate(0,0) scale(1.04)", opacity: 1, offset: 0.8 },
    { transform: "none", opacity: 1 },
  ], { duration: 480, easing: "cubic-bezier(.2,.8,.2,1)" });
}
// Envoi d'un texte : le texte quitte la barre, s'envole en arc vers sa place, puis la bulle « pop » avec un halo.
function sendFly(bubble, field, btn, txt, file) {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches || !bubble.animate) return;
  const to = bubble.getBoundingClientRect(), fr = field.getBoundingClientRect();
  if (!to.width) return;
  btn?.animate([{ transform: "scale(1) rotate(0)" }, { transform: "scale(.7) rotate(-25deg)" }, { transform: "translateX(6px) scale(1.15) rotate(0)" }, { transform: "none" }], { duration: 420, easing: "ease-out" });
  const ghost = h("div", { class: "sendghost" }, file ? "📷 Photo" : txt.slice(0, 120));
  document.body.append(ghost);
  const g = ghost.getBoundingClientRect();
  const x0 = fr.left + 14, y0 = fr.top + fr.height / 2 - g.height / 2;
  const x1 = to.right - g.width, y1 = to.top + to.height / 2 - g.height / 2;
  const mx = (x0 + x1) / 2 + 30, my = Math.min(y0, y1) - 60;
  ghost.style.left = "0px"; ghost.style.top = "0px";
  bubble.style.opacity = "0";
  const anim = ghost.animate([
    { transform: `translate(${x0}px,${y0}px) scale(.85)`, opacity: 0.4, filter: "blur(1px)", background: "#1f6a4b", color: "#fff" },
    { transform: `translate(${mx}px,${my}px) scale(1.08) rotate(-3deg)`, opacity: 1, filter: "blur(0)", offset: 0.5, background: "#1f6a4b", color: "#fff" },
    { transform: `translate(${x1}px,${y1}px) scale(1)`, opacity: 1, filter: "blur(0)", background: "#e3f2ea", color: "#14201a" },
  ], { duration: 520, easing: "cubic-bezier(.3,.7,.2,1)", fill: "forwards" });
  anim.onfinish = () => {
    ghost.remove();
    const live = bubble.isConnected ? bubble : document.querySelector(".msgs .msg.mine:last-of-type");
    if (!live) return;
    live.style.opacity = "";
    live.animate([{ transform: "scale(.9)" }, { transform: "scale(1.06)" }, { transform: "none" }], { duration: 300, easing: "ease-out" });
    live.classList.add("halo"); setTimeout(() => live.classList.remove("halo"), 700);
  };
}
const QUICK_REACTS = ["❤️", "😂", "😮", "😢", "😡", "👍"];
const MORE_REACTS = ["🙏", "🔥", "🎉", "👏", "😍", "🥰", "😅", "🤣", "😭", "🤲", "💯", "👀", "🙌", "😘", "🤔", "😁", "💪", "✅"];
const BIG_EMOJI = /^(?:\p{Extended_Pictographic}\uFE0F?(?:\u200D\p{Extended_Pictographic}\uFE0F?)*\s*){1,3}$/u;
// Texte tel quel (les émojis restent des émojis, pas des icônes).
const rawText = (t) => document.createTextNode(t || "");
// Texte d'un message : liens cliquables, émojis gardés.
function richText(t) {
  const out = [], re = /(https?:\/\/[^\s<]+[^\s<.,;:!?)\]'"»])/g;
  let last = 0;
  for (const m of t.matchAll(re)) {
    if (m.index > last) out.push(rawText(t.slice(last, m.index)));
    const a = document.createElement("a"); a.href = m[0]; a.target = "_blank"; a.rel = "noopener"; a.textContent = m[0]; out.push(a);
    last = m.index + m[0].length;
  }
  if (last < t.length) out.push(rawText(t.slice(last)));
  return out;
}
const toDate = (at) => new Date(at.replace(" ", "T") + (at.length <= 19 ? "Z" : ""));
const timeHM = (at) => (at ? toDate(at).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }) : "");
const dateLong = (at) => (at ? toDate(at).toLocaleDateString("fr-FR", { day: "numeric", month: "short" }).toUpperCase() + " À " + timeHM(at) : "");
function dayLabel(at) {
  const d = toDate(at), now = new Date(), y = new Date(now); y.setDate(now.getDate() - 1);
  if (d.toDateString() === now.toDateString()) return "Aujourd'hui";
  if (d.toDateString() === y.toDateString()) return "Hier";
  return d.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", ...(d.getFullYear() !== now.getFullYear() ? { year: "numeric" } : {}) });
}

function timeShort(at) {
  if (!at) return "";
  const d = new Date(at.replace(" ", "T") + "Z"), now = new Date();
  if (d.toDateString() === now.toDateString()) return d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
  return d.toLocaleDateString("fr-FR", { day: "numeric", month: "short" });
}

export async function viewChats() {
  await loadMembers();
  const list = await api.get("/api/chats");
  const meId = state.me.member.id;
  const fam = list.find((c) => c.kind === "family");
  const dms = list.filter((c) => c.kind !== "family");
  const people = state.members.filter((x) => x.id !== meId && x.has_account).sort((a, b) => a.first_name.localeCompare(b.first_name));
  const box = h("div");
  const row = (c) => h("a", { class: `chatrow ${c.unread ? "unread" : ""}`, href: `#/chat/${c.key}` },
    c.kind === "dm" ? av(M(c.other)) : h("span", { class: "av grp" }, "💬"),
    h("span", { class: "cbody" }, h("span", { class: "ctop" }, h("b", {}, c.name), h("small", {}, timeShort(c.last_at))),
      h("span", { class: "cbot" }, h("small", {}, c.last_text || "Pas encore de message"), c.unread ? h("em", {}, c.unread) : null)));
  const render = (q = "") => {
    const nq = norm(q);
    const match = (c) => !nq || norm(c.name + " " + c.last_text).includes(nq);
    const shown = dms.filter(match);
    const extra = nq ? people.filter((x) => norm(x.first_name).includes(nq) && !dms.some((c) => c.other === x.id)) : [];
    box.replaceChildren(...[
      fam && match(fam) ? h("a", { class: "famcard", href: `#/chat/${fam.key}` },
        h("span", { class: "famic" }, "🏠"),
        h("span", { class: "cbody" }, h("span", { class: "ctop" }, h("b", {}, "Toute la famille"), h("small", {}, timeShort(fam.last_at))),
          h("span", { class: "cbot" }, h("small", {}, fam.last_text || `${fam.member_count} personnes`), fam.unread ? h("em", {}, fam.unread) : null))) : null,
      !nq && people.length ? [h("div", { class: "sectit" }, "Écrire à"), h("div", { class: "avrow" }, people.map((x) =>
        h("a", { href: `#/chat/${dmKey(meId, x.id)}` }, av(x), h("span", {}, x.first_name))))] : null,
      h("div", { class: "sectit" }, "Messages"),
      shown.length || extra.length ? h("div", { class: "chatlist" }, shown.map(row), extra.map((x) => h("a", { class: "chatrow", href: `#/chat/${dmKey(meId, x.id)}` }, av(x),
        h("span", { class: "cbody" }, h("span", { class: "ctop" }, h("b", {}, x.first_name)), h("span", { class: "cbot" }, h("small", {}, "Nouvelle conversation"))))))
        : h("div", { class: "empty" }, nq ? "Aucune conversation trouvée." : "Pas encore de conversation. Touchez un prénom ci-dessus pour écrire."),
    ].flat().filter(Boolean));
  };
  render();
  return [
    h("label", { class: "searchbar" }, icon("search"), h("input", { type: "search", placeholder: "Rechercher", "aria-label": "Rechercher une conversation", oninput: (e) => render(e.target.value) })),
    box,
    h("button", { class: "fab", "aria-label": "Nouveau message", onclick: () => newDmSheet() }, icon("edit")),
  ];
}

function newDmSheet() {
  const me = state.me.member.id;
  const close = sheet(h("h2", {}, "Nouveau message"), h("div", { class: "people" },
    state.members.filter((x) => x.id !== me && x.has_account).sort((a, b) => a.first_name.localeCompare(b.first_name)).map((x) =>
      h("a", { class: "person", href: `#/chat/${dmKey(me, x.id)}`, onclick: () => close() }, av(x), x.first_name))),
    h("p", { class: "small muted" }, "Seules les personnes qui ont un compte MemoDoc apparaissent ici."),
    h("button", { class: "btn ghost", onclick: () => close() }, "Annuler"));
}

let chatTimer = null;
export async function viewChat(key) {
  await loadMembers();
  let data;
  try { data = await api.get(`/api/chats/${encodeURIComponent(key)}`); } catch (e) { return errBox(e); }
  refreshBadges();
  const list = h("div", { class: "msgs" });
  let lastId = 0;
  const bubble = (m) => {
    if ((m.kind === "request" || m.kind === "answer") && m.request) {
      const r = m.request;
      const st = { pending: ["En attente", "wait"], accepted: ["Accepté", "ok"], refused: ["Refusé", "no"] }[r.status];
      if (m.kind === "answer") return h("div", { class: `msg sys ${m.mine ? "mine" : ""}` },
        h("span", { class: "txt" }, r.status === "accepted" ? `✅ ${m.from_name} a accepté de montrer « ${r.doc_title} »${r.until ? ` jusqu'au ${frDate(r.until)}` : ""}.` : `⛔ ${m.from_name} a refusé de montrer « ${r.doc_title} ».`),
        m.text ? h("span", { class: "txt" }, `« ${m.text} »`) : null,
        r.status === "accepted" && !m.mine ? h("a", { class: "linkbtn", href: `#/document/${r.doc_id}` }, "Ouvrir le document") : null,
        h("small", { class: "time" }, timeShort(m.at)));
      return h("div", { class: `reqmsg ${m.mine ? "mine" : ""}` },
        h("div", { class: "rqtop" }, h("span", {}, "🔑 Demande d'accès"), h("span", { class: `pillst ${st[1]}` }, st[0])),
        h("a", { class: "rqdoc", href: `#/document/${r.doc_id}` }, r.doc_title),
        h("blockquote", {}, r.reason),
        h("small", { class: "muted" }, `Durée demandée : ${durLabel(r.duration)} · ${timeShort(m.at)}`),
        r.can_answer ? h("div", { class: "row" },
          h("button", { class: "btn", onclick: () => answerSheet(r, true, reload) }, "Accepter"),
          h("button", { class: "btn ghost", onclick: () => answerSheet(r, false, reload) }, "Refuser")) : null);
    }
    if (m.kind === "birth" && m.baby) {
      return h("div", { class: "birthcard" },
        m.has_image ? apiImg(`/api/chats/${encodeURIComponent(key)}/image/${m.id}`, { alt: `Photo de ${m.baby.first_name}`, class: "bphoto" }) : h("div", { class: "bemoji" }, "👶"),
        h("div", { class: "bbody" }, h("small", {}, "Naissance"), h("b", {}, m.baby.first_name), h("span", {}, `${m.baby.sex === "F" ? "Fille" : m.baby.sex === "M" ? "Fils" : "Enfant"} de ${m.baby.parents.filter(Boolean).join(" et ")}`),
          m.text ? h("p", {}, m.text) : null,
          h("a", { href: `#/personne/${m.baby.id}`, class: "linkbtn" }, "Voir dans l'arbre")),
        h("div", { class: "bmeta" }, `Annoncé par ${m.from_name} · ${timeShort(m.at)}`));
    }
    if (m.deleted) return h("div", { class: `msg gone ${m.mine ? "mine" : ""}`, "data-id": m.id },
      h("span", { class: "txt" }, m.mine ? "Vous avez supprimé ce message" : "Message supprimé"), h("small", { class: "time" }, timeHM(m.at)));
    const big = m.text && !m.has_image && !m.doc && !m.reply && BIG_EMOJI.test(m.text.trim());
    const el = h("div", { class: `msg ${m.mine ? "mine" : ""} ${big ? "big" : ""} ${m.reactions?.length ? "hasreact" : ""}`, "data-id": m.id },
      !m.mine && data.kind !== "dm" ? h("small", { class: "who" }, m.from_name) : null,
      m.reply ? h("button", { class: "quote", type: "button", onclick: (e) => { e.stopPropagation(); jumpTo(m.reply.id); } },
        h("b", {}, m.reply.mine ? "Vous" : m.reply.from_name), h("span", {}, rawText(m.reply.text))) : null,
      m.has_image ? apiImg(`/api/chats/${encodeURIComponent(key)}/image/${m.id}`, { alt: "Photo", class: "mphoto" }) : null,
      m.doc ? h("a", { class: "mdoc", href: `#/document/${m.doc.id}`, onclick: (e) => { e.preventDefault(); docSheet(m.doc.id); } }, h("span", { class: `ic ${m.doc.locked ? "lock" : ""}` }, m.doc.locked ? icon("lock") : "PDF"), h("span", {}, m.doc.title, h("small", {}, m.doc.locked ? "Privé, touchez pour demander l'accès" : "Ouvrir le document"))) : null,
      m.text ? h("span", { class: "txt" }, richText(m.text)) : null,
      h("small", { class: "time" }, (m.pinned ? "📌 " : "") + (m.edited ? "modifié · " : "") + timeHM(m.at)),
      m.reactions?.length ? h("div", { class: "reacts" }, m.reactions.map((r) =>
        h("button", { type: "button", class: r.mine ? "on" : "", title: r.names.join(", "), onclick: (e) => { e.stopPropagation(); react(m, r.emoji); } },
          rawText(r.emoji), r.count > 1 ? h("small", {}, String(r.count)) : null))) : null);
    return gestures(m, el);
  };
  // Glisser pour répondre (message reçu vers la droite, le sien vers la gauche), rester appuyé : le menu, toucher deux fois : ❤️.
  const byId = new Map();
  function gestures(m, el) {
    byId.set(m.id, m);
    const dir = m.mine ? -1 : 1;
    let x0 = 0, y0 = 0, dx = 0, timer = 0, moved = false, swiping = false, lastTap = 0;
    el.addEventListener("touchstart", (e) => {
      const t = e.touches[0]; x0 = t.clientX; y0 = t.clientY; dx = 0; moved = false; swiping = false;
      el.classList.add("press");
      timer = setTimeout(() => { el.classList.remove("press"); if (!moved) { try { navigator.vibrate?.(12); } catch {} ctxMenu(m, el); } }, 430);
    }, { passive: true });
    el.addEventListener("touchmove", (e) => {
      const t = e.touches[0], ddx = (t.clientX - x0) * dir, ddy = t.clientY - y0;
      if (Math.abs(t.clientX - x0) > 6 || Math.abs(ddy) > 6) { moved = true; clearTimeout(timer); el.classList.remove("press"); }
      if (!swiping && ddx > 10 && ddx > Math.abs(ddy) * 1.6) swiping = true;
      if (swiping) {
        dx = Math.max(0, ddx); const shown = dx < 60 ? dx : 60 + (dx - 60) * 0.25;   // résiste au-delà
        el.style.transition = "none"; el.style.transform = `translateX(${dir * Math.min(shown, 80)}px)`;
        const ok = dx > 55; if (ok && !el.classList.contains("swipeok")) { try { navigator.vibrate?.(8); } catch {} }
        el.classList.toggle("swipeok", ok);
      }
    }, { passive: true });
    const end = () => {
      clearTimeout(timer); el.classList.remove("press");
      if (swiping) { el.style.transition = "transform .22s cubic-bezier(.2,.8,.2,1)"; el.style.transform = ""; setTimeout(() => { el.style.transition = ""; }, 240); el.classList.remove("swipeok"); if (dx > 55) setReply(m); }
      else if (!moved) { const now = Date.now(); if (now - lastTap < 300) { react(m, "❤️", true); lastTap = 0; } else lastTap = now; }
      swiping = false;
    };
    el.addEventListener("touchend", end); el.addEventListener("touchcancel", end);
    el.addEventListener("contextmenu", (e) => { e.preventDefault(); ctxMenu(m, el); });
    return el;
  }
  async function react(m, emoji, onlyAdd = false) {
    if (onlyAdd && m.reactions?.some((r) => r.mine && r.emoji === emoji)) return;
    try { await api.post(`/api/chats/${encodeURIComponent(key)}/messages/${m.id}/react`, { emoji }); await reload(); } catch (x) { toast(x.message); }
  }
  // Appui long : le message reste à sa place, mis en avant ; réactions au-dessus, petit menu en dessous (comme Instagram / iMessage).
  function ctxMenu(m, el) {
    document.querySelector(".ctx")?.remove();
    const r = el.getBoundingClientRect();
    const close = () => { ov.classList.add("out"); setTimeout(() => ov.remove(), 160); };
    const item = (ic, label, fn, danger) => h("button", { type: "button", class: `ctxitem ${danger ? "danger" : ""}`, onclick: () => { close(); fn(); } }, h("span", {}, label), h("span", { class: "ci" }, icon(ic)));
    const mineR = (m.reactions || []).find((x) => x.mine)?.emoji;
    const more = h("div", { class: "ctxmore", hidden: true }, MORE_REACTS.map((e) => h("button", { type: "button", onclick: () => { close(); react(m, e); } }, rawText(e))));
    const bar = h("div", { class: "ctxreact" }, QUICK_REACTS.map((e) => h("button", { type: "button", class: e === mineR ? "on" : "", onclick: () => { close(); react(m, e); } }, rawText(e))),
      h("button", { type: "button", class: "plus", "aria-label": "Plus de réactions", onclick: () => { more.hidden = !more.hidden; place(); } }, "+"));
    const menu = h("div", { class: "ctxmenu" },
      h("div", { class: "ctxdate" }, dateLong(m.at)),
      item("reply", "Répondre", () => setReply(m)),
      m.text ? item("copy", "Copier", async () => { try { await navigator.clipboard.writeText(m.text); toast("Copié"); } catch { toast("Impossible de copier ici"); } }) : null,
      m.mine && m.kind === "text" && !m.doc && m.text ? item("edit", "Modifier", () => editMsg(m)) : null,
      item("pin", m.pinned ? "Désépingler" : "Épingler", async () => { await api.post(`/api/chats/${encodeURIComponent(key)}/messages/${m.id}/pin`, { pinned: !m.pinned }); toast(m.pinned ? "Désépinglé" : "Épinglé"); reload(); }),
      !m.mine ? item("alert", "Signaler", () => reportMsg(m), true) : null,
      m.mine || state.me.is_admin ? item("trash", "Supprimer", async () => {
        if (!await ask(m.mine ? "Supprimer ce message pour tout le monde ?" : `Supprimer ce message de ${m.from_name} pour tout le monde ?`)) return;
        el.classList.add("gone");
        try { await api.del(`/api/chats/${encodeURIComponent(key)}/messages/${m.id}`); reload(); } catch (x) { el.classList.remove("gone"); toast(x.message); }
      }, true) : null);
    const clone = el.cloneNode(true); clone.classList.remove("press", "swipeok"); clone.classList.add("ctxclone"); clone.style.transform = "";
    clone.style.width = r.width + "px";
    const col = h("div", { class: `ctxcol ${m.mine ? "mine" : ""}` }, bar, more, clone, menu);
    const ov = h("div", { class: "ctx", onclick: (e) => { if (e.target === ov || e.target === col) close(); } }, col);
    document.body.append(ov);
    function place() {
      const vh = (window.visualViewport?.height || innerHeight), top0 = r.top - bar.offsetHeight - (more.hidden ? 0 : more.offsetHeight) - 10;
      const H = col.offsetHeight, safeT = 12 + (parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--sat")) || 0);
      col.style.top = Math.max(safeT + 30, Math.min(top0, vh - H - 16)) + "px";
      if (m.mine) { col.style.right = (innerWidth - r.right) + "px"; col.style.left = "auto"; } else { col.style.left = r.left + "px"; }
    }
    place();
  }
  function jumpTo(id) {
    const el = list.querySelector(`[data-id="${id}"]`);
    if (!el) return toast("Ce message est trop ancien pour être affiché.");
    el.scrollIntoView({ behavior: "smooth", block: "center" });
    el.classList.remove("flash"); void el.offsetWidth; el.classList.add("flash");
  }
  const preview = (m) => m.text || (m.has_image ? "📷 Photo" : m.doc ? "📄 " + m.doc.title : "");
  let replyTo = null;
  const replyBar = h("div", { class: "replybar", hidden: true });
  function setReply(m) {
    replyTo = m;
    replyBar.replaceChildren(h("div", { class: "rb-txt" }, h("b", {}, m ? (m.mine ? "Répondre à vous-même" : `Répondre à ${m.from_name}`) : ""), h("span", {}, m ? rawText(preview(m)) : "")),
      h("button", { class: "rb-x", type: "button", "aria-label": "Annuler la réponse", onclick: () => setReply(null) }, "✕"));
    replyBar.hidden = !m;
    if (m) text.focus();
  }
  function editMsg(m) {
    const t = h("textarea", { class: "field", rows: 3 }); t.value = m.text;
    const close = sheet(h("h2", {}, "Modifier le message"), t,
      h("button", { class: "btn", onclick: async () => {
        try { await api.put(`/api/chats/${encodeURIComponent(key)}/messages/${m.id}`, { text: t.value }); close(); toast("Message modifié"); reload(); } catch (x) { toast(x.message); }
      } }, "Enregistrer"));
    setTimeout(() => t.focus(), 250);
  }
  function reportMsg(m) {
    const t = h("textarea", { class: "field", rows: 2, placeholder: "Pourquoi ? (facultatif)" });
    const close = sheet(h("h2", {}, "Signaler ce message"), h("p", { class: "small muted" }, "Les chefs de famille seront prévenus."), t,
      h("button", { class: "btn", onclick: async () => {
        try { await api.post(`/api/chats/${encodeURIComponent(key)}/messages/${m.id}/report`, { reason: t.value }); close(); toast("Merci, c'est signalé."); } catch (x) { toast(x.message); }
      } }, "Signaler"));
  }
  const toBottom = () => { window.scrollTo(0, document.body.scrollHeight); list.scrollTop = list.scrollHeight; };
  const paint = (msgs) => {
    const atBottom = window.innerHeight + window.scrollY >= document.body.scrollHeight - 80 || list.scrollTop + list.clientHeight >= list.scrollHeight - 80;
    let incoming = false;
    for (const m of msgs) if (m.id > lastId) {
      const day = m.at ? toDate(m.at).toDateString() : "";
      if (day && day !== paint.day) { list.append(h("div", { class: "daysep" }, h("span", {}, dayLabel(m.at)))); paint.prev = null; }
      paint.day = day;
      const el = bubble(m);
      const p = paint.prev;
      if (p && p.from_member === m.from_member && m.at && p.at && toDate(m.at) - toDate(p.at) < 5 * 60e3 && el.classList?.contains("msg")) el.classList.add("cont");
      if (paint.done && !paint.quiet && el.classList) el.classList.add("enter");
      list.append(el); paint.prev = m;
      if (paint.done && !paint.quiet && !m.mine) incoming = true; lastId = m.id;
    }
    if (incoming) chime("in");
    showSeen();
    if (!paint.quiet && (atBottom || !paint.done)) requestAnimationFrame(toBottom);
    paint.done = true;
  };
  let rev = data.rev || "", seen = data.seen || 0;
  // Discussion à deux : « Vu » ou « Envoyé » sous mon dernier message.
  function showSeen() {
    list.querySelector(".seen")?.remove();
    if (data.kind !== "dm") return;
    const all = list.querySelectorAll(".msg");
    const last = all[all.length - 1];
    if (!last || !last.classList.contains("mine") || last.classList.contains("gone")) return;
    last.after(h("div", { class: "seen" }, Number(last.dataset.id) <= seen ? "Vu" : "Envoyé"));
  }
  const pinBar = h("div", { class: "pinbar", hidden: true });
  const showPins = (pins) => {
    pinBar.hidden = !pins?.length;
    pinBar.replaceChildren(...(pins || []).slice(0, 1).map((p) => h("button", { type: "button", onclick: () => jumpTo(p.id) },
      h("span", { class: "pb-ico" }, "📌"), h("span", { class: "pb-txt" }, h("b", {}, p.from_name), " ", p.text), pins.length > 1 ? h("small", {}, `+${pins.length - 1}`) : null)));
  };
  const reload = async () => {
    const d = await api.get(`/api/chats/${encodeURIComponent(key)}`);
    const keep = list.scrollTop, keepWin = window.scrollY;
    seen = d.seen || 0;
    const atBottom = window.innerHeight + window.scrollY >= document.body.scrollHeight - 80 || (list.scrollHeight > list.clientHeight + 4 && list.scrollTop + list.clientHeight >= list.scrollHeight - 80);
    list.style.minHeight = list.offsetHeight + "px";   // garde la hauteur pendant qu'on redessine : pas de saut
    list.replaceChildren(); lastId = 0; paint.day = ""; paint.prev = null; paint.quiet = true; paint(d.messages); paint.quiet = false;
    list.style.minHeight = "";
    rev = d.rev || ""; showPins(d.pinned); refreshBadges();
    requestAnimationFrame(() => { if (atBottom) toBottom(); else { list.scrollTop = keep; window.scrollTo(0, keepWin); } });
  };
  showPins(data.pinned);
  if (!data.messages.length) list.append(h("div", { class: "empty" }, "Pas encore de message. Dites bonjour !"));
  paint(data.messages);
  clearInterval(chatTimer);
  chatTimer = setInterval(async () => {
    if (!location.hash.startsWith(`#/chat/${key}`)) { clearInterval(chatTimer); return; }
    try {
      const d = await api.get(`/api/chats/${encodeURIComponent(key)}`);
      if ((d.seen || 0) !== seen) { seen = d.seen || 0; showSeen(); }
      if ((d.rev || "") !== rev) { const fresh = d.messages.some((m) => m.id > lastId && !m.mine); await reload(); if (fresh) chime("in"); }
      else if (d.messages.some((m) => m.id > lastId)) { list.querySelector(".empty")?.remove(); paint(d.messages); }
    } catch {}
  }, 4000);

  const text = h("textarea", { class: "field", rows: 1, placeholder: "Message", "aria-label": "Votre message", onkeydown: (e) => { if (e.key === "Enter" && !e.shiftKey && window.innerWidth > 700) { e.preventDefault(); send(); } } });
  let sendBtn = null;
  const grow = () => { text.style.height = "auto"; text.style.height = Math.min(text.scrollHeight, 120) + "px"; sendBtn?.classList.toggle("ready", !!text.value.trim()); };
  text.addEventListener("input", grow);
  if (state.draft && state.draft.key === key) { text.value = state.draft.text; state.draft = null; setTimeout(() => text.focus(), 300); }
  const img = h("input", { type: "file", accept: "image/*", hidden: true, onchange: () => { if (img.files[0]) send(img.files[0]); } });
  // Envoi : la bulle apparaît tout de suite (en volant depuis le champ ou depuis le document choisi), puis le vrai message la remplace.
  async function send(file, docId, from) {
    if (!file && !docId && !text.value.trim()) return;
    const fd = new FormData();
    const body = text.value;
    fd.append("text", file || docId ? "" : body);
    if (file) fd.append("image", file);
    if (docId) fd.append("doc_id", docId);
    if (replyTo) fd.append("reply_to", String(replyTo.id));
    const temp = h("div", { class: "msg mine pending" },
      replyTo ? h("div", { class: "quote" }, h("b", {}, replyTo.mine ? "Vous" : replyTo.from_name), h("span", {}, rawText(preview(replyTo)))) : null,
      docId ? h("div", { class: "mdoc" }, h("span", { class: "ic" }, "PDF"), h("span", {}, from?.title || "Document")) : null,
      file ? h("span", { class: "txt" }, rawText("📷 Photo")) : null,
      !file && !docId ? h("span", { class: "txt" }, richText(body.trim())) : null,
      h("small", { class: "time" }, "Envoi…"));
    list.querySelector(".empty")?.remove(); list.querySelector(".seen")?.remove();
    list.append(temp); toBottom();
    if (from?.rect) flyIn(temp, from.rect); else sendFly(temp, text, sendBtn, body.trim(), file);
    if (!file && !docId) { text.value = ""; grow(); }
    const keepReply = replyTo; setReply(null);
    chime("out");
    try {
      await api.form(`/api/chats/${encodeURIComponent(key)}`, fd);
      img.value = "";
      const d = await api.get(`/api/chats/${encodeURIComponent(key)}`);
      const flying = temp.style.opacity === "0";
      temp.remove(); paint.quiet = true; paint(d.messages); paint.quiet = false; toBottom();
      if (flying && document.querySelector(".sendghost")) { const last = [...list.querySelectorAll(".msg.mine")].pop(); if (last) last.style.opacity = "0"; }
    } catch (x) {
      temp.remove(); toast(x.message);
      if (!file && !docId) { text.value = body; grow(); }
      setReply(keepReply);
    }
  }
  async function shareDoc() {
    const docs = await api.get("/api/documents?scope=mine");
    const close = sheet(h("h2", {}, "Partager un document"),
      h("p", { class: "small muted", style: "margin-top:0" }, "Le document reste protégé : seuls ceux qui ont déjà le droit de le voir pourront l'ouvrir. Les autres pourront demander l'accès."),
      docs.length ? h("div", { class: "card" }, docs.map((d) => h("button", { class: "doc", style: "width:100%;background:none;border:0;border-bottom:1px solid var(--line);text-align:left", onclick: (e) => { const rect = e.currentTarget.getBoundingClientRect(); close(); send(null, d.id, { rect, title: d.title }); } },
        h("span", { class: "ic" }, "PDF"), h("span", {}, h("b", {}, d.title), h("span", { class: "m" }, d.folder_name))))) : h("div", { class: "empty" }, "Vous n'avez encore ajouté aucun document."),
      h("button", { class: "btn ghost", onclick: () => close() }, "Annuler"));
  }
  const names = data.members.map((i) => M(i)?.first_name).filter(Boolean);
  return [
    h("div", { class: "chathead" }, h("a", { class: "chatback", href: "#/chat", "aria-label": "Toutes les discussions" }, icon("back")), data.kind === "dm" ? av(M(data.members.find((i) => i !== state.me.member.id))) : h("span", { class: "av grp" }, data.kind === "family" ? "🏠" : "💬"),
      h("div", { style: "flex:1" }, h("h2", {}, data.name), h("div", { class: "small muted" }, data.kind === "dm" ? "Conversation privée" : `${names.length} personnes`)),
      data.kind === "family" ? savingsPill({ scope: "all" }, true) : key.startsWith("grp:") ? savingsPill({ scope: "group", ref: Number(key.slice(4)) }, true) : null,
      data.kind === "family" ? h("button", { class: "chatadd", "aria-label": "Ajouter un membre à la famille", title: "Ajouter un membre à la famille", onclick: () => addMemberSheet() }, "+") : null),
    pinBar,
    list,
    h("div", { class: "composer" }, replyBar,
      keepKb(h("button", { class: "cbtn kbdown", type: "button", "aria-label": "Baisser le clavier", onclick: () => text.blur() }, h("span", { class: "chev" })), () => text.blur()),
      h("button", { class: "cbtn", "aria-label": "Envoyer une photo", onclick: () => img.click() }, "📷"),
      h("button", { class: "cbtn", "aria-label": "Partager un document", onclick: shareDoc }, "📄"),
      text, img,
      sendBtn = keepKb(h("button", { class: "cbtn send", "aria-label": "Envoyer", onclick: () => send() }, "➤"), () => send())),
  ];
}

// Document touché dans le chat : il s'ouvre par le bas, sans quitter la discussion.
export async function docSheet(id) {
  const body = h("div", { class: "docsheet" }, h("div", { class: "spinner" }));
  const close = sheet(h("div", { class: "row", style: "justify-content:space-between;align-items:center;margin:0 34px 8px 0" },
      h("b", {}, "Aperçu du document"),
      h("a", { class: "linkbtn", href: `#/document/${id}`, onclick: () => close() }, "Voir plus ›")), body);
  try { body.replaceChildren(...[await viewDocument(id)].flat(Infinity).filter(Boolean)); }
  catch (e) { body.replaceChildren(errBox(e)); }
  body.querySelector(".crumb")?.remove();
}

// ================================================================ Automatisations

const AUTO_MODELS = [
  { name: "Quittance de loyer", words: "quittance, loyer", folder: "quittances", title: "Quittance de loyer {mois} {annee}", expect_day: 10, hint: "ex. agence-immo.fr" },
  { name: "Facture d'électricité", words: "facture", folder: "factures", title: "Facture d'électricité {mois} {annee}", hint: "ex. edf.fr" },
  { name: "Facture internet / téléphone", words: "facture", folder: "factures", title: "Facture internet {mois} {annee}", hint: "ex. orange.fr, free.fr" },
  { name: "Fiche de paie", words: "bulletin de paie, bulletin de salaire, fiche de paie", folder: "fiches-paie", title: "Fiche de paie {mois} {annee}", expect_day: 5, hint: "ex. nom de l'employeur" },
  { name: "Relevé de banque", words: "relevé", folder: "banque", title: "Relevé de banque {mois} {annee}", hint: "ex. credit-agricole.fr" },
  { name: "CAF", words: "attestation, notification", folder: "caf", title: "CAF {mois} {annee}", hint: "caf.fr" },
  { name: "Impôts", words: "avis, impôt", folder: "impots", title: "Impôts {annee}", hint: "dgfip.finances.gouv.fr" },
  { name: "Bulletin scolaire", words: "bulletin", folder: "college", title: "Bulletin scolaire {annee}", hint: "ex. nom de l'école ou pronote", visibility: "custom:rel:parents" },
];

function visOptions() {
  const g = state.groups;
  return [["private", "Moi seulement"], ["family", "Toute la famille"],
    ...g.relations.map((x) => [`custom:rel:${x.key}`, x.name]),
    ...g.custom.map((x) => [`custom:grp:${x.id}`, x.name])];
}

export async function viewAutos() {
  const [data, fdata, groups] = await Promise.all([api.get("/api/autos"), api.get("/api/folders"), api.get("/api/groups"), loadMembers()]);
  state.groups = groups;
  const subs = fdata.folders.flatMap((t) => t.children.map((c) => ({ ...c, top: t.name })));
  const folderName = (id) => { const f = subs.find((x) => x.id === id); return f ? `${f.top} › ${f.name}` : "dossier choisi par MemoDoc"; };
  const visName = (v) => (visOptions().find(([k]) => k === v) || [v, "Personnalisé"])[1];
  const rerender = () => window.dispatchEvent(new HashChangeEvent("hashchange"));

  const boxes = data.mailboxes || (data.mailbox ? [data.mailbox] : []);
  // Formulaire pour relier une adresse (la première, ou une de plus). Gmail : marche à suivre pas à pas.
  function addForm() {
    const addr = h("input", { class: "field", type: "email", placeholder: "prenom.nom@gmail.com", autocomplete: "off" });
    const pass = h("input", { class: "field", type: "text", placeholder: DEMO ? "Dans la démo, écrivez n'importe quoi" : "Mot de passe d'application", autocomplete: "off", autocapitalize: "none", spellcheck: false });
    const err = h("div");
    const gmailSteps = h("div", { class: "hint", hidden: true },
      h("b", {}, "Gmail : il faut un code spécial de Google (pas votre mot de passe habituel)."),
      h("ol", { style: "margin:8px 0 8px 18px;padding:0" },
        h("li", {}, "Si ce n'est pas déjà fait, ", h("a", { href: "https://myaccount.google.com/signinoptions/twosv", target: "_blank", rel: "noopener" }, "activez la validation en deux étapes"), "."),
        h("li", {}, "Touchez le bouton ci-dessous. Nom de l'application : « MemoDoc ». Touchez « Créer »."),
        h("li", {}, "Google affiche 16 lettres (par ex. « abcd efgh ijkl mnop ») : copiez-les et collez-les ici.")),
      h("a", { class: "btn sec", href: "https://myaccount.google.com/apppasswords", target: "_blank", rel: "noopener" }, "Créer mon code chez Google"));
    const passHint = h("div", { class: "small", style: "color:#b3261e;margin-top:4px" });
    const isGmail = () => /@(gmail|googlemail)\.com\s*$/i.test(addr.value);
    const check = () => {
      gmailSteps.hidden = !isGmail();
      const p = pass.value.replace(/\s+/g, "");
      passHint.textContent = isGmail() && p && !/^[a-zA-Z]{16}$/.test(p) && !DEMO
        ? `Ce code fait ${p.length} caractère${p.length > 1 ? "s" : ""} : celui de Google en fait 16 (des lettres seulement).` : "";
    };
    addr.addEventListener("input", check); pass.addEventListener("input", check);
    return [
      h("label", { class: "lbl" }, "Adresse mail"), addr, gmailSteps,
      h("label", { class: "lbl" }, "Mot de passe d'application"), pass, passHint,
      h("details", { class: "small" }, h("summary", {}, "Et pour les autres messageries ?"),
        h("p", {}, h("b", {}, "Orange, Free, SFR, La Poste : "), "votre mot de passe de messagerie habituel suffit en général."),
        h("p", {}, h("b", {}, "Yahoo, iCloud, Outlook : "), "créez un « mot de passe d'application » dans les réglages de sécurité du compte."),
        h("p", {}, "Ce code ne sert qu'à MemoDoc. Vous pouvez le supprimer quand vous voulez, sans changer votre vrai mot de passe.")),
      err,
      h("button", { class: "btn", onclick: async (e) => {
        e.target.disabled = true; e.target.textContent = "Connexion…";
        try { await api.put("/api/mailbox", { address: addr.value, password: pass.value }); toast("Adresse reliée"); rerender(); }
        catch (x) { err.replaceChildren(errBox(x)); e.target.disabled = false; e.target.textContent = "Relier cette adresse"; }
      } }, "Relier cette adresse")];
  }
  let boxCard;
  if (!boxes.length) {
    boxCard = h("div", { class: "card" }, h("h3", {}, "✉️ Relier ma boîte mail"),
      h("p", { class: "small muted", style: "margin:0 0 8px" }, "MemoDoc relève votre boîte et range tout seul les mails que vous choisissez ci-dessous (quittance, factures…). Les autres mails ne sont ni lus ni gardés, et vos mails restent dans votre boîte. Vous pourrez ensuite ajouter d'autres adresses."),
      ...addForm());
  } else {
    const more = h("div");
    boxCard = h("div", { class: "card" }, h("h3", {}, boxes.length > 1 ? "✉️ Mes boîtes mail" : "✉️ Ma boîte mail"),
      ...boxes.map((mb) => h("div", { style: "padding:8px 0;border-bottom:1px solid #eef2ef" },
        h("div", { class: "set" }, h("b", {}, mb.address),
          h("button", { class: "chip", onclick: async () => { if (await ask(`Déconnecter ${mb.address} ? Les documents déjà rangés restent dans MemoDoc.`)) { await api.del(`/api/mailbox/${mb.id}`); rerender(); } } }, "Déconnecter")),
        h("div", { class: "small muted" }, mb.error ? h("span", { class: "tag warn" }, mb.error) : (mb.last_check ? `Dernière relève : ${frDate(mb.last_check.slice(0, 10))} à ${mb.last_check.slice(11, 16)}` : "Pas encore relevée")))),
      h("p", { class: "small muted" }, "MemoDoc les relève toutes les 10 minutes environ."),
      h("div", { class: "row", style: "gap:8px;flex-wrap:wrap" },
        h("button", { class: "btn sec", onclick: async (e) => {
          e.target.disabled = true; e.target.textContent = "Relève…";
          try { const r = await api.post("/api/mailbox/check", {}); toast(r.filed ? `${r.filed} document${r.filed > 1 ? "s" : ""} rangé${r.filed > 1 ? "s" : ""}` : "Aucun nouveau document"); rerender(); }
          catch (x) { toast(x.message); e.target.disabled = false; }
        } }, "Relever maintenant"),
        h("button", { class: "btn sec", onclick: async (e) => {
          e.target.disabled = true; e.target.textContent = "Recherche dans 2 ans de mails…";
          try { const r = await api.post("/api/mailbox/history", {}); toast(r.filed ? `${r.filed} ancien${r.filed > 1 ? "s" : ""} document${r.filed > 1 ? "s" : ""} rangé${r.filed > 1 ? "s" : ""}` : "Aucun ancien document trouvé"); rerender(); }
          catch (x) { toast(x.message); e.target.disabled = false; e.target.textContent = "Récupérer les anciens (2 ans)"; }
        } }, "Récupérer les anciens (2 ans)"),
        h("button", { class: "btn ghost", onclick: (e) => { e.target.remove(); more.replaceChildren(h("h3", { style: "margin-top:14px" }, "Ajouter une adresse"), ...addForm()); } }, "+ Ajouter une autre adresse")),
      more);
  }

  const ruleCard = (r) => h("div", { class: `card auto ${r.active ? "" : "off"}` },
    h("div", { class: "set" }, h("h3", { style: "margin:0" }, r.name),
      h("label", { class: "switch" }, h("input", { type: "checkbox", checked: r.active, onchange: async (e) => { await api.put(`/api/autos/${r.id}`, { ...r, active: e.target.checked }); toast(e.target.checked ? "Activée" : "En pause"); rerender(); } }), h("span", {}))),
    h("p", { class: "small", style: "margin:6px 0 0" }, "Quand un mail ",
      r.from_has ? [h("b", {}, `vient de « ${r.from_has} »`), r.words ? " et " : ""] : "",
      r.words ? h("b", {}, `contient « ${r.words.split(",").map((x) => x.trim()).join(" » ou « ")} »`) : "",
      " → rangé dans ", h("b", {}, folderName(r.folder_id)),
      r.title ? [", sous le nom ", h("b", {}, `« ${r.example_title} »`)] : "",
      r.person_id ? [", au nom de ", h("b", {}, M(r.person_id)?.first_name || "?")] : "",
      ", ", h("b", {}, visName(r.visibility).toLowerCase()), "."),
    r.expect_day ? h("p", { class: "small muted", style: "margin:4px 0 0" }, `⏰ Alerte s'il n'est pas arrivé le ${r.expect_day} du mois.`) : null,
    r.last_doc_at ? h("p", { class: "small muted", style: "margin:4px 0 0" }, `Dernier document : ${frDate(r.last_doc_at.slice(0, 10))}`) : null,
    h("div", { class: "row", style: "gap:8px;margin-top:8px" },
      h("button", { class: "chip", onclick: () => ruleSheet(r) }, "Modifier"),
      h("button", { class: "chip", onclick: async () => { if (await ask(`Supprimer « ${r.name} » ?`)) { await api.del(`/api/autos/${r.id}`); rerender(); } } }, "Supprimer")));

  function ruleSheet(r, model) {
    const v = r || { name: model?.name || "", from_has: "", words: model?.words || "", folder_id: subs.find((x) => x.slug === model?.folder)?.id || null,
      person_id: null, title: model?.title || "", visibility: model?.visibility || "private", expect_day: model?.expect_day || 0, active: true };
    const name = h("input", { class: "field", value: v.name, placeholder: "ex. Quittance de loyer" });
    const from = h("input", { class: "field", value: v.from_has, placeholder: model?.hint || "ex. agence-immo.fr ou le nom de l'expéditeur" });
    const words = h("input", { class: "field", value: v.words, placeholder: "ex. quittance, loyer" });
    const folder = h("select", { class: "field" }, h("option", { value: "" }, "Laisser MemoDoc choisir"),
      fdata.folders.map((t) => h("optgroup", { label: t.name }, t.children.map((c) => h("option", { value: c.id, selected: c.id === v.folder_id }, c.name)))));
    const person = h("select", { class: "field" }, h("option", { value: "" }, "Laisser MemoDoc choisir"),
      state.members.slice().sort((a, b) => a.first_name.localeCompare(b.first_name)).map((m) => h("option", { value: m.id, selected: m.id === v.person_id }, fullName(m) + (m.id === state.me.member.id ? " (moi)" : ""))));
    const title = h("input", { class: "field", value: v.title, placeholder: "ex. Quittance de loyer {mois} {annee}" });
    const vis = h("select", { class: "field" }, visOptions().map(([k, l]) => h("option", { value: k, selected: k === v.visibility }, l)));
    const expect = h("select", { class: "field" }, h("option", { value: 0 }, "Non"), Array.from({ length: 28 }, (_, i) => h("option", { value: i + 1, selected: i + 1 === v.expect_day }, `Oui, s'il n'est pas arrivé le ${i + 1} du mois`)));
    const err = h("div");
    const close = sheet(h("h2", {}, r ? "Modifier l'automatisation" : "Nouvelle automatisation"),
      h("label", { class: "lbl" }, "Nom"), name,
      h("h3", { style: "margin:14px 0 0" }, "Quels mails ?"),
      h("label", { class: "lbl" }, "L'expéditeur contient"), from,
      h("label", { class: "lbl" }, "L'objet ou le mail contient l'un de ces mots (séparés par des virgules)"), words,
      h("h3", { style: "margin:14px 0 0" }, "Où les ranger ?"),
      h("label", { class: "lbl" }, "Dossier"), folder,
      h("label", { class: "lbl" }, "Au nom de"), person,
      h("label", { class: "lbl" }, "Nom du document"), title,
      h("p", { class: "small muted", style: "margin:2px 0 0" }, "{mois} et {annee} sont remplacés tout seuls, ex. « novembre 2026 »."),
      h("label", { class: "lbl" }, "Qui peut le voir"), vis,
      h("label", { class: "lbl" }, "Me prévenir s'il n'arrive pas"), expect,
      err,
      h("button", { class: "btn", onclick: async () => {
        const body = { name: name.value, from_has: from.value, words: words.value, folder_id: Number(folder.value) || null, person_id: Number(person.value) || null,
          title: title.value, visibility: vis.value, expect_day: Number(expect.value) || 0, active: v.active };
        try { if (r) await api.put(`/api/autos/${r.id}`, body); else await api.post("/api/autos", body); close(); toast("Enregistré"); rerender(); }
        catch (x) { err.replaceChildren(errBox(x)); }
      } }, "Enregistrer"),
      h("button", { class: "btn ghost", onclick: () => close() }, "Annuler"));
  }

  return [
    h("p", { class: "muted", style: "margin-top:0" }, "Les papiers qui arrivent tous les mois par mail (quittance, factures, fiches de paie…) sont rangés tout seuls dans MemoDoc, sans rien faire."),
    boxCard,
    h("h2", {}, "Mes automatisations"),
    data.rules.length ? data.rules.map(ruleCard) : h("p", { class: "small muted" }, "Aucune pour l'instant. Choisissez un exemple ci-dessous pour commencer."),
    h("h3", {}, "Ajouter"),
    h("div", { class: "wrapchips" }, AUTO_MODELS.map((mo) => h("button", { class: "chip", onclick: () => ruleSheet(null, mo) }, "+ " + mo.name)),
      h("button", { class: "chip", onclick: () => ruleSheet(null, null) }, "+ Autre")),
    h("p", { class: "small muted" }, "Les automatisations servent aussi pour les documents envoyés par WhatsApp."),
  ];
}

// ================================================================ Stockage (administrateur)

const S3_PRESETS = [
  ["Backblaze B2", "s3.eu-central-003.backblazeb2.com", "eu-central-003"],
  ["Wasabi", "s3.eu-central-1.wasabisys.com", "eu-central-1"],
  ["Scaleway", "s3.fr-par.scw.cloud", "fr-par"],
  ["OVHcloud", "s3.gra.io.cloud.ovh.net", "gra"],
  ["Synology C2", "eu-002.s3.synologyc2.net", "eu-002"],
  ["Amazon S3", "s3.eu-west-3.amazonaws.com", "eu-west-3"],
  ["Autre", "", ""],
];

export async function viewStorage() {
  if (!state.me.is_admin) return h("p", {}, "Réservé au chef de famille.");
  const info = await api.get("/api/storage");
  const rerender = () => window.dispatchEvent(new HashChangeEvent("hashchange"));
  let kind = info.kind;
  const c = info.cfg || {};
  const f = (key, label, attrs = {}) => { const i = h("input", { class: "field", value: (info.kind === kindOf(key) ? c[key] : "") || "", autocomplete: "off", ...attrs }); i.dataset.k = key; return [h("label", { class: "lbl" }, label), i]; };
  function kindOf(k) { return k.startsWith("sb_") ? "supabase" : ["endpoint", "bucket", "access_key", "secret_key", "region", "prefix"].includes(k) ? "s3" : ["url", "username", "password"].includes(k) ? "webdav" : "local"; }
  const forms = {
    local: h("div", {}, h("p", { class: "small muted" }, "Les documents restent sur la machine où tourne MemoDoc : le NAS, le PC ou le serveur. C'est le choix le plus simple."),
      ...f("path", "Dossier (laisser vide pour le dossier « donnees » de MemoDoc)", { placeholder: "ex. /volume1/famille/miff" })),
    s3: h("div", {}, h("p", { class: "small muted" }, "Un espace cloud « compatible S3 » : Backblaze, Wasabi, Scaleway, OVH, Synology C2… Créez un « bucket » et une clé d'accès sur le site du service, puis collez-les ici."),
      h("div", { class: "wrapchips" }, S3_PRESETS.map(([n, ep, rg]) => h("button", { class: "chip", type: "button", onclick: () => { forms.s3.querySelector("[data-k=endpoint]").value = ep; forms.s3.querySelector("[data-k=region]").value = rg; } }, n))),
      ...f("endpoint", "Adresse du service", { placeholder: "ex. s3.fr-par.scw.cloud" }), ...f("region", "Région", { placeholder: "ex. fr-par" }),
      ...f("bucket", "Nom de l'espace (bucket)", { placeholder: "ex. famille-said" }), ...f("access_key", "Clé d'accès"), ...f("secret_key", "Clé secrète", { type: "password" })),
    supabase: h("div", {}, h("p", { class: "small muted" }, "L'espace de fichiers de votre projet Supabase (privé : personne d'autre ne peut l'ouvrir). Sur supabase.com : « Storage › S3 » (S3 Configuration), créez une clé d'accès et collez-la ici."),
      ...f("sb_project", "Adresse du projet", { placeholder: "ex. https://abcd.supabase.co" }),
      ...f("sb_access_key", "Access key ID"), ...f("sb_secret_key", "Secret access key", { type: "password" }),
      ...f("sb_bucket", "Nom de l'espace (bucket)", { placeholder: "memodoc" }), ...f("sb_region", "Région", { placeholder: "eu-west-3" })),
    webdav: h("div", {}, h("p", { class: "small muted" }, "Un dossier WebDAV : NAS Synology ou QNAP, Nextcloud, kDrive, Koofr… L'adresse est donnée dans les réglages du service."),
      ...f("url", "Adresse WebDAV", { placeholder: "ex. https://mon-nas.synology.me:5006/famille" }), ...f("username", "Identifiant"), ...f("password", "Mot de passe", { type: "password" })),
  };
  const choices = [["local", "🖥️ NAS ou PC", "Sur la machine de MemoDoc"], ["supabase", "⚡ Supabase", "Votre projet Supabase"], ["s3", "☁️ Cloud S3", "Backblaze, Wasabi, Scaleway…"], ["webdav", "🗄️ WebDAV", "Synology, Nextcloud, kDrive…"]];
  const box = h("div");
  const tabs = h("div", { class: "storetabs" });
  const err = h("div");
  const show = () => {
    tabs.replaceChildren(...choices.map(([k, t, sub]) => h("button", { class: `storetab ${k === kind ? "on" : ""}`, type: "button", onclick: () => { kind = k; err.replaceChildren(); show(); } }, h("b", {}, t), h("small", {}, sub))));
    box.replaceChildren(forms[kind]);
  };
  show();
  const cfg = () => Object.fromEntries([...forms[kind].querySelectorAll("input[data-k]")].map((i) => [i.dataset.k, i.value.trim()]));
  const copy = h("input", { type: "checkbox", checked: true });
  const move = info.move || {};
  const status = move.running ? h("div", { class: "card" }, h("b", {}, "Copie en cours… "), `${move.done} / ${move.total} fichiers`, h("p", { class: "small muted" }, "Vous pouvez continuer à utiliser MemoDoc."))
    : move.error ? h("div", { class: "err" }, "La dernière copie a échoué : ", move.error) : null;
  if (move.running) setTimeout(() => location.hash === "#/stockage" && rerender(), 2000);
  const label = { local: "Sur la machine de MemoDoc (NAS ou PC)", supabase: "Supabase", s3: "Cloud S3", webdav: "WebDAV" }[info.kind];
  return [
    h("p", { class: "muted", style: "margin-top:0" }, "Choisissez où MemoDoc range les documents, les photos et les sauvegardes. Vous pouvez changer quand vous voulez : MemoDoc copie tout dans le nouvel espace."),
    h("a", { class: "card autolink nascta", href: "#/nas" }, h("span", { class: "ic" }, "🗄️"), h("span", {}, h("b", {}, "J'ai un nouveau NAS"), h("small", {}, "Le brancher et y transférer tout, en 4 étapes guidées."))),
    h("div", { class: "card" }, h("div", { class: "set" }, h("span", {}, "Espace actuel"), h("b", {}, label)),
      h("div", { class: "set" }, h("span", {}, "Documents"), h("span", {}, `${info.documents} · ${info.size_mb} Mo`)),
      h("div", { class: "set" }, h("span", {}, "Dernière sauvegarde de la base"), h("span", {}, info.last_backup ? `${frDate(info.last_backup.slice(0, 10))} à ${info.last_backup.slice(11, 16)}` : "jamais")),
      h("button", { class: "btn sec", onclick: async (e) => { e.target.disabled = true; try { await api.post("/api/storage/backup", {}); toast("Sauvegarde faite"); rerender(); } catch (x) { toast(x.message); e.target.disabled = false; } } }, "Sauvegarder maintenant")),
    status,
    h("h2", {}, "Changer d'espace"),
    tabs, box,
    h("label", { class: "privrow" }, h("span", {}, h("b", {}, "Copier les documents existants"), h("small", { class: "muted" }, "Recommandé. Les fichiers restent aussi dans l'ancien espace.")), copy),
    err,
    h("div", { class: "row", style: "gap:8px;flex-wrap:wrap" },
      h("button", { class: "btn sec", onclick: async (e) => {
        e.target.disabled = true; err.replaceChildren();
        try { const r = await api.post("/api/storage/test", { kind, cfg: cfg() }); toast(r.free_gb !== undefined ? `Ça marche (${r.free_gb} Go libres)` : "Ça marche"); }
        catch (x) { err.replaceChildren(errBox(x)); }
        e.target.disabled = false;
      } }, "Tester"),
      h("button", { class: "btn", onclick: async (e) => {
        if (!await ask(`Utiliser cet espace pour tous les documents de la famille ?`)) return;
        e.target.disabled = true; err.replaceChildren();
        try { await api.put("/api/storage", { kind, cfg: cfg(), copy: copy.checked }); toast("Enregistré"); rerender(); }
        catch (x) { err.replaceChildren(errBox(x)); e.target.disabled = false; }
      } }, "Utiliser cet espace")),
  ];
}

// ================================================================ Nouveau NAS : assistant en 4 étapes
const NAS_GUIDE = {
  synology: { name: "Synology", ph: "ex. famille-said (ou famille-said.synology.me)", steps: [
    ["Ouvrir le NAS", "Sur un ordinateur de la maison, ouvrez l'écran du NAS (DSM) dans le navigateur, avec le compte administrateur."],
    ["Activer WebDAV", "Centre de paquets › cherchez « WebDAV Server » › Installer. Ouvrez-le et cochez « Activer HTTPS » (port 5006)."],
    ["Créer le dossier", "Panneau de configuration › Dossier partagé › Créer › nommez-le « MemoDoc »."],
    ["Créer le compte MemoDoc", "Panneau de configuration › Utilisateur et groupe › Créer › nom « memodoc » + un mot de passe. Donnez-lui « Lecture/Écriture » sur le dossier MemoDoc."],
    ["Rendre le NAS joignable", "Panneau de configuration › Accès externe › DDNS › Ajouter › fournisseur « Synology », choisissez un nom (ex. famille-said) et cochez « Obtenir un certificat Let's Encrypt »."],
    ["Ouvrir la porte de la box", "Accès externe › Configuration du routeur › ajoutez « WebDAV Server (HTTPS) » : le NAS le fait tout seul si votre box le permet. Sinon, dans la box, ouvrez le port 5006 vers le NAS."]] },
  qnap: { name: "QNAP", ph: "ex. famille-said (ou famille-said.myqnapcloud.com)", steps: [
    ["Ouvrir le NAS", "Sur un ordinateur de la maison, ouvrez l'écran du NAS (QTS) avec le compte administrateur."],
    ["Activer WebDAV", "Panneau de configuration › Services réseau et fichiers › Win/Mac/NFS/WebDAV › onglet WebDAV › Activer. Notez le port affiché."],
    ["Créer le dossier", "Panneau de configuration › Dossiers partagés › Créer › nommez-le « MemoDoc »."],
    ["Créer le compte MemoDoc", "Panneau de configuration › Utilisateurs › Créer › nom « memodoc » + un mot de passe, avec « Lecture/Écriture » sur MemoDoc (et le droit WebDAV)."],
    ["Rendre le NAS joignable", "Ouvrez myQNAPcloud › choisissez un nom (ex. famille-said.myqnapcloud.com) › « Configuration automatique du routeur » pour ouvrir le port WebDAV."]] },
  nextcloud: { name: "Nextcloud", ph: "ex. cloud.famille-said.fr", steps: [
    ["Créer le dossier", "Dans Nextcloud, créez un dossier « MemoDoc »."],
    ["Mot de passe d'application", "Paramètres personnels › Sécurité › « Créer un nouveau mot de passe d'application ». Utilisez-le ci-dessous à la place de votre mot de passe."]] },
  other: { name: "Autre NAS", ph: "ex. monnas.mondomaine.fr (avec :port si besoin)", steps: [
    ["Activer WebDAV", "Dans les réglages du NAS, activez le service « WebDAV » (de préférence en HTTPS). Notez le port."],
    ["Créer le dossier et le compte", "Créez un dossier « MemoDoc » et un compte « memodoc » qui peut y lire et écrire."],
    ["Rendre le NAS joignable", "Activez l'accès à distance du NAS (nom d'adresse fourni par la marque, ou « DDNS ») et ouvrez le port WebDAV sur la box."]] },
};

export async function viewNas() {
  if (!state.me.is_admin) return h("p", {}, "Réservé au chef de famille.");
  const wrap = h("div", { class: "nas" });
  let brand = "synology", found = null;
  const steps = ["Marque", "Préparer", "Relier", "Transférer"];
  const bar = (i) => h("ol", { class: "nassteps" }, steps.map((t, k) => h("li", { class: k < i ? "done" : k === i ? "on" : "" }, h("span", {}, k < i ? "✓" : String(k + 1)), t)));
  const go = (fn) => { wrap.classList.remove("in"); void wrap.offsetWidth; wrap.classList.add("in"); fn(); document.querySelector(".app>main")?.scrollTo({ top: 0 }); };

  const s1 = () => go(() => wrap.replaceChildren(bar(0),
    h("h2", {}, "Quel NAS avez-vous ?"),
    h("p", { class: "muted" }, "MemoDoc va y ranger tous les documents, les photos et une sauvegarde de la base, et les y garder à jour."),
    h("div", { class: "nasbrands" }, Object.entries(NAS_GUIDE).map(([k, g]) => h("button", { class: `nasbrand ${k === brand ? "on" : ""}`, type: "button", onclick: () => { brand = k; s2(); } },
      h("b", {}, g.name), h("small", {}, k === "synology" ? "DS220+, DS923+…" : k === "qnap" ? "TS-264, TS-464…" : k === "nextcloud" ? "Votre cloud privé" : "WD, Asustor, TerraMaster…"))))));

  const s2 = () => {
    const g = NAS_GUIDE[brand];
    const checks = g.steps.map(() => h("input", { type: "checkbox" }));
    const next = h("button", { class: "btn", onclick: () => s3() }, "C'est fait, continuer");
    go(() => wrap.replaceChildren(bar(1),
      h("h2", {}, `Préparer le NAS ${g.name} (5 minutes)`),
      h("p", { class: "muted" }, "À faire une seule fois. Cochez au fur et à mesure."),
      h("div", { class: "card nasguide" }, g.steps.map(([t, d], i) => h("label", { class: "nasitem" }, checks[i], h("span", { class: "n" }, String(i + 1)), h("span", {}, h("b", {}, t), h("small", {}, d))))),
      h("p", { class: "small muted" }, "Bloqué ? Un proche à l'aise avec l'informatique peut le faire en quelques minutes avec cette liste."),
      next, h("button", { class: "btn ghost", onclick: () => s1() }, "Retour")));
  };

  const s3 = () => {
    const g = NAS_GUIDE[brand];
    const addr = h("input", { class: "field", placeholder: g.ph, autocapitalize: "none", autocomplete: "off", inputmode: "url" });
    const user = h("input", { class: "field", value: "memodoc", autocapitalize: "none", autocomplete: "off" });
    const pass = h("input", { class: "field", type: "password", autocomplete: "new-password", placeholder: brand === "nextcloud" ? "Mot de passe d'application" : "" });
    const folder = h("input", { class: "field", value: "MemoDoc", autocomplete: "off" });
    const err = h("div");
    const btn = h("button", { class: "btn", onclick: async () => {
      err.replaceChildren(); btn.classList.add("busy"); btn.disabled = true;
      try {
        found = await api.post("/api/storage/detect", { brand, address: addr.value, username: user.value, password: pass.value, folder: folder.value });
        s4();
      } catch (x) { err.replaceChildren(errBox(x)); }
      btn.classList.remove("busy"); btn.disabled = false;
    } }, "Relier mon NAS");
    go(() => wrap.replaceChildren(bar(2),
      h("h2", {}, "Relier MemoDoc à votre NAS"),
      h("p", { class: "muted" }, "MemoDoc trouve tout seul le bon réglage : tapez juste l'adresse et le compte créé à l'étape précédente."),
      h("label", { class: "lbl" }, "Adresse du NAS"), addr,
      h("label", { class: "lbl" }, "Identifiant"), user,
      h("label", { class: "lbl" }, "Mot de passe"), pass,
      h("details", { class: "nasmore" }, h("summary", {}, "Autre dossier que « MemoDoc »"), h("label", { class: "lbl" }, "Dossier sur le NAS"), folder),
      err, btn, h("button", { class: "btn ghost", onclick: () => s2() }, "Retour")));
    setTimeout(() => addr.focus(), 300);
  };

  const s4 = () => {
    const info = h("div", { class: "card nasok" }, h("div", { class: "big" }, "✓"), h("b", {}, "NAS trouvé et prêt"), h("small", { class: "muted" }, found.cfg.url));
    const prog = h("div", { class: "nasprog", hidden: true }, h("div", { class: "track" }, h("i", {})), h("small", {}, ""));
    const err = h("div");
    const btn = h("button", { class: "btn", onclick: async () => {
      err.replaceChildren(); btn.disabled = true; btn.classList.add("busy");
      try {
        await api.put("/api/storage", { kind: "webdav", cfg: found.cfg, copy: true });
        prog.hidden = false; btn.hidden = true;
        const poll = async () => {
          if (!wrap.isConnected) return;
          const st = await api.get("/api/storage").catch(() => null);
          const m = st?.move || {};
          const pc = m.total ? Math.round((m.done / m.total) * 100) : 100;
          prog.querySelector("i").style.width = pc + "%";
          prog.querySelector("small").textContent = m.total ? `${m.done} / ${m.total} fichiers (${pc} %)` : "Préparation…";
          if (m.error) { err.replaceChildren(errBox(m.error)); btn.hidden = false; btn.disabled = false; btn.classList.remove("busy"); btn.textContent = "Réessayer"; return; }
          if (m.running) { setTimeout(poll, 1500); return; }
          done(st);
        };
        poll();
      } catch (x) { err.replaceChildren(errBox(x)); btn.disabled = false; btn.classList.remove("busy"); }
    } }, "Tout transférer sur le NAS");
    const done = (st) => go(() => wrap.replaceChildren(bar(4),
      h("div", { class: "nasdone" }, h("div", { class: "big" }, "🎉"), h("h2", {}, "C'est fait !"),
        h("p", {}, `Les ${st?.documents ?? ""} documents, les photos et la sauvegarde de la famille sont maintenant sur votre NAS (${NAS_GUIDE[brand].name}). Tout ce que vous ajouterez ira directement dessus.`),
        h("a", { class: "btn", href: "#/stockage" }, "Voir l'espace de stockage"))));
    go(() => wrap.replaceChildren(bar(3),
      h("h2", {}, "Tout transférer"),
      info,
      h("p", { class: "muted" }, "MemoDoc copie maintenant les documents, les photos et une sauvegarde de la base sur le NAS. Vous pouvez continuer à utiliser l'appli pendant ce temps. Rien n'est effacé de l'ancien espace."),
      prog, err, btn));
  };
  s1();
  return wrap;
}

// ================================================================ Rejoindre la famille, chefs de famille, QR code

// Dans l'appli téléphone, l'adresse à partager est celle du serveur de la famille, pas celle de l'appli.
export const appLink = (hash) => (NATIVE && server.url ? server.url + "/" : location.href.split("#")[0]) + hash;

export async function qrBox(text, label = "") {
  const qrcode = (await import("./qrcode.js?v=1797576987")).default;
  const q = qrcode(0, "M"); q.addData(text); q.make();
  const box = h("div", { class: "qr", role: "img", "aria-label": label || "QR code" });
  box.innerHTML = q.createSvgTag({ cellSize: 6, margin: 2, scalable: true });
  return box;
}

const REL_LABELS = [["child", "Je suis l'enfant de"], ["spouse", "Je suis l'époux / l'épouse de"], ["sibling", "Je suis le frère / la sœur de"], ["parent", "Je suis le parent de"]];

export async function viewJoin(code0 = "") {
  const err = h("div");
  const codeIn = h("input", { class: "field", id: "code", value: code0, required: true, placeholder: "ex. SAID-K7P2QX", autocapitalize: "characters", autocomplete: "off" });
  const wrap = h("div", { class: "login" });
  const step1 = async (e) => {
    e?.preventDefault(); err.replaceChildren();
    if (!codeIn.value.trim()) { err.replaceChildren(errBox("Tapez d'abord le code famille. Un chef de famille le trouve dans MemoDoc › Réglages › « Lien pour rejoindre la famille ».")); codeIn.focus(); return; }
    let info;
    try { info = await api.get(`/api/join/${encodeURIComponent(codeIn.value.trim().toUpperCase())}`); }
    catch (x) { err.replaceChildren(errBox(x)); return; }
    const code = codeIn.value.trim().toUpperCase();
    const fn = h("input", { class: "field", required: true, autocomplete: "given-name" }), ln = h("input", { class: "field", autocomplete: "family-name" });
    const sex = h("select", { class: "field" }, h("option", { value: "" }, "—"), h("option", { value: "M" }, "Homme"), h("option", { value: "F" }, "Femme"));
    const bd = h("input", { class: "field", type: "date" });
    const rel = h("select", { class: "field" }, REL_LABELS.map(([k, l]) => h("option", { value: k }, l)));
    const who = h("select", { class: "field", required: true }, h("option", { value: "" }, "Choisir une personne"), info.members.map((m) => h("option", { value: m.id }, `${m.first_name} ${m.last_name}`.trim())));
    const note = h("textarea", { class: "field", rows: 2, placeholder: "ex. Je suis le fils aîné d'Ibrahim, je vis à Marseille." });
    const idPick = photoPick("id", "Pièce d'identité (facultatif)", "Carte d'identité, passeport ou titre de séjour. Vous pouvez aussi envoyer la demande sans.", "environment");
    const facePick = photoPick("face", "Photo de mon visage (facultatif)", "Une photo de face, sans lunettes de soleil.", "user");
    const u = h("input", { class: "field", autocapitalize: "none", autocomplete: "username", required: true });
    const p = h("input", { class: "field", type: "password", minlength: 8, required: true, autocomplete: "new-password" });
    fn.oninput = () => { u.value = fn.value.toLowerCase().normalize("NFD").replace(/[^a-z0-9]/g, ""); };
    const err2 = h("div");
    const cf = contactFields();
    wrap.replaceChildren(h("form", { onsubmit: async (e) => {
      e.preventDefault(); err2.replaceChildren();
      try {
        cf.ok();
        const fd = new FormData();
        Object.entries({ first_name: fn.value, last_name: ln.value, sex: sex.value, birth_date: bd.value, relation: rel.value,
          rel_member_id: who.value, note: note.value, username: u.value, password: p.value, ...cf.values() }).forEach(([k, v]) => fd.append(k, v));
        if (idPick.file) fd.append("id_photo", idPick.file, "identite.jpg");
        if (facePick.file) fd.append("face_photo", facePick.file, "visage.jpg");
        await api.form(`/api/join/${encodeURIComponent(code)}`, fd);
        wrap.replaceChildren(h("img", { class: "logo", src: "icons/icon-192.png", alt: "" }), h("h1", {}, "Demande envoyée !"),
          h("p", {}, "Un chef de famille va vérifier qui vous êtes. Dès qu'il accepte, connectez-vous avec l'identifiant ", h("b", {}, u.value), " et votre mot de passe. S'il vous pose une question, vous la verrez en essayant de vous connecter."),
          h("a", { class: "btn", href: "#/connexion", onclick: () => setTimeout(() => location.reload(), 0) }, "Aller à la connexion"));
      } catch (x) { err2.replaceChildren(errBox(x)); }
    } },
      h("img", { class: "logo", src: "icons/icon-192.png", alt: "" }),
      h("h1", {}, info.family ? `Famille ${info.family}` : "Rejoindre la famille"),
      h("p", {}, "Dites qui vous êtes. Un chef de famille acceptera votre demande."),
      h("label", { class: "lbl" }, "Prénom"), fn, h("label", { class: "lbl" }, "Nom"), ln,
      h("div", { class: "row" }, h("div", { style: "flex:1" }, h("label", { class: "lbl" }, "Sexe"), sex), h("div", { style: "flex:1" }, h("label", { class: "lbl" }, "Date de naissance"), bd)),
      h("label", { class: "lbl" }, "Mon lien avec la famille"), rel, who,
      h("label", { class: "lbl" }, "Un mot pour le chef de famille (facultatif)"), note,
      h("h3", { style: "margin:16px 0 4px" }, "Vérification (facultatif)"),
      h("p", { class: "small muted", style: "margin:0 0 8px" }, "Pas obligatoire, mais ça aide le chef de famille à vous reconnaître et à accepter plus vite. Vos photos ne sont vues que par les chefs de famille et sont effacées dès qu'ils ont répondu."),
      h("div", { class: "verifgrid" }, idPick.el, facePick.el),
      h("label", { class: "lbl" }, "Identifiant"), u, h("label", { class: "lbl" }, "Mot de passe (8 caractères minimum)"), p,
      cf.el, err2, h("button", { class: "btn", type: "submit" }, "Envoyer ma demande"),
      h("a", { class: "btn ghost", href: "#/connexion", onclick: () => setTimeout(() => location.reload(), 0) }, "Annuler")));
  };
  wrap.replaceChildren(h("form", { onsubmit: step1 },
    h("img", { class: "logo", src: "icons/icon-192.png", alt: "" }),
    h("h1", {}, "Rejoindre la famille"),
    h("p", {}, "Tapez le code famille que vous a donné un chef de famille."),
    h("label", { class: "lbl", for: "code" }, "Code famille"), codeIn,
    err, h("button", { class: "btn", type: "submit" }, "Continuer"),
    h("a", { class: "btn ghost", href: "#/connexion", onclick: () => setTimeout(() => location.reload(), 0) }, "J'ai déjà un compte")));
  if (code0) setTimeout(step1, 0);
  return wrap;
}

async function joinCodeCard() {
  const c = await api.get("/api/join-code");
  const rerender = () => window.dispatchEvent(new HashChangeEvent("hashchange"));
  const set = async (b) => { await api.put("/api/join-code", b); rerender(); };
  const title = h("h3", {}, "🔗 Lien pour rejoindre la famille");
  const how = h("p", { class: "small muted", style: "margin:0 0 8px" }, "La personne ouvre le lien, crée son compte (identifiant, mot de passe, photo de sa pièce d'identité et de son visage) et dit qui elle est. Un chef de famille accepte, refuse ou pose une question.");
  if (!c.enabled) return h("div", { class: "card" }, title, how,
    h("button", { class: "btn", onclick: () => set({ enabled: true }) }, "Créer le lien"));
  const link = appLink(`#/rejoindre/${c.code}`);
  const text = `Rejoins la famille sur MemoDoc ! Ouvre ce lien pour créer ton compte : ${link}`;
  const copy = async (t, msg) => { try { await navigator.clipboard.writeText(t); toast(msg); } catch { toast("Appuyez longuement sur le lien pour le copier"); } };
  return h("div", { class: "card" }, title, how,
    h("a", { class: "joinlink", href: link, onclick: (e) => { e.preventDefault(); copy(link, "Lien copié"); } }, link),
    h("div", { class: "btnrow" },
      navigator.share ? h("button", { class: "btn", onclick: () => navigator.share({ title: "MemoDoc", text }).catch(() => {}) }, "Envoyer le lien") : null,
      h("a", { class: navigator.share ? "btn sec" : "btn", href: `https://wa.me/?text=${encodeURIComponent(text)}`, target: "_blank", rel: "noopener" }, "Envoyer par WhatsApp"),
      h("button", { class: "btn sec", onclick: () => copy(link, "Lien copié") }, "Copier le lien")),
    h("details", { style: "margin-top:8px" }, h("summary", { class: "small" }, "QR code et code famille"),
      await qrBox(link, "QR code pour rejoindre la famille"),
      h("p", { class: "small muted" }, "Code famille, à taper dans l'appli : ", h("b", {}, c.code))),
    h("div", { class: "row", style: "gap:8px;flex-wrap:wrap;margin-top:6px" },
      h("button", { class: "chip", onclick: async () => { if (await ask("Créer un nouveau lien ? L'ancien ne marchera plus.")) set({ enabled: true, regenerate: true }); } }, "Nouveau lien"),
      h("button", { class: "chip", onclick: async () => { if (await ask("Désactiver le lien ? Plus personne ne pourra demander à rejoindre la famille avec.")) set({ enabled: false }); } }, "Désactiver")));
}

function photoPick(kind, title, hint, facing) {
  const input = h("input", { type: "file", accept: "image/*", capture: facing, hidden: true });
  const prev = h("div", { class: "verifprev" }, kind === "id" ? "🪪" : "🙂");
  const o = { file: null };
  const use = async (f) => {
    if (!f) return;
    try { o.file = await fitJpeg(f, 2400); } catch { o.file = f; }
    prev.replaceChildren(h("img", { src: URL.createObjectURL(o.file), alt: title }));
    btn.textContent = "Changer";
  };
  const gallery = h("input", { type: "file", accept: "image/*", hidden: true });
  input.onchange = () => use(input.files[0]);
  gallery.onchange = () => use(gallery.files[0]);
  const btn = h("button", { class: "btn sec", type: "button", onclick: () => input.click() }, "📷 Prendre la photo");
  const galBtn = h("button", { class: "btn ghost", type: "button", onclick: () => gallery.click() }, "🖼 Choisir dans la galerie");
  o.el = h("div", { class: "verif" }, prev, h("b", {}, title), h("small", { class: "muted" }, hint), btn, galBtn, input, gallery);
  return o;
}

function askMore(r) {
  const q = h("textarea", { class: "field", rows: 3, placeholder: "ex. Qui est ta mère ? Peux-tu renvoyer une photo plus nette de ta carte ?" });
  const err = h("div");
  const close = sheet(h("h2", {}, `Demander plus d'infos à ${r.first_name}`),
    h("p", { class: "muted" }, "Votre question s'affiche quand la personne essaie de se connecter. Elle peut répondre et renvoyer des photos."),
    q, err,
    h("button", { class: "btn", onclick: async () => {
      try { await api.post(`/api/join-requests/${r.id}/ask`, { question: q.value }); close(); toast("Question envoyée"); window.dispatchEvent(new HashChangeEvent("hashchange")); }
      catch (x) { err.replaceChildren(errBox(x)); }
    } }, "Envoyer la question"),
    h("button", { class: "btn ghost", onclick: () => close() }, "Annuler"));
}

// La personne qui a demandé à rejoindre répond à la question d'un chef de famille.
export function joinReplyView(username, password, st) {
  const ans = h("textarea", { class: "field", rows: 3, placeholder: "Votre réponse" });
  const idPick = photoPick("id", "Nouvelle photo de la pièce d'identité", "Facultatif", "environment");
  const facePick = photoPick("face", "Nouvelle photo de face", "Facultatif", "user");
  const err = h("div");
  const wrap = h("div", { class: "login" });
  wrap.replaceChildren(h("img", { class: "logo", src: "icons/icon-192.png", alt: "" }),
    h("h1", {}, `Bonjour ${st.first_name}`),
    h("p", {}, "Un chef de famille vous pose une question avant d'accepter votre demande :"),
    h("div", { class: "qa" }, st.question),
    h("label", { class: "lbl" }, "Ma réponse"), ans,
    h("div", { class: "verifgrid" }, idPick.el, facePick.el),
    err,
    h("button", { class: "btn", onclick: async () => {
      const fd = new FormData(); fd.append("username", username); fd.append("password", password); fd.append("answer", ans.value);
      if (idPick.file) fd.append("id_photo", idPick.file, "identite.jpg");
      if (facePick.file) fd.append("face_photo", facePick.file, "visage.jpg");
      try { await api.form("/api/join-reply", fd); wrap.replaceChildren(h("h1", {}, "Réponse envoyée"), h("p", {}, "Le chef de famille va la lire. Vous pourrez vous connecter dès qu'il aura accepté."), h("button", { class: "btn", onclick: () => location.reload() }, "Retour")); }
      catch (x) { err.replaceChildren(errBox(x)); }
    } }, "Envoyer ma réponse"),
    h("button", { class: "btn ghost", onclick: () => location.reload() }, "Retour"));
  return wrap;
}

async function joinRequestCards() {
  if (!state.me.is_admin) return null;
  const reqs = await api.get("/api/join-requests").catch(() => []);
  if (!reqs.length) return null;
  const rerender = () => window.dispatchEvent(new HashChangeEvent("hashchange"));
  return [h("h2", { style: "margin-top:4px" }, "Demandes pour rejoindre la famille"), ...reqs.map((r) => {
    const choice = h("select", { class: "field" }, h("option", { value: "" }, `Ajouter dans l'arbre : ${r.relation_label.toLowerCase()} ${r.rel_name}`),
      r.maybe.map((m) => h("option", { value: m.id }, `C'est ${m.name}, déjà dans l'arbre`)));
    return h("div", { class: "card" },
      h("div", { class: "set" }, h("b", {}, `${r.first_name} ${r.last_name}`.trim()),
        r.status === "info" ? h("span", { class: "tag warn" }, "Question envoyée") : h("small", { class: "muted" }, frDate(r.created_at))),
      h("p", { class: "small", style: "margin:4px 0" }, `${r.relation_label} `, h("b", {}, r.rel_name), r.birth_date ? ` · né(e) le ${frDate(r.birth_date)}` : "", ` · identifiant ${r.username}`),
      r.note ? h("p", { class: "small muted", style: "margin:4px 0" }, `« ${r.note} »`) : null,
      r.photos.length ? h("div", { class: "verifgrid" }, r.photos.map((k) => h("figure", { class: "verif" },
        apiImg(`/api/join-requests/${r.id}/photo/${k}`, { alt: k === "id" ? "Pièce d'identité" : "Photo de face", onclick: (e) => sheet(h("img", { src: e.target.src, style: "width:100%;border-radius:12px" }), h("button", { class: "btn ghost", onclick: (ev) => ev.target.closest(".sheet")?.remove() }, "Fermer")) }),
        h("figcaption", {}, k === "id" ? "Pièce d'identité" : "Photo de face")))) : h("p", { class: "small muted" }, "Pas de photo."),
      r.question ? h("div", { class: "qa" }, h("div", {}, h("b", {}, "Question : "), r.question.replace(/^[^:]+ : /, "")),
        r.status === "pending" && r.answer ? h("div", {}, h("b", {}, "Réponse : "), r.answer) : h("div", { class: "muted" }, "En attente de sa réponse…")) : null,
      h("p", { class: "small muted", style: "margin:6px 0 0" }, "🔒 Photos visibles par les chefs de famille seulement, effacées après votre décision."),
      r.maybe.length ? choice : null,
      h("div", { class: "row", style: "gap:8px;margin-top:8px;flex-wrap:wrap" },
        h("button", { class: "btn", style: "flex:1", onclick: async () => {
          try { await api.post(`/api/join-requests/${r.id}/accept`, { member_id: Number(choice.value) || null }); toast(`${r.first_name} a rejoint la famille`); await loadMembers(); rerender(); }
          catch (x) { toast(x.message); }
        } }, "Accepter"),
        h("button", { class: "btn sec", style: "flex:1", onclick: () => askMore(r) }, "Demander plus d'infos"),
        h("button", { class: "btn ghost", style: "flex:1 1 100%", onclick: async () => { if (await ask(`Refuser la demande de ${r.first_name} ?`)) { await api.post(`/api/join-requests/${r.id}/refuse`); rerender(); } } }, "Refuser")));
  })];
}


// ================================================================ Applis Apple/Android : relier l'appli au serveur de la famille

export function viewConnect() {
  const err = h("div");
  const url = h("input", { class: "field", id: "srv", type: "url", inputmode: "url", autocapitalize: "none", placeholder: "ex. https://famille-said.fr", value: window.MEMODOC_SERVER || DEFAULT_SERVER });
  return h("form", { class: "login", onsubmit: async (e) => {
    e.preventDefault(); err.replaceChildren();
    let v = url.value.trim().replace(/\/+$/, "");
    if (!/^https?:\/\//.test(v)) v = "https://" + v;
    try {
      const r = await fetch(v + "/api/health", { credentials: "omit" });
      const j = await r.json();
      if (!r.ok || !j.ok) throw new Error();
      server.url = v; location.hash = "#/connexion"; location.reload();
    } catch { err.replaceChildren(errBox(new Error("Pas de MemoDoc à cette adresse. Vérifiez-la auprès du chef de famille."))); }
  } },
    h("img", { class: "logo", src: "icons/icon-192.png", alt: "" }),
    h("h1", {}, "Bienvenue sur MemoDoc"),
    h("p", { class: "tagline" }, "Les papiers de la famille, rangés."),
    h("p", {}, "Adresse du MemoDoc de votre famille. Pour le MemoDoc en ligne, laissez-la telle quelle et touchez Continuer."),
    h("label", { class: "lbl", for: "srv" }, "Adresse"), url,
    err, h("button", { class: "btn", type: "submit" }, "Continuer"),
    h("div", { class: "hint", style: "margin-top:18px" }, h("b", {}, "Pas encore de MemoDoc ? "), "Découvrez l'appli avec une famille d'exemple, sans rien installer."),
    h("button", { class: "btn ghost", type: "button", onclick: () => { localStorage.setItem("miff-mode", "demo"); location.hash = "#/connexion"; location.reload(); } }, "Essayer la démo"));
}


// ================================================================ Double sécurité

async function twofaCard() {
  const st = await api.get("/api/2fa").catch(() => null);
  if (!st) return null;
  const rerender = () => window.dispatchEvent(new HashChangeEvent("hashchange"));
  if (st.enabled) return h("div", { class: "card" }, h("div", { class: "set" }, h("h3", { style: "margin:0" }, "🔐 Double sécurité"), h("span", { class: "tag ok" }, "Activée")),
    h("p", { class: "small muted", style: "margin:4px 0 8px" }, `À chaque connexion sur un nouvel appareil, MemoDoc demande le code de votre appli. Codes de secours restants : ${st.backup_left}.`),
    h("button", { class: "btn ghost", onclick: () => {
      const pw = h("input", { class: "field", type: "password", autocomplete: "current-password" }); const err = h("div");
      const close = sheet(h("h2", {}, "Désactiver la double sécurité"), h("p", { class: "muted" }, "Pour confirmer, tapez votre mot de passe."), pw, err,
        h("button", { class: "btn danger", onclick: async () => { try { await api.post("/api/2fa/disable", { password: pw.value }); close(); toast("Désactivée"); rerender(); } catch (x) { err.replaceChildren(errBox(x)); } } }, "Désactiver"),
        h("button", { class: "btn ghost", onclick: () => close() }, "Annuler"));
    } }, "Désactiver"));
  return h("div", { class: "card" }, h("h3", { style: "margin:0" }, "🔐 Double sécurité"),
    h("p", { class: "small muted", style: "margin:4px 0 8px" }, state.me.is_admin
      ? "Conseillé pour les chefs de famille : en plus du mot de passe, un code à 6 chiffres donné par une appli sur votre téléphone. Même si quelqu'un vole votre mot de passe, il ne peut pas entrer."
      : "En plus du mot de passe, un code à 6 chiffres donné par une appli sur votre téléphone."),
    h("button", { class: "btn sec", onclick: async () => {
      let s0; try { s0 = await api.post("/api/2fa/setup"); } catch (x) { toast(x.message); return; }
      const code = h("input", { class: "field", inputmode: "numeric", autocomplete: "one-time-code", placeholder: "123 456" }); const err = h("div");
      const close = sheet(h("h2", {}, "Activer la double sécurité"),
        h("p", {}, h("b", {}, "1. "), "Installez une appli d'authentification gratuite : Google Authenticator, Microsoft Authenticator ou 2FAS."),
        h("p", {}, h("b", {}, "2. "), "Dans l'appli, touchez « + » et scannez ce QR code :"),
        await qrBox(s0.uri, "QR code pour l'appli d'authentification"),
        h("p", { class: "small muted", style: "text-align:center" }, "Sur ce téléphone ? Copiez plutôt la clé : ", h("b", { style: "user-select:all" }, s0.secret)),
        h("p", {}, h("b", {}, "3. "), "Tapez le code à 6 chiffres affiché par l'appli :"), code, err,
        h("button", { class: "btn", onclick: async () => {
          try {
            const r = await api.post("/api/2fa/enable", { code: code.value });
            close();
            sheet(h("h2", {}, "C'est activé !"),
              h("p", {}, "Gardez ces ", h("b", {}, "codes de secours"), " en lieu sûr (photo, papier). Chacun sert une seule fois si vous perdez votre téléphone."),
              h("div", { class: "backupcodes" }, r.backup_codes.map((c) => h("code", {}, c))),
              h("button", { class: "btn sec", onclick: () => navigator.clipboard?.writeText(r.backup_codes.join("\n")).then(() => toast("Copiés")) }, "Copier les codes"),
              h("button", { class: "btn", onclick: (e) => { e.target.closest(".sheet")?.remove(); rerender(); } }, "J'ai noté mes codes"));
          } catch (x) { err.replaceChildren(errBox(x)); }
        } }, "Activer"),
        h("button", { class: "btn ghost", onclick: () => close() }, "Annuler"));
    } }, "Activer la double sécurité"));
}

// ================================================================ Comptes et mots de passe (MemoDoc ou Supabase), adresse mail, déménagement

export async function viewAccountsProvider() {
  if (!state.me.is_admin) return h("p", {}, "Réservé au chef de famille.");
  const info = await api.get("/api/auth-provider");
  let kind = info.provider;
  const field = (label, attrs) => { const i = h("input", { class: "field", autocomplete: "off", ...attrs }); return [i, [h("label", { class: "lbl" }, label), i]]; };
  const [url, urlF] = field("Adresse du projet", { value: info.url, placeholder: "ex. https://abcd.supabase.co" });
  const [pub, pubF] = field("Clé publique (publishable)", { value: info.publishable, placeholder: "sb_publishable_…" });
  const [sec, secF] = field("Clé secrète (secret)", { value: info.secret, type: "password", placeholder: "sb_secret_…" });
  const err = h("div");
  const body = () => ({ provider: kind, url: url.value.trim(), publishable: pub.value.trim(), secret: sec.value.trim() });
  const sbBox = h("div", {}, h("p", { class: "small muted" }, "Sur supabase.com, ouvrez le projet, puis « Project Settings › API Keys ». Copiez l'adresse du projet, la clé publique et la clé secrète. La clé secrète reste chiffrée sur la machine de MemoDoc : elle n'est jamais envoyée aux téléphones."),
    ...urlF, ...pubF, ...secF);
  const tabs = h("div", { class: "storetabs" });
  const box = h("div");
  const show = () => {
    tabs.replaceChildren(...[["local", "🖥️ Sur MemoDoc", "La machine de la famille"], ["supabase", "⚡ Supabase", "Service en ligne sécurisé"]].map(([k, t, s]) =>
      h("button", { type: "button", class: `storetab ${k === kind ? "on" : ""}`, onclick: () => { kind = k; err.replaceChildren(); show(); } }, h("b", {}, t), h("small", {}, s))));
    box.replaceChildren(kind === "supabase" ? sbBox : h("p", { class: "small muted" }, "Les empreintes des mots de passe restent sur la machine où tourne MemoDoc. En cas d'oubli, un chef de famille donne un mot de passe provisoire."));
  };
  show();
  return [
    h("p", { class: "muted", style: "margin-top:0" }, "Choisissez qui garde les mots de passe de la famille. Vous pouvez changer quand vous voulez : personne n'a besoin de refaire son mot de passe."),
    h("div", { class: "card" },
      h("div", { class: "set" }, h("span", {}, "Actuellement"), h("b", {}, info.provider === "supabase" ? "Chez Supabase" : "Sur MemoDoc")),
      info.provider === "supabase" ? h("div", { class: "set" }, h("span", {}, "Comptes déjà passés chez Supabase"), h("span", {}, `${info.linked} / ${info.users}`)) : null,
      info.provider === "supabase" && info.linked < info.users ? h("p", { class: "small muted", style: "margin:6px 0 0" }, "Les autres passent tout seuls à leur prochaine connexion.") : null,
      h("p", { class: "small muted", style: "margin:6px 0 0" }, "Dans tous les cas, les vrais mots de passe ne sont jamais enregistrés : seulement une empreinte impossible à retourner.")),
    h("h2", {}, "Changer"), tabs, box, err,
    h("div", { class: "row", style: "gap:8px;flex-wrap:wrap" },
      h("button", { class: "btn sec", onclick: async (e) => {
        if (kind !== "supabase") { toast("Rien à tester"); return; }
        e.target.disabled = true; err.replaceChildren();
        try { await api.post("/api/auth-provider/test", body()); toast("Supabase répond, la clé est bonne"); } catch (x) { err.replaceChildren(errBox(x)); }
        e.target.disabled = false;
      } }, "Tester"),
      h("button", { class: "btn", onclick: async (e) => {
        if (!await ask(kind === "supabase" ? "Confier les mots de passe à Supabase ?" : "Garder les mots de passe sur MemoDoc ?")) return;
        e.target.disabled = true; err.replaceChildren();
        try { await api.put("/api/auth-provider", body()); toast("Enregistré"); rerender(); } catch (x) { err.replaceChildren(errBox(x)); e.target.disabled = false; }
      } }, "Utiliser ce choix")),
  ];
}

async function emailCard() {
  const st = await api.get("/api/me/email").catch(() => ({ email: "", reset_by_mail: false }));
  const inp = h("input", { class: "field", type: "email", value: st.email, placeholder: "prenom@exemple.fr", autocomplete: "email", "aria-label": "Mon adresse mail" });
  return h("div", { class: "card" }, h("h3", {}, "✉️ Mon adresse mail"),
    h("p", { class: "small muted", style: "margin:0 0 8px" }, st.reset_by_mail ? "Elle sert à recevoir un lien si vous oubliez votre mot de passe. Elle n'est montrée à personne." : "Elle servira à recevoir un lien si vous oubliez votre mot de passe. Elle n'est montrée à personne."),
    inp, h("button", { class: "btn sec", onclick: async () => { try { const r = await api.put("/api/me/email", { email: inp.value }); inp.value = r.email; toast("Enregistré"); } catch (x) { toast(x.message); } } }, "Enregistrer"));
}

function forgotSheet(prefill = "") {
  const login = h("input", { class: "field", value: prefill, autocapitalize: "none", placeholder: "Identifiant ou adresse mail" });
  const out = h("div");
  const close = sheet(h("form", { onsubmit: async (e) => {
    e.preventDefault(); out.replaceChildren();
    try { await api.post("/api/password-forgot", { login: login.value }); out.replaceChildren(h("div", { class: "hint" }, "Si un compte avec une adresse mail correspond, un lien vient d'être envoyé. Regardez aussi dans les courriers indésirables.")); }
    catch (x) { out.replaceChildren(errBox(x)); }
  } }, h("h2", {}, "Mot de passe oublié"),
    h("p", { class: "small muted" }, "Tapez votre identifiant. Si une adresse mail est enregistrée dans vos réglages, vous recevez un lien pour choisir un nouveau mot de passe. Sinon, demandez à un chef de famille : il peut vous donner un mot de passe provisoire."),
    login, out, h("button", { class: "btn", type: "submit" }, "Recevoir le lien"), h("button", { class: "btn ghost", type: "button", onclick: () => close() }, "Fermer")));
}

export function viewNewPassword(token) {
  const p1 = h("input", { class: "field", type: "password", minlength: 8, required: true, autocomplete: "new-password", id: "np1" });
  const p2 = h("input", { class: "field", type: "password", minlength: 8, required: true, autocomplete: "new-password", id: "np2" });
  const err = h("div");
  return h("form", { class: "login", onsubmit: async (e) => {
    e.preventDefault(); err.replaceChildren();
    if (p1.value !== p2.value) { err.replaceChildren(errBox(new Error("Les deux mots de passe ne sont pas pareils."))); return; }
    try {
      const r = await api.post("/api/password-reset", { access_token: token, password: p1.value });
      history.replaceState(null, "", location.pathname + location.search + "#/connexion");
      document.querySelector("#app").replaceChildren(h("div", { class: "login" }, h("h1", {}, "C'est fait"), h("p", {}, `Votre nouveau mot de passe est enregistré. Connectez-vous avec l'identifiant « ${r.username} ».`),
        h("button", { class: "btn", onclick: () => location.reload() }, "Se connecter")));
    } catch (x) { err.replaceChildren(errBox(x)); }
  } }, h("img", { class: "logo", src: "icons/icon-192.png", alt: "" }), h("h1", {}, "Nouveau mot de passe"),
    h("label", { class: "lbl", for: "np1" }, "Nouveau mot de passe (8 caractères minimum)"), p1,
    h("label", { class: "lbl", for: "np2" }, "Encore une fois"), p2, err, h("button", { class: "btn", type: "submit" }, "Enregistrer"));
}

export async function viewMove() {
  if (!state.me.is_admin) return h("p", {}, "Réservé au chef de famille.");
  const st = await api.get("/api/storage").catch(() => ({ kind: "local" }));
  const pw = h("input", { class: "field", type: "password", autocomplete: "current-password", "aria-label": "Votre mot de passe" });
  const files = h("input", { type: "checkbox", checked: st.kind === "local" });
  const err = h("div");
  return [
    h("p", { class: "muted", style: "margin-top:0" }, "Pour changer MemoDoc de place (d'un hébergement en ligne vers un NAS, d'un NAS vers un autre…) : exportez toute la famille dans un seul fichier, installez MemoDoc ailleurs, puis importez ce fichier à la première ouverture."),
    h("div", { class: "card" }, h("h3", {}, "📦 Exporter toute la famille"),
      h("p", { class: "small muted", style: "margin:0 0 8px" }, "Le fichier contient l'arbre, les comptes (avec leurs mots de passe protégés), les réglages et les messages. Gardez-le en lieu sûr : il donne accès à la famille."),
      h("label", { class: "privrow" }, h("span", {}, h("b", {}, "Mettre aussi les papiers et les photos"),
        h("small", { class: "muted" }, st.kind === "local" ? "Conseillé : ils sont sur cette machine." : "Pas utile : ils sont dans votre espace en ligne, la nouvelle installation s'y branchera toute seule.")), files),
      h("label", { class: "lbl" }, "Votre mot de passe, pour confirmer"), pw, err,
      h("button", { class: "btn", onclick: async (e) => {
        e.target.disabled = true; err.replaceChildren();
        try {
          const blob = await api.post("/api/export", { password: pw.value, files: files.checked });
          const a = h("a", { href: URL.createObjectURL(blob), download: `memodoc-famille-${new Date().toISOString().slice(0, 10)}.zip` });
          document.body.append(a); a.click(); a.remove(); pw.value = ""; toast("Fichier téléchargé");
        } catch (x) { err.replaceChildren(errBox(x)); }
        e.target.disabled = false;
      } }, "Télécharger le fichier")),
    h("div", { class: "card" }, h("h3", {}, "📥 Importer sur la nouvelle installation"),
      h("p", { class: "small muted", style: "margin:0" }, "Sur le nouveau MemoDoc, à la première ouverture, touchez « J'ai déjà une famille MemoDoc » et choisissez le fichier. Tout revient : mêmes identifiants, mêmes mots de passe, mêmes papiers.")),
  ];
}

function importBox() {
  const err = h("div");
  const file = h("input", { type: "file", accept: ".zip,application/zip", class: "field" });
  return h("div", { class: "card", style: "margin-top:18px" }, h("h3", {}, "J'ai déjà une famille MemoDoc"),
    h("p", { class: "small muted", style: "margin:0 0 8px" }, "Vous déménagez ? Choisissez le fichier exporté depuis l'ancien MemoDoc (Réglages › Déménager MemoDoc)."),
    file, err, h("button", { type: "button", class: "btn sec", onclick: async (e) => {
      if (!file.files[0]) { err.replaceChildren(errBox(new Error("Choisissez d'abord le fichier."))); return; }
      e.target.disabled = true; err.replaceChildren();
      try { const fd = new FormData(); fd.append("file", file.files[0]); const r = await api.form("/api/import", fd); toast(`Famille importée${r.files ? ` (${r.files} fichiers)` : ""}`); location.hash = "#/connexion"; location.reload(); }
      catch (x) { err.replaceChildren(errBox(x)); e.target.disabled = false; }
    } }, "Importer la famille"));
}

// ================================================================ Après la création : ajouter sa famille (rapide, complet, ou par lien)

const QUICK_REL = [["father", "Père"], ["mother", "Mère"], ["brother", "Frère"], ["sister", "Sœur"], ["son", "Fils"], ["daughter", "Fille"], ["husband", "Époux"], ["wife", "Épouse"]];

/** Identifiants d'un compte provisoire : le message à envoyer, et le code de sécurité à donner autrement. */
export function accountBox(r, shareBtn) {
  return h("div", { class: "acctnew" },
    h("span", { class: "row acctctl" }, h("small", {}, "Identifiant ", h("b", {}, r.username), " · Mot de passe ", h("b", { style: "user-select:all" }, r.password)), shareBtn),
    h("small", { class: "codeline" }, "🔒 Code de sécurité ", h("b", { style: "user-select:all;letter-spacing:2px" }, r.code),
      h("span", { class: "muted" }, " · à donner autrement (appel, de vive voix). Il sera demandé à sa première connexion : si quelqu'un d'autre lit le message, il ne peut pas entrer.")));
}

export async function viewAddFamily() {
  await loadMembers();
  const me = state.me.member;
  const admin = state.me.is_admin;
  const done = h("div", { class: "card", hidden: true }, h("h3", {}, "Ajoutés"));
  const rel = h("select", { class: "field", "aria-label": "Lien de parenté" }, QUICK_REL.filter(([v]) => admin || ["husband", "wife", "son", "daughter"].includes(v)).map(([v, l]) => h("option", { value: v }, l)));
  const first = h("input", { class: "field", placeholder: "Prénom", "aria-label": "Prénom", required: true });
  const last = h("input", { class: "field", placeholder: "Nom", "aria-label": "Nom", value: me.last_name || "" });
  const kind = h("select", { class: "field", "aria-label": "Cette personne est" },
    h("option", { value: "adult" }, "Un adulte (ou assez grand pour son compte)"),
    h("option", { value: "child" }, "Un enfant, trop jeune pour un compte"),
    h("option", { value: "dead" }, "Une personne décédée"));
  const acc = h("input", { type: "checkbox", checked: true });
  const accRow = h("label", { class: "privrow" }, h("span", {}, h("b", {}, "Lui créer un compte"), h("small", { class: "muted" }, "Un identifiant, un mot de passe provisoire et un code de sécurité. Il pourra tout modifier ensuite.")), acc);
  const KIND_HINT = {
    adult: "",
    child: "Pas de compte. Sa fiche et ses papiers sont visibles et modifiables par votre génération et celle de vos parents (par ex. pour l'hôpital). Quand il sera grand, vous lui créerez son compte depuis sa fiche.",
    dead: "Pas de compte. Sa fiche et ses papiers sont visibles par toute la famille.",
  };
  const kindHint = h("p", { class: "small muted", style: "margin:4px 0 0" });
  kind.onchange = () => { accRow.hidden = !admin || kind.value !== "adult"; kindHint.textContent = KIND_HINT[kind.value]; kindHint.hidden = !KIND_HINT[kind.value]; };
  kind.onchange();
  const err = h("div");
  const share = (r) => {
    const text = `Bienvenue sur MemoDoc, l'appli de la famille ! Adresse : ${location.origin}/ · Identifiant : ${r.username} · Mot de passe provisoire : ${r.password} (à changer dans Réglages). Je te donne le code de sécurité à part.`;
    return navigator.share ? h("button", { class: "chip", onclick: () => navigator.share({ title: "MemoDoc", text }).catch(() => {}) }, "Envoyer")
      : h("button", { class: "chip", onclick: async () => { await navigator.clipboard?.writeText(text); toast("Copié"); } }, "Copier");
  };
  const form = h("form", { class: "card", onsubmit: async (e) => {
    e.preventDefault(); err.replaceChildren();
    try {
      const r = await api.post("/api/family/quick", { relation: rel.value, first_name: first.value, last_name: last.value,
        deceased: kind.value === "dead", child: kind.value === "child", account: acc.checked && kind.value === "adult" });
      done.hidden = false;
      done.append(h("div", { class: "set acct" }, h("span", {}, h("b", {}, `${r.first_name} ${r.last_name}`.trim()), " ", h("small", { class: "muted" }, `· ${r.label}${r.deceased ? " · décédé(e)" : ""}${r.child ? " · enfant" : ""}`)),
        r.username ? accountBox(r, share(r)) : h("small", { class: "muted" }, "sans compte")));
      first.value = ""; kind.value = "adult"; kind.onchange(); first.focus(); toast("Ajouté");
    } catch (x) { err.replaceChildren(errBox(x)); }
  } },
    h("h3", {}, "⚡ Ajout rapide"),
    h("p", { class: "small muted", style: "margin:0 0 8px" }, "Juste le lien, le prénom et le nom. Chacun complétera ensuite sa fiche (date de naissance, photo…) en se connectant."),
    h("label", { class: "lbl" }, "C'est mon / ma"), rel, h("label", { class: "lbl" }, "Prénom"), first, h("label", { class: "lbl" }, "Nom"), last,
    h("label", { class: "lbl" }, "Cette personne est"), kind, kindHint,
    accRow, err, h("button", { class: "btn", type: "submit" }, "Ajouter"));
  return [
    admin ? h("p", { class: "muted", style: "margin-top:0" }, "Ajoutez vos proches maintenant, ou plus tard depuis les Réglages. Trois façons, au choix :")
      : h("p", { class: "muted", style: "margin-top:0" }, "Ajoutez votre conjoint(e) et vos enfants à l'arbre. Pour leur créer un compte, demandez à un chef de famille."),
    form, done,
    h("div", { class: "card" }, h("h3", {}, "📝 Fiche complète"),
      h("p", { class: "small muted", style: "margin:0 0 8px" }, "Pour remplir vous-même tous les détails : date et lieu de naissance, décès, métier, ville…"),
      h("div", { class: "wrapchips" },
        admin ? h("button", { class: "chip", onclick: () => editPerson(null, { parent_of: me.id }) }, "+ Un parent") : null,
        admin ? h("button", { class: "chip", onclick: () => editPerson(null, { sibling_of: me.id }) }, "+ Un frère ou une sœur") : null,
        h("button", { class: "chip", onclick: () => editPerson(null, { spouse_of: me.id }) }, "+ Époux / épouse"),
        h("button", { class: "chip", onclick: () => editPerson(null, childDefaults(me)) }, "+ Un enfant"))),
    admin ? await joinCodeCard() : null,
    h("a", { class: "btn sec", href: "#/arbre", style: "margin-top:8px" }, "Terminé, voir l'arbre"),
  ];
}


/** Documents reçus par WhatsApp : privés tant qu'on ne les a pas vérifiés. */
export async function viewReview() {
  const [todo, fdata] = await Promise.all([api.get("/api/review"), api.get("/api/folders")]);
  if (!state.groups) state.groups = await api.get("/api/groups");
  await loadMembers();
  const rerender = () => window.dispatchEvent(new HashChangeEvent("hashchange"));
  if (!todo.length) return [h("div", { class: "empty" }, "✅ Rien à vérifier. Les documents envoyés par WhatsApp arriveront ici."),
    h("a", { class: "btn sec", href: "#/documents" }, "Voir mes documents")];
  const subs = fdata.folders.flatMap((t) => t.children.map((c) => ({ ...c, top: t.name })));
  const card = (d) => {
    const sug = d.suggested || {};
    const sugVis = sug.visibility === "custom" ? `custom:${(sug.targets || [])[0] || ""}` : (sug.visibility || "private");
    const title = h("input", { class: "field", value: d.title, "aria-label": "Titre" });
    const folder = h("select", { class: "field", "aria-label": "Dossier" }, subs.map((f) => h("option", { value: f.id, selected: f.id === d.folder_id }, `${f.top} › ${f.name}`)));
    const person = h("select", { class: "field", "aria-label": "Personne" }, h("option", { value: "" }, "Personne en particulier"),
      state.members.map((m) => h("option", { value: m.id, selected: m.id === d.person_id }, `${m.first_name} ${m.last_name}`.trim())));
    const vis = h("select", { class: "field", "aria-label": "Qui peut le voir" }, visOptions().map(([k, l]) => h("option", { value: k, selected: k === sugVis }, l)));
    const err = h("div");
    return h("div", { class: "card review" },
      h("a", { class: "reviewthumb", href: `#/document/${d.id}` }, apiImg(`/api/documents/${d.id}/page/1`, { alt: d.title, loading: "lazy" })),
      h("div", { class: "small muted" }, `${d.doc_type_label} · reçu le ${frDate(d.created_at.slice(0, 10))}`),
      h("label", { class: "lbl" }, "Titre"), title,
      h("label", { class: "lbl" }, "Dossier"), folder,
      h("label", { class: "lbl" }, "C'est à qui ?"), person,
      h("label", { class: "lbl" }, "Qui peut le voir ?"), vis, err,
      h("div", { class: "row", style: "gap:8px;margin-top:8px" },
        h("button", { class: "btn", style: "flex:1", onclick: async () => {
          const v = vis.value, custom = v.startsWith("custom:");
          try {
            await api.post(`/api/review/${d.id}`, { title: title.value, folder_id: Number(folder.value), person_id: Number(person.value) || null,
              visibility: custom ? "custom" : v, targets: custom ? [v.slice(7)] : [] });
            toast("Confirmé"); rerender();
          } catch (x) { err.replaceChildren(errBox(x)); }
        } }, "✓ Confirmer"),
        h("button", { class: "btn danger", style: "flex:1", onclick: async () => {
          if (!await ask(`Supprimer « ${d.title} » ?`)) return;
          try { await api.del(`/api/documents/${d.id}`); toast("Supprimé"); rerender(); } catch (x) { toast(x.message); }
        } }, "Supprimer")));
  };
  return [
    h("p", { class: "muted", style: "margin-top:0" }, todo.length > 1 ? `Ces ${todo.length} documents sont arrivés par WhatsApp. MemoDoc a proposé un titre, un dossier et qui peut les voir. Tant que vous ne confirmez pas, ils restent visibles par vous seulement.`
      : "Ce document est arrivé par WhatsApp. MemoDoc a proposé un titre, un dossier et qui peut le voir. Tant que vous ne confirmez pas, il reste visible par vous seulement."),
    h("button", { class: "btn sec", onclick: async () => {
      if (!await ask(`Confirmer les ${todo.length} documents tels que MemoDoc les a proposés ?`)) return;
      await api.post("/api/review-all", {}); toast("Tout est confirmé"); rerender();
    } }, `Tout confirmer comme proposé (${todo.length})`),
    ...todo.map(card),
  ];
}


const MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
/** « 2026-11 » -> « novembre 2026 », « 2026-11-04 » -> « 4 novembre 2026 », « 2013 » -> « 2013 ». */
export function docDate(v, long = false) {
  const m = (v || "").match(/^(\d{4})(?:-(\d{2}))?(?:-(\d{2}))?$/);
  if (!m) return v || "";
  const [, y, mo, d] = m;
  const txt = !mo ? y : d ? `${Number(d)} ${MOIS[Number(mo) - 1]} ${y}` : `${MOIS[Number(mo) - 1]} ${y}`;
  return long ? `daté ${d ? "du" : mo ? "de" : "de"} ${txt}` : txt;
}

// ================================================================ Bouton « + » : ajouter un membre de la famille
// 1. Le lien (parent, frère ou sœur, enfant, conjoint)  2. Comment : je crée sa fiche / je lui envoie le lien / il a déjà son compte.
export async function addMemberSheet(toId, rel0) {
  await loadMembers();
  const me = state.me;
  const admin = !!me.is_admin;
  let to = toId || me.member.id;
  const RELS = [["parent", "👴 Un parent", "Père ou mère"], ["sibling", "🧑‍🤝‍🧑 Un frère ou une sœur", ""], ["child", "👶 Un enfant", "Fils ou fille"], ["spouse", "💍 Un conjoint", "Mari ou femme"]];
  const allowed = (r) => admin || (to === me.member.id && (r === "child" || r === "spouse"));
  const body = h("div");
  const close = sheet(body);
  const put = (...xs) => body.replaceChildren(...xs.flat(9).filter((x) => x != null && x !== false));
  const nameOf = (id) => (id === me.member.id ? "moi" : M(id)?.first_name || "?");
  const relWord = { parent: "un parent", sibling: "un frère ou une sœur", child: "un enfant", spouse: "un conjoint" };

  const step1 = () => {
    const whoSel = admin ? h("select", { class: "field", "aria-label": "À côté de qui", onchange: (e) => { to = Number(e.target.value); step1(); } },
      [...state.members].filter((m) => !m.deceased || m.id === to).sort((a, b) => (a.id === me.member.id ? -1 : b.id === me.member.id ? 1 : a.first_name.localeCompare(b.first_name)))
        .map((m) => h("option", { value: m.id, selected: m.id === to }, m.id === me.member.id ? `Moi (${m.first_name})` : fullName(m)))) : null;
    put(
      h("h2", {}, "Ajouter un membre de la famille"),
      admin ? [h("label", { class: "lbl" }, "C'est de la famille de…"), whoSel] : null,
      h("div", { class: "lbl" }, to === me.member.id ? "Cette personne est mon / ma…" : `Cette personne est, pour ${nameOf(to)}…`),
      h("div", { class: "choices" }, RELS.filter(([r]) => allowed(r) || to !== me.member.id).map(([r, l, d]) =>
        h("button", { class: "choice", onclick: () => step2(r) }, h("b", {}, l), d ? h("small", { class: "muted" }, d) : null))),
      admin || to !== me.member.id ? null : h("p", { class: "small muted" }, "Pour ajouter un parent, un frère ou une sœur, envoyez-leur le lien : un chef de famille acceptera leur demande."),
      admin || to !== me.member.id ? null : h("button", { class: "btn sec", onclick: () => sendLink() }, "🔗 Envoyer le lien pour rejoindre la famille"),
      h("button", { class: "btn ghost", onclick: () => close() }, "Annuler"));
  };

  const step2 = (rel) => {
    put(
      h("button", { class: "linkbtn", onclick: step1 }, "← Retour"),
      h("h2", {}, `Ajouter ${relWord[rel]}${to === me.member.id ? "" : ` de ${nameOf(to)}`}`),
      h("div", { class: "choices" },
        h("button", { class: "choice", onclick: () => { close(); create(rel); } }, h("b", {}, "✏️ Je crée sa fiche moi-même"),
          h("small", { class: "muted" }, "Prénom, nom, date de naissance… Pour un enfant, une personne décédée, ou quelqu'un qui n'a pas de téléphone.")),
        h("button", { class: "choice", onclick: () => sendLink() }, h("b", {}, "🔗 Je lui envoie le lien"),
          h("small", { class: "muted" }, "Elle crée son profil elle-même, puis un chef de famille accepte.")),
        allowed(rel) ? h("button", { class: "choice", onclick: () => byUsername(rel) }, h("b", {}, "👤 Elle a déjà son profil"),
          h("small", { class: "muted" }, "Je l'ajoute tout de suite avec son identifiant.")) : null),
      h("button", { class: "btn ghost", onclick: () => close() }, "Annuler"));
  };

  const create = (rel) => {
    const p = M(to);
    if (rel === "parent") editPerson(null, { parent_of: to });
    else if (rel === "sibling") editPerson(null, { sibling_of: to });
    else if (rel === "spouse") editPerson(null, { spouse_of: to });
    else editPerson(null, childDefaults(p));
  };

  const sendLink = async () => {
    let c;
    try { c = await api.get("/api/join-link"); } catch (x) { return toast(x.message); }
    if (!c.enabled) {
      put(h("h2", {}, "Lien pour rejoindre la famille"),
        h("p", {}, admin ? "Le lien est désactivé." : "Le lien est désactivé pour l'instant. Demandez à un chef de famille de l'activer dans ses réglages."),
        admin ? h("button", { class: "btn", onclick: async () => { await api.put("/api/join-code", { enabled: true }); sendLink(); } }, "Activer le lien") : null,
        h("button", { class: "btn ghost", onclick: () => close() }, "Fermer"));
      return;
    }
    const link = appLink(`#/rejoindre/${c.code}`);
    const text = `Rejoins la famille sur MemoDoc ! Ouvre ce lien pour créer ton profil : ${link}`;
    const copy = async () => { try { await navigator.clipboard.writeText(link); toast("Lien copié"); } catch { toast("Appuyez longuement sur le lien pour le copier"); } };
    put(
      h("button", { class: "linkbtn", onclick: step1 }, "← Retour"),
      h("h2", {}, "🔗 Envoyer le lien"),
      h("p", { class: "small muted", style: "margin-top:0" }, "La personne ouvre le lien, crée son profil et dit qui elle est. Un chef de famille accepte, puis elle apparaît dans l'arbre."),
      h("a", { class: "joinlink", href: link, onclick: (e) => { e.preventDefault(); copy(); } }, link),
      navigator.share ? h("button", { class: "btn", onclick: () => navigator.share({ title: "MemoDoc", text }).catch(() => {}) }, "Envoyer le lien") : null,
      h("a", { class: navigator.share ? "btn sec" : "btn", href: `https://wa.me/?text=${encodeURIComponent(text)}`, target: "_blank", rel: "noopener" }, "Envoyer par WhatsApp"),
      h("button", { class: "btn sec", onclick: copy }, "Copier le lien"),
      h("p", { class: "small muted" }, "Code famille, à taper dans l'appli : ", h("b", {}, c.code)),
      h("button", { class: "btn ghost", onclick: () => close() }, "Fermer"));
  };

  const byUsername = (rel) => {
    const u = h("input", { class: "field", id: "lk-user", required: true, autocapitalize: "none", autocomplete: "off", placeholder: "ex. soifia" });
    const err = h("div");
    const btn = h("button", { class: "btn", type: "submit" }, "Ajouter dans l'arbre");
    put(h("form", { onsubmit: async (e) => {
      e.preventDefault(); err.replaceChildren(); btn.disabled = true;
      try {
        const r = await api.post("/api/family/link", { username: u.value, relation: rel, to });
        close(); toast(`${r.first_name} est dans l'arbre`);
        location.hash = `#/personne/${r.member_id}`;
      } catch (x) { err.replaceChildren(errBox(x)); btn.disabled = false; }
    } },
      h("button", { class: "linkbtn", type: "button", onclick: () => step2(rel) }, "← Retour"),
      h("h2", {}, "Elle a déjà son profil"),
      h("p", { class: "small muted", style: "margin-top:0" }, "Demandez-lui son identifiant (celui qu'elle tape pour se connecter). Si elle a demandé à rejoindre la famille avec le lien, sa demande est acceptée en même temps."),
      h("label", { class: "lbl", for: "lk-user" }, "Son identifiant"), u, err, btn,
      h("button", { class: "btn ghost", type: "button", onclick: () => close() }, "Annuler")));
    setTimeout(() => u.focus(), 200);
  };

  if (rel0) step2(rel0); else step1();
}
