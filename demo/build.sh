#!/bin/sh
# Construit la version de démonstration (site statique, sans NAS) dans demo/dist.
set -e
cd "$(dirname "$0")"
rm -rf dist && mkdir -p dist/js/demo
cp -r ../web/* dist/
cp js/*.js dist/js/demo/
cp -r vendor dist/vendor
sed -i 's#<script type="module" src="js/app.js"></script>#<script>window.MIFF_DEMO = 1;</script>\n<script type="module" src="js/app.js"></script>#' dist/index.html
sed -i 's#<title>MemoDoc</title>#<title>MemoDoc – démo</title>#' dist/index.html
# Numéro de version sur chaque fichier : le navigateur prend toujours la dernière version après une mise à jour.
V=$(date +%s)
sed -i "s#href=\"css/app.css\"#href=\"css/app.css?v=$V\"#; s#src=\"js/app.js\"#src=\"js/app.js?v=$V\"#" dist/index.html
find dist/js -name '*.js' -exec sed -i -E "s#(from |import\()\"(\./[^\"?]+\.js)\"#\1\"\2?v=$V\"#g" {} +
cat > dist/_headers <<'H'
/*
  X-Content-Type-Options: nosniff
  Referrer-Policy: same-origin
  Permissions-Policy: camera=(self)
/sw.js
  Cache-Control: no-cache
/index.html
  Cache-Control: no-cache
/vendor/*
  Cache-Control: public, max-age=604800
H
echo "Démo prête dans demo/dist"
cat > dist/netlify.toml <<'T'
[build]
  publish = "."
  command = ""
T
