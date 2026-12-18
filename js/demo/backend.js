// Version de démonstration : le « serveur » MemoDoc tourne dans le navigateur.
// Les données restent dans ce navigateur (localStorage + IndexedDB). Aucun envoi sur Internet.
import { analyze, norm, TYPE_LABELS } from "./recognize.js?v=1797568691";
import { detectQuad, loadBitmap, processImage } from "./image.js?v=1797568691";
import { makeSeedPages, SEED } from "./seed.js?v=1797568691";

const KEY = "miff-demo-db-v9", SESSION = "miff-demo-user";

const RELATION_GROUPS = {
  parents: "Mes parents", siblings: "Mes frères et sœurs", spouse: "Mon conjoint", children: "Mes enfants",
  grandparents: "Mes grands-parents", grandchildren: "Mes petits-enfants", uncles: "Oncles et tantes",
  cousins: "Mes cousins", nephews: "Mes neveux et nièces",
};

const FOLDERS = [
  ["etat-civil", "État civil", [["actes-naissance", "Actes de naissance", "family"], ["actes-mariage", "Actes de mariage", "family"], ["actes-deces", "Actes de décès", "family"], ["livret-famille", "Livret de famille", "family"]]],
  ["scolarite", "Scolarité", [["primaire", "École primaire", "custom:rel:parents"], ["college", "Collège", "custom:rel:parents"], ["lycee", "Lycée", "custom:rel:parents"], ["superieur", "Études supérieures", "custom:rel:parents"], ["diplomes", "Diplômes", "family"]]],
  ["identite", "Identité", [["cni", "Cartes d'identité", "private"], ["passeports", "Passeports", "private"], ["titres-sejour", "Titres de séjour", "private"]]],
  ["logement", "Logement", [["baux", "Baux", "private"], ["quittances", "Quittances de loyer", "private"], ["factures", "Factures", "private"]]],
  ["sante", "Santé", [["vaccination", "Carnets de vaccination", "private"], ["ordonnances", "Ordonnances", "private"], ["certificats", "Certificats médicaux", "private"], ["secu-mutuelle", "Sécurité sociale et mutuelle", "private"]]],
  ["notaire", "Notaire et succession", [["succession", "Succession", "custom:rel:siblings"], ["propriete", "Actes de propriété", "family"], ["testaments", "Testaments", "private"]]],
  ["argent", "Travail et argent", [["fiches-paie", "Fiches de paie", "private"], ["banque", "Relevés de banque", "private"], ["impots", "Impôts", "private"], ["caf", "CAF et aides", "private"]]],
  ["autres", "Autres", [["divers", "Divers", "private"]]],
];

// ------------------------------------------------------------ Automatisations
const MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
function fillTitle(t, d = new Date()) { return String(t || "").replaceAll("{mois}", MOIS[d.getMonth()]).replaceAll("{Mois}", MOIS[d.getMonth()][0].toUpperCase() + MOIS[d.getMonth()].slice(1)).replaceAll("{annee}", d.getFullYear()).replaceAll("{année}", d.getFullYear()).trim(); }
function autoCheck(b) {
  if (!String(b.name || "").trim()) fail(400, "Donnez un nom à l'automatisation.");
  if (!String(b.from_has || "").trim() && !String(b.words || "").trim()) fail(400, "Indiquez au moins l'expéditeur ou un mot à reconnaître.");
}
function autoClean(b) {
  return { name: String(b.name).trim().slice(0, 80), from_has: String(b.from_has || "").trim(), words: String(b.words || "").trim(), folder_id: b.folder_id || null, person_id: b.person_id || null,
    title: String(b.title || "").trim(), visibility: b.visibility || "private", expect_day: Math.max(0, Math.min(28, Number(b.expect_day) || 0)), active: b.active !== false };
}
function autoPublic(r) { const { user_id, ...o } = r; return { ...o, example_title: fillTitle(r.title) }; }
async function fakeMailDoc(title, from) {
  const c = document.createElement("canvas"); c.width = 900; c.height = 1270; const g = c.getContext("2d");
  g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.fillStyle = "#111";
  g.font = "bold 30px sans-serif"; g.fillText((from || "Expéditeur").toUpperCase(), 70, 110);
  g.font = "bold 46px sans-serif"; g.fillText(title.toUpperCase(), 70, 260);
  g.font = "26px sans-serif";
  ["Document reçu par mail et rangé automatiquement par MemoDoc.", "Exemple de démonstration.", "", `Date : ${new Date().toLocaleDateString("fr-FR")}`].forEach((l, i) => g.fillText(l, 70, 360 + i * 46));
  return await new Promise((ok) => c.toBlob(ok, "image/jpeg", 0.85));
}

// ------------------------------------------------------------ Double sécurité (TOTP, RFC 6238)
const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
function b32enc(bytes) { let bits = "", out = ""; for (const b of bytes) bits += b.toString(2).padStart(8, "0"); for (let i = 0; i + 5 <= bits.length; i += 5) out += B32[parseInt(bits.slice(i, i + 5), 2)]; return out; }
function b32dec(s) { let bits = ""; for (const ch of s.toUpperCase().replace(/=+$/, "")) bits += B32.indexOf(ch).toString(2).padStart(5, "0"); const out = []; for (let i = 0; i + 8 <= bits.length; i += 8) out.push(parseInt(bits.slice(i, i + 8), 2)); return new Uint8Array(out); }
async function totp(secret, t) {
  const key = await crypto.subtle.importKey("raw", b32dec(secret), { name: "HMAC", hash: "SHA-1" }, false, ["sign"]);
  const ctr = new ArrayBuffer(8); new DataView(ctr).setUint32(4, Math.floor(t / 30));
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, ctr)); const o = mac[19] & 15;
  return String(((mac[o] & 127) << 24 | mac[o + 1] << 16 | mac[o + 2] << 8 | mac[o + 3]) % 1e6).padStart(6, "0");
}
async function totpCheck(usr, code) {
  const c = String(code).replace(/[^0-9a-z]/gi, "").toLowerCase(); const now = Date.now() / 1000;
  if (/^\d{6}$/.test(c)) for (const d of [-1, 0, 1]) { const step = Math.floor(now / 30) + d; if ((await totp(usr.twofa.secret, step * 30)) === c && step > usr.twofa.last) { usr.twofa.last = step; save(); return true; } }
  const i = usr.twofa.backup.indexOf(c); if (i >= 0) { usr.twofa.backup.splice(i, 1); save(); return true; }
  return false;
}

// ------------------------------------------------------------ Photos de vérification (démo)
function toDataUrl(f) { return new Promise((ok) => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(f); }); }
function fakeIdCard(r) {
  const c = document.createElement("canvas"); c.width = 640; c.height = 404; const g = c.getContext("2d");
  g.fillStyle = "#dfe9f3"; g.fillRect(0, 0, 640, 404); g.fillStyle = "#2c4a6b"; g.fillRect(0, 0, 640, 60);
  g.fillStyle = "#fff"; g.font = "bold 24px sans-serif"; g.fillText("CARTE D'IDENTITÉ — EXEMPLE", 24, 40);
  g.fillStyle = "#b9c7d6"; g.fillRect(24, 90, 170, 220); g.fillStyle = "#8ea3b8"; g.beginPath(); g.arc(109, 170, 45, 0, 7); g.fill(); g.fillRect(49, 225, 120, 85);
  g.fillStyle = "#1b2a3a"; g.font = "20px sans-serif";
  [["Nom", r.last_name || ""], ["Prénom", r.first_name], ["Né(e) le", r.birth_date || ""], ["N°", "DEMO-000000"]].forEach(([k, v], i) => { g.fillText(`${k} : ${v}`, 220, 120 + i * 44); });
  g.fillStyle = "rgba(200,30,30,.35)"; g.font = "bold 64px sans-serif"; g.save(); g.translate(200, 330); g.rotate(-0.25); g.fillText("DÉMO", 0, 0); g.restore();
  return c.toDataURL("image/jpeg", 0.85);
}
function fakeFace(r) {
  const c = document.createElement("canvas"); c.width = 480; c.height = 360; const g = c.getContext("2d");
  g.fillStyle = "#e9efe9"; g.fillRect(0, 0, 480, 360); g.fillStyle = "#7a5a46"; g.beginPath(); g.arc(240, 150, 80, 0, 7); g.fill();
  g.fillRect(150, 240, 180, 120); g.fillStyle = "#1f2a22"; g.font = "bold 22px sans-serif"; g.textAlign = "center"; g.fillText(`${r.first_name} — photo d'exemple`, 240, 345);
  return c.toDataURL("image/jpeg", 0.85);
}

class HttpError extends Error { constructor(status, msg) { super(msg); this.status = status; } }
const fail = (s, m) => { throw new HttpError(s, m); };

// ------------------------------------------------------------ Stockage
let db = null;
function save() { localStorage.setItem(KEY, JSON.stringify(db)); }
const nextId = (table) => (db[table].reduce((m, r) => Math.max(m, r.id || 0), 0) + 1);

