/*
 * LabExchange: what the trial edition's two apps pass between them — the shop's app (staff) and the customer app.
 * In the service this is the server (server/customer-api.js); in the trial it is a set of small records:
 *
 *   shop.<code>            the center's name (written by the shop's app)
 *   acc.<id>               a customer account (a hash of the address, main center)
 *   lnk.<account>.<shop>   which record of the shop the account is
 *   req.<account>          a registration the shop's app turns into a record at once (with the name given), then deletes
 *   inv.<hash>             an invite code (only its SHA-256)
 *   code.<hash>            the last sign-in code mailed to an address (only its SHA-256), tkt.<hash> a signup ticket
 *   mail.<time>            the trial mailbox (what the service would mail)
 *   view.<shop>.<customer> what the customer may see of their record (staff notes and prices left out), published by the
 *                          shop's app: the customer app reads only this, never the shop's data
 *
 * The records live in this browser (localStorage, shared by its tabs, which hear each other's changes). In a Claude
 * artifact that declares `db`, they are also kept in the viewer's own private part of the artifact's database
 * (data/users/<id>): then the shop's app and the customer app share them wherever the same person opens them (another
 * tab, another device, the customer artifact that embeds this one). A record written while the database cannot be
 * reached is sent when it can.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.LabExchange = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  /**
   * storage: getItem/setItem/removeItem (localStorage). Returns the record store; connect(db, collectionPath) adds the
   * database copy (the `db` capability's namespace, or anything with the same collection/doc/onSnapshot/set/delete).
   */
  function createExchange({ storage, key = "lab.cx.v1" } = {}) {
    const PK = key + ".pending", SK = key + ".synced";
    const readJ = (k, d) => { try { return JSON.parse(storage.getItem(k) || "null") || d; } catch (e) { return d; } };
    let map = readJ(key, {}), pending = readJ(PK, {});   // pending: id → "put" | "del", not yet in the database
    const listeners = new Set();
    let col = null, live = false, mode = "device";
    const chains = new Map();   // one write at a time per document

    const save = () => { try { storage.setItem(key, JSON.stringify(map)); storage.setItem(PK, JSON.stringify(pending)); } catch (e) { /* full: kept in memory */ } };
    const emit = () => listeners.forEach((f) => { try { f(); } catch (e) { console.error(e); } });
    const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    function send(id) {
      if (!col || !live) return;
      const run = async () => {
        const what = pending[id]; if (!what) return;
        const rec = map[id];
        try {
          if (what === "del" || !rec) await col.doc(id).delete(); else await col.doc(id).set(JSON.parse(JSON.stringify(rec)));
          if (pending[id] === what && (what === "del" || same(map[id], rec))) { delete pending[id]; save(); }
        } catch (e) { console.warn("exchange", id, e && (e.code || e.message)); }
      };
      const p = (chains.get(id) || Promise.resolve()).then(run, run);
      chains.set(id, p);
      return p;
    }
    const api = {
      get: (id) => (map[id] ? JSON.parse(JSON.stringify(map[id])) : null),
      list: (prefix) => Object.keys(map).filter((k) => k.startsWith(prefix)).sort().map((k) => api.get(k)),
      put(rec) {
        if (!rec || !rec.id) throw new Error("record without id");
        if (same(map[rec.id], rec)) return;
        map[rec.id] = JSON.parse(JSON.stringify(rec)); pending[rec.id] = "put"; save(); emit(); send(rec.id);
      },
      del(id) { if (!map[id]) return; delete map[id]; pending[id] = "del"; save(); emit(); send(id); },
      onChange(f) { listeners.add(f); return () => listeners.delete(f); },
      /** "device" (this browser only) or "account" (the viewer's part of the artifact's database). */
      mode: () => mode,
      /** Another tab of this browser changed the records (the storage event): read them again. */
      reload() { const m = readJ(key, {}); if (!same(m, map)) { map = m; pending = readJ(PK, {}); emit(); } },
      /** Keep the records in a database collection too (see the header). */
      connect(db, path) {
        col = db.collection(path);
        const first = storage.getItem(SK) !== "1";
        return new Promise((resolve) => {
          const done = setTimeout(() => resolve(false), 10000);
          col.onSnapshot((snap) => {
            if (snap.metadata && snap.metadata.fromCache) return;   // only what the database confirmed decides
            const remote = {};
            for (const d of snap.docs) remote[d.id] = d.data();
            if (first && !live) for (const id of Object.keys(map)) if (!remote[id]) pending[id] = "put";   // this browser's records before the database: sent
            let changed = false;
            for (const id of Object.keys(remote)) if (!pending[id] && !same(map[id], remote[id])) { map[id] = JSON.parse(JSON.stringify(remote[id])); changed = true; }
            for (const id of Object.keys(map)) if (!remote[id] && !pending[id]) { delete map[id]; changed = true; }   // deleted elsewhere
            if (!live) { live = true; mode = "account"; try { storage.setItem(SK, "1"); } catch (e) { /* ignore */ } Object.keys(pending).forEach(send); clearTimeout(done); resolve(true); }
            save(); if (changed) emit();
          }, (e) => { console.warn("exchange db", e && e.code); clearTimeout(done); resolve(false); });
        });
      },
      /** Wait for the writes in flight (tests). */
      flush: () => Promise.all([...chains.values()])
    };
    return api;
  }

  /** This page's exchange: localStorage, its tabs, and the artifact's database when the page has one. */
  let shared = null;
  function browserExchange() {
    if (shared) return shared;
    const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
    let storage; try { storage = window.localStorage; storage.setItem("__x", "1"); storage.removeItem("__x"); } catch (e) { storage = mem(); }
    shared = createExchange({ storage });
    window.addEventListener("storage", (e) => { if (e.key === "lab.cx.v1") shared.reload(); });
    shared.ready = (async () => {
      try {
        if (!window.claude || typeof window.claude.use !== "function") return false;
        const [db, user] = await Promise.all([window.claude.use("db"), window.claude.use("user")]);
        const id = db && user && (await user.id());
        if (!id) return false;
        return await shared.connect(db, `data/users/${id}`);
      } catch (e) { console.warn("exchange", e); return false; }
    })();
    return shared;
  }

  return { createExchange, browserExchange };
});
