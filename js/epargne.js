// Épargne familiale : cagnottes, épargne de chaque mois, demandes d'aide.
// MemoDoc ne fait pas circuler l'argent. Chacun fait son virement ; MemoDoc le voit arriver grâce aux mails d'alerte de la banque
// (ou la personne note « J'ai versé »), et toute la famille voit où on en est.
import { api } from "./api.js?v=1797576987";
import { ask, frDate, h, initials, sheet, toast } from "./ui.js?v=1797576987";
import { state, loadMembers } from "./views.js?v=1797576987";

const KIND = {
  goal: { ic: "🎯", name: "Rassembler une somme", hint: "Pour une naissance, un mariage, une maison, un cadeau…" },
  monthly: { ic: "📅", name: "Chacun met de côté chaque mois", hint: "Ex. 100 € par mois pendant un an, pour un voyage." },
  help: { ic: "🙋", name: "Demander de l'aide", hint: "Expliquez votre besoin : la famille peut participer ou vous répondre." },
};
const IDEAS = {
  goal: [["👶", "Naissance de "], ["💍", "Mariage de "], ["🏠", "Construire la maison"], ["🎁", "Cadeau pour "], ["🕋", "Omra / Hajj"], ["🎓", "Études de "]],
  monthly: [["✈️", "Voyage en famille"], ["🏠", "La maison familiale"], ["🐑", "Aïd"], ["🎉", "Fête de famille"], ["🛟", "Caisse de secours"]],
  help: [["🚗", "Réparer la voiture"], ["🏥", "Frais de santé"], ["🏠", "Loyer"], ["📚", "Études"], ["⚰️", "Frais de funérailles"]],
};
const CURS = ["EUR", "AUD", "USD", "GBP", "CAD", "CHF", "MAD", "DZD", "TND", "XOF", "QAR", "AED", "SAR"];

export function money(n, cur = "EUR") {
  try { return new Intl.NumberFormat("fr-FR", { style: "currency", currency: cur, maximumFractionDigits: n % 1 ? 2 : 0 }).format(n); } catch { return `${n} ${cur}`; }
}
const pct = (s) => (s.target ? Math.min(100, Math.round((s.total / s.target) * 100)) : 0);
const M = (id) => state.members.find((m) => m.id === id);
const dot = (id, name) => {
  const m = M(id);
  return h("span", { class: "av sm", style: m?.photo ? `background-image:url("${m.photo}");background-size:cover` : null }, m?.photo ? "" : initials(m || { first_name: name }));
};

function bar(s) {
  const p = pct(s);
  return h("div", { class: "svbar" + (p >= 100 ? " full" : "") }, h("i", { style: `width:${p}%` }));
}

function subtitle(s) {
  if (s.kind === "monthly") return `${money(s.monthly, s.currency)} par mois${s.months ? ` · ${s.months} mois` : ""}${s.month_index ? ` · mois ${s.month_index}` : ""}`;
  if (s.kind === "help") return `Demande de ${s.by_name}`;
  return [s.for_name ? `Pour ${s.for_name}` : "", s.deadline ? `avant le ${frDate(s.deadline)}` : ""].filter(Boolean).join(" · ") || `Créée par ${s.by_name}`;
}

function savingCard(s) {
  const done = s.status !== "open";
  return h("a", { class: `card svcard ${done ? "done" : ""} ${s.kind}`, href: `#/epargne/${s.id}` },
    h("div", { class: "svhead" }, h("span", { class: "svic" }, s.emoji || KIND[s.kind].ic),
      h("div", { class: "svt" }, h("b", {}, s.title), h("small", { class: "muted" }, subtitle(s)), s.kind !== "help" ? h("small", { class: "svscope" }, `👨‍👩‍👧 ${s.scope_label}`) : null),
      done ? h("span", { class: "badge ok" }, s.kind === "help" ? "Reçu" : "Atteint") : s.to_check ? h("span", { class: "badge warn" }, `${s.to_check} à vérifier`) : s.my_due ? h("span", { class: "badge warn" }, `À verser : ${money(s.my_due, s.currency)}`) : null),
    bar(s),
    h("div", { class: "svnums" }, h("b", {}, money(s.total, s.currency)), h("span", { class: "muted" }, s.target ? ` sur ${money(s.target, s.currency)}` : ""),
      h("span", { class: "muted", style: "margin-left:auto" }, s.count ? `${s.count} participant${s.count > 1 ? "s" : ""}` : s.kind === "help" && s.replies ? `${s.replies} réponse${s.replies > 1 ? "s" : ""}` : "")));
}

// ---------------------------------------------------------------- L'épargne dans chaque famille
// Une « famille » : toute la famille (Notre famille, la discussion Famille), un groupe de discussion, ou la famille d'une personne dans l'arbre.
let cache = null;
async function allSavings() {
  if (!cache || Date.now() - cache.at > 20000) cache = { at: Date.now(), p: Promise.all([api.get("/api/savings"), api.get("/api/savings-scopes").catch(() => ({ can_create: false, groups: [] }))]) };
  return cache.p;
}
export function forgetSavings() { cache = null; }
const inFamily = (s, f) => f.scope === "all" ? (s.scope || "all") === "all" : s.scope === f.scope && s.scope_ref === f.ref;
const famHash = (f) => f.scope === "group" ? `#/epargne/groupe/${f.ref}` : f.scope === "branch" ? `#/epargne/branche/${f.ref}` : "#/epargne/famille";
function newIn(f) { sessionStorage.setItem("sv-scope", JSON.stringify(f)); location.hash = "#/epargne/nouvelle"; }

