/*
 * Pro-shop data store: customers (personal info + bowler profile), measurement
 * sheets (grip history), ball catalog and each customer's arsenal (drilled balls).
 *
 * Persistence: browser localStorage only — nothing leaves the device. JSON
 * export/import is provided for backup and moving between devices.
 * Works in the browser (window.ProStore) and in Node (CommonJS, memory storage).
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.ProStore = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const KEY = "drilllayout.prostore.v1";
  const VERSION = 1;

  const uid = (p) => p + "_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
  const nowIso = () => new Date().toISOString();

  /** Bowler profile defaults (same units as the layout designer). */
  const PROFILE_DEFAULTS = {
    handedness: "right", papOver: 5, papUp: 0.5,
    speed: 17, rpm: 350, axisRot: 45, axisTilt: 10, launch: 1.5, release: 15,
    style: "tweener", average: null
  };
  /** Measurement sheet defaults (inches). Pitches: forward + = toward the palm, lateral + = toward the handed side. */
  const MEASURE_DEFAULTS = {
    fit: "fingertip",
    spanMiddle: 4.375, spanRing: 4.5, bridge: 0.25,
    thumbDia: 1.0, thumbDepth: 2.5, thumbInsert: "", thumbPitchFwd: 0.25, thumbPitchLat: 0.125,
    fingerDia: 0.844, fingerDepth: 1.625, middleInsert: "", middlePitchFwd: 0.125, middlePitchLat: 0,
    ringDia: 0.844, ringDepth: 1.625, ringInsert: "", ringPitchFwd: 0.125, ringPitchLat: 0,
    cutNotes: "", notes: ""
  };
  /** Catalog ball defaults. */
  const BALL_DEFAULTS = {
    brand: "", name: "", coreType: "asymmetric", rgLow: 2.49, diff: 0.05, intDiff: 0.016,
    cover: "リアクティブ（ソリッド）", boxFinish: "", muDry: 0.25, notes: "",
    // Maker specs differ by weight: { "14": { rgLow, diff, intDiff } }. Missing → the values above.
    byWeight: {}
  };
  /** Arsenal item defaults (one physical ball for one customer). */
  const ITEM_DEFAULTS = {
    weightLb: 15, serial: "", pinToCg: 3, cgAngle: 30, pinToMb: 6.75, topWeight: 2.5,
    pinErr: 0, pinErrDir: 0, psaErr: 0, psaErrDir: 0,
    drill: 50, pinPap: 4.5, val: 45, surface: "", muDry: null,
    status: "planned", drilledAt: "", notes: "", results: null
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

  function migrate(db) {
    const base = emptyDb();
    if (!db || typeof db !== "object") return base;
    const out = { ...base, ...db };
    out.customers = (db.customers || []).map(c => ({
      ...c, profile: { ...PROFILE_DEFAULTS, ...(c.profile || {}) },
      measures: (c.measures || []).map(m => ({ ...MEASURE_DEFAULTS, ...m }))
    }));
    out.balls = (db.balls || []).map(b => ({ ...BALL_DEFAULTS, ...b, byWeight: { ...(b.byWeight || {}) } }));
    out.arsenal = (db.arsenal || []).map(a => ({ ...ITEM_DEFAULTS, ...a }));
    out.settings = { ...base.settings, ...(db.settings || {}) };
    out.version = VERSION;
    return out;
  }

  /**
   * Create a store. `backend` defaults to localStorage in the browser and to
   * memory elsewhere. Every mutation saves and notifies listeners.
   */
  function createStore(backend) {
    const be = backend || (typeof window !== "undefined" && window.localStorage ? localBackend() : memoryBackend());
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

    const api = {
      get db() { return db; },
      get persisted() { return persisted; },
      onChange(f) { listeners.add(f); return () => listeners.delete(f); },

      // ---------- customers
      customers() { return db.customers.slice().sort((a, b) => (a.kana || a.name).localeCompare(b.kana || b.name, "ja")); },
      customer: id => find("customers", id),
      addCustomer(fields = {}) {
        const c = {
          id: uid("c"), name: "", kana: "", phone: "", email: "", memberNo: "", notes: "",
          createdAt: nowIso(), updatedAt: nowIso(),
          ...fields,
          profile: { ...PROFILE_DEFAULTS, ...(fields.profile || {}) },
          measures: (fields.measures || [{}]).map(m => ({ id: uid("m"), date: today(), ...MEASURE_DEFAULTS, ...m }))
        };
        db.customers.push(c); commit(); return c;
      },
      updateCustomer(id, patch) {
        const c = find("customers", id); if (!c) return null;
        Object.assign(c, patch, { updatedAt: nowIso() });
        if (patch.profile) c.profile = { ...c.profile, ...patch.profile };
        commit(); return c;
      },
      removeCustomer(id) {
        db.customers = db.customers.filter(c => c.id !== id);
        db.arsenal = db.arsenal.filter(a => a.customerId !== id);
        commit();
      },
      // measurement sheets (newest first is "current")
      currentMeasure(c) { return c && c.measures.length ? c.measures.slice().sort((a, b) => (b.date || "").localeCompare(a.date || ""))[0] : null; },
      addMeasure(customerId, fields = {}) {
        const c = find("customers", customerId); if (!c) return null;
        const base = api.currentMeasure(c) || MEASURE_DEFAULTS;
        const { id, date, ...copy } = base;
        const m = { ...MEASURE_DEFAULTS, ...copy, ...fields, id: uid("m"), date: fields.date || today() };
        c.measures.push(m); c.updatedAt = nowIso(); commit(); return m;
      },
      updateMeasure(customerId, measureId, patch) {
        const c = find("customers", customerId); if (!c) return null;
        const m = c.measures.find(x => x.id === measureId); if (!m) return null;
        Object.assign(m, patch); c.updatedAt = nowIso(); commit(); return m;
      },
      removeMeasure(customerId, measureId) {
        const c = find("customers", customerId); if (!c || c.measures.length <= 1) return;
        c.measures = c.measures.filter(m => m.id !== measureId); commit();
      },

      // ---------- ball catalog
      balls() { return db.balls.slice().sort((a, b) => `${a.brand} ${a.name}`.localeCompare(`${b.brand} ${b.name}`, "ja")); },
      ball: id => find("balls", id),
      addBall(fields = {}) { const b = { id: uid("b"), ...BALL_DEFAULTS, ...fields, byWeight: { ...(fields.byWeight || {}) } }; db.balls.push(b); commit(); return b; },
      updateBall(id, patch) { const b = find("balls", id); if (!b) return null; Object.assign(b, patch); commit(); return b; },
      removeBall(id) {
        if (db.arsenal.some(a => a.ballId === id)) return false; // still drilled for someone
        db.balls = db.balls.filter(b => b.id !== id); commit(); return true;
      },

      // ---------- arsenal
      arsenalOf(customerId) { return db.arsenal.filter(a => a.customerId === customerId); },
      item: id => find("arsenal", id),
      addItem(customerId, ballId, fields = {}) {
        const a = { id: uid("a"), customerId, ballId, createdAt: nowIso(), ...ITEM_DEFAULTS, ...fields };
        db.arsenal.push(a); commit(); return a;
      },
      updateItem(id, patch) { const a = find("arsenal", id); if (!a) return null; Object.assign(a, patch); commit(); return a; },
      removeItem(id) { db.arsenal = db.arsenal.filter(a => a.id !== id); commit(); },

      setSettings(patch) { db.settings = { ...db.settings, ...patch }; commit(); },

      // ---------- backup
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

  /**
   * Designer state for (customer, measure sheet, catalog ball, arsenal item).
   * Missing pieces fall back to the defaults of the layout designer.
   */
  function toDesignerState({ customer, measure, ball, item, settings }) {
    const st = {};
    if (customer) {
      const p = customer.profile;
      Object.assign(st, { handedness: p.handedness, papOver: p.papOver, papUp: p.papUp, speed: p.speed, rpm: p.rpm,
        axisRot: p.axisRot, axisTilt: p.axisTilt, launch: p.launch, release: p.release });
    }
    if (measure) {
      Object.assign(st, { spanMiddle: measure.spanMiddle, spanRing: measure.spanRing, bridge: measure.bridge,
        fingerDia: measure.fingerDia, fingerDepth: measure.fingerDepth, ringDia: measure.ringDia, ringDepth: measure.ringDepth,
        thumbDia: measure.thumbDia, thumbDepth: measure.thumbDepth,
        thumbPitchFwd: +measure.thumbPitchFwd || 0, thumbPitchLat: +measure.thumbPitchLat || 0,
        middlePitchFwd: +measure.middlePitchFwd || 0, middlePitchLat: +measure.middlePitchLat || 0,
        ringPitchFwd: +measure.ringPitchFwd || 0, ringPitchLat: +measure.ringPitchLat || 0 });
    }
    if (ball) {
      Object.assign(st, { coreType: ball.coreType, ...ballSpec(ball, item && item.weightLb), muDry: ball.muDry });
    }
    if (item) {
      Object.assign(st, { weightLb: item.weightLb, pinToCg: item.pinToCg, cgAngle: item.cgAngle, cgInput: "angle", pinToMb: item.pinToMb, topWeight: item.topWeight,
        pinErr: item.pinErr, pinErrDir: item.pinErrDir, psaErr: item.psaErr, psaErrDir: item.psaErrDir,
        drill: item.drill, pinPap: item.pinPap, val: item.val });
      if (item.muDry != null) st.muDry = item.muDry;
    }
    if (settings && settings.pattern) Object.assign(st, settings.pattern);
    return st;
  }

  /** RG / differentials of a catalog ball at a weight (per-weight specs win when given). */
  function ballSpec(ball, weightLb) {
    const out = { rgLow: ball.rgLow, diff: ball.diff, intDiff: ball.intDiff };
    const w = ball.byWeight && weightLb != null ? ball.byWeight[String(weightLb)] : null;
    if (w) for (const k of Object.keys(out)) if (Number.isFinite(w[k])) out[k] = w[k];
    return out;
  }

  /** Inverse: the arsenal-item fields held in a designer state. */
  function itemFieldsFromDesigner(st) {
    const keys = ["weightLb", "pinToCg", "cgAngle", "pinToMb", "topWeight", "pinErr", "pinErrDir", "psaErr", "psaErrDir", "drill", "pinPap", "val"];
    return Object.fromEntries(keys.map(k => [k, st[k]]));
  }

  return { KEY, VERSION, PROFILE_DEFAULTS, MEASURE_DEFAULTS, BALL_DEFAULTS, ITEM_DEFAULTS, createStore, memoryBackend, toDesignerState, itemFieldsFromDesigner, ballSpec, today };
});
