"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const L = require("../layout.js");
const { normalize, dot, length, cross } = L.vec;

const BASE = {
  coreType: "morph",
  eccX: 0.42,
  eccY: 0.18,
  coreMass: 24,
  handedness: "right",
  drillAngleDeg: 45,
  pinPapInches: 4.5,
  valAngleDeg: 45,
  papHorizontalInches: 5,
  papVerticalInches: 1
};

function layout(overrides) {
  return L.calculateFullLayout({ ...BASE, ...overrides });
}

function close(actual, expected, tol, msg) {
  assert.ok(Math.abs(actual - expected) <= tol, `${msg || ""} expected ${expected}, got ${actual}`);
}

function isFinitePoint(p) {
  return p.every(Number.isFinite);
}

/** Signed angle (rad) from u to v around axis n. */
function signedAngle(u, v, n) {
  return Math.atan2(dot(cross(u, v), normalize(n)), dot(u, v));
}

test("all layout points lie on the ball surface", () => {
  for (const coreType of ["morph", "round"]) {
    for (const handedness of ["right", "left"]) {
      const r = layout({ coreType, handedness });
      for (const key of ["pin", "cg", "layoutMb", "pap", "gcDown", "gripCenter", "drillEnd"]) {
        close(length(r[key]), L.R, 1e-9, `${coreType}/${handedness} ${key}`);
      }
    }
  }
});

test("PIN-PAP distance equals the input arc length", () => {
  for (const d of [0, 1, 3.25, 4.5, 6.5]) {
    close(layout({ pinPapInches: d }).pinPapDistance, d, 1e-9, `PIN-PAP ${d}`);
  }
});

test("right-handed 45 x 4 1/2 x 45, PAP 5 -> x 1 up: PIN-GC is about 3.40 in (regression)", () => {
  close(layout({}).pinGcDistance, 3.399, 0.002);
});

test("left-handed layout mirrors the right-handed layout (same distances)", () => {
  const cases = [
    {},
    { drillAngleDeg: 30, pinPapInches: 5.5, valAngleDeg: 60 },
    { drillAngleDeg: -20, pinPapInches: 2, valAngleDeg: -35, papHorizontalInches: 4.25, papVerticalInches: -0.5 },
    { coreType: "round", drillAngleDeg: 80, pinPapInches: 3.75, valAngleDeg: 20 }
  ];
  for (const c of cases) {
    const right = layout({ ...c, handedness: "right" });
    const left = layout({ ...c, handedness: "left" });
    close(left.pinGcDistance, right.pinGcDistance, 1e-9, `PIN-GC ${JSON.stringify(c)}`);
    close(left.papGcDistance, right.papGcDistance, 1e-9, `PAP-GC ${JSON.stringify(c)}`);
    close(L.surfaceDistance(left.gripCenter, left.layoutMb), L.surfaceDistance(right.gripCenter, right.layoutMb), 1e-9, `MB-GC ${JSON.stringify(c)}`);
  }
});

test("GC is on the non-handed side of the VAL axis", () => {
  // Viewed from outside, right-hand frame: right = up x outward.
  for (const handedness of ["right", "left"]) {
    const r = layout({ handedness });
    const up = r.valTangent;
    const right = cross(up, normalize(r.pap));
    const towardGc = L.tangentToward(r.gcDown, r.gripCenter);
    const side = Math.sign(dot(towardGc, right));
    assert.equal(side, handedness === "right" ? -1 : 1, `${handedness}: GC side`);
  }
});

test("drill angle and VAL angle rotate as documented and mirror with handedness", () => {
  for (const handedness of ["right", "left"]) {
    const s = handedness === "right" ? 1 : -1;
    const r = layout({ handedness, drillAngleDeg: 40, valAngleDeg: 25 });
    // Drill: PIN->MB rotated CCW (viewed from outside) by +angle for right-handers.
    close(signedAngle(r.drillBase, r.drillTangent, r.pin), s * 40 * Math.PI / 180, 1e-9, `${handedness} drill`);
    // VAL: PAP->PIN rotated CW (viewed from outside) by +angle for right-handers.
    close(signedAngle(r.valBase, r.valTangent, r.pap), -s * 25 * Math.PI / 180, 1e-9, `${handedness} VAL`);
  }
});

