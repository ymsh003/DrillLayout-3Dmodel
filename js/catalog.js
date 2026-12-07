/*
 * Maker ball catalog (メーカーカタログ値).
 *
 * Source data: js/data/ball-spec-catalog.js (window.BALL_SPEC_CATALOG), generated
 * from the manufacturers' official product pages and catalogs; each entry keeps
 * its source label and URL. js/data/usbc-approved-ball-catalog.js
 * (window.USBC_APPROVED_BALL_CATALOG) is the USBC Approved Ball List, used to show
 * whether a ball name is on the list.
 *
 * Entries are read-only. RG / differentials are per weight as published; when a
 * weight is not published, the nearest published weight is used and flagged.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.BallCatalog = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const keyOf = (brand, name) => `${String(brand || "").trim()}|${String(name || "").trim()}`;
  const norm = s => String(s || "").toLowerCase().replace(/[\s\-_/・]+/g, "");

  /** Coverstock types, as shops talk about them. */
  const COVER_TYPES = {
    solid: "ソリッド（リアクティブ）",
    pearl: "パール（リアクティブ）",
    hybrid: "ハイブリッド（リアクティブ）",
    reactive: "リアクティブ（種類不明）",
    urethane: "ウレタン",
    polyester: "ポリエステル（プラスチック）",
    unknown: "不明"
  };
  /** Cover type from the coverstock name ("TX-16 Solid" → solid, "Urethane Pearl" → urethane). */
  function coverTypeOf(cover) {
    const c = String(cover || "").toLowerCase();
    if (!c) return "unknown";
    if (/poly(ester)?\b|plastic|clear poly|ポリ/.test(c)) return "polyester";
    if (/urethane|ウレタン/.test(c) && !/reactive/.test(c)) return "urethane";
    if (/hybrid|ハイブリッド/.test(c)) return "hybrid";
    if (/pearl|パール/.test(c)) return "pearl";
    if (/solid|ソリッド/.test(c)) return "solid";
    return "reactive";
  }
  /** Drop scraped prose that ended up in a short field (kept empty = not recorded). */
  function clean(t) {
    const v = String(t || "").replace(/^\(\d+\)\s*(the\s+)?/i, "").trim();
    if (!v || v.length > 48 || /[.!?。]|\b(the|and|with|that|to|is|for|this)\b/i.test(v)) return "";
    return v;
  }

  /** Normalise a raw maker entry. */
  function entry(b) {
    const specs = {};
    for (const [w, v] of Object.entries(b.specsByWeight || {})) {
      if (!v || !Number.isFinite(+v.rg)) continue;
      specs[w] = { rgLow: +v.rg, diff: Number.isFinite(+v.diff) ? +v.diff : 0, intDiff: Number.isFinite(+v.intDiff) ? +v.intDiff : 0 };
    }
    return {
      key: keyOf(b.brand, b.name), source: "maker",
      brand: b.brand || "", name: b.name || "", sku: b.sku || "",
      coreType: b.coreType === "asymmetric" ? "asymmetric" : "symmetric",
      core: clean(b.core), cover: clean(b.cover), coverType: coverTypeOf(clean(b.cover)), surface: clean(b.surface), color: clean(b.color),
      hardness: clean(b.hardness), releaseDate: b.releaseDate || "",
      sourceLabel: b.sourceLabel || "", sourceUrl: b.sourceUrl || "",
      specsByWeight: specs
    };
  }

  /**
   * Coverstock friction μ_dry estimated from the cover name and the box finish.
   * Illustrative presets only: makers publish no friction coefficients.
   */
  function estimateMuDry(cover, surface) {
    const c = String(cover || "").toLowerCase(), s = String(surface || "").toLowerCase();
    if (/poly|plastic|ポリ/.test(c)) return 0.15;
    if (/urethane|ウレタン/.test(c)) return 0.22;
    if (/polish|gloss|compound|power edge|shine|ポリッシュ/.test(s)) return 0.22;
    const nums = (s.replace(/(\d+)\s*k\b/g, (_, n) => n + "000").match(/\d{3,5}/g) || []).map(Number);
    const grit = nums.length ? nums[nums.length - 1] : null;
    if (grit == null) return 0.25;
    if (grit <= 500) return 0.30;
    if (grit <= 1000) return 0.29;
    if (grit <= 2000) return 0.27;
    if (grit <= 3000) return 0.25;
    return 0.24;
  }

  /**
   * RG / differentials of a ball at a weight.
   * Returns {rgLow, diff, intDiff, weight, exact}.
   */
  function specAt(ball, weightLb) {
    const specs = (ball && ball.specsByWeight) || {};
    const ws = Object.keys(specs).map(Number).filter(Number.isFinite);
    if (!ws.length) return null;
    const w = Number(weightLb);
    const pick = ws.includes(w) ? w : ws.slice().sort((a, b) => Math.abs(a - w) - Math.abs(b - w) || b - a)[0];
    const s = specs[String(pick)];
    return { rgLow: s.rgLow, diff: s.diff, intDiff: ball.coreType === "asymmetric" ? s.intDiff || 0 : 0, weight: pick, exact: pick === w };
  }

  const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
  /** USBC "Oct-13" → "2013-10" ("" if unreadable). */
  function usbcYm(t) {
    const m = /^([a-z]{3})[a-z]*\.?[-\s']*(?:\d{1,2},\s*)?(\d{2,4})$/i.exec(String(t || "").trim());
    if (!m || !MONTHS[m[1].toLowerCase()]) return "";
    let y = +m[2]; if (y < 100) y += y > 60 ? 1900 : 2000;
    return `${y}-${String(MONTHS[m[1].toLowerCase()]).padStart(2, "0")}`;
  }
  /** Maker release date "10/18/24" → "2024-10". */
  function relYm(t) {
    const m = /^(\d{1,2})\/\d{1,2}\/(\d{2,4})$/.exec(String(t || "").trim());
    if (!m) return "";
    let y = +m[2]; if (y < 100) y += 2000;
    return `${y}-${m[1].padStart(2, "0")}`;
  }

  /** Catalog over a raw BALL_SPEC_CATALOG object (and optionally the USBC list). */
  function createCatalog(raw, usbcRaw) {
    const list = ((raw && raw.balls) || []).map(entry)
      .sort((a, b) => `${a.brand} ${a.name}`.localeCompare(`${b.brand} ${b.name}`, "en"));
    const byKey = new Map(list.map(b => [b.key, b]));
    const usbc = usbcRaw && usbcRaw.balls ? usbcRaw.balls : [];
    const usbcIndex = new Map();
    for (const u of usbc) {
      const k = norm(u.brand) + "|" + norm(u.name.replace(/^\*+/, ""));
      if (!usbcIndex.has(k)) usbcIndex.set(k, u);
    }
    let brandCache = null;
    return {
      updated: raw ? raw.updated : null,
      sources: raw ? raw.sources || [] : [],
      count: list.length,
      list: () => list,
      get: key => byKey.get(key) || null,
      brands: () => [...new Set(list.map(b => b.brand))],
      search(q, { brand } = {}) {
        const t = norm(q);
        return list.filter(b => (!brand || b.brand === brand) && (!t || norm(`${b.brand}${b.name}${b.core}${b.cover}${b.sku}`).includes(t)));
      },
      /** USBC Approved Ball List entry for a brand + name (exact after normalising), or null. */
      usbc(brand, name) {
        if (!usbc.length) return null;
        return usbcIndex.get(norm(brand) + "|" + norm(name)) || null;
      },
      usbcSearch(q, limit = 30) {
        const t = norm(q); if (!t) return [];
        const out = [];
        for (const u of usbc) { if (norm(u.brand + u.name).includes(t)) { out.push(u); if (out.length >= limit) break; } }
        return out;
      },
      /**
       * Every brand of the maker catalog and the USBC Approved Ball List:
       * [{brand, count, withSpec}], most models first.
       */
      allBrands() {
        if (brandCache) return brandCache;
        const m = new Map();
        const add = (brand, spec) => {
          const k = norm(brand); if (!k) return;
          const e = m.get(k) || { brand, count: 0, withSpec: 0 };
          if (spec) e.withSpec++; else e.count++;
          m.set(k, e);
        };
        for (const u of usbc) add(u.brand, false);
        for (const b of list) { add(b.brand, true); if (!this.usbc(b.brand, b.name)) m.get(norm(b.brand)).count++; }
        brandCache = [...m.values()].sort((a, b) => b.count - a.count || a.brand.localeCompare(b.brand, "en"));
        return brandCache;
      },
      /**
       * Models of one brand, newest USBC approval first:
       * [{key, name, approved: "YYYY-MM" | "", hasSpec, ball}]. A model with maker
       * specs is the catalog entry; a USBC-only model carries a minimal ball
       * (brand, name) whose RG / differential the shop enters from the box.
       */
      products(brand) {
        const nb = norm(brand); if (!nb) return [];
        const out = [], seen = new Set();
        for (const b of list) {
          if (norm(b.brand) !== nb) continue;
          const u = this.usbc(b.brand, b.name);
          seen.add(norm(b.name));
          out.push({ key: b.key, name: b.name, approved: u ? usbcYm(u.approvedDate) : relYm(b.releaseDate), hasSpec: true, ball: b });
        }
        for (const u of usbc) {
          if (norm(u.brand) !== nb) continue;
          const name = u.name.replace(/^\*+/, "").trim(), k = norm(name);
          if (seen.has(k)) continue; seen.add(k);
          out.push({ key: keyOf(u.brand, name), name, approved: usbcYm(u.approvedDate), hasSpec: false,
            ball: { key: keyOf(u.brand, name), source: "usbc", brand: u.brand, name, coreType: "symmetric", core: "", cover: "", coverType: "unknown", surface: "", hardness: "", specsByWeight: {} } });
        }
        return out.sort((a, b) => (b.approved || "").localeCompare(a.approved || "") || a.name.localeCompare(b.name, "en"));
      },
      usbcInfo: usbcRaw ? { updated: usbcRaw.updated, source: usbcRaw.source, sourceUrl: usbcRaw.sourceUrl, count: usbc.length } : null
    };
  }

  return { keyOf, usbcYm, relYm, COVER_TYPES, coverTypeOf, clean, entry, estimateMuDry, specAt, createCatalog };
});
