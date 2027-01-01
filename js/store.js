/*
 * Pro-shop data store. The operational workflow it supports:
 *
 *   1. Customer (お客様)      personal information only: name, kana, registration
 *                             number, contact, handedness and bowling style.
 *   2. Measure sheet         per customer, dated (a re-measure adds a sheet, the old
 *      (メジャーシート)        ones stay as history): spans, bridge, finger grips (type,
 *                             outer / inner / bare diameter), thumb (inner diameter,
 *                             thumb solid used or not, solid outer diameter), depths,
 *                             pitches and PAP.
 *                             Field definitions: js/measure.js.
 *   3. Layout                a measure sheet + a ball + a layout → 3D model with the
 *                             holes and the marking steps (js/evaluate.js, js/app.js).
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
  const VERSION = 4;

  const uid = (p) => p + "_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
  const nowIso = () => new Date().toISOString();

  /** 1. Customer: personal information only. */
  const CUSTOMER_DEFAULTS = {
    familyName: "", givenName: "", kanaFamily: "", kanaGiven: "", kana: "", code: "",
    handedness: "right", bowlingStyle: "oneHand", twoHandThumbUse: "yes",
    phone: "", email: "", notes: "",
    appNo: "",        // お客様番号: set when the customer registered from the customer app (what they say at the counter)
    favLayout: null   // the bowler's favourite (default) layout {drill, pinPap, val}: new balls start from it
  };
  const CUSTOMER_KEYS = Object.keys(CUSTOMER_DEFAULTS);
  /** Customer fields the layout model uses. */
  const CUSTOMER_MODEL_KEYS = ["handedness", "bowlingStyle", "twoHandThumbUse"];

  /**
   * 2. Measure sheet: js/measure.js fields + notes + the fit record (js/fit-stats.js):
   * grip style, hand length (AIST L02, mm) and how the drilled ball fit.
   */
  const MEASURE_DEFAULTS = { ...MS.DEFAULTS, notes: "", gripStyle: "", handLengthMm: null, thumbFlex: "", fit: "" };
  /** Keys of a sheet that the layout model uses. */
  const SHEET_MODEL_KEYS = [...MS.KEYS];

  /** 4. Ball registered in this shop (not in the maker catalog). Same shape as a catalog entry. */
  const BALL_DEFAULTS = {
    source: "custom", brand: "", name: "", coreType: "asymmetric", core: "", cover: "", coverType: "unknown", surface: "", hardness: "",
    specsByWeight: { 15: { rgLow: 2.49, diff: 0.05, intDiff: 0.016 } }, notes: ""
  };

  /** 5. Arsenal item: one physical ball of one customer. */
  const ITEM_STATUS = { owned: "所持", planned: "これから開ける", retired: "引退" };
  const ITEM_LAYOUT_KEYS = ["weightLb", "pinToCg", "cgAngle", "pinToMb", "topWeight", "drill", "pinPap", "val"];
  /**
   * One ball, one drill layout (Dual Angle: drill angle, PIN–PAP, VAL) kept on the item:
   * the holes for an owned ball, the layout to drill for a planned one (layoutNote: a note
   * on it). The marks (weight, PIN–CG, CG angle, PIN–MB, top weight) belong to the ball.
   * A customer can keep a favourite layout (customer.favLayout); a new ball starts from it.
   * A ball not yet drilled can also keep candidate layouts to compare (candidates
   * [{id, drill, pinPap, val, note}], at most MAX_CANDIDATES); one becomes the layout to drill.
   * layoutSavedAt: when the ball's layout was last saved (shown as the proof that it was).
   */
  const MAX_CANDIDATES = 5;
  const LAYOUT_KEYS = ["drill", "pinPap", "val"];
  const MARK_KEYS = ["weightLb", "pinToCg", "cgAngle", "pinToMb", "topWeight"];
  const ITEM_DEFAULTS = {
    ballKey: null, ballId: null, ball: null, status: "planned", measureId: null,
    weightLb: 15, serial: "", pinToCg: 3, cgAngle: 30, pinToMb: 6.75, topWeight: 2.5,
    drill: 50, pinPap: 4.5, val: 45, layoutKnown: true, layoutNote: "", layoutSavedAt: "", candidates: [],
    surface: "", drilledAt: "", acquiredAt: "", notes: "", photo: "", stockId: null
  };
  /**
   * The shop's stock, one record per ball (unit): the ball and weight, its USBC No. (the serial engraved on the ball,
   * needed to register a ball for a tournament), purchase cost and selling price (yen), and where it is:
   * stock (on the shelf) → reserved (a customer's planned ball) → sold (drilled for the customer).
   */
  const STOCK_STATUS = { stock: "在庫", reserved: "押さえ済み", sold: "販売済み" };
  const STOCK_DEFAULTS = {
    ballKey: null, ballId: null, ball: null, weightLb: 15, serial: "", cost: null, price: null,
    status: "stock", customerId: null, itemId: null, receivedAt: "", soldAt: "", note: ""
  };
  /** A USBC No. as typed: letters and digits, upper case, no spaces or hyphens. */
  const normSerial = v => String(v || "").normalize("NFKC").toUpperCase().replace(/[\s\-‐－ー_]/g, "");
  const yen = v => (v === "" || v == null || !Number.isFinite(+v) || +v < 0 ? null : Math.round(+v));
  function cleanStock(u) {
    const x = { ...STOCK_DEFAULTS, ...u };
    x.serial = normSerial(x.serial); x.cost = yen(x.cost); x.price = yen(x.price);
    if (!STOCK_STATUS[x.status]) x.status = "stock";
    x.weightLb = Number.isFinite(+x.weightLb) ? +x.weightLb : 15;
    return x;
  }
  /**
   * v4: the v3 list of saved layouts becomes the ball's one layout (the adopted one, whose values
   * were already on the item); for a ball not yet drilled the others become its candidates.
   */
  function migrateLayouts(x) {
    if (Array.isArray(x.layouts)) {
      const ad = x.layouts.find(l => l && l.id === x.layoutId) || x.layouts[0];
      if (ad) { for (const k of LAYOUT_KEYS) if (Number.isFinite(+ad[k])) x[k] = +ad[k]; if (ad.note && !x.layoutNote) x.layoutNote = ad.note; if (!x.layoutSavedAt) x.layoutSavedAt = ad.updatedAt || ""; }
      if (x.status === "planned" && !(x.candidates && x.candidates.length))
        x.candidates = x.layouts.filter(l => l && l !== ad && validLayout(l)).slice(0, MAX_CANDIDATES).map(l => ({ id: l.id, ...validLayout(l), note: l.note || l.name || "" }));
    }
    delete x.layouts; delete x.layoutId;
    x.candidates = (Array.isArray(x.candidates) ? x.candidates : []).filter(c => c && validLayout(c)).slice(0, MAX_CANDIDATES).map(c => ({ id: c.id || uid("L"), ...validLayout(c), note: String(c.note || "") }));
    return x;
  }
  /** Plausible dual-angle values: drill angle 0–180°, PIN–PAP 0–8 in, VAL angle 0–180°. */
  const LAYOUT_RANGE = { drill: [0, 180], pinPap: [0, 8], val: [0, 180] };
  const validLayout = v => (v && LAYOUT_KEYS.every(k => Number.isFinite(+v[k]) && +v[k] >= LAYOUT_RANGE[k][0] && +v[k] <= LAYOUT_RANGE[k][1]) ? Object.fromEntries(LAYOUT_KEYS.map(k => [k, +v[k]])) : null);

  const pick = (o, keys) => Object.fromEntries(keys.filter(k => o[k] !== undefined).map(k => [k, o[k]]));
  function emptyDb() {
    return { version: VERSION, customers: [], balls: [], arsenal: [], stock: [] };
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
      for (const k of ["papOver", "papUp"]) if (Number.isFinite(profile[k])) out[k] = profile[k];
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
      cover: b.cover || "", surface: b.boxFinish || "", specsByWeight: specs, notes: b.notes || "" };
  }

  /**
   * Double drill before v2 recorded the first bit as the shallow one and the last as the deepest.
   * Now the main bit (hole size) is the deepest and larger bits go over it: an old record keeps
   * "double drill on" and its bit count, and its sizes and depths go back to the defaults.
   */
  function ddV2(m) {
    if (!m || !["thumb", "middle", "ring", "pinky"].some(h => (h + "Dd1Depth") in m)) return m;
    const out = { ...m };
    for (const h of ["thumb", "middle", "ring", "pinky"]) {
      delete out[h + "Dd1Depth"];
      for (const k of [2, 3, 4].flatMap(i => [h + "Dd" + i + "Delta", h + "Dd" + i + "Depth"])) delete out[k];
    }
    return out;
  }
  function migrate(db) {
    const base = emptyDb();
    if (!db || typeof db !== "object") return base;
    const v1 = !db.version || db.version < 2;
    const out = { ...base, ...db };
    out.customers = (db.customers || []).map(c => {
      const cc = v1 ? migrateCustomerV1(c) : c;
      // furigana in two parts (せい・めい); older records had one field, split at the first space
      if (cc.kana && cc.kanaFamily == null && cc.kanaGiven == null) { const [f, ...g] = String(cc.kana).trim().split(/[\s　]+/); cc.kanaFamily = f || ""; cc.kanaGiven = g.join(" "); }
      return {
        ...CUSTOMER_DEFAULTS, ...cc, favLayout: validLayout(cc.favLayout), history: cc.history || [],
        measures: (cc.measures && cc.measures.length ? cc.measures : [{}]).map(m => ({ id: m.id || uid("m"), date: m.date || today(), ...MEASURE_DEFAULTS, ...ddV2(m) }))
      };
    });
    out.balls = (db.balls || []).map(b => (v1 ? migrateBallV1(b) : { ...BALL_DEFAULTS, ...b, specsByWeight: { ...(b.specsByWeight || {}) } }));
    out.arsenal = (db.arsenal || []).map(a => {
      const x = { ...ITEM_DEFAULTS, ...a };
      if (v1) { x.status = a.status === "drilled" ? "owned" : a.status || "planned"; x.ballKey = null; }
      return migrateLayouts(x);
    });
    out.stock = (db.stock || []).map(cleanStock);
    delete out.settings;
    out.version = VERSION;
    return out;
  }

  // ------------------------------------------------------------- helpers
  const displayName = c => (c ? `${c.familyName || ""} ${c.givenName || ""}`.trim() : "");
  /** Catalog object from the browser globals (when loaded). */
  function defaultCatalog() {
    if (typeof window !== "undefined" && window.BALL_SPEC_CATALOG) return BC.createCatalog(window.BALL_SPEC_CATALOG, window.USBC_APPROVED_BALL_CATALOG, window.BALL_NAMES_JA);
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
    const guard = opts.guard || (() => true);   // role check (js/gate.js): throws when the signed-in account may not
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

    /** The arsenal ball's status moved: its stock unit follows (planned → reserved, owned → sold, retired stays sold). */
    function syncStock(a) {
      const u = a.stockId && db.stock.find(x => x.id === a.stockId); if (!u) return;
      if (a.status === "planned") Object.assign(u, { status: "reserved", soldAt: "" });
      else if (u.status !== "sold") Object.assign(u, { status: "sold", soldAt: a.drilledAt || today() });
      u.updatedAt = nowIso();
    }
    /** Units reserved by arsenal balls that go away return to the shelf (sold ones stay as the sales record). */
    function releaseStock(test) {
      for (const u of db.stock) if (u.status === "reserved" && test(u)) Object.assign(u, { status: "stock", customerId: null, itemId: null, updatedAt: nowIso() });
    }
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
          .filter(c => !t || [displayName(c), c.familyName + c.givenName, c.kana, c.code, c.phone, c.appNo].some(v => String(v || "").toLowerCase().includes(t)))
          .sort((a, b) => (a.kana || displayName(a)).localeCompare(b.kana || displayName(b), "ja"));
      },
      customer: id => find("customers", id),
      /** New customer (personal info) with a first, empty measure sheet. */
      addCustomer(fields = {}, firstSheet = {}) {
        const personal = {}; for (const k of CUSTOMER_KEYS) if (fields[k] !== undefined) personal[k] = fields[k];
        if (personal.kanaFamily || personal.kanaGiven) personal.kana = `${personal.kanaFamily || ""} ${personal.kanaGiven || ""}`.trim();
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
        if (changed.some(k => k === "kanaFamily" || k === "kanaGiven")) c.kana = `${c.kanaFamily || ""} ${c.kanaGiven || ""}`.trim();   // the joined form is what search and sort use
        if (!changed.length && !log) return c;
        c.updatedAt = nowIso();
        if (log && (log.summary || log.reason)) c.history.push({ at: nowIso(), summary: log.summary || "", reason: log.reason || "", fields: changed });
        commit(); return c;
      },
      /** `blank`: an empty record left by "new customer" is tidied away without the delete permission. */
      removeCustomer(id, { blank = false } = {}) {
        if (!blank) guard("customers.delete");
        db.customers = db.customers.filter(c => c.id !== id);
        releaseStock(u => u.customerId === id);
        db.arsenal = db.arsenal.filter(a => a.customerId !== id);
        commit();
      },

      /**
       * The customer app's record (from) joined into an older record of the same person (into): balls, reserved or sold
       * stock and measure sheets move, the お客様番号 goes with them, and the app record goes.
       */
      mergeCustomer(fromId, intoId) {
        const from = find("customers", fromId), into = find("customers", intoId);
        if (!from || !into || from === into) return null;
        for (const a of db.arsenal) if (a.customerId === fromId) a.customerId = intoId;
        for (const u of db.stock) if (u.customerId === fromId) u.customerId = intoId;
        into.measures = into.measures.concat(from.measures.filter(m => !MS.isBlank(m)));   // a sheet nobody filled in stays behind
        into.appNo = from.appNo || into.appNo;
        into.updatedAt = nowIso();
        into.history.push({ at: nowIso(), summary: `お客様アプリの記録（お客様番号 ${from.appNo || ""}）をまとめた`, reason: "" });
        db.customers = db.customers.filter(c => c.id !== fromId);
        commit(); return into;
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
        // a new sheet starts unconfirmed: the fit of the previous one does not carry over
        const m = { ...MEASURE_DEFAULTS, ...copy, fit: "", ...sheetFields(fields), id: uid("m"), date: fields.date || today() };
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
        guard("balls.delete");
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
          ...(validLayout(c.favLayout) || {}),   // a new ball starts from the favourite layout
          ...fields, layoutSavedAt: nowIso(),
          ballKey: ballRef && ballRef.ballKey ? ballRef.ballKey : null,
          ballId: ballRef && ballRef.ballId ? ballRef.ballId : null,
          ball: b ? snapshot(b) : null
        };
        db.arsenal.push(migrateLayouts(a)); commit(); return a;
      },
      updateItem(id, patch) {
        const a = find("arsenal", id); if (!a) return null;
        // fixing the ball's drill layout is a driller's (or a granted account's) decision; candidates are not
        if (LAYOUT_KEYS.some(k => k in patch && +patch[k] !== +a[k])) guard("layout.confirm");
        if (patch.status === "owned" && a.status === "planned") guard("layout.confirm");   // drilling the ball is the driller's
        const was = a.status;
        Object.assign(a, patch, { updatedAt: nowIso() });
        if (LAYOUT_KEYS.some(k => k in patch)) { if (!("layoutKnown" in patch)) a.layoutKnown = true; a.layoutSavedAt = a.updatedAt; }
        if (a.status !== was) syncStock(a);
        commit(); return a;
      },

      // ---- the ball's layout and the customer's favourite
      /** Save the layout of a ball (its one layout). */
      saveLayout(id, vals, note) {
        const v = validLayout(vals); if (!v) return null;
        return api.updateItem(id, { ...v, layoutKnown: true, ...(note !== undefined ? { layoutNote: note } : {}) });
      },
      /** Candidate layouts of a ball not yet drilled. */
      addCandidate(id, vals, note = "") {
        const a = find("arsenal", id), v = validLayout(vals); if (!a || !v) return null;
        const list = a.candidates || [];
        if (list.length >= MAX_CANDIDATES || list.some(c => LAYOUT_KEYS.every(k => Math.abs(c[k] - v[k]) < 1e-6))) return null;
        const c = { id: uid("L"), ...v, note: String(note || "") };
        api.updateItem(id, { candidates: [...list, c] }); return c;
      },
      updateCandidate(id, cid, patch) {
        const a = find("arsenal", id); if (!a) return null;
        const list = (a.candidates || []).map(c => (c.id === cid ? { ...c, ...(validLayout({ ...c, ...patch }) || {}), ...(patch.note !== undefined ? { note: String(patch.note) } : {}) } : c));
        api.updateItem(id, { candidates: list }); return list.find(c => c.id === cid) || null;
      },
      removeCandidate(id, cid) {
        const a = find("arsenal", id); if (!a) return false;
        const list = (a.candidates || []).filter(c => c.id !== cid);
        if (list.length === (a.candidates || []).length) return false;
        api.updateItem(id, { candidates: list }); return true;
      },
      /** Drill this candidate: it becomes the ball's layout, the layout it replaces becomes a candidate. */
      chooseCandidate(id, cid) {
        const a = find("arsenal", id), c = a && (a.candidates || []).find(x => x.id === cid); if (!c) return null;
        const old = a.layoutKnown !== false ? { id: uid("L"), ...validLayout(a), note: a.layoutNote || "" } : null;
        const list = a.candidates.filter(x => x.id !== cid);
        if (old && !list.some(x => LAYOUT_KEYS.every(k => Math.abs(x[k] - old[k]) < 1e-6))) list.push(old);
        api.updateItem(id, { ...validLayout(c), layoutNote: c.note || "", candidates: list.slice(0, MAX_CANDIDATES) }); return a;
      },
      favLayout: customerId => { const c = find("customers", customerId); return c ? validLayout(c.favLayout) : null; },
      /** Set (or with null clear) the customer's favourite layout. */
      setFavLayout(customerId, vals) {
        const c = find("customers", customerId); if (!c) return null;
        c.favLayout = vals ? validLayout(vals) : null; c.updatedAt = nowIso(); commit(); return c.favLayout;
      },
      removeItem(id) { releaseStock(a => a.itemId === id); db.arsenal = db.arsenal.filter(a => a.id !== id); commit(); },

      // ======================================================= the shop's stock (one record per ball)
      STOCK_STATUS,
      normSerial,
      stock: () => db.stock,
      stockUnit: id => find("stock", id),
      /** The stock unit with this USBC No. (or null). */
      stockBySerial(serial) { const n = normSerial(serial); return n ? db.stock.find(u => u.serial === n) || null : null; },
      /**
       * Receive balls: one unit per USBC No. in `serials` (or `count` units without one yet). A USBC No. already in stock
       * is refused, so the same ball is never counted twice.
       */
      addStock(ballRef, { weightLb = 15, serials = [], count = 0, cost = null, price = null, receivedAt = "", note = "" } = {}) {
        guard("stock.manage");
        const b = api.resolveBall(ballRef); if (!b) throw new Error("ボールを選んでください");
        const list = serials.map(normSerial).filter(Boolean);
        const dup = list.filter((x, i) => list.indexOf(x) !== i || api.stockBySerial(x));
        if (dup.length) throw new Error(`同じ USBC No. がすでにあります：${[...new Set(dup)].join("、")}`);
        const n = list.length || Math.max(0, Math.round(+count || 0)); if (!n) throw new Error("USBC No. か個数を入れてください");
        const out = [];
        for (let i = 0; i < n; i++) {
          const u = cleanStock({ id: uid("s"), createdAt: nowIso(), updatedAt: nowIso(), ballKey: ballRef.ballKey || null, ballId: ballRef.ballId || null, ball: snapshot(b),
            weightLb, serial: list[i] || "", cost, price, receivedAt: receivedAt || today(), note });
          db.stock.push(u); out.push(u);
        }
        commit(); return out;
      },
      /** Edit a unit: its USBC No., prices, weight, note (the shop's stock manager). Status changes go through the arsenal. */
      updateStock(id, patch) {
        guard("stock.manage");
        const u = find("stock", id); if (!u) return null;
        const p = pick(patch, ["serial", "cost", "price", "weightLb", "receivedAt", "note"]);
        if (p.serial !== undefined) { const n = normSerial(p.serial), o = api.stockBySerial(n); if (n && o && o.id !== id) throw new Error(`USBC No. ${n} は別のボールに付いています`); }
        Object.assign(u, cleanStock({ ...u, ...p }), { updatedAt: nowIso() });
        const it = u.itemId && find("arsenal", u.itemId); if (it && p.serial !== undefined) it.serial = u.serial;
        commit(); return u;
      },
      /** Only a ball on the shelf can be deleted (a reserved one is let go first; a sold one is the customer's record). */
      removeStock(id) {
        guard("stock.manage");
        const u = find("stock", id); if (!u) return false;
        if (u.status !== "stock") throw new Error("押さえ済み・販売済みのボールは削除できません");
        db.stock = db.stock.filter(x => x.id !== id); commit(); return true;
      },
      /** Reserve a unit on the shelf for a customer: it becomes their planned ball (their favourite layout, its USBC No.). */
      reserveStock(id, customerId) {
        const u = find("stock", id); if (!u) throw new Error("見つかりません");
        if (u.status !== "stock") throw new Error("このボールはもう押さえられています");
        const ref = u.ballId ? { ballId: u.ballId } : { ballKey: u.ballKey, ball: u.ball };
        const it = api.addItem(customerId, ref, { status: "planned", weightLb: u.weightLb, serial: u.serial, stockId: u.id });
        if (!it) throw new Error("お客様が見つかりません");
        if (!it.ball && u.ball) it.ball = u.ball;
        Object.assign(u, { status: "reserved", customerId, itemId: it.id, updatedAt: nowIso() });
        commit(); return it;
      },
      /** Counts by ball and weight: [{ key, ball, weightLb, units, stock, reserved, sold, price: [min, max] }]. */
      stockGroups() {
        const m = new Map();
        for (const u of db.stock) {
          const key = `${u.ballId || u.ballKey}|${u.weightLb}`;
          const ref = u.ballId ? { ballId: u.ballId } : { ballKey: u.ballKey, ball: u.ball };
          if (!m.has(key)) m.set(key, { key, ref, ball: api.resolveBall(ref) || u.ball, weightLb: u.weightLb, units: [], stock: 0, reserved: 0, sold: 0 });
          const g = m.get(key); g.units.push(u); g[u.status]++;
        }
        for (const g of m.values()) { const ps = g.units.filter(u => u.status === "stock" && u.price != null).map(u => u.price); g.price = ps.length ? [Math.min(...ps), Math.max(...ps)] : null; }
        return [...m.values()];
      },
      /** Planned → owned (drilled today unless a date is given). */
      markDrilled(id, date) { return api.updateItem(id, { status: "owned", drilledAt: date || today() }); },
      /** Everything needed to model an item: customer, its sheet, ball. */
      itemContext(it) {
        const c = find("customers", it.customerId);
        const m = api.measure(c, it.measureId) || api.currentMeasure(c);
        return { customer: c, measure: m, ball: api.resolveBall(it), item: it };
      },


      // ======================================================= service (js/service.js)
      /** The whole data from the server (sign-in) or nothing (sign-out); no permission check: it is not a user's edit. */
      load(next) { db = next ? migrate(next) : emptyDb(); commit(); },
      /** Changes made on other devices: [{ kind: customers | balls | arsenal, id, data | null }]. */
      applyRemote(changes) {
        for (const c of changes) {
          const list = db[c.kind]; if (!list) continue;
          const i = list.findIndex(x => x.id === c.id);
          if (c.data == null) { if (i >= 0) list.splice(i, 1); continue; }
          const rec = migrate({ version: VERSION, customers: [], balls: [], arsenal: [], stock: [], [c.kind]: [c.data] })[c.kind][0];
          if (i >= 0) list[i] = rec; else list.push(rec);
        }
        commit();
      },

      // ======================================================= backup
      exportJson() { guard("data.export"); return JSON.stringify({ app: "DrillLayout3D", exportedAt: nowIso(), ...db }, null, 2); },
      importJson(text, mode = "merge") {
        guard("data.import");
        const inc = migrate(JSON.parse(text));
        if (mode === "replace") { db = inc; commit(); return { customers: inc.customers.length, balls: inc.balls.length, arsenal: inc.arsenal.length, stock: inc.stock.length }; }
        const merge = (list) => { const ids = new Set(db[list].map(x => x.id)); let n = 0; for (const x of inc[list]) if (!ids.has(x.id)) { db[list].push(x); n++; } return n; };
        const r = { customers: merge("customers"), balls: merge("balls"), arsenal: merge("arsenal"), stock: merge("stock") };
        commit(); return r;
      }
    };
    return api;
  }

  /** Values of a ball kept with an arsenal item. */
  function snapshot(b) {
    return { source: b.source || "custom", brand: b.brand, name: b.name, coreType: b.coreType, core: b.core || "", cover: b.cover || "", coverType: b.coverType || BC.coverTypeOf(b.cover), hardness: b.hardness || "",
      surface: b.surface || "", sourceLabel: b.sourceLabel || "", sourceUrl: b.sourceUrl || "", image: b.image || "", color: b.color || "",
      specsByWeight: JSON.parse(JSON.stringify(b.specsByWeight || {})) };
  }

  /** Spec of a ball at a weight: {rgLow, diff, intDiff, weight, exact} or null. */
  function ballSpec(ball, weightLb) { return ball ? BC.specAt(ball, weightLb ?? 15) : null; }

  /**
   * Designer (layout model) state from (customer, measure sheet, ball, arsenal item).
   * Missing pieces fall back to the designer defaults.
   */
  function toDesignerState({ customer, measure, ball, item }) {
    const st = {};
    if (customer) for (const k of CUSTOMER_MODEL_KEYS) st[k] = customer[k];
    if (measure) for (const k of SHEET_MODEL_KEYS) if (measure[k] !== undefined) st[k] = measure[k];
    if (ball) {
      st.coreType = ball.coreType;
      const s = ballSpec(ball, item ? item.weightLb : undefined);
      if (s) Object.assign(st, { rgLow: s.rgLow, diff: s.diff, intDiff: s.intDiff });
    }
    if (item) {
      for (const k of ITEM_LAYOUT_KEYS) st[k] = item[k];
      st.cgInput = "angle";
    }
    return st;
  }

  /** Inverse: the arsenal-item fields held in a designer state. */
  function itemFieldsFromDesigner(st) { return Object.fromEntries(ITEM_LAYOUT_KEYS.map(k => [k, st[k]])); }
  /** Inverse: the measure-sheet fields held in a designer state. */
  function sheetFieldsFromDesigner(st) { return Object.fromEntries(SHEET_MODEL_KEYS.map(k => [k, st[k]])); }

  return {
    KEY, VERSION, CUSTOMER_DEFAULTS, CUSTOMER_KEYS, CUSTOMER_MODEL_KEYS,
    MEASURE_DEFAULTS, SHEET_MODEL_KEYS, BALL_DEFAULTS, ITEM_DEFAULTS, ITEM_STATUS, ITEM_LAYOUT_KEYS, LAYOUT_KEYS, MARK_KEYS, MAX_CANDIDATES, validLayout,
    STOCK_STATUS, STOCK_DEFAULTS, normSerial,
    createStore, memoryBackend, migrate, toDesignerState, itemFieldsFromDesigner, sheetFieldsFromDesigner,
    ballSpec, displayName, today
  };
});
