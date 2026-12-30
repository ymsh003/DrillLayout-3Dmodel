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

  /**
   * Japanese official distributors and the ball brands each brings in, from the distributors' own sites:
   * hi-sp.co.jp (STORM日本正規販売代理店; brand pages STORM, ROTOGRIP, HI-SP), sunbridge-group.com (取扱ブランド),
   * absbowling.co.jp (ball menu: 900GLOBAL, ABS, MOTIV, NANODESU, PRO-am). Shown first, in this order; other brands
   * of the USBC list come after them as imports without a Japanese distributor.
   */
  const DISTRIBUTORS = [
    { name: "ハイスポーツ", brands: [["Storm", "ストーム"], ["Roto Grip", "ロトグリップ"], ["High-Sports", "ハイスポーツ"]] },
    { name: "サンブリッジ", brands: [["Brunswick", "ブランズウィック"], ["DV8", "ディーブイエイト"], ["Radical", "ラディカル"], ["Hammer", "ハンマー"], ["Track Inc.", "トラック"], ["Ebonite", "エボナイト"]] },
    { name: "ABS", brands: [["ABS", "エービーエス"], ["900 Global", "900グローバル"], ["Motiv", "モーティブ"]] }
  ];
  const JA_BRAND = new Map(DISTRIBUTORS.flatMap(d => d.brands.map(([b, ja]) => [norm(b), { ja, dist: d.name }])));

  /**
   * Japanese search over English ball names. Katakana (or hiragana) is read as romaji, and both sides are
   * reduced to a consonant skeleton (ph→f, c→k/s, v→b, l→r, th→s, vowels dropped), so ファントム finds
   * Phantom and ブラックウィドウ finds Black Widow.
   */
  const KANA = (() => {
    const m = {}, row = (cs, vs) => [...cs].forEach((c, i) => { m[c] = vs[i]; });
    row("あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもやゆよらりるれろわをん", ["a","i","u","e","o","ka","ki","ku","ke","ko","sa","shi","su","se","so","ta","chi","tsu","te","to","na","ni","nu","ne","no","ha","hi","fu","he","ho","ma","mi","mu","me","mo","ya","yu","yo","ra","ri","ru","re","ro","wa","o","n"]);
    row("がぎぐげござじずぜぞだぢづでどばびぶべぼぱぴぷぺぽ", ["ga","gi","gu","ge","go","za","ji","zu","ze","zo","da","ji","zu","de","do","ba","bi","bu","be","bo","pa","pi","pu","pe","po"]);
    row("ぁぃぅぇぉゃゅょゎゔ", ["a","i","u","e","o","ya","yu","yo","wa","vu"]);
    return m;
  })();
  function kanaToRomaji(t) {
    const h = String(t).replace(/[\u30a1-\u30f6]/g, c => String.fromCharCode(c.charCodeAt(0) - 0x60));
    let out = "";
    for (let i = 0; i < h.length; i++) {
      const c = h[i];
      if (c === "っ") { const n = KANA[h[i + 1]]; if (n) out += n[0]; continue; }
      if (c === "ー") continue;
      if ("ぃぇぉ".includes(c) && h[i - 1] === "う") { out = out.replace(/u$/, "w") + KANA[c]; continue; }   // ウィ ウェ ウォ
      if ("ぁぃぅぇぉゃゅょ".includes(c) && out) { out = out.replace(/[aiueo]$/, "") + (c === "ゃ" ? "ya" : c === "ゅ" ? "yu" : c === "ょ" ? "yo" : KANA[c]); continue; }
      out += KANA[c] != null ? KANA[c] : c;
    }
    return out.replace(/shy/g, "sh").replace(/chy/g, "ch").replace(/jy/g, "j").replace(/fy/g, "f");
  }
  const hasKana = t => /[\u3041-\u30ff]/.test(t);
  function skeleton(t) {
    let s = String(t || "").toLowerCase();
    if (hasKana(s)) s = kanaToRomaji(s.replace(/(^|[\s・])ザ[・\s]?/g, "$1the "));
    s = s.replace(/[^a-z0-9]/g, "")
      .replace(/ph/g, "f").replace(/th/g, "s").replace(/sh/g, "s").replace(/ch/g, "c").replace(/ck/g, "k").replace(/qu/g, "kw").replace(/x/g, "ks")
      .replace(/r(?![aeiouy])/g, "")   // non-rhotic: マーシー (Mercy), ハンマー (Hammer) have no r
      .replace(/c(?=[eiy])/g, "s").replace(/c/g, "k").replace(/q/g, "k").replace(/v/g, "b").replace(/l/g, "r").replace(/z/g, "s").replace(/j/g, "g")
      .replace(/gh/g, "").replace(/w(?![aeiou])/g, "").replace(/y/g, "").replace(/[aeiou]/g, "").replace(/(.)\1+/g, "$1")
      .replace(/n(?=[mbp])/g, "");   // ン before m/b/p: ハンマー ~ Hammer
    return s;
  }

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
      /** Japanese name and distributor of a brand, or null for a brand without a Japanese distributor. */
      jpBrand: (brand) => JA_BRAND.get(norm(brand)) || null,
      /**
       * Search the Japanese distributors' balls by name, in English or katakana: [{brand, ...product}],
       * maker-spec models and the newest first.
       */
      searchJa(q, limit = 60) {
        const raw = String(q || "").trim(); if (!raw) return [];
        const t = norm(raw), sk = skeleton(raw), kana = hasKana(raw), out = [];
        // match quality: 3 = the spelling, 2 = the sound from the start of a word, 1 = the sound anywhere
        const score = (name) => {
          if (!kana && norm(name).includes(t)) return 3;
          if (sk.length < (kana ? 2 : 3)) return 0;
          const ws = String(name).split(/[\s\-/()]+/).map(skeleton).filter(Boolean);
          for (let i = 0; i < ws.length; i++) if (sk.length <= 2 ? ws[i] === sk : ws.slice(i).join("").startsWith(sk)) return 2;
          return sk.length >= 4 && ws.join("").includes(sk) ? 1 : 0;
        };
        for (const d of DISTRIBUTORS) for (const [brand, ja] of d.brands) {
          const brandHit = raw.length >= 2 && (ja.startsWith(raw) || (!kana && norm(brand).startsWith(t)));
          for (const p of this.products(brand)) {
            const sc = Math.max(brandHit ? 2 : 0, score(p.name));
            if (sc) out.push({ brand, sc, ...p });
          }
        }
        const top = out.reduce((m, x) => Math.max(m, x.sc), 0);
        return out.filter(x => x.sc >= Math.min(top, 2))
          .sort((a, b) => (b.sc - a.sc) || (b.hasSpec - a.hasSpec) || (b.approved || "").localeCompare(a.approved || "")).slice(0, limit);
      },
      usbcInfo: usbcRaw ? { updated: usbcRaw.updated, source: usbcRaw.source, sourceUrl: usbcRaw.sourceUrl, count: usbc.length } : null
    };
  }

  return { keyOf, usbcYm, relYm, DISTRIBUTORS, skeleton, kanaToRomaji, COVER_TYPES, coverTypeOf, clean, entry, specAt, createCatalog };
});
