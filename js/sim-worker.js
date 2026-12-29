/*
 * Trajectory work off the main thread, so taps and scrolling stay responsive while lines and carry-down are computed
 * (a phone-class CPU blocked the page for up to 3.7 s at a time). Same code as on the main thread: lane-sim.js and
 * ball-motion.js. Messages: { id, fn, args } → { id, ok, value } or { id, ok: false, error }; long jobs also send
 * { id, progress }.
 */
/* global importScripts, BallMotion */
importScripts("../lane-sim.js", "../ball-motion.js");
const BM = self.BallMotion;

const JOBS = {
  bestLines: (grid, b, opt) => BM.bestLines(grid, b, opt),
  aimAt: (grid, shot, opt) => BM.aimAt(grid, shot, opt),
  simulate: (grid, shot, opt) => BM.simulate(grid, shot, opt),
  expectedStrike: (grid, shot, err, opt) => BM.expectedStrike(grid, shot, err, opt),
  /** The shot, its spread and the expected strike rate in one round trip. */
  shotSet: (grid, shot, opt, err, fresh) => {
    const angle = shot.angle;
    return {
      fan: [-2, -1, 1, 2].map((k) => BM.simulate(grid, { ...shot, angle: angle + k * err.angle }, opt)),
      exp: BM.expectedStrike(grid, shot, err, { friction: opt.friction }),
      freshShot: fresh ? BM.simulate(fresh, shot, opt) : null
    };
  },
  /** All shots of a session in order on one lane (the lane changes shot by shot, so this stays sequential). */
  wearAll: (grid, list, order, opt, seed, id) => {
    const g = grid.map((r) => Float64Array.from(r)), rng = BM.makeRng(seed);
    for (let n = 0; n < order.length; n++) {
      if (n % 3 === 0) self.postMessage({ id, progress: [n, order.length] });
      BM.wearShot(g, list[order[n]].shot, opt, rng);
    }
    return g;
  }
};

self.onmessage = (e) => {
  const { id, fn, args } = e.data;
  try {
    const value = fn === "wearAll" ? JOBS.wearAll(...args, id) : JOBS[fn](...args);
    self.postMessage({ id, ok: true, value });
  } catch (err) {
    self.postMessage({ id, ok: false, error: String(err && err.message || err) });
  }
};
