"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const L = require("../layout.js");
const H = require("../holes.js");
const { dot, normalize } = L.vec;

const BASE = {
  coreType: "morph", eccX: 0.42, eccY: 0.18, coreMass: 24, handedness: "right",
  drillAngleDeg: 45, pinPapInches: 4.5, valAngleDeg: 45, papHorizontalInches: 5, papVerticalInches: 1
};
const GRIP = { spanMiddle: 4.5, spanRing: 4.5, bridge: 0.25, thumbDiameter: 1, fingerDiameter: 27 / 32, pitch: {} };

const holes = (layoutOverrides = {}, gripOverrides = {}) =>
  H.calculateHoleLayout(L.calculateFullLayout({ ...BASE, ...layoutOverrides }), { ...GRIP, ...gripOverrides });

function close(actual, expected, tol, msg) {
  assert.ok(Math.abs(actual - expected) <= tol, `${msg || ""} expected ${expected}, got ${actual}`);
}

test("input span and bridge are reproduced exactly", () => {
  for (const g of [{}, { spanRing: 4.875 }, { spanMiddle: 3.75, bridge: 0.5, thumbDiameter: 1.125 }]) {
    const r = holes({}, g);
    const want = { ...GRIP, ...g };
    close(r.spanMiddle, want.spanMiddle, 1e-4, "middle span");
    close(r.spanRing, want.spanRing, 1e-4, "ring span");
    close(r.bridge, want.bridge, 1e-4, "bridge");
  }
});

test("GC is the bridge center and the thumb is on the vertical axis", () => {
  const r = holes({}, { spanRing: 4.75 });
  close(r.gcToBridgeCenter, 0, 1e-3, "GC to bridge center");
  // thumb lies on the great circle through GC along `up`
  const side = dot(normalize(r.holes.thumb.center), r.frame.hand);
  close(side, 0, 1e-9, "thumb lateral offset");
  assert.ok(dot(normalize(r.holes.thumb.center), r.frame.up) < 0, "thumb is below GC");
});

test("ring finger is on the PAP (handed) side for both hands", () => {
  for (const handedness of ["right", "left"]) {
    const r = holes({ handedness });
    assert.ok(r.papTo.ring < r.papTo.middle, `${handedness}: ring closer to PAP`);
  }
});

test("left-handed hole layout mirrors right-handed distances", () => {
  const r = holes({ handedness: "right" }, { spanRing: 4.75 });
  const l = holes({ handedness: "left" }, { spanRing: 4.75 });
  close(l.thumbDrop, r.thumbDrop, 1e-6);
  for (const k of ["thumb", "middle", "ring"]) close(l.papTo[k], r.papTo[k], 1e-6, k);
  close(l.pinToNearestHoleEdge, r.pinToNearestHoleEdge, 1e-6);
});

test("frame stays defined when PAP horizontal or vertical is 0", () => {
  for (const o of [{ papHorizontalInches: 0 }, { papVerticalInches: 0 }, { papHorizontalInches: 0, papVerticalInches: 0 }]) {
    const r = holes(o);
    assert.ok([r.frame.up, r.frame.hand].flat().every(Number.isFinite));
    close(dot(r.frame.up, r.frame.hand), 0, 1e-9);
    close(r.spanMiddle, GRIP.spanMiddle, 1e-4);
  }
});

test("pitch: zero points at ball center, 1/4 in forward is about 3.4 degrees toward the palm", () => {
  const zero = holes();
  close(dot(zero.holes.thumb.axis, normalize(zero.holes.thumb.center)), -1, 1e-12);
  const p = holes({}, { pitch: { thumbForward: 0.25 } });
  const t = p.holes.thumb;
  const angle = Math.acos(-dot(t.axis, normalize(t.center))) * 180 / Math.PI;
  close(angle, 3.37, 0.01, "pitch angle");
  // forward thumb pitch tilts toward the fingers (up)
  assert.ok(dot(t.axis, p.frame.up) > 0);
  close(H.pitchDegrees(0.25), 3.372, 0.001);
});

test("warns when PIN is within 1 in of a hole", () => {
  assert.deepEqual(holes().warnings, []);
  // Put PAP right under PIN-side so the grip lands on the PIN
  const r = holes({ pinPapInches: 0, papHorizontalInches: 0, papVerticalInches: 0 });
  assert.ok(r.warnings.includes("pinNearHole") || r.warnings.includes("pinInsideHole"));
});
