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
if (!html.includes("capacitor.js")) html = html.replace("</head>", '  <script src="capacitor.js"></script>\n</head>');
html = html.replace('<script type="module" src="js/app.js"></script>',
  '<script>window.MIFF_DEMO = localStorage.getItem("miff-mode") === "demo" ? 1 : 0;</script>\n<script type="module" src="js/app.js"></script>');
// Adresse proposée au premier lancement (le serveur de la famille), modifiable par la personne.
if (process.env.MEMODOC_SERVER) html = html.replace("</head>", `  <script>window.MEMODOC_SERVER = ${JSON.stringify(process.env.MEMODOC_SERVER)};</script>\n</head>`);
writeFileSync(out + "index.html", html);
console.log("www/ prêt");
