// MemoDoc : démarrage et navigation.
import "./native.js";
import { api, ApiError, NATIVE, media, server } from "./api.js?v=1797576987";
import { errBox, h, icon, initials, toast } from "./ui.js?v=1797576987";
import * as V from "./views.js?v=1797576987";
import * as E from "./epargne.js?v=1797576987";
import { lockAtStart } from "./lock.js?v=1797576987";
import { checkShared } from "./share.js?v=1797576987";
import { startPush } from "./push.js?v=1797576987";
import "./diag.js";
// Notifications refusées : un rappel par jour, car les messages de la famille sont importants.
function pushReminder(st) {
  if (st !== "denied") return;
  const day = new Date().toISOString().slice(0, 10);
  if (localStorage.getItem("miff-push-remind") === day) return;
  localStorage.setItem("miff-push-remind", day);
  toast("Les notifications sont coupées : pour recevoir les messages, ouvrez Réglages de l'iPhone › MemoDoc › Notifications.");
}
let pushStarted = false;

const app = document.getElementById("app");

// iPhone (app) : si l'écran utile est déjà réduit sous la barre d'état et au-dessus de la barre du bas,
// la zone sûre est déjà appliquée par l'app : on ne l'ajoute pas une deuxième fois.
function checkInsets() {
  if (!NATIVE || !/iPhone|iPad|iPod/.test(navigator.userAgent)) return;
  if (document.activeElement && /INPUT|TEXTAREA/.test(document.activeElement.tagName)) return;
  const sh = Math.max(screen.height, screen.width), sw = Math.min(screen.height, screen.width);
  const full = innerHeight > innerWidth ? sh : sw;
  document.documentElement.classList.toggle("insetd", full - innerHeight > 40);
}
checkInsets();
addEventListener("orientationchange", () => setTimeout(checkInsets, 300));

if ("serviceWorker" in navigator && window.isSecureContext && !window.Capacitor) {
  try { navigator.serviceWorker.register("sw.js").catch(() => {}); } catch {}
}

