/*
 * Taken from js/lane-sim.js of this repository's DrillLayout branch (origin/ccr-cbe72bc1-ouhzgf, as of commit
 * fcbcd5e, before the lane simulator was removed there), unchanged except that the vector helpers of
 * layout-core.js are inlined and o.onContact reports the lane side of the oil exchange (carry-down). Calibration and checks: that branch's docs/FIELD-IMPROVEMENTS.md §4.
 */
/*
 * Lane motion simulation: a rigid ball with a full inertia tensor and a CG
 * offset, rolling/sliding on a lane with position-dependent Coulomb friction.
 *
 * World frame (always right-hand-bowler coordinates, z up):
 *   x  = distance from the foul line toward the pins
 *   y  = distance from the RIGHT gutter edge (lane width 41.5 in)
 * Left-handed shots are simulated with mirrored initial conditions; results
 * are reported in boards counted from the bowler's dominant-side gutter.
 *
 * Body frame = ball frame of layout-core.js (PIN = +Z).
 *
 * Physics:
 *   M dv/dt = F                                   (friction only; N = Mg balances gravity)
 *   dL/dt   = r × (F + N ẑ),  r = −c_w − R ẑ        (torque about the CG; c_w = CG offset)
 *   ω       = I_w⁻¹ L,  I_w = Q I_b Qᵀ
 *   slip u  = v + ω × r ;  F = −μ(x,y) N u / √(|u|² + u_s²)   (regularised Coulomb)
 *
 * References: USBC Equipment Specifications Manual (lane 60 ft × 41½ in,
 * lane COF ≤ 0.290, ball COF ≤ 0.320, non-high-performance on-lane dry COF ≤ 0.125);
 * USBC "Center of Gravity placement on a symmetrical bowling ball" (Harry test:
 * 17 mph, 375 rpm, 53 ft flat pattern, used to calibrate μ(oil) and the
 * coverstock oil-ring model — docs/FIELD-IMPROVEMENTS.md §4).
 */
