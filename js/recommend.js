/*
 * おすすめ: which ball on which line, worked backwards from the oil pattern.
 *
 * Not a trained AI model. For each candidate ball (the customer's drilled balls, and balls of the current catalogs —
 * reactive, released since 2024, sold by a Japanese distributor, closest in cover strength to what the pattern asks
 * for on the maker's own cover chart; the four typical strengths when no catalog ball qualifies)
 * the trajectory physics (ball-motion.js) aims every laydown at the pocket and scores the expected strike rate with
 * the bowler's spread; the ball and line with the best rate (and the widest room for a miss) come first. Published
 * pattern reviews (js/data/pattern-notes.js) are shown next to it as references, never mixed into the numbers.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.Recommend = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  /**
   * Typical ball strengths for a bowler without balls of their own (or to compare with them). RG / differential /
   * PIN–PAP as commonly published; surface = friction on the dry lane, as the ball card's chips.
   */
  const TYPICAL = [
    { id: "t:strong", label: "強いボール", sub: "非対称コア・ソリッド・表面ダル", rg: 2.48, diff: 0.052, pinPap: 4, surf: 0.24 },
    { id: "t:medium", label: "中くらいのボール", sub: "対称コア・パールかハイブリッド", rg: 2.5, diff: 0.042, pinPap: 4.5, surf: 0.2 },
    { id: "t:weak", label: "弱めのボール", sub: "フレア小・ポリッシュ", rg: 2.55, diff: 0.028, pinPap: 5.5, surf: 0.16 },
    { id: "t:urethane", label: "ウレタン", sub: "ディファレンシャル小・手前から転がる", rg: 2.6, diff: 0.016, pinPap: 6, surf: 0.13 }
  ];

  /** Laydowns to try first (every 4 boards), then the two next to the best of them. */
  const COARSE = [3, 7, 11, 15, 19, 23, 27, 31, 35];
  const refineAround = (L) => [L - 2, L + 2].filter((x) => x >= 3 && x <= 37);

  /** One candidate's result from its laydown rows: best row, and the laydowns within 80 % of it. */
  function summarize(rows) {
    const ok = rows.filter((r) => r.angle != null).sort((a, b) => a.laydown - b.laydown);
    const best = ok.reduce((m, r) => (r.p > m.p ? r : m), { p: 0 });
    if (!(best.p > 0)) return { best: null, range: null, score: 0 };
    const good = ok.filter((r) => r.p >= 0.8 * best.p).map((r) => r.laydown);
    // the run of good laydowns that holds the best one
    let lo = best.laydown, hi = best.laydown;
    const set = new Set(good), step = (a, d) => [a + d, a + 2 * d].find((x) => set.has(x));
    for (let x; (x = step(lo, -1)) != null;) lo = x;
    for (let x; (x = step(hi, 1)) != null;) hi = x;
    // room for a miss counts a little: 8 boards of good laydowns add 4 % to the score
    const score = best.p * (1 + Math.min(hi - lo, 12) / 200);
    return { best, range: [lo, hi], score };
  }

  /** Candidates first by score; ties by the wider range. */
  const rank = (list) => list.filter((c) => c.best).sort((a, b) => b.score - a.score || (b.range[1] - b.range[0]) - (a.range[1] - a.range[0]));

  const lengthClass = (d) => (d <= 35 ? "short" : d >= 43 ? "long" : d >= 38 && d <= 41 ? "medium" : d < 38 ? "mshort" : "mlong");

  /**
   * Short reasons for the top result, each with the reference it comes from (or none, for the simulation itself).
   * ctx: { distance, ml, ratio, patternName }; top: ranked candidate with best / range / ball info.
   */
  function reasons(top, ctx, notes) {
    const out = [], S = (notes && notes.sources) || {};
    if (!top || !top.best) return out;
    const b = top.best, d = ctx.distance, bp = b.breakpoint.board, B = (v) => `${Math.round(v)} 枚目`;
    out.push({ text: `リリース ${top.range[0]}〜${top.range[1]} 枚目のどこからでも、ストライク率が最高の 8 割以上を保てます（計算）。` });
    const exit = d - 31;
    if (exit >= 1 && exit <= 15) {
      const gap = Math.abs(bp - exit);
      out.push({ text: `ブレイクポイントは ${B(bp)}。31 の法則の目安（${d}−31＝${exit} 枚目）${gap <= 3 ? "とほぼ同じです" : `より ${Math.round(gap)} 枚${bp < exit ? "外" : "内"}です`}。`, src: S.r31 });
    } else if (exit > 15) out.push({ text: `${d} ft の長いパターンでは 31 の法則（${exit} 枚目）は当てはまらないとされています。`, src: S.r31 });
    const lc = lengthClass(d);
    if (lc === "short") out.push({ text: `資料：${d} ft と短いパターンは奥の乾いた所が長く、外側のラインになる。${bp <= 8 ? "計算も外側（ブレイク " + B(bp) + "）です。" : `計算ではそれより内（ブレイク ${B(bp)}）が高くなりました。`}`, src: S.kegelLen });
    else if (lc === "long") out.push({ text: `資料：${d} ft と長いパターンは曲がれる距離が短く、ポケットに近いライン（内側）になる。${bp >= 10 ? "計算も内側（ブレイク " + B(bp) + "）です。" : `計算ではそれより外（ブレイク ${B(bp)}）が高くなりました。レーンの表面で大きく変わるため、実際の投球で確かめてください。`}`, src: S.kegelLen });
    else if (lc === "medium") out.push({ text: `資料：${d} ft は中くらいの長さで、レーンの表面しだいで立つ位置が大きく変わる。実際の投球で確かめてください。`, src: S.kegelLen });
    if (lc === "short" || lc === "long") out.push({ text: "資料：短い・長いパターンでは、フレアの小さいボール（PIN を PAP から遠く、ディファレンシャル .026 未満、ウレタンなど）でブレイクポイントを長く取るのが手堅い。", src: S.kegelLS });
    if (Number.isFinite(ctx.ratio) && ctx.ratio < 3) out.push({ text: `レシオ ${ctx.ratio.toFixed(1)}：1 と低く、外へのミスが戻ってきにくいパターンです。`, src: S.btm4 });
    return out;
  }

  /** How the simulated line compares with what a player said about the pattern (null when the note gives no boards). */
  function versusNote(top, note) {
    if (!top || !top.best || !note) return null;
    const bp = top.best.breakpoint.board, r = note.bp || note.play;
    if (!r) return null;
    const what = note.bp ? "ブレイクポイント" : "使うところ";
    if (bp >= r[0] - 1.5 && bp <= r[1] + 1.5) return `計算のブレイクポイント（${bp.toFixed(1)} 枚目）は、資料の${what}（${r[0]}〜${r[1]} 枚目）と合っています。`;
    return `計算のブレイクポイント（${bp.toFixed(1)} 枚目）は、資料の${what}（${r[0]}〜${r[1]} 枚目）より${bp < r[0] ? "外" : "内"}です。`
      + (note.minBoard && bp < note.minBoard ? `資料では ${note.minBoard} 枚目より外は使えないとされています。` : "")
      + `資料は 2012 年当時（${note.ft} ft）のパターンについてのもので、計算はレーンの表面を平らと見ています。実際の投球で確かめてください。`;
  }

  /** The published review of a PBA animal pattern, if the pattern's name says which one. */
  function noteFor(name, notes) {
    const n = String(name || "").toLowerCase();
    const p = notes && notes.patterns ? notes.patterns.find((x) => n.includes(x.match)) : null;
    return p ? { ...p, source: notes.sources[p.src] } : null;
  }

  /** Where the sliding foot goes: most bowlers release 4–8 boards outside of it (Kegel), so about 5 boards inside. */
  const footBoard = (laydown) => Math.min(39, Math.round(laydown + 5));

  // ------------------------------------------------------------ current catalog balls and maker cover charts
  const key = (t) => String(t || "").toUpperCase().replace(/[^A-Z0-9+]/g, "");
  /** Longest chart name the cover name starts with (both without spaces, dashes or ™). */
  function longestPrefix(list, cover) {
    const c = key(cover); let best = -1, len = 0;
    list.forEach((n, i) => { const k = key(n); if (k && c.startsWith(k) && k.length > len) { best = i; len = k.length; } });
    return best;
  }
  const coreKey = (t) => { let k = key(t).replace(/\+/g, ""); for (let o; o !== k;) { o = k; k = k.replace(/(CORE|TECHNOLOGY|TECH|WEIGHTBLOCK|AI)$/, ""); } return k; };
  /** The core's place on Storm's chart (same name once "Core", "A.I.", "Tech" are dropped), or null. */
  function stormCore(core, CS) {
    if (!core || !CS.stormCores) return null;
    const want = coreKey((CS.coreAlias || {})[coreKey(core)] || core);
    const i = CS.stormCores.findIndex((n) => coreKey(n) === want);
    return i < 0 ? null : { s: 1 - i / (CS.stormCores.length - 1), rank: i + 1, of: CS.stormCores.length, name: CS.stormCores[i] };
  }
  const typeOf = (b) => { const c = String(b.cover || "").toLowerCase(); return /solid/.test(c) ? "solid" : /hybrid/.test(c) ? "hybrid" : /pearl/.test(c) ? "pearl" : b.coverType || ""; };
  /**
   * Where the ball's coverstock sits on its maker's chart: { s: 0 weakest … 1 strongest within the brand, rank, of,
   * src } or null when the maker publishes no chart or the cover is not on it.
   */
  function coverStrength(b, CS) {
    if (!b || !CS || !b.cover) return null;
    const brand = b.brand;
    if (brand === "Storm") {
      const i = longestPrefix(CS.storm, b.cover); if (i < 0) return null;
      const cov = 1 - i / (CS.storm.length - 1), core = stormCore(b.core, CS);
      // Storm ranks cores on the same chart: the ball's strength is the mean of its cover's and its core's place
      return { s: core ? (cov + core.s) / 2 : cov, cover: cov, rank: i + 1, of: CS.storm.length, name: CS.storm[i], src: "storm", core };
    }
    if (brand === "Roto Grip") {
      const t = typeOf(b), list = CS.roto[t]; if (!list) return null;
      const i = longestPrefix(list, b.cover); if (i < 0) return null;
      return { s: 1 - i / (list.length - 1), rank: i + 1, of: list.length, name: `${list[i]} ${({ solid: "Solid", hybrid: "Hybrid", pearl: "Pearl" })[t]}`, src: "roto", type: t };
    }
    if (brand === "900 Global") {
      const m = String(b.cover).match(/(?:^|RB\s*|Reserve Blend\s*)(\d{2})(?=[\s_]|$)/i), rb = m ? +m[1] : NaN;
      if (!(rb >= CS.g900.min && rb <= CS.g900.max)) return null;
      return { s: (rb - CS.g900.min) / (CS.g900.max - CS.g900.min), rank: null, of: null, name: `RB${rb}`, src: "g900" };
    }
    return null;
  }
  /** Polished, gloss or compound finishes read the lane later than a sanded one (Storm / Hammer finish names). */
  const shiny = (surface) => /polish|gloss|power edge|compound|shine/i.test(String(surface || ""));
  /**
   * Friction on the dry lane for the simulation: from the cover's place on its maker's chart, a little lower for a
   * shiny finish; covers with no chart keep the cover-type value (`fallback`).
   */
  function surfFor(b, cs, fallback) {
    if (!cs) return fallback;
    const ure = /urethane/i.test(b.cover || "") || b.coverType === "urethane";
    const c = cs.cover != null ? cs.cover : cs.s;   // friction is the cover's; the core does not change it
    const base = ure ? 0.13 + 0.03 * c : 0.15 + 0.09 * c;
    return +(base - (shiny(b.surface) ? 0.02 : 0)).toFixed(3);
  }
  /**
   * How strong a cover the pattern asks for, 0 … 1: more oil asks for more (Kegel, "Length vs. Volume": volume decides
   * how much friction is left), a long pattern a little more, a short one a little less.
   */
  function targetStrength(ctx) {
    const ml = ctx && ctx.ml, d = ctx && ctx.distance;
    let t = ml > 0 ? (ml - 18) / 12 : 0.5;
    if (d >= 43) t += 0.1; else if (d <= 35) t -= 0.1;
    return Math.max(0, Math.min(1, t));
  }
  /** 1 = the ball's place (0 … 1, `lineup` when scaled to its brand's current balls) is exactly what the pattern asks for. */
  const fitOf = (cs, target) => (cs ? 1 - Math.abs((cs.lineup != null ? cs.lineup : cs.s) - target) : null);
  /** Release date "11/28/25", "May 16, 2024" or "2024-05-16" → "2024-05-16" (or ""). */
  function isoDate(t) {
    const s = String(t || "").trim(); let m;
    if ((m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/))) { const y = +m[3] < 100 ? 2000 + +m[3] : +m[3]; return `${y}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}`; }
    if ((m = s.match(/^(\d{4})-(\d{2})-(\d{2})/))) return m[0];
    const d = Date.parse(s); return isNaN(d) ? "" : new Date(d).toISOString().slice(0, 10);
  }
  /**
   * Catalog balls to simulate: reactive, released since `since`, sold by a Japanese distributor, with a place on their
   * maker's cover chart; closest to the strength the pattern asks for first, one colour of a model, at most `n`.
   * items: [{ b (catalog ball), sp (spec at 15 lb), ja }].
   */
  const eligible = (items, CS, since) => items.map((x) => ({ ...x, cs: coverStrength(x.b, CS), date: isoDate(x.b.releaseDate) }))
    .filter((x) => x.cs && x.ja && x.date >= since && !/poly|plastic|clear/i.test(x.b.cover || ""));
  /**
   * The makers' scales differ (Storm: cover and core; Roto Grip and 900 Global: cover only), so each brand's strengths
   * are spread over 0 … 1 across its own current balls: 1 = the strongest current ball of that brand, 0 = the weakest.
   * Returns (ball, cs) → that place, or the raw place for a brand without current balls.
   */
  function brandScale(items, CS, { since = "2024-01-01" } = {}) {
    const span = {};
    for (const x of eligible(items, CS, since)) { const r = span[x.b.brand] || (span[x.b.brand] = [1, 0]); r[0] = Math.min(r[0], x.cs.s); r[1] = Math.max(r[1], x.cs.s); }
    return (b, cs) => { const r = cs && span[b.brand]; return !cs ? null : r && r[1] > r[0] ? Math.max(0, Math.min(1, (cs.s - r[0]) / (r[1] - r[0]))) : cs.s; };
  }
  function pickCatalog(items, CS, target, { since = "2024-01-01", n = 6 } = {}) {
    const seen = new Map(), scale = brandScale(items, CS, { since });
    return eligible(items, CS, since)
      .map((x) => { const cs = { ...x.cs, lineup: scale(x.b, x.cs) }; return { ...x, cs, fit: 1 - Math.abs(cs.lineup - target) }; })
      .sort((a, c) => c.fit - a.fit || c.date.localeCompare(a.date))
      .filter((x) => {
        // one of each model (colours and same-spec variants count once), at most three of one brand
        const model = `${x.b.brand}|${String(x.b.name).split(/\s*[-–]\s*/)[0].replace(/\s+(B\/C\/P|BLACK|WHITE|BLUE|RED|PINK|PURPLE|TEAL|GOLD|KIWI)\b.*$/i, "").toUpperCase()}`;
        const spec = `${x.b.brand}|${key(x.b.cover)}|${x.sp && x.sp.rgLow}|${x.sp && x.sp.diff}`;
        const brand = `#${x.b.brand}`, nb = seen.get(brand) || 0;
        if (seen.has(model) || seen.has(spec) || nb >= 3) return false;
        seen.set(model, 1); seen.set(spec, 1); seen.set(brand, nb + 1); return true;
      })
      .slice(0, n);
  }
  /**
   * The value the list is ordered by: the simulation's score, weighted by how well the cover's strength (maker chart)
   * suits the pattern — ×0.9 for the worst fit up to ×1.1 for an exact one; balls with no chart are left as computed.
   */
  const weigh = (score, fit) => (fit == null ? score : score * (0.9 + 0.2 * fit));

  return { TYPICAL, COARSE, refineAround, summarize, rank, reasons, versusNote, noteFor, footBoard, lengthClass,
    coverStrength, surfFor, targetStrength, fitOf, isoDate, pickCatalog, brandScale, weigh };
});
