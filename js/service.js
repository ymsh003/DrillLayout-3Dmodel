/*
 * Service mode: the app served by the service (server/), which marks the page with <meta name="lab-service">.
 * Without the marker (a file, the artifact, a static host) everything stays on the device as before (js/auth.js
 * createLocal, localStorage).
 *
 *  LabService.api(method, url, body)   JSON API call with the CSRF header; errors carry .status (0 = no connection)
 *  LabService.createAuth()             the account interface of js/auth.js createLocal, backed by the server
 *  LabSync                              the shop's data: loaded at sign-in into the store in memory (nothing personal
 *                                       is written to this device), each change sent to the server within 0.4 s,
 *                                       other devices' changes fetched every 15 s and when the tab comes back.
 *
 * Two devices that change the same record: the first to reach the server wins; the other is told and shown the
 * stored version (each record has a revision; the server refuses a change made from an older one).
 */
(() => {
  "use strict";
  const on = !!document.querySelector('meta[name="lab-service"]');
  let onUnauthorized = () => {};

  async function api(method, url, body) {
    let r;
    try {
      r = await fetch(url, { method, credentials: "same-origin", cache: "no-store",
        headers: { "Content-Type": "application/json", "X-Lab": "1" }, body: body === undefined ? undefined : JSON.stringify(body) });
    } catch (e) { const err = new Error("サーバーに接続できません。通信の状態を確認してください"); err.status = 0; throw err; }
    let j = null; try { j = await r.json(); } catch (e) { /* not JSON */ }
    if (!r.ok) {
      const err = new Error((j && j.error) || `サーバーで問題が起きました（${r.status}）`); err.status = r.status;
      if (r.status === 401 && !/^\/api\/(login|signup|me|elevate|password)$/.test(url) && !url.startsWith("/api/c/")) onUnauthorized(err);
      throw err;
    }
    return j;
  }

  // ------------------------------------------------------------------ accounts (same interface as createLocal)
  function createAuth() {
    let current = null, shop = { code: "", name: "", idleMin: 30 }, elevLeft = 0, elevAt = 0, users = [], cfg = { signup: "closed" }, lastTouch = 0;
    let terms = null;   // { current, effective, agreed, agreedAt, agreedBy } of the shop
    const setMe = (m) => { current = m.user; shop = { ...m.shop }; elevLeft = m.elevatedLeft || 0; elevAt = Date.now(); if (m.terms) terms = m.terms; return current; };
    const left = () => Math.max(0, elevLeft - (Date.now() - elevAt));
    const remember = (code) => { try { localStorage.setItem("lab.shopCode", code); } catch (e) { /* ignore */ } };
    const self = {
      kind: "service",
      get shop() { return { ...shop }; },
      config: () => cfg,
      lastShopCode: () => { try { return localStorage.getItem("lab.shopCode") || ""; } catch (e) { return ""; } },
      needsSetup: () => false,
      users: () => users.slice(),
      current: () => current,
      resume: () => null,
      /** The server's settings (the customer app needs them without any staff session). */
      async loadConfig() { try { cfg = await api("GET", "/api/config"); } catch (e) { /* offline: sign-in says so */ } return cfg; },
      /** At page load: the server's settings and the session of this browser, if any. */
      async boot() {
        await self.loadConfig();
        try { return setMe(await api("GET", "/api/me")); } catch (e) { current = null; return null; }
      },
      /** The terms the shop agreed to, and whether a master must agree to a newer version before going on. */
      terms: () => terms,
      termsDue: () => !!current && current.role === "master" && !!terms && terms.agreed !== terms.current,
      async agreeTerms() { setMe(await api("POST", "/api/terms/agree", { version: terms && terms.current })); },
      async signup(f) {
        await api("POST", "/api/signup", { shopCode: f.shopCode, shopName: f.shopName, name: f.name, password: f.password, signupCode: f.signupCode, agree: !!f.agree, termsVersion: cfg.terms && cfg.terms.version });
        remember(String(f.shopCode).trim().toLowerCase());
        return setMe(await api("GET", "/api/me"));
      },
      async signIn(shopCode, name, password, opt = {}) {
        await api("POST", "/api/login", { shopCode, name, password, admin: !!opt.admin });
        remember(String(shopCode).trim().toLowerCase());
        return setMe(await api("GET", "/api/me"));
      },
      async elevate(password) { setMe(await api("POST", "/api/elevate", { password })); },
      elevated: () => !!current && current.role === "master" && left() > 0,
      elevatedLeft: left,
      touchAdmin() { if (left() > 0) api("POST", "/api/admin/touch").then(setMe).catch(() => {}); },
      leaveAdmin() { if (elevLeft) { elevLeft = 0; api("POST", "/api/admin/leave").catch(() => {}); } },
      touch() { if (!current || Date.now() - lastTouch < 60000) return; lastTouch = Date.now(); api("POST", "/api/touch").then(setMe).catch(() => {}); },
      idleExpired: (lastInput) => !!current && Date.now() - lastInput > (shop.idleMin || 30) * 60000,
      signOut() { if (current) api("POST", "/api/logout").catch(() => {}); current = null; elevLeft = 0; users = []; },
      async loadUsers() { users = (await api("GET", "/api/admin/users")).users; return users; },
      async addUser(f) { const r = await api("POST", "/api/admin/users", f); await self.loadUsers(); return r.user; },
      async setRole(id, role) { await api("PATCH", `/api/admin/users/${encodeURIComponent(id)}`, { role }); setMe(await api("GET", "/api/me")); if (self.elevated()) await self.loadUsers(); },
      async setPerms(id, perms) { await api("PATCH", `/api/admin/users/${encodeURIComponent(id)}`, { perms }); setMe(await api("GET", "/api/me")); await self.loadUsers(); },
      async setDisabled(id, off) { await api("PATCH", `/api/admin/users/${encodeURIComponent(id)}`, { disabled: !!off }); await self.loadUsers(); },
      async removeUser(id) { await api("DELETE", `/api/admin/users/${encodeURIComponent(id)}`); await self.loadUsers(); },
      async resetPassword(id, password) { await api("PATCH", `/api/admin/users/${encodeURIComponent(id)}`, { password }); await self.loadUsers(); },
      async changeOwnPassword(oldPassword, newPassword) { await api("POST", "/api/password", { oldPassword, newPassword }); },
      async setShop(p) { const r = await api("PATCH", "/api/admin/shop", p); shop = { ...shop, ...r.shop }; },
      record() { /* the server keeps its own record of what is done */ },
      async log() { return (await api("GET", "/api/admin/log")).log; },
      async exportData() { return api("GET", "/api/admin/export"); },
      async importData(data, replace) { return (await api("POST", "/api/admin/import", { data, mode: replace ? "replace" : "merge" })).imported; },
      customers: createCustomers(() => cfg)
    };
    return self;
  }

  const b64 = (buf) => { let t = ""; for (const x of new Uint8Array(buf)) t += String.fromCharCode(x); return btoa(t).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); };
  const unb64 = (str) => Uint8Array.from(atob(String(str).replace(/-/g, "+").replace(/_/g, "/") + "===".slice((String(str).length + 3) % 4)), (ch) => ch.charCodeAt(0));
  /** The customer app on the server (server/customer-api.js): the same interface as js/customer-local.js (the trial). */
  function createCustomers(cfg) {
    const app = (id) => `/api/customers/${encodeURIComponent(id)}/app`;
    const HINT = "lab.cust";   // this browser had a customer signed in: ask the server at start (the cookie itself is HttpOnly)
    const hint = (on) => { try { if (on) localStorage.setItem(HINT, "1"); else localStorage.removeItem(HINT); } catch (e) { /* ignore */ } };
    return {
      kind: "service",
      invite: (id) => api("POST", app(id)),
      appState: (id) => api("GET", app(id)),
      unlink: (id) => api("DELETE", app(id)),
      joinByNo: (id, no) => api("PUT", app(id), { no }),
      termsVersion: () => { const c = cfg(); return (c && c.customerTerms && c.customerTerms.version) || ""; },
      devMail: () => !!(cfg() && cfg().devMail),
      start: (email) => api("POST", "/api/c/code", { email }),
      async enter(email, code) { const r = await api("POST", "/api/c/enter", { email, code }); if (r.state === "in") hint(true); return r; },
      async register(f) { const r = await api("POST", "/api/c/register", { ...f, agree: !!f.agree, termsVersion: this.termsVersion() }); hint(true); return r; },
      shops: async (q) => (await api("GET", `/api/c/shops?q=${encodeURIComponent(q || "")}`)).shops,
      setMain: (code, name) => api("POST", "/api/c/main", { shop: code, ...(name || {}) }),
      async deleteAccount() { await api("DELETE", "/api/c/account"); hint(false); },
      async logout() { hint(false); await api("POST", "/api/c/logout").catch(() => {}); },
      async me() {
        let had = false; try { had = !!localStorage.getItem(HINT); } catch (e) { /* ignore */ }
        if (!had) return null;
        try { return await api("GET", "/api/c/me"); } catch (e) { if (e.status === 401) { hint(false); return null; } throw e; }
      },
      data: (code) => api("GET", `/api/c/data?shop=${encodeURIComponent(code || "")}`),
      link: (code) => api("POST", "/api/c/link", { code }),
      // passkeys (WebAuthn): Face ID, a fingerprint or the screen lock instead of a mailed code
      passkey: {
        /** Passkeys work here: a secure page, the browser has WebAuthn, and we are not in a frame that forbids it. */
        supported: () => !!(window.PublicKeyCredential && navigator.credentials && window.isSecureContext),
        async make() {
          const o = (await api("POST", "/api/c/passkey/new")).publicKey;
          const cred = await navigator.credentials.create({ publicKey: { ...o, challenge: unb64(o.challenge), user: { ...o.user, id: unb64(o.user.id) },
            excludeCredentials: o.excludeCredentials.map((x) => ({ ...x, id: unb64(x.id) })) } });
          const r = cred.response, pk = r.getPublicKey && r.getPublicKey();
          if (!pk) throw new Error("この端末のパスキーは、このサービスでは使えません");
          return api("POST", "/api/c/passkey", { id: cred.id, clientDataJSON: b64(r.clientDataJSON), authenticatorData: b64(r.getAuthenticatorData()), publicKey: b64(pk), alg: r.getPublicKeyAlgorithm() });
        },
        /** Sign in. conditional: offered in the address field's autofill (aborted with signal). */
        async enter({ conditional = false, signal } = {}) {
          const o = (await api("POST", "/api/c/passkey/begin")).publicKey;
          const cred = await navigator.credentials.get({ publicKey: { ...o, challenge: unb64(o.challenge) }, ...(conditional ? { mediation: "conditional" } : {}), ...(signal ? { signal } : {}) });
          if (!cred) return null;
          const r = cred.response;
          const out = await api("POST", "/api/c/passkey/enter", { id: cred.id, clientDataJSON: b64(r.clientDataJSON), authenticatorData: b64(r.authenticatorData), signature: b64(r.signature) });
          hint(true); return out;
        },
        async autofill() { try { return !!(window.PublicKeyCredential && PublicKeyCredential.isConditionalMediationAvailable && await PublicKeyCredential.isConditionalMediationAvailable()); } catch (e) { return false; } },
        remove: (id) => api("DELETE", `/api/c/passkey/${encodeURIComponent(id)}`)
      },
      outbox: null
    };
  }

  // ------------------------------------------------------------------ data sync
  const STORE_KINDS = ["customers", "balls", "arsenal", "stock"];
  let store = null, refresh = () => {}, active = false, applying = false;
  let shadow = new Map();          // "kind:id" → { json, rev }: what the server has, as far as this page knows
  let seq = 0, timer = 0, pollT = 0, inflight = false, again = false, backoff = 2000;
  let patterns = [];               // saved oil patterns (js/lane-app.js), kind "patterns"
  const patternListeners = new Set(), statusListeners = new Set();
  let state = "idle";
  const setState = (s) => { if (s === state) return; state = s; statusListeners.forEach((f) => { try { f(s); } catch (e) { console.error(e); } }); };
  const toast = (m, ms = 3600) => { const t = document.getElementById("toast"); if (!t) return; t.textContent = m; t.classList.add("show"); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove("show"), ms); };
  const keyOf = (k, id) => `${k}:${id}`;

  function current() {
    const out = new Map();
    for (const k of STORE_KINDS) for (const x of store.db[k]) out.set(keyOf(k, x.id), { kind: k, id: x.id, data: x });
    for (const p of patterns) out.set(keyOf("patterns", p.id), { kind: "patterns", id: p.id, data: p });
    return out;
  }
  const pending = () => { const cur = current(); for (const [k, r] of cur) { const s = shadow.get(k); if (!s || s.json !== JSON.stringify(r.data)) return true; } for (const [k, s] of shadow) if (!cur.has(k) && s.json !== null) return true; return false; };

  async function load() {
    const r = await api("GET", "/api/data");
    applying = true;
    try { store.load({ version: 4, customers: r.data.customers, balls: r.data.balls, arsenal: r.data.arsenal, stock: r.data.stock || [] }); } finally { applying = false; }
    patterns = r.data.patterns || [];
    shadow = new Map();
    // the shadow holds the records as the page has them (after the store's migration), with the server's revisions:
    // a record the migration changes is sent back once, from the right revision
    for (const [k, rec] of current()) shadow.set(k, { json: JSON.stringify(rec.data), rev: r.revs[k] || 0 });
    for (const [k, rev] of Object.entries(r.revs)) if (!shadow.has(k)) shadow.set(k, { json: null, rev });
    seq = r.seq;
    patternListeners.forEach((f) => f());
    refresh();
  }
  async function start() {
    if (!on || !store) return;
    active = true; setState("saving");
    try { await load(); setState("saved"); } catch (e) { setState("offline"); toast(`データを読み込めませんでした：${e.message}`, 6000); }
    clearInterval(pollT); pollT = setInterval(poll, 15000);
  }
  function stop() {
    active = false; clearInterval(pollT); clearTimeout(timer);
    shadow = new Map(); patterns = []; seq = 0;
    if (store) { applying = true; try { store.load(null); } finally { applying = false; } }
    patternListeners.forEach((f) => f());
    setState("idle");
  }
  function schedule(ms = 400) { if (!active) return; if (state !== "offline") setState("pending"); clearTimeout(timer); timer = setTimeout(push, ms); }

  async function push() {
    if (!active) return;
    if (inflight) { again = true; return; }
    const cur = current(), changes = [];
    for (const [k, r] of cur) {
      const json = JSON.stringify(r.data), s = shadow.get(k);
      if (!s || s.json !== json) changes.push({ kind: r.kind, id: r.id, data: r.data, baseRev: s ? s.rev : 0, json });
    }
    for (const [k, s] of shadow) if (!cur.has(k) && s.json !== null) { const i = k.indexOf(":"); changes.push({ kind: k.slice(0, i), id: k.slice(i + 1), deleted: true, baseRev: s.rev }); }
    if (!changes.length) { setState("saved"); return; }
    inflight = true; setState("saving");
    try {
      const res = await api("POST", "/api/records", { changes: changes.map(({ json, ...c }) => c) });
      for (const a of res.applied) {
        const c = changes.find((x) => x.kind === a.kind && x.id === a.id), k = keyOf(a.kind, a.id);
        if (c.deleted) shadow.set(k, { json: null, rev: a.rev }); else shadow.set(k, { json: c.json, rev: a.rev });
      }
      if (res.conflicts.length) {
        applyRemote(res.conflicts, { force: true });
        toast("ほかの端末で先に変更されていたため、その内容に置き換えました。必要ならもう一度入力してください", 6000);
      }
      backoff = 2000; setState("saved");
    } catch (e) {
      if (e.status === 403 || e.status === 400 || e.status === 413) {
        toast(e.message, 6000);
        try { await load(); } catch (e2) { /* next poll */ }
        setState("saved");
      } else if (e.status === 401) { setState("idle"); }
      else { setState("offline"); again = true; backoff = Math.min(backoff * 2, 60000); }
    } finally {
      inflight = false;
      if (again && active) { again = false; schedule(state === "offline" ? backoff : 400); }
    }
  }

  /** Records from the server. force: also over a local change not sent yet (after a conflict). */
  function applyRemote(changes, { force = false } = {}) {
    const forStore = [];
    let pat = false;
    const cur = current();
    for (const c of changes) {
      const k = keyOf(c.kind, c.id), s = shadow.get(k), json = c.data ? JSON.stringify(c.data) : null;
      const mine = cur.get(k), localJson = mine ? JSON.stringify(mine.data) : null;
      if (!force && s && localJson !== s.json) continue;   // a local change not sent yet: the server decides when it arrives (conflict)
      if (s && s.json === json) { s.rev = c.rev; continue; }
      if (c.kind === "patterns") {
        patterns = patterns.filter((p) => p.id !== c.id); if (c.data) patterns.push(c.data); pat = true;
      } else forStore.push(c);
      shadow.set(k, { json, rev: c.rev });
    }
    if (forStore.length) {
      applying = true;
      try { store.applyRemote(forStore); } finally { applying = false; }
      // the migration may have filled defaults: what the page has now is what the server has
      const now = current();
      for (const c of forStore) { const k = keyOf(c.kind, c.id), r = now.get(k); if (r) shadow.get(k).json = JSON.stringify(r.data); }
      refresh();
    }
    if (pat) patternListeners.forEach((f) => f());
  }
  async function poll() {
    if (!active || inflight) return;
    try {
      const r = await api("GET", `/api/changes?since=${seq}`);
      if (r.reload) { if (!pending()) await load(); return; }
      applyRemote(r.changes); seq = r.seq;
      if (state === "offline") schedule(0);
    } catch (e) { if (e.status === 0) setState("offline"); }
  }

  window.LabService = { on, api, createAuth, onUnauthorized: (f) => { onUnauthorized = f; } };
  window.LabSync = {
    on,
    /** manager.js: the store it uses, and how to redraw after a change from elsewhere. */
    attach(s, redraw) {
      store = s; refresh = redraw || refresh;
      s.onChange(() => { if (active && !applying) schedule(); });
    },
    start, stop,
    state: () => state,
    pending: () => active && (inflight || pending()),
    onState(f) { statusListeners.add(f); return () => statusListeners.delete(f); },
    reload: () => load(),
    /** Fetch other devices' (and the server's) changes now. */
    pollNow: () => poll(),
    /** Sends what is waiting now (before a call that needs the record on the server, e.g. a customer just made). */
    async saveNow() { if (!active) return; clearTimeout(timer); for (let i = 0; inflight && i < 50; i++) await new Promise((r) => setTimeout(r, 100)); await push(); },
    patterns: {
      list: () => patterns.slice(),
      put(rec) { patterns = patterns.filter((p) => p.id !== rec.id).concat([rec]); patternListeners.forEach((f) => f()); schedule(); },
      remove(id) { patterns = patterns.filter((p) => p.id !== id); patternListeners.forEach((f) => f()); schedule(); },
      onChange(f) { patternListeners.add(f); return () => patternListeners.delete(f); }
    }
  };
  if (on) {
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") poll(); });
    window.addEventListener("online", () => { if (active) schedule(0); });
    window.addEventListener("beforeunload", (e) => { if (window.LabSync.pending()) { e.preventDefault(); e.returnValue = ""; } });
  }
})();
