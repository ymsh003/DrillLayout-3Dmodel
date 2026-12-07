/*
 * Pro-shop data store. The operational workflow it supports:
 *
 *   1. Customer (お客様)      personal information only: name, kana, registration
 *                             number, contact, handedness and bowling style.
 *   2. Measure sheet         per customer, dated (a re-measure adds a sheet, the old
 *      (メジャーシート)        ones stay as history): spans, bridge, finger grips (type,
 *                             outer / inner / bare diameter), thumb (inner diameter,
 *                             thumb solid used or not, solid outer diameter), depths,
 *                             pitches, PAP and the delivery (speed, rev rate, axis).
 *                             Field definitions: js/measure.js.
 *   3. Layout model          a measure sheet + a ball + a layout → 3D model, drilled
 *                             specs and flare (js/evaluate.js, js/app.js).
 *   4. Ball                  maker catalog values (js/catalog.js, read-only) or a ball
 *                             registered here when it is not in the maker catalog.
 *   5. Arsenal (アーセナル)   each customer's balls: owned (所持) and to be drilled
 *                             (これから開ける), each with its ball, weight, marks, the
 *                             measure sheet it is / will be drilled with, and its layout.
 *
 * Persistence: browser localStorage only — nothing leaves the device. JSON export /
 * import for backup and moving between devices. Works in the browser
 * (window.ProStore) and in Node (CommonJS, memory storage).
 */
