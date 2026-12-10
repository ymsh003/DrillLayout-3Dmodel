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
  assert.ok(rms < 1.2, `path RMS ${rms} in`);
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

test("double drill (段掘り): bits from the surface to their own depths, concentric by default, lower edge when chosen", () => {
  const base = { ...MS.DEFAULTS, middleGripType: "none", middleBareDia: 0.75, middleDepth: 1.5 };
  const z = MS.holeSizing({ ...base, middleDd: "yes" }, "middle");
  assert.equal(z.dd.n, 2); assert.ok(z.dd.concentric);
  assert.deepEqual(z.dd.bits.map(b => [b.to, b.dia, b.cy]), [[0.5, 0.75, 0], [1.5, 0.75, 0]]);
  // 3 bits, each 1/32 smaller, own depths; lower edge (下端, -y) stays put
  const s = MS.holeSizing({ ...base, middleDd: "yes", middleDdCount: 3, middleDdAlign: "bottom", middleDd1Depth: 0.5, middleDd2Depth: 1, middleDd2Delta: -1 / 32, middleDd3Delta: -1 / 16 }, "middle");
  assert.deepEqual(s.dd.bits.map(b => b.to), [0.5, 1, 1.5]);
  for (const b of s.dd.bits) near(b.cy - b.dia / 2, -0.375, 1e-12, "lower edge lined up");
  assert.deepEqual(s.sections.map(q => [q.from, q.to, q.shapes.length]), [[0, 0.5, 3], [0.5, 1, 2], [1, 1.5, 1]]);
  near(MS.areaOf(s.sections[2].shapes), Math.PI * (0.75 - 1 / 16) ** 2 / 4, 2e-3, "bottom = smallest bit");
  const c = MS.holeSizing({ ...base, middleDd: "yes", middleDd2Delta: -1 / 16 }, "middle");
  assert.equal(c.dd.bits[1].cy, 0, "concentric");
  // mass: same bits on the same center = one hole; a smaller lower bit removes less
  const { l, frame } = layoutFor();
  const run = m => D.drilledProperties({ layout: l, frame, rgLow: 2.5, differential: 0.04, weightLb: 15, topWeightOz: 2, densityGcc: 1.0,
    grip: MS.gripSpec({ ...MS.DEFAULTS, ...m }, { bowlingStyle: "oneHand" }) }).massAfter;
  near(run({ thumbSolid: "no", thumbDd: "yes" }), run({ thumbSolid: "no" }), 0.01, "concentric same bits = one hole");
  const lighter = run({ thumbSolid: "no" }), stepped = run({ thumbSolid: "no", thumbDd: "yes", thumbDd2Delta: -1 / 8 });
  assert.ok(stepped > lighter + 0.05, `smaller lower bit removes less: ${stepped} vs ${lighter}`);
  // stepped hole volume = sum of the sections (grid vs exact)
  const h = D.computeHoles({ layout: l, grip: MS.gripSpec({ ...MS.DEFAULTS, thumbSolid: "no", thumbDd: "yes", thumbDd2Delta: -1 / 8 }, { bowlingStyle: "oneHand" }), densityGcc: 1 }).find(x => x.name === "thumb");
  const exact = Math.PI / 4 * (1 * 1) + Math.PI / 4 * (0.875 ** 2) * 1.5; // to the center of the opening; the sphere clips a little
  assert.ok(Math.abs(h.props.volume - exact) / exact < 0.03, `${h.props.volume} vs ${exact}`);
});

test("oval thumb: pilot + cut to both ends along the angle (Ebonite chart / Jayhawk), cut depth", () => {
  const z = MS.holeSizing({ ...MS.DEFAULTS, thumbSolid: "no", thumbInner: 1, thumbOval: "yes", thumbOvalMm: 2.286, thumbOvalAngle: 45 }, "thumb");
  near(z.oval.extra, 0.09, 1e-6); near(z.oval.long, 1.09, 1e-6); assert.equal(z.oval.side, "both");
  // each end Z/2 = .045 at 45°: X = Y ≈ .032 (Ebonite chart: Z 45 → X 31.5, Y 31.5)
  near(z.oval.moveX, 0.045 * Math.SQRT1_2, 1e-9); near(z.oval.moveX, z.oval.moveY, 1e-12); assert.equal(z.oval.passes, 2);
  near(MS.areaOf(z.sections[0].shapes, 400), Math.PI / 4 + 0.09, 3e-3, "slot area = pilot + d·Z");
  // chart check: 20° and Z = .120 to one end → X .113, Y .041
  const c = MS.holeSizing({ ...MS.DEFAULTS, thumbOval: "yes", thumbOvalMm: 0.12 * 25.4, thumbOvalAngle: 20, thumbOvalSide: "back" }, "thumb");
  near(c.oval.moveX, 0.113, 1e-3); near(c.oval.moveY, 0.041, 1e-3);
  // cut depth: oval only to 1", round below
  const d = MS.holeSizing({ ...MS.DEFAULTS, thumbSolid: "no", thumbOval: "yes", thumbOvalDepth: 1 }, "thumb");
  assert.deepEqual(d.sections.map(q => [q.from, q.to]), [[0, 1], [1, MS.DEFAULTS.thumbDepth]]);
  assert.ok(d.sections[1].shapes[0].bx === 0, "round below the cut");
  const sp = m => D.gripSpans(sheetHoles({ thumbSolid: "no", thumbOval: "yes", thumbOvalMm: 3, thumbOvalAngle: 60, ...m }).h);
  near(sp({ thumbOvalSide: "back" }).middle.actual, MS.DEFAULTS.middleSpan, 1e-4, "laid out to the sheet span");
  const cc = h => L.vec.norm(L.vec.sub(byName(h, "thumb").center, byName(h, "middle").center)) * R;
  const a = sheetHoles({ thumbSolid: "no" }).h;
  const back = sheetHoles({ thumbSolid: "no", thumbOval: "yes", thumbOvalMm: 3, thumbOvalAngle: 60, thumbOvalSide: "back" }).h;
  const front = sheetHoles({ thumbSolid: "no", thumbOval: "yes", thumbOvalMm: 3, thumbOvalAngle: 60, thumbOvalSide: "front" }).h;
  const both = sheetHoles({ thumbSolid: "no", thumbOval: "yes", thumbOvalMm: 3, thumbOvalAngle: 60 }).h;
  near(cc(back), cc(a), 0.02, "back cut: span edge unchanged");
  assert.ok(cc(front) > cc(both) + 0.02 && cc(both) > cc(a) + 0.02, "front > both > round");
});

