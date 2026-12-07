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
      core: b.core || "", cover: b.cover || "", surface: b.surface || "", color: b.color || "",
      hardness: b.hardness || "", releaseDate: b.releaseDate || "",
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
      usbcInfo: usbcRaw ? { updated: usbcRaw.updated, source: usbcRaw.source, sourceUrl: usbcRaw.sourceUrl, count: usbc.length } : null
    };
  }

  return { keyOf, entry, estimateMuDry, specAt, createCatalog };
});
