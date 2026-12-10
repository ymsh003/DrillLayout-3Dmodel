"use strict";
// Oil patterns from Kegel load tables → board × distance grid → lane friction.
const test = require("node:test");
const assert = require("node:assert/strict");
const OP = require("../js/oil-pattern.js");
const LS = require("../js/lane-sim.js");
const E = require("../js/evaluate.js");
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b} (±${tol})`);

// 2018 Team USA Trials Day 2 Men (Kegel Pattern Library): 44 ft, 26.55 mL (forward 23.65, reverse 2.9)
const TRIALS = {
  id: "test", name: "2018 Team USA Trials Day 2 Men", length: 44, volume: 26.55,
  forward: [
    { start: "2L", stop: "2R", loads: 9, mics: 50, from: 0, to: 15.68, total: 16650 },
    { start: "10L", stop: "9R", loads: 2, mics: 50, from: 15.68, to: 19.6, total: 2200 },
    { start: "11L", stop: "10R", loads: 1, mics: 50, from: 19.6, to: 21.56, total: 1000 },
    { start: "13L", stop: "12R", loads: 2, mics: 50, from: 21.56, to: 26.6, total: 1600 },
    { start: "15L", stop: "14R", loads: 2, mics: 50, from: 26.6, to: 31.64, total: 1200 },
    { start: "16L", stop: "15R", loads: 2, mics: 50, from: 31.64, to: 36.68, total: 1000 },
    { start: "2L", stop: "2R", loads: 0, mics: 50, from: 36.68, to: 40, total: 0 },
    { start: "2L", stop: "2R", loads: 0, mics: 50, from: 40, to: 44, total: 0 }
  ],
  reverse: [
    { start: "2L", stop: "2R", loads: 0, mics: 50, from: 34, to: 16, total: 0 },
    { start: "15L", stop: "14R", loads: 1, mics: 50, from: 16, to: 12.92, total: 600 },
    { start: "14L", stop: "13R", loads: 2, mics: 50, from: 12.92, to: 7.88, total: 1400 },
    { start: "12L", stop: "11R", loads: 1, mics: 50, from: 7.88, to: 5.92, total: 900 },
    { start: "2L", stop: "2R", loads: 0, mics: 50, from: 5.92, to: 0, total: 0 }
  ]
};

test("boards: 2L = 2, 2R = 38 (counted from the left, 39 boards)", () => {
  assert.equal(OP.boardOf("2L"), 2); assert.equal(OP.boardOf("2R"), 38); assert.equal(OP.boardOf("20"), 20);
  assert.equal(OP.boardOf("10L"), 10); assert.equal(OP.boardOf("9R"), 31);
});

test("load table totals match the Kegel sheet (T.OIL = loads × µL × boards, forward 23.65 / reverse 2.9 mL)", () => {
  for (const r of [...TRIALS.forward, ...TRIALS.reverse])
    near(r.loads * r.mics * (Math.abs(OP.boardOf(r.stop) - OP.boardOf(r.start)) + 1), r.total, 1e-9, `${r.start}-${r.stop}`);
  const t = OP.totals(TRIALS);
  near(t.forward, 23.65, 1e-9, "forward mL"); near(t.reverse, 2.9, 1e-9, "reverse mL"); near(t.volume, 26.55, 1e-9, "volume");
});

test("grid keeps the oil (raw grid integrates to the pattern volume) and puts it where the loads go", () => {
  const g = OP.gridOf(TRIALS, { smooth: false, carry: 0 }); // loads only (no brush carry)
  let sum = 0; for (const v of g.ul) sum += v * g.dx;
  near(sum / 1000, 26.55, 1e-6, "∫ µL/board/ft dx summed over boards = mL");
  const s = OP.gridOf(TRIALS); // smoothed: still conserves
  let ss = 0; for (const v of s.ul) ss += v * s.dx;
  near(ss / 1000, 26.55, 0.3, "smoothing keeps the volume (edge loss only)");
  // board 1 (outside 2L) is dry, center gets the long loads; dry past 36.68 ft
  assert.ok(OP.sample(g, 10, 0.5) === 0);
  assert.ok(OP.sample(g, 30, 20) > 0 && OP.sample(g, 30, 8) === 0, "at 30 ft only 15L–14R is oiled");
  // with the brush carry: same volume, and the oil now reaches the pattern distance
  const c = OP.gridOf(TRIALS, { smooth: false });
  let sc = 0; for (const v of c.ul) sc += v * c.dx;
  near(sc / 1000, 26.55, 1e-6, "carry keeps the volume");
  assert.ok(OP.sample(c, TRIALS.length - 1, 20) > 0, "oil reaches the pattern distance");
  assert.ok(OP.sample(c, 30, 20) > 2 * OP.sample(c, 30, 8), "center still oilier than outside (sport ratio)");
  assert.equal(OP.sample(g, 38, 20), 0);
  near(g.ul[Math.floor(5 / g.dx) * 39 + 19], 9 * 50 / 15.68, 1e-9, "front: 9 loads × 50 µL over 15.68 ft");
});

test("lane friction follows the grid: wet center, dry outside, symmetric in the lane frame", () => {
  const g = OP.gridOf(TRIALS);
  const pat = { ...LS.DEFAULT_PATTERN, length: g.length, grid: g };
  const yOf = boardFromLeft => LS.LANE.width - boardFromLeft * LS.BOARD; // y from the right gutter
  assert.ok(LS.frictionAt(30, yOf(20), pat) < 0.05, "center at 30 ft is oily");
  assert.ok(LS.frictionAt(30, yOf(5), pat) > 3 * LS.frictionAt(30, yOf(20), pat), "board 5 at 30 ft is much drier than the center");
  near(LS.frictionAt(50, yOf(20), pat), pat.muDry, 1e-9, "past the pattern = dry");
});

test("a library pattern drives the simulation through evaluate (oilPattern id)", () => {
  const lib = OP.library();
  if (!lib.length) return; // data file not built
  const p = lib.find(x => x.length >= 40) || lib[0];
  const pat = E.patternOf({ ...E.DEFAULTS, oilPattern: p.id });
  assert.ok(pat.grid && pat.length === OP.gridFor(p.id).length);
  // no pattern named → the built-in default (a real Kegel house pattern), never a made-up one
  const def = E.patternOf({ ...E.DEFAULTS, oilPattern: "" });
  assert.equal(def.id, OP.DEFAULT_ID);
  assert.ok(def.grid && def.length === 43);
  // every bundled pattern parses: volume from the loads matches the sheet
  for (const q of lib) near(OP.totals(q).volume, q.volume, 0.06, q.name); // T.OIL rows add up to the sheet volume
});

test("strike line: reaches the pocket and leaves the oil nearest the Rule of 31 exit board", () => {
  const st = { ...E.DEFAULTS };
  const { best, rows, pocket, exitTarget, exitFt } = E.strikeLine(st);
  assert.ok(best, "a line exists on the default house pattern");
  assert.equal(exitFt, 43); assert.equal(exitTarget, 12); // 43 ft pattern − 31
  near(best.pins, pocket, 0.3, "ball arrives at the 17.5 board");
  // no other release board scanned leaves the pattern closer to the target exit board
  const gap = Math.abs(best.exit - exitTarget);
  for (const r of rows) assert.ok(gap <= Math.abs(r.exit - exitTarget) + 0.3, `release ${r.release}: exit ${r.exit.toFixed(2)} vs ${best.exit.toFixed(2)}`);
  for (const r of rows) assert.ok(r.bp.board >= 3, "no line that needs the gutter edge");
  // the spat and breakpoint come from the same path
  assert.ok(best.spat > best.bp.board && best.bp.x > 15 && best.bp.x < 60);
  // pure rolling at the pins: rpm = v / circumference (the rev rise in the dry backend is the ball rolling, not extra spin)
  const base = E.laneInputs(E.core(st)).drilled;
  const r = LS.simulateShot({ ...base, shot: { ...base.shot, releaseBoard: best.release, launchAngle: best.launch } });
  const last = r.events.atPins, s = r.samples.find(q => q.x >= 55);
  const vIn = s.speedMph * 17.6; // in/s
  const roll = (vIn / (2 * Math.PI * 4.25)) * 60;
  assert.ok(Math.abs(s.rpm - roll) / roll < 0.08, `rpm ${s.rpm} ≈ pure-roll rpm ${roll}`);
  assert.ok(last);
});