// Le petit bouton « Épargne » d'une famille : le montant, ou « N épargnes · ··· » s'il y en a plusieurs.
export function savingsPill(f, compact = false) {
  const box = h("div", { class: `svpillbox ${compact ? "compact" : ""}` });
  allSavings().then(([list, sc]) => {
    const mine = list.filter((s) => s.status === "open" && s.kind !== "help" && inFamily(s, f));
    if (!mine.length) {
      if (sc.can_create) box.replaceChildren(h("button", { class: "svpill add", onclick: () => newIn(f), "aria-label": "Créer une épargne" }, "💰", compact ? null : h("span", {}, "Créer une épargne")));
      return;
    }
    const cur = mine[0].currency, total = mine.reduce((a, s) => a + (s.currency === cur ? s.total : 0), 0);
    const late = mine.reduce((a, s) => a + (s.my_due || 0), 0);
    box.replaceChildren(h("a", { class: "svpill", href: mine.length === 1 ? `#/epargne/${mine[0].id}` : famHash(f) },
      "💰", compact ? null : h("span", {}, mine.length === 1 ? mine[0].title : `${mine.length} épargnes`), h("b", {}, money(total, cur)),
      late ? h("i", { class: "svdot", title: "À verser ce mois-ci" }) : null, mine.length > 1 ? h("span", { class: "svmore3" }, "···") : null));
  }).catch(() => box.remove());
  return box;
}

// « Mes épargnes » dans Mon profil : toutes celles où je suis, toutes familles confondues.
export async function mySavings() {
  const [list] = await allSavings();
  const open = list.filter((s) => s.status === "open");
  if (!open.length) return null;
  return [h("h2", {}, "Mes épargnes"),
    h("div", { class: "card svpeople" }, open.slice(0, 5).map((s) => h("a", { class: "svrow svlink", href: `#/epargne/${s.id}` },
      h("span", { class: "svic sm" }, s.emoji || KIND[s.kind].ic),
      h("div", { class: "svmv" }, h("b", {}, s.title), h("small", { class: "muted" }, s.kind === "help" ? `Demande de ${s.by_name}` : s.scope_label)),
      h("div", { style: "margin-left:auto;text-align:right" }, h("b", {}, money(s.total, s.currency)),
        s.my_due ? h("small", { class: "svdue" }, `à verser : ${money(s.my_due, s.currency)}`) : s.to_check ? h("small", { class: "svdue" }, `${s.to_check} à vérifier`) : null)))),
    h("a", { class: "linkbtn", href: "#/epargne" }, open.length > 5 ? `Voir les ${open.length} épargnes` : "Toutes mes épargnes")];
}

export async function viewFamilySavings(f) {
  if (!state.members.length) await loadMembers().catch(() => null);
  forgetSavings();
  const [list, sc] = await allSavings();
  const mine = list.filter((s) => inFamily(s, f) && (s.kind !== "help" || f.scope === "all"));
  const g = f.scope === "group" ? (sc.groups || []).find((x) => x.id === f.ref) : null;
  const name = f.scope === "group" ? g?.name || "Groupe" : f.scope === "branch" ? `Famille de ${M(f.ref)?.first_name || "?"}` : "Toute la famille";
  const open = mine.filter((s) => s.status === "open"), done = mine.filter((s) => s.status !== "open");
  return [
    h("div", { class: "svhero" }, h("div", { class: "svpig" }, "💰"), h("div", {}, h("h2", {}, name), h("p", { class: "muted small", style: "margin:2px 0 0" }, open.length ? `${open.length} épargne${open.length > 1 ? "s" : ""} en cours` : "Pas encore d'épargne ici."))),
    sc.can_create ? h("button", { class: "btn", style: "margin-top:12px", onclick: () => newIn(f) }, "+ Nouvelle épargne pour cette famille") : null,
    ...open.map(savingCard),
    done.length ? [h("h2", {}, "Terminées"), ...done.map(savingCard)] : null,
    h("a", { class: "linkbtn", href: "#/epargne", style: "margin-top:12px;display:inline-block" }, "Toutes mes épargnes"),
  ];
}

