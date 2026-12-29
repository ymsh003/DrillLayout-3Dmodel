// v2 (lane-sim physics): P*, W and the best line of each type for every pattern; v1 best-line breakpoints for the line-theory check.
// usage: node 04_compute_v2.js <part> <parts>   → out/sim_v2.part<k>.json
const fs = require("fs"), zlib = require("zlib");
const BM = require("../../../ball-motion.js");
const V1 = require("./ball-motion.v1.js");
const { oilGrid } = require("./viewer-oil.js");
const SRC = __dirname + "/../../オイル分布と選手単位の難易度分析/data/";
const grids = JSON.parse(zlib.gunzipSync(fs.readFileSync(SRC + "pattern_grids.json.gz"))).grids;
const [part, parts] = [+(process.argv[2] || 0), +(process.argv[3] || 1)];
const ids = Object.keys(grids).filter((_, i) => i % parts === part);
const BWFT = BM.BW / BM.FT, tgt = (lay, a) => lay + Math.tan(a * Math.PI / 180) * 15 / BWFT;
const out = [], t0 = Date.now();
for (const [n, id] of ids.entries()) {
  const g0 = grids[id];
  const p = { distance: g0.distance, reverseBrushDrop: g0.rbd ?? g0.distance, machine: /brunswick/i.test(g0.source_type || "") ? "brunswick" : "kegel",
    loads: g0.loads.map((l) => ({ dir: l.dir, b0: l.b0, b1: l.b1, loads: l.loads, ul: l.ul, d0: l.d0, d1: l.d1 })) };
  const grid = oilGrid(p);
  const R = BM.patternPlayability(grid), L = BM.patternPlayability(grid, { left: true });
  const rec = { pattern_id: id, name: g0.name, distance: p.distance, machine: p.machine, P_R: R.P, W_R: R.W, P_L: L.P, W_L: L.W };
  for (const t of ["stroker", "tweener", "cranker"]) {
    const b = R.per[t].best;
    Object.assign(rec, { [`P_${t}`]: b.p, [`lay_${t}`]: b.laydown, [`tgt_${t}`]: b.angle == null ? null : tgt(b.laydown, b.angle),
      [`bp_${t}`]: b.breakpoint ? b.breakpoint.board : null, [`bpft_${t}`]: b.breakpoint ? b.breakpoint.ft : null, [`entry_${t}`]: b.entryAngle ?? null });
    // v1: best line of the same type (its own search), simulated for its breakpoint and entry
    const v = V1.bestLines(grid, V1.BOWLERS[t]).best;
    if (v.angle != null) { const s = V1.simulate(grid, { ...V1.BOWLERS[t], laydown: v.laydown, angle: v.angle });
      Object.assign(rec, { [`v1_lay_${t}`]: v.laydown, [`v1_bp_${t}`]: s.breakpoint.board, [`v1_bpft_${t}`]: s.breakpoint.ft, [`v1_entry_${t}`]: s.entryAngle, [`v1_P_${t}`]: v.p }); }
  }
  out.push(rec);
  console.error(`[${part}] ${n + 1}/${ids.length} ${((Date.now() - t0) / 1000).toFixed(0)}s ${g0.name} P_R=${R.P.toFixed(3)}`);
}
fs.writeFileSync(__dirname + `/../out/sim_v2.part${part}.json`, JSON.stringify(out));
