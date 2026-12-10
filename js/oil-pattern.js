/*
 * Oil patterns from lane-machine load tables (Kegel pattern sheets).
 *
 * A Kegel sheet lists forward and reverse loads: start board, stop board,
 * number of loads, µL per board ("mics"), speed and the distance window.
 * Boards are written from each edge: "2L" = 2nd board from the left gutter,
 * "2R" = 2nd from the right (board 40 − 2 counted from the left).
 * One load crosses the lane once and puts `mics` µL on every board between
 * start and stop, spread over the distance the machine travels during that
 * load; so the window gets loads × mics µL per board, spread evenly
 * (T.OIL on the sheet = loads × mics × boards). On some multi-pump sheets a
 * row's T.OIL is twice that; the sheet's T.OIL is used when given, which makes
 * every bundled pattern add up to the sheet's volume.
 *
 * gridOf() turns the loads into oil per board per foot (µL/board/ft) on a
 * 39 × (length / dx) grid, smoothed over about one board and one foot
 * (brush and buffer spread), and converts it to the "units" the lane model's
 * friction uses: 1 µL/board/ft ≈ 1.4 units. This is an estimate: the USBC Ball
 * Motion Study 53 ft profile integrates to ≈ 910 unit·ft per board, and a
 * typical 25 mL pattern spread over 39 boards is ≈ 640 µL per board, so
 * 910 / 640 ≈ 1.4.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.OilPattern = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  const BOARDS = 39;
  const UNITS_PER_UL_FT = 1.0;
  /** Share of each forward load the buffer brush carries from its window on to the pattern distance. */
  let BRUSH_CARRY = 0.4;

  /** "2L" → 2, "2R" → 38, "20" → 20 (board counted from the left, 1–39). */
  function boardOf(s) {
    const m = /^\s*(\d+)\s*([LR]?)\s*$/i.exec(String(s));
    if (!m) return NaN;
    const n = +m[1];
    return m[2].toUpperCase() === "R" ? BOARDS + 1 - n : n;
  }

  /** Oil grid: { dx, nx, length, boards, data: Float64Array (units), ul: Float64Array (µL/board/ft) }. */
  function gridOf(p, { dx = 0.5, smooth = true, carry = BRUSH_CARRY } = {}) {
    const length = Math.max(1, Number(p.length) || 0, ...[...(p.forward || []), ...(p.reverse || [])].map(r => Math.max(r.from, r.to)));
    const nx = Math.ceil(length / dx);
    const ul = new Float64Array(nx * BOARDS);
    for (const r of [...(p.forward || []), ...(p.reverse || [])]) {
      if (!(r.loads > 0)) continue;
      const a = boardOf(r.start), b = boardOf(r.stop);
      if (!Number.isFinite(a) || !Number.isFinite(b)) continue;
      const x0 = Math.min(r.from, r.to), x1 = Math.max(r.from, r.to);
      if (x1 - x0 < 1e-6) continue;
      const nb = Math.abs(b - a) + 1;
      const perBoard = Number.isFinite(r.total) && r.total > 0 ? r.total / nb : r.loads * r.mics; // the sheet's T.OIL wins (multi-pump rows)
      // forward pass: the brush carries a share of the oil on to the pattern distance
      const fwd = (p.forward || []).includes(r), tail = fwd && carry > 0 && length - x1 > 0.5 ? carry : 0;
      const put = (lo, hi, amount) => {
        const dens = amount / (hi - lo); // µL per board per ft
        for (let i = 0; i < nx; i++) {
          const c0 = i * dx, c1 = c0 + dx, ov = Math.min(c1, hi) - Math.max(c0, lo);
          if (ov <= 0) continue;
          const v = dens * ov / dx;
          for (let k = Math.min(a, b); k <= Math.max(a, b); k++) ul[i * BOARDS + k - 1] += v;
        }
      };
      put(x0, x1, perBoard * (1 - tail));
      if (tail) put(x1, length, perBoard * tail);
    }
    let g = ul;
    if (smooth) {
      // across: [¼ ½ ¼] over boards; along: box over ±1 ft
      const t = new Float64Array(g.length);
      for (let i = 0; i < nx; i++) for (let k = 0; k < BOARDS; k++) {
        const c = g[i * BOARDS + k], l = k > 0 ? g[i * BOARDS + k - 1] : c, r = k < BOARDS - 1 ? g[i * BOARDS + k + 1] : c;
        t[i * BOARDS + k] = 0.25 * l + 0.5 * c + 0.25 * r;
      }
      const w = Math.max(1, Math.round(1 / dx)), u = new Float64Array(g.length);
      for (let i = 0; i < nx; i++) for (let k = 0; k < BOARDS; k++) {
        let s = 0, n = 0;
        for (let j = Math.max(0, i - w); j <= Math.min(nx - 1, i + w); j++) { s += t[j * BOARDS + k]; n++; }
        u[i * BOARDS + k] = s / n;
      }
      g = u;
    }
    const data = g.map(v => v * UNITS_PER_UL_FT);
    return { dx, nx, length, boards: BOARDS, data, ul: g };
  }

  /** Oil units at (ft from the foul line, board from the left 0–39, continuous). */
  function sample(grid, x, bl) {
    if (x < 0 || x >= grid.length) return 0;
    const fx = Math.min(grid.nx - 1.000001, Math.max(0, x / grid.dx - 0.5));
    const fb = Math.min(BOARDS - 1.000001, Math.max(0, bl - 0.5));
    const i = Math.floor(fx), k = Math.floor(fb), tx = fx - i, tb = fb - k;
    const i2 = Math.min(grid.nx - 1, i + 1), k2 = Math.min(BOARDS - 1, k + 1), d = grid.data;
    return (d[i * BOARDS + k] * (1 - tb) + d[i * BOARDS + k2] * tb) * (1 - tx) + (d[i2 * BOARDS + k] * (1 - tb) + d[i2 * BOARDS + k2] * tb) * tx;
  }

  /** Totals from the load table: mL forward / reverse, and the sheet's check (T.OIL = loads × mics × boards). */
  function totals(p) {
    const sum = rows => (rows || []).reduce((s, r) => s + (Number.isFinite(r.total) ? r.total : r.loads * r.mics * (Math.abs(boardOf(r.stop) - boardOf(r.start)) + 1)), 0) / 1000;
    const f = sum(p.forward), r = sum(p.reverse);
    return { forward: f, reverse: r, volume: f + r };
  }

  /** Kegel-style ratio: oil on the middle boards (18L–18R) over the outside (3L–7L, 3R–7R), at a distance. */
  function ratioAt(grid, x) {
    const i = Math.min(grid.nx - 1, Math.floor(x / grid.dx)), row = k => grid.ul[i * BOARDS + k - 1];
    let mid = 0, out = 0;
    for (let k = 18; k <= 22; k++) mid += row(k);
    for (let k = 3; k <= 7; k++) out += row(k) + row(BOARDS + 1 - k);
    return out > 0 ? (mid / 5) / (out / 10) : Infinity;
  }

  // Library: js/data/oil-patterns.js registers the bundled patterns (browser),
  // or is required on first use (Node).
  let lib = null;
  const grids = new Map();
  function register(list) { lib = list; grids.clear(); }
  function library() {
    if (!lib && typeof module === "object" && module.exports) { try { lib = require("./data/oil-patterns.js"); } catch (e) { lib = []; } }
    return lib || [];
  }
  function find(id) { return id ? library().find(p => p.id === id) || null : null; }
  /** Cached grid for a library pattern id (null if unknown). */
  function gridFor(id) {
    if (!id) return null;
    if (!grids.has(id)) { const p = find(id); grids.set(id, p ? gridOf(p) : null); }
    return grids.get(id);
  }

  return { BOARDS, UNITS_PER_UL_FT, get BRUSH_CARRY() { return BRUSH_CARRY; }, setBrushCarry(v) { BRUSH_CARRY = v; grids.clear(); }, boardOf, gridOf, sample, totals, ratioAt, register, library, find, gridFor };
});
