// Run: node --test tests/
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const L = require("../js/layout-core.js");

const R27 = L.radiusFromCircumference(27);
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg ?? ""} expected ${b}, got ${a} (tol ${tol})`);

function layout(over = {}) {
  const coreType = over.coreType ?? "asymmetric";
  const marks = L.createBallMarks({ coreType, radius: R27, pinToCg: 3, cgAngleDeg: 30, ...over.marks });
  return L.calculateDualAngleLayout({
    handedness: "right", drillAngleDeg: 50, pinPapInches: 4.5, valAngleDeg: 45,
    papHorizontalInches: 5, papVerticalInches: 0.5, coreType, radius: R27, ...marks, ...over
  });
}

// ---------------------------------------------------------------- primary source: MoRich table
// "Pin and PSA distances to PAP for different Drilling Angles" (MoRich, Dual Angle Layout Technique p.4)
const MORICH_TABLE = {
  90: [6.75, 6.75, 6.75, 6.75, 6.75, 6.75, 6.75, 6.75, 6.75, 6.75],
  70: [6.375, 6.25, 6.125, 6, 5.875, 5.75, 5.625, 5.5, 5.375, 5.25],
  50: [6.125, 5.75, 5.5, 5.25, 5, 4.75, 4.5, 4.375, 4.25, 4],
  30: [5.875, 5.375, 5, 4.625, 4.125, 3.875, 3.5, 3.125, 3, 2.75],
  10: [5.75, 5.25, 4.75, 4.25, 3.75, 3.375, 2.875, 2.5, 2, 1.5]
};
const PIN_PAP = [1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5, 5.5];

test("MoRich PSA-to-PAP table is reproduced (27in ball, PSA 90° from pin)", () => {
  let sum = 0, n = 0, max = 0;
  for (const [ang, row] of Object.entries(MORICH_TABLE)) {
    row.forEach((expected, i) => {
      const r = layout({ drillAngleDeg: +ang, pinPapInches: PIN_PAP[i] });
      const e = Math.abs(r.derived.psaToPap - expected);
      sum += e; n++; max = Math.max(max, e);
    });
  }
  // Table is hand-rounded (¼″ steps in places): mean within 1/16″, worst within 1/4″.
  assert.ok(sum / n < 1 / 16, `mean error ${sum / n}`);
  assert.ok(max < 0.25, `max error ${max}`);
  // The 90° row is exact by construction (orthogonal principal axes).
  for (const d of PIN_PAP) near(layout({ drillAngleDeg: 90, pinPapInches: d }).derived.psaToPap, 6.75, 1e-9);
});

test("27in-circumference model fits the MoRich table better than R = 4.25in", () => {
  const err = R => {
    let s = 0, n = 0;
    for (const [ang, row] of Object.entries(MORICH_TABLE)) row.forEach((v, i) => {
      const marks = L.createBallMarks({ coreType: "asymmetric", radius: R, pinToCg: 3 });
      const r = L.calculateDualAngleLayout({ handedness: "right", drillAngleDeg: +ang, pinPapInches: PIN_PAP[i], valAngleDeg: 45, papHorizontalInches: 5, papVerticalInches: 0.5, coreType: "asymmetric", radius: R, ...marks });
      s += Math.abs(r.derived.psaToPap - v); n++;
    });
    return s / n;
  };
  assert.ok(err(R27) < err(4.25));
});

// ---------------------------------------------------------------- self-consistency
test("constructed angles and distances equal the inputs", () => {
  for (const hand of ["right", "left"]) for (const drill of [10, 45, 90]) for (const val of [20, 45, 70]) {
    const r = layout({ handedness: hand, drillAngleDeg: drill, valAngleDeg: val, pinPapInches: 3.375 });
    near(r.derived.drillAngleMeasured, drill, 1e-9, "drill");
    near(r.derived.valAngleMeasured, val, 1e-9, "val");
    near(r.derived.pinToPap, 3.375, 1e-9, "pin-pap");
  }
});

test("grip-measure round trip: PAP measured from GC equals the entered PAP", () => {
  for (const hand of ["right", "left"]) for (const over of [-2, 3.25, 5, 6.5]) for (const up of [-1.5, 0, 0.5, 2]) {
    const r = layout({ handedness: hand, papHorizontalInches: over, papVerticalInches: up });
    near(r.derived.papInGrip.over, over, 1e-9, "over");
    near(r.derived.papInGrip.up, up, 1e-9, "up");
  }
});

test("left-handed layout is the exact mirror image of the right-handed one", () => {
  for (const coreType of ["asymmetric", "symmetric"]) {
    // The CG offset from the pin–PSA line is a property of the ball, so mirror it too.
    const a = layout({ coreType, handedness: "right", marks: { cgAngleDeg: 30 } });
    const b = layout({ coreType, handedness: "left", marks: { cgAngleDeg: -30 } });
    // Rigid invariants are identical...
    for (const k of ["pinToPap", "pinToGc", "papToGc", "cgToPap", "pinBuffer"]) near(a.derived[k], b.derived[k], 1e-9, k);
    // ...and grip coordinates match with "over" measured toward the bowler's side.
    near(a.derived.pinInGrip.over, b.derived.pinInGrip.over, 1e-9);
    near(a.derived.pinInGrip.up, b.derived.pinInGrip.up, 1e-9);
    near(a.derived.pinInGrip.right, -b.derived.pinInGrip.right, 1e-9);
  }
});

test("pin lies on the grip side of the VAL for VAL angles in 0–180° (both hands)", () => {
  for (const hand of ["right", "left"]) for (const val of [20, 45, 70, 110]) {
    const r = layout({ handedness: hand, valAngleDeg: val });
    const n = r.valAxis.normal;
    assert.equal(Math.sign(L.vec.dot(n, r.pin)), Math.sign(L.vec.dot(n, r.gripCenter)), `${hand} val ${val}`);
  }
});

// ---------------------------------------------------------------- forward (MoRich order) vs reverse
test("reverse construction (driller) ≅ forward construction (MoRich procedure)", () => {
  const cases = [];
  for (const hand of ["right", "left"]) for (const drill of [10, 35, 60, 90]) for (const val of [20, 45, 70])
    for (const pinPap of [2, 3.375, 5]) for (const [over, up] of [[5, 0.5], [4.5, -0.75], [6, 1.25]])
      cases.push({ hand, drill, val, pinPap, over, up });
  for (const c of cases) {
    const f = L.constructFromGrip({ radius: R27, handedness: c.hand, drillAngleDeg: c.drill, valAngleDeg: c.val, pinPapInches: c.pinPap, papHorizontalInches: c.over, papVerticalInches: c.up, refDistance: Math.PI * R27 / 2 });
    const r = L.calculateDualAngleLayout({ radius: R27, handedness: c.hand, coreType: "asymmetric", pin: f.pin, psa: f.ref, cg: f.ref, drillAngleDeg: c.drill, valAngleDeg: c.val, pinPapInches: c.pinPap, papHorizontalInches: c.over, papVerticalInches: c.up });
    // Same ball frame (we fed the forward marks in), so points must coincide.
    near(L.arc(r.pap, f.pap, R27), 0, 1e-9, "PAP");
    near(L.arc(r.gripCenter, f.gc, R27), 0, 1e-9, "GC");
  }
});

// ---------------------------------------------------------------- symmetric baseline
test("symmetric core: baseline is pin→CG; pin-out < 1½″ raises a warning", () => {
  const r = layout({ coreType: "symmetric", marks: { pinToCg: 3 } });
  assert.equal(r.psa, null);
  near(L.signedAngle(r.pin, L.tangentToward(r.pin, r.cg), r.papTangentAtPin), 50, 1e-9);
  assert.ok(!r.warnings.some(w => w.code === "pinOut"));
  const r2 = layout({ coreType: "symmetric", marks: { pinToCg: 1 } });
  assert.ok(r2.warnings.some(w => w.code === "pinOut"));
});

test("asymmetric: MB mark on the pin–PSA line gives the same layout as the PSA itself", () => {
  const marks = L.createBallMarks({ coreType: "asymmetric", radius: R27, pinToCg: 3, pinToMb: 5 });
  const base = { handedness: "right", drillAngleDeg: 40, pinPapInches: 4, valAngleDeg: 50, papHorizontalInches: 5, papVerticalInches: 0.5, coreType: "asymmetric", radius: R27, pin: marks.pin, cg: marks.cg };
  const a = L.calculateDualAngleLayout({ ...base, psa: marks.psa });
  const b = L.calculateDualAngleLayout({ ...base, mb: marks.mb });
  near(L.arc(a.gripCenter, b.gripCenter, R27), 0, 1e-9);
});

test("MoRich range warnings", () => {
  assert.ok(layout({ drillAngleDeg: 5 }).warnings.some(w => w.code === "drillRange"));
  assert.ok(layout({ valAngleDeg: 80 }).warnings.some(w => w.code === "valRange"));
  assert.ok(layout({ drillAngleDeg: 90, valAngleDeg: 75 }).warnings.some(w => w.code === "sumRange"));
  assert.equal(layout().warnings.length, 0);
});

// ---------------------------------------------------------------- physics
test("torque-free axis migration is maximal at 3⅜″ (45°) for a symmetric core", () => {
  const M = L.principalMoments({ rgLow: 2.5, differential: 0.05 });
  const F = L.principalFrame([0, 0, 1], [1, 0, 0]);
  const curve = L.flareCurve([0, 0, 1], [1, 0, 0], F, M, R27, 540);
  const best = curve.reduce((a, b) => (b.migrationPerRev > a.migrationPerRev ? b : a));
  near(best.pinPap, 27 / 8, 0.02, "argmax pin-PAP");
  // analytic: π R sin2θ ΔI / I⊥
  const analytic = Math.PI * R27 * (M.high - M.low) / M.high;
  near(best.migrationPerRev, analytic, 1e-4);
  // no migration with spin about a principal axis
  near(curve[0].migrationPerRev, 0, 1e-12);
  near(curve[curve.length - 1].migrationPerRev, 0, 1e-9);
});

test("polhode of a symmetric core keeps the pin–PAP distance constant", () => {
  const M = L.principalMoments({ rgLow: 2.5, differential: 0.05 });
  const F = L.principalFrame([0, 0, 1], [1, 0, 0]);
  const pap = L.step([0, 0, 1], [1, 0, 0], 4, R27);
  const path = L.polhode(pap, F, M, 30, 64);
  for (const w of path) near(L.arc(w, [0, 0, 1], R27), 4, 1e-6);
});

test("polhode conserves |L| and kinetic energy (asymmetric)", () => {
  const M = L.principalMoments({ rgLow: 2.48, differential: 0.054, intermediateDifferential: 0.018 });
  const F = L.principalFrame([0, 0, 1], [1, 0, 0]);
  let w = L.vec.normalize([0.6, 0.3, 0.74]);
  const E0 = L.vec.dot(w, L.applyInertia(w, F, M)), L0 = L.vec.norm(L.applyInertia(w, F, M));
  // integrate un-normalised to test the integrator itself
  const h = 2 * Math.PI / 200;
  for (let i = 0; i < 200 * 20; i++) {
    const f = x => L.eulerRate(x, F, M);
    const k1 = f(w), k2 = f(L.vec.add(w, L.vec.scale(k1, h / 2))), k3 = f(L.vec.add(w, L.vec.scale(k2, h / 2))), k4 = f(L.vec.add(w, L.vec.scale(k3, h)));
    w = L.vec.add(w, L.vec.scale(L.vec.add(L.vec.add(k1, L.vec.scale(k2, 2)), L.vec.add(L.vec.scale(k3, 2), k4)), h / 6));
  }
  near(L.vec.dot(w, L.applyInertia(w, F, M)), E0, 1e-8, "energy");
  near(L.vec.norm(L.applyInertia(w, F, M)), L0, 1e-8, "|L|");
});

// ---------------------------------------------------------------- formatting
test("inch formatting and parsing", () => {
  assert.equal(L.formatInches(4.5), "4 1/2″");
  assert.equal(L.formatInches(2.8125), "2 13/16″");
  assert.equal(L.formatInches(-0.5), "−1/2″");
  assert.equal(L.formatInches(0.01), "0″");
  assert.equal(L.parseInches("4 1/2"), 4.5);
  assert.equal(L.parseInches("4-1/2\""), 4.5);
  assert.equal(L.parseInches("4½"), 4.5);
  assert.equal(L.parseInches("-3/8"), -0.375);
  assert.equal(L.parseInches("6.75"), 6.75);
  assert.ok(Number.isNaN(L.parseInches("abc")));
});