let idbP = null;
function idb() {
  if (!idbP) idbP = new Promise((res, rej) => {
    const r = indexedDB.open("miff-demo", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("files");
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
  return idbP;
}
async function putFile(key, blob) {
  const d = await idb();
  return new Promise((res, rej) => { const t = d.transaction("files", "readwrite"); t.objectStore("files").put(blob, key); t.oncomplete = res; t.onerror = () => rej(t.error); });
}
async function getFile(key) {
  const d = await idb();
  return new Promise((res, rej) => { const r = d.transaction("files").objectStore("files").get(key); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
}
async function clearFiles() {
  const d = await idb();
  return new Promise((res) => { const t = d.transaction("files", "readwrite"); t.objectStore("files").clear(); t.oncomplete = res; });
}

async function init() {
  if (db) return;
  const raw = localStorage.getItem(KEY);
  if (raw) { db = { ...EMPTY_EXTRA(), ...JSON.parse(raw) }; return; }
  await seed();
}

async function seed() {
  await clearFiles();
  db = { members: [], unions: [], users: [], folders: [], user_defaults: [], groups: [], docs: [], invites: [], uploads: {}, ...EMPTY_EXTRA() };
  let fid = 0;
  FOLDERS.forEach(([slug, name, subs], i) => {
    const pid = ++fid;
    db.folders.push({ id: pid, parent_id: null, slug, name, sort: i, default_visibility: "private" });
    subs.forEach(([s, n, v], j) => db.folders.push({ id: ++fid, parent_id: pid, slug: s, name: n, sort: j, default_visibility: v }));
  });
  for (const m of SEED.members) db.members.push({ birth_name: "", birth_place: "", death_date: "", deceased: false, notes: "", father_id: null, mother_id: null, sex: "", birth_date: "", last_name: "", ...m });
  db.unions = SEED.unions.map(([a, b], i) => ({ id: i + 1, a_id: a, b_id: b }));
  db.users = SEED.users.map((u, i) => ({ id: i + 1, default_visibility: "", ...u }));
  const pages = await makeSeedPages();
  let did = 0;
  for (const d of SEED.docs) {
    const id = ++did;
    const folder = db.folders.find((f) => f.slug === d.folder);
    const imgs = pages[d.page];
    for (let i = 0; i < imgs.length; i++) await putFile(`doc-${id}-${i + 1}`, imgs[i]);
    db.docs.push({ id, owner_user_id: d.owner, person_id: d.person, folder_id: folder.id, title: d.title, doc_type: d.type, fields: d.fields || {}, year: d.year || "",
      mime: "image/jpeg", pages: imgs.length, size: imgs.reduce((a, b) => a + b.size, 0), ocr_text: d.text || "", visibility: d.visibility, targets: d.targets || [],
      created_at: d.created });
  }
  const ago = (min) => new Date(Date.now() - min * 60000).toISOString().slice(0, 19).replace("T", " ");
  for (const x of SEED.messages || []) db.messages.push({ id: db.messages.length + 1, chat: x.chat, from_member: x.from, text: x.text, kind: x.kind || "text", member_id: x.member || null, at: ago(x.ago) });
  for (const r of SEED.requests || []) {
    const rid = db.requests.length + 1;
    db.requests.push({ id: rid, doc_id: r.doc, from_member: r.from, reason: r.reason, duration: r.duration, status: "pending", at: ago(r.ago) });
    const d = db.docs.find((x) => x.id === r.doc); const owner = db.users.find((u) => u.id === d.owner_user_id);
    const who = db.members.find((x) => x.id === r.from);
    const dk = dmOf(r.from, owner.member_id);
    db.messages.push({ id: db.messages.length + 1, chat: dk, from_member: r.from, kind: "request", request_id: rid, text: r.reason, at: ago(r.ago) });
    db.notifs.push({ id: db.notifs.length + 1, member_id: owner.member_id, kind: "request", ref: rid, text: `${who.first_name} demande à voir « ${d.title} »`, link: `#/chat/${dk}`, at: ago(r.ago), read: false });
  }
  db.notifs.push({ id: db.notifs.length + 1, member_id: 9, kind: "birth", text: "Naissance : Aya, fille d'Inès et Thomas", link: "#/personne/31", at: ago(3000), read: true });
  save();
  localStorage.setItem(SESSION, "1");
}
const EMPTY_EXTRA = () => ({ messages: [], reads: [], chatgroups: [], requests: [], grants: [], notifs: [] });

// ------------------------------------------------------------ Arbre
class Tree {
  constructor() {
    this.m = new Map(db.members.map((x) => [x.id, x]));
    this.kids = new Map(); this.sp = new Map();
    const add = (map, k, v) => { if (!map.has(k)) map.set(k, new Set()); map.get(k).add(v); };
    for (const x of db.members) for (const p of [x.father_id, x.mother_id]) if (p) add(this.kids, p, x.id);
    for (const u of db.unions) { add(this.sp, u.a_id, u.b_id); add(this.sp, u.b_id, u.a_id); }
    for (const x of db.members) if (x.father_id && x.mother_id) { add(this.sp, x.father_id, x.mother_id); add(this.sp, x.mother_id, x.father_id); }
  }
  parents(i) { const x = this.m.get(i); return new Set(x ? [x.father_id, x.mother_id].filter(Boolean) : []); }
  children(i) { return new Set(this.kids.get(i) || []); }
  spouses(i) { return new Set(this.sp.get(i) || []); }
  siblings(i) { const s = new Set(); for (const p of this.parents(i)) for (const k of this.kids.get(p) || []) s.add(k); s.delete(i); return s; }
  grandparents(i) { const s = new Set(); for (const p of this.parents(i)) for (const g of this.parents(p)) s.add(g); return s; }
  grandchildren(i) { const s = new Set(); for (const c of this.children(i)) for (const g of this.children(c)) s.add(g); return s; }
  uncles(i) { const s = new Set(); const ps = this.parents(i); for (const p of ps) for (const x of this.siblings(p)) { s.add(x); for (const y of this.spouses(x)) s.add(y); } for (const p of ps) s.delete(p); return s; }
  cousins(i) { const s = new Set(); for (const p of this.parents(i)) for (const x of this.siblings(p)) for (const c of this.children(x)) s.add(c); s.delete(i); for (const x of this.siblings(i)) s.delete(x); return s; }
  nephews(i) { const s = new Set(); for (const x of this.siblings(i)) for (const c of this.children(x)) s.add(c); return s; }
  group(k, i) { const f = { parents: "parents", siblings: "siblings", spouse: "spouses", children: "children", grandparents: "grandparents", grandchildren: "grandchildren", uncles: "uncles", cousins: "cousins", nephews: "nephews" }[k]; return f ? this[f](i) : new Set(); }
  generations() {
    // De proche en proche : enfant = une génération en dessous, conjoint = même génération.
    const desc = (i, seen) => { if (seen.has(i)) return 0; seen.add(i); let n = 1; for (const k of this.children(i)) n += desc(k, seen); return n; };
    const order = [...this.m.keys()].sort((a, b) => desc(b, new Set()) - desc(a, new Set()) || a - b);
    const gen = new Map();
    const sorted = (set) => [...set].sort((a, b) => a - b);
    for (const start of order) {
      if (gen.has(start)) continue;
      const comp = new Map([[start, 0]]), q = [start];
      while (q.length) {
        const x = q.shift();
        for (const k of sorted(this.children(x))) if (!comp.has(k)) { comp.set(k, comp.get(x) + 1); q.push(k); }
        for (const p of sorted(this.parents(x))) if (!comp.has(p)) { comp.set(p, comp.get(x) - 1); q.push(p); }
        for (const sp of sorted(this.spouses(x))) if (!comp.has(sp)) { comp.set(sp, comp.get(x)); q.push(sp); }
      }
      const mn = Math.min(...comp.values());
      for (const [k, v] of comp) gen.set(k, v - mn);
    }
    return gen;
  }
  relation(me, o) {
    if (me === o) return "Moi";
    const f = this.m.get(o)?.sex === "F";
    for (const [fn, fem, masc] of [["parents", "Mère", "Père"], ["siblings", "Sœur", "Frère"], ["spouses", "Conjointe", "Conjoint"], ["children", "Fille", "Fils"],
      ["grandparents", "Grand-mère", "Grand-père"], ["grandchildren", "Petite-fille", "Petit-fils"], ["uncles", "Tante", "Oncle"], ["nephews", "Nièce", "Neveu"], ["cousins", "Cousine", "Cousin"]]) {
      if (this[fn](me).has(o)) return f ? fem : masc;
    }
    // Belle-famille : conjoint d'un frère ou d'une sœur, frère ou sœur du conjoint, parents du conjoint.
    for (const x of this.siblings(me)) if (this.spouses(x).has(o)) return f ? "Belle-sœur" : "Beau-frère";
    for (const sp of this.spouses(me)) { if (this.siblings(sp).has(o)) return f ? "Belle-sœur" : "Beau-frère"; if (this.parents(sp).has(o)) return f ? "Belle-mère" : "Beau-père"; }
    for (const k of this.children(me)) if (this.spouses(k).has(o)) return f ? "Belle-fille" : "Gendre";
    return "";
  }
}
function genLabel(g, my) {
  return { [-3]: "Arrière-grands-parents", [-2]: "Grands-parents", [-1]: "Parents", 0: "Ma génération", 1: "Enfants", 2: "Petits-enfants" }[g - my] || `Génération ${g + 1}`;
}

// ------------------------------------------------------------ Droits
function allowed(ownerMember, targets, tree) {
  const out = new Set();
  for (const t of targets) {
    const [k, v] = t.split(":");
    if (k === "rel") tree.group(v, ownerMember).forEach((x) => out.add(x));
    else if (k === "mem") out.add(Number(v));
    else if (k === "grp") (db.groups.find((g) => g.id === Number(v))?.member_ids || []).forEach((x) => out.add(x));
  }
  return out;
}
const nowS = () => new Date().toISOString().slice(0, 19).replace("T", " ");
function isMinor(m) { if (!m?.birth_date) return false; const b = new Date(m.birth_date); const t = new Date(); t.setFullYear(t.getFullYear() - 18); return b > t; }
function grantFor(user, d) { const n = nowS(); return db.grants.find((g) => g.doc_id === d.id && g.member_id === user.member_id && (!g.until || g.until > n)); }
// Enfant trop jeune pour un compte : sa fiche et ses papiers sont pour la génération de celui qui l'a créé et celle de ses parents.
function isChild(m) { return !!m?.child && !db.users.some((u) => u.member_id === m.id); }
function caresFor(user, m, tree) {
  if (!isChild(m)) return false;
  if (user.is_admin) return true;
  const gens = tree.generations(), g = gens.get(m.id) || 0;
  const base = m.guardian_id ? (gens.get(m.guardian_id) ?? g - 1) : g - 1;
  const mine = gens.get(user.member_id);
  return mine === base || mine === base - 1 || tree.parents(m.id).has(user.member_id) || tree.siblings(m.id).has(user.member_id) || m.guardian_id === user.member_id;
}
function canView(user, d, tree) {
  if (d.owner_user_id === user.id) return true;
  if (d.review) return false;
  if (d.person_id && d.person_id === user.member_id) return true;
  const p = d.person_id ? tree.m.get(d.person_id) : null;
  if (p && p.deceased) return true;
  if (p && caresFor(user, p, tree)) return true;
  if (d.person_id && tree.parents(d.person_id).has(user.member_id) && isMinor(tree.m.get(d.person_id))) return true;
  if (grantFor(user, d)) return true;
  if (d.visibility === "family") return true;
  if (d.visibility === "custom") {
    const owner = db.users.find((u) => u.id === d.owner_user_id);
    return allowed(owner?.member_id, d.targets, tree).has(user.member_id);
  }
  return false;
}

const INFO_FIELDS = ["birth_date", "birth_place", "city", "job", "phone", "email", "notes"];
const privOf = (m) => (m.private_fields ?? ["phone", "email"]).filter((f) => INFO_FIELDS.includes(f));
function seesAll(user, m, tree, accs) {
  if (user.is_admin || m.id === user.member_id || m.deceased) return true;
  if (isChild(m)) return caresFor(user, m, tree);
  return !accs.has(m.id);
}
function memberPublic(m, tree, me, gens, accs, viewer) {
  const d = { phone: "", email: "", city: "", job: "", ...m, private_fields: privOf(m), spouses: [...tree.spouses(m.id)].sort((a, b) => a - b), generation: gens.get(m.id) || 0, relation: tree.relation(me, m.id), has_account: accs.has(m.id) };
  d.child = isChild(m);
  if (viewer && !seesAll(viewer, m, tree, accs)) {
    if (d.child) d.private_fields = INFO_FIELDS.filter((f) => m[f]);
    d.hidden_count = d.private_fields.filter((f) => m[f]).length;
    for (const f of d.private_fields) d[f] = "";
    d.private_fields = [];
  }
  return d;
}
// Date d'expiration lue dans les champs (« 03/02/2031 » -> « 2031-02-03 »).
function expiresOn(d) {
  const m = (d.fields?.expiration?.value || "").match(/(\d{1,2})\s*[/.-]\s*(\d{1,2})\s*[/.-]\s*(\d{4})/);
  return m ? `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}` : "";
}
const leafIds = (ids) => [...new Set((ids || []).map(Number))].filter((i) => db.folders.some((f) => f.id === i)).slice(0, 20);
const inFolder = (d, folder) => { const set = new Set([folder, ...db.folders.filter((f) => f.parent_id === folder).map((f) => f.id)]); return [d.folder_id, ...(d.extra || [])].some((i) => set.has(i)); };
// Recherche souple (comme le serveur) : sans accents, chaque mot doit se retrouver, petites fautes permises.
function nearWord(a, b, maxd) {
  if (Math.abs(a.length - b.length) > maxd) return false;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i]; let best = i;
    for (let j = 1; j <= b.length; j++) { cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] !== b[j - 1])); best = Math.min(best, cur[j]); }
    if (best > maxd) return false; prev = cur;
  }
  return prev[b.length] <= maxd;
}
function matches(query, text) {
  const terms = norm(query).match(/[a-z0-9]+/g) || [];
  const hay = norm(text); let words = null;
  for (const t of terms) {
    if (hay.includes(t)) continue;
    if (t.length < 4) return false;
    words ||= hay.match(/[a-z0-9]+/g) || [];
    const maxd = t.length < 7 ? 1 : 2;
    if (!words.some((w) => w.length >= t.length - maxd && nearWord(t, w.slice(0, t.length + maxd), maxd))) return false;
  }
  return true;
}
function docHay(d) {
  const f = db.folders.find((x) => x.id === d.folder_id) || {};
  const parent = db.folders.find((x) => x.id === f.parent_id);
  const p = db.members.find((x) => x.id === d.person_id);
  const extra = (d.extra || []).map((i) => db.folders.find((x) => x.id === i)?.name || "");
  return [d.title, (d.keywords || []).join(" "), f.name, parent?.name, ...extra, p ? `${p.first_name} ${p.last_name}` : "", TYPE_LABELS[d.doc_type] || "", d.ocr_text, JSON.stringify(d.fields), d.year].join(" ");
}

function cleanKw(ws) {
  const out = [];
  for (const w of ws || []) for (const part of String(w).split(",")) { const t = part.trim().slice(0, 40); if (t && !out.some((o) => o.toLowerCase() === t.toLowerCase())) out.push(t); }
  return out.slice(0, 20);
}
function docPublic(d, user) {
  const f = db.folders.find((x) => x.id === d.folder_id) || {};
  const parent = db.folders.find((x) => x.id === f.parent_id);
  const p = db.members.find((x) => x.id === d.person_id);
  const owner = db.users.find((u) => u.id === d.owner_user_id);
  const om = db.members.find((x) => x.id === owner?.member_id);
  return { ...d, ocr_text: undefined, doc_type_label: TYPE_LABELS[d.doc_type] || "Document", folder_name: f.name || "", parent_folder_name: parent?.name || "",
    person_name: p ? `${p.first_name} ${p.last_name}`.trim() : "", mine: d.owner_user_id === user.id, owner_name: om?.first_name || "", expires_on: expiresOn(d),
    extra_folders: (d.extra || []).map((i) => db.folders.find((f) => f.id === i)).filter(Boolean).map((f) => ({ id: f.id, name: f.name })), keywords: d.keywords || [] };
}

function lockedPublic(d, user) {
  const base = docPublic(d, user);
  const label = base.doc_type_label || "Document";
  const mine = db.requests.filter((r) => r.doc_id === d.id && r.from_member === user.member_id).sort((a, b) => b.id - a.id)[0];
  return { id: d.id, locked: true, title: `${label}${d.year ? " " + d.year : ""}`, doc_type_label: label, folder_id: d.folder_id, folder_name: base.folder_name, parent_folder_name: base.parent_folder_name,
    person_id: d.person_id, person_name: base.person_name, year: d.year, owner_name: base.owner_name, visibility: d.visibility, targets: [], created_at: d.created_at, pages: 0, mine: false,
    request: mine ? { status: mine.status, at: mine.at, answer: mine.answer || "" } : null };
}
function parseVis(v) { v = v || "private"; if (v.startsWith("custom:")) return ["custom", v.slice(7).split(",").filter(Boolean)]; return [["private", "family"].includes(v) ? v : "private", []]; }
const fmtVis = (vis, t) => (vis === "custom" ? "custom:" + t.join(",") : vis);
const cleanTargets = (ts) => (ts || []).filter((t) => { const [k, v] = t.split(":"); return (k === "rel" && RELATION_GROUPS[v]) || (["mem", "grp"].includes(k) && /^\d+$/.test(v)); });
function defaultVis(user, folder) {
  const row = db.user_defaults.find((r) => r.user_id === user.id && r.folder_id === folder.id);
  const [visibility, targets] = parseVis(row ? row.visibility : user.default_visibility || folder.default_visibility);
  return { visibility, targets };
}
function cleanFields(fields) {
  const out = {};
  for (const [k, v] of Object.entries(fields || {})) { const val = typeof v === "object" ? v.value : v; if (val && String(val).trim()) out[k] = { label: v.label || k, value: String(val).slice(0, 200) }; }
  return out;
}

// ------------------------------------------------------------ OCR (Tesseract dans le navigateur)
let workerP = null;
async function ocr(blob) {
  try {
    if (!workerP) {
      workerP = (async () => {
        const base = (p) => new URL(p, document.baseURI).href;
        if (!window.Tesseract) await new Promise((res, rej) => { const s = document.createElement("script"); s.src = base("vendor/tesseract/tesseract.min.js"); s.onload = res; s.onerror = rej; document.head.append(s); });
        // Les données de langue sont livrées dans un script : le « worker » les sert lui-même.
        const fra = (await import(base("vendor/tesseract/lang/fra-traineddata.js"))).default;
        const code = `const B=${JSON.stringify(fra)};const of=self.fetch.bind(self);` +
          `self.fetch=(u,o)=>String(u).endsWith("fra.traineddata")?Promise.resolve(new Response(Uint8Array.from(atob(B),c=>c.charCodeAt(0)))):of(u,o);` +
          `importScripts(${JSON.stringify(base("vendor/tesseract/worker.min.js"))});`;
        const workerPath = URL.createObjectURL(new Blob([code], { type: "text/javascript" }));
        return window.Tesseract.createWorker("fra", 1, { workerPath, corePath: base("vendor/tesseract/"), langPath: base("vendor/tesseract/lang"), gzip: false, cacheMethod: "none", workerBlobURL: false });
      })();
    }
    const w = await workerP;
    const r = await w.recognize(blob);
    return r.data.text || "";
  } catch (e) { console.warn("OCR indisponible", e); workerP = null; return ""; }
}

async function toJpeg(blob, max = 2400) {
  const bmp = await loadBitmap(blob);
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas"); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
  return new Promise((r) => c.toBlob(r, "image/jpeg", 0.85));
}


// ------------------------------------------------------------ Chat, demandes, notifications
function frShort(s) { const d = new Date(String(s).length === 10 ? s + "T12:00:00" : String(s).replace(" ", "T") + "Z"); return isNaN(d) ? s : d.toLocaleDateString("fr-FR", { day: "numeric", month: "long" }); }
function notify(memberId, kind, text, link, ref = null) {
  if (!db.users.some((u) => u.member_id === memberId)) return;
  db.notifs.push({ id: nextId("notifs"), member_id: memberId, kind, text, link, ref, at: nowS(), read: false });
}
function requestPublic(r, tree) {
  const d = db.docs.find((x) => x.id === r.doc_id);
  return { id: r.id, doc_id: r.doc_id, doc_title: d?.title || "Document", from_member: r.from_member, from_name: tree.m.get(r.from_member)?.first_name || "?",
    reason: r.reason, duration: r.duration, status: r.status, answer: r.answer || "", until: r.until || null, at: r.at };
}
const pairKey = (a, b) => [a || 0, b || 0].join("-");
// Une seule discussion de groupe : toute la famille. Le reste, ce sont des conversations à deux.
function autoChats() {
  return [{ key: "fam", name: "Toute la famille", kind: "family", members: new Set(db.members.map((x) => x.id)) }];
}
const dmOf = (a, b) => `dm:${Math.min(a, b)}-${Math.max(a, b)}`;
function postSystem(chat, from, kind, extra) {
  db.messages.push({ id: nextId("messages"), chat, from_member: from, kind, text: "", at: nowS(), ...extra });
}
function chatInfo(key, user, tree) {
  const mid = user.member_id;
  let c = autoChats().find((x) => x.key === key);
  if (!c && key.startsWith("dm:")) {
    const [a, b] = key.slice(3).split("-").map(Number);
    if ((a === mid || b === mid) && tree.m.has(a) && tree.m.has(b) && a < b) { const o = a === mid ? b : a; c = { key, name: tree.m.get(o).first_name, kind: "dm", other: o, members: new Set([a, b]) }; }
  }
  if (!c && key.startsWith("grp:")) {
    const g = db.chatgroups.find((x) => x.id === Number(key.slice(4)));
    if (g && g.member_ids.includes(mid)) c = { key, name: g.name, kind: "group", members: new Set(g.member_ids) };
  }
  return c || null;
}
function chatList(user, tree) {
  const mid = user.member_id;
  const list = autoChats();
  const keys = new Set(list.map((c) => c.key));
  for (const x of db.messages) if (!keys.has(x.chat) && (x.chat.startsWith("dm:") || x.chat.startsWith("grp:"))) { const c = chatInfo(x.chat, user, tree); if (c) { list.push(c); keys.add(c.key); } }
  for (const g of db.chatgroups) if (g.member_ids.includes(mid) && !keys.has(`grp:${g.id}`)) { list.push(chatInfo(`grp:${g.id}`, user, tree)); keys.add(`grp:${g.id}`); }
  return list.map((c) => {
    const msgs = db.messages.filter((x) => x.chat === c.key);
    const last = msgs.reduce((a, x) => (!a || x.id > a.id ? x : a), null);
    const rd = db.reads.find((r) => r.member_id === mid && r.chat === c.key)?.last || 0;
    const unread = msgs.filter((x) => x.id > rd && x.from_member !== mid).length;
    const who = last ? tree.m.get(last.from_member)?.first_name : "";
    const preview = last ? (last.kind === "request" ? "🔑 Demande d'accès à un document" : last.kind === "answer" ? "🔑 Réponse à la demande" : last.kind === "birth" ? `👶 Naissance de ${tree.m.get(last.member_id)?.first_name || ""}` : last.doc_id ? "📄 Document partagé" : last.has_image && !last.text ? "📷 Photo" : last.text) : "";
    return { key: c.key, name: c.name, kind: c.kind, other: c.other || null, member_count: c.members.size, member_names: [...c.members].map((i) => tree.m.get(i)?.first_name).filter(Boolean).slice(0, 8),
      last_at: last?.at || "", last_text: last ? (last.from_member === mid ? "Vous : " : who + " : ") + preview : "", unread };
  }).sort((a, b) => (b.last_at || "").localeCompare(a.last_at || "") || (a.kind === "auto" ? -1 : 1));
}
function messagePublic(x, user, tree) {
  const out = { id: x.id, from_member: x.from_member, from_name: tree.m.get(x.from_member)?.first_name || "?", mine: x.from_member === user.member_id, text: x.text, kind: x.kind, has_image: !!x.has_image, at: x.at,
    edited: !!x.edited, deleted: !!x.deleted, pinned: !!x.pinned_at, reactions: [] };
  for (const [mid, e] of Object.entries(x.reacts || {})) {
    let r = out.reactions.find((y) => y.emoji === e);
    if (!r) out.reactions.push(r = { emoji: e, count: 0, mine: false, names: [] });
    r.count++; r.mine = r.mine || Number(mid) === user.member_id; r.names.push(tree.m.get(Number(mid))?.first_name || "?");
  }
  if (x.deleted) { out.text = ""; out.has_image = false; return out; }
  if (x.reply_to) { const r = db.messages.find((y) => y.id === x.reply_to); if (r) out.reply = { id: r.id, from_name: tree.m.get(r.from_member)?.first_name || "?", mine: r.from_member === user.member_id, text: r.deleted ? "Message supprimé" : (r.text.slice(0, 140) || (r.has_image ? "📷 Photo" : "📄 Document")) }; }
  if (x.kind === "birth") { const b = tree.m.get(x.member_id); if (b) out.baby = { id: b.id, first_name: b.first_name, birth_date: b.birth_date, sex: b.sex, parents: [...tree.parents(b.id)].map((i) => tree.m.get(i)?.first_name) }; }
  if (x.kind === "request" || x.kind === "answer") {
    const r = db.requests.find((y) => y.id === x.request_id);
    if (r) { out.request = requestPublic(r, tree); out.request.can_answer = r.status === "pending" && db.docs.find((d) => d.id === r.doc_id)?.owner_user_id === user.id; }
    return out;
  }
  if (x.doc_id) { const d = db.docs.find((y) => y.id === x.doc_id); if (d) out.doc = canView(user, d, tree) ? { id: d.id, title: d.title, locked: false } : d.hidden ? null : { id: d.id, title: lockedPublic(d, user).title, locked: true }; }
  return out;
}