const ROUTES = [
  [/^#\/arbre$/, "Notre famille", "arbre", () => V.viewTree()],
  [/^#\/personne\/(\d+)$/, "Fiche", "arbre", (m) => V.viewPerson(Number(m[1])), "#/arbre"],
  [/^#\/documents$/, "Documents", "documents", () => V.viewDocuments()],
  [/^#\/dossier\/(\d+)(?:\/(mine|shared))?$/, "Documents", "documents", (m) => V.viewFolder(Number(m[1]), m[2] || ""), "#/documents"],
  [/^#\/document\/(\d+)$/, "Document", "documents", (m) => V.viewDocument(Number(m[1])), "back"],
  [/^#\/modifier\/(\d+)$/, "Modifier", "documents", (m) => V.viewEditDoc(Number(m[1])), "back"],
  [/^#\/ajouter$/, "Ajouter", "ajouter", () => V.viewAdd()],
  [/^#\/verifier$/, "Vérifier", "ajouter", () => V.viewVerify(), "#/ajouter"],
  [/^#\/verifier\/([0-9a-f]{32})$/, "Vérifier", "ajouter", (m) => V.viewVerifyJob(m[1]), "#/ajouter"],
  [/^#\/profil$/, "Mon profil", "profil", () => V.viewPerson(V.state.me.member.id)],
  [/^#\/contact$/, "E-mail et téléphone", "profil", () => V.viewContact(), "#/profil"],
  [/^#\/reglages$/, "Réglages", "profil", () => V.viewSettings(), "#/profil"],
  [/^#\/stockage$/, "Stockage", "profil", () => V.viewStorage(), "#/reglages"],
  [/^#\/nas$/, "Brancher un NAS", "profil", () => V.viewNas(), "#/stockage"],
  [/^#\/a-verifier$/, "À vérifier", "documents", () => V.viewReview(), "#/documents"],
  [/^#\/visibilite$/, "Visibilité par défaut", "profil", () => V.viewVisibility(), "#/reglages"],
  [/^#\/cles$/, "Mes clés", "profil", () => V.viewKeys(), "#/reglages"],
  [/^#\/automatisations$/, "Automatisations", "profil", () => V.viewAutos(), "#/reglages"],
  [/^#\/ajouter-famille$/, "Ajouter un membre à la famille", "profil", () => V.viewAddFamily(), "#/arbre"],
  [/^#\/comptes$/, "Comptes et mots de passe", "profil", () => V.viewAccountsProvider(), "#/reglages"],
  [/^#\/demenager$/, "Déménager MemoDoc", "profil", () => V.viewMove(), "#/reglages"],
  [/^#\/epargne$/, "Mes épargnes", "profil", () => E.viewSavings(), "#/profil"],
  [/^#\/epargne\/nouvelle$/, "Nouvelle épargne", "profil", () => E.viewNewSaving(), "#/epargne"],
  [/^#\/epargne\/aide$/, "Demander de l'aide", "profil", () => E.viewNewSaving("help"), "#/epargne"],
  [/^#\/epargne\/(\d+)$/, "Épargne", "profil", (m) => E.viewSaving(Number(m[1])), "#/epargne"],
  [/^#\/epargne\/famille$/, "Épargne de la famille", "arbre", () => E.viewFamilySavings({ scope: "all" }), "#/arbre"],
  [/^#\/epargne\/groupe\/(\d+)$/, "Épargne du groupe", "chat", (m) => E.viewFamilySavings({ scope: "group", ref: Number(m[1]) }), "#/chat"],
  [/^#\/epargne\/branche\/(\d+)$/, "Épargne de la famille", "arbre", (m) => E.viewFamilySavings({ scope: "branch", ref: Number(m[1]) }), "#/arbre"],
  [/^#\/chat$/, "Discussions", "chat", () => V.viewChats()],
  [/^#\/chat\/([\w:-]+)$/, "Discussion", "chat", (m) => V.viewChat(m[1]), "#/chat"],
  [/^#\/notifications$/, "Notifications", "", () => V.viewNotifications(), "back"],
];

function tabs(active) {
  const t = (key, label, ic) => h("a", { href: `#/${key}`, class: active === key ? "on" : "", "aria-current": active === key ? "page" : null }, ic, label);
  return h("nav", { class: "tabs", "aria-label": "Navigation" },
    t("arbre", "Arbre", icon("tree")), t("documents", "Documents", h("span", { class: "tabic" }, icon("doc"), h("i", { class: "dot", "data-badge": "docs", hidden: true }))),
    t("ajouter", "Ajouter", h("span", { class: "plus" }, icon("plus"))),
    t("chat", "Chat", h("span", { class: "tabic" }, icon("chat"), h("i", { class: "dot", "data-badge": "chats", hidden: true }))),
    t("profil", "Mon profil", icon("user")));
}

let renderId = 0;
const viewCache = new Map(); // dernier affichage de chaque écran, pour ne pas faire attendre
window.addEventListener("miff-logout", () => {
  if (!V.state.me) return;
  V.state.me = null; viewCache.clear();
  if (location.hash === "#/connexion") route(); else location.hash = "#/connexion";
});
async function route() {
  const id = ++renderId;
  document.querySelectorAll(".sheet").forEach((x) => x.remove()); // une feuille ouverte se ferme quand on change d'écran
  const hash = location.hash || "#/arbre";
  // Retour du lien « mot de passe oublié » reçu par mail (Supabase ajoute #access_token=…&type=recovery).
  if (/access_token=/.test(hash) && /type=recovery/.test(hash)) { app.replaceChildren(V.viewNewPassword(new URLSearchParams(hash.slice(1)).get("access_token"))); return; }
  const inv = hash.match(/^#\/invitation\/([\w-]+)$/);
  if (inv) { app.replaceChildren(await V.viewInvite(inv[1])); return; }
  if (NATIVE && !server.url) { app.replaceChildren(V.viewConnect()); return; }
  const join = hash.match(/^#\/rejoindre(?:\/([\w-]+))?$/);
  if (join) { app.replaceChildren(await V.viewJoin(join[1] || "")); return; }

  if (!V.state.me) {
    try { V.state.me = await api.get("/api/me"); if (!pushStarted) { pushStarted = true; setTimeout(() => startPush().then(pushReminder), 1500); } }
    catch (e) {
      if (e instanceof ApiError && e.status === 401) {
        const st = await api.get("/api/setup").catch(() => ({ needs_setup: false }));
        app.replaceChildren(st.needs_setup ? V.viewSetup() : V.viewLogin());
      } else app.replaceChildren(h("div", { class: "login" }, h("h1", {}, "MemoDoc"), errBox(e), h("button", { class: "btn", onclick: () => location.reload() }, "Réessayer")));
      return;
    }
  }
  if (hash === "#/connexion") { location.hash = "#/arbre"; return; }
  const r = ROUTES.find(([re]) => re.test(hash)) || ROUTES[0];
  const [re, title, tab, fn, back] = r;
  const m = hash.match(re);
  const me = V.state.me;
  // Écran déjà vu : on le remontre tout de suite, puis on le remplace par la version à jour.
  // Sinon, la roue n'apparaît que si le chargement dure.
  // Dès qu'on change de page : on range le clavier et on enlève tout état « discussion » ou calque restant,
  // pour qu'aucune page ne reste bloquée (onglets cachés, écran figé).
  if (document.activeElement && document.activeElement !== document.body) { try { document.activeElement.blur(); } catch {} }
  document.body.classList.remove("kb"); document.documentElement.classList.remove("kb");
  document.body.classList.toggle("inchat", hash.startsWith("#/chat/"));
  document.querySelectorAll(".ctx,.sendghost").forEach((x) => x.remove());
  const cached = viewCache.get(hash);
  const main = h("main", {}, ...(cached || []));
  let spin = null;
  if (!cached) spin = setTimeout(() => { if (id === renderId && !main.childNodes.length) main.append(h("div", { class: "spinner" })); }, 350);
  const backBtn = back ? h("div", { class: "topl" }, h("button", { class: "back", "aria-label": "Retour", onclick: () => (back === "back" ? history.back() : (location.hash = back)) }, icon("back")), h("h1", { class: "subt" }, title)) : null;
  const header = h("header", { class: "top" }, backBtn || h("h1", {}, title),
    h("div", { class: "topr" },
      hash === "#/profil" ? h("a", { class: "bell gearbtn", href: "#/reglages", "aria-label": "Réglages", title: "Réglages" }, icon("gear"), h("span", {}, "Réglages")) : null,
      h("a", { class: "bell", href: "#/notifications", "aria-label": "Notifications" }, icon("bell"), h("i", { class: "dot", "data-badge": "notifs", hidden: true })),
      hash === "#/profil" ? null : h("a", { class: "me", href: "#/profil", "aria-label": "Mon profil" }, h("span", { class: "mename" }, me.member.first_name), me.member.photo ? h("span", { class: "av self pic", style: `background-image:url("${media(me.member.photo)}")` }) : h("span", { class: "av self" }, initials(me.member)))));
  const contactBar = me.needs_contact && hash !== "#/contact" ? [h("a", { class: "demobar warnbar", href: "#/contact", style: "display:block;text-decoration:none" }, "📧 Ajoutez votre adresse e-mail ou votre numéro de téléphone : touchez ici.")] : [];
  const temp = me.must_change ? [h("a", { class: "demobar", href: "#/reglages", style: "display:block;text-decoration:none" }, "🔑 Vous utilisez un mot de passe provisoire : touchez ici, puis « Changer mon mot de passe ».")] : [];
  app.replaceChildren(header, ...(window.MIFF_DEMO ? [h("div", { class: "demobar" }, "Démo : oncles, cousins et documents inventés. Données gardées sur cet appareil.")] : []), ...temp, ...contactBar, main, tabs(tab));
  try {
    const content = await fn(m);
    clearTimeout(spin);
    if (id !== renderId) return;
    const nodes = [content].flat(Infinity).filter(Boolean);
    const y = main.scrollTop || window.scrollY;
    // Conseil « fais glisser l'entrée » : une page nouvelle arrive en douceur ; une page déjà vue (onglets
    // touchés souvent) s'affiche sans animation (« moins d'animation pour ce qu'on utilise souvent »).
    if (!cached) main.classList.add("enter");
    main.replaceChildren(...nodes);
    viewCache.set(hash, nodes);
    if (cached) { main.scrollTop = y; window.scrollTo(0, y); document.body.classList.toggle("inchat", hash.startsWith("#/chat/")); V.refreshBadges(); return; }
  } catch (e) {
    clearTimeout(spin);
    if (id !== renderId) return;
    if (!cached) main.replaceChildren(errBox(e), h("button", { class: "btn ghost", style: "margin-top:12px", onclick: () => route() }, "Réessayer"));
  }
  if (!hash.startsWith("#/chat/")) window.scrollTo(0, 0);
  document.body.classList.toggle("inchat", hash.startsWith("#/chat/"));
  if (!hash.startsWith("#/chat/")) { document.body.classList.remove("kb"); document.documentElement.classList.remove("kb"); }
  V.refreshBadges();
  if (!warmed) { warmed = true; setTimeout(warmTabs, 800); }
}
let warmed = false;
setInterval(() => { if (V.state.me && document.visibilityState === "visible") V.refreshBadges(); }, 15000);
// Retour dans l'appli : jamais de clavier « fantôme » qui cache les onglets.
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") setTimeout(fitViewport, 300); });
// Retour dans l'appli : on regarde tout de suite s'il y a de nouveaux messages.
document.addEventListener("visibilitychange", () => { if (V.state.me && document.visibilityState === "visible") V.refreshBadges(); });

window.addEventListener("hashchange", route);

// Pages préparées à l'avance (en arrière-plan) : quand on touche un onglet ou un document, il s'affiche tout de suite,
// puis se met à jour sans bruit.
const warming = new Set();
async function warm(hash) {
  if (!V.state.me || viewCache.has(hash) || warming.has(hash) || hash === (location.hash || "#/arbre")) return;
  const r = ROUTES.find(([re]) => re.test(hash));
  if (!r || r === ROUTES[0] || hash.startsWith("#/chat/") || hash.startsWith("#/verifier") || hash.startsWith("#/modifier")) return;
  warming.add(hash);
  try {
    const nodes = [await r[3](hash.match(r[0]))].flat(Infinity).filter(Boolean);
    if (!viewCache.has(hash) && hash !== location.hash) viewCache.set(hash, nodes);
  } catch { /* tant pis : la page se chargera normalement */ } finally { warming.delete(hash); }
}
const idle = window.requestIdleCallback || ((f) => setTimeout(f, 300));
function warmTabs() {
  if (!V.state.me) return;
  for (const t of ["#/documents", "#/chat", "#/profil"]) idle(() => warm(t));
}
// Le doigt se pose sur un lien : on prépare la page avant même que le clic arrive.
const onPress = (e) => {
  const a = e.target.closest && e.target.closest('a[href^="#/"]');
  if (a) warm(a.getAttribute("href"));
};
document.addEventListener("pointerdown", onPress, { passive: true });
document.addEventListener("mouseover", onPress, { passive: true });
// Les pages préparées sont refaites régulièrement pour rester à jour.
setInterval(() => {
  if (!V.state.me || document.visibilityState !== "visible") return;
  const here = location.hash || "#/arbre";
  [...viewCache.keys()].forEach((k) => { if (k !== here) viewCache.delete(k); });
  warmTabs();
}, 45000);
// Verrou (Face ID, empreinte ou code) avant de montrer quoi que ce soit, puis l'appli.
lockAtStart().finally(() => { route(); setTimeout(checkShared, 500); });

// Clavier ouvert (champ de la discussion) : on cache les onglets et on garde le dernier message visible.
const vv = window.visualViewport;
function fitViewport() {
  if (!vv) return;
  document.documentElement.style.setProperty("--vvh", vv.height + "px");
  // Mode clavier resté alors que plus rien n'est en train d'être écrit (app mise en arrière-plan, champ retiré…) : on l'enlève.
  if (document.body.classList.contains("kb") && !document.activeElement?.closest?.(".composer")) {
    document.body.classList.remove("kb"); document.documentElement.classList.remove("kb");
  }
  // Clavier ouvert : l'iPhone essaie de faire glisser la page ; on la garde en place (le chat occupe déjà la partie visible).
  if (document.body.classList.contains("kb")) {
    if (window.scrollY || vv.offsetTop) window.scrollTo(0, 0);
    if (stick) msgsToBottom();
  }
}
// Collé en bas de la discussion tant qu'on ne remonte pas soi-même lire plus haut.
let stick = true;
document.addEventListener("scroll", (e) => {
  const l = e.target;
  if (l?.classList?.contains("msgs") && document.body.classList.contains("kb")) stick = l.scrollHeight - l.scrollTop - l.clientHeight < 60;
}, true);
vv?.addEventListener("resize", fitViewport);
vv?.addEventListener("scroll", fitViewport);
const msgsToBottom = () => { const l = document.querySelector("main>.msgs"); if (l) l.scrollTop = l.scrollHeight; };
document.addEventListener("focusin", (e) => {
  if (!e.target.closest?.(".composer")) return;
  stick = true;
  document.body.classList.add("kb"); document.documentElement.classList.add("kb");
  fitViewport();
  msgsToBottom();
  setTimeout(() => { fitViewport(); msgsToBottom(); }, 300);
});
document.addEventListener("focusout", (e) => {
  if (e.target.closest?.(".composer")) setTimeout(() => {
    if (document.activeElement?.closest?.(".composer") || !document.body.classList.contains("kb")) return;
    const l = document.querySelector("main>.msgs"), wasBottom = l && l.scrollHeight - l.scrollTop - l.clientHeight < 60;
    document.body.classList.remove("kb"); document.documentElement.classList.remove("kb");
    if (wasBottom) { msgsToBottom(); setTimeout(msgsToBottom, 150); setTimeout(msgsToBottom, 400); }
  }, 100);
});

// Hauteur réelle de la barre d'onglets (elle change selon le téléphone) : la barre d'écriture du chat se pose juste au-dessus.
function measureTabs() {
  const t = document.querySelector("nav.tabs");
  if (t && t.offsetHeight) document.documentElement.style.setProperty("--tabsH", t.offsetHeight + "px");
}
new MutationObserver(measureTabs).observe(document.body, { childList: true, subtree: false });
window.addEventListener("resize", measureTabs);
setTimeout(measureTabs, 300); setInterval(measureTabs, 2000);
