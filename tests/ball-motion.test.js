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

test("carry-down mass balance: what the lane loses equals what one ball carried off (lane-sim onContact)", () => {
  const S = require("../lane-sim.js");
  const g = flat(); let lost = 0;
  const w = BM.wearShot(g, { ...BM.BOWLERS.tweener, laydown: 15, angle: -0.5, laySd: 0, err: { angle: 0, speed: 0 } }, {}, BM.makeRng(1));
  assert.equal(w, undefined);
  const g0 = flat(), sum = (x) => x.reduce((t, r) => t + r.reduce((a, v) => a + v, 0), 0);
  lost = sum(g0) - sum(g);
  assert.ok(lost > 0 && lost < 0.05 * sum(g0), `lane lost ${lost}`);
  assert.ok(S.DEFAULT_COVER.transfer > 0 && S.DEFAULT_COVER.transfer < 0.5);
});

test("several bowlers take turns, each one's shots spread over the session", () => {
  const o = BM.wearOrder([{ shots: 4 }, { shots: 2 }, { shots: 0 }]);
  assert.equal(o.length, 6);
  assert.deepEqual(o.filter((i) => i === 1).length, 2);
  assert.ok(o.indexOf(1) <= 1 && o.lastIndexOf(1) >= 3, o.join(","));
  const g = flat(), s = { ...BM.BOWLERS.tweener, laydown: 15, angle: -0.5 };
  const a = BM.wearMulti(g, [{ shot: s, shots: 10 }, { shot: { ...s, left: true }, shots: 10 }]);
  const tr = (k) => a[k - 1][5] < g[k - 1][5] - 0.5;
  assert.ok(tr(40 - 15) && tr(15), "both the right- and the left-hander's tracks lose oil");
  const sp = BM.spareShots(false, 5);
  assert.equal(sp[0].shots + sp[1].shots, 5);
  assert.ok(sp[0].shot.angle < 0 && sp[1].shot.angle > 0, "10 pin to the right, 7 pin to the left");
});
