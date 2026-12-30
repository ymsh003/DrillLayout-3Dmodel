/*
 * Ball motion on an oil pattern, for the viewer.
 *
 * The physics is lane-sim.js (from this repository's DrillLayout branch): a rigid ball with its full inertia tensor
 * (RG, differential, intermediate differential, PIN–PAP), regularised Coulomb friction μ(oil), the oil the coverstock
 * picks up and carries (oil rings), and air drag. Calibrated there on the USBC Harry test path (RMS 1.04 in).
 * This file maps the viewer's oil grid and the bowler's inputs onto it, and adds the strike probability and line search.
 *
 * grid: the viewer's oilGrid — grid[b-1][ft] in units, b = 1..39 counted from the LEFT, ft = 0..59.
 * Boards in this API are counted from the bowler's gutter side (right-hander: from the right); board n is the n-th board
 * (its centre is n − 0.5 board widths from the edge).
 * Angles: + = toward the middle of the lane (a right-hander's left).
 */
(function (root, factory) {
  const sim = (typeof module === "object" && module.exports) ? require("./lane-sim.js") : root.LaneSim;
  const api = factory(sim);
  if (typeof module === "object" && module.exports) module.exports = api; else root.BallMotion = api;
})(typeof self !== "undefined" ? self : this, function (S) {
  "use strict";
  const IN = 0.0254, FT = 0.3048, MPH = 0.44704;
  const BW_IN = S.BOARD, BW = BW_IN * IN, NB = 39, HEADPIN_FT = 60, ARROWS_FT = 15;
  const RADIUS_IN = 27 / (2 * Math.PI);                 // 27 in circumference (USBC maximum)

  // USBC Pin Carry Study (Bowl Expo 2009), BowlScore, all approved pins: strike % by entry angle and offset (in)
  const CARRY_OFF = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.25, 2.5, 2.75, 3, 3.25, 3.5, 3.75, 4, 4.25, 4.5, 4.75, 5, 5.25, 5.5];
  const CARRY = {
    2: [18, 12, 14, 53, 65, 79, 92, 93, 94, 96, 82, 72, 31, 15, 41, 28, 22, 28, 43, 28, 9],
    4: [2, 7, 48, 61, 77, 86, 94, 89, 99, 97, 91, 76, 62, 35, 50, 67, 65, 55, 38, 12, 4],
    6: [19, 58, 56, 86, 94, 93, 97, 99, 100, 99, 97, 83, 80, 49, 41, 69, 79, 61, 28, 7, 8]
  };
  function carryAt(table, off) {
    if (!(off >= CARRY_OFF[0]) || off > CARRY_OFF[CARRY_OFF.length - 1]) return 0;
    let i = 0; while (i < CARRY_OFF.length - 2 && off > CARRY_OFF[i + 1]) i++;
    const t = (off - CARRY_OFF[i]) / (CARRY_OFF[i + 1] - CARRY_OFF[i]);
    return (table[i] + (table[i + 1] - table[i]) * t) / 100;
  }
  /** Strike probability from the offset from the headpin centre on the pocket side (in) and the entry angle (deg). */
  function strikeProb(offIn, angDeg) {
    if (!(angDeg > 0)) return 0;
    if (angDeg <= 2) return carryAt(CARRY[2], offIn) * angDeg / 2;
    if (angDeg >= 6) return carryAt(CARRY[6], offIn);
    const [a, b] = angDeg <= 4 ? [2, 4] : [4, 6], t = (angDeg - a) / (b - a);
    return carryAt(CARRY[a], offIn) * (1 - t) + carryAt(CARRY[b], offIn) * t;
  }
  const POCKET_IN = 2.6;                                 // offset with the highest carry at 4–6°

  // ---------- inputs → lane-sim ----------
  const FRICTION = { muDry: S.DEFAULT_PATTERN.muDry, muLub: S.DEFAULT_PATTERN.muLub, u0: S.DEFAULT_PATTERN.u0 };
  const DEFAULT_BALL = { weightLb: 15, rg: 2.50, diff: 0.040, intDiff: 0, pinPap: 4.5 };
  const FAST = { dt: 1e-3, cover: { points: 400 } };      // same path as the reference step (Harry RMS 1.04 in either way)
  const gridCache = new WeakMap();
  function laneGridOf(grid) {
    const nx = grid[0].length, data = new Float64Array(nx * NB);
    for (let i = 0; i < nx; i++) for (let k = 0; k < NB; k++) data[i * NB + k] = grid[k][i];
    return { length: nx, nx, dx: 1, boards: NB, data };
  }
  function laneGrid(grid) {
    let g = gridCache.get(grid);
    if (!g) { g = laneGridOf(grid); gridCache.set(grid, g); }
    return g;
  }
  /** Body frame: PIN = +Z (low-RG axis); the PAP sits pinPap inches (surface arc) from the PIN. */
  function ballBody(b, left) {
    if (b && b.body) return b.body;   // a drilled ball from the drill app: { radiusIn, massOz, inertia, cgOffsetIn, pap, gc } (already in its hand)
    const B = { ...DEFAULT_BALL, ...b };
    const M = B.weightLb * 16, lo = B.rg, hi = B.rg + B.diff, mid = hi - B.intDiff;
    const th = Math.min(Math.PI / 2, B.pinPap / RADIUS_IN);
    return { radiusIn: RADIUS_IN, massOz: M, inertia: [[M * mid * mid, 0, 0], [0, M * hi * hi, 0], [0, 0, M * lo * lo]], pap: [0, Math.sin(th), Math.cos(th)], gc: [left ? -1 : 1, 0, 0] };   // a left-hander's ball is the mirror image
  }

  /**
   * shot: { speed (mph), rpm, rotation, tilt (deg), laydown (board at the foul line), angle (deg) or target (board at 15 ft),
   *         left, ball: { weightLb, rg, diff, intDiff, pinPap } }
   * opt: { friction: { muDry, muLub, u0 }, path: true, exact: true (reference time step) }
   */
  function simulate(grid, shot, opt = {}) {
    const ang = shot.angle != null ? shot.angle : Math.atan(((shot.target - shot.laydown) * BW) / (ARROWS_FT * FT)) * 180 / Math.PI;
    const F = { ...FRICTION, ...(opt.friction || {}) };
    const r = S.simulateShot({
      ball: ballBody(shot.ball, shot.left), handedness: shot.left ? "left" : "right",
      shot: { speedMph: shot.speed, rpm: shot.rpm, axisRotation: shot.rotation, axisTilt: shot.tilt, launchAngle: -ang, releaseBoard: shot.laydown - 0.5 },
      pattern: { grid: laneGrid(grid), volume: 1, muDry: F.muDry, muLub: F.muLub, u0: F.u0 },
      ...(opt.exact ? {} : FAST), sampleEvery: opt.path ? 5 : 10
    });
    const ev = r.events, last = r.samples[r.samples.length - 1];
    const gutter = !!r.gutter, reached = !gutter && last.x >= HEADPIN_FT - 1e-6;
    const s = last.board, entryAngle = ev.atPins ? ev.atPins.entryAngle : null;
    const offIn = (19.5 - s) * BW_IN;                      // headpin centre = middle of board 20
    return {
      launchAngle: ang, entryBoard: s + 0.5, entryAngle, offsetIn: offIn, strike: reached ? strikeProb(offIn, entryAngle) : 0,
      gutter, reached, rollFt: ev.rollStart, breakpoint: { ft: ev.breakpoint.x, board: ev.breakpoint.board + 0.5 },
      speedAtPins: ev.atPins ? ev.atPins.speedMph : null, hookBoards: ev.totalHookBoards,
      path: opt.path ? r.samples.map((q, i) => ({ ...(opt.detail ? { q: q.q, track: r.track[i], axis: r.axisPath[i], rpm: q.rpm, rot: q.axisRotation, tilt: q.axisTilt, ux: q.ux, uy: q.uy, vx: q.vx, vy: q.vy, sr: q.slipRatio } : {}), t: q.t, mph: q.speedMph, ft: q.x, board: q.board + 0.5, slip: q.slipRatio < 0.03 ? 0 : q.slip, acc: q.latAcc, mu: q.mu, oil: q.laneOil, ballOil: q.ballOil })) : null
    };
  }

  /**
   * Carry-down. Each ball exchanges oil with the lane under its track (lane-sim's oil-ring film, booked by mass:
   * what the ball surface gains is taken off the lane cell it rolls over, what it loses is laid down there), so it
   * lifts oil in the front and lays it down further on, also past the pattern end, where the next ball then finds
   * less friction (μ falls with the oil, lane-sim muOfOil). The lane cell is one board × 1 ft.
   * shot: a bowler with a line ({ ...bowler, laydown, angle }); opt: { err: { angle, speed }, laySd, friction, seed }
   */
  function makeRng(seed) {
    let s = seed || 20240611;
    const rnd = () => { s = (s * 1103515245 + 12345) % 2147483648; return (s + 0.5) / 2147483648; };
    return { rnd, gauss: () => Math.sqrt(-2 * Math.log(rnd())) * Math.cos(2 * Math.PI * rnd()) };
  }
  /** One ball down the lane: changes g (array of Float64Array per board) in place. */
  function wearShot(g, shot, opt, rng) {
    const err = shot.err || opt.err || { angle: 0.3, speed: 0.3 }, laySd = shot.laySd ?? (opt.laySd == null ? 1.5 : opt.laySd);
    const F = { ...FRICTION, ...(opt.friction || {}), ...(shot.friction || {}) }, nx = g[0].length, cellIn2 = BW_IN * 12;
    const acc = new Float64Array(nx * NB);
    const lay = Math.min(38.5, Math.max(1.5, shot.laydown + laySd * rng.gauss()));
    S.simulateShot({
      ball: ballBody(shot.ball, shot.left), handedness: shot.left ? "left" : "right",
      shot: { speedMph: shot.speed + err.speed * rng.gauss(), rpm: shot.rpm, axisRotation: shot.rotation, axisTilt: shot.tilt, launchAngle: -(shot.angle + err.angle * rng.gauss()), releaseBoard: lay - 0.5 },
      pattern: { grid: laneGridOf(g), volume: 1, muDry: F.muDry, muLub: F.muLub, u0: F.u0 }, ...FAST, sampleEvery: 1000,
      cover: { ...FAST.cover, ...(opt.cover || {}), ...(shot.cover || {}) },
      onContact: (x, y, d) => {
        const i = Math.floor(x), k = Math.floor((S.LANE.width - y) / BW_IN);
        if (i >= 0 && i < nx && k >= 0 && k < NB) acc[i * NB + k] += d;          // lane units × in²
      }
    });
    for (let j = 0; j < acc.length; j++) if (acc[j]) { const i = Math.floor(j / NB), k = j % NB; g[k][i] = Math.max(0, g[k][i] + acc[j] / cellIn2); }
  }
  /** Order of the shots of several bowlers taking turns: each one's shots spread evenly over the session. */
  function wearOrder(list) {
    const n = list.map((b) => Math.max(0, Math.round(b.shots || 0))), done = n.map(() => 0), order = [];
    const total = n.reduce((a, c) => a + c, 0);
    for (let t = 0; t < total; t++) {
      let best = -1, key = Infinity;
      n.forEach((m, i) => { if (done[i] < m) { const k = (done[i] + 0.5) / m; if (k < key - 1e-12) { key = k; best = i; } } });
      order.push(best); done[best]++;
    }
    return order;
  }
  /** The lane after several bowlers: list = [{ shot, shots }], taking turns. Returns a new grid. */
  function wearMulti(grid, list, opt = {}) {
    const g = grid.map((r) => Float64Array.from(r)), rng = makeRng(opt.seed);
    for (const i of wearOrder(list)) wearShot(g, list[i].shot, opt, rng);
    return g;
  }
  /** One bowler down one line (`shots` balls). */
  function wear(grid, shot, shots, opt = {}) { return wearMulti(grid, [{ shot, shots }], opt); }
  /** A spare shooter with a plastic ball: alternately the 10 pin and the 7 pin, straight across the lane. */
  const PLASTIC = { ball: { weightLb: 15, rg: 2.6, diff: 0.005, intDiff: 0, pinPap: 4.5 }, friction: { muDry: 0.10 }, cover: { absorb: 0 }, speed: 17, rpm: 150, rotation: 10, tilt: 10 };
  function spareShots(left, shots) {
    // boards from the bowler's gutter: 10 pin ≈ board 3 at 63 ft (stand on 30); 7 pin ≈ board 37 (stand on 9)
    const line = (lay, pin) => ({ ...PLASTIC, left, laydown: lay, angle: Math.atan(((pin - lay) * BW) / (63 * FT)) * 180 / Math.PI, laySd: 1, err: { angle: 0.3, speed: 0.3 } });
    const h = Math.ceil(shots / 2);
    return [{ shot: line(30, 3), shots: h }, { shot: line(9, 37), shots: shots - h }];
  }

  // ---------- with the bowler's error (3 × 3 Gauss–Hermite: release angle and speed) ----------
  const GH3 = { x: [-1.224744871391589, 0, 1.224744871391589], w: [0.2954089751509193, 1.1816359006036772, 0.2954089751509193] };
  function expectedStrike(grid, shot, err = { angle: 0.3, speed: 0.3 }, opt = {}) {
    let s = 0;
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
      const r = simulate(grid, { ...shot, angle: shot.angle + Math.SQRT2 * err.angle * GH3.x[i], speed: shot.speed + Math.SQRT2 * err.speed * GH3.x[j] }, opt);
      s += GH3.w[i] * GH3.w[j] * r.strike;
    }
    return s / Math.PI;
  }

  /** Release angle that brings this laydown to the pocket (offset POCKET_IN), by bisection; null if none in range. */
  function aimAt(grid, shot, opt = {}) {
    const goal = 19.5 - POCKET_IN / BW_IN + 0.5;           // board at the pins
    const amax = opt.angleMax || 6;
    const f = (a) => { const r = simulate(grid, { ...shot, angle: a }, opt); return { r, d: (r.gutter ? (r.entryBoard < 20 ? -30 : 30) : r.entryBoard) - goal }; };   // a gutter ball counts as far off that side
    let lo = -amax, hi = amax, flo = f(lo), fhi = f(hi);
    if (flo.d > 0 || fhi.d < 0) return null;                // even the widest angle out still hooks past the pocket, or vice versa
    let best = Math.abs(flo.d) < Math.abs(fhi.d) ? { a: lo, ...flo } : { a: hi, ...fhi };
    for (let k = 0; k < 11 && hi - lo > 0.02; k++) {
      const m = (lo + hi) / 2, fm = f(m);
      if (Math.abs(fm.d) < Math.abs(best.d)) best = { a: m, ...fm };
      if (fm.d < 0) lo = m; else hi = m;
    }
    return Math.abs(best.d) < 1.5 ? best : null;
  }

  /** For each laydown board: the angle to the pocket and the expected strike rate with the bowler's error. */
  function bestLines(grid, bowler, opt = {}) {
    const err = opt.err || { angle: 0.3, speed: 0.3 };
    const lay = opt.laydowns || Array.from({ length: 18 }, (_, i) => 3 + 2 * i);
    const rows = lay.map((L) => {
      const a = aimAt(grid, { ...bowler, laydown: L }, opt);
      if (!a) return { laydown: L, angle: null, p: 0 };
      return { laydown: L, angle: Math.round(a.a * 100) / 100, p: expectedStrike(grid, { ...bowler, laydown: L, angle: a.a }, err, opt), breakpoint: a.r.breakpoint, entryAngle: a.r.entryAngle };
    });
    const top = rows.reduce((m, r) => (r.p > m.p ? r : m), { p: 0 });
    return { rows, best: top, width: rows.filter((r) => top.p > 0 && r.p >= 0.8 * top.p).length };
  }

  const BOWLERS = {
    stroker: { label: "ストローカー", speed: 17, rpm: 250, rotation: 30, tilt: 10 },
    tweener: { label: "トゥイナー", speed: 17, rpm: 350, rotation: 45, tilt: 15 },
    cranker: { label: "クランカー", speed: 18, rpm: 450, rotation: 55, tilt: 15 }
  };
  function patternPlayability(grid, opt = {}) {
    const per = {};
    for (const [key, b] of Object.entries(BOWLERS)) per[key] = bestLines(grid, { ...b, left: !!opt.left, ball: opt.ball }, opt);
    const keys = Object.keys(per);
    return { P: keys.reduce((s, k) => s + per[k].best.p, 0) / keys.length, W: keys.reduce((s, k) => s + per[k].width, 0) / keys.length, per };
  }

  return { simulate, expectedStrike, aimAt, bestLines, patternPlayability, strikeProb, ballBody, laneGrid, wear,
    wearMulti, wearShot, wearOrder, makeRng, spareShots, PLASTIC, FRICTION, DEFAULT_BALL, BOWLERS, BW, FT, IN, MPH, HEADPIN_FT, ARROWS_FT, RADIUS_IN, harryCheck: S.harryCheck };
});
