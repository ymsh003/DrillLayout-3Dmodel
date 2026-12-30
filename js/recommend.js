/*
 * おすすめ: which ball on which line, worked backwards from the oil pattern.
 *
 * Not a trained AI model. For each candidate ball (the customer's drilled balls, and four typical ball strengths)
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

  return { TYPICAL, COARSE, refineAround, summarize, rank, reasons, versusNote, noteFor, footBoard, lengthClass };
});
