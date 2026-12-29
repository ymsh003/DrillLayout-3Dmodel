/* Trajectory model (ball-motion.js on lane-sim.js): calibration, symmetry, carry-down. */
const test = require("node:test");
const assert = require("node:assert/strict");
const BM = require("../ball-motion.js");

// flat USBC study profile across all boards, as the viewer grid (grid[b-1][ft])
const prof = [[0, 30], [8, 30], [32, 12], [51, 5], [53, 0]];
const uAt = (f) => { if (f >= 53) return 0; for (let i = 0; i < prof.length - 1; i++) if (f <= prof[i + 1][0]) return prof[i][1] + (prof[i + 1][1] - prof[i][1]) * (f - prof[i][0]) / (prof[i + 1][0] - prof[i][0]); return 0; };
const flat = () => Array.from({ length: 39 }, () => Float64Array.from({ length: 60 }, (_, f) => uAt(f + 0.5)));

test("calibration: the USBC Harry-test path (RMS < 1.2 in) and speed loss", () => {
  const h = BM.harryCheck();
  assert.ok(h.rms < 1.2, `RMS ${h.rms}`);
  assert.ok(Math.abs(h.loss60.model - h.loss60.measured) < 0.2, `Δv 13–60 ft ${h.loss60.model}`);
});

test("the viewer grid path gives the same Harry shot as the profile path", () => {
  const h = BM.harryCheck();
  const r = BM.simulate(flat(), { speed: 17, rpm: 375, rotation: 45, tilt: 5, laydown: 14.993 / (BM.BW / BM.IN) + 0.5, angle: -1.465,
    ball: { weightLb: 237.5 / 16, rg: 2.518, diff: 0.047, intDiff: 0.009, pinPap: Math.acos(Math.sqrt((2.565 ** 2 - 2.554 ** 2) / (2.565 ** 2 - 2.518 ** 2))) * BM.RADIUS_IN } }, { path: true, exact: true });
  const last = h.result.samples[h.result.samples.length - 1];
  assert.ok(Math.abs(r.entryBoard - 0.5 - last.board) < 0.3, `grid ${r.entryBoard - 0.5} vs profile ${last.board}`);
});

test("left-handed shot mirrors the right-handed one on a symmetric lane", () => {
  const g = flat(), s = { ...BM.BOWLERS.tweener, laydown: 15, angle: -0.5 };
  const a = BM.simulate(g, s), b = BM.simulate(g, { ...s, left: true });
  assert.ok(Math.abs(a.entryBoard - b.entryBoard) < 0.05 && Math.abs(a.entryAngle - b.entryAngle) < 0.05);
});

test("higher differential → more hook, other things equal", () => {
  const g = flat(), s = { ...BM.BOWLERS.tweener, laydown: 15, angle: -0.5 };
  const lo = BM.simulate(g, { ...s, ball: { diff: 0.01 } }), hi = BM.simulate(g, { ...s, ball: { diff: 0.06 } });
  assert.ok(hi.entryBoard > lo.entryBoard + 1, `${lo.entryBoard} → ${hi.entryBoard}`);
});

test("carry-down: oil leaves the track in front, some lands past the pattern, the rest leaves on the ball", () => {
  const g = flat(), s = { ...BM.BOWLERS.tweener, laydown: 15, angle: -0.5 };
  const w = BM.wear(g, s, 20);
  const sum = (x) => x.reduce((t, r) => t + r.reduce((a, v) => a + v, 0), 0);
  assert.ok(sum(w) < sum(g), "total oil goes down");
  const track = 40 - 15;                         // viewer index of board 15 (RH)
  assert.ok(w[track - 1][5] < g[track - 1][5] - 1, "the track in the heads loses oil");
  assert.equal(w[5][5], g[5][5], "boards the ball never touches keep their oil");
  let past = 0; for (const r of w) for (let f = 54; f < 60; f++) past += r[f];
  assert.ok(past > 0, "oil is carried past the pattern");
  assert.equal(sum(BM.wear(g, s, 0)), sum(g));
});
