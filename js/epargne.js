// Épargne familiale : cagnottes, épargne de chaque mois, demandes d'aide.
// MemoDoc ne fait pas circuler l'argent : chacun note ce qu'il a versé, et toute la famille voit où on en est.
import { api } from "./api.js?v=1797563198";
import { ask, frDate, h, initials, sheet, toast } from "./ui.js?v=1797563198";
import { state, loadMembers } from "./views.js?v=1797563198";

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
      h("div", { class: "svt" }, h("b", {}, s.title), h("small", { class: "muted" }, subtitle(s))),
      done ? h("span", { class: "badge ok" }, s.kind === "help" ? "Reçu" : "Atteint") : s.my_due ? h("span", { class: "badge warn" }, `À verser : ${money(s.my_due, s.currency)}`) : null),
    bar(s),
    h("div", { class: "svnums" }, h("b", {}, money(s.total, s.currency)), h("span", { class: "muted" }, s.target ? ` sur ${money(s.target, s.currency)}` : ""),
      h("span", { class: "muted", style: "margin-left:auto" }, s.count ? `${s.count} participant${s.count > 1 ? "s" : ""}` : s.kind === "help" && s.replies ? `${s.replies} réponse${s.replies > 1 ? "s" : ""}` : "")));
}

export async function viewSavings() {
  const list = await api.get("/api/savings");
  const help = list.filter((s) => s.kind === "help" && s.status === "open");
  const open = list.filter((s) => s.kind !== "help" && s.status === "open");
  const done = list.filter((s) => s.status !== "open");
  const total = open.reduce((a, s) => a + (s.currency === (open[0]?.currency || "EUR") ? s.total : 0), 0);
  return [
    h("div", { class: "svhero" },
      h("div", { class: "svpig" }, "🐷"),
      h("div", {}, h("h2", {}, "Épargne familiale"),
        h("p", { class: "muted small", style: "margin:2px 0 0" }, open.length ? `${open.length} en cours · ${money(total, open[0]?.currency)} rassemblés` : "Mettez de l'argent de côté ensemble, pour les beaux projets comme pour les coups durs."))),
    h("div", { class: "acttiles" },
      h("button", { class: "acttile", onclick: () => { location.hash = "#/epargne/nouvelle"; } }, h("span", { class: "ai" }, "＋"), h("span", {}, "Nouvelle épargne")),
      h("button", { class: "acttile", onclick: () => { location.hash = "#/epargne/aide"; } }, h("span", { class: "ai" }, "🙋"), h("span", {}, "Demander de l'aide"))),
    help.length ? [h("h2", {}, "🙋 Demandes d'aide"), ...help.map(savingCard)] : null,
    open.length ? [h("h2", {}, "En cours"), ...open.map(savingCard)] : null,
    !list.length ? h("div", { class: "hint" }, h("b", {}, "Comment ça marche ?"), h("br"),
      "1. Créez une épargne : une somme à rassembler, ou un montant que chacun met de côté chaque mois.", h("br"),
      "2. Chacun fait son virement comme d'habitude, puis appuie sur « J'ai versé ».", h("br"),
      "3. Tout le monde voit où on en est, et MemoDoc rappelle gentiment ceux qui n'ont pas encore versé ce mois-ci.") : null,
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
      /revolut/i.test(s.pay_link) ? "Payer avec Revolut" : "Ouvrir le lien de paiement", amt ? ` · ${money(amt, s.currency)}` : "") : null,
    s.iban ? h("div", { class: "svrib" },
      h("div", {}, h("small", { class: "muted" }, `Virement${s.holder ? " à " + s.holder : ""}`), h("b", {}, s.iban.replace(/(.{4})/g, "$1 ").trim())),
      h("button", { class: "chip", type: "button", onclick: () => copy(s.iban, "IBAN") }, "Copier")) : null,
    h("div", { class: "svrib" },
      h("div", {}, h("small", { class: "muted" }, "Référence à mettre dans le virement"), h("b", {}, s.my_ref)),
      h("button", { class: "chip", type: "button", onclick: () => copy(s.my_ref, "Référence") }, "Copier")),
    h("p", { class: "muted small", style: "margin:6px 0 0" }, "Après le virement, appuyez sur « J'ai versé ». La personne qui gère le compte confirme quand l'argent est arrivé."));
}