export async function viewSavings() {
  const [list, sc] = await Promise.all([api.get("/api/savings"), api.get("/api/savings-scopes").catch(() => ({ can_create: false }))]);
  const help = list.filter((s) => s.kind === "help" && s.status === "open");
  const open = list.filter((s) => s.kind !== "help" && s.status === "open");
  const done = list.filter((s) => s.status !== "open");
  const total = open.reduce((a, s) => a + (s.currency === (open[0]?.currency || "EUR") ? s.total : 0), 0);
  return [
    h("div", { class: "svhero" },
      h("div", { class: "svpig" }, "💰"),
      h("div", {}, h("h2", {}, "Mes épargnes"),
        h("p", { class: "muted small", style: "margin:2px 0 0" }, open.length ? `${open.length} en cours · ${money(total, open[0]?.currency)} rassemblés` : "Mettez de l'argent de côté ensemble, pour les beaux projets comme pour les coups durs."))),
    h("div", { class: "acttiles" },
      sc.can_create ? h("button", { class: "acttile", onclick: () => { location.hash = "#/epargne/nouvelle"; } }, h("span", { class: "ai" }, "＋"), h("span", {}, "Nouvelle épargne")) : null,
      h("button", { class: "acttile", onclick: () => { location.hash = "#/epargne/aide"; } }, h("span", { class: "ai" }, "🙋"), h("span", {}, "Demander de l'aide"))),
    help.length ? [h("h2", {}, "🙋 Demandes d'aide"), ...help.map(savingCard)] : null,
    open.length ? [h("h2", {}, "En cours"), ...open.map(savingCard)] : null,
    !list.length ? h("div", { class: "hint" }, h("b", {}, "Comment ça marche ?"), h("br"),
      "1. Un chef de famille crée une épargne pour un projet, pour toute la famille ou une partie.", h("br"),
      "2. Chacun fait son virement sur le compte de l'épargne. MemoDoc le voit arriver grâce aux mails de la banque.", h("br"),
      "3. Toute la famille est prévenue à chaque virement et voit où on en est.") : null,
    !list.length && !sc.can_create ? h("p", { class: "muted small" }, "Seuls les chefs de famille créent les épargnes. Vous pouvez demander de l'aide à tout moment.") : null,
    done.length ? [h("h2", {}, "Terminées"), ...done.map(savingCard)] : null,
    h("p", { class: "muted small", style: "margin-top:18px" }, "🔒 MemoDoc ne touche jamais à votre argent : il garde seulement le compte de qui a mis quoi."),
  ];
}

function moveSheet(s, after, { wordOnly = false } = {}) {
  const amount = h("input", { class: "field", type: "number", inputmode: "decimal", min: "0", step: "0.01", placeholder: "Montant", value: s.kind === "monthly" && s.my_due ? s.my_due : "" });
  const note = h("input", { class: "field", placeholder: wordOnly ? "Votre message" : "Un mot (facultatif) : virement, espèces…", maxlength: 500 });
  const quick = s.kind === "help" && !wordOnly ? h("div", { class: "chips", style: "margin-top:8px" },
    [20, 50, 100, 200].map((v) => h("button", { class: "chip", type: "button", onclick: () => { amount.value = v; } }, money(v, s.currency)))) : null;
  const go = h("button", { class: "btn", onclick: async () => {
    go.disabled = true;
    try {
      const r = await api.post(`/api/savings/${s.id}/moves`, { amount: wordOnly ? 0 : Number(amount.value || 0), note: note.value });
      close(); toast(wordOnly ? "Réponse envoyée" : "Merci ! C'est noté 💚"); celebrate(); after(r);
    } catch (e) { toast(e.message); go.disabled = false; }
  } }, wordOnly ? "Envoyer" : "✓ C'est versé");
  const close = sheet(h("h2", {}, wordOnly ? `Répondre à ${s.by_name}` : s.kind === "help" ? `Aider ${s.by_name}` : "J'ai versé"),
    wordOnly ? null : h("p", { class: "muted small" }, "Faites le virement ou donnez l'argent comme d'habitude, puis notez-le ici pour que la famille le voie."),
    wordOnly ? null : h("div", { class: "svmoney" }, amount, h("span", {}, s.currency)), quick, note, go);
  setTimeout(() => (wordOnly ? note : amount).focus(), 250);
}

async function copy(txt, what) {
  try { await navigator.clipboard.writeText(txt); toast(`${what} copié`); } catch { toast(txt); }
}

function payCard(s) {
  if (!s.pay_link && !s.iban) return null;
  const amt = s.kind === "monthly" && s.my_due ? s.my_due : 0;
  return h("div", { class: "card svpay" },
    h("b", {}, "💳 Comment verser"),
    s.pay_link ? h("a", { class: "btn", href: s.pay_link, target: "_blank", rel: "noopener" },
      /wero/i.test(s.pay_link) ? "Payer avec Wero" : "Ouvrir le lien de paiement", amt ? ` · ${money(amt, s.currency)}` : "") : null,
    s.iban ? h("div", { class: "svrib" },
      h("div", {}, h("small", { class: "muted" }, `Virement${s.holder ? " à " + s.holder : ""}`), h("b", {}, s.iban.replace(/(.{4})/g, "$1 ").trim())),
      h("button", { class: "chip", type: "button", onclick: () => copy(s.iban, "IBAN") }, "Copier")) : null,
    h("div", { class: "svrib" },
      h("div", {}, h("small", { class: "muted" }, "Référence à mettre dans le virement"), h("b", {}, s.my_ref)),
      h("button", { class: "chip", type: "button", onclick: () => copy(s.my_ref, "Référence") }, "Copier")),
    h("p", { class: "muted small", style: "margin:6px 0 0" }, s.mail.connected
      ? "MemoDoc voit votre virement arriver sur le compte et prévient toute la famille. Mettez votre prénom et nom dans le libellé."
      : "Après le virement, appuyez sur « J'ai versé ». La personne qui gère le compte confirme quand l'argent est arrivé."));
}

function payFields(v = {}) {
  const link = h("input", { class: "field", placeholder: "Lien Wero du compte (facultatif)", value: v.pay_link || "", inputmode: "url", autocapitalize: "off" });
  const iban = h("input", { class: "field", placeholder: "IBAN du compte (facultatif)", value: v.iban || "", autocapitalize: "characters", style: "margin-top:8px" });
  const holder = h("input", { class: "field", placeholder: "Au nom de (facultatif)", value: v.holder || "", style: "margin-top:8px" });
  return { els: [link, iban, holder], val: () => ({ pay_link: link.value.trim(), iban: iban.value.trim(), holder: holder.value.trim() }) };
}