test("span mode: edge to grip adds the grip wall and the inner-shape lift", () => {
  const m = { middleGripType: "semi", middleGripOuter: 31 / 32, middleGripInner: 3 / 4 };
  const a = sheetHoles(m).h, b = sheetHoles({ ...m, spanMode: "e2g" }).h;
  const sa = D.gripSpans(a), sb = D.gripSpans(b);
  near(sb.middle.e2g.actual, MS.DEFAULTS.middleSpan, 1e-4, "e2g span = sheet");
  const wall = (31 / 32 - 3 / 4) / 2, lift = MS.gripType("semi").lift;
  // the edge moves by wall + lift on the surface; the span is a straight chord, which
  // grows by cos(half the span angle) of that (≈ 0.88 at a 4" span)
  const chordK = Math.cos(Math.asin(MS.DEFAULTS.middleSpan / (2 * R)));
  near(sb.middle.e2g.actual - sb.middle.e2e.actual, (wall + lift) * chordK, 4e-3, "difference = wall + lift");
  near(sa.middle.e2e.actual, MS.DEFAULTS.middleSpan, 1e-4);
  // per-hole lift overrides the shape's estimate
  const c = D.gripSpans(sheetHoles({ ...m, spanMode: "e2g", middleGripLift: 0 }).h);
  near(c.middle.e2g.actual - c.middle.e2e.actual, wall * chordK, 4e-3, "lift 0");
});

test("marking plan: hole positions from the layout GC, grip-line tilt under offset", () => {
  const { l, h } = sheetHoles({ thumbOffset: 0.25, pinky: "yes" });
  const mp = D.markingPlan(h, l);
  const row = n => mp.rows.find(r => r.name === n);
  near(row("thumb").across, 0, 1e-9, "thumb on the centerline");
  // GC is the midpoint of the grip line: thumb and the middle/ring midpoint equidistant
  near(-row("thumb").along, (row("middle").along + row("ring").along) / 2, 0.01, "GC midway");
  assert.ok(row("middle").across < 0 && row("ring").across > 0, "middle on the non-dominant side");
  assert.ok(Math.abs(mp.tilt) > 1 && mp.gcShift.dist > 0.05, JSON.stringify([mp.tilt, mp.gcShift]));
  const p0 = D.markingPlan(sheetHoles({}).h, l);
  near(p0.tilt, 0, 1e-6, "no offset: no tilt"); near(p0.gcShift.dist, 0, 1e-6);
  assert.ok(mp.pairs.find(p => p.b === "pinky").edges > 0.2, "ring–pinky bridge");
});

test("grip types: five shapes, old names mapped, inner shape on the thumb side", () => {
  assert.deepEqual(MS.GRIP_TYPES.map(t => t.value), ["oval", "semi", "tip", "powerNub", "none"]);
  assert.equal(MS.gripType("powerOval").value, "oval");
  assert.equal(MS.gripType("rubberSheet").value, "none");
  assert.ok(MS.isBare("rubberSheet"));
  const area = pts => Math.abs(pts.reduce((s, p, i) => { const q = pts[(i + 1) % pts.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0)) / 2;
  const d = 0.75, r = d / 2, circle = area(MS.gripProfile("none", d, 1, 720));
  assert.ok(Math.abs(area(MS.gripProfile("oval", d, 1, 720)) - circle) / circle < 0.002, "oval keeps the area of the nominal size");
  for (const t of ["semi", "tip", "powerNub"]) {
    const p = MS.gripProfile(t, d, 1, 720), lift = MS.gripType(t).lift;
    const maxY = Math.max(...p.map(q => q[1]));
    const toward = p.reduce((a, q) => (Math.atan2(q[1], q[0]) + Math.PI / 2) ** 2 < (Math.atan2(a[1], a[0]) + Math.PI / 2) ** 2 ? q : a); // the point straight toward the thumb
    assert.ok(Math.abs(Math.hypot(...toward) - (r - lift)) < 1e-6, `${t}: stands in by its lift on the thumb side`);
    assert.ok(Math.abs(maxY - r) < 1e-6, `${t}: fingertip side untouched`);
  }
});