(function (root, factory) {
  const isNode = typeof module === "object" && module.exports;
  const deps = isNode ? [require("./measure.js"), require("./catalog.js")] : [root.MeasureSheet, root.BallCatalog];
  const api = factory(...deps);
  if (isNode) module.exports = api;
  else root.ProStore = api;
})(typeof self !== "undefined" ? self : this, function (MS, BC) {
  "use strict";

  const KEY = "drilllayout.prostore.v1"; // storage key kept; the data inside is migrated
  const VERSION = 2;

  const uid = (p) => p + "_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
  const nowIso = () => new Date().toISOString();

  /** 1. Customer: personal information only. */
  const CUSTOMER_DEFAULTS = {
    familyName: "", givenName: "", kana: "", code: "",
    handedness: "right", bowlingStyle: "oneHand", twoHandThumbUse: "yes",
    phone: "", email: "", notes: ""
  };
  const CUSTOMER_KEYS = Object.keys(CUSTOMER_DEFAULTS);
  /** Customer fields the layout model uses. */
  const CUSTOMER_MODEL_KEYS = ["handedness", "bowlingStyle", "twoHandThumbUse"];

  /** Delivery measured with the sheet (same units as the designer). */
  const DELIVERY_DEFAULTS = { speed: 17, rpm: 350, axisRot: 45, axisTilt: 10, launch: 1.5, release: 15 };
  const DELIVERY_KEYS = Object.keys(DELIVERY_DEFAULTS);
  /** 2. Measure sheet: js/measure.js fields + delivery + notes. */
  const MEASURE_DEFAULTS = { ...MS.DEFAULTS, ...DELIVERY_DEFAULTS, notes: "" };
  /** Keys of a sheet that the layout model uses. */
  const SHEET_MODEL_KEYS = [...MS.KEYS, ...DELIVERY_KEYS];

  /** 4. Ball registered in this shop (not in the maker catalog). Same shape as a catalog entry. */
  const BALL_DEFAULTS = {
    source: "custom", brand: "", name: "", coreType: "asymmetric", core: "", cover: "", coverType: "unknown", surface: "", hardness: "",
    specsByWeight: { 15: { rgLow: 2.49, diff: 0.05, intDiff: 0.016 } }, muDry: null, notes: ""
  };

  /** 5. Arsenal item: one physical ball of one customer. */
  const ITEM_STATUS = { owned: "所持", planned: "これから開ける", retired: "引退" };
  const ITEM_LAYOUT_KEYS = ["weightLb", "pinToCg", "cgAngle", "pinToMb", "topWeight", "pinErr", "pinErrDir", "psaErr", "psaErrDir", "drill", "pinPap", "val"];
  const ITEM_DEFAULTS = {
    ballKey: null, ballId: null, ball: null, status: "planned", measureId: null,
    weightLb: 15, serial: "", pinToCg: 3, cgAngle: 30, pinToMb: 6.75, topWeight: 2.5,
    pinErr: 0, pinErrDir: 0, psaErr: 0, psaErrDir: 0,
    drill: 50, pinPap: 4.5, val: 45, layoutKnown: true,
    surface: "", muDry: null, drilledAt: "", acquiredAt: "", notes: "", results: null
  };

  function emptyDb() {
    return { version: VERSION, customers: [], balls: [], arsenal: [], settings: { pattern: { patLen: 42, patVol: 1, house: "house" } } };
  }

  // ------------------------------------------------------------- storage backends
  function memoryBackend() { let v = null; return { read: () => v, write: s => { v = s; } }; }
  function localBackend() {
    return {
      read: () => { try { return window.localStorage.getItem(KEY); } catch { return null; } },
      write: s => { try { window.localStorage.setItem(KEY, s); return true; } catch { return false; } }
    };
  }

  // ------------------------------------------------------------- migration
  /** Version-1 measure sheet (drilled-hole diameters, front-edge spans) → version 2. */
  function migrateSheetV1(m, profile) {
    const out = { ...MEASURE_DEFAULTS };
    for (const k of ["id", "date", "notes"]) if (m[k] !== undefined) out[k] = m[k];
    if (Number.isFinite(m.spanMiddle)) out.middleSpan = m.spanMiddle;
    if (Number.isFinite(m.spanMiddle) && Number.isFinite(m.spanRing)) out.ringSpanOffset = Math.max(-0.5, Math.min(0.5, m.spanRing - m.spanMiddle));
    if (Number.isFinite(m.bridge)) out.bridge = m.bridge;
    // v1 stored the drilled diameters without grip details: keep them as bare holes.
    if (Number.isFinite(m.fingerDia)) Object.assign(out, { middleGripType: "none", middleBareDia: m.fingerDia });
    if (Number.isFinite(m.ringDia)) Object.assign(out, { ringGripType: "none", ringBareDia: m.ringDia });
    if (Number.isFinite(m.thumbDia)) Object.assign(out, { thumbSolid: "no", thumbInner: m.thumbDia });
    if (Number.isFinite(m.fingerDepth)) out.middleDepth = m.fingerDepth;
    if (Number.isFinite(m.ringDepth)) out.ringDepth = m.ringDepth;
    if (Number.isFinite(m.thumbDepth)) out.thumbDepth = m.thumbDepth;
    for (const k of MS.KEYS) if (/Pitch/.test(k) && Number.isFinite(+m[k])) out[k] = +m[k];
    const extra = [m.thumbInsert && `親指インサート: ${m.thumbInsert}`, m.middleInsert && `中指インサート: ${m.middleInsert}`,
      m.ringInsert && `薬指インサート: ${m.ringInsert}`, m.cutNotes && `カット等: ${m.cutNotes}`].filter(Boolean).join(" / ");
    if (extra) out.notes = [out.notes, extra].filter(Boolean).join("\n");
    if (profile) {
      for (const k of ["papOver", "papUp", ...DELIVERY_KEYS]) if (Number.isFinite(profile[k])) out[k] = profile[k];
    }
    return out;
  }
  function migrateCustomerV1(c) {
    const p = c.profile || {};
    const [fam, ...rest] = String(c.name || "").trim().split(/[\s　]+/);
    return {
      id: c.id, createdAt: c.createdAt || nowIso(), updatedAt: c.updatedAt || nowIso(),
      ...CUSTOMER_DEFAULTS,
      familyName: fam || "", givenName: rest.join(" "), kana: c.kana || "", code: c.memberNo || "",
      handedness: p.handedness === "left" ? "left" : "right",
      bowlingStyle: p.style === "twohand" ? "twoHand" : "oneHand",
      phone: c.phone || "", email: c.email || "",
      notes: [c.notes, p.average ? `アベレージ ${p.average}` : ""].filter(Boolean).join("\n"),
      history: [{ at: nowIso(), summary: "旧形式から移行", reason: "データ形式の更新（PAP・投球データはメジャーシートへ移動）" }],
      measures: (c.measures && c.measures.length ? c.measures : [{}]).map(m => ({ id: m.id || uid("m"), date: m.date || today(), ...migrateSheetV1(m, p) }))
    };
  }
  function migrateBallV1(b) {
    const specs = { 15: { rgLow: b.rgLow, diff: b.diff, intDiff: b.coreType === "asymmetric" ? b.intDiff || 0 : 0 } };
    for (const [w, v] of Object.entries(b.byWeight || {})) specs[w] = { ...specs[15], ...v };
    return { ...BALL_DEFAULTS, id: b.id, brand: b.brand || "", name: b.name || "", coreType: b.coreType || "symmetric",
      cover: b.cover || "", surface: b.boxFinish || "", specsByWeight: specs, muDry: Number.isFinite(b.muDry) ? b.muDry : null, notes: b.notes || "" };
  }

  function migrate(db) {
    const base = emptyDb();
    if (!db || typeof db !== "object") return base;
    const v1 = !db.version || db.version < 2;
    const out = { ...base, ...db };
    out.customers = (db.customers || []).map(c => {
      const cc = v1 ? migrateCustomerV1(c) : c;
      return {
        ...CUSTOMER_DEFAULTS, ...cc, history: cc.history || [],
        measures: (cc.measures && cc.measures.length ? cc.measures : [{}]).map(m => ({ id: m.id || uid("m"), date: m.date || today(), ...MEASURE_DEFAULTS, ...m }))
      };
    });
    out.balls = (db.balls || []).map(b => (v1 ? migrateBallV1(b) : { ...BALL_DEFAULTS, ...b, specsByWeight: { ...(b.specsByWeight || {}) } }));
    out.arsenal = (db.arsenal || []).map(a => {
      const x = { ...ITEM_DEFAULTS, ...a };
      if (v1) { x.status = a.status === "drilled" ? "owned" : a.status || "planned"; x.ballKey = null; }
      return x;
    });
    out.settings = { ...base.settings, ...(db.settings || {}) };
    out.version = VERSION;
    return out;
  }

  // ------------------------------------------------------------- helpers
  const displayName = c => (c ? `${c.familyName || ""} ${c.givenName || ""}`.trim() : "");
  /** Catalog object from the browser globals (when loaded). */
  function defaultCatalog() {
    if (typeof window !== "undefined" && window.BALL_SPEC_CATALOG) return BC.createCatalog(window.BALL_SPEC_CATALOG, window.USBC_APPROVED_BALL_CATALOG);
    return BC.createCatalog(null);
  }

  /**
   * Create a store. `backend` defaults to localStorage in the browser and to
   * memory elsewhere; `catalog` (BallCatalog.createCatalog) to the loaded maker
   * catalog. Every mutation saves and notifies listeners.
   */
  function createStore(backend, opts = {}) {
    const be = backend || (typeof window !== "undefined" && window.localStorage ? localBackend() : memoryBackend());
    const catalog = opts.catalog || defaultCatalog();
    let db;
    try { db = migrate(JSON.parse(be.read() || "null")); } catch { db = emptyDb(); }
    const listeners = new Set();
    let persisted = true;
    function commit() {
      const ok = be.write(JSON.stringify(db));
      persisted = ok !== false;
      listeners.forEach(f => { try { f(db); } catch (e) { console.error(e); } });
    }
    const find = (list, id) => db[list].find(x => x.id === id) || null;
    const sheetFields = f => { const o = {}; for (const k of [...Object.keys(MEASURE_DEFAULTS), "date"]) if (f[k] !== undefined) o[k] = f[k]; return o; };

    const api = {
      get db() { return db; },
      get persisted() { return persisted; },
      catalog,
      onChange(f) { listeners.add(f); return () => listeners.delete(f); },

      // ======================================================= 1. customers
      displayName,
      customers(q = "") {
        const t = String(q).trim().toLowerCase();
        return db.customers
          .filter(c => !t || [displayName(c), c.familyName + c.givenName, c.kana, c.code, c.phone].some(v => String(v || "").toLowerCase().includes(t)))
          .sort((a, b) => (a.kana || displayName(a)).localeCompare(b.kana || displayName(b), "ja"));
      },
      customer: id => find("customers", id),
      /** New customer (personal info) with a first, empty measure sheet. */
      addCustomer(fields = {}, firstSheet = {}) {
        const personal = {}; for (const k of CUSTOMER_KEYS) if (fields[k] !== undefined) personal[k] = fields[k];
        const c = {
          id: uid("c"), createdAt: nowIso(), updatedAt: nowIso(),
          ...CUSTOMER_DEFAULTS, ...personal,
          history: [{ at: nowIso(), summary: "新規登録", reason: "" }],
          measures: [{ id: uid("m"), date: today(), ...MEASURE_DEFAULTS, ...sheetFields(firstSheet) }]
        };
        db.customers.push(c); commit(); return c;
      },
      /** Update personal info; `log` = {summary, reason} is appended to the change history. */
      updateCustomer(id, patch, log) {
        const c = find("customers", id); if (!c) return null;
        const changed = [];
        for (const k of CUSTOMER_KEYS) if (patch[k] !== undefined && patch[k] !== c[k]) { changed.push(k); c[k] = patch[k]; }
        if (!changed.length && !log) return c;
        c.updatedAt = nowIso();
        if (log && (log.summary || log.reason)) c.history.push({ at: nowIso(), summary: log.summary || "", reason: log.reason || "", fields: changed });
        commit(); return c;
      },
      removeCustomer(id) {
        db.customers = db.customers.filter(c => c.id !== id);
        db.arsenal = db.arsenal.filter(a => a.customerId !== id);
        commit();
      },

      // ======================================================= 2. measure sheets
      sheets(c) { return c ? c.measures.slice().sort((a, b) => (b.date || "").localeCompare(a.date || "")) : []; },
      /** Newest sheet is the current one. */
      currentMeasure(c) { return c && c.measures.length ? api.sheets(c)[0] : null; },
      measure(c, id) { return c ? c.measures.find(m => m.id === id) || null : null; },
      /** Re-measure: a new dated sheet, starting from the current one. */
      addMeasure(customerId, fields = {}) {
        const c = find("customers", customerId); if (!c) return null;
        const base = api.currentMeasure(c) || MEASURE_DEFAULTS;
        const { id, date, ...copy } = base;
        const m = { ...MEASURE_DEFAULTS, ...copy, ...sheetFields(fields), id: uid("m"), date: fields.date || today() };
        c.measures.push(m); c.updatedAt = nowIso(); commit(); return m;
      },
      updateMeasure(customerId, measureId, patch) {
        const c = find("customers", customerId); if (!c) return null;
        const m = c.measures.find(x => x.id === measureId); if (!m) return null;
        const p = sheetFields(patch);
        if (Object.keys(p).every(k => m[k] === p[k])) return m;
        Object.assign(m, p); c.updatedAt = nowIso(); commit(); return m;
      },
      removeMeasure(customerId, measureId) {
        const c = find("customers", customerId); if (!c || c.measures.length <= 1) return false;
        if (db.arsenal.some(a => a.customerId === customerId && a.measureId === measureId)) return false; // a ball refers to it
        c.measures = c.measures.filter(m => m.id !== measureId); commit(); return true;
      },

      // ======================================================= 4. balls (maker catalog + registered here)
      balls() { return db.balls.slice().sort((a, b) => `${a.brand} ${a.name}`.localeCompare(`${b.brand} ${b.name}`, "ja")); },
      ball: id => find("balls", id),
      addBall(fields = {}) {
        const b = { id: uid("b"), ...BALL_DEFAULTS, ...fields, source: "custom", specsByWeight: { ...(fields.specsByWeight || BALL_DEFAULTS.specsByWeight) } };
        db.balls.push(b); commit(); return b;
      },
      updateBall(id, patch) { const b = find("balls", id); if (!b) return null; Object.assign(b, patch); commit(); return b; },
      removeBall(id) {
        if (db.arsenal.some(a => a.ballId === id)) return false; // still in someone's arsenal
        db.balls = db.balls.filter(b => b.id !== id); commit(); return true;
      },
      /** Ball reference → maker entry or registered ball. ref: {ballKey} | {ballId}. */
      resolveBall(ref) {
        if (!ref) return null;
        if (ref.ballKey) return catalog.get(ref.ballKey) || (ref.ball ? { ...ref.ball, specsByWeight: ref.ball.specsByWeight || {} } : null);
        if (ref.ballId) return find("balls", ref.ballId);
        return ref.ball || null;
      },

      // ======================================================= 5. arsenal
      arsenalOf(customerId, status) {
        const order = Object.keys(ITEM_STATUS);
        return db.arsenal.filter(a => a.customerId === customerId && (!status || a.status === status))
          .sort((a, b) => order.indexOf(a.status) - order.indexOf(b.status) || (a.createdAt || "").localeCompare(b.createdAt || ""));
      },
      item: id => find("arsenal", id),
      /**
       * Add a ball to a customer's arsenal. `ballRef` = {ballKey} (maker catalog) or
       * {ballId} (registered ball). A snapshot of the ball's catalog values is kept
       * with the item, so the record stays readable if the catalog changes.
       */
      addItem(customerId, ballRef, fields = {}) {
        const c = find("customers", customerId); if (!c) return null;
        const b = api.resolveBall(ballRef);
        const a = {
          id: uid("a"), customerId, createdAt: nowIso(), updatedAt: nowIso(), ...ITEM_DEFAULTS,
          measureId: (api.currentMeasure(c) || {}).id || null,
          ...fields,
          ballKey: ballRef && ballRef.ballKey ? ballRef.ballKey : null,
          ballId: ballRef && ballRef.ballId ? ballRef.ballId : null,
          ball: b ? snapshot(b) : null
        };
        db.arsenal.push(a); commit(); return a;
      },
      updateItem(id, patch) { const a = find("arsenal", id); if (!a) return null; Object.assign(a, patch, { updatedAt: nowIso() }); commit(); return a; },
      removeItem(id) { db.arsenal = db.arsenal.filter(a => a.id !== id); commit(); },
      /** Planned → owned (drilled today unless a date is given). */
      markDrilled(id, date) { return api.updateItem(id, { status: "owned", drilledAt: date || today() }); },
      /** Everything needed to model an item: customer, its sheet, ball. */
      itemContext(it) {
        const c = find("customers", it.customerId);
        const m = api.measure(c, it.measureId) || api.currentMeasure(c);
        return { customer: c, measure: m, ball: api.resolveBall(it), item: it };
      },

      setSettings(patch) { db.settings = { ...db.settings, ...patch }; commit(); },

      // ======================================================= backup
      exportJson() { return JSON.stringify({ app: "DrillLayout3D", exportedAt: nowIso(), ...db }, null, 2); },
      importJson(text, mode = "merge") {
        const inc = migrate(JSON.parse(text));
        if (mode === "replace") { db = inc; commit(); return { customers: inc.customers.length, balls: inc.balls.length, arsenal: inc.arsenal.length }; }
        const merge = (list) => { const ids = new Set(db[list].map(x => x.id)); let n = 0; for (const x of inc[list]) if (!ids.has(x.id)) { db[list].push(x); n++; } return n; };
        const r = { customers: merge("customers"), balls: merge("balls"), arsenal: merge("arsenal") };
        commit(); return r;
      }
    };
    return api;
  }

  /** Values of a ball kept with an arsenal item. */
  function snapshot(b) {
    return { source: b.source || "custom", brand: b.brand, name: b.name, coreType: b.coreType, core: b.core || "", cover: b.cover || "", coverType: b.coverType || BC.coverTypeOf(b.cover), hardness: b.hardness || "",
      surface: b.surface || "", sourceLabel: b.sourceLabel || "", sourceUrl: b.sourceUrl || "",
      specsByWeight: JSON.parse(JSON.stringify(b.specsByWeight || {})), muDry: b.muDry ?? null };
  }

  /** Spec of a ball at a weight: {rgLow, diff, intDiff, weight, exact} or null. */
  function ballSpec(ball, weightLb) { return ball ? BC.specAt(ball, weightLb ?? 15) : null; }
  /** μ_dry of a ball: registered value, else estimated from cover and box finish. */
  function ballMuDry(ball) {
    if (!ball) return null;
    return Number.isFinite(ball.muDry) ? ball.muDry : BC.estimateMuDry(ball.cover, ball.surface);
  }

  /**
   * Designer (layout model) state from (customer, measure sheet, ball, arsenal item).
   * Missing pieces fall back to the designer defaults.
   */
  function toDesignerState({ customer, measure, ball, item, settings }) {
    const st = {};
    if (customer) for (const k of CUSTOMER_MODEL_KEYS) st[k] = customer[k];
    if (measure) for (const k of SHEET_MODEL_KEYS) if (measure[k] !== undefined) st[k] = measure[k];
    if (ball) {
      st.coreType = ball.coreType;
      const s = ballSpec(ball, item ? item.weightLb : undefined);
      if (s) Object.assign(st, { rgLow: s.rgLow, diff: s.diff, intDiff: s.intDiff });
      const mu = ballMuDry(ball); if (mu != null) st.muDry = mu;
    }
    if (item) {
      for (const k of ITEM_LAYOUT_KEYS) st[k] = item[k];
      st.cgInput = "angle";
      if (Number.isFinite(item.muDry)) st.muDry = item.muDry;
    }
    if (settings && settings.pattern) Object.assign(st, settings.pattern);
    return st;
  }

  /** Inverse: the arsenal-item fields held in a designer state. */
  function itemFieldsFromDesigner(st) { return Object.fromEntries(ITEM_LAYOUT_KEYS.map(k => [k, st[k]])); }
  /** Inverse: the measure-sheet fields held in a designer state. */
  function sheetFieldsFromDesigner(st) { return Object.fromEntries(SHEET_MODEL_KEYS.map(k => [k, st[k]])); }

  return {
    KEY, VERSION, CUSTOMER_DEFAULTS, CUSTOMER_KEYS, CUSTOMER_MODEL_KEYS, DELIVERY_DEFAULTS, DELIVERY_KEYS,
    MEASURE_DEFAULTS, SHEET_MODEL_KEYS, BALL_DEFAULTS, ITEM_DEFAULTS, ITEM_STATUS, ITEM_LAYOUT_KEYS,
    createStore, memoryBackend, migrate, toDesignerState, itemFieldsFromDesigner, sheetFieldsFromDesigner,
    ballSpec, ballMuDry, displayName, today
  };
});
