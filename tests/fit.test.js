"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const F = require("../js/fit-stats.js");
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b}`);

const cust = (hand, sheets) => ({ handedness: hand, measures: sheets.map((m, i) => ({ id: `m${Math.random()}`, ...m })) });

test("sheetFit: E-G span as measured and the grip angle on a standard ball", () => {
  const a = F.sheetFit({}), b = F.sheetFit({ middleSpan: 4.5 }), p = F.sheetFit({ middlePitchFwd: 0.25 });
  near(a.span, 4, 1e-6, "span");
  assert.ok(b.angle > a.angle + 7, "1/2 in more span opens the angle by several degrees");
  near(p.span, a.span, 1e-9, "pitch keeps the span");
  assert.ok(p.angle > a.angle + 3, "forward pitch opens the angle");
  near(F.sheetFit({ spanMode: "e2e", middleSpan: 4 }).span - 4, 0.09, 0.03, "E-E entry: E-G is longer by about the wall");
});

test("records: only good fits with a grip style; a sheet can be left out", () => {
  const cs = [cust("right", [{ fit: "good", gripStyle: "fingertip", handLengthMm: 180 }, { fit: "long", gripStyle: "fingertip" }, { fit: "good", gripStyle: "" }])];
  assert.equal(F.records(cs).length, 1);
  assert.equal(F.records(cs, cs[0].measures[0].id).length, 0);
});

test("estimate: none → distribution → regression on hand length", () => {
  const mk = (hand, span) => ({ fit: "good", gripStyle: "fingertip", handLengthMm: hand, middleSpan: span });
  let cs = [cust("right", [mk(170, 4), mk(180, 4.25)])];
  assert.equal(F.estimate(F.records(cs), "fingertip", 175).mode, "none");
  cs = [cust("right", [mk(170, 4), mk(180, 4.25), mk(190, 4.5)])];
  const d = F.estimate(F.records(cs), "fingertip", 175);
  assert.equal(d.mode, "dist"); near(d.span.med, 4.25, 1e-6, "median");
  // exact line span = 4 + (hand − 170)/40 → estimate at 185 = 4.375, residual 0, r = 1
  cs = [cust("right", [160, 170, 180, 190, 200].map(h => mk(h, 4 + (h - 170) / 40)))];
  const r = F.estimate(F.records(cs), "fingertip", 185);
  assert.equal(r.mode, "reg"); assert.ok(r.inRange);
  near(r.span.est, 4.375, 1e-6, "estimate"); near(r.span.sd, 0, 1e-6, "sd"); near(r.span.r, 1, 1e-9, "r");
  assert.ok(r.angle.r > 0.99, "angle follows span");
  assert.equal(F.estimate(F.records(cs), "conventional", 185).mode, "none", "other styles are separate");
  assert.equal(F.estimate(F.records(cs), "fingertip", 230).inRange, false);
});

test("fitLine matches a hand computation", () => {
  const l = F.fitLine([1, 2, 3, 4], [2, 4.1, 5.9, 8.2]);
  near(l.b, 2.04, 1e-9, "slope"); near(l.a, -0.05, 1e-9, "intercept");
});

test("thumb pitch chart (Taylor / Jayhawk): 1/8″ span = 1/16″ thumb pitch from each column's zero", () => {
  const p = (s, f) => F.chartThumbPitch(s, f).fwd;
  assert.equal(p(4.25, "135"), 0);
  assert.equal(p(4, "135"), 1 / 8);
  assert.equal(p(4.75, "135"), -1 / 4);
  assert.equal(p(5, "135"), -3 / 8);
  assert.equal(p(4, "90"), 0);
  assert.equal(p(3 + 1 / 4, "135"), 1 / 2);
  assert.equal(p(2, "75"), 15 / 16);
  assert.equal(F.chartThumbPitch(4, "75").fwd, -1 / 16);
  assert.equal(F.chartThumbPitch(7, "135").inChart, false);
  assert.equal(F.chartThumbPitch(4, ""), null);
});

test("the chart rule keeps the span-line-to-thumb angle constant on a standard ball", () => {
  const R = 27 / (2 * Math.PI);
  // half the span's central angle vs the thumb pitch's axis tilt
  const turnSpan = (1 / 8) / R / 2, turnPitch = Math.asin((1 / 16) / R);
  near(turnSpan * 180 / Math.PI, turnPitch * 180 / Math.PI, 0.01, "1/8 span ≈ 1/16 pitch in degrees");
});