function payEditSheet(s, after) {
  const f = payFields(s);
  const go = h("button", { class: "btn", onclick: async () => {
    try { after(await api.patch(`/api/savings/${s.id}`, f.val())); close(); toast("Enregistré"); } catch (e) { toast(e.message); }
  } }, "Enregistrer");
  const close = sheet(h("h2", {}, "Où envoyer l'argent"), h("p", { class: "muted small" }, "L'IBAN du compte de l'épargne, et son lien Wero (dans l'app BoursoBank : Virements → … → Wero → QR code → partager le lien). Seules les personnes de cette épargne les voient."), ...f.els, go);
}

function statementButton(s, after) {
  const file = h("input", { type: "file", accept: ".csv,text/csv,text/comma-separated-values,application/vnd.ms-excel", hidden: true });
  const btn = h("button", { class: "btn sec", onclick: () => file.click() }, "📄 Importer un relevé (CSV)");
  file.onchange = async () => {
    const f = file.files[0]; file.value = "";
    if (!f) return;
    btn.disabled = true; btn.textContent = "Lecture du relevé…";
    try {
      const fd = new FormData(); fd.append("file", f, f.name);
      const r = await api.form(`/api/savings/${s.id}/statement`, fd);
      after(r); importResult(r);
    } catch (e) { toast(e.message); }
    btn.disabled = false; btn.textContent = "📄 Importer un relevé (CSV)";
  };
  return h("div", { class: "svimp" }, btn, file,
    h("details", { class: "muted small" }, h("summary", {}, "Comment exporter le relevé ?"),
      h("ol", {}, h("li", {}, "Dans l'application de la banque, ouvrez le compte de l'épargne."),
        h("li", {}, "Cherchez « Exporter » ou « Relevé », au format CSV (ou Excel)."),
        h("li", {}, "Enregistrez-le dans Fichiers, puis touchez le bouton ci-dessus et choisissez-le.")),
      "MemoDoc reconnaît chaque personne par son prénom ou par sa référence MEMODOC, confirme les versements déclarés, ajoute ceux qui manquent, et ne compte jamais deux fois la même ligne."));
}

function importResult(r) {
  const i = r.import, cur = r.currency;
  const line = (x) => h("div", { class: "svrow" }, h("span", {}, x.name || x.desc), h("b", { style: "margin-left:auto" }, money(x.amount, cur)));
  const nothing = !i.confirmed.length && !i.added.length;
  if (!nothing) celebrate();
  sheet(h("h2", {}, nothing ? "Rien de nouveau" : "Relevé lu ✓"),
    h("p", { class: "muted small" }, `${i.rows} entrée${i.rows > 1 ? "s" : ""} d'argent dans le relevé${i.already ? `, dont ${i.already} déjà comptée${i.already > 1 ? "s" : ""}` : ""}.`),
    i.confirmed.length ? [h("h3", {}, `✓ ${i.confirmed.length} versement${i.confirmed.length > 1 ? "s" : ""} confirmé${i.confirmed.length > 1 ? "s" : ""}`), h("div", { class: "card svpeople" }, i.confirmed.map(line))] : null,
    i.added.length ? [h("h3", {}, `＋ ${i.added.length} versement${i.added.length > 1 ? "s" : ""} ajouté${i.added.length > 1 ? "s" : ""}`), h("div", { class: "card svpeople" }, i.added.map(line))] : null,
    i.unknown.length ? [h("h3", {}, "❔ Pas reconnus"), h("p", { class: "muted small", style: "margin:0" }, "Ces entrées ne correspondent à personne de l'épargne (autre argent reçu, ou nom différent). Rien n'a été compté."),
      h("div", { class: "card svpeople" }, i.unknown.map(line))] : null);
}

function since(at) {
  if (!at) return "";
  const min = Math.round((Date.now() - new Date(at.replace(" ", "T") + "Z").getTime()) / 60000);
  if (min < 2) return "à l'instant";
  if (min < 60) return `il y a ${min} min`;
  if (min < 1440) return `il y a ${Math.round(min / 60)} h`;
  return `le ${frDate(at.slice(0, 10))}`;
}

// La boîte mail qui reçoit les alertes de la banque (gérée par les chefs).
function bankCard(s, after) {
  const m = s.mail;
  if (!m.connected) {
    return h("div", { class: "card svbank" },
      h("b", {}, "📬 Voir les virements arriver tout seuls"),
      h("p", { class: "muted small", style: "margin:4px 0 8px" }, "Reliez la boîte mail qui reçoit les alertes de la banque du compte de l'épargne. À chaque virement, MemoDoc reconnaît la personne et prévient toute la famille."),
      h("button", { class: "btn sec", onclick: () => mailSheet(s, after) }, "Relier la boîte mail"));
  }
  const check = h("button", { class: "chip", onclick: async () => {
    check.disabled = true; check.textContent = "Lecture…";
    try {
      const r = await api.post(`/api/savings/${s.id}/mailbox/check`, {});
      after(r); toast(r.found ? `${r.found} nouveau${r.found > 1 ? "x" : ""} mail${r.found > 1 ? "s" : ""} de la banque` : "Rien de nouveau");
    } catch (e) { toast(e.message); check.disabled = false; check.textContent = "Vérifier maintenant"; }
  } }, "Vérifier maintenant");
  return h("div", { class: "card svbank on" },
    h("div", { class: "svrow" }, h("span", {}, "📬"), h("div", { class: "svmv" }, h("b", {}, m.address), h("small", { class: "muted" },
      m.last_check ? `Lu ${since(m.last_check)}` : "Première lecture dans quelques minutes", m.filter ? ` · seulement « ${m.filter} »` : ""))),
    m.error ? h("p", { class: "svbad small" }, `⚠️ ${m.error}`) : null,
    h("div", { class: "chips", style: "margin:8px 0 0;padding:0;flex-wrap:wrap" }, check,
      h("button", { class: "chip", onclick: () => mailSheet(s, after) }, "Modifier"),
      h("button", { class: "chip", onclick: async () => {
        if (!(await ask("Ne plus lire cette boîte mail ?", "Déconnecter"))) return;
        try { after(await api.del(`/api/savings/${s.id}/mailbox`)); } catch (e) { toast(e.message); }
      } }, "Déconnecter")));
}

