/**
 * The ball's surface finish (sanding grit) and its effect on dry-lane friction.
 *
 * Roughness by grit: USBC "Ball Motion Study: Phase I and II Final Report", Figure 11 (surface roughness Ra of 18
 * market balls finished with Abralon 180–4000 and polished; values read from the plot's main cluster, the stated
 * 500-grit average being 26 µin). The same study ranks surface roughness among the strongest factors in ball path:
 * a rougher surface gives a sooner transition through the phases of ball motion.
 *
 * Friction: dry-lane µ is scaled by 1 + K·ln(Ra / Ra₁₀₀₀), relative to the ball's factory finish. K (0.16) is this
 * app's assumption, set so that a polished cover gets 0.8× and a 500-grit one 1.06× the 1000-grit friction, which
 * matches the spread the app already used between dull solid, reactive and polished covers. A factory polish or
 * compound over the last grit counts as "polish" (0.75×).
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api; else root.BallSurface = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  const RA = { 360: 35, 500: 26, 1000: 18, 1500: 13, 2000: 10, 3000: 7.1, 4000: 5, polish: 5 };   // µin
  const K = 0.16, POLISH = 0.75;
  const GRITS = [["box", "工場出荷のまま"], [360, "360"], [500, "500"], [1000, "1000"], [2000, "2000"], [3000, "3000"], [4000, "4000"], ["polish", "ポリッシュ"]];
  const factor = (key) => (key === "polish" ? POLISH : RA[key] ? 1 + K * Math.log(RA[key] / RA[1000]) : 1);
  /** Grit of a finish as written by a maker or a shop ("2000 Grit", "500, 1000, 2000 Siaair / Factory Compound", "Reacta Gloss"). */
  function parse(text) {
    const s = String(text || "").toLowerCase();
    if (!s.trim()) return null;
    if (/polish|compound|gloss|shine|power edge|4k-fast|ポリッシュ|コンパウンド/.test(s)) return "polish";
    const nums = (s.match(/\d{3,4}/g) || []).map(Number).filter((n) => n >= 180 && n <= 5000);
    if (!nums.length) return null;
    const g = nums[nums.length - 1];                  // the last pad decides the finish
    const keys = Object.keys(RA).filter((k) => k !== "polish").map(Number);
    return keys.reduce((a, b) => (Math.abs(Math.log(b / g)) < Math.abs(Math.log(a / g)) ? b : a));
  }
  /** Friction multiplier for the chosen finish against the ball's factory finish (unknown factory finish: 1000 grit). */
  function ratio(factoryText, chosen) {
    if (chosen == null || chosen === "box") return 1;
    const box = parse(factoryText) || 1000;
    return factor(chosen) / factor(box);
  }
  const label = (key) => (key === "polish" ? "ポリッシュ" : key === "box" || key == null ? "工場出荷" : `${key} 番`);
  return { RA, K, POLISH, GRITS, factor, parse, ratio, label };
});
