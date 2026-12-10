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
  // Default pattern, built in so the first simulation needs no 1.2 MB library load.
  const DEFAULT_ID = "2022-starting-house-pattern";
  const BUILTIN = {"id":"2022-starting-house-pattern","name":"2022 Starting House Pattern","group":"House Patterns","length":43,"volume":25.4,"forward_ml":12.1,"reverse_ml":13.3,"ratio":"12.00:1","pump":"50µL","tanks":"KEGEL","features":["REVERSE DROP BRUSH"],"url":"https://patternlibrary.kegel.net/pattern/545fb956-b07e-ec11-8d21-0022480a1ca2","f":[["2L","2R",1,50,14,0,0,1850],["9L","9R",1,50,18,0,2.52,1150],["10L","10R",2,50,18,2.52,7.56,2100],["11L","11R",3,50,18,7.56,15.12,2850],["12L","12R",4,50,18,15.12,25.2,3400],["13L","13R",1,50,18,25.2,27.72,750],["2L","2R",0,50,18,27.72,38,0],["2L","2R",0,50,22,38,43,0]],"r":[["2L","2R",0,50,30,40,37,0],["12L","12R",2,50,18,37,31.96,1700],["11L","11R",2,50,18,31.96,26.92,1900],["10L","10R",3,50,18,26.92,19.36,3150],["9L","9R",3,50,18,19.36,11.8,3450],["8L","8R",1,50,18,11.8,9.28,1250],["2L","2R",1,50,18,9.28,6.76,1850],["2L","2R",0,50,18,6.76,0,0]],"forward":[{"start":"2L","stop":"2R","loads":1,"mics":50,"speed":14,"from":0,"to":0,"total":1850},{"start":"9L","stop":"9R","loads":1,"mics":50,"speed":18,"from":0,"to":2.52,"total":1150},{"start":"10L","stop":"10R","loads":2,"mics":50,"speed":18,"from":2.52,"to":7.56,"total":2100},{"start":"11L","stop":"11R","loads":3,"mics":50,"speed":18,"from":7.56,"to":15.12,"total":2850},{"start":"12L","stop":"12R","loads":4,"mics":50,"speed":18,"from":15.12,"to":25.2,"total":3400},{"start":"13L","stop":"13R","loads":1,"mics":50,"speed":18,"from":25.2,"to":27.72,"total":750},{"start":"2L","stop":"2R","loads":0,"mics":50,"speed":18,"from":27.72,"to":38,"total":0},{"start":"2L","stop":"2R","loads":0,"mics":50,"speed":22,"from":38,"to":43,"total":0}],"reverse":[{"start":"2L","stop":"2R","loads":0,"mics":50,"speed":30,"from":40,"to":37,"total":0},{"start":"12L","stop":"12R","loads":2,"mics":50,"speed":18,"from":37,"to":31.96,"total":1700},{"start":"11L","stop":"11R","loads":2,"mics":50,"speed":18,"from":31.96,"to":26.92,"total":1900},{"start":"10L","stop":"10R","loads":3,"mics":50,"speed":18,"from":26.92,"to":19.36,"total":3150},{"start":"9L","stop":"9R","loads":3,"mics":50,"speed":18,"from":19.36,"to":11.8,"total":3450},{"start":"8L","stop":"8R","loads":1,"mics":50,"speed":18,"from":11.8,"to":9.28,"total":1250},{"start":"2L","stop":"2R","loads":1,"mics":50,"speed":18,"from":9.28,"to":6.76,"total":1850},{"start":"2L","stop":"2R","loads":0,"mics":50,"speed":18,"from":6.76,"to":0,"total":0}]};
  let lib = null;
  const grids = new Map();
  function register(list) { lib = list; grids.clear(); }
  function library() {
    if (!lib && typeof module === "object" && module.exports) { try { lib = require("./data/oil-patterns.js"); } catch (e) { lib = []; } }
    return lib || [];
  }
  function find(id) { if (!id) return null; return library().find(p => p.id === id) || (id === DEFAULT_ID ? BUILTIN : null); }
  /** Cached grid for a library pattern id (null if unknown). */
  function gridFor(id) {
    if (!id) return null;
    if (!grids.has(id)) { const p = find(id); grids.set(id, p ? gridOf(p) : null); }
    return grids.get(id);
  }

  return { DEFAULT_ID, BOARDS, UNITS_PER_UL_FT, get BRUSH_CARRY() { return BRUSH_CARRY; }, setBrushCarry(v) { BRUSH_CARRY = v; grids.clear(); }, boardOf, gridOf, sample, totals, ratioAt, register, library, find, gridFor };
});
