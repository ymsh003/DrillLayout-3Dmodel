/*
 * Layout geometry + drilled holes of a (bowler, grip, ball, layout) combination, without UI.
 * `state` uses the designer's keys (DEFAULTS below); missing keys take defaults.
 */
(function (root, factory) {
  const isNode = typeof module === "object" && module.exports;
  const deps = isNode
    ? [require("./layout-core.js"), require("./drill-physics.js"), require("./measure.js")]
    : [root.DrillLayout, root.DrillPhysics, root.MeasureSheet];
  const api = factory(...deps);
  if (isNode) module.exports = api;
  else root.Evaluate = api;
})(typeof self !== "undefined" ? self : this, function (L, D, MS) {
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
    bowlingStyle: "oneHand", twoHandThumbUse: "yes"
  };

  const PITCH_KEYS = ["thumbPitchFwd", "thumbPitchLat", "middlePitchFwd", "middlePitchLat", "ringPitchFwd", "ringPitchLat"];

  /** CG angle actually used: entered directly, or derived from the measured CG–MB distance. */
  function effectiveCgAngle(st, R) {
    if (st.coreType !== "asymmetric" || st.cgInput !== "measured") return st.cgAngle;
    const a = L.cgAngleFromDistances(st.pinToCg, st.pinToMb, st.cgToMb, R);
    return Number.isFinite(a) ? (st.cgSide < 0 ? -a : a) : st.cgAngle;
  }

  /** Layout geometry and the drilled holes (fast, ~10 ms). */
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
    const cgTriangle = asym ? { cgAngle, cgToMb: L.cgToMbDistance(st.pinToCg, st.pinToMb, cgAngle, R),
      valid: st.cgInput !== "measured" || Number.isFinite(L.cgAngleFromDistances(st.pinToCg, st.pinToMb, st.cgToMb, R)) } : null;
    return { st, R, asym, cgAngle, cgTriangle, marks, layout, M, Fr, markRefs, grip, drill };
  }

  return { DEFAULTS, PITCH_KEYS, effectiveCgAngle, core };
});
