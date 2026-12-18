const test = require("node:test");
const assert = require("node:assert/strict");
const O = require("../oil-pattern-difficulty.js");

const base = { lengthFt: 41, volumeMl: 25, ratio: 2.5, crownWidthBoards: 7, taperFt: 8 };

test("buildPattern hits the requested volume and ratio", () => {
  const p = O.buildPattern(base);
  const m = O.measure(p);
  assert.ok(Math.abs(m.volumeMl - 25) < 1e-9);
  assert.ok(Math.abs(m.ratio - 2.5) < 1e-6);
  assert.equal(m.measuredLengthFt, 41);
});

test("lower ratio means harder", () => {
  const scores = [10, 5, 3, 2, 1].map(
    (ratio) => O.evaluateDifficulty(O.buildPattern({ ...base, ratio })).score
  );
  for (let i = 1; i < scores.length; i += 1) assert.ok(scores[i] > scores[i - 1], scores.join(","));
});

test("length: extremes are harder than the sweet spot", () => {
  const at = (lengthFt) => O.evaluateDifficulty(O.buildPattern({ ...base, lengthFt })).components.length.score;
  assert.equal(at(40), 0);
  assert.ok(at(34) > at(37));
  assert.ok(at(49) > at(45));
});

test("low volume is harder", () => {
  const at = (volumeMl) => O.evaluateDifficulty(O.buildPattern({ ...base, volumeMl })).score;
  assert.ok(at(18) > at(25));
});

test("sample ordering: house < sport medium < flat", () => {
  const s = O.SAMPLE_PATTERN_OPTIONS.map((o) => O.evaluateDifficulty(O.buildPattern(o)).score);
  assert.ok(s[0] < s[1] && s[1] < s[4]);
  assert.equal(O.evaluateDifficulty(O.buildPattern(O.SAMPLE_PATTERN_OPTIONS[0])).category.key, "recreation");
});

test("symmetric pattern scores the same for both hands; offset crown does not", () => {
  const sym = O.evaluateBothHands(O.buildPattern(base));
  assert.ok(Math.abs(sym.right.score - sym.left.score) < 1e-9);
  // クラウンを右投げ側に寄せると、右投げのプレーゾーンの勾配が増えて易しくなる
  const shifted = O.evaluateBothHands(O.buildPattern({ ...base, offsetBoards: -4 }));
  assert.ok(shifted.right.score < shifted.left.score);
});

test("score is within 0-100 and contributions add up", () => {
  const r = O.evaluateDifficulty(O.buildPattern(base));
  const sum = Object.values(r.components).reduce((a, c) => a + c.contribution, 0);
  assert.ok(r.score >= 0 && r.score <= 100);
  assert.ok(Math.abs(sum - r.score) < 0.051);
});

test("custom weights are normalized", () => {
  const w = O.normalizeWeights({ ratio: 2, forgiveness: 0, uniformity: 0, length: 0, volume: 0 });
  assert.equal(w.ratio, 1);
});

test("fitWeights recovers known weights from synthetic labels", () => {
  const truth = { ratio: 0.5, forgiveness: 0.1, uniformity: 0.1, length: 0.2, volume: 0.1 };
  const samples = [];
  for (const ratio of [1, 1.5, 2.5, 4, 8]) {
    for (const lengthFt of [33, 38, 41, 45, 49]) {
      for (const volumeMl of [18, 24, 30]) {
        const pattern = O.buildPattern({ ratio, lengthFt, volumeMl, crownWidthBoards: 3 + ratio, taperFt: 6 });
        const target = O.evaluateDifficulty(pattern, { weights: truth }).score;
        samples.push({ pattern, target });
      }
    }
  }
  const { weights, rmse } = O.fitWeights(samples, { iterations: 20000 });
  assert.ok(rmse < 0.5, `rmse=${rmse}`);
  for (const k of Object.keys(truth)) assert.ok(Math.abs(weights[k] - truth[k]) < 0.05, `${k}: ${weights[k]}`);
});

test("rejects malformed grids", () => {
  assert.throws(() => O.evaluateDifficulty({ grid: [[1, 2, 3]] }), TypeError);
});