function mailSheet(s, after) {
  const address = h("input", { class: "field", type: "email", placeholder: "Adresse qui reçoit les mails de la banque", value: s.mail.address || "", autocapitalize: "off", autocomplete: "off" });
  const pass = h("input", { class: "field", type: "password", placeholder: "Mot de passe d'application", autocomplete: "new-password", style: "margin-top:8px" });
  const filter = h("input", { class: "field", placeholder: "Nom du compte dans les mails (facultatif), ex. Livret A", value: s.mail.filter || "", style: "margin-top:8px" });
  const go = h("button", { class: "btn", onclick: async () => {
    go.disabled = true; go.textContent = "Connexion…";
    try {
      after(await api.put(`/api/savings/${s.id}/mailbox`, { address: address.value.trim(), password: pass.value, filter: filter.value.trim() }));
      close(); toast("Boîte mail reliée ✓"); celebrate();
    } catch (e) { toast(e.message); go.disabled = false; go.textContent = "Relier"; }
  } }, "Relier");
  const close = sheet(h("h2", {}, "📬 Boîte mail de la banque"),
    h("p", { class: "muted small" }, "Ce peut être la boîte de quelqu'un d'autre : celle de la personne à qui appartient le compte. MemoDoc lit seulement les mails de la banque, sans rien envoyer ni effacer."),
    address, pass, filter,
    h("details", { class: "muted small" }, h("summary", {}, "Où trouver le mot de passe d'application ?"),
      h("ol", {}, h("li", {}, "Gmail : compte Google → Sécurité → Validation en deux étapes (à activer) → « Mots de passe des applications »."),
        h("li", {}, "Créez-en un nommé « MemoDoc », puis copiez les 16 lettres ici."),
        h("li", {}, "iCloud, Outlook, Yahoo : même principe, dans les réglages de sécurité du compte.")),
      "Ce n'est pas le vrai mot de passe : on peut le supprimer à tout moment, et il est gardé chiffré."),
    h("details", { class: "muted small" }, h("summary", {}, "Régler les alertes BoursoBank"),
      h("ol", {}, h("li", {}, "Dans l'app Bourso : Profil → Notifications → « Notification sur une opération »."),
        h("li", {}, "Créez deux alertes : une au Crédit, une au Débit, montant supérieur à 0,01 €, canal Email."),
        h("li", {}, "Puis « Reporting des comptes » : choisissez le compte, Quotidienne, Email. MemoDoc affichera le solde du jour."))),
    go);
  setTimeout(() => (s.mail.address ? pass : address).focus(), 250);
}

// Les virements reçus que MemoDoc n'a pas su rattacher à une personne.
function pendingCard(s, after) {
  if (!s.pending?.length) return null;
  return [h("h2", {}, `❔ À vérifier (${s.pending.length})`),
    h("p", { class: "muted small", style: "margin-top:-6px" }, "La banque a annoncé ces virements, mais MemoDoc ne sait pas de qui ils viennent. Touchez la bonne personne : la prochaine fois, MemoDoc la reconnaîtra."),
    ...s.pending.map((x) => h("div", { class: "card svpend" },
      h("div", { class: "svrow" }, h("div", { class: "svmv" }, h("b", {}, x.label || "Virement reçu"), h("small", { class: "muted" }, since(x.at))), h("b", { style: "margin-left:auto" }, money(x.amount, s.currency))),
      h("div", { class: "chips", style: "margin:8px 0 0;padding:0;flex-wrap:wrap" },
        s.members.map((m) => h("button", { class: "chip", onclick: async () => {
          try { after(await api.post(`/api/savings/${s.id}/pending/${x.id}`, { member_id: m.member_id })); toast(`Rattaché à ${m.name}`); } catch (e) { toast(e.message); }
        } }, m.name)),
        h("button", { class: "chip ghost", onclick: async () => {
          try { after(await api.post(`/api/savings/${s.id}/pending/${x.id}`, { ignore: true })); } catch (e) { toast(e.message); }
        } }, "Pas pour l'épargne")))) ];
}

function outSheet(s, after) {
  const amount = h("input", { class: "field", type: "number", inputmode: "decimal", min: "0", step: "0.01", placeholder: "Montant" });
  const note = h("input", { class: "field", placeholder: "Pour quoi ? ex. billets d'avion", maxlength: 300 });
  const go = h("button", { class: "btn", onclick: async () => {
    go.disabled = true;
    try { after(await api.post(`/api/savings/${s.id}/out`, { amount: Number(amount.value || 0), note: note.value })); close(); toast("Dépense notée"); } catch (e) { toast(e.message); go.disabled = false; }
  } }, "Noter la dépense");
  const close = sheet(h("h2", {}, "➖ Dépense"),
    h("p", { class: "muted small" }, s.mail.connected ? "Les sorties d'argent du compte sont comptées toutes seules grâce aux mails de la banque. Notez ici seulement une dépense payée autrement." : "L'argent de l'épargne a servi : notez-le pour que la famille le voie."),
    h("div", { class: "svmoney" }, amount, h("span", {}, s.currency)), note, go);
  setTimeout(() => amount.focus(), 250);
}