(function (root, factory) {
  // Vector helpers of layout-core.js (DrillLayout); only these are needed here.
  const normv = (a) => Math.hypot(a[0], a[1], a[2]);
  const core = { DEG: Math.PI / 180, vec: {
    add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
    scale: (a, k) => [a[0] * k, a[1] * k, a[2] * k], dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
    cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
    norm: normv, normalize: (a) => { const n = normv(a); return n > 0 ? [a[0] / n, a[1] / n, a[2] / n] : [0, 0, 0]; } } };
  const api = factory(core);
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.LaneSim = api;
})(typeof self !== "undefined" ? self : this, function (L) {
  "use strict";
  const { add, sub, scale, dot, cross, norm, normalize } = L.vec;

  const IN = 0.0254, FT = 0.3048, MPH = 0.44704, OZ = 0.028349523125, G = 9.80665;
  const LANE = { length: 60, width: 41.5, boards: 39, arrows: 15 };
  const BOARD = LANE.width / LANE.boards; // in

  /**
   * Oil pattern = oil volume (USBC "units") along the lane, flat across unless
   * `house` is set. The default profile is the USBC Ball Motion Study pattern
   * (53 ft flat: ≈30 units at 8 ft, 12 units at 32 ft, 4–6 units at 51 ft —
   * USBC "Center of Gravity placement…" article). `length` rescales the
   * distances and `volume` scales the units, so other patterns keep the shape.
   *
   * Friction vs oil volume (boundary-lubrication form):
   *   μ(u) = μ_lub + (μ_dry − μ_lub) · exp(−u / u0)
   * μ_dry: ball/lane dry COF (USBC: ball ≤ 0.320, lane ≤ 0.290,
   * non-high-performance ≤ 0.125). μ_lub, u0: calibrated against the USBC
   * Harry test (docs/FIELD-IMPROVEMENTS.md §4).
   */
  const USBC_STUDY_PROFILE = [[0, 30], [8, 30], [32, 12], [51, 5], [53, 0]];
  const DEFAULT_PATTERN = { length: 53, volume: 1, profile: USBC_STUDY_PROFILE, muDry: 0.20, muLub: 0.005, u0: 10, house: false, houseBoards: 10, houseRatio: 0.5 };
  const DEFAULT_SHOT = { speedMph: 17, rpm: 375, axisRotation: 45, axisTilt: 10, launchAngle: 1.5, releaseBoard: 17 };
  /** Air drag on a sphere (Re ≈ 1e5, subcritical). */
  const AIR = { rho: 1.2, cd: 0.47 };

  // --------------------------------------------------------------- friction field
  /** Oil units at lane position (ft, in-from-right-gutter). */
  function oilAt(x, y, p) {
    if (p.grid) return gridSample(p.grid, x, (LANE.width - y) / BOARD) * (p.volume == null ? 1 : p.volume);
    const prof = p.profile || USBC_STUDY_PROFILE;
    const k = p.length / prof[prof.length - 1][0];
    if (x < 0 || x >= p.length) return 0;
    let u = 0;
    for (let i = 0; i < prof.length - 1; i++) {
      const x0 = prof[i][0] * k, x1 = prof[i + 1][0] * k;
      if (x >= x0 && x <= x1) { u = prof[i][1] + (prof[i + 1][1] - prof[i][1]) * (x - x0) / Math.max(1e-9, x1 - x0); break; }
    }
    u *= p.volume == null ? 1 : p.volume;
    if (p.house) {
      // crown ("house shot"): outside boards carry only houseRatio of the oil, blended over 3 boards
      const b = Math.min(y, LANE.width - y) / BOARD;
      const t = Math.max(0, Math.min(1, (p.houseBoards + 1.5 - b) / 3));
      u *= 1 - (1 - p.houseRatio) * t;
    }
    return u;
  }
  /**
   * Board × distance grid (OilPattern.gridOf): oil units at ft from the foul line
   * and board from the LEFT gutter (0–39, continuous). y here is from the right
   * gutter, so board-from-left = (width − y) / board width. Left-handed shots are
   * simulated on the real lane (release from the left), so no mirroring is needed.
   */
  function gridSample(g, x, bl) {
    if (x < 0 || x >= g.length) return 0;
    const B = g.boards;
    const fx = Math.min(g.nx - 1.000001, Math.max(0, x / g.dx - 0.5));
    const fb = Math.min(B - 1.000001, Math.max(0, bl - 0.5));
    const i = Math.floor(fx), k = Math.floor(fb), tx = fx - i, tb = fb - k;
    const i2 = Math.min(g.nx - 1, i + 1), k2 = Math.min(B - 1, k + 1), d = g.data;
    return (d[i * B + k] * (1 - tb) + d[i * B + k2] * tb) * (1 - tx) + (d[i2 * B + k] * (1 - tb) + d[i2 * B + k2] * tb) * tx;
  }
  /** μ for an oil volume at the interface (lane units + κ·ball-surface units). */
  function muOfOil(u, p) { return p.muLub + (p.muDry - p.muLub) * Math.exp(-u / p.u0); }
  /** μ at lane position (ft, in-from-right-gutter), clean ball surface. */
  function frictionAt(x, y, p) { return muOfOil(oilAt(x, y, p), p); }

  /**
   * Coverstock oil film ("oil rings"). USBC (Bowling Technology Study /
   * BOWL.com flare article): "a flaring ball allows a dry area of the
   * coverstock to be in contact with the oiled lane, which increases the
   * friction, as opposed to a non-flaring or small flaring ball where the same
   * area of the coverstock that has picked up lane oil repeatedly contacts the
   * oiled lane." Model: the ball surface carries an oil film b (lane units).
   * Every pass through the contact patch moves b a fraction `transfer` toward
   * the lane's oil u, and the same amount of oil leaves / joins the lane under
   * the patch (mass is kept: what the ball picks up in the front is laid down
   * where the lane is drier, also past the pattern end = carry-down). The
   * interface sees u + κ·b, so a lane that carries oil laid down by earlier
   * balls has a lower μ there (the ball skids further and hooks later).
   * The ball starts clean (wiped).
   * A dry surface takes up at most `cap` units in one pass, and the film soaks
   * into the cover texture at `absorb` per second between contacts (that oil
   * does not go back to the lane). Plastic spare balls: absorb 0 (ball-motion.js).
   * Calibration (transfer 0.2, κ 0.2, cap 20, absorb 1):
   *  - Kegel, "Breakdown and Carrydown – Then and Now": balls picked up "all the
   *    oil they could within the first couple revolutions – the first 8' to 16'"
   *    → b reaches ~80 % of u in ~7 revolutions (16 ft): transfer ≈ 0.2;
   *  - same article: from 80 units in the front about half is gone after a
   *    league session (15 games per lane); carry-down streaks of a few units.
   *    With 0.2: one line × 30 shots leaves 44 % at the track (2–10 ft), carry-
   *    down up to 5–6 units; a 4-bowler league session of 204 shots takes the
   *    front 0–15 ft to 54 %;
   *  - Kegel, "Oil Pattern Breakdown and Carrydown – by the numbers" (EBT tape,
   *    Turnpike 41 ft, 12 games per lane): the most worn spot loses "about 40
   *    plus percent", at 8 ft "only a couple boards" go under 50 units, "it's the
   *    mid lane and backend that deplete". Without cap/absorb the front track
   *    went down to 15 %; with them the worst board at 8 ft keeps 58 % and the
   *    track loses 51–71 % from 22 ft on (research_notes/オイルモデルの経験則との照合);
   *  - Harry's measured path (harryCheck) RMS 1.03 in (κ 0.2 keeps it there
   *    with the thinner film).
   */
  const DEFAULT_COVER = { enabled: true, transfer: 0.2, kappa: 0.2, trackWidth: 1.0, points: 2400, cap: 20, absorb: 1 };
  function fibonacciSphere(n) {
    const pts = new Array(n), ga = Math.PI * (3 - Math.sqrt(5));
    for (let i = 0; i < n; i++) {
      const z = 1 - (2 * i + 1) / n, r = Math.sqrt(1 - z * z), th = i * ga;
      pts[i] = [r * Math.cos(th), r * Math.sin(th), z];
    }
    return pts;
  }
  const fibCache = {};

  // --------------------------------------------------------------- matrices & quaternions
  const qmul = (a, b) => [
    a[0] * b[0] - a[1] * b[1] - a[2] * b[2] - a[3] * b[3],
    a[0] * b[1] + a[1] * b[0] + a[2] * b[3] - a[3] * b[2],
    a[0] * b[2] - a[1] * b[3] + a[2] * b[0] + a[3] * b[1],
    a[0] * b[3] + a[1] * b[2] - a[2] * b[1] + a[3] * b[0]
  ];
  const qnorm = q => { const n = Math.hypot(q[0], q[1], q[2], q[3]); return q.map(v => v / n); };
  function qToM([w, x, y, z]) {
    return [[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
      [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
      [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]];
  }
  function mToQ(m) {
    const tr = m[0][0] + m[1][1] + m[2][2];
    let q;
    if (tr > 0) { const S = Math.sqrt(tr + 1) * 2; q = [.25 * S, (m[2][1] - m[1][2]) / S, (m[0][2] - m[2][0]) / S, (m[1][0] - m[0][1]) / S]; }
    else if (m[0][0] > m[1][1] && m[0][0] > m[2][2]) { const S = Math.sqrt(1 + m[0][0] - m[1][1] - m[2][2]) * 2; q = [(m[2][1] - m[1][2]) / S, .25 * S, (m[0][1] + m[1][0]) / S, (m[0][2] + m[2][0]) / S]; }
    else if (m[1][1] > m[2][2]) { const S = Math.sqrt(1 + m[1][1] - m[0][0] - m[2][2]) * 2; q = [(m[0][2] - m[2][0]) / S, (m[0][1] + m[1][0]) / S, .25 * S, (m[1][2] + m[2][1]) / S]; }
    else { const S = Math.sqrt(1 + m[2][2] - m[0][0] - m[1][1]) * 2; q = [(m[1][0] - m[0][1]) / S, (m[0][2] + m[2][0]) / S, (m[1][2] + m[2][1]) / S, .25 * S]; }
    return qnorm(q);
  }
  const mv = (m, v) => [dot(m[0], v), dot(m[1], v), dot(m[2], v)];
  const mtv = (m, v) => [m[0][0] * v[0] + m[1][0] * v[1] + m[2][0] * v[2], m[0][1] * v[0] + m[1][1] * v[1] + m[2][1] * v[2], m[0][2] * v[0] + m[1][2] * v[1] + m[2][2] * v[2]];
  function inv3(A) {
    const [[a, b, c], [d, e, f], [g, h, i]] = A;
    const det = a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g);
    return [[(e * i - f * h) / det, (c * h - b * i) / det, (b * f - c * e) / det],
      [(f * g - d * i) / det, (a * i - c * g) / det, (c * d - a * f) / det],
      [(d * h - e * g) / det, (b * g - a * h) / det, (a * e - b * d) / det]];
  }

  /** Orthonormal frame with first axis a and second axis as close as possible to b. */
  function frame2(a, b, fallback) {
    const e1 = normalize(a);
    let t = sub(b, scale(e1, dot(b, e1)));
    if (norm(t) < 1e-6) t = sub(fallback, scale(e1, dot(fallback, e1)));
    const e2 = normalize(t);
    return [e1, e2, cross(e1, e2)];
  }

  // --------------------------------------------------------------- initial conditions
  /**
   * World-frame unit vector of the bowler's PAP at release (both hands).
   * Spin sense: a RH hook needs ω pointing left (forward roll) and back toward the
   * bowler (side roll that hooks left); RH side spin is counter-clockwise from
   * above, so ω points up. Seen fingers-up from outside the grip (the drilling
   * convention), "PAP on the right" maps to the world left at release, with the
   * fingers under the ball. So the PAP is the head of ω (right-hand rule):
   *   RH: PAP = ω̂ = (−sinφ cosτ,  cosφ cosτ, sinτ),   ω = +w PAP
   *   LH: mirror image, PAP = −ω̂ = (−sinφ cosτ, −cosφ cosτ, sinτ),   ω = −w PAP
   * φ = axis rotation, τ = axis tilt (the PAP end tilts up).
   */
  function papWorld(shot, hand) {
    const s = hand === "left" ? -1 : 1;
    const phi = shot.axisRotation * L.DEG, tau = shot.axisTilt * L.DEG;
    return [-Math.sin(phi) * Math.cos(tau), s * Math.cos(phi) * Math.cos(tau), Math.sin(tau)];
  }

  /**
   * @param {object} o
   *  ball: { radiusIn, massOz, inertia (3x3 oz·in², body frame, about CG), cgOffsetIn (body), pap (body unit), gc (body unit) }
   *  shot: DEFAULT_SHOT-like; pattern: DEFAULT_PATTERN-like; handedness
   *  dt (s), uSlip (m/s), maxTime (s), sampleEvery (steps), stopAtFt (stop early, e.g. at the arrows)
   */
  function simulateShot(o) {
    const hand = o.handedness === "left" ? "left" : "right";
    const s = hand === "left" ? -1 : 1;
    const shot = { ...DEFAULT_SHOT, ...o.shot };
    const pat = { ...DEFAULT_PATTERN, ...o.pattern };
    const b = o.ball;
    const R = b.radiusIn * IN, M = b.massOz * OZ;
    const Ib = b.inertia.map(r => r.map(v => v * OZ * IN * IN));
    const Ibi = inv3(Ib);
    const cb = scale(b.cgOffsetIn || [0, 0, 0], IN);
    const N = M * G;
    const dragK = o.noDrag ? 0 : 0.5 * AIR.rho * AIR.cd * Math.PI * R * R;
    const dt = o.dt || 2.5e-4, uS = o.uSlip || 0.01, maxT = o.maxTime || 4;
    const cov = { ...DEFAULT_COVER, ...(o.cover || {}) };
    const cpts = cov.enabled ? (fibCache[cov.points] || (fibCache[cov.points] = fibonacciSphere(cov.points))) : null;
    const film = cov.enabled ? new Float64Array(cov.points) : null;
    const filmT = cov.enabled ? new Float64Array(cov.points) : null;   // when each surface point last met the lane (s)
    const cosPatch = Math.cos(cov.trackWidth / 2 / b.radiusIn);
    const ptArea = 4 * Math.PI * b.radiusIn * b.radiusIn / cov.points;   // ball surface (in²) per film point
    const ell = cov.trackWidth * IN / -Math.log(Math.max(1e-6, 1 - cov.transfer));
    let ballOil = 0; // film seen at the contact patch (lane units)

    // Orientation at release. The PAP entered by the driller is found in the field
    // as the point 6¾″ (90°) from the initial oil track, i.e. the pole of the track
    // taken as a great circle. The contact point at release is that track point,
    // which lies 90° from the PAP toward the grip. So the body PAP maps to the
    // horizontal axis direction (tilt 0), and the body point 90° from the PAP toward
    // the GC maps to the contact point (−z): the fingers are under the ball at
    // release. The true spin axis pw is tilted by the axis tilt, so it sits
    // `tilt` degrees from the measured PAP, away from the contact point (the PAP end
    // tilts up). The track is the contact circle 90° + tilt about it, i.e. a small
    // circle about the opposite end, and its point nearest the grip stays 6¾″ from the
    // PAP.
    const pw = papWorld(shot, hand);
    const ph = papWorld({ ...shot, axisTilt: 0 }, hand);
    const Bf = frame2(b.pap, b.gc || [0, 0, 1], [1, 0, 0]);
    const Wf = frame2(ph, [0, 0, -1], [-1, 0, 0]);
    // Q = Σ Wf_i ⊗ Bf_i
    const Qm = [0, 1, 2].map(r => [0, 1, 2].map(c => Wf[0][r] * Bf[0][c] + Wf[1][r] * Bf[1][c] + Wf[2][r] * Bf[2][c]));
    let q = mToQ(Qm);

    // Spin: RH PAP = +ω end, LH PAP = −ω end (forward roll needs ω_y > 0).
    const w0 = shot.rpm * 2 * Math.PI / 60;
    const omega0 = scale(pw, s * w0);
    const Qi = qToM(q);
    const Iw0 = Qi.map((_, r) => [0, 1, 2].map(c => dot(Qi[r], mv(Ib, Qi[c])))); // Q Ib Qᵀ
    let Lw = mv(Iw0, omega0);

    const v0 = shot.speedMph * MPH;
    const la = shot.launchAngle * L.DEG;
    let vel = [v0 * Math.cos(la), -s * v0 * Math.sin(la), 0];
    const y0in = hand === "left" ? LANE.width - shot.releaseBoard * BOARD : shot.releaseBoard * BOARD;
    let pos = [0, y0in * IN, 0];

    function deriv(st) {
      const Q = qToM(st.q);
      const cw = mv(Q, cb);
      const r = sub(scale(cw, -1), [0, 0, R]);
      const omega = mv(Q, mv(Ibi, mtv(Q, st.L)));
      const u = add(st.v, cross(omega, r));
      u[2] = 0;
      const uLane = oilAt(st.p[0] / FT, st.p[1] / IN, pat);
      const mu = muOfOil(uLane + cov.kappa * ballOil, pat);
      const k = -mu * N / Math.sqrt(dot(u, u) + uS * uS);
      const F = [k * u[0], k * u[1], 0];
      const tau = cross(r, add(F, [0, 0, N]));
      const wq = [0, omega[0], omega[1], omega[2]];
      const dq = qmul(wq, st.q).map(v => v * 0.5);
      const sp = Math.hypot(st.v[0], st.v[1]);
      const drag = scale(st.v, -dragK * sp); // acts at the CG (≈ center): no torque
      return { dp: st.v.slice(), dv: scale(add(F, drag), 1 / M), dL: tau, dq, omega, u, mu, F, r, uLane };
    }
    const comb = (st, d, h) => ({
      p: add(st.p, scale(d.dp, h)), v: add(st.v, scale(d.dv, h)), L: add(st.L, scale(d.dL, h)),
      q: st.q.map((x, i) => x + d.dq[i] * h)
    });

    let st = { p: pos, v: vel, L: Lw, q };
    const samples = [], track = [], axisPath = [];
    let t = 0, step = 0, gutter = null;
    const every = o.sampleEvery || 20;
    const record = (d) => {
      const Q = qToM(st.q);
      const omega = d.omega, wmag = norm(omega);
      const papW = wmag > 1e-9 ? scale(omega, s / wmag) : [0, s, 0]; // PAP end in world
      const speed = Math.hypot(st.v[0], st.v[1]);
      const ke = 0.5 * M * dot(st.v, st.v) + 0.5 * dot(omega, st.L);
      const cw = mv(Q, cb);
      samples.push({
        t, x: st.p[0] / FT, y: st.p[1] / IN,
        board: (hand === "left" ? LANE.width - st.p[1] / IN : st.p[1] / IN) / BOARD,
        vx: st.v[0], vy: st.v[1], speedMph: speed / MPH,
        rpm: wmag * 60 / (2 * Math.PI),
        slip: Math.hypot(d.u[0], d.u[1]), ux: d.u[0], uy: d.u[1],
        slipRatio: Math.hypot(d.u[0], d.u[1]) / Math.max(1e-6, speed),
        mu: d.mu, laneOil: d.uLane, ballOil,
        latAcc: s * d.F[1] / M, // toward the hook side (+y for RH, −y for LH) → positive
        axisRotation: Math.atan2(-papW[0], Math.abs(papW[1])) / L.DEG,
        axisTilt: Math.asin(Math.max(-1, Math.min(1, papW[2]))) / L.DEG,
        energy: ke + M * G * cw[2],
        q: st.q.slice() // body → world orientation (lane view animation)
      });
      track.push(normalize(mtv(Q, [0, 0, -1])));
      axisPath.push(normalize(mtv(Q, papW)));
    };

    let d = deriv(st);
    record(d);
    while (t < maxT) {
      const k1 = d;
      const k2 = deriv(comb(st, k1, dt / 2));
      const k3 = deriv(comb(st, k2, dt / 2));
      const k4 = deriv(comb(st, k3, dt));
      st = {
        p: add(st.p, scale(add(add(k1.dp, scale(k2.dp, 2)), add(scale(k3.dp, 2), k4.dp)), dt / 6)),
        v: add(st.v, scale(add(add(k1.dv, scale(k2.dv, 2)), add(scale(k3.dv, 2), k4.dv)), dt / 6)),
        L: add(st.L, scale(add(add(k1.dL, scale(k2.dL, 2)), add(scale(k3.dL, 2), k4.dL)), dt / 6)),
        q: qnorm(st.q.map((x, i) => x + (k1.dq[i] + 2 * k2.dq[i] + 2 * k3.dq[i] + k4.dq[i]) * dt / 6))
      };
      t += dt; step++;
      if (film) {
        // Contact patch in the body frame; average its film, then transfer oil.
        const Q = qToM(st.q);
        const cbd = [-Q[2][0], -Q[2][1], -Q[2][2]]; // Qᵀ(−ẑ)
        const om = d.omega;
        const lam = 1 - Math.exp(-dt * Math.hypot(om[0], om[1]) * R / ell);
        const uL = oilAt(st.p[0] / FT, st.p[1] / IN, pat);
        let sum = 0, cnt = 0, dm = 0;
        for (let i = 0; i < cpts.length; i++) {
          const pt = cpts[i];
          if (pt[0] * cbd[0] + pt[1] * cbd[1] + pt[2] * cbd[2] < cosPatch) continue;
          if (cov.absorb > 0) { film[i] *= Math.exp(-cov.absorb * (t - filmT[i])); filmT[i] = t; }   // oil soaked into the surface texture since the last contact
          sum += film[i]; cnt++;
          const goal = uL >= film[i] ? Math.min(uL, Math.max(film[i], cov.cap)) : uL;    // a dry surface takes up at most `cap`
          const dfi = (goal - film[i]) * lam;
          film[i] += dfi; dm += dfi;
        }
        // Lane side of the same exchange (carry-down), by mass: the oil the ball surface gained in this step
        // (film change × the area each surface point stands for, in lane units × in²) is taken off the lane under
        // the track, and the oil it lost is laid down there. So the oil is conserved shot by shot.
        if (o.onContact) o.onContact(st.p[0] / FT, st.p[1] / IN, -dm * ptArea);
        ballOil = cnt ? sum / cnt : 0;
      }
      d = deriv(st);
      const xft = st.p[0] / FT, yin = st.p[1] / IN;
      if (yin < 0 || yin > LANE.width) { gutter = { x: xft }; record(d); break; }
      if (xft >= LANE.length || (o.stopAtFt && xft >= o.stopAtFt)) { record(d); break; }
      if (step % every === 0) record(d);
    }
    return { samples, track, axisPath, gutter, events: analyse(samples, hand, gutter), hand, pattern: pat, shot, cover: film ? { points: cpts, film: Array.from(film) } : null };
  }

  // --------------------------------------------------------------- phase analysis
  /** Least-squares polynomial fit of degree 1 or 2; returns {coef, sse}. */
  function polyfit(xs, ys, deg) {
    const n = deg + 1;
    const A = Array.from({ length: n }, () => new Array(n).fill(0)), b = new Array(n).fill(0);
    for (let i = 0; i < xs.length; i++) {
      const pw = [1]; for (let k = 1; k <= 2 * deg; k++) pw.push(pw[k - 1] * xs[i]);
      for (let r = 0; r < n; r++) { b[r] += pw[r] * ys[i]; for (let c = 0; c < n; c++) A[r][c] += pw[r + c]; }
    }
    for (let i = 0; i < n; i++) { // Gaussian elimination
      let piv = i; for (let r = i + 1; r < n; r++) if (Math.abs(A[r][i]) > Math.abs(A[piv][i])) piv = r;
      [A[i], A[piv]] = [A[piv], A[i]]; [b[i], b[piv]] = [b[piv], b[i]];
      for (let r = i + 1; r < n; r++) { const f = A[r][i] / A[i][i]; for (let c = i; c < n; c++) A[r][c] -= f * A[i][c]; b[r] -= f * b[i]; }
    }
    const coef = new Array(n).fill(0);
    for (let i = n - 1; i >= 0; i--) { let v = b[i]; for (let c = i + 1; c < n; c++) v -= A[i][c] * coef[c]; coef[i] = v / A[i][i]; }
    let sse = 0;
    for (let i = 0; i < xs.length; i++) { let y = 0; for (let k = n - 1; k >= 0; k--) y = y * xs[i] + coef[k]; sse += (y - ys[i]) ** 2; }
    return { coef, sse };
  }

  /**
   * USBC Ball Motion Study style three-phase fit of the path (position in
   * inches from the dominant-side gutter vs feet from the foul line, 11'–60'):
   * linear skid phase, parabolic hook phase, linear roll phase. Transitions are
   * chosen (1 ft grid) to minimise the total squared error.
   */
  function threePhaseFit(S) {
    const xs = [], ys = [];
    for (let x = 11; x <= 60.001; x += 0.5) {
      const i = S.findIndex(p => p.x >= x);
      if (i < 0) break;
      xs.push(x); ys.push(S[i].board * BOARD);
    }
    if (xs.length < 40) return null;
    const xmax = xs[xs.length - 1];
    const seg = (a, b) => { const X = [], Y = []; xs.forEach((x, i) => { if (x >= a && x <= b) { X.push(x); Y.push(ys[i]); } }); return [X, Y]; };
    let best = null;
    for (let x1 = 14; x1 <= xmax - 10; x1++) for (let x2 = x1 + 5; x2 <= xmax - 3; x2++) {
      const f1 = polyfit(...seg(11, x1), 1), f2 = polyfit(...seg(x1, x2), 2), f3 = polyfit(...seg(x2, xmax), 1);
      const e = f1.sse + f2.sse + f3.sse;
      if (!best || e < best.e) best = { e, x1, x2, f1, f2, f3 };
    }
    const [c, b1, a] = best.f2.coef;
    return {
      firstTransition: best.x1, secondTransition: best.x2,
      skidSlope: best.f1.coef[1], hookA: a, rollSlope: best.f3.coef[1],
      polyBreakpoint: a > 0 ? -b1 / (2 * a) : null,
      rms: Math.sqrt(best.e / xs.length)
    };
  }

  /**
   * Event summary.
   *  - fit: USBC-style three-phase fit (transitions, slopes, polynomial breakpoint)
   *  - rollStart: physical roll — slip speed below 3 % of ball speed
   *  - breakpoint: farthest point toward the dominant-side gutter
   */
  function analyse(S, hand, gutter) {
    if (!S.length) return {};
    let bpIdx = 0;
    for (let i = 1; i < S.length; i++) if (S[i].board < S[bpIdx].board) bpIdx = i;
    const rollIdx = S.findIndex(p => p.slipRatio < 0.03);
    const last = S[S.length - 1];
    const dir = hand === "left" ? -1 : 1;
    const entry = Math.atan2(dir * last.vy, last.vx) / L.DEG;
    const vAt = x => { const i = S.findIndex(p => p.x >= x); return i < 0 ? null : S[i].speedMph; };
    return {
      fit: gutter ? null : threePhaseFit(S),
      rollStart: rollIdx >= 0 ? S[rollIdx].x : null,
      breakpoint: { x: S[bpIdx].x, board: S[bpIdx].board },
      atPins: gutter ? null : { board: last.board, entryAngle: entry, speedMph: last.speedMph, rpm: last.rpm, t: last.t },
      launchSpeed: S[0].speedMph, launchRpm: S[0].rpm,
      speedLoss13to49: vAt(13) != null && vAt(49) != null ? vAt(13) - vAt(49) : null,
      speedLoss13to60: vAt(13) != null && !gutter ? vAt(13) - last.speedMph : null,
      totalHookBoards: gutter ? null : last.board - S[bpIdx].board,
      gutter
    };
  }

  /**
   * The one measured ball path the model is calibrated on: USBC "Center of Gravity
   * placement on a symmetrical bowling ball" (Harry test), 17 mph, 375 rpm, 45° axis
   * rotation, 5° tilt, on the USBC study lane. Path fit: lateral position (in from the
   * right gutter) vs distance (ft), 11–59 ft; speed loss 13–49 ft 1.90 mph, 13–60 ft 2.69 mph.
   * Returns the measured and modelled points and the error.
   */
  const HARRY = { path: x => x <= 23 ? -0.3071 * x + 14.993 : x <= 41 ? 0.0165 * x * x - 0.988 * x + 22.095 : 0.7819 * x - 23.702, loss49: 1.90, loss60: 2.69 };
  function harryCheck(radiusIn = 27 / (2 * Math.PI), cover) {
    const lo = 2.518, hi = 2.565, mid = hi - 0.009, Mh = 237.5;
    const th = Math.acos(Math.sqrt((hi * hi - 2.554 ** 2) / (hi * hi - lo * lo)));
    const r = simulateShot({ ball: { radiusIn, massOz: Mh, inertia: [[Mh * mid * mid, 0, 0], [0, Mh * hi * hi, 0], [0, 0, Mh * lo * lo]], pap: [0, Math.sin(th), Math.cos(th)], gc: [1, 0, 0] },
      shot: { speedMph: 17, rpm: 375, axisRotation: 45, axisTilt: 5, launchAngle: 1.465, releaseBoard: 14.993 / BOARD }, ...(cover ? { cover } : {}) });
    const pts = [];
    let e = 0;
    for (let x = 11; x <= 59; x += 2) {
      const p = r.samples.find(q => q.x >= x); if (!p) break;
      pts.push({ x, measured: HARRY.path(x), model: p.y });
      e += (p.y - HARRY.path(x)) ** 2;
    }
    return { pts, rms: Math.sqrt(e / pts.length), loss49: { measured: HARRY.loss49, model: r.events.speedLoss13to49 }, loss60: { measured: HARRY.loss60, model: r.events.speedLoss13to60 }, result: r };
  }

  return { LANE, BOARD, HARRY, harryCheck, USBC_STUDY_PROFILE, AIR, DEFAULT_PATTERN, DEFAULT_SHOT, DEFAULT_COVER, frictionAt, muOfOil, oilAt, simulateShot, papWorld, threePhaseFit, polyfit, qToM, units: { IN, FT, MPH, OZ, G } };
});
