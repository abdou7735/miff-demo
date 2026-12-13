"""Envoyer le dernier build iPhone aux testeurs externes (groupe « Famille ») et le soumettre à la revue bêta d'Apple.

Variables : KEY_ID, ISSUER, P8 (clé App Store Connect). ATTENDRE=minutes à attendre que le build soit prêt (après un envoi)."""
import os, sys, time
import jwt, requests

A = "https://api.appstoreconnect.apple.com/v1"


def headers():
    tok = jwt.encode({"iss": os.environ["ISSUER"], "iat": int(time.time()), "exp": int(time.time()) + 900, "aud": "appstoreconnect-v1"},
                     os.environ["P8"], algorithm="ES256", headers={"kid": os.environ["KEY_ID"]})
    return {"Authorization": f"Bearer {tok}", "Content-Type": "application/json"}


def get(path, **params):
    r = requests.get(A + path, params=params, headers=headers(), timeout=60)
    r.raise_for_status()
    return r.json()


def send(method, path, body):
    r = requests.request(method, A + path, json=body, headers=headers(), timeout=60)
    print(" ", method, path, "->", r.status_code, r.text[:300].replace("\n", " ") if r.status_code >= 300 else "")
    return r


app = get("/apps", **{"filter[bundleId]": "fr.memodoc.famille"})["data"][0]["id"]
groups = get(f"/apps/{app}/betaGroups")["data"]
grp = next((g for g in groups if g["attributes"]["name"].lower() == "famille"), None) or next(g for g in groups if not g["attributes"].get("isInternalGroup"))
print("groupe :", grp["attributes"]["name"])

wait = int(os.environ.get("ATTENDRE") or 0) * 60
deadline = time.time() + wait
while True:
    builds = get("/builds", **{"filter[app]": app, "sort": "-uploadedDate", "limit": 5, "fields[builds]": "version,processingState,uploadedDate,usesNonExemptEncryption,expired"})["data"]
    for b in builds:
        a = b["attributes"]; print("build", a["version"], a["processingState"], a["uploadedDate"])
    want = os.environ.get("VERSION") or ""
    latest = next((x for x in builds if x["attributes"]["version"] == want), None) if want else builds[0]
    if (latest and latest["attributes"]["processingState"] == "VALID") or time.time() > deadline:
        break
    print("… Apple prépare encore le build, on attend 60 s")
    time.sleep(60)

b = next((x for x in builds if x["attributes"]["processingState"] == "VALID" and not x["attributes"].get("expired")
           and (not os.environ.get("VERSION") or x["attributes"]["version"] == os.environ["VERSION"])), None)
if not b:
    sys.exit("Aucun build prêt.")
bid, ver = b["id"], b["attributes"]["version"]
print("build choisi :", ver)

# Chiffrement : l'appli n'utilise que le HTTPS standard (exempté).
if b["attributes"].get("usesNonExemptEncryption") is None:
    send("PATCH", f"/builds/{bid}", {"data": {"type": "builds", "id": bid, "attributes": {"usesNonExemptEncryption": False}}})

# « Quoi de neuf » (demandé pour les testeurs externes).
locs = get(f"/builds/{bid}/betaBuildLocalizations")["data"]
if not locs:
    send("POST", "/betaBuildLocalizations", {"data": {"type": "betaBuildLocalizations", "attributes": {"locale": "fr-FR", "whatsNew": "Améliorations du chat, notifications sur le téléphone et corrections."},
                                                      "relationships": {"build": {"data": {"type": "builds", "id": bid}}}}})

# Donner le build au groupe Famille.
send("POST", f"/betaGroups/{grp['id']}/relationships/builds", {"data": [{"type": "builds", "id": bid}]})

# Revue bêta d'Apple (obligatoire pour les testeurs externes).
st = get(f"/builds/{bid}/buildBetaDetail")["data"]["attributes"]
print("état externe :", st.get("externalBuildState"), "| interne :", st.get("internalBuildState"))
if st.get("externalBuildState") in ("READY_FOR_BETA_SUBMISSION", "MISSING_EXPORT_COMPLIANCE", None):
    r = send("POST", "/betaAppReviewSubmissions", {"data": {"type": "betaAppReviewSubmissions", "relationships": {"build": {"data": {"type": "builds", "id": bid}}}}})
    if r.status_code >= 300 and "already" not in r.text.lower():
        print("La soumission a échoué : voir le message ci-dessus.")
st = get(f"/builds/{bid}/buildBetaDetail")["data"]["attributes"]
print("état externe après :", st.get("externalBuildState"))
