// Version 1 of ball-motion.js (isotropic ball), kept so the v1 / v2 comparison can be re-run.
/*
 * Ball motion on an oil pattern: point-contact Coulomb friction (Ji et al., arXiv:2210.06753), isotropic ball.
 * Browser (window.BallMotion) and Node (module.exports). No dependencies.
 *
 * grid: the viewer's oilGrid — grid[b-1][ft] in units, b = 1..39 counted from the LEFT (1L … 20 … 1R), ft = 0..59.
 * Boards in the API are counted from the bowler's gutter side (right-hander: from the right), as bowlers count them.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api; else root.BallMotion = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  const G = 9.81, FT = 0.3048, MPH = 0.44704, IN = 0.0254;
  const BW = (41.5 / 39) * IN;              // board width (m)
  const NB = 39, HEADPIN_FT = 60, ARROWS_FT = 15;
  const BALL = { R: 0.1085, RG: 2.5 * IN };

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

  // ---------- friction ----------
  const FRICTION = { muOil: 0.04, muDry: 0.2, u0: null };
  const mu = (u, F) => F.muOil + (F.muDry - F.muOil) * Math.exp(-Math.max(0, u) / F.u0);
  // u0: on the USBC Ball Motion Study test condition (tape: 30 u at 8 ft, 8 u at 32 ft, 5 u at 47 ft, dry from 49 ft)
  // the mean μ over 0–38 ft (where USBC measures on-lane friction) is 0.045 — i.e. that lane reads as oiled.
  function usbcTestUnits(ft) {
    const P = [[0, 30], [8, 30], [32, 8], [47, 5], [49, 0]];
    if (ft >= 49) return 0;
    for (let i = 0; i < P.length - 1; i++) if (ft <= P[i + 1][0]) return P[i][1] + (P[i + 1][1] - P[i][1]) * (ft - P[i][0]) / (P[i + 1][0] - P[i][0]);
    return 0;
  }
  function calibrateU0(target = 0.045) {
    const meanMu = (u0) => { let s = 0; const n = 380; for (let i = 0; i < n; i++) s += mu(usbcTestUnits((i + 0.5) / 10), { ...FRICTION, u0 }); return s / n; };
    let lo = 0.01, hi = 20;                                   // meanMu rises with u0
    for (let k = 0; k < 60; k++) { const m = (lo + hi) / 2; if (meanMu(m) > target) hi = m; else lo = m; }
    return (lo + hi) / 2;
  }
  FRICTION.u0 = calibrateU0();

  // oil (units) at a point: s = boards from the bowler's gutter edge (0..39), f = ft from the foul line
  function oilAt(grid, s, f, left) {
    if (!grid || f >= grid[0].length) return 0;
    const n = Math.min(NB, Math.max(1, Math.ceil(s)));          // board counted from the bowler's side
    const b = left ? n : NB + 1 - n;                             // → viewer index from the left
    const row = grid[b - 1], f0 = Math.max(0, Math.min(row.length - 1, Math.floor(f - 0.5))), f1 = Math.min(row.length - 1, f0 + 1);
    const t = Math.max(0, Math.min(1, f - 0.5 - f0));
    return row[f0] * (1 - t) + row[f1] * t;
  }

  // ---------- one shot ----------
  /**
   * shot: { speed (mph at release), rpm, rotation (deg, 0 = end over end, 90 = spinner), tilt (deg),
   *         laydown (board at the foul line, from the bowler's side), angle (deg; + = toward the pins' middle / left for a right-hander)
   *         or target (board at the arrows, 15 ft) instead of angle, left (true = left-hander) }
   */
  function simulate(grid, shot, opt = {}) {
    const F = { ...FRICTION, ...(opt.friction || {}) };
    const R = BALL.R, k = 1 + (R * R) / (BALL.RG * BALL.RG);
    const ang = shot.angle != null ? shot.angle : Math.atan(((shot.target - shot.laydown) * BW) / (ARROWS_FT * FT)) * 180 / Math.PI;
    const psi = ang * Math.PI / 180, v0 = shot.speed * MPH;
    let vx = v0 * Math.cos(psi), vy = v0 * Math.sin(psi);
    // spin in the travel frame (e1 along travel, e2 toward the hook side, z up)
    const W = shot.rpm * 2 * Math.PI / 60, th = shot.rotation * Math.PI / 180, ph = shot.tilt * Math.PI / 180;
    const w1 = -W * Math.cos(ph) * Math.sin(th), w2 = W * Math.cos(ph) * Math.cos(th);
    const wx = w1 * Math.cos(psi) - w2 * Math.sin(psi), wy = w1 * Math.sin(psi) + w2 * Math.cos(psi);
    // slip of the contact point: u = v + ω × (0,0,−R)
    let ux = vx - R * wy, uy = vy + R * wx;
    let U = Math.hypot(ux, uy);
    const ex = U > 0 ? ux / U : 0, ey = U > 0 ? uy / U : 0;    // fixed while sliding (isotropic ball)
    let x = 0, y = (shot.laydown - 0.5) * BW, t = 0, rollFt = null, gutter = false;
    const dt = opt.dt || 0.002, path = opt.path ? [{ ft: 0, board: shot.laydown - 0.5 + 0.5, slip: U }] : null;
    let bp = { ft: 0, board: shot.laydown, s: y / BW };          // breakpoint: farthest toward the bowler's gutter
    const end = HEADPIN_FT * FT;
    let lastPathFt = 0;
    while (x < end) {
      if (U > 0) {
        const m = mu(oilAt(grid, y / BW, x / FT, shot.left), F);
        let dv = m * G * dt;
        if (dv * k >= U) { dv = U / k; U = 0; rollFt = x / FT; } else U -= dv * k;
        vx -= dv * ex; vy -= dv * ey;
      }
      if (vx <= 0.1) break;
      const nx = x + vx * dt, ny = y + vy * dt;
      if (nx >= end) { const f = (end - x) / (nx - x); y += (ny - y) * f; x = end; break; }
      x = nx; y = ny; t += dt;
      if (y / BW < bp.s) bp = { ft: x / FT, s: y / BW };
      if (y < 0 || y > NB * BW) { gutter = true; break; }
      if (path && x / FT - lastPathFt >= 0.5) { path.push({ ft: x / FT, board: y / BW + 0.5, slip: U }); lastPathFt = x / FT; }
    }
    const entryS = y / BW, entryAngle = Math.atan2(vy, vx) * 180 / Math.PI;
    const offIn = (19.5 - entryS) * (BW / IN);                   // headpin centre = middle of board 20
    const p = gutter || x < end ? 0 : strikeProb(offIn, entryAngle);
    if (path) path.push({ ft: x / FT, board: entryS + 0.5, slip: U });
    return {
      launchAngle: ang, entryBoard: entryS + 0.5, entryAngle, offsetIn: offIn, strike: p, gutter, reached: x >= end - 1e-6,
      rollFt, breakpoint: { ft: bp.ft, board: bp.s + 0.5 }, time: t, path
    };
  }

  // ---------- with the bowler's error ----------
  const GH5 = { x: [-2.0201828704560856, -0.9585724646138185, 0, 0.9585724646138185, 2.0201828704560856],
    w: [0.019953242059045913, 0.39361932315173095, 0.9453087204829419, 0.39361932315173095, 0.019953242059045913] };
  const SQ2 = Math.SQRT2, SQPI = Math.sqrt(Math.PI);
  function expectedStrike(grid, shot, err = { angle: 0.3, speed: 0.3 }, opt = {}) {
    let s = 0;
    for (let i = 0; i < 5; i++) for (let j = 0; j < 5; j++) {
      const r = simulate(grid, { ...shot, angle: shot.angle + SQ2 * err.angle * GH5.x[i], speed: shot.speed + SQ2 * err.speed * GH5.x[j] }, opt);
      s += GH5.w[i] * GH5.w[j] * r.strike;
    }
    return s / (SQPI * SQPI);
  }

  /** Best line for one bowler: for each laydown board, the release angle with the highest expected strike rate. */
  function bestLines(grid, bowler, opt = {}) {
    const err = opt.err || { angle: 0.3, speed: 0.3 };
    const lay = opt.laydowns || Array.from({ length: 35 }, (_, i) => i + 3);
    const rows = [];
    for (const L of lay) {
      // coarse: deterministic strike over the angle range, then expected strike around the best few
      const cand = [];
      const amax = opt.angleMax || 4;                           // the pre-registered check used ±4°
      for (let a = -amax; a <= amax + 1e-4; a += 0.1) { const r = simulate(grid, { ...bowler, laydown: L, angle: a }, opt); if (r.strike > 0) cand.push([r.strike, a]); }
      if (!cand.length) { rows.push({ laydown: L, angle: null, p: 0 }); continue; }
      cand.sort((A, B) => B[0] - A[0]);
      let best = { p: -1, angle: null };
      const tried = new Set();
      for (const [, a0] of cand.slice(0, 3)) for (let d = -0.2; d <= 0.2001; d += 0.05) {
        const a = Math.round((a0 + d) * 100) / 100; if (tried.has(a)) continue; tried.add(a);
        const p = expectedStrike(grid, { ...bowler, laydown: L, angle: a }, err, opt);
        if (p > best.p) best = { p, angle: a };
      }
      rows.push({ laydown: L, angle: best.angle, p: best.p });
    }
    const top = rows.reduce((m, r) => (r.p > m.p ? r : m), { p: 0 });
    const width = rows.filter((r) => r.p >= 0.8 * top.p && top.p > 0).length;
    return { rows, best: top, width };
  }

  const BOWLERS = {
    stroker: { label: "ストローカー", speed: 17, rpm: 250, rotation: 30, tilt: 10 },
    tweener: { label: "トゥイナー", speed: 17, rpm: 350, rotation: 45, tilt: 15 },
    cranker: { label: "クランカー", speed: 18, rpm: 450, rotation: 55, tilt: 15 }
  };

  /** P*: mean over the three bowler types of the best expected strike rate; W: mean width of lines within 80 % of it. */
  function patternPlayability(grid, opt = {}) {
    const per = {};
    for (const [key, b] of Object.entries(BOWLERS)) per[key] = bestLines(grid, { ...b, left: !!opt.left }, opt);
    const keys = Object.keys(per);
    return { P: keys.reduce((s, k) => s + per[k].best.p, 0) / keys.length, W: keys.reduce((s, k) => s + per[k].width, 0) / keys.length, per };
  }

  return { simulate, expectedStrike, bestLines, patternPlayability, strikeProb, oilAt, mu, FRICTION, BALL, BOWLERS, BW, FT, IN, MPH, HEADPIN_FT, ARROWS_FT, calibrateU0 };
});