function payFields(v = {}) {
  const link = h("input", { class: "field", placeholder: "Lien Revolut, ex. revolut.me/famille (facultatif)", value: v.pay_link || "", inputmode: "url", autocapitalize: "off" });
  const iban = h("input", { class: "field", placeholder: "IBAN du compte (facultatif)", value: v.iban || "", autocapitalize: "characters", style: "margin-top:8px" });
  const holder = h("input", { class: "field", placeholder: "Au nom de (facultatif)", value: v.holder || "", style: "margin-top:8px" });
  return { els: [link, iban, holder], val: () => ({ pay_link: link.value.trim(), iban: iban.value.trim(), holder: holder.value.trim() }) };
}

function payEditSheet(s, after) {
  const f = payFields(s);
  const go = h("button", { class: "btn", onclick: async () => {
    try { after(await api.patch(`/api/savings/${s.id}`, f.val())); close(); toast("Enregistré"); } catch (e) { toast(e.message); }
  } }, "Enregistrer");
  const close = sheet(h("h2", {}, "Où envoyer l'argent"), h("p", { class: "muted small" }, "Un lien Revolut (gratuit entre membres Revolut) et/ou l'IBAN du compte de l'épargne. Seules les personnes de cette épargne les voient."), ...f.els, go);
}

function statementButton(s, after) {
  const file = h("input", { type: "file", accept: ".csv,text/csv,text/comma-separated-values,application/vnd.ms-excel", hidden: true });
  const btn = h("button", { class: "btn sec", onclick: () => file.click() }, "📄 Importer mon relevé Revolut");
  file.onchange = async () => {
    const f = file.files[0]; file.value = "";
    if (!f) return;
    btn.disabled = true; btn.textContent = "Lecture du relevé…";
    try {
      const fd = new FormData(); fd.append("file", f, f.name);
      const r = await api.form(`/api/savings/${s.id}/statement`, fd);
      after(r); importResult(r);
    } catch (e) { toast(e.message); }
    btn.disabled = false; btn.textContent = "📄 Importer mon relevé Revolut";
  };
  return h("div", { class: "svimp" }, btn, file,
    h("details", { class: "muted small" }, h("summary", {}, "Comment exporter le relevé ?"),
      h("ol", {}, h("li", {}, "Dans Revolut, ouvrez le compte (ou la poche) où arrive l'argent."),
        h("li", {}, "Touchez « … » puis « Relevé »."), h("li", {}, "Choisissez le format Excel (CSV) et la période, puis « Partager »."),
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
        s.total && s.confirmed < s.total ? h("div", { class: "muted small" }, `dont ${money(s.confirmed, s.currency)} confirmés sur le compte`) : null,
        s.target ? h("div", { class: "muted small" }, p >= 100 ? "Objectif atteint 🎉" : `Il manque ${money(Math.max(0, s.target - s.total), s.currency)} · ${p} %`) : null,
        bar(s)),
      s.note ? h("div", { class: "hint" }, s.note) : null,
      s.kind === "monthly" && open ? h("div", { class: `card svme ${s.my_due ? "due" : "ok"}` },
        s.my_due ? [h("b", {}, `Ce mois-ci, il vous reste ${money(s.my_due, s.currency)} à mettre de côté.`)]
          : h("b", {}, "✓ Vous êtes à jour. Merci !"),
        h("div", { class: "muted small" }, `Vous avez versé ${money(s.mine, s.currency)} en tout.`)) : null,
      open && !helpMine ? payCard(s) : null,
      open && owner ? statementButton(s, draw) : null,
      open && owner ? h("button", { class: "linkbtn", onclick: () => payEditSheet(s, draw) }, s.pay_link || s.iban ? "✏️ Modifier où envoyer l'argent" : "💳 Ajouter un lien Revolut ou un IBAN") : null,
      open && !helpMine ? h("div", { class: "svact" },
        h("button", { class: "btn", onclick: () => moveSheet(s, draw) }, s.kind === "help" ? "💚 Participer" : "💶 J'ai versé"),
        s.kind === "help" ? h("button", { class: "btn ghost", onclick: () => moveSheet(s, draw, { wordOnly: true }) }, "💬 Répondre un mot") : null) : null,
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
        h("div", { class: "svmv" }, h("span", {}, h("b", {}, m.name), m.amount ? ` a versé ${money(m.amount, s.currency)}` : " a répondu"),
          m.note ? h("small", {}, `« ${m.note} »`) : null, h("small", { class: "muted" }, frDate(m.at.slice(0, 10)),
            m.amount ? (m.confirmed ? h("span", { class: "svok" }, " · ✓ arrivé sur le compte") : h("span", {}, " · en attente de confirmation")) : null)),
        owner && m.amount ? h("button", { class: `chip ${m.confirmed ? "on" : ""}`, style: "margin-left:auto", onclick: async () => {
          try { draw(await api.post(`/api/savings/${s.id}/moves/${m.id}/confirm`, {})); } catch (e) { toast(e.message); }
        } }, m.confirmed ? "✓ Arrivé" : "Confirmer") : null,
        m.mine && open && !m.confirmed && !owner ? h("button", { class: "linkbtn", style: "margin-left:auto", "aria-label": "Retirer", onclick: async () => {
          if (!(await ask("Retirer cette ligne ?", "Retirer"))) return;
          try { draw(await api.del(`/api/savings/${s.id}/moves/${m.id}`)); } catch (e) { toast(e.message); }
        } }, "✕") : null)))] : null,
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
  const v = { emoji: "", people: new Set(), everyone: true, currency: localStorage.getItem("miff-cur") || "EUR" };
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
    const drawWho = () => whoBox.replaceChildren(
      h("div", { class: "chips" },
        h("button", { class: `chip ${v.everyone ? "on" : ""}`, type: "button", onclick: () => { v.everyone = true; drawWho(); } }, "👨‍👩‍👧 Toute la famille"),
        h("button", { class: `chip ${!v.everyone ? "on" : ""}`, type: "button", onclick: () => { v.everyone = false; drawWho(); } }, "Choisir")),
      v.everyone ? null : h("div", { class: "chips", style: "margin-top:8px;flex-wrap:wrap" }, accounts.map((m) =>
        h("button", { class: `chip ${v.people.has(m.id) ? "on" : ""}`, type: "button", onclick: () => { v.people.has(m.id) ? v.people.delete(m.id) : v.people.add(m.id); drawWho(); } }, m.first_name))));
    drawWho();
    const go = h("button", { class: "btn", type: "submit" }, kind === "help" ? "🙋 Envoyer ma demande" : "🐷 Créer l'épargne");
    const form = h("form", { onsubmit: async (e) => {
      e.preventDefault();
      if (!v.everyone && !v.people.size) return toast("Choisissez au moins une personne.");
      go.disabled = true;
      localStorage.setItem("miff-cur", cur.value);
      try {
        const s = await api.post("/api/savings", { kind, title: title.value, note: note.value, emoji: v.emoji, currency: cur.value,
          target: Number(target.value || 0), monthly: Number(monthly.value || 0), months: Number(months.value || 0), deadline: deadline.value,
          for_member: forM.value ? Number(forM.value) : null, people: v.everyone ? [] : [...v.people], ...pay.val() });
        toast(kind === "help" ? "Demande envoyée à la famille" : "Épargne créée"); celebrate();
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
      h("label", { class: "lbl" }, kind === "help" ? "Qui reçoit ma demande ?" : "Qui participe ?"), whoBox,
      h("label", { class: "lbl" }, "Message"), note,
      h("label", { class: "lbl" }, kind === "help" ? "Où recevoir l'argent ? (facultatif)" : "Où envoyer l'argent ? (facultatif)"),
      h("p", { class: "muted small", style: "margin:0 0 8px" }, "Un lien Revolut est gratuit entre membres Revolut. Un virement sur l'IBAN est gratuit en euros dans la zone SEPA."),
      ...pay.els,
      go);
    root.replaceChildren(form);
  };
  draw();
  return root;
}
