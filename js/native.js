// Pont vers les modules iPhone (Face ID, notifications, partage).
// Le fichier capacitor.js n'était pas embarqué dans l'appli : sans lui, window.Capacitor.registerPlugin
// manque et ces modules ne répondent jamais. On le recrée ici à partir du pont natif, qui est toujours là.
const cap = window.Capacitor;
if (cap && !cap.registerPlugin && cap.nativePromise) {
  cap.registerPlugin = (name) => new Proxy({}, {
    get(_, m) {
      if (typeof m !== "string" || m === "then") return undefined;
      if (m === "addListener") return (ev, cb) => {
        const h = cap.addListener(name, ev, cb);
        return Object.assign(Promise.resolve(h), h);
      };
      if (m === "removeAllListeners") return () => Promise.resolve();
      return (opts = {}) => cap.nativePromise(name, m, opts);
    },
  });
  cap.__memodocPont = true;
}
