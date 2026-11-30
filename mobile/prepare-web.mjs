// Copie l'appli web (../web) dans www/ pour l'embarquer dans les applis Apple et Android.
import { cpSync, existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
const out = new URL("./www/", import.meta.url).pathname;
if (existsSync(out)) rmSync(out, { recursive: true });
cpSync(new URL("../web/", import.meta.url).pathname, out, { recursive: true });
rmSync(out + "sw.js", { force: true }); // pas de service worker dans l'appli : tout est déjà dans le téléphone
let html = readFileSync(out + "index.html", "utf8");
if (!html.includes("capacitor.js")) html = html.replace("</head>", '  <script src="capacitor.js"></script>\n</head>');
writeFileSync(out + "index.html", html);
console.log("www/ prêt");
