/* Drilled mass properties (drill-physics.js) and lane simulation (lane-sim.js)
 * checked against USBC primary-source numbers and analytic mechanics. */
const test = require("node:test");
const assert = require("node:assert/strict");
const L = require("../js/layout-core.js");
const D = require("../js/drill-physics.js");
const S = require("../js/lane-sim.js");

const R = L.radiusFromCircumference(27);
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b} (±${tol})`);

function layoutFor(core = "symmetric", hand = "right", lay = [50, 4.5, 45]) {
  const m = L.createBallMarks({ coreType: core, radius: R, pinToCg: 3, cgAngleDeg: 30 });
  const l = L.calculateDualAngleLayout({ handedness: hand, drillAngleDeg: lay[0], pinPapInches: lay[1], valAngleDeg: lay[2],
    papHorizontalInches: 5, papVerticalInches: 0.375, coreType: core, radius: R, ...m });
  const frame = L.principalFrame(l.pin, core === "asymmetric" ? l.psa : [1, 0, 0]);
  return { l, frame };
}
const NO_GRIP = { ...D.DEFAULT_GRIP, fingerDepth: 1e-4, thumbDepth: 1e-4, fingerDia: 0.01, thumbDia: 0.01 };

test("USBC balance-hole study: 1¼″ × 3″ hole adds ≈0.009–0.011 to that axis's RG", () => {
  const { l, frame } = layoutFor();
  const axis = frame.mid; // removing mass close to an axis raises the RG about that axis
  const hole = { name: "x", label: "x", center: frame.mid, axis: L.vec.scale(frame.mid, -1), dia: 1.25, depth: 3 };
  const d = D.drilledProperties({ layout: l, frame, rgLow: 2.5, differential: 0, weightLb: 15, topWeightOz: 0, densityGcc: 1.0, grip: NO_GRIP, extraHoles: [hole] });
  const rgAbout = u => Math.sqrt(L.vec.dot(u, d.inertia.map(r => L.vec.dot(r, u))) / d.massAfter);
  const gain = rgAbout(axis) - 2.5;
  assert.ok(gain >= 0.008 && gain <= 0.012, `RG gain ${gain}`);
});

test("USBC: gripping holes change the differential by ≤ 0.003", () => {
  for (const core of ["symmetric", "asymmetric"]) {
    const { l, frame } = layoutFor(core);
    const d = D.drilledProperties({ layout: l, frame, rgLow: 2.49, differential: 0.05, intermediateDifferential: core === "asymmetric" ? 0.016 : 0, weightLb: 15, topWeightOz: 2.5, densityGcc: 1.0 });
    assert.ok(Math.abs(d.after.diff - d.before.diff) <= 0.003 + 1e-9, `${core}: Δdiff ${d.after.diff - d.before.diff}`);
    assert.ok(d.removed > 1.5 && d.removed < 4, `removed ${d.removed} oz`);
    assert.ok(d.pinShift < 0.5, `pin shift ${d.pinShift}`);
    assert.equal(d.holes.length, 3);
  }
});

test("static weights: holes remove top weight; USBC limits raise warnings", () => {
  const { l, frame } = layoutFor();
  const d = D.drilledProperties({ layout: l, frame, rgLow: 2.5, differential: 0.04, weightLb: 15, topWeightOz: 3, densityGcc: 1.0 });
  assert.ok(d.staticWeights.top < d.staticBefore.top, "holes reduce top weight");
  const big = D.drilledProperties({ layout: l, frame, rgLow: 2.5, differential: 0.04, weightLb: 15, topWeightOz: 6, densityGcc: 1.0,
    grip: { ...D.DEFAULT_GRIP, thumbDia: 1.7, thumbDepth: 4.75 } });
  const codes = big.warnings.map(w => w.code);
  for (const c of ["topweight", "holeDia", "holeDepth"]) assert.ok(codes.includes(c), c);
});

test("LH layout mirrors RH: same drilled specs and static weights", () => {
  const a = layoutFor("symmetric", "right"), b = layoutFor("symmetric", "left");
  const o = { rgLow: 2.5, differential: 0.05, weightLb: 15, topWeightOz: 2, densityGcc: 1.0 };
  const da = D.drilledProperties({ ...o, ...a, layout: a.l }), db = D.drilledProperties({ ...o, ...b, layout: b.l });
  near(da.after.diff, db.after.diff, 1e-6, "diff");
  for (const k of ["top", "side", "finger"]) near(da.staticWeights[k], db.staticWeights[k], 1e-3, k);
});

test("USBC Bowling Technology Study: equal rotational energy, 2.46 vs 2.62 RG ≈ 19 rpm at 300 rpm", () => {
  const diff = D.revRateForRg(300, 2.46, 2.46) - D.revRateForRg(300, 2.46, 2.62);
  assert.ok(diff > 17 && diff < 20, `${diff}`);
});

// ------------------------------------------------------------------ lane
const M = 15 * 16;
const uniformBall = rg => ({ radiusIn: R, massOz: M, inertia: [[M * rg * rg, 0, 0], [0, M * rg * rg, 0], [0, 0, M * rg * rg]], pap: [0, 0, 1], gc: [1, 0, 0] });

test("analytic skid→roll: no spin, uniform μ → final speed 5/7·v0 at d = 12v0²/(49μg)", () => {
  const rg = Math.sqrt(0.4) * R; // solid sphere
  const mu = 0.1, v0 = 17 * S.units.MPH;
  const r = S.simulateShot({ ball: uniformBall(rg), shot: { speedMph: 17, rpm: 0, launchAngle: 0, releaseBoard: 20 },
    pattern: { volume: 0, muDry: mu }, cover: { enabled: false }, noDrag: true, dt: 2e-4 });
  const last = r.samples[r.samples.length - 1];
  near(last.speedMph, 17 * 5 / 7, 0.02, "final speed");
  const dRoll = 12 * v0 * v0 / (49 * mu * S.units.G) / S.units.FT;
  near(r.events.rollStart, dRoll, 0.03 * dRoll, "roll start");
});

test("μ = 0: straight line at constant speed", () => {
  const r = S.simulateShot({ ball: uniformBall(2.5), shot: { speedMph: 16, rpm: 300, launchAngle: 0, releaseBoard: 20 },
    pattern: { volume: 0, muDry: 0, muLub: 0 }, noDrag: true });
  const last = r.samples[r.samples.length - 1];
  near(last.board, 20, 1e-6, "board");
  near(last.speedMph, 16, 1e-6, "speed");
});

test("energy never increases (friction and drag only dissipate)", () => {
  const { l, frame } = layoutFor();
  const d = D.drilledProperties({ layout: l, frame, rgLow: 2.5, differential: 0.05, weightLb: 15, topWeightOz: 2, densityGcc: 1.0 });
  const r = S.simulateShot({ ball: { radiusIn: R, massOz: d.massAfter, inertia: d.inertia, cgOffsetIn: d.cgOffset, pap: l.pap, gc: l.gripCenter } });
  const E = r.samples.map(s => s.energy);
  for (let i = 1; i < E.length; i++) assert.ok(E[i] <= E[i - 1] * (1 + 1e-6), `step ${i}`);
});

test("LH shot mirrors RH shot (boards from the dominant gutter)", () => {
  const ball = { ...uniformBall(2.5), inertia: [[M * 2.53 ** 2, 0, 0], [0, M * 2.55 ** 2, 0], [0, 0, M * 2.5 ** 2]], pap: L.vec.normalize([0, 1, 1]) };
  const a = S.simulateShot({ ball, handedness: "right" }).events, b = S.simulateShot({ ball: { ...ball, gc: [-1, 0, 0] }, handedness: "left" }).events;
  near(a.atPins.board, b.atPins.board, 0.05, "board");
  near(a.atPins.entryAngle, b.atPins.entryAngle, 0.05, "entry");
});

// USBC "Center of Gravity placement on a symmetrical bowling ball" (Harry test)
const harry = x => x <= 23 ? -0.3071 * x + 14.993 : x <= 41 ? 0.0165 * x * x - 0.988 * x + 22.095 : 0.7819 * x - 23.702;
function harryShot(extra = {}) {
  const lo = 2.518, hi = 2.565, mid = hi - 0.009, Mh = 237.5;
  const th = Math.acos(Math.sqrt((hi * hi - 2.554 ** 2) / (hi * hi - lo * lo)));
  return S.simulateShot({ ball: { radiusIn: R, massOz: Mh, inertia: [[Mh * mid * mid, 0, 0], [0, Mh * hi * hi, 0], [0, 0, Mh * lo * lo]], pap: [0, Math.sin(th), Math.cos(th)], gc: [1, 0, 0] },
    shot: { speedMph: 17, rpm: 375, axisRotation: 45, axisTilt: 5, launchAngle: 1.465, releaseBoard: 14.993 / S.BOARD }, ...extra });
}

test("calibration: reproduces the USBC Harry-test path and speed loss", () => {
  const r = harryShot();
  const at = x => r.samples.find(p => p.x >= x);
  let e = 0, n = 0;
  for (let x = 11; x <= 59; x += 2) { e += (at(x).y - harry(x)) ** 2; n++; }
  const rms = Math.sqrt(e / n);
  assert.ok(rms < 2.0, `path RMS ${rms} in`);
  near(r.events.speedLoss13to49, 1.90, 0.3, "Δv 13–49 ft");
  near(r.events.speedLoss13to60, 2.69, 0.2, "Δv 13–60 ft");
});

test("flare exposes dry coverstock: higher differential → more hook (oil-ring model)", () => {
  const run = (diff, cover) => {
    const { l, frame } = layoutFor();
    const d = D.drilledProperties({ layout: l, frame, rgLow: 2.6, differential: diff, weightLb: 15, topWeightOz: 0, densityGcc: 1.0 });
    return S.simulateShot({ ball: { radiusIn: R, massOz: d.massAfter, inertia: d.inertia, cgOffsetIn: [0, 0, 0], pap: l.pap, gc: l.gripCenter },
      shot: { speedMph: 17, rpm: 340 }, cover: { enabled: cover } }).events.atPins.board;
  };
  const withRings = run(0.06, true) - run(0.0, true);
  const without = run(0.06, false) - run(0.0, false);
  assert.ok(withRings > 2, `oil-ring model: +${withRings} boards`);
  assert.ok(withRings > 3 * Math.abs(without), `rings ${withRings} vs none ${without}`);
});

// ------------------------------------------------------------------ track & flare location
// Field conventions: the PAP is measured 6¾″ from the initial oil track; for a RH 3/4
// roller the track runs outside (to the non-dominant side of) the holes, and with the
// bowtie above the fingers the rings flare away from the holes, not into them.
function trackRun(hand = "right", diff = 0.035, pinPap = 4.5) {
  const { l, frame } = layoutFor("symmetric", hand, [50, pinPap, 45]);
  const d = D.drilledProperties({ layout: l, frame, rgLow: 2.5, differential: diff, weightLb: 15, topWeightOz: 0, densityGcc: 1.0 });
  const r = S.simulateShot({ ball: { radiusIn: R, massOz: d.massAfter, inertia: d.inertia, cgOffsetIn: [0, 0, 0], pap: l.pap, gc: l.gripCenter },
    shot: { speedMph: 17, rpm: 350, axisRotation: 45, axisTilt: 10 }, handedness: hand, dt: 5e-4, sampleEvery: 2 });
  return { l, r };
}
test("initial track lies 6¾″ from the PAP, on the far side of the grip", () => {
  for (const hand of ["right", "left"]) {
    const { l, r } = trackRun(hand);
    const first = r.track.slice(0, 40); // first revolution or so
    const dmin = Math.min(...first.map(u => L.arc(u, l.pap, R)));
    near(dmin, Math.PI * R / 2, 0.1, `${hand}: PAP→track`);
    const G = l.gripFrame, s = hand === "left" ? -1 : 1;
    const side = L.vec.dot(r.track[0], G.right) * s; // contact point at release
    assert.ok(side < 0, `${hand}: track is on the non-dominant side of GC`);
  }
});
test("flare rings move away from the grip (no flaring into the holes)", () => {
  const { l, r } = trackRun();
  const oiled = r.samples.map((p, i) => [p, r.track[i]]).filter(([p]) => p.laneOil > 0);
  const near0 = Math.min(...oiled.slice(0, 40).map(([, u]) => L.arc(u, l.gripCenter, R)));
  const near1 = Math.min(...oiled.slice(-40).map(([, u]) => L.arc(u, l.gripCenter, R)));
  assert.ok(near1 > near0 + 1, `GC→track ${near0} → ${near1}`);
  for (const h of D.gripHoles(l)) {
    const dist = Math.min(...oiled.map(([, u]) => L.arc(u, h.center, R)));
    assert.ok(dist > h.dia / 2, `${h.name}: closest ring ${dist}`);
  }
});
test("flare is largest near 3⅜″ pin–PAP and grows with differential", () => {
  const mig = (diff, pp) => { const { r } = trackRun("right", diff, pp); const A = r.axisPath; return L.arc(A[0], A[A.length - 1], R); };
  assert.ok(mig(0.05, 3.375) > mig(0.05, 1.5) && mig(0.05, 3.375) > mig(0.05, 6), "3⅜″ maximum");
  assert.ok(mig(0.02, 4.5) < mig(0.035, 4.5) && mig(0.035, 4.5) < mig(0.05, 4.5), "differential order");
});

// ------------------------------------------------------------------ USBC specs & mark tolerance
test("USBC balance limits depend on weight (ESM: >10 lb 3/3/3, 8–10 lb 2/¾/¾, <8 lb ¾)", () => {
  assert.deepEqual(L.balanceLimits(15), { top: 3, side: 3, finger: 3 });
  assert.deepEqual(L.balanceLimits(9), { top: 2, side: 0.75, finger: 0.75 });
  assert.deepEqual(L.balanceLimits(7), { top: 0.75, side: 0.75, finger: 0.75 });
  const { l, frame } = layoutFor();
  const d = D.drilledProperties({ layout: l, frame, rgLow: 2.5, differential: 0.04, weightLb: 9, topWeightOz: 2.5, densityGcc: 1.0 });
  assert.ok(d.warnings.some(w => w.code.startsWith("balance-")), "9 lb ball with 2½ oz top weight exceeds the ¾ oz side/finger limit");
});

test("true axes: marks may be off by up to 1″ (pin) / 1.5″ (PSA)", () => {
  const m = L.createBallMarks({ coreType: "asymmetric", radius: R, pinToCg: 3, cgAngleDeg: 30 });
  const f0 = L.trueAxes({ pin: m.pin, psaMark: m.psa, baseRef: m.psa, radius: R });
  near(L.arc(f0.low, m.pin, R), 0, 1e-9, "no error → pin");
  near(L.arc(f0.high, m.psa, R), 0, 1e-9, "no error → PSA");
  for (const deg of [0, 90, 200]) {
    const f = L.trueAxes({ pin: m.pin, psaMark: m.psa, baseRef: m.psa, radius: R, pinErr: 1, pinErrDeg: deg, psaErr: 1.5, psaErrDeg: deg });
    near(L.arc(f.low, m.pin, R), 1, 1e-9, `pin error ${deg}°`);
    near(L.vec.dot(f.low, f.high), 0, 1e-12, "axes stay orthogonal");
    assert.ok(L.arc(f.high, m.psa, R) <= 1.5 + 1 + 1e-6, "high axis near the mark");
  }
});

test("mark tolerance sweep: PIN–PAP spreads by about ±1″ and flare varies", () => {
  const m = L.createBallMarks({ coreType: "asymmetric", radius: R, pinToCg: 3, cgAngleDeg: 30 });
  const l = L.calculateDualAngleLayout({ handedness: "right", drillAngleDeg: 50, pinPapInches: 4.5, valAngleDeg: 45, papHorizontalInches: 5, papVerticalInches: 0.5, coreType: "asymmetric", radius: R, ...m });
  const t = D.markTolerance({ layout: l, rgLow: 2.49, differential: 0.05, intermediateDifferential: 0.016, weightLb: 15, topWeightOz: 2.5, densityGcc: 1.0, pin: l.pin, psaMark: l.mb, baseRef: l.mb });
  assert.equal(t.cases, 25 * 25);
  assert.ok(t.pinPap.max - t.pinPap.min > 1.8 && t.pinPap.max - t.pinPap.min < 2.8, `PIN–PAP range ${t.pinPap.min}–${t.pinPap.max}`);
  for (const k of ["pinPap", "rgPap", "diff", "migration"]) assert.ok(t[k].min <= t[k].nominal && t[k].nominal <= t[k].max, k);
  assert.ok(t.migration.max / t.migration.min > 1.5, "flare is sensitive to the true axis position");
});

const MS = require("../js/measure.js");
const sheetHoles = (m, hand = "right") => { const { l } = layoutFor("symmetric", hand); return { l, h: D.gripHoles(l, MS.gripSpec({ ...MS.DEFAULTS, ...m }, { bowlingStyle: "oneHand" })) }; };
const byName = (hs, n) => hs.find(x => x.name === n);

test("grip center by definition: midpoint of thumb center and middle/ring midpoint, on the layout GC", () => {
  for (const m of [{}, { thumbOffset: 0.375 }, { thumbOffset: -0.25, pinky: "yes" }]) for (const hand of ["right", "left"]) {
    const { l, h } = sheetHoles(m, hand), gc = D.gripCenterOf(h);
    near(L.vec.norm(L.vec.sub(gc.center, l.gripFrame.center)) * R, 0, 1e-6, "GC");
    near(L.vec.dot(gc.up, l.gripFrame.up), 1, 1e-9, "grip line = centerline");
  }
  // thumbless: GC = center of the bridge
  const { l } = layoutFor();
  const h = D.gripHoles(l, MS.gripSpec({ ...MS.DEFAULTS, middleNoThumbOffset: 0.5, ringNoThumbOffset: 0 }, { bowlingStyle: "thumbless" }));
  near(L.vec.norm(L.vec.sub(D.gripCenterOf(h).center, l.gripFrame.center)) * R, 0, 1e-6, "thumbless GC");
});

test("thumb offset: sheet spans hold from the centerline thumb; the drilled spans change", () => {
  const a = sheetHoles({}).h, b = sheetHoles({ thumbOffset: 0.25 }).h;
  const sa = D.gripSpans(a), sb = D.gripSpans(b);
  near(sa.middle.actual, MS.DEFAULTS.middleSpan, 1e-4, "no offset: actual = sheet");
  near(sb.middle.sheet, MS.DEFAULTS.middleSpan, 1e-4, "sheet span kept");
  assert.ok(Math.abs(sb.middle.actual - sb.middle.sheet) > 0.005, "middle span changes");
  // + = toward the handed side = toward the ring finger for a right-hander: ring span shorter, middle longer
  assert.ok(sb.ring.actual < sb.ring.sheet && sb.middle.actual > sb.middle.sheet, JSON.stringify(sb));
  // finger spacing unchanged; the thumb moved 1/4" relative to the fingers
  const d = (h, x, y) => L.vec.norm(L.vec.sub(byName(h, x).center, byName(h, y).center)) * R;
  near(d(a, "middle", "ring"), d(b, "middle", "ring"), 1e-9, "fingers");
});

test("pinky hole: gap to the ring opening and span from the thumb hold", () => {
  const { h } = sheetHoles({ pinky: "yes", pinkySpan: 3.25, pinkyGap: 5 / 16 });
  const sp = D.gripSpans(h);
  near(sp.pinky.actual, 3.25, 1e-3, "pinky span");
  const q = byName(h, "ring"), k = byName(h, "pinky");
  const edge = (c, t, r) => L.step(c, L.tangentToward(c, t), r, R);
  near(L.vec.norm(L.vec.sub(edge(q.center, k.center, q.dia / 2), edge(k.center, q.center, k.dia / 2))) * R, 5 / 16, 1e-3, "gap");
});

test("double drill: oval removes as much as a round hole of the same area", () => {
  const z = MS.holeSizing({ ...MS.DEFAULTS, middleGripType: "none", middleBareDia: 0.75, middleOval: "both", middleOvalMm: 2 }, "middle");
  const extra = 4 / 25.4, depth = MS.DEFAULTS.middleDepth;
  near(z.oval.long, 0.75 + extra, 1e-9, "oval length at the surface");
  // both cuts aim at the same center ≈ one radius down: the extra width tapers with depth
  const mean = extra * (1 - depth / (2 * MS.AIM_DEPTH));
  near(Math.PI * z.massDia ** 2 / 4, Math.PI * 0.75 ** 2 / 4 + 0.75 * mean, 1e-9, "same mean area");
  near(z.oval.extraBottom, extra * (1 - depth / MS.AIM_DEPTH), 1e-9, "narrower at the bottom");
  // with a grip the oval is cut in the grip: the drilled hole stays round, less insert goes back
  const g = MS.holeSizing({ ...MS.DEFAULTS, middleOval: "one", middleOvalMm: 1 }, "middle");
  assert.equal(g.massDia, undefined); assert.ok(g.innerMassDia > g.innerDia);
  const { l, frame } = layoutFor();
  const run = m => D.drilledProperties({ layout: l, frame, rgLow: 2.5, differential: 0.04, weightLb: 15, topWeightOz: 2, densityGcc: 1.0,
    grip: MS.gripSpec({ ...MS.DEFAULTS, ...m }, { bowlingStyle: "oneHand" }) }).massAfter;
  assert.ok(run({ thumbSolid: "no", thumbOval: "both", thumbOvalMm: 2 }) < run({ thumbSolid: "no" }), "oval thumb removes more");
});
