/*
 * One-call evaluation of a (bowler, grip, ball, layout) combination, without UI.
 * Used by the layout designer and by the arsenal / layout-candidate comparisons.
 *
 * evaluate(state, {lane, tolerance}) → layout, drilled specs, flare, lane events.
 * `state` uses the designer's keys (DEFAULTS below); missing keys take defaults.
 */
(function (root, factory) {
  const isNode = typeof module === "object" && module.exports;
  const deps = isNode
    ? [require("./layout-core.js"), require("./drill-physics.js"), require("./lane-sim.js"), require("./measure.js"), require("./oil-pattern.js")]
    : [root.DrillLayout, root.DrillPhysics, root.LaneSim, root.MeasureSheet, root.OilPattern];
  const api = factory(...deps);
  if (isNode) module.exports = api;
  else root.Evaluate = api;
})(typeof self !== "undefined" ? self : this, function (L, D, LS, MS, OP) {
  "use strict";

  const DEFAULTS = {
    coreType: "asymmetric", circumference: 27, pinToCg: 3, cgAngle: 30, pinToMb: 6.75,
    // CG direction entered as an angle, or as the measured CG–MB distance + side (bench measurement)
    cgInput: "angle", cgToMb: 4.25, cgSide: 1,
    pinErr: 0, pinErrDir: 0, psaErr: 0, psaErrDir: 0,
    handedness: "right", papOver: 5, papUp: 0.5,
    drill: 50, pinPap: 4.5, val: 45,
    rgLow: 2.49, diff: 0.05, intDiff: 0.016,
    weightLb: 15, topWeight: 2.5,
    // Measure sheet (js/measure.js): spans, bridge, grips, thumb solid, depths, pitches.
    // Pitch (in): + forward = toward the palm, + lateral = toward the handed side.
    ...MS.DEFAULTS, density: 1.0,
    // Customer's bowling style decides whether a thumb hole is drilled
    bowlingStyle: "oneHand", twoHandThumbUse: "yes",
    speed: 17, rpm: 350, axisRot: 45, axisTilt: 10, launch: 1.5, release: 15,
    patLen: 53, patVol: 1, house: "flat", oilPattern: "2022-starting-house-pattern", muDry: 0.20, cover: true
  };

  /**
   * Lane pattern for the simulation: a library pattern (Kegel load table → board ×
   * distance grid) when `oilPattern` names one, else the length / volume / house
   * profile.
   */
  function patternOf(st) {
    const id = st.oilPattern || (OP && OP.DEFAULT_ID);
    const g = OP && id ? OP.gridFor(id) : null;
    if (g) return { length: g.length, volume: 1, grid: g, id, muDry: st.muDry };
    return { length: st.patLen, volume: st.patVol, house: st.house === "house", muDry: st.muDry };
  }

  const PITCH_KEYS = ["thumbPitchFwd", "thumbPitchLat", "middlePitchFwd", "middlePitchLat", "ringPitchFwd", "ringPitchLat"];

  /** CG angle actually used: entered directly, or derived from the measured CG–MB distance. */
  function effectiveCgAngle(st, R) {
    if (st.coreType !== "asymmetric" || st.cgInput !== "measured") return st.cgAngle;
    const a = L.cgAngleFromDistances(st.pinToCg, st.pinToMb, st.cgToMb, R);
    return Number.isFinite(a) ? (st.cgSide < 0 ? -a : a) : st.cgAngle;
  }

  /** Geometry + drilled mass properties (fast, ~10 ms). */
  function core(stIn) {
    const st = { ...DEFAULTS, ...stIn };
    const R = L.radiusFromCircumference(st.circumference);
    const asym = st.coreType === "asymmetric";
    const cgAngle = effectiveCgAngle(st, R);
    const marks = L.createBallMarks({ coreType: st.coreType, radius: R, pinToCg: st.pinToCg, cgAngleDeg: cgAngle, pinToMb: st.pinToMb });
    let cg = marks.cg;
    if (!asym && st.pinToCg < 0.05) cg = L.step(marks.pin, [1, 0, 0], 0.05, R);
    const layout = L.calculateDualAngleLayout({
      handedness: st.handedness, drillAngleDeg: st.drill, pinPapInches: st.pinPap, valAngleDeg: st.val,
      papHorizontalInches: st.papOver, papVerticalInches: st.papUp, coreType: st.coreType, radius: R,
      pin: marks.pin, cg, psa: marks.psa, mb: marks.mb
    });
    const M = L.principalMoments({ rgLow: st.rgLow, differential: st.diff, intermediateDifferential: asym ? st.intDiff : 0 });
    const markRefs = { pin: marks.pin, psaMark: asym ? layout.mb : null, baseRef: asym ? layout.mb : layout.cg };
    const Fr = L.trueAxes({ ...markRefs, radius: R, pinErr: st.pinErr, pinErrDeg: st.pinErrDir, psaErr: asym ? st.psaErr : 0, psaErrDeg: st.psaErrDir });
    const grip = MS.gripSpec(st, st);
    const drill = D.drilledProperties({ layout, frame: Fr, rgLow: st.rgLow, differential: st.diff, intermediateDifferential: asym ? st.intDiff : 0,
      weightLb: st.weightLb, topWeightOz: st.topWeight, densityGcc: st.density, grip });
    // The bowler's rev rate is measured with a drilled ball; no drilled-vs-box adjustment is applied.
    const rpmDrilled = st.rpm;
    const momAfter = L.principalMoments({ rgLow: drill.after.low, differential: drill.after.diff, intermediateDifferential: drill.after.intDiff });
    const flare = L.spinDynamics(layout.pap, drill.frame, momAfter, R);
    const cgTriangle = asym ? { cgAngle, cgToMb: L.cgToMbDistance(st.pinToCg, st.pinToMb, cgAngle, R),
      valid: st.cgInput !== "measured" || Number.isFinite(L.cgAngleFromDistances(st.pinToCg, st.pinToMb, st.cgToMb, R)) } : null;
    return { st, R, asym, cgAngle, cgTriangle, marks, layout, M, Fr, markRefs, grip, drill, rpmDrilled, flare };
  }

  function laneInputs(c) {
    const { st, layout: lay, drill: d, R } = c;
    const shot = { speedMph: st.speed, axisRotation: st.axisRot, axisTilt: st.axisTilt, launchAngle: st.launch, releaseBoard: st.release };
    const pattern = patternOf(st);
    const common = { handedness: st.handedness, pattern, cover: { enabled: st.cover !== false }, dt: 5e-4, sampleEvery: 4 };
    const c0 = lay.cg ? L.vec.scale(lay.cg, st.topWeight * R / d.massBefore) : [0, 0, 0];
    return {
      box: { ...common, shot: { ...shot, rpm: st.rpm }, ball: { radiusIn: R, massOz: d.massBefore, inertia: d.inertiaBefore, cgOffsetIn: c0, pap: lay.pap, gc: lay.gripCenter } },
      drilled: { ...common, shot: { ...shot, rpm: c.rpmDrilled }, ball: { radiusIn: R, massOz: d.massAfter, inertia: d.inertia, cgOffsetIn: d.cgOffset, pap: lay.pap, gc: lay.gripCenter } }
    };
  }

  /**
   * Full evaluation. opts.lane: run the drilled-ball lane simulation (≈0.1 s);
   * opts.box: also the out-of-box ball; opts.tolerance: USBC mark-tolerance sweep (≈0.06 s).
   */
  function evaluate(state, opts = {}) {
    const c = core(state);
    const out = { ...c, warnings: [...c.layout.warnings, ...c.drill.warnings, ...MS.validate(c.st, c.st)] };
    if (opts.lane !== false) {
      const inp = laneInputs(c);
      out.sim = { drilled: LS.simulateShot(inp.drilled), box: opts.box ? LS.simulateShot(inp.box) : null, pattern: inp.drilled.pattern };
    }
    if (opts.tolerance) {
      out.tolerance = D.markTolerance({
        layout: c.layout, rgLow: c.st.rgLow, differential: c.st.diff, intermediateDifferential: c.asym ? c.st.intDiff : 0,
        weightLb: c.st.weightLb, topWeightOz: c.st.topWeight, densityGcc: c.st.density, grip: c.grip,
        holesPrecomputed: c.drill.holesPrecomputed, ...c.markRefs
      });
    }
    return out;
  }

  /**
   * Strike line for a ball: where to stand and aim so it enters the pocket at the
   * target angle. Pocket = board 17.5 (from the dominant-side gutter) at the pins,
   * target entry angle 6° (figures attributed to USBC pin-carry research; secondary
   * sources).
   *
   * For each release board the launch angle is solved so the ball reaches the
   * pocket board at 60 ft (regula falsi on the simulated path). Moving the release
   * deeper (more inside) with a more outward launch gives more entry angle, so the
   * entry angle is a function of the release; the release whose entry angle is
   * nearest the target wins. Shots that leave the lane, or whose breakpoint is
   * nearer than 2 boards to the gutter, are rejected.
   *
   * Returns { best, rows[], pocket, entry } with rows of
   *  { release, launch, spat (board at 15 ft), bp {x, board}, entry, pins }.
   */
  const SPAT_FT = 15;
  function boardAtFt(S, ft) {
    const i = S.findIndex(p => p.x >= ft);
    if (i < 0) return null;
    if (i === 0) return S[0].board;
    const a = S[i - 1], b = S[i];
    return a.board + (b.board - a.board) * (ft - a.x) / Math.max(1e-9, b.x - a.x);
  }
  /** Root of f on [lo, hi] (f decreasing): bracket widening, then regula falsi (Illinois). */
  function solveRoot(f, x0, lo, hi, tol = 0.05) {
    const clamp = x => Math.max(lo, Math.min(hi, x));
    let a = clamp(x0 - 1), b = clamp(x0 + 1), fa = f(a), fb = f(b), n = 0;
    while (!(fa * fb <= 0) && n++ < 8) {
      if (!Number.isFinite(fa) || (Number.isFinite(fb) && Math.abs(fa) > Math.abs(fb))) { b = clamp(b + 2 * (b - a)); fb = f(b); }
      else { a = clamp(a - 2 * (b - a)); fa = f(a); }
      if (a === lo && b === hi) break;
    }
    if (!(fa * fb <= 0)) return null;
    let side = 0;
    for (let k = 0; k < 12; k++) {
      const x = (a * fb - b * fa) / (fb - fa), fx = f(x);
      if (Math.abs(fx) < tol) return x;
      if (fx * fb > 0) { b = x; fb = fx; if (side === -1) fa /= 2; side = -1; }
      else { a = x; fa = fx; if (side === 1) fb /= 2; side = 1; }
    }
    return (a + b) / 2;
  }
  /** Step-wise strike-line search (the UI runs the steps between frames). */
  /**
   * Strike line: where to stand and aim so that the simulated path
   *   1. reaches the pocket (17.5 board at 60 ft; USBC "I Left What Where?"), and
   *   2. leaves the oil at board (pattern length − 31) at the end of the pattern
   *      ("Rule of 31", the usual targeting rule for a pattern).
   * For each release board the launch angle for (1) is solved on the path; the
   * release that meets (2) is interpolated between rows. The entry angle is the
   * result, judged against the USBC 4–6° band. Without a pattern length (the
   * USBC study profile) the release nearest a 6° entry is used instead.
   */
  const ENTRY_BAND = [4, 6];
  function strikePlanner(state, { pocket = 17.5, entry = 6, releases = null, core: cc = null } = {}) {
    const c = cc || core(state);
    const base = laneInputs(c).drilled;
    const len = base.pattern && base.pattern.grid ? base.pattern.length : null;
    const exitTarget = len ? len - 31 : null;
    const run = (rel, la, fine) => LS.simulateShot({ ...base, dt: fine ? 5e-4 : 1e-3, shot: { ...base.shot, releaseBoard: rel, launchAngle: la } });
    // board at the pins (60 ft); a gutter ball counts as the gutter it fell into
    const pinsOf = r => (r.gutter ? (r.samples[r.samples.length - 1].board < 19.5 ? -10 : 50) : r.events.atPins.board);
    const rowAt = (rel, fine) => {
      const la = solveRoot(x => pinsOf(run(rel, x, fine)) - pocket, Math.atan((rel - pocket * 0.6) * LS.BOARD / 600) / L.DEG, -8, 14, fine ? 0.02 : 0.08);
      if (la == null) return null;
      const r = run(rel, la, fine), e = r.events;
      if (r.gutter || !e.atPins || !e.breakpoint || e.breakpoint.board < 3) return null; // a line that needs the gutter edge is not one anyone plays
      return { release: rel, launch: la, spat: boardAtFt(r.samples, SPAT_FT), exit: len ? boardAtFt(r.samples, len) : null, exitFt: len,
        bp: { x: e.breakpoint.x, board: e.breakpoint.board }, entry: e.atPins.entryAngle, pins: e.atPins.board, samples: fine ? r.samples : null };
    };
    const rels = releases || [8, 12, 16, 20, 24, 28, 32, 36];
    const key = exitTarget != null ? (r => r.exit - exitTarget) : (r => r.entry - entry);
    /** Release that meets the target: interpolated between the bracketing rows, else the nearest row. */
    const pick = rows => {
      rows = rows.filter(Boolean).sort((a, b) => a.release - b.release);
      if (!rows.length) return null;
      let rel = rows.reduce((m, r) => (Math.abs(key(r)) < Math.abs(key(m)) ? r : m)).release;
      for (let i = 1; i < rows.length; i++) {
        const a = rows[i - 1], b = rows[i], ka = key(a), kb = key(b);
        if (ka * kb <= 0 && ka !== kb) { rel = a.release + (0 - ka) * (b.release - a.release) / (kb - ka); break; }
      }
      return Math.round(rel * 2) / 2;
    };
    return { rels, rowAt, pick, pocket, entry, exitTarget, exitFt: len, band: ENTRY_BAND };
  }
  function strikeLine(state, opts = {}) {
    const P = strikePlanner(state, opts);
    const rows = P.rels.map(r => P.rowAt(r, false)).filter(Boolean);
    const rel = P.pick(rows);
    const best = rel == null ? null : (P.rowAt(rel, true) || P.rowAt(Math.round(rel), true));
    return { best, rows, pocket: P.pocket, entry: P.entry, exitTarget: P.exitTarget, exitFt: P.exitFt, band: P.band };
  }

  /** Compact numbers worth storing with an arsenal item or showing in a comparison. */
  function summary(ev) {
    const d = ev.drill, e = ev.sim ? ev.sim.drilled.events : null;
    const r = (v, n) => (v == null || !Number.isFinite(v) ? null : +v.toFixed(n));
    return {
      rgLow: r(d.after.low, 4), diff: r(d.after.diff, 4), intDiff: r(d.after.intDiff, 4), rgPap: r(d.after.rgPap, 4),
      flarePerRev: r(ev.flare.migrationPerRev, 3), rpm: r(ev.rpmDrilled, 0),
      top: r(d.staticWeights.top, 2), side: r(d.staticWeights.side, 2), finger: r(d.staticWeights.finger, 2),
      breakpointFt: e && e.breakpoint ? r(e.breakpoint.x, 1) : null,
      breakpointBoard: e && e.breakpoint ? r(e.breakpoint.board, 1) : null,
      pinsBoard: e && e.atPins ? r(e.atPins.board, 1) : null,
      entryAngle: e && e.atPins ? r(e.atPins.entryAngle, 2) : null,
      hookBoards: e ? r(e.totalHookBoards, 1) : null,
      skidToHookFt: e && e.fit ? e.fit.firstTransition : null,
      hookToRollFt: e && e.fit ? e.fit.secondTransition : null,
      gutter: e && e.gutter ? r(e.gutter.x, 1) : null,
      ok: ev.warnings.filter(w => w.level === "warn").length === 0
    };
  }

  return { DEFAULTS, PITCH_KEYS, effectiveCgAngle, core, laneInputs, evaluate, summary, patternOf, strikeLine, strikePlanner, ENTRY_BAND, boardAtFt, solveRoot, SPAT_FT };
});