// ------------------------------------------------------------ Routes
function me() {
  const id = Number(localStorage.getItem(SESSION));
  const u = db.users.find((x) => x.id === id);
  if (!u) fail(401, "Non connecté");
  return u;
}

export async function handle(method, url, body) {
  await init();
  const u = new URL(url, location.origin);
  const path = decodeURIComponent(u.pathname), q = u.searchParams;
  let m;
  const R = (re) => (m = path.match(re));

  if (path === "/api/setup") return { needs_setup: false };
  if (path === "/api/health") return { ok: true, version: "démo", ocr: true };
  if (path === "/api/login" && method === "POST") {
    const usr = db.users.find((x) => x.username.toLowerCase() === (body.username || "").trim().toLowerCase());
    const jr = (db.join?.requests || []).find((r) => ["pending", "info"].includes(r.status) && r.username === (body.username || "").trim() && r.password === body.password);
    if (!usr && jr) fail(403, jr.status === "info" ? "Un chef de famille vous pose une question avant d'accepter votre demande." : "Votre demande pour rejoindre la famille attend l'accord d'un chef de famille.");
    if (!usr || usr.password !== body.password) fail(401, "Identifiant ou mot de passe incorrect.");
    if (usr.first_code) {
      if (!String(body.code || "").trim()) fail(428, "Première connexion : tapez le code de sécurité à 6 chiffres que vous a donné votre chef de famille.");
      if (String(body.code).trim() !== usr.first_code) fail(401, "Code de sécurité incorrect. Demandez-le à votre chef de famille.");
      usr.first_code = ""; save();
    }
    if (usr.twofa?.enabled) {
      if (!String(body.code || "").trim()) fail(428, "Tapez le code à 6 chiffres de votre appli d'authentification.");
      if (!(await totpCheck(usr, body.code))) fail(401, "Code incorrect.");
    }
    localStorage.setItem(SESSION, String(usr.id)); return { ok: true };
  }
  // ---------------------------------------------------------- Mot de passe oublié (démo : aucun mail n'est envoyé)
  if (path === "/api/password-forgot" && method === "GET") return { by_mail: (db.auth?.provider || "local") === "supabase" };
  if (path === "/api/password-forgot") {
    if ((db.auth?.provider || "local") !== "supabase") fail(400, "Demandez au chef de famille de vous débloquer (Réglages › Comptes). Dans la démo, le mot de passe est demo1234.");
    return { ok: true };
  }
  // ---------------------------------------------------------- Rejoindre la famille avec le code (démo)
  const JOIN_REL = { child: "Enfant de", parent: "Parent de", spouse: "Époux / épouse de", sibling: "Frère / sœur de" };
  db.join ||= { code: "SAID-K7P2QX", enabled: true, requests: [{ id: 1, first_name: "Samir", last_name: "Mze", sex: "M", birth_date: "1991-03-14", relation: "sibling", rel_member_id: 32,
    note: "Je suis le grand frère de Nadia (exemple inventé pour la démo).", username: "samir", password: "demo1234", status: "pending", created_at: new Date().toISOString().slice(0, 19) }] };
  if (R(/^\/api\/join\/([\w-]+)$/)) {
    if (!db.join.enabled || m[1].toUpperCase() !== db.join.code) fail(404, "Ce code famille n'existe pas ou n'est plus valable. Demandez-le à un chef de famille.");
    if (method === "GET") return { family: "Said", members: db.members.filter((x) => !x.deceased).map((x) => ({ id: x.id, first_name: x.first_name, last_name: x.last_name })).sort((a, b) => a.first_name.localeCompare(b.first_name)) };
    const fd = body; body = Object.fromEntries([...fd.entries()].filter(([, v]) => typeof v === "string")); body.rel_member_id = Number(body.rel_member_id);
    if (!JOIN_REL[body.relation]) fail(400, "Choisissez votre lien avec la famille.");
    if (!body.rel_member_id) fail(400, "Choisissez la personne à qui vous êtes lié.");
    const idf = fd.get("id_photo"), facef = fd.get("face_photo");
    if (!idf?.size || !facef?.size) fail(400, "Ajoutez une photo de votre pièce d'identité et une photo de votre visage.");
    if (!/^[A-Za-z0-9._-]{3,32}$/.test((body.username || "").trim())) fail(400, "Identifiant : 3 à 32 lettres, chiffres, points ou tirets, sans espace.");
    if (db.users.some((x) => x.username.toLowerCase() === body.username.trim().toLowerCase()) || db.join.requests.some((r) => r.status === "pending" && r.username === body.username.trim())) fail(400, "Cet identifiant est déjà pris.");
    if ((body.password || "").length < 8) fail(400, "Mot de passe : 8 caractères minimum.");
    const id = db.join.requests.reduce((a, r) => Math.max(a, r.id), 0) + 1;
    db.join.requests.push({ id, ...body, username: body.username.trim(), status: "pending", question: "", answer: "", created_at: new Date().toISOString().slice(0, 19),
      photos: { id: await toDataUrl(idf), face: await toDataUrl(facef) } });
    const rel = db.members.find((x) => x.id === body.rel_member_id);
    for (const a of db.users.filter((x) => x.is_admin)) notify(a.member_id, "join", `${body.first_name} ${body.last_name || ""} demande à rejoindre la famille (${JOIN_REL[body.relation].toLowerCase()} ${rel?.first_name}).`, "#/notifications");
    save(); return { ok: true, id };
  }
  if (path === "/api/join-status" || path === "/api/join-reply") {
    const get = (k) => (body instanceof FormData ? body.get(k) : body[k]) || "";
    const r = (db.join?.requests || []).find((x) => ["pending", "info"].includes(x.status) && x.username === String(get("username")).trim() && x.password === get("password"));
    if (path === "/api/join-status") { if (!r) fail(404, "Aucune demande en cours avec cet identifiant."); return { status: r.status, question: r.question, first_name: r.first_name }; }
    if (!r || r.status !== "info") fail(404, "Aucune question en attente pour cette demande.");
    const idf = body.get("id_photo"), facef = body.get("face_photo");
    if (!get("answer") && !idf && !facef) fail(400, "Écrivez une réponse ou ajoutez une photo.");
    r.photos ||= {}; if (idf?.size) r.photos.id = await toDataUrl(idf); if (facef?.size) r.photos.face = await toDataUrl(facef);
    r.status = "pending"; r.answer = String(get("answer")).trim();
    for (const a of db.users.filter((x) => x.is_admin)) notify(a.member_id, "join", `${r.first_name} a répondu à votre question pour rejoindre la famille.`, "#/notifications");
    save(); return { ok: true };
  }
  if (path === "/api/logout") { localStorage.removeItem(SESSION); return { ok: true }; }
  if (path === "/api/demo/reset") { localStorage.removeItem(KEY); db = null; await seed(); return { ok: true }; }
  if (R(/^\/api\/invites\/([\w-]+)$/) && method === "GET") {
    const inv = db.invites.find((i) => i.token === m[1]); if (!inv) fail(404, "Invitation expirée ou inconnue.");
    const p = db.members.find((x) => x.id === inv.member_id); return { first_name: p.first_name, last_name: p.last_name };
  }
  if (R(/^\/api\/invites\/([\w-]+)\/accept$/)) {
    const inv = db.invites.find((i) => i.token === m[1]); if (!inv) fail(404, "Invitation expirée ou inconnue.");
    if (!/^[A-Za-z0-9._-]{3,32}$/.test((body.username || "").trim())) fail(400, "Identifiant : 3 à 32 lettres, chiffres, points ou tirets, sans espace.");
    if (db.users.some((x) => x.username.toLowerCase() === body.username.trim().toLowerCase())) fail(400, "Cet identifiant est déjà pris.");
    if ((body.password || "").length < 8) fail(400, "Mot de passe : 8 caractères minimum.");
    const id = nextId("users");
    db.users.push({ id, member_id: inv.member_id, username: body.username.trim(), password: body.password, is_admin: false, default_visibility: "" });
    db.invites = db.invites.filter((i) => i !== inv); save();
    localStorage.setItem(SESSION, String(id)); return { ok: true };
  }

  const user = me();
  const tree = new Tree();
  const accs = new Set(db.users.map((x) => x.member_id));

  if (path === "/api/demo/switch") { const t = db.users.find((x) => x.id === body.user_id); if (t) localStorage.setItem(SESSION, String(t.id)); return { ok: true }; }
  if (path === "/api/demo/users") return db.users.map((x) => ({ id: x.id, username: x.username, first_name: db.members.find((mm) => mm.id === x.member_id)?.first_name, is_me: x.id === user.id }));

  if (path === "/api/me") {
    const gens = tree.generations();
    const mem = db.members.find((x) => x.id === user.member_id);
    return { user_id: user.id, username: user.username, is_admin: !!user.is_admin, member: memberPublic(mem, tree, user.member_id, gens, accs),
      default_visibility: user.default_visibility, relation_groups: RELATION_GROUPS, ocr: true, demo: true };
  }
  if (path === "/api/me/contact") {
    const mem = db.members.find((x) => x.id === user.member_id);
    if (method === "GET") return { email: user.email || mem.email || "", phone: mem.phone || "" };
    const e = (body.email || "").trim().toLowerCase(), ph = (body.phone || "").trim();
    if (!e && !ph) fail(400, "Indiquez votre adresse e-mail ou votre numéro de téléphone (au moins l'un des deux).");
    if (e && !/^[^@\s]+@([^@\s.]+\.)+[a-z]{2,}$/.test(e)) fail(400, "Cette adresse e-mail n'est pas correcte (ex. prenom@gmail.com).");
    if (ph && ph.replace(/\D/g, "").length < 8) fail(400, "Ce numéro de téléphone n'est pas complet (ex. +61 412 345 678).");
    if (e) user.email = e; if (ph) mem.phone = ph; save(); return { ok: true, email: e, phone: ph };
  }
  if (path === "/api/me/password") {
    if (user.password !== body.old) fail(400, "Ancien mot de passe incorrect.");
    user.password = body.new; save(); return { ok: true };
  }
  if (path === "/api/invites" && method === "POST") {
    if (!user.is_admin) fail(403, "Réservé à l'administrateur");
    if (accs.has(body.member_id)) fail(400, "Cette personne a déjà un compte.");
    const token = Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2);
    db.invites = db.invites.filter((i) => i.member_id !== body.member_id);
    db.invites.push({ token, member_id: body.member_id }); save(); return { token };
  }
  if (path.startsWith("/api/join-") || R(/^\/api\/accounts\/\d+\/admin$/)) {
    if (!user.is_admin) fail(403, "Réservé à l'administrateur");
    if (path === "/api/join-code" && method === "GET") return { code: db.join.enabled ? db.join.code : "", enabled: db.join.enabled };
    if (path === "/api/join-code" && method === "PUT") {
      db.join.enabled = body.enabled !== false;
      if (body.regenerate) db.join.code = "SAID-" + Array.from({ length: 6 }, () => "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"[Math.floor(Math.random() * 32)]).join("");
      save(); return { code: db.join.enabled ? db.join.code : "", enabled: db.join.enabled };
    }
    if (R(/^\/api\/join-requests\/(\d+)\/photo\/(id|face)$/)) {
      const r = db.join.requests.find((x) => x.id === Number(m[1]) && ["pending", "info"].includes(x.status)); if (!r) fail(404, "Photo introuvable");
      r.photos ||= {};
      if (!r.photos[m[2]]) { r.photos[m[2]] = m[2] === "id" ? fakeIdCard(r) : fakeFace(r); save(); }
      return await (await fetch(r.photos[m[2]])).blob();
    }
    if (R(/^\/api\/join-requests\/(\d+)\/ask$/)) {
      const r = db.join.requests.find((x) => x.id === Number(m[1]) && ["pending", "info"].includes(x.status)); if (!r) fail(404, "Demande introuvable ou déjà traitée");
      if (!String(body.question || "").trim()) fail(400, "Écrivez votre question.");
      r.status = "info"; r.question = `${db.members.find((x) => x.id === user.member_id)?.first_name} : ${body.question.trim()}`; r.answer = ""; save(); return { ok: true };
    }
    if (path === "/api/join-requests") return db.join.requests.filter((r) => ["pending", "info"].includes(r.status)).map((r) => {
      const rel = db.members.find((x) => x.id === r.rel_member_id);
      const maybe = db.members.filter((x) => !accs.has(x.id) && x.first_name.toLowerCase() === r.first_name.trim().toLowerCase()).map((x) => ({ id: x.id, name: `${x.first_name} ${x.last_name || ""}`.trim() }));
      return { ...r, password: undefined, photos: ["id", "face"], relation_label: JOIN_REL[r.relation], rel_name: rel ? `${rel.first_name} ${rel.last_name || ""}`.trim() : "?", maybe };
    });
    if (R(/^\/api\/join-requests\/(\d+)\/(accept|refuse)$/)) {
      const r = db.join.requests.find((x) => x.id === Number(m[1]) && ["pending", "info"].includes(x.status)); if (!r) fail(404, "Demande introuvable ou déjà traitée");
      if (m[2] === "refuse") { r.status = "refused"; delete r.photos; save(); return { ok: true }; }
      delete r.photos; // photos de vérification effacées après la décision
      let mid = body?.member_id;
      if (!mid) {
        const rel = db.members.find((x) => x.id === r.rel_member_id);
        const extra = {};
        if (r.relation === "child") { const sp = [...tree.spouses(rel.id)]; const other = sp.length === 1 ? sp[0] : null; Object.assign(extra, rel.sex === "F" ? { mother_id: rel.id, father_id: other } : { father_id: rel.id, mother_id: other }); }
        if (r.relation === "sibling") Object.assign(extra, { father_id: rel.father_id, mother_id: rel.mother_id });
        if (r.relation === "spouse") extra.spouse_of = rel.id;
        if (r.relation === "parent") extra.parent_of = rel.id;
        mid = (await handle("POST", "/api/members", { first_name: r.first_name, last_name: r.last_name || "", sex: r.sex || "", birth_date: r.birth_date || "", ...extra })).id;
      }
      const uid = nextId("users");
      db.users.push({ id: uid, member_id: mid, username: r.username, password: r.password, is_admin: false, default_visibility: "" });
      r.status = "accepted"; notify(mid, "join", "Bienvenue dans la famille ! Votre demande a été acceptée.", `#/personne/${mid}`);
      save(); return { ok: true, member_id: mid, user_id: uid };
    }
    if (R(/^\/api\/accounts\/(\d+)\/admin$/)) {
      const t = db.users.find((x) => x.id === Number(m[1])); if (!t) fail(404, "Compte introuvable");
      if (!body.is_admin && t.is_admin && db.users.filter((x) => x.is_admin).length <= 1) fail(400, "Il faut garder au moins un chef de famille.");
      if (body.is_admin && !t.is_admin) notify(t.member_id, "join", "Vous êtes maintenant chef de famille : vous pouvez inviter et accepter les nouveaux membres.", "#/reglages");
      t.is_admin = !!body.is_admin; save(); return { ok: true };
    }
  }
  if (path === "/api/2fa") return { enabled: !!user.twofa?.enabled, backup_left: user.twofa?.enabled ? user.twofa.backup.length : 0 };
  if (path === "/api/2fa/setup") {
    if (user.twofa?.enabled) fail(400, "La double sécurité est déjà activée.");
    const bytes = crypto.getRandomValues(new Uint8Array(20)); const secret = b32enc(bytes);
    user.twofa = { secret, enabled: false, backup: [], last: 0 }; save();
    return { secret: secret.match(/.{1,4}/g).join(" "), uri: `otpauth://totp/MemoDoc:${user.username}?secret=${secret}&issuer=MemoDoc&digits=6&period=30` };
  }
  if (path === "/api/2fa/enable") {
    if (!user.twofa || user.twofa.enabled) fail(400, "Recommencez l'activation.");
    const now = Date.now() / 1000; const c = String(body.code || "").replace(/\D/g, "");
    let ok = false; for (const d of [-1, 0, 1]) if ((await totp(user.twofa.secret, now + d * 30)) === c) ok = true;
    if (!ok) fail(400, "Code incorrect. Vérifiez l'heure du téléphone et tapez le code affiché maintenant.");
    const codes = Array.from({ length: 10 }, () => [0, 1].map(() => Math.random().toString(16).slice(2, 6)).join("-"));
    Object.assign(user.twofa, { enabled: true, backup: codes.map((x) => x.replace("-", "")), last: Math.floor(now / 30) }); save();
    return { ok: true, backup_codes: codes };
  }
  if (path === "/api/2fa/disable") { if (body.password !== user.password) fail(400, "Mot de passe incorrect."); delete user.twofa; save(); return { ok: true }; }
  if (R(/^\/api\/accounts\/(\d+)\/2fa-reset$/)) {
    if (!user.is_admin) fail(403, "Réservé à l'administrateur");
    if (Number(m[1]) === user.id) fail(400, "Demandez à un autre chef de famille.");
    const t = db.users.find((x) => x.id === Number(m[1])); if (t) { delete t.twofa; notify(t.member_id, "join", "La double sécurité de votre compte a été retirée par un chef de famille. Réactivez-la dans Réglages.", "#/reglages"); }
    save(); return { ok: true };
  }
  if (path === "/api/accounts") return db.users.map((x) => { const mm = db.members.find((y) => y.id === x.member_id); return { id: x.id, username: x.username, is_admin: x.is_admin, member_id: x.member_id, has_2fa: x.twofa?.enabled ? 1 : 0, first_name: mm.first_name, last_name: mm.last_name }; });
  if (R(/^\/api\/accounts\/(\d+)\/reset$/)) { const t = db.users.find((x) => x.id === Number(m[1])); const pw = Math.random().toString(36).slice(2, 10); t.password = pw; save(); return { temporary_password: pw }; }

  // Arbre
  if (path === "/api/members" && method === "GET") { const gens = tree.generations(); return db.members.map((x) => memberPublic(x, tree, user.member_id, gens, accs, user)); }
  if (path === "/api/members" && method === "POST") {
    if (!(body.first_name || "").trim()) fail(400, "Le prénom est obligatoire.");
    let { father_id = null, mother_id = null } = body;
    if (body.sibling_of) { const s = tree.m.get(body.sibling_of); father_id = s.father_id; mother_id = s.mother_id; }
    if (body.parent_of) {
      const c = tree.m.get(body.parent_of); const col = body.sex === "F" ? "mother_id" : "father_id";
      if (c[col]) fail(400, `Cette personne a déjà un${body.sex === "F" ? "e mère" : " père"} dans l'arbre.`);
    }
    const id = nextId("members");
    db.members.push({ id, first_name: body.first_name.trim(), last_name: (body.last_name || "").trim(), birth_name: body.birth_name || "", sex: body.sex || "", birth_date: body.birth_date || "",
      birth_place: body.birth_place || "", death_date: body.death_date || "", deceased: !!(body.deceased || body.death_date), notes: body.notes || "", father_id, mother_id,
      phone: (body.phone || "").trim(), email: (body.email || "").trim(), city: (body.city || "").trim(), job: (body.job || "").trim(), private_fields: body.private_fields || ["phone", "email"],
      child: !!body.child && !body.deceased, guardian_id: body.child ? user.member_id : null });
    if (body.spouse_of) db.unions.push({ id: nextId("unions"), a_id: body.spouse_of, b_id: id });
    if (body.parent_of) {
      const c = db.members.find((x) => x.id === body.parent_of); const col = body.sex === "F" ? "mother_id" : "father_id";
      c[col] = id; const other = c[col === "mother_id" ? "father_id" : "mother_id"];
      if (other) db.unions.push({ id: nextId("unions"), a_id: other, b_id: id });
    }
    save(); return { id };
  }
  // ---------------------------------------------------------- Épargne familiale (comme le serveur)
  if (path.startsWith("/api/savings")) {
    const me = user.member_id;
    const name = (id) => db.members.find((x) => x.id === id)?.first_name || "?";
    const admin = !!user.is_admin;
    if (!db.savings || !db.savings_v2) {
      const others = [...accs].filter((x) => x !== me);
      const ym = new Date().toISOString().slice(0, 7);
      const ago = (h) => new Date(Date.now() - h * 3600e3).toISOString().slice(0, 19).replace("T", " ");
      db.savings_v2 = true;
      db.savings = [
        { id: 1, kind: "monthly", title: "Voyage en famille", note: "Chacun met 100 € de côté. Dans un an, on part tous ensemble !", emoji: "✈️", currency: "EUR", target: 0, monthly: 100, months: 12, start_month: ym, deadline: "", for_member: null, created_by: me, status: "open", created_at: nowS(), people: [], scope: "all", scope_ref: null,
          pay_link: "", iban: "FR7630006000011234567890189", holder: "Famille (démo)", mail: { address: "famille.demo@gmail.com", filter: "", last_check: ago(0.05), error: "" }, bank_balance: 185, bank_balance_at: ago(9),
          pending: [{ id: 1, label: "VIR SEPA M K SAIDI", amount: 100, at: ago(2) }] },
        { id: 2, kind: "goal", title: "Naissance du bébé", note: "Pour la poussette, le lit et les premiers mois.", emoji: "👶", currency: "EUR", target: 800, monthly: 0, months: 0, start_month: "", deadline: "", for_member: others[0] || null, created_by: others[1] || me, status: "open", created_at: nowS(), people: [], scope: "branch", scope_ref: others[0] || me, pending: [] },
        { id: 3, kind: "help", title: "Réparer la voiture", note: "Le garage m'a annoncé 450 €. Si quelqu'un peut aider un peu, merci beaucoup.", emoji: "🚗", currency: "EUR", target: 450, monthly: 0, months: 0, start_month: "", deadline: "", for_member: others[0] || me, created_by: others[0] || me, status: "open", created_at: nowS(), people: [], scope: "all", pending: [] },
      ];
      db.savings_moves = [
        { id: 1, saving_id: 1, member_id: others[0] || me, amount: 100, note: "Virement reçu", at: ago(30), confirmed: true, source: "bank", kind: "in" },
        { id: 2, saving_id: 1, member_id: me, amount: 100, note: "Virement reçu", at: ago(20), confirmed: true, source: "bank", kind: "in" },
        { id: 3, saving_id: 1, member_id: me, amount: 15, note: "Frais de réservation", at: ago(10), confirmed: true, source: "bank", kind: "out" },
        { id: 4, saving_id: 2, member_id: others[1] || me, amount: 200, note: "", at: nowS(), kind: "in" },
        { id: 5, saving_id: 2, member_id: others[2] || me, amount: 150, note: "espèces", at: nowS(), kind: "in" },
        { id: 6, saving_id: 3, member_id: others[1] || me, amount: 100, note: "Courage !", at: nowS(), kind: "in" },
      ];
    }
    const grp = (s) => db.chatgroups.find((g) => g.id === s.scope_ref);
    const label = (s) => s.scope === "group" ? grp(s)?.name || "Groupe" : s.scope === "branch" ? `Famille de ${name(s.scope_ref)}` : s.scope === "people" ? "Personnes choisies" : "Toute la famille";
    const aud = (s) => new Set([...(s.scope === "group" ? (grp(s)?.member_ids || []).filter((x) => accs.has(x)) : s.people.length ? s.people : accs), s.created_by]);
    const manage = (s) => s.created_by === me || (admin && s.kind !== "help");
    const out = (s, full) => {
      const mv = db.savings_moves.filter((x) => x.saving_id === s.id).sort((a, b) => b.id - a.id);
      const ins = mv.filter((x) => x.kind !== "out"), outs = mv.filter((x) => x.kind === "out");
      const by = {}; for (const x of ins) by[x.member_id] = (by[x.member_id] || 0) + x.amount;
      const paid_in = ins.reduce((a, x) => a + x.amount, 0), spent = outs.reduce((a, x) => a + x.amount, 0);
      let target = s.target;
      if (s.kind === "monthly" && !target && s.months) target = s.monthly * s.months * Math.max(1, s.people.length || accs.size);
      let el = 0;
      if (s.kind === "monthly" && s.start_month) { const [y, m] = s.start_month.split("-").map(Number); const t = new Date(); el = Math.max(0, Math.min((t.getFullYear() - y) * 12 + t.getMonth() + 1 - m + 1, s.months || 999)); }
      const due = s.monthly * el, can = manage(s), mail = s.mail || {};
      const o = { ...s, target, total: paid_in - spent, paid_in, spent, mine: by[me] || 0, is_owner: can, is_creator: s.created_by === me, by_name: name(s.created_by),
        for_name: s.for_member ? name(s.for_member) : "", count: new Set(ins.filter((x) => x.amount > 0).map((x) => x.member_id)).size, replies: ins.length,
        scope: s.scope || "all", scope_label: label(s), pay_link: s.pay_link || "", iban: s.iban || "", holder: s.holder || "",
        my_ref: `MEMODOC ${s.id} ${name(me).normalize("NFD").replace(/[^A-Za-z0-9]/g, "").toUpperCase().slice(0, 10)}`,
        confirmed: ins.filter((x) => x.confirmed).reduce((a, x) => a + x.amount, 0), bank_balance: s.bank_balance ?? null, bank_balance_at: s.bank_balance_at || "",
        mail: { connected: !!mail.address, address: can ? mail.address || "" : "", filter: can ? mail.filter || "" : "", last_check: mail.last_check || "", error: can ? mail.error || "" : "" },
        to_check: can ? (s.pending || []).length : 0, month_index: el, my_due: s.kind === "monthly" ? Math.max(0, due - (by[me] || 0)) : 0 };
      delete o.people;
      if (full) {
        let ppl = s.people.length ? s.people : [...accs].sort((a, b) => a - b);
        if (s.kind === "help") ppl = ppl.filter((x) => x !== s.created_by);
        o.moves = mv.map((x) => ({ id: x.id, member_id: x.member_id, name: name(x.member_id), amount: x.amount, kind: x.kind || "in", source: x.source || "member", note: x.note, at: x.at, mine: x.member_id === me, confirmed: !!x.confirmed }));
        o.members = ppl.map((x) => ({ member_id: x, name: name(x), paid: by[x] || 0, late: s.kind === "monthly" && (by[x] || 0) < due }));
        o.pending = can ? s.pending || [] : [];
      } else delete o.pending;
      return o;
    };
    const get = (id) => { const s = db.savings.find((x) => x.id === id); if (!s || !aud(s).has(me)) fail(404, "Épargne introuvable."); return s; };
    const mng = (id) => { const s = get(id); if (!manage(s)) fail(403, "Seuls les chefs de famille (ou la personne qui l'a créée) peuvent faire ça."); return s; };
    const move = (o) => { db.savings_moves.push({ id: nextId("savings_moves"), at: nowS(), kind: "in", source: "member", confirmed: false, note: "", ...o }); };
    if (path === "/api/savings-scopes") return { can_create: admin, groups: (db.chatgroups || []).filter((g) => (g.member_ids || []).includes(me)).map((g) => ({ id: g.id, name: g.name })) };
    if (path === "/api/savings" && method === "GET") { save(); return db.savings.filter((s) => aud(s).has(me)).sort((a, b) => (a.status === "open" ? 0 : 1) - (b.status === "open" ? 0 : 1) || b.id - a.id).map((s) => out(s)); }
    if (path === "/api/savings" && method === "POST") {
      const kind = ["goal", "monthly", "help"].includes(body.kind) ? body.kind : "goal";
      if (kind !== "help" && !admin) fail(403, "Seuls les chefs de famille créent les épargnes. Vous pouvez demander de l'aide.");
      if (!String(body.title || "").trim()) fail(400, "Donnez un nom.");
      if (kind === "monthly" && !(body.monthly > 0)) fail(400, "Indiquez combien chacun met de côté chaque mois.");
      if (kind !== "monthly" && !(body.target > 0)) fail(400, kind === "help" ? "Indiquez la somme dont vous avez besoin." : "Indiquez la somme à rassembler.");
      const ym = new Date().toISOString().slice(0, 7);
      const scope = ["all", "group", "branch", "people"].includes(body.scope) ? body.scope : "all";
      const people = scope === "people" ? [...new Set([...(body.people || []), me])] : [];
      if (scope === "people" && people.length < 2) fail(400, "Choisissez au moins une personne.");
      const s = { id: nextId("savings"), kind, title: body.title.trim(), note: (body.note || "").trim(), emoji: body.emoji || "", currency: body.currency || "EUR", target: body.target || 0,
        monthly: body.monthly || 0, months: kind === "monthly" ? body.months || 0 : 0, start_month: kind === "monthly" ? ym : "", deadline: body.deadline || "",
        for_member: body.for_member || (kind === "help" ? me : null), created_by: me, scope, scope_ref: body.scope_ref || null, pay_link: body.pay_link ? (body.pay_link.startsWith("http") ? body.pay_link : "https://" + body.pay_link) : "",
        iban: (body.iban || "").replace(/\s/g, "").toUpperCase(), holder: body.holder || "", status: "open", created_at: nowS(), people, pending: [] };
      db.savings.push(s);
      for (const x of aud(s)) if (x !== me) notify(x, "saving", kind === "help" ? `${name(me)} demande de l'aide : « ${s.title} »` : `${name(me)} a créé une épargne : « ${s.title} »`, `#/epargne/${s.id}`);
      save(); return out(s, true);
    }
    if (R(/^\/api\/savings\/(\d+)\/mailbox\/check$/)) { const s = mng(Number(m[1])); s.mail.last_check = nowS(); save(); return { ...out(s, true), found: 0 }; }
    if (R(/^\/api\/savings\/(\d+)\/mailbox$/)) {
      const s = mng(Number(m[1]));
      if (method === "DELETE") { s.mail = {}; save(); return out(s, true); }
      if (!String(body.address || "").includes("@")) fail(400, "Adresse e-mail incorrecte.");
      if (!body.password) fail(400, "Entrez le mot de passe d'application.");
      s.mail = { address: body.address, filter: body.filter || "", last_check: "", error: "" }; save(); return out(s, true);
    }
    if (R(/^\/api\/savings\/(\d+)\/pending\/(\d+)$/)) {
      const s = mng(Number(m[1])); const p = (s.pending || []).find((x) => x.id === Number(m[2])); if (!p) fail(404, "Introuvable.");
      s.pending = s.pending.filter((x) => x !== p);
      if (!body.ignore) {
        move({ saving_id: s.id, member_id: body.member_id, amount: p.amount, note: "Virement reçu", confirmed: true, source: "bank" });
        for (const x of aud(s)) notify(x, "saving", `💶 ${name(body.member_id)} a versé ${p.amount} € pour « ${s.title} »`, `#/epargne/${s.id}`);
      }
      save(); return out(s, true);
    }
    if (R(/^\/api\/savings\/(\d+)\/out$/)) {
      const s = mng(Number(m[1])); const amount = Number(body.amount || 0); if (!(amount > 0)) fail(400, "Indiquez le montant.");
      move({ saving_id: s.id, member_id: me, amount, note: (body.note || "").trim(), kind: "out", confirmed: true });
      for (const x of aud(s)) if (x !== me) notify(x, "saving", `Dépense de ${amount} € sur « ${s.title} »`, `#/epargne/${s.id}`);
      save(); return out(s, true);
    }
    if (R(/^\/api\/savings\/(\d+)\/statement$/)) {
      const s = mng(Number(m[1]));
      const text = (await body.get("file").text()).replace(/^\uFEFF/, "");
      const lines = text.split(/\r?\n/).filter(Boolean); const d = lines[0].split(";").length > lines[0].split(",").length ? ";" : ",";
      const plain = (t) => (t || "").toLowerCase().normalize("NFD").replace(/[^a-z0-9 ]/g, "");
      const head = lines[0].split(d).map(plain);
      const ci = (...n) => head.findIndex((h) => n.some((x) => h.startsWith(x)));
      const ca = ci("amount", "montant"), cd = ci("description", "libelle"), cs = ci("state", "etat");
      if (ca < 0 || cd < 0) fail(400, "Ce fichier ne ressemble pas à un relevé bancaire (il manque les colonnes Montant et Libellé). Exportez-le en CSV.");
      s.bank ||= [];
      const ppl = (s.people.length ? s.people : [...accs]).filter((x) => s.kind !== "help" || x !== s.created_by);
      const imp = { rows: 0, confirmed: [], added: [], unknown: [], already: 0 };
      for (const ln of lines.slice(1)) {
        const r = ln.split(d); const amt = Number((r[ca] || "").replace(/\s/g, "").replace(",", "."));
        if (!(amt > 0)) continue; if (cs >= 0 && !["completed", "termine", ""].includes(plain(r[cs]))) continue;
        imp.rows++; if (s.bank.includes(ln)) { imp.already++; continue; }
        const words = plain(r[cd]).split(" ");
        const hit = ppl.map((x) => [x, words.indexOf(plain(name(x)))]).filter(([, i]) => i >= 0).sort((a, b) => a[1] - b[1])[0];
        if (!hit) { imp.unknown.push({ desc: r[cd], amount: amt }); continue; }
        const mid = hit[0]; const p0 = db.savings_moves.find((x) => x.saving_id === s.id && x.member_id === mid && !x.confirmed && x.amount === amt);
        if (p0) { p0.confirmed = true; imp.confirmed.push({ name: name(mid), amount: amt }); }
        else { move({ saving_id: s.id, member_id: mid, amount: amt, note: "Relevé bancaire", confirmed: true, source: "statement" }); imp.added.push({ name: name(mid), amount: amt }); }
        s.bank.push(ln);
      }
      save(); return { ...out(s, true), import: imp };
    }
    if (R(/^\/api\/savings\/(\d+)\/moves\/(\d+)\/confirm$/)) {
      const s = mng(Number(m[1]));
      const x = db.savings_moves.find((y) => y.id === Number(m[2]) && y.saving_id === s.id); if (!x) fail(404, "Versement introuvable.");
      x.confirmed = !x.confirmed; save(); return out(s, true);
    }
    if (R(/^\/api\/savings\/(\d+)\/moves\/(\d+)$/) && method === "DELETE") {
      const s = get(Number(m[1])); const x = db.savings_moves.find((y) => y.id === Number(m[2]) && y.saving_id === s.id);
      if (!x || (x.member_id !== me && !manage(s))) fail(404, "Ligne introuvable.");
      if (x.confirmed && !manage(s)) fail(400, "Ce versement a déjà été confirmé : demandez à la personne qui gère l'épargne.");
      db.savings_moves = db.savings_moves.filter((y) => y !== x); save(); return out(s, true);
    }
    if (R(/^\/api\/savings\/(\d+)\/moves$/)) {
      const s = get(Number(m[1]));
      if (s.status !== "open") fail(400, "Cette épargne est terminée.");
      const amount = Number(body.amount || 0);
      if (!(amount > 0) && !String(body.note || "").trim()) fail(400, "Indiquez une somme ou écrivez un mot.");
      move({ saving_id: s.id, member_id: me, amount, note: (body.note || "").trim() });
      if (s.created_by !== me) notify(s.created_by, "saving", amount ? `${name(me)} dit avoir versé ${amount} € pour « ${s.title} »` : `${name(me)} a répondu à votre demande`, `#/epargne/${s.id}`);
      save(); return out(s, true);
    }
    if (R(/^\/api\/savings\/(\d+)$/)) {
      const s = get(Number(m[1]));
      if (method === "GET") return out(s, true);
      if (!manage(s)) fail(403, "Seuls les chefs de famille (ou la personne qui l'a créée) peuvent faire ça.");
      if (method === "DELETE") { db.savings = db.savings.filter((x) => x !== s); save(); return { ok: true }; }
      if (body.iban !== undefined && body.iban !== null) body.iban = body.iban.replace(/\s/g, "").toUpperCase();
      if (body.pay_link && !body.pay_link.startsWith("http")) body.pay_link = "https://" + body.pay_link;
      for (const k of ["title", "note", "target", "deadline", "status", "pay_link", "iban", "holder"]) if (body[k] !== undefined && body[k] !== null) s[k] = body[k];
      save(); return out(s, true);
    }
  }
  // ---------------------------------------------------------- Stockage (simulé dans la démo)
  if (path.startsWith("/api/storage")) {
    if (!user.is_admin) fail(403, "Réservé au chef de famille.");
    db.storage ||= { kind: "local", cfg: {}, last_backup: "" };
    const check = (b) => {
      const c = b.cfg || {};
      if (b.kind === "s3" && !(c.endpoint && c.bucket && c.access_key && c.secret_key)) fail(400, "Remplissez l'adresse, le nom de l'espace (bucket) et les deux clés.");
      if (b.kind === "supabase" && !(c.sb_project && c.sb_access_key && c.sb_secret_key)) fail(400, "Remplissez l'adresse du projet Supabase et les deux clés S3 (Supabase › Storage › S3).");
      if (b.kind === "webdav" && !(c.url && c.username)) fail(400, "Remplissez l'adresse WebDAV, l'identifiant et le mot de passe.");
    };
    if (path === "/api/storage" && method === "GET") {
      const mask = (k, c) => Object.fromEntries(Object.entries(c).map(([x, v]) => [x, ["secret_key", "sb_secret_key", "password"].includes(x) && v ? "••••••••" : v]));
      return { kind: db.storage.kind, cfg: mask(db.storage.kind, db.storage.cfg), move: { running: false, done: 0, total: 0, error: "" }, last_backup: db.storage.last_backup,
        documents: db.docs.length, size_mb: Math.round(db.docs.reduce((a, d) => a + (d.size || 0), 0) / 1e5) / 10, data_dir: "démo" };
    }
    if (path === "/api/storage/detect") {
      await new Promise((r) => setTimeout(r, 900));
      let host = String(body.address || "").trim().toLowerCase().replace(/^https?:\/\//, "").split("/")[0];
      if (!host) throw Object.assign(new Error("Tapez l'adresse du NAS."), { status: 400 });
      if (/^(192\.168|10\.|172\.(1[6-9]|2\d|3[01]))/.test(host)) throw Object.assign(new Error("Cette adresse ne marche qu'à la maison. Activez l'accès à distance du NAS (étape 2) et utilisez son adresse Internet (ex. monnas.synology.me)."), { status: 400 });
      if (!host.includes(".")) host += body.brand === "qnap" ? ".myqnapcloud.com" : ".synology.me";
      return { ok: true, kind: "webdav", host, cfg: { url: `https://${host}:5006/${body.folder || "MemoDoc"}`, username: body.username, password: body.password } };
    }
    if (path === "/api/storage/test") { check(body); await new Promise((r) => setTimeout(r, 600)); return body.kind === "local" ? { ok: true, free_gb: 1840.5 } : { ok: true }; }
    if (path === "/api/storage" && method === "PUT") { check(body); db.storage.kind = body.kind; db.storage.cfg = body.cfg || {}; save(); return { ok: true }; }
    if (path === "/api/storage/backup") { db.storage.last_backup = new Date().toISOString().slice(0, 19); save(); return { name: "sauvegarde/miff-" + db.storage.last_backup.slice(0, 10) + ".db" }; }
  }
  // ---------------------------------------------------------- Ajout rapide de la famille (démo)
  function demoAccount(nm) {
    const base = nm.first_name.normalize("NFKD").replace(/[^a-zA-Z0-9]/g, "").toLowerCase() || "membre";
    let un = base; while (db.users.some((x) => x.username === un)) un = base + (100 + Math.floor(Math.random() * 900));
    const pw = ["soleil", "baobab", "corail", "jasmin", "vanille"][Math.floor(Math.random() * 5)] + "-" + (1000 + Math.floor(Math.random() * 9000));
    const code = String(Math.floor(Math.random() * 1e6)).padStart(6, "0");
    db.users.push({ id: nextId("users"), member_id: nm.id, username: un, password: pw, is_admin: false, default_visibility: "", first_code: code, must_change: true });
    return { username: un, password: pw, code };
  }
  if (path === "/api/family/quick" && method === "POST") {
    if (!user.is_admin) {
      if (!["husband", "wife", "son", "daughter"].includes(body.relation)) fail(403, "Vous pouvez ajouter votre conjoint(e) et vos enfants. Pour les autres, demandez à un chef de famille.");
      body.account = false;
    }
    const REL = { father: ["M", "Père"], mother: ["F", "Mère"], brother: ["M", "Frère"], sister: ["F", "Sœur"], son: ["M", "Fils"], daughter: ["F", "Fille"], husband: ["M", "Époux"], wife: ["F", "Épouse"] };
    if (!REL[body.relation]) fail(400, "Lien de parenté inconnu.");
    if (!String(body.first_name || "").trim()) fail(400, "Le prénom est obligatoire.");
    const [sex, label] = REL[body.relation];
    const me = db.members.find((x) => x.id === user.member_id);
    const nm = { id: nextId("members"), first_name: body.first_name.trim(), last_name: (body.last_name || "").trim(), sex, deceased: !!body.deceased, birth_name: "", birth_place: "", death_date: "", notes: "", birth_date: "", father_id: null, mother_id: null };
    if (body.relation === "father" || body.relation === "mother") {
      const col = body.relation === "father" ? "father_id" : "mother_id";
      if (me[col]) fail(400, `Vous avez déjà ${col === "father_id" ? "un père" : "une mère"} dans l'arbre : modifiez sa fiche.`);
      db.members.push(nm); me[col] = nm.id;
    } else {
      if (["brother", "sister"].includes(body.relation)) { nm.father_id = me.father_id; nm.mother_id = me.mother_id; }
      if (["son", "daughter"].includes(body.relation)) { if (me.sex === "F") nm.mother_id = me.id; else nm.father_id = me.id; }
      db.members.push(nm);
      if (["husband", "wife"].includes(body.relation)) db.unions.push({ id: nextId("unions"), a_id: me.id, b_id: nm.id });
    }
    nm.child = !!body.child && !body.deceased;
    if (nm.child) nm.guardian_id = me.id;
    const out = { member_id: nm.id, first_name: nm.first_name, last_name: nm.last_name, label, deceased: nm.deceased, child: nm.child };
    if (body.account && !body.deceased && !nm.child) Object.assign(out, demoAccount(nm));
    save(); return out;
  }
  if (path.startsWith("/api/me/keys")) {
    db.keys ||= [];
    const mine = db.keys.filter((k) => k.user_id === user.id);
    const out = (k) => ({ id: k.id, name: k.name, value: k.value, note: k.note, updated_at: k.updated_at });
    const clean = () => {
      const name = String(body?.name || "").trim(), value = String(body?.value || "").trim();
      if (!name || !value) fail(422, "Donnez un nom et une valeur.");
      return { name: name.slice(0, 80), value: value.slice(0, 20000), note: String(body?.note || "").trim().slice(0, 500), updated_at: nowS() };
    };
    if (path === "/api/me/keys" && method === "GET") return mine.sort((a, b) => a.name.localeCompare(b.name)).map(out);
    if (path === "/api/me/keys" && method === "POST") { const k = { id: nextId("keys"), user_id: user.id, ...clean() }; db.keys.push(k); save(); return out(k); }
    const m = path.match(/^\/api\/me\/keys\/(\d+)$/);
    const k = m && mine.find((x) => x.id === Number(m[1]));
    if (!k) fail(404, "Clé introuvable.");
    if (method === "PUT") { Object.assign(k, clean()); save(); return out(k); }
    if (method === "DELETE") { db.keys = db.keys.filter((x) => x !== k); save(); return { ok: true }; }
  }
  if (path === "/api/me/delete" && method === "POST") fail(400, "Dans la démo, on ne supprime pas de compte. Dans votre vrai MemoDoc, ce bouton efface votre compte.");
  if (R(/^\/api\/accounts\/(\d+)$/) && method === "DELETE") fail(400, "Dans la démo, on ne supprime pas de compte.");
  if (path === "/api/join-link") return { enabled: db.join.enabled, code: db.join.enabled ? db.join.code : "" };
  if (path === "/api/family/link" && method === "POST") {
    const to = Number(body.to) || user.member_id;
    if (!user.is_admin && (to !== user.member_id || !["spouse", "child"].includes(body.relation))) fail(403, "Vous pouvez ajouter votre conjoint(e) et vos enfants. Pour les autres, demandez à un chef de famille.");
    const un = String(body.username || "").trim().replace(/^@/, "").toLowerCase();
    const u = db.users.find((x) => x.username.toLowerCase() === un);
    if (!u) fail(404, "Aucun compte avec cet identifiant. Vérifiez l'orthographe, ou envoyez-lui le lien pour rejoindre la famille.");
    const p = db.members.find((x) => x.id === u.member_id), t = db.members.find((x) => x.id === to);
    if (!p || !t || p.id === t.id) fail(400, "C'est la même personne.");
    if (body.relation === "spouse") { if (!db.unions.some((x) => (x.a_id === to && x.b_id === p.id) || (x.b_id === to && x.a_id === p.id))) db.unions.push({ id: nextId("unions"), a_id: to, b_id: p.id }); }
    else if (body.relation === "parent") { const col = p.sex === "F" ? "mother_id" : "father_id"; if (t[col] && t[col] !== p.id) fail(400, `${t.first_name} a déjà ${col === "mother_id" ? "une mère" : "un père"} dans l'arbre.`); t[col] = p.id; }
    else if (body.relation === "child") { if (t.sex === "F") p.mother_id = t.id; else p.father_id = t.id; }
    else if (body.relation === "sibling") { p.father_id = t.father_id; p.mother_id = t.mother_id; }
    else fail(400, "Lien de parenté inconnu.");
    save(); return { ok: true, member_id: p.id, first_name: p.first_name, accepted: false };
  }
  if (R(/^\/api\/members\/(\d+)\/place$/) && method === "POST") {
    if (!user.is_admin) fail(403, "Réservé aux chefs de famille.");
    const id = Number(m[1]), toId = Number(body.to);
    const x = db.members.find((y) => y.id === id), to = db.members.find((y) => y.id === toId);
    if (!x || !to || id === toId) fail(400, "Choisissez une autre personne.");
    const col = x.sex === "F" ? "mother_id" : "father_id";
    if (body.relation === "parent") {
      if (!["M", "F"].includes(x.sex)) fail(400, `Indiquez d'abord si ${x.first_name} est un homme ou une femme.`);
      if (to[col] && to[col] !== id) fail(400, `${to.first_name} a déjà un${col === "mother_id" ? "e mère" : " père"} dans l'arbre.`);
    }
    for (const y of db.members) { if (y.father_id === id) y.father_id = null; if (y.mother_id === id) y.mother_id = null; }
    x.father_id = null; x.mother_id = null;
    db.unions = db.unions.filter((u) => u.a_id !== id && u.b_id !== id);
    if (body.relation === "spouse") db.unions.push({ id: nextId("unions"), a_id: toId, b_id: id });
    else if (body.relation === "sibling") { x.father_id = to.father_id; x.mother_id = to.mother_id; }
    else if (body.relation === "child") {
      const sp = db.unions.filter((u) => u.a_id === toId || u.b_id === toId).map((u) => (u.a_id === toId ? u.b_id : u.a_id));
      const other = sp.length === 1 ? sp[0] : null;
      if (to.sex === "F") { x.mother_id = toId; x.father_id = other; } else { x.father_id = toId; x.mother_id = other; }
    } else if (body.relation === "parent") {
      to[col] = id; const other = to[col === "mother_id" ? "father_id" : "mother_id"];
      if (other) db.unions.push({ id: nextId("unions"), a_id: other, b_id: id });
    }
    save(); return { ok: true };
  }
  if (R(/^\/api\/family\/(\d+)\/account$/) && method === "POST") {
    if (!user.is_admin) fail(403, "Réservé au chef de famille.");
    const nm = db.members.find((x) => x.id === Number(m[1]));
    if (!nm || nm.deceased) fail(404, "Personne introuvable");
    if (db.users.some((x) => x.member_id === nm.id)) fail(400, "Cette personne a déjà un compte.");
    nm.child = false; const out = demoAccount(nm); save(); return out;
  }
  // ---------------------------------------------------------- Comptes et mots de passe, adresse mail, déménagement (simulés)
  if (path.startsWith("/api/auth-provider")) {
    if (!user.is_admin) fail(403, "Réservé au chef de famille.");
    db.auth ||= { provider: "local", url: "", publishable: "", secret: "" };
    const check = (b) => { if (b.provider === "supabase" && !(/supabase\.co/.test(b.url || "") && (b.secret || db.auth.secret))) fail(400, "Remplissez l'adresse du projet Supabase et collez la clé secrète."); };
    if (path === "/api/auth-provider/test") { check(body); await new Promise((r) => setTimeout(r, 500)); return { ok: true }; }
    if (method === "PUT") { check(body); db.auth = { ...db.auth, ...body, secret: body.secret && !body.secret.startsWith("••") ? body.secret : db.auth.secret }; save(); }
    return { provider: db.auth.provider, url: db.auth.url, publishable: db.auth.publishable, secret: db.auth.secret ? "••••••••" : "",
      users: db.users.length, linked: db.auth.provider === "supabase" ? db.users.length : 0, redirect: "" };
  }
  if (path === "/api/me/email" && method === "GET") return { email: user.email || "", reset_by_mail: (db.auth?.provider || "local") === "supabase" };
  if (path === "/api/me/email" && method === "PUT") {
    const e = String(body.email || "").trim().toLowerCase();
    if (e && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)) fail(400, "Adresse mail invalide.");
    user.email = e; save(); return { ok: true, email: e };
  }
  if (path === "/api/export") {
    if (body.password !== user.password) fail(400, "Mot de passe incorrect.");
    return new Blob([JSON.stringify({ app: "MemoDoc", demo: true, date: new Date().toISOString(), people: db.members.length })], { type: "application/zip" });
  }
  // ---------------------------------------------------------- Automatisations (boîtes mail simulées)
  // Ancienne démo : une seule boîte par personne ; maintenant une liste.
  function demoBoxes(u) {
    db.mailboxes ||= {}; let v = db.mailboxes[u.id];
    if (v && !Array.isArray(v)) v = [{ id: 1, ...v }];
    return (db.mailboxes[u.id] = v || []);
  }
  if (path === "/api/autos" && method === "GET") {
    db.autos ||= []; db.mailboxes ||= {};
    const list = demoBoxes(user);
    return { mailbox: list[0] || null, mailboxes: list, rules: db.autos.filter((r) => r.user_id === user.id).map(autoPublic) };
  }
  if (path === "/api/autos" && method === "POST") { db.autos ||= []; autoCheck(body); const r = { id: nextId("autos"), user_id: user.id, last_doc_at: "", ...autoClean(body) }; db.autos.push(r); save(); return autoPublic(r); }
  if (R(/^\/api\/autos\/(\d+)$/)) {
    db.autos ||= []; const r = db.autos.find((x) => x.id === Number(m[1]) && x.user_id === user.id); if (!r) fail(404, "Automatisation introuvable");
    if (method === "DELETE") { db.autos = db.autos.filter((x) => x !== r); save(); return { ok: true }; }
    autoCheck(body); Object.assign(r, autoClean(body)); save(); return autoPublic(r);
  }
  if (path === "/api/mailbox" && method === "PUT") {
    const a = String(body.address || "").trim().toLowerCase();
    if (!/^[\w.+-]+@[\w-]+(\.[\w-]+)+$/.test(a)) fail(400, "Adresse mail invalide");
    if (!body.password) fail(400, "Écrivez le mot de passe d'application.");
    const list = demoBoxes(user); let mb = list.find((x) => x.address === a);
    if (!mb) { mb = { id: Date.now(), address: a, host: "démo", last_check: "", error: "" }; list.push(mb); }
    db.mailboxes[user.id] = list; save(); return mb;
  }
  if (path === "/api/mailbox" && method === "DELETE") { db.mailboxes ||= {}; delete db.mailboxes[user.id]; save(); return { ok: true }; }
  if (method === "DELETE" && R(/^\/api\/mailbox\/(\d+)$/)) { db.mailboxes[user.id] = demoBoxes(user).filter((x) => x.id !== Number(m[1])); save(); return { ok: true }; }
  if ((path === "/api/mailbox/check" || path === "/api/mailbox/history") && method === "POST") {
    // Démo : pour chaque automatisation, on fait comme si le mail du mois venait d'arriver.
    const boxes = demoBoxes(user); const mb = boxes[0]; if (!mb) fail(400, "Reliez d'abord votre boîte mail.");
    const month = new Date().toISOString().slice(0, 7); let filed = 0;
    for (const r of (db.autos || []).filter((x) => x.user_id === user.id && x.active)) {
      if (r.last_doc_at.startsWith(month)) continue;
      const title = fillTitle(r.title || r.name);
      const fd = new FormData(); fd.append("files", await fakeMailDoc(title, r.from_has), "piece-jointe.jpg");
      const up = await handle("POST", "/api/uploads", fd); const sg = up.suggestion;
      const vis = r.visibility.startsWith("custom:") ? { visibility: "custom", targets: r.visibility.slice(7).split(",").filter(Boolean) } : { visibility: r.visibility, targets: [] };
      const d = await handle("POST", "/api/documents", { upload_id: up.upload_id, title, folder_id: r.folder_id || sg.folder_id, person_id: r.person_id || sg.person_id, doc_type: sg.doc_type,
        year: String(new Date().getFullYear()), fields: {}, visibility: vis.visibility, targets: vis.targets });
      r.last_doc_at = new Date().toISOString().slice(0, 19);
      const fo = db.folders.find((x) => x.id === (r.folder_id || sg.folder_id)), par = db.folders.find((x) => x.id === fo?.parent_id);
      notify(user.member_id, "auto", `Reçu par mail et rangé dans ${par ? par.name + " › " : ""}${fo?.name || ""} : « ${title} » (automatisation « ${r.name} »)`, `#/document/${d.id}`);
      filed++;
    }
    boxes.forEach((b) => { b.last_check = new Date().toISOString().slice(0, 19); }); save();
    return { filed, mailbox: mb, mailboxes: boxes };
  }
  if (path === "/api/whatsapp") return { enabled: false, demo: true, bot_number: "", my_number: user.whatsapp || "" };
  if (path === "/api/whatsapp/me" && method === "PUT") { user.whatsapp = String(body.number || "").replace(/\D/g, ""); save(); return { my_number: user.whatsapp }; }
  if (path === "/api/whatsapp/simulate" && method === "POST") {
    // Démo : on fait comme si la photo arrivait par WhatsApp, et on la range toute seule.
    const f = body.get("file"); if (!f || !f.size) fail(400, "Choisissez une photo ou un PDF.");
    const caption = (body.get("caption") || "").trim();
    const fd = new FormData(); fd.append("files", f, f.name || "photo.jpg");
    const up = await handle("POST", "/api/uploads", fd);
    const sg = up.suggestion;
    const r = await handle("POST", "/api/documents", { upload_id: up.upload_id, title: caption || sg.title, folder_id: sg.folder_id, person_id: sg.person_id, doc_type: sg.doc_type,
      year: sg.year || "", fields: Object.fromEntries(Object.entries(sg.fields || {}).map(([k, x]) => [k, { label: x.label, value: x.value }])), visibility: sg.visibility.visibility, targets: sg.visibility.targets });
    const fo = db.folders.find((x) => x.id === sg.folder_id), par = db.folders.find((x) => x.id === fo?.parent_id);
    const who = db.members.find((x) => x.id === sg.person_id);
    const visTxt = { private: "visible par vous seulement", family: "visible par toute la famille", custom: "visible par les personnes choisies" }[sg.visibility.visibility] || "";
    // À vérifier : privé tant que la personne n'a pas confirmé.
    const doc = db.docs.find((x) => x.id === r.id);
    Object.assign(doc, { review: true, suggested: { visibility: doc.visibility, targets: doc.targets || [] }, visibility: "private", targets: [] }); save();
    const left = db.docs.filter((x) => x.owner_user_id === user.id && x.review).length;
    return { id: r.id, reply: `📥 Bien reçu : « ${caption || sg.title} »${who ? ` (${who.first_name})` : ""}, proposé dans ${par ? par.name + " › " : ""}${fo?.name || ""}, ${visTxt}. Il reste privé tant que vous ne l'avez pas vérifié (${left} à vérifier).` };
  }
  if (path === "/api/review" && method === "GET")
    return db.docs.filter((x) => x.owner_user_id === user.id && x.review).sort((a, b) => b.created_at.localeCompare(a.created_at)).map((x) => ({ ...docPublic(x, user), suggested: x.suggested || {} }));
  if (path === "/api/review-all" && method === "POST") {
    const mine = db.docs.filter((x) => x.owner_user_id === user.id && x.review);
    for (const x of mine) Object.assign(x, { review: false, visibility: x.suggested?.visibility || "private", targets: x.suggested?.targets || [] });
    save(); return { ok: true, confirmed: mine.length };
  }
  if (R(/^\/api\/review\/(\d+)$/) && method === "POST") {
    const x = db.docs.find((y) => y.id === Number(m[1]) && y.owner_user_id === user.id && y.review); if (!x) fail(404, "Document introuvable");
    Object.assign(x, { review: false, title: (body.title || x.title).trim() || "Document", folder_id: body.folder_id || x.folder_id,
      person_id: body.person_id === undefined ? x.person_id : body.person_id, visibility: body.visibility || x.suggested?.visibility || "private", targets: cleanTargets(body.targets || []) });
    save(); return { ok: true, left: db.docs.filter((y) => y.owner_user_id === user.id && y.review).length };
  }
  if (path === "/api/expiring") {
    const lim = new Date(Date.now() + 120 * 86400000).toISOString().slice(0, 10);
    return db.docs.filter((d) => (d.owner_user_id === user.id || d.person_id === user.member_id) && canView(user, d, tree))
      .map((d) => docPublic(d, user)).filter((d) => d.expires_on && d.expires_on <= lim).sort((a, b) => a.expires_on.localeCompare(b.expires_on));
  }
  if (R(/^\/api\/members\/(\d+)\/photo$/)) {
    const id = Number(m[1]); const x = db.members.find((y) => y.id === id); if (!x) fail(404, "Personne introuvable");
    if (!(user.is_admin || id === user.member_id || !accs.has(id))) fail(403, "Seule cette personne ou l'administrateur peut changer sa photo.");
    if (method === "DELETE") { x.photo = ""; save(); return { ok: true }; }
    if (method === "POST") {
      const f = body.get("photo"); if (!f || !f.size) fail(400, "Choisissez une photo.");
      x.photo = await new Promise((ok) => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(f); });
      save(); return { photo: x.photo };
    }
  }
  if (R(/^\/api\/folders\/(\d+)\/infos$/)) {
    const fid = Number(m[1]); const set = new Set([fid, ...db.folders.filter((f) => f.parent_id === fid).map((f) => f.id)]);
    return (db.infos || []).filter((i) => (i.user_id === user.id || i.shared) && (i.folder_ids || []).some((x) => set.has(x)))
      .sort((a, b) => a.label.localeCompare(b.label)).map((i) => { const x = db.members.find((y) => y.id === i.member_id);
        return { id: i.id, member_id: i.member_id, category: i.category, label: i.label, value: i.value, note: i.note, shared: !!i.shared, mine: i.user_id === user.id, updated_at: i.updated_at,
          folders: (i.folder_ids || []).map((y) => db.folders.find((f) => f.id === y)).filter(Boolean).map((f) => ({ id: f.id, name: f.name })),
          person_name: x ? `${x.first_name} ${x.last_name}`.trim() : "" }; });
  }
  if (R(/^\/api\/members\/(\d+)\/infos$/) || R(/^\/api\/infos\/(\d+)$/)) {
    db.infos ||= [];
    const out = (i) => ({ folders: (i.folder_ids || []).map((y) => db.folders.find((f) => f.id === y)).filter(Boolean).map((f) => ({ id: f.id, name: f.name })), id: i.id, member_id: i.member_id, category: i.category, label: i.label, value: i.value, note: i.note, shared: !!i.shared, mine: i.user_id === user.id, updated_at: i.updated_at });
    const CATS = ["identite", "impots", "banque", "sante", "contacts", "autre"];
    const clean = () => {
      const label = String(body?.label || "").trim(), value = String(body?.value || "").trim();
      if (!label || !value) fail(422, "Donnez un nom et une valeur.");
      return { category: CATS.includes(body?.category) ? body.category : "autre", label: label.slice(0, 80), value: value.slice(0, 5000),
        note: String(body?.note || "").trim().slice(0, 500), shared: !!body?.shared, folder_ids: leafIds(body?.folder_ids), updated_at: nowS() };
    };
    if (path.startsWith("/api/members/")) {
      const id = Number(m[1]); const x = db.members.find((y) => y.id === id); if (!x) fail(404, "Personne introuvable");
      const canAdd = seesAll(user, x, tree, accs);
      if (method === "GET") return { infos: db.infos.filter((i) => i.member_id === id && (i.user_id === user.id || i.shared)).sort((a, b) => a.label.localeCompare(b.label)).map(out), can_add: canAdd };
      if (method === "POST") {
        if (!canAdd) fail(403, "Vous ne pouvez pas ajouter d'informations dans cette fiche.");
        const i = { id: nextId("infos"), member_id: id, user_id: user.id, ...clean() }; db.infos.push(i); save(); return out(i);
      }
    }
    const i = db.infos.find((y) => y.id === Number(m[1]) && y.user_id === user.id);
    if (!i) fail(404, "Information introuvable.");
    if (method === "PUT") { Object.assign(i, clean()); save(); return out(i); }
    if (method === "DELETE") { db.infos = db.infos.filter((y) => y !== i); save(); return { ok: true }; }
  }
  if (R(/^\/api\/members\/(\d+)\/delete-info$/)) {
    const id = Number(m[1]); const du = db.users.find((u) => u.member_id === id);
    return { has_account: !!du, username: du?.username || "", docs_about: db.docs.filter((d) => d.person_id === id).length,
      docs_owned: du ? db.docs.filter((d) => d.owner_user_id === du.id).length : 0, infos: (db.infos || []).filter((i) => i.member_id === id).length };
  }
  if (path === "/api/login/methods") return { email: false, phone: false };
  if (R(/^\/api\/members\/(\d+)$/)) {
    const id = Number(m[1]); const x = db.members.find((y) => y.id === id); if (!x) fail(404, "Personne introuvable");
    if (method === "GET") {
      const gens = tree.generations();
      const docs = db.docs.filter((d) => d.person_id === id && (canView(user, d, tree) || (!d.hidden && !isChild(x)))).sort((a, b) => b.created_at.localeCompare(a.created_at)).map((d) => canView(user, d, tree) ? docPublic(d, user) : lockedPublic(d, user));
      return { ...memberPublic(x, tree, user.member_id, gens, accs, user), parents: [...tree.parents(id)], children: [...tree.children(id)], siblings: [...tree.siblings(id)], documents: docs,
        can_edit: seesAll(user, x, tree, accs),
        username: id === user.member_id || user.is_admin ? db.users.find((u) => u.member_id === id)?.username : undefined,
        user_id: user.is_admin ? db.users.find((u) => u.member_id === id)?.id : undefined };
    }
    if (method === "PATCH") {
      if (!seesAll(user, x, tree, accs)) fail(403, "Seule cette personne, ceux qui s'en occupent ou l'administrateur peuvent modifier sa fiche.");
      if (body.child !== undefined) { x.child = !!body.child && !body.deceased; if (x.child && !x.guardian_id) x.guardian_id = user.member_id; }
      Object.assign(x, { first_name: body.first_name, last_name: body.last_name, birth_name: body.birth_name, sex: body.sex, birth_date: body.birth_date, birth_place: body.birth_place,
        death_date: body.death_date, deceased: !!(body.deceased || body.death_date), notes: body.notes, father_id: body.father_id, mother_id: body.mother_id,
        phone: (body.phone || "").trim(), email: (body.email || "").trim(), city: (body.city || "").trim(), job: (body.job || "").trim(),
        private_fields: body.private_fields ? INFO_FIELDS.filter((f) => body.private_fields.includes(f)) : privOf(x) });
      save(); return { ok: true };
    }
    if (method === "DELETE") {
      if (!user.is_admin) fail(403, "Réservé à l'administrateur");
      if (id === user.member_id) fail(400, "Vous ne pouvez pas supprimer votre propre fiche.");
      const into = Number(q.get("into")) || null;
      const du = db.users.find((u) => u.member_id === id);
      if (into) {
        for (const d of db.docs) if (d.person_id === id) d.person_id = into;
        for (const i of db.infos || []) if (i.member_id === id) i.member_id = into;
        const keep = db.users.find((u) => u.member_id === into);
        if (du && keep) { for (const d of db.docs) if (d.owner_user_id === du.id) d.owner_user_id = keep.id; for (const i of db.infos || []) if (i.user_id === du.id) i.user_id = keep.id; }
        else if (du) du.member_id = into;
        for (const y of db.members) { if (y.father_id === id) y.father_id = into; if (y.mother_id === id) y.mother_id = into; }
      }
      if (du && du.member_id === id) { db.users = db.users.filter((u) => u !== du); db.docs = db.docs.filter((d) => d.owner_user_id !== du.id); }
      db.members = db.members.filter((y) => y.id !== id);
      for (const y of db.members) { if (y.father_id === id) y.father_id = null; if (y.mother_id === id) y.mother_id = null; }
      db.unions = db.unions.filter((un) => un.a_id !== id && un.b_id !== id); save(); return { ok: true };
    }
  }

  // Dossiers et documents
  const visible = () => db.docs.filter((d) => canView(user, d, tree));
  const lockedDocs = () => db.docs.filter((d) => !d.hidden && !d.review && !canView(user, d, tree) && !isChild(tree.m.get(d.person_id)));
  // Dossiers créés par la famille
  if (path === "/api/folders" && method === "POST") {
    const name = String(body.name || "").replace(/\s+/g, " ").trim().slice(0, 60); if (!name) fail(400, "Donnez un nom au dossier.");
    const nid = () => Math.max(0, ...db.folders.map((f) => f.id)) + 1;
    if (!body.parent_id) {
      if (db.folders.some((f) => !f.parent_id && f.name.toLowerCase() === name.toLowerCase())) fail(400, "Cette catégorie existe déjà.");
      const top = { id: nid(), parent_id: null, slug: "perso-" + Date.now(), name, default_visibility: "private", created_by: user.id }; db.folders.push(top);
      const sub = { id: nid(), parent_id: top.id, slug: "perso-s" + Date.now(), name, default_visibility: "private", created_by: user.id }; db.folders.push(sub);
      save(); return { id: sub.id, parent_id: top.id, name };
    }
    const parent = db.folders.find((f) => f.id === Number(body.parent_id) && !f.parent_id); if (!parent) fail(400, "Choisissez une catégorie.");
    if (db.folders.some((f) => f.parent_id === parent.id && f.name.toLowerCase() === name.toLowerCase())) fail(400, "Ce dossier existe déjà dans cette catégorie.");
    const f = { id: nid(), parent_id: parent.id, slug: "perso-" + Date.now(), name, default_visibility: parent.default_visibility, created_by: user.id };
    db.folders.push(f); save(); return { id: f.id, parent_id: parent.id, name };
  }
  if (R(/^\/api\/folders\/(\d+)$/) && (method === "PATCH" || method === "DELETE")) {
    const f = db.folders.find((x) => x.id === Number(m[1])); if (!f) fail(404, "Dossier introuvable");
    if (!f.created_by) fail(400, "Les dossiers de base de MemoDoc ne peuvent pas être modifiés.");
    if (method === "PATCH") { f.name = String(body.name || "").trim().slice(0, 60) || f.name; save(); return { ok: true }; }
    const ids = [f.id, ...db.folders.filter((x) => x.parent_id === f.id).map((x) => x.id)];
    if (db.docs.some((d) => ids.includes(d.folder_id))) fail(400, "Ce dossier contient des documents : déplacez-les d'abord.");
    db.folders = db.folders.filter((x) => !ids.includes(x.id));
    for (const d of db.docs) if (d.extra) d.extra = d.extra.filter((i) => !ids.includes(i));
    for (const i of db.infos || []) if (i.folder_ids) i.folder_ids = i.folder_ids.filter((x) => !ids.includes(x));
    const p = db.folders.find((x) => x.id === f.parent_id);
    if (p && p.created_by && !db.folders.some((x) => x.parent_id === p.id)) db.folders = db.folders.filter((x) => x !== p);
    save(); return { ok: true };
  }
  if (path === "/api/folders") {
    const gens = tree.generations();
    let docs = visible();
    let all = docs.concat(lockedDocs());
    if (q.get("person")) all = all.filter((d) => d.person_id === Number(q.get("person")));
    else if (q.get("generation") !== null && q.get("generation") !== "") all = all.filter((d) => d.person_id && gens.get(d.person_id) === Number(q.get("generation")));
    if (q.get("person")) docs = docs.filter((d) => d.person_id === Number(q.get("person")));
    else if (q.get("generation") !== null && q.get("generation") !== "") docs = docs.filter((d) => d.person_id && gens.get(d.person_id) === Number(q.get("generation")));
    const counts = {}; for (const d of all) for (const i of new Set([d.folder_id, ...(d.extra || [])])) counts[i] = (counts[i] || 0) + 1;
    const tops = db.folders.filter((f) => !f.parent_id).map((f) => { const ic = {}; for (const i of db.infos || []) if (i.user_id === user.id || i.shared) for (const x of i.folder_ids || []) ic[x] = (ic[x] || 0) + 1;
    const ch = db.folders.filter((s) => s.parent_id === f.id).map((s) => ({ ...s, count: counts[s.id] || 0, custom: !!s.created_by, can_edit: !!s.created_by, mine: s.created_by === user.id, infos: ic[s.id] || 0 })); return { ...f, custom: !!f.created_by, mine: f.created_by === user.id, children: ch, count: (counts[f.id] || 0) + ch.reduce((a, s) => a + s.count, 0), infos: (ic[f.id] || 0) + ch.reduce((a, s) => a + s.infos, 0) }; });
    const my = gens.get(user.member_id) || 0;
    return { folders: tops, generations: [...new Set(gens.values())].sort((a, b) => a - b).map((g) => ({ value: g, label: genLabel(g, my) })), my_generation: my,
      mine_count: docs.filter((d) => d.owner_user_id === user.id).length, shared_count: docs.filter((d) => d.owner_user_id !== user.id).length };
  }
  if (path === "/api/search" && method === "GET") {
    const qq = (q.get("q") || "").trim(); if (!qq) return { docs: [], infos: [] };
    const scope = q.get("scope"), person = Number(q.get("person")) || null;
    let docs = visible().filter((d) => matches(qq, docHay(d)));
    if (person) docs = docs.filter((d) => d.person_id === person);
    if (scope === "mine") docs = docs.filter((d) => d.owner_user_id === user.id);
    if (scope === "shared") docs = docs.filter((d) => d.owner_user_id !== user.id);
    const infos = (db.infos || []).filter((i) => (i.user_id === user.id || i.shared) && (!person || i.member_id === person)
      && (scope !== "mine" || i.user_id === user.id) && (scope !== "shared" || i.user_id !== user.id)).map((i) => {
      const x = db.members.find((y) => y.id === i.member_id);
      const folders = (i.folder_ids || []).map((y) => db.folders.find((f) => f.id === y)).filter(Boolean).map((f) => ({ id: f.id, name: f.name }));
      return { id: i.id, member_id: i.member_id, category: i.category, label: i.label, value: i.value, note: i.note, shared: !!i.shared, mine: i.user_id === user.id,
        updated_at: i.updated_at, folders, person_name: x ? `${x.first_name} ${x.last_name}`.trim() : "" };
    }).filter((o) => matches(qq, [o.label, o.value, o.note, o.person_name, ...o.folders.map((f) => f.name)].join(" ")));
    return { docs: docs.map((d) => docPublic(d, user)), infos };
  }
  if (path === "/api/documents" && method === "GET") {
    let docs = visible();
    const folder = Number(q.get("folder"));
    if (folder) docs = docs.filter((d) => inFolder(d, folder));
    if (q.get("person")) docs = docs.filter((d) => d.person_id === Number(q.get("person")));
    if (q.get("scope") === "mine") docs = docs.filter((d) => d.owner_user_id === user.id);
    if (q.get("scope") === "shared") docs = docs.filter((d) => d.owner_user_id !== user.id);
    if (q.get("generation") !== null && q.get("generation") !== "" && !q.get("person")) { const gens = tree.generations(); docs = docs.filter((d) => d.person_id && gens.get(d.person_id) === Number(q.get("generation"))); }
    if ((q.get("q") || "").trim()) docs = docs.filter((d) => matches(q.get("q"), docHay(d)));
    let out = docs.map((d) => docPublic(d, user));
    if ((folder || q.get("person")) && !q.get("scope") && !(q.get("q") || "").trim()) {
      let lk = lockedDocs();
      if (folder) lk = lk.filter((d) => inFolder(d, folder));
      if (q.get("person")) lk = lk.filter((d) => d.person_id === Number(q.get("person")));
      if (q.get("generation") !== null && q.get("generation") !== "" && !q.get("person")) { const gens = tree.generations(); lk = lk.filter((d) => d.person_id && gens.get(d.person_id) === Number(q.get("generation"))); }
      out = out.concat(lk.map((d) => lockedPublic(d, user)));
    }
    return out.sort((a, b) => b.created_at.localeCompare(a.created_at));
  }
  const getDoc = (id, own) => {
    const d = db.docs.find((x) => x.id === id);
    if (!d || !canView(user, d, tree)) fail(404, "Document introuvable");
    if (own && d.owner_user_id !== user.id) fail(403, "Seule la personne qui a ajouté ce document peut le modifier.");
    return d;
  };
  if (R(/^\/api\/documents\/(\d+)\/page\/(\d+)$/)) { getDoc(Number(m[1])); return (await getFile(`doc-${m[1]}-${m[2]}`)) || fail(404, "Page introuvable"); }
  if (R(/^\/api\/documents\/(\d+)\/file$/)) {
    const d = getDoc(Number(m[1]));
    if (d.mime === "application/pdf") return getFile(`doc-${d.id}-pdf`);
    return getFile(`doc-${d.id}-1`);
  }
  if (R(/^\/api\/documents\/(\d+)$/)) {
    const id = Number(m[1]);
    if (method === "GET") {
      const raw = db.docs.find((x) => x.id === id);
      if (raw && !raw.hidden && !canView(user, raw, tree)) return lockedPublic(raw, user);
      const d = getDoc(id); const out = docPublic(d, user);
      if (out.mine) {
        const n = nowS();
        out.grants = db.grants.filter((g) => g.doc_id === id && (!g.until || g.until > n)).map((g) => ({ member_id: g.member_id, name: tree.m.get(g.member_id)?.first_name || "?", until: g.until }));
        out.pending_requests = db.requests.filter((r) => r.doc_id === id && r.status === "pending").map((r) => requestPublic(r, tree));
      }
      const g = grantFor(user, d); if (g && !out.mine) out.granted_until = g.until;
      if (d.visibility === "custom") { const owner = db.users.find((x) => x.id === d.owner_user_id); out.seen_by = [...allowed(owner.member_id, d.targets, tree)].map((i) => tree.m.get(i)?.first_name).filter(Boolean).sort(); }
      return out;
    }
    if (method === "PATCH") {
      const d = getDoc(id, true);
      for (const k of ["title", "folder_id", "year"]) if (body[k] != null) d[k] = body[k];
      if (body.extra_folder_ids) d.extra = leafIds(body.extra_folder_ids);
      if (Array.isArray(body.keywords)) d.keywords = cleanKw(body.keywords);
      if (d.extra) d.extra = d.extra.filter((i) => i !== d.folder_id);
      if ("person_id" in body) d.person_id = body.person_id;
      if (body.fields) d.fields = cleanFields(body.fields);
      if (body.visibility) { d.visibility = ["private", "family", "custom"].includes(body.visibility) ? body.visibility : "private"; d.targets = d.visibility === "custom" ? cleanTargets(body.targets) : []; }
      if ("hidden" in body) d.hidden = !!body.hidden && d.visibility !== "family";
      save(); return { ok: true };
    }
    if (method === "DELETE") { getDoc(id, true); db.docs = db.docs.filter((x) => x.id !== id); save(); return { ok: true }; }
  }
  if (path === "/api/documents" && method === "POST") {
    const up = db.uploads[body.upload_id]; if (!up || up.user_id !== user.id) fail(400, "L'envoi a expiré, recommencez.");
    const id = nextId("docs");
    const vis = ["private", "family", "custom"].includes(body.visibility) ? body.visibility : "private";
    for (let i = 0; i < up.pages; i++) { const b = await getFile(`up-${body.upload_id}-${i + 1}`); if (b) await putFile(`doc-${id}-${i + 1}`, b); }
    if (up.mime === "application/pdf") await putFile(`doc-${id}-pdf`, await getFile(`up-${body.upload_id}-pdf`));
    db.docs.push({ id, owner_user_id: user.id, person_id: body.person_id, folder_id: body.folder_id, title: (body.title || "Document").slice(0, 150), doc_type: body.doc_type || "",
      fields: cleanFields(body.fields), year: body.year || "", mime: up.mime, pages: up.pages, size: up.size, ocr_text: up.text, visibility: vis,
      targets: vis === "custom" ? cleanTargets(body.targets) : [], hidden: !!body.hidden && vis !== "family",
      extra: leafIds(body.extra_folder_ids).filter((i) => i !== body.folder_id), keywords: cleanKw(body.keywords), created_at: new Date().toISOString().slice(0, 19).replace("T", " ") });
    delete db.uploads[body.upload_id]; save(); return { id };
  }

  // Notifications
  if (path === "/api/badges") {
    const notifs = db.notifs.filter((n) => n.member_id === user.member_id && !n.read).length;
    const chats = chatList(user, tree).reduce((a, c) => a + c.unread, 0);
    return { notifs, chats };
  }
  if (path === "/api/notifications" && method === "GET") {
    const reqs = db.requests.filter((r) => r.status === "pending" && db.docs.find((d) => d.id === r.doc_id)?.owner_user_id === user.id).map((r) => requestPublic(r, tree));
    const mine = db.requests.filter((r) => r.from_member === user.member_id).sort((a, b) => b.id - a.id).slice(0, 10).map((r) => requestPublic(r, tree));
    const list = db.notifs.filter((n) => n.member_id === user.member_id).sort((a, b) => b.at.localeCompare(a.at) || b.id - a.id).slice(0, 50);
    return { requests: reqs, my_requests: mine, notifications: list };
  }
  if (path === "/api/notifications/read") { db.notifs.forEach((n) => { if (n.member_id === user.member_id) n.read = true; }); save(); return { ok: true }; }

  // Demandes d'accès
  if (R(/^\/api\/documents\/(\d+)\/request$/) && method === "POST") {
    const d = db.docs.find((x) => x.id === Number(m[1]));
    if (!d || d.hidden) fail(404, "Document introuvable");
    if (canView(user, d, tree)) fail(400, "Vous voyez déjà ce document.");
    const reason = (body.reason || "").trim();
    if (reason.length < 3) fail(400, "Expliquez en quelques mots pourquoi vous en avez besoin.");
    if (db.requests.some((r) => r.doc_id === d.id && r.from_member === user.member_id && r.status === "pending")) fail(400, "Vous avez déjà une demande en attente pour ce document.");
    const duration = ["once", "7d", "always"].includes(body.duration) ? body.duration : "7d";
    const id = nextId("requests");
    db.requests.push({ id, doc_id: d.id, from_member: user.member_id, reason: reason.slice(0, 500), duration, status: "pending", at: nowS() });
    const owner = db.users.find((x) => x.id === d.owner_user_id);
    postSystem(dmOf(user.member_id, owner.member_id), user.member_id, "request", { request_id: id, text: reason.slice(0, 500) });
    notify(owner.member_id, "request", `${tree.m.get(user.member_id).first_name} demande à voir « ${d.title} »`, `#/chat/${dmOf(user.member_id, owner.member_id)}`, id);
    save(); return { id };
  }
  if (R(/^\/api\/requests\/(\d+)\/answer$/) && method === "POST") {
    const r = db.requests.find((x) => x.id === Number(m[1])); if (!r) fail(404, "Demande introuvable");
    const d = db.docs.find((x) => x.id === r.doc_id);
    if (!d || d.owner_user_id !== user.id) fail(403, "Seule la personne qui a ajouté le document peut répondre.");
    if (r.status !== "pending") fail(400, "Cette demande a déjà reçu une réponse.");
    r.answer = (body.message || "").trim().slice(0, 300); r.answered_at = nowS();
    if (body.accept) {
      const duration = ["once", "7d", "always"].includes(body.duration) ? body.duration : r.duration;
      const until = duration === "always" ? null : new Date(Date.now() + (duration === "once" ? 1 : 7) * 864e5).toISOString().slice(0, 19).replace("T", " ");
      db.grants = db.grants.filter((g) => !(g.doc_id === d.id && g.member_id === r.from_member));
      db.grants.push({ doc_id: d.id, member_id: r.from_member, until });
      r.status = "accepted"; r.until = until;
      notify(r.from_member, "answer", `${tree.m.get(user.member_id).first_name} a accepté : vous pouvez voir « ${d.title} »${until ? " jusqu'au " + frShort(until) : ""}`, `#/document/${d.id}`);
    } else {
      r.status = "refused";
      notify(r.from_member, "answer", `${tree.m.get(user.member_id).first_name} a refusé votre demande pour « ${d.title} »${r.answer ? " : « " + r.answer + " »" : ""}`, `#/document/${d.id}`);
    }
    postSystem(dmOf(user.member_id, r.from_member), user.member_id, "answer", { request_id: r.id, text: r.answer || "" });
    db.notifs.forEach((n) => { if (n.kind === "request" && n.ref === r.id) n.read = true; });
    save(); return { ok: true };
  }
  if (R(/^\/api\/documents\/(\d+)\/grants\/(\d+)$/) && method === "DELETE") {
    getDoc(Number(m[1]), true);
    db.grants = db.grants.filter((g) => !(g.doc_id === Number(m[1]) && g.member_id === Number(m[2]))); save(); return { ok: true };
  }

  // Naissance
  if (path === "/api/births" && method === "POST") {
    const g = (k) => (body instanceof FormData ? body.get(k) : body[k]);
    const first = (g("first_name") || "").trim(); if (!first) fail(400, "Le prénom du bébé est obligatoire.");
    const father_id = Number(g("father_id")) || null, mother_id = Number(g("mother_id")) || null;
    if (!father_id && !mother_id) fail(400, "Choisissez au moins un parent.");
    const id = nextId("members");
    const fa = tree.m.get(father_id), mo = tree.m.get(mother_id);
    db.members.push({ id, first_name: first, last_name: (g("last_name") || fa?.last_name || mo?.last_name || "").trim(), birth_name: "", sex: g("sex") || "", birth_date: g("birth_date") || "",
      birth_place: (g("birth_place") || "").trim(), death_date: "", deceased: false, notes: "", father_id, mother_id });
    if (fa && mo && !tree.spouses(father_id).has(mother_id)) db.unions.push({ id: nextId("unions"), a_id: father_id, b_id: mother_id });
    const names = [fa, mo].filter(Boolean).map((x) => x.first_name).join(" et ");
    const word = g("sex") === "F" ? "fille" : g("sex") === "M" ? "fils" : "enfant";
    const mid = nextId("messages");
    const photo = body instanceof FormData ? body.get("photo") : null;
    if (photo && photo.size) await putFile(`msg-${mid}`, await toJpeg(photo, 1600));
    const when = g("birth_date") ? ` le ${frShort(g("birth_date"))}` : "";
    db.messages.push({ id: mid, chat: "fam", from_member: user.member_id, kind: "birth", member_id: id, has_image: !!(photo && photo.size),
      text: (g("message") || "").trim() || `${first} est né${g("sex") === "F" ? "e" : ""}${when}${g("birth_place") ? " à " + g("birth_place").trim() : ""}.`, at: nowS() });
    for (const u of db.users) {
      if (u.member_id === user.member_id) continue;
      const isParent = u.member_id === father_id || u.member_id === mother_id;
      notify(u.member_id, "birth", isParent ? `${tree.m.get(user.member_id).first_name} a ajouté la naissance de ${first}. Vérifiez sa fiche.` : `Naissance : ${first}, ${word} de ${names}`, `#/personne/${id}`);
    }
    save(); return { id };
  }

  // Chat
  if (path === "/api/chats" && method === "GET") return chatList(user, tree);
  if (path === "/api/chats" && method === "POST") {
    const name = (body.name || "").trim(); if (!name) fail(400, "Donnez un nom au groupe.");
    const ids = [...new Set([user.member_id, ...(body.member_ids || []).map(Number)])].filter((i) => tree.m.has(i));
    if (ids.length < 2) fail(400, "Choisissez au moins une personne.");
    const id = nextId("chatgroups"); db.chatgroups.push({ id, name: name.slice(0, 60), member_ids: ids, created_by: user.member_id }); save();
    return { key: `grp:${id}` };
  }
  if (R(/^\/api\/chats\/([\w:-]+)\/image\/(\d+)$/)) {
    const c = chatInfo(m[1], user, tree); if (!c) fail(404, "Discussion introuvable");
    const msg = db.messages.find((x) => x.id === Number(m[2]) && x.chat === m[1]); if (!msg) fail(404, "Image introuvable");
    return (await getFile(`msg-${msg.id}`)) || fail(404, "Image introuvable");
  }
  if (R(/^\/api\/chats\/([\w:-]+)\/messages\/(\d+)(?:\/(pin|report|react))?$/)) {
    const key = m[1], id = Number(m[2]), act = m[3];
    if (!chatInfo(key, user, tree)) fail(404, "Discussion introuvable");
    const x = db.messages.find((y) => y.id === id && y.chat === key && !y.deleted); if (!x) fail(404, "Message introuvable");
    const stamp = () => { x.changed_at = new Date().toISOString(); };
    if (act === "pin") { x.pinned_at = body.pinned ? new Date().toISOString() : ""; stamp(); save(); return { ok: true }; }
    if (act === "report") return { ok: true };
    if (act === "react") { x.reacts = x.reacts || {}; const e = String(body.emoji || ""); if (!e || x.reacts[user.member_id] === e) delete x.reacts[user.member_id]; else x.reacts[user.member_id] = e; stamp(); save(); return { ok: true }; }
    if (method === "PUT") { if (x.from_member !== user.member_id) fail(403, "Vous ne pouvez modifier que vos propres messages."); x.text = String(body.text || "").trim(); x.edited = 1; stamp(); save(); return { ok: true }; }
    if (method === "DELETE") { if (x.from_member !== user.member_id && !user.is_admin) fail(403, "Vous ne pouvez supprimer que vos propres messages."); Object.assign(x, { text: "", has_image: false, doc_id: null, deleted: 1, pinned_at: "" }); stamp(); save(); return { ok: true }; }
  }
  if (R(/^\/api\/chats\/([\w:-]+)$/)) {
    const key = m[1]; const c = chatInfo(key, user, tree); if (!c) fail(404, "Discussion introuvable");
    if (method === "GET") {
      const msgs = db.messages.filter((x) => x.chat === key).sort((a, b) => a.id - b.id).slice(-200);
      const last = msgs.length ? msgs[msgs.length - 1].id : 0;
      const rd = db.reads.find((r) => r.member_id === user.member_id && r.chat === key);
      if (rd) rd.last = last; else db.reads.push({ member_id: user.member_id, chat: key, last });
      save();
      const all = db.messages.filter((x) => x.chat === key);
      const rev = all.map((x) => x.changed_at || "").sort().pop() || "";
      const pinned = all.filter((x) => x.pinned_at && !x.deleted).sort((a, b) => (b.pinned_at > a.pinned_at ? 1 : -1)).slice(0, 3)
        .map((p) => ({ id: p.id, from_name: tree.m.get(p.from_member)?.first_name || "?", text: p.text.slice(0, 140) || (p.has_image ? "📷 Photo" : "📄 Document") }));
      return { key, name: c.name, kind: c.kind, members: [...c.members], rev, pinned, seen: 0, messages: msgs.map((x) => messagePublic(x, user, tree)) };
    }
    if (method === "POST") {
      const g = (k) => (body instanceof FormData ? body.get(k) : body[k]);
      const text = (g("text") || "").trim().slice(0, 4000);
      const docId = Number(g("doc_id")) || null;
      const img = body instanceof FormData ? body.get("image") : null;
      if (!text && !docId && !(img && img.size)) fail(400, "Message vide.");
      if (docId) { const d = db.docs.find((x) => x.id === docId); if (!d || !canView(user, d, tree)) fail(404, "Document introuvable"); }
      const id = nextId("messages");
      if (img && img.size) await putFile(`msg-${id}`, await toJpeg(img, 1600));
      const rt = Number(g("reply_to")) || null;
      db.messages.push({ id, chat: key, from_member: user.member_id, text, kind: "text", doc_id: docId, has_image: !!(img && img.size), at: nowS(),
        reply_to: rt && db.messages.some((y) => y.id === rt && y.chat === key) ? rt : null });
      const rd = db.reads.find((r) => r.member_id === user.member_id && r.chat === key);
      if (rd) rd.last = id; else db.reads.push({ member_id: user.member_id, chat: key, last: id });
      save(); return { id };
    }
  }

  // Scanner et envoi
  if (path === "/api/scan/detect") { const bmp = await loadBitmap(body.get("image")); return { quad: detectQuad(bmp) }; }
  if (path === "/api/scan/process") {
    const qd = body.get("quad") ? JSON.parse(body.get("quad")) : null;
    return processImage(body.get("image"), qd, body.get("mode") || "color");
  }
  if (path === "/api/uploads") {
    const files = body.getAll("files");
    const uid = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, "0")).join("");
    const first = files[0]?.name || "fichier";
    let pages = 0, size = 0, text = "", mime = "image/jpeg";
    if (files.length === 1 && (files[0].type === "application/pdf" || /\.pdf$/i.test(first))) {
      mime = "application/pdf"; pages = 1; size = files[0].size;
      await putFile(`up-${uid}-pdf`, files[0]);
    } else {
      for (const f of files.slice(0, 30)) {
        let j;
        try {
          j = await toJpeg(f);
          if (!/^scan-page-/.test(f.name || "")) {
            // Photo importée : on recadre la feuille si on la trouve.
            const q = detectQuad(await loadBitmap(j));
            if (q) j = await processImage(j, q, "color");
          }
        } catch { fail(400, `« ${f.name} » n'est ni une image ni un PDF lisible.`); }
        pages++; size += j.size; await putFile(`up-${uid}-${pages}`, j);
        if (pages <= 2) text += "\n" + (await ocr(j));
      }
    }
    const s = analyze(text, db.members, first);
    const f = db.folders.find((x) => x.slug === s.folder_slug) || db.folders.find((x) => x.slug === "divers");
    s.folder_id = f.id;
    if (!s.person_id) { s.person_id = user.member_id; s.person_confidence = 0.3; }
    s.visibility = defaultVis(user, f);
    db.uploads[uid] = { user_id: user.id, pages, size, mime, text }; save();
    return { upload_id: uid, pages, filename: first, text_found: !!text.trim(), suggestion: s };
  }
  // Lecture « en arrière-plan » : dans la démo, elle est faite tout de suite et le document est rangé.
  if (path === "/api/uploads/background") {
    const all = body.getAll("files");
    const groups = all.every((f) => /^scan-page-/.test(f.name || "")) ? [all] : all.map((f) => [f]);
    const out = [];
    for (const g of groups) {
      const fd = new FormData(); g.forEach((f) => fd.append("files", f, f.name));
      const r = await handle("POST", "/api/uploads", fd); const sg = r.suggestion;
      const d = await handle("POST", "/api/documents", { upload_id: r.upload_id, title: sg.title, folder_id: sg.folder_id, person_id: sg.person_id,
        doc_type: sg.doc_type, year: sg.year || "", fields: sg.fields || {}, visibility: "private", targets: [] });
      const dd = db.docs.find((x) => x.id === d.id); if (dd) dd.review = true;   // à confirmer, comme sur le vrai serveur
      db.jobs = db.jobs || {};
      db.jobs[r.upload_id] = { user_id: user.id, state: "filed", filename: r.filename, doc_id: d.id }; save();
      out.push({ upload_id: r.upload_id, state: "processing", filename: r.filename });
    }
    return { ...out[0], uploads: out };
  }
  if (path === "/api/uploads/pending") return [];
  if (R(/^\/api\/uploads\/(\w+)\/status$/)) {
    const j = (db.jobs || {})[m[1]]; if (!j || j.user_id !== user.id) fail(404, "Ce document n'est plus en attente.");
    return { upload_id: m[1], state: j.state, filename: j.filename, doc_id: j.doc_id, chosen: false };
  }
  if (method === "POST" && R(/^\/api\/uploads\/(\w+)\/choice$/)) {
    const j = (db.jobs || {})[m[1]]; if (!j || j.user_id !== user.id) fail(404, "Ce document n'est plus en attente.");
    await handle("PATCH", `/api/documents/${j.doc_id}`, body);
    const dd = db.docs.find((x) => x.id === j.doc_id); if (dd) { dd.review = false; save(); }
    return { state: "filed", doc_id: j.doc_id };
  }
  if (method === "DELETE" && R(/^\/api\/uploads\/(\w+)$/)) { if (db.jobs) delete db.jobs[m[1]]; save(); return { ok: true }; }
  if (R(/^\/api\/uploads\/(\w+)\/preview$/)) return (await getFile(`up-${m[1]}-1`)) || fail(404, "Aperçu indisponible pour un PDF dans la démo.");

  // Réglages
  if (path === "/api/settings/defaults" && method === "GET") {
    return db.folders.filter((f) => !f.parent_id).map((t) => ({ id: t.id, name: t.name, children: db.folders.filter((s) => s.parent_id === t.id).map((s) => { const dv = defaultVis(user, s); return { id: s.id, name: s.name, value: fmtVis(dv.visibility, dv.targets) }; }) }));
  }
  if (path === "/api/settings/defaults" && method === "PUT") {
    for (const [fid, v] of Object.entries(body.values)) {
      const [vis, t] = parseVis(String(v));
      db.user_defaults = db.user_defaults.filter((r) => !(r.user_id === user.id && r.folder_id === Number(fid)));
      db.user_defaults.push({ user_id: user.id, folder_id: Number(fid), visibility: fmtVis(vis, cleanTargets(t)) });
    }
    save(); return { ok: true };
  }
  if (path === "/api/groups" && method === "GET") {
    const rel = Object.entries(RELATION_GROUPS).map(([k, name]) => ({ key: k, name, member_ids: [...tree.group(k, user.member_id)].sort((a, b) => a - b) })).filter((g) => g.member_ids.length);
    return { relations: rel, custom: db.groups.filter((g) => g.owner_user_id === user.id) };
  }
  if (path === "/api/groups" && method === "POST") { const id = nextId("groups"); db.groups.push({ id, owner_user_id: user.id, name: body.name.slice(0, 60), member_ids: [...new Set(body.member_ids)] }); save(); return { id }; }
  if (R(/^\/api\/groups\/(\d+)$/) && method === "DELETE") { db.groups = db.groups.filter((g) => !(g.id === Number(m[1]) && g.owner_user_id === user.id)); save(); return { ok: true }; }

  fail(404, "Introuvable");
}