function celebrate() {
  const box = h("div", { class: "svconf" });
  for (let i = 0; i < 18; i++) box.append(h("i", { style: `left:${10 + Math.random() * 80}%;animation-delay:${Math.random() * 0.25}s;background:hsl(${Math.random() * 360} 80% 60%)` }));
  document.body.append(box);
  setTimeout(() => box.remove(), 1600);
}

export async function viewSaving(id) {
  if (!state.members.length) await loadMembers().catch(() => null);
  const root = h("div", {});
  const draw = (s) => {
    forgetSavings();
    const p = pct(s);
    const open = s.status === "open";
    const owner = s.is_owner;
    const helpMine = s.kind === "help" && owner;
    root.replaceChildren(h("div", {},
      h("div", { class: `svtop ${s.kind}` },
        h("div", { class: "svring", style: `--p:${p}` }, h("span", {}, s.emoji || KIND[s.kind].ic)),
        h("h2", {}, s.title),
        h("p", { class: "muted", style: "margin:2px 0 8px" }, subtitle(s)),
        h("div", { class: "svbig" }, money(s.total, s.currency), s.target ? h("small", {}, ` / ${money(s.target, s.currency)}`) : null),
        s.bank_balance != null ? h("div", { class: "svbal" }, `🏦 Sur le compte : ${money(s.bank_balance, s.currency)} · ${since(s.bank_balance_at)}`)
          : s.total && s.confirmed < s.total ? h("div", { class: "muted small" }, `dont ${money(s.confirmed, s.currency)} confirmés sur le compte`) : null,
        s.spent ? h("div", { class: "muted small" }, `${money(s.paid_in, s.currency)} versés · ${money(s.spent, s.currency)} dépensés`) : null,
        s.target ? h("div", { class: "muted small" }, p >= 100 ? "Objectif atteint 🎉" : `Il manque ${money(Math.max(0, s.target - s.total), s.currency)} · ${p} %`) : null,
        bar(s)),
      s.note ? h("div", { class: "hint" }, s.note) : null,
      s.kind === "monthly" && open ? h("div", { class: `card svme ${s.my_due ? "due" : "ok"}` },
        s.my_due ? [h("b", {}, `Ce mois-ci, il vous reste ${money(s.my_due, s.currency)} à mettre de côté.`)]
          : h("b", {}, "✓ Vous êtes à jour. Merci !"),
        h("div", { class: "muted small" }, `Vous avez versé ${money(s.mine, s.currency)} en tout.`)) : null,
      open && owner ? pendingCard(s, draw) : null,
      open && !helpMine ? payCard(s) : null,
      open && owner && s.kind !== "help" ? bankCard(s, draw) : null,
      open && owner ? h("button", { class: "linkbtn", onclick: () => payEditSheet(s, draw) }, s.pay_link || s.iban ? "✏️ Modifier où envoyer l'argent" : "💳 Ajouter l'IBAN du compte") : null,
      open && !helpMine ? h("div", { class: "svact" },
        h("button", { class: "btn", onclick: () => moveSheet(s, draw) }, s.kind === "help" ? "💚 Participer" : "💶 J'ai versé"),
        s.kind === "help" ? h("button", { class: "btn ghost", onclick: () => moveSheet(s, draw, { wordOnly: true }) }, "💬 Répondre un mot") : null,
        owner && s.kind !== "help" ? h("button", { class: "btn ghost", onclick: () => outSheet(s, draw) }, "➖ Dépense") : null) : null,
      open && owner ? h("button", { class: "btn sec", onclick: async () => {
        if (!(await ask(s.kind === "help" ? "Vous avez bien reçu l'aide ?" : "Marquer cette épargne comme terminée ?", s.kind === "help" ? "Oui, j'ai reçu" : "Oui, c'est terminé"))) return;
        try { draw(await api.patch(`/api/savings/${s.id}`, { status: "done" })); celebrate(); } catch (e) { toast(e.message); }
      } }, s.kind === "help" ? "✓ J'ai reçu l'aide" : "✓ Objectif atteint, on clôture") : null,
      !open && owner ? h("button", { class: "btn ghost", onclick: async () => { try { draw(await api.patch(`/api/savings/${s.id}`, { status: "open" })); } catch (e) { toast(e.message); } } }, "Rouvrir") : null,
      h("h2", {}, s.kind === "help" ? "La famille" : "Qui a mis combien"),
      h("div", { class: "card svpeople" }, s.members.map((m) => h("div", { class: "svrow" }, dot(m.member_id, m.name), h("span", {}, m.name),
        m.late ? h("span", { class: "badge warn" }, "pas encore ce mois-ci") : null,
        h("b", { style: "margin-left:auto" }, m.paid ? money(m.paid, s.currency) : "—")))),
      s.moves.length ? [h("h2", {}, "Historique"), h("div", { class: "card svpeople" }, s.moves.map((m) => h("div", { class: "svrow" }, dot(m.member_id, m.name),
        m.kind === "out"
          ? h("div", { class: "svmv out" }, h("span", {}, h("b", {}, `− ${money(m.amount, s.currency)}`), m.source === "bank" ? " sortis du compte" : ` dépensés par ${m.name}`),
            m.note ? h("small", {}, m.note) : null, h("small", { class: "muted" }, frDate(m.at.slice(0, 10))))
          : h("div", { class: "svmv" }, h("span", {}, h("b", {}, m.name), m.amount ? ` a versé ${money(m.amount, s.currency)}` : " a répondu"),
            m.note ? h("small", {}, `« ${m.note} »`) : null, h("small", { class: "muted" }, frDate(m.at.slice(0, 10)),
              m.amount ? (m.source === "bank" ? h("span", { class: "svok" }, " · 🏦 vu sur le compte") : m.confirmed ? h("span", { class: "svok" }, " · ✓ arrivé sur le compte") : h("span", {}, " · en attente de confirmation")) : null)),
        owner && m.amount && m.kind !== "out" && m.source !== "bank" ? h("button", { class: `chip ${m.confirmed ? "on" : ""}`, style: "margin-left:auto", onclick: async () => {
          try { draw(await api.post(`/api/savings/${s.id}/moves/${m.id}/confirm`, {})); } catch (e) { toast(e.message); }
        } }, m.confirmed ? "✓ Arrivé" : "Confirmer") : null,
        (m.mine && open && !m.confirmed && !owner) || (owner && m.kind === "out" && m.source !== "bank") ? h("button", { class: "linkbtn", style: "margin-left:auto", "aria-label": "Retirer", onclick: async () => {
          if (!(await ask("Retirer cette ligne ?", "Retirer"))) return;
          try { draw(await api.del(`/api/savings/${s.id}/moves/${m.id}`)); } catch (e) { toast(e.message); }
        } }, "✕") : null)))] : null,
      open && owner && s.kind !== "help" ? h("details", { class: "svmore" }, h("summary", { class: "muted small" }, "Autres options"), statementButton(s, draw)) : null,
      owner ? h("button", { class: "btn danger", onclick: async () => {
        if (!(await ask(`Supprimer « ${s.title} » et tout son historique ?`, "Supprimer"))) return;
        try { await api.del(`/api/savings/${s.id}`); toast("Supprimée"); location.hash = "#/epargne"; } catch (e) { toast(e.message); }
      } }, "Supprimer") : null,
    ));
  };
  draw(await api.get(`/api/savings/${id}`));
  return root;
}