test("VAL base points from PAP back toward PIN", () => {
  const r = layout({ pinPapInches: 3 });
  const towardPin = L.tangentToward(r.pap, r.pin);
  close(dot(r.valBase, towardPin), 1, 1e-9);
});

test("PIN-PAP = 0 keeps the VAL direction defined and GC continuous", () => {
  for (const handedness of ["right", "left"]) {
    const zero = layout({ handedness, pinPapInches: 0 });
    const tiny = layout({ handedness, pinPapInches: 1 / 16 });
    assert.ok(isFinitePoint(zero.gripCenter), "GC is finite");
    close(length(zero.valTangent), 1, 1e-9, "VAL tangent is a unit vector");
    // GC moves by at most roughly the PAP step when PIN-PAP goes 0 -> 1/16 in.
    assert.ok(L.surfaceDistance(zero.gripCenter, tiny.gripCenter) < 0.2, `${handedness}: GC jumped`);
    // With PAP on the PIN, PAP-GC is the 5 x 1 offset on the sphere (~5.05 in), not 5 in.
    close(zero.papGcDistance, zero.pinGcDistance, 1e-9);
    assert.ok(zero.papGcDistance > 5.01, "vertical offset is applied");
  }
});

test("formatInches rounds to 1/16 in mixed fractions", () => {
  assert.equal(L.formatInches(4.5), "4 1/2 in");
  assert.equal(L.formatInches(6.5), "6 1/2 in");
  assert.equal(L.formatInches(2.8125), "2 13/16 in");
  assert.equal(L.formatInches(-0.01), "0 in");
  assert.equal(L.formatDirectionalInches(-1.25, "↑", "↓"), "1 1/4 ↓");
});

// ---------- measured ball specs ----------

const MEASURED = { specMode: "measured", measuredPinCg: 2.5, measuredPinMb: 5.5, measuredCgMb: 3.5, measuredCgSide: "right" };

test("measured asymmetric: CG/MB land at the entered distances", () => {
  const r = layout(MEASURED);
  close(r.pinCgDistance, 2.5, 1e-9, "PIN-CG");
  close(r.pinMbDistance, 5.5, 1e-9, "PIN-MB");
  close(L.surfaceDistance(r.cg, r.mb), 3.5, 1e-9, "CG-MB");
  assert.ok(r.measuredCgMbAngle.ok);
});

test("measured asymmetric: left/right CG side are mirror images about PIN-MB", () => {
  const right = layout(MEASURED);
  const left = layout({ ...MEASURED, measuredCgSide: "left" });
  const n = normalize(cross(right.pin, right.mb));
  close(dot(normalize(right.cg), n), -dot(normalize(left.cg), n), 1e-9);
  assert.ok(dot(normalize(right.cg), n) < 0, "right side is clockwise from PIN->MB seen from outside");
});

test("measured pin-in: PIN-CG 0 and 0.75 stay finite (symmetric and asymmetric)", () => {
  for (const coreType of ["round", "morph"]) {
    for (const pinCg of [0, 0.75]) {
      const r = layout({ ...MEASURED, coreType, measuredPinCg: pinCg, measuredCgMb: 5.5 - pinCg });
      close(r.pinCgDistance, pinCg, 1e-9, `${coreType} PIN-CG`);
      assert.ok(isFinitePoint(r.layoutMb) && isFinitePoint(r.gripCenter), `${coreType} ${pinCg}`);
    }
  }
});

test("measured symmetric: vMB stays 6.5 in from PIN on the CG side", () => {
  const r = layout({ ...MEASURED, coreType: "round", measuredPinCg: 3 });
  close(L.surfaceDistance(r.pin, r.virtualMb), 6.5, 1e-9);
  close(L.surfaceDistance(r.cg, r.virtualMb), 3.5, 1e-9);
});

test("measured: impossible triangle is flagged", () => {
  const r = layout({ ...MEASURED, measuredPinCg: 0.75, measuredCgMb: 9 });
  assert.equal(r.measuredCgMbAngle.ok, false);
  assert.ok(isFinitePoint(r.cg));
});

test("pin buffer equals the PIN distance to the VAL great circle", () => {
  const r = layout({});
  const viaAngle = L.R * (Math.PI / 2 - Math.acos(Math.abs(dot(normalize(r.pin), normalize(r.valAxis.normal)))));
  close(r.pinBufferDistance, viaAngle, 1e-9);
  assert.ok(r.pinBufferDistance > 0 && r.pinBufferDistance < 6.7);
});
