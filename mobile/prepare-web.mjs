// Copie l'appli web (../web) dans www/ pour l'embarquer dans les applis Apple et Android.
import { cpSync, existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
const out = new URL("./www/", import.meta.url).pathname;
if (existsSync(out)) rmSync(out, { recursive: true });
cpSync(new URL("../web/", import.meta.url).pathname, out, { recursive: true });
rmSync(out + "sw.js", { force: true }); // pas de service worker dans l'appli : tout est déjà dans le téléphone
// Mode démo intégré (famille d'exemple, sans serveur) : pour essayer l'appli et pour les testeurs des stores.
cpSync(new URL("../demo/js/", import.meta.url).pathname, out + "js/demo/", { recursive: true });
cpSync(new URL("../demo/vendor/", import.meta.url).pathname, out + "vendor/", { recursive: true });
let html = readFileSync(out + "index.html", "utf8");
// Le cœur de Capacitor (registerPlugin) doit être copié à côté, sinon Face ID, notifications et partage ne marchent pas.
const core = new URL("./node_modules/@capacitor/core/dist/capacitor.js", import.meta.url).pathname;
if (existsSync(core)) cpSync(core, out + "capacitor.js");
if (!html.includes("capacitor.js")) html = html.replace("</head>", '  <script src="capacitor.js"></script>\n</head>');
// Mise à jour sans passer par TestFlight : au lancement, l'appli prend l'écran (js + css) le plus récent
// sur le serveur de la famille. Sans réseau (ou en mode démo), elle utilise la copie embarquée.
const BOOT = `(function () {
  var demo = localStorage.getItem("miff-mode") === "demo";
  var s = localStorage.getItem("miff-server");
  if (s === null) s = window.MEMODOC_SERVER || "https://memodoc-production.up.railway.app";
  s = (s || "").replace(/\\/+$/, "");
  function add(src) { var e = document.createElement("script"); e.type = "module"; e.src = src; document.body.appendChild(e); return e; }
  var done = false;
  function local() { if (done) return; done = true; window.MIFF_LIVE = ""; add("js/app.js"); }
  if (demo || !/^https:\\/\\//.test(s) || localStorage.getItem("miff-live") === "off") return local();
  var t = setTimeout(local, 3500);
  fetch(s + "/js/app.js", { cache: "no-cache" }).then(function (r) {
    if (!r.ok || done) throw 0;
    done = true; clearTimeout(t); window.MIFF_LIVE = s;
    var l = document.createElement("link"); l.rel = "stylesheet"; l.href = s + "/css/app.css"; document.head.appendChild(l);
    add(s + "/js/app.js").onerror = function () { done = false; local(); };
  }).catch(function () { clearTimeout(t); local(); });
})();`;
html = html.replace('<script type="module" src="js/app.js"></script>',
  '<script>window.MIFF_DEMO = localStorage.getItem("miff-mode") === "demo" ? 1 : 0;</script>\n<script>' + BOOT + '</script>');
// Adresse proposée au premier lancement (le serveur de la famille), modifiable par la personne.
if (process.env.MEMODOC_SERVER) html = html.replace("</head>", `  <script>window.MEMODOC_SERVER = ${JSON.stringify(process.env.MEMODOC_SERVER)};</script>\n</head>`);
writeFileSync(out + "index.html", html);
console.log("www/ prêt");
