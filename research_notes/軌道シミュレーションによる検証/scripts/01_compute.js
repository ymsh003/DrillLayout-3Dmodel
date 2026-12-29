// P*, W (right- and left-handed) and the current evaluator score for every pattern in the effects data.
// v1 (pre-registered, §1): uses the isotropic-ball model kept in ball-motion.v1.js.
const fs = require("fs"), zlib = require("zlib");
const BM = require("./ball-motion.v1.js"), OD = require("../../../oil-pattern-difficulty.js");
const { oilGrid, UL_PER_UNIT } = require("./viewer-oil.js");
const SRC = __dirname + "/../../オイル分布と選手単位の難易度分析/data/";
const grids = JSON.parse(zlib.gunzipSync(fs.readFileSync(SRC + "pattern_grids.json.gz"))).grids;
// pattern ids: take every key in grids (all 140 used ones are there)
const ids = Object.keys(grids);
const out = [];
const t0 = Date.now();
for (const [n, id] of ids.entries()) {
  const g0 = grids[id];
  const p = { distance: g0.distance, reverseBrushDrop: g0.rbd ?? g0.distance, machine: /brunswick/i.test(g0.source_type || "") ? "brunswick" : "kegel",
    loads: g0.loads.map((l) => ({ dir: l.dir, b0: l.b0, b1: l.b1, loads: l.loads, ul: l.ul, d0: l.d0, d1: l.d1 })) };
  const grid = oilGrid(p);
  const R = BM.patternPlayability(grid), L = BM.patternPlayability(grid, { left: true });
  // evaluator: rows per ft, board 1 = right gutter, mL per board-ft
  const pat = { name: g0.name, stepFt: 1, grid: Array.from({ length: 60 }, (_, f) => Array.from({ length: 39 }, (_, k) => grid[38 - k][f] * UL_PER_UNIT / 1000)), lengthFt: p.distance };
  const ev = OD.evaluateDifficulty(pat);
  const rec = { pattern_id: id, name: g0.name, machine: p.machine, P_R: R.P, W_R: R.W, P_L: L.P, W_L: L.W, eval_score: ev.score,
    P_stroker: R.per.stroker.best.p, P_tweener: R.per.tweener.best.p, P_cranker: R.per.cranker.best.p,
    lay_stroker: R.per.stroker.best.laydown, lay_tweener: R.per.tweener.best.laydown, lay_cranker: R.per.cranker.best.laydown };
  out.push(rec);
  if (n % 10 === 0) console.error(`${n + 1}/${ids.length} ${((Date.now() - t0) / 1000).toFixed(0)}s ${g0.name} P_R=${R.P.toFixed(3)}`);
}
const keys = Object.keys(out[0]);
fs.writeFileSync(__dirname + "/../out/sim_patterns.csv", keys.join(",") + "\n" + out.map((r) => keys.map((k) => (typeof r[k] === "string" ? `"${r[k].replace(/"/g, '""')}"` : r[k])).join(",")).join("\n") + "\n");
console.error("done", out.length);