export async function viewNewSaving(kind0 = "") {
  if (!state.members.length) await loadMembers().catch(() => null);
  const me = state.me.member.id;
  let kind = kind0 || "goal";
  const root = h("div", {});
  const sc = await api.get("/api/savings-scopes").catch(() => ({ can_create: false, groups: [] }));
  if (!sc.can_create && kind !== "help") {
    return h("div", { class: "hint" }, h("b", {}, "Seuls les chefs de famille créent les épargnes."), h("br"), "Vous pouvez demander de l'aide à la famille : ",
      h("a", { href: "#/epargne/aide" }, "faire une demande"), ".");
  }
  const pre = JSON.parse(sessionStorage.getItem("sv-scope") || "null") || {};
  sessionStorage.removeItem("sv-scope");
  const v = { emoji: "", people: new Set(), scope: pre.scope || "all", ref: pre.ref ?? null, currency: localStorage.getItem("miff-cur") || "EUR" };
  const heads = state.members.filter((m) => !m.deceased).sort((a, b) => (a.generation ?? 9) - (b.generation ?? 9));
  const accounts = state.members.filter((m) => m.has_account && m.id !== me);
  const draw = () => {
    const pay = payFields();
    const title = h("input", { class: "field", placeholder: kind === "help" ? "Ex. Réparer la voiture" : kind === "monthly" ? "Ex. Voyage en famille" : "Ex. Naissance de Lina", maxlength: 80 });
    const emojiBtn = h("span", { class: "svpick" }, v.emoji || KIND[kind].ic);
    const target = h("input", { class: "field", type: "number", inputmode: "decimal", min: "0", placeholder: "Somme à rassembler" });
    const monthly = h("input", { class: "field", type: "number", inputmode: "decimal", min: "0", placeholder: "Par personne et par mois", value: "100" });
    const months = h("input", { class: "field", type: "number", inputmode: "numeric", min: "1", max: "120", value: "12" });
    const cur = h("select", { class: "field" }, CURS.map((c) => h("option", { value: c, selected: c === v.currency }, c)));
    const deadline = h("input", { class: "field", type: "date" });
    const forM = h("select", { class: "field" }, h("option", { value: "" }, "— Personne en particulier —"),
      state.members.filter((m) => !m.deceased).map((m) => h("option", { value: m.id }, `${m.first_name} ${m.last_name || ""}`.trim())));
    const note = h("textarea", { class: "field", rows: 3, placeholder: kind === "help" ? "Expliquez en quelques mots (la famille verra ce message)" : "Un mot pour la famille (facultatif)", maxlength: 1000 });
    const whoBox = h("div", {});
    const pick = (scope, ref = null) => { v.scope = scope; v.ref = ref; drawWho(); };
    const drawWho = () => whoBox.replaceChildren(h("div", {},
      h("div", { class: "chips", style: "flex-wrap:wrap" },
        h("button", { class: `chip ${v.scope === "all" ? "on" : ""}`, type: "button", onclick: () => pick("all") }, "👨‍👩‍👧 Toute la famille"),
        kind === "help" ? null : (sc.groups || []).map((g) => h("button", { class: `chip ${v.scope === "group" && v.ref === g.id ? "on" : ""}`, type: "button", onclick: () => pick("group", g.id) }, `💬 ${g.name}`)),
        kind === "help" ? null : h("button", { class: `chip ${v.scope === "branch" ? "on" : ""}`, type: "button", onclick: () => pick("branch", v.ref && v.scope === "branch" ? v.ref : me) }, "🌳 La famille de…"),
        h("button", { class: `chip ${v.scope === "people" ? "on" : ""}`, type: "button", onclick: () => pick("people") }, "✋ Choisir")),
      v.scope === "branch" ? h("div", {}, h("select", { class: "field", style: "margin-top:8px", onchange: (e) => { v.ref = Number(e.target.value); } },
        heads.map((m) => h("option", { value: m.id, selected: m.id === v.ref }, `${m.first_name} ${m.last_name || ""}`.trim()))),
        h("p", { class: "muted small", style: "margin:4px 0 0" }, "La personne, son conjoint, ses enfants, petits-enfants et leurs conjoints.")) : null,
      v.scope === "people" ? h("div", { class: "chips", style: "margin-top:8px;flex-wrap:wrap" }, accounts.map((m) =>
        h("button", { class: `chip ${v.people.has(m.id) ? "on" : ""}`, type: "button", onclick: () => { v.people.has(m.id) ? v.people.delete(m.id) : v.people.add(m.id); drawWho(); } }, m.first_name))) : null));
    drawWho();
    const go = h("button", { class: "btn", type: "submit" }, kind === "help" ? "🙋 Envoyer ma demande" : "💰 Créer l'épargne");
    const form = h("form", { onsubmit: async (e) => {
      e.preventDefault();
      if (v.scope === "people" && !v.people.size) return toast("Choisissez au moins une personne.");
      go.disabled = true;
      localStorage.setItem("miff-cur", cur.value);
      try {
        const s = await api.post("/api/savings", { kind, title: title.value, note: note.value, emoji: v.emoji, currency: cur.value,
          target: Number(target.value || 0), monthly: Number(monthly.value || 0), months: Number(months.value || 0), deadline: deadline.value,
          for_member: forM.value ? Number(forM.value) : null, scope: v.scope, scope_ref: v.ref, people: v.scope === "people" ? [...v.people] : [], ...pay.val() });
        forgetSavings(); toast(kind === "help" ? "Demande envoyée à la famille" : "Épargne créée"); celebrate();
        location.hash = `#/epargne/${s.id}`;
      } catch (err) { toast(err.message); go.disabled = false; }
    } },
      kind0 === "help" ? null : h("div", { class: "choices" }, ["goal", "monthly"].map((k) =>
        h("button", { class: `choice ${k === kind ? "on" : ""}`, type: "button", onclick: () => { kind = k; v.emoji = ""; draw(); } },
          h("b", {}, `${KIND[k].ic} ${KIND[k].name}`), h("small", { class: "muted" }, KIND[k].hint)))),
      kind0 === "help" ? h("p", { class: "muted" }, KIND.help.hint) : null,
      h("label", { class: "lbl" }, "Idées"),
      h("div", { class: "chips" }, IDEAS[kind].map(([e, t]) => h("button", { class: "chip", type: "button", onclick: () => {
        v.emoji = e; emojiBtn.textContent = e; title.value = t; title.focus(); title.setSelectionRange(t.length, t.length);
      } }, `${e} ${t.trim()}`))),
      h("label", { class: "lbl" }, kind === "help" ? "Pour quoi ?" : "Nom de l'épargne"),
      h("div", { class: "svtitle" }, emojiBtn, title),
      kind === "monthly" ? [h("label", { class: "lbl" }, "Chacun met de côté, chaque mois"), h("div", { class: "svmoney" }, monthly, cur),
        h("label", { class: "lbl" }, "Pendant combien de mois ?"), months,
        h("label", { class: "lbl" }, "Objectif total (facultatif)"), target]
        : [h("label", { class: "lbl" }, kind === "help" ? "Combien ?" : "Combien faut-il rassembler ?"), h("div", { class: "svmoney" }, target, cur),
          h("label", { class: "lbl" }, kind === "help" ? "Pour quand ? (facultatif)" : "Avant quelle date ? (facultatif)"), deadline],
      kind === "goal" ? [h("label", { class: "lbl" }, "Pour qui ? (facultatif)"), forM] : null,
      h("label", { class: "lbl" }, kind === "help" ? "Qui reçoit ma demande ?" : "Pour quelle famille ?"), whoBox,
      h("label", { class: "lbl" }, "Message"), note,
      h("label", { class: "lbl" }, kind === "help" ? "Où recevoir l'argent ? (facultatif)" : "Où envoyer l'argent ? (facultatif)"),
      h("p", { class: "muted small", style: "margin:0 0 8px" }, kind === "help" ? "Votre IBAN : un virement est gratuit en euros dans la zone SEPA." : "L'IBAN et le lien Wero du compte de l'épargne. Après la création, vous pourrez relier la boîte mail de la banque pour voir les virements arriver tout seuls."),
      ...pay.els.slice(1), pay.els[0],
      go);
    root.replaceChildren(form);
  };
  draw();
  return root;
}
