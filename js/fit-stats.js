/**
 * Fit records → a starting point for a new customer.
 *
 * There is no published data that ties span, pitch or the grip angle to a good fit
 * in tenpin bowling, so the indicator is built from this shop's own outcomes:
 * every measure sheet the driller marked 「ちょうどよい」 (fit: "good") is a record of
 * a hand that fit — its grip style, hand length (AIST L02: wrist crease → middle
 * fingertip, mm), the middle-finger span as measured (E-G) and the grip angle on
 * a standard ball (27″ circumference), which folds span and pitch into one number.
 *
 * For a new customer of the same grip style:
 *  - with a hand length and ≥ MIN_REG records that have one: least-squares line
 *    against hand length, the estimate at this hand ± the residual SD, r and n;
 *  - otherwise, with ≥ MIN_N records: median and range;
 *  - fewer: nothing (and the count, so the driller sees why).
 *
 * Works in the browser (window.FitStats) and in Node.
 */
(function (root, factory) {
  const deps = typeof module === "object" && module.exports
    ? [require("./measure.js"), require("./drill-physics.js")]
    : [root.MeasureSheet, root.DrillPhysics];
  const api = factory(...deps);
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.FitStats = api;
})(typeof self !== "undefined" ? self : this, function (MS, D) {
  "use strict";

  const STYLES = [
    { value: "", label: "未記入" },
    { value: "conventional", label: "コンベンショナル" },
    { value: "semi", label: "セミフィンガー" },
    { value: "fingertip", label: "フィンガーチップ" }
  ];
  const FITS = [
    { value: "", label: "まだ確かめていない" },
    { value: "good", label: "ちょうどよい" },
    { value: "long", label: "長かった（伸びる）" },
    { value: "short", label: "短かった（詰まる）" }
  ];
  const MIN_N = 3, MIN_REG = 5;
  /** AIST 日本人の手の寸法データ L02 (wrist crease → middle fingertip), mm. */
  const AIST_L02 = { male: { mean: 183.4, sd: 7.7, n: 327 }, female: { mean: 169.3, sd: 6.9, n: 203 } };
  const R27 = 27 / (2 * Math.PI);
  const FRAME = { center: [0, 0, 1], up: [0, 1, 0], right: [1, 0, 0], outward: [0, 0, 1] };

  /** Middle-finger E-G span (as measured) and grip angle of a sheet, on a standard ball. */
  function sheetFit(sheet, handedness = "right") {
    const st = { ...MS.DEFAULTS, ...sheet, handedness };
    if (!MS.hasThumbHole(st)) return null;
    const holes = D.gripHoles({ radius: R27, handedness, gripFrame: FRAME }, MS.gripSpec(st, st));
    const sp = D.gripSpans(holes), ga = D.gripAngles(holes);
    if (!sp || !sp.middle || !ga || !ga.middle) return null;
    return { span: sp.middle.e2g.sheet, angle: ga.middle.deg, flatAngle: ga.middle.flat };
  }

  /** Records of good fits from the store's customers (optionally leaving one sheet out). */
  function records(customers, exceptMeasureId) {
    const out = [];
    for (const c of customers || []) for (const m of c.measures || []) {
      if (m.fit !== "good" || !m.gripStyle || m.id === exceptMeasureId) continue;
      const f = sheetFit(m, c.handedness === "left" ? "left" : "right");
      if (f) out.push({ style: m.gripStyle, hand: Number.isFinite(+m.handLengthMm) && +m.handLengthMm > 0 ? +m.handLengthMm : null, ...f });
    }
    return out;
  }

  const median = a => { const s = [...a].sort((x, y) => x - y), n = s.length; return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2; };
  /** Ordinary least squares y = a + b·x; residual SD with n − 2 degrees of freedom. */
  function fitLine(xs, ys) {
    const n = xs.length, mx = xs.reduce((s, v) => s + v, 0) / n, my = ys.reduce((s, v) => s + v, 0) / n;
    let sxx = 0, sxy = 0, syy = 0;
    for (let i = 0; i < n; i++) { const dx = xs[i] - mx, dy = ys[i] - my; sxx += dx * dx; sxy += dx * dy; syy += dy * dy; }
    if (sxx <= 0) return null;
    const b = sxy / sxx, a = my - b * mx;
    const sse = Math.max(0, syy - b * sxy);
    return { a, b, sd: n > 2 ? Math.sqrt(sse / (n - 2)) : NaN, r: syy > 0 ? sxy / Math.sqrt(sxx * syy) : 0, at: x => a + b * x };
  }
  const spread = vals => ({ med: median(vals), lo: Math.min(...vals), hi: Math.max(...vals) });

  /**
   * Indicator for a grip style and (optional) hand length.
   * → { n, nHand, mode: "none" | "dist" | "reg", span, angle, r }
   */
  function estimate(recs, style, hand) {
    const same = recs.filter(r => r.style === style);
    const withHand = same.filter(r => r.hand != null);
    const base = { n: same.length, nHand: withHand.length, style };
    if (Number.isFinite(hand) && hand > 0 && withHand.length >= MIN_REG) {
      const xs = withHand.map(r => r.hand);
      const ls = fitLine(xs, withHand.map(r => r.span)), la = fitLine(xs, withHand.map(r => r.angle));
      if (ls && la) {
        const inRange = hand >= Math.min(...xs) && hand <= Math.max(...xs);
        return { ...base, mode: "reg", hand, inRange, handRange: [Math.min(...xs), Math.max(...xs)],
          span: { est: ls.at(hand), sd: ls.sd, r: ls.r }, angle: { est: la.at(hand), sd: la.sd, r: la.r } };
      }
    }
    if (same.length >= MIN_N) return { ...base, mode: "dist", span: spread(same.map(r => r.span)), angle: spread(same.map(r => r.angle)) };
    return { ...base, mode: "none" };
  }

  return { STYLES, FITS, MIN_N, MIN_REG, AIST_L02, sheetFit, records, estimate, fitLine, median };
});
