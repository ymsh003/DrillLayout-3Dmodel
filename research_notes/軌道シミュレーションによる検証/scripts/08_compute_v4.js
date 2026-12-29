// v4: v3 + the brush model follows the machine's travel speed (Kegel screens incl. buff-only ones), and the ball's oil film
// takes up at most 20 units on a dry surface and soaks in at 1/s (kappa 0.2). Same outputs as v3.
// usage: node 08_compute_v4.js <part> <parts>   → out/sim_v4.part<k>.json
const fs = require("fs"), zlib = require("zlib");
const BM = require("../../../ball-motion.js");
// split check: COVER='{"cap":null,"absorb":0,"kappa":0.1}' runs v4's oil with v3's ball film (null = no cap)
if (process.env.COVER) { const c = JSON.parse(process.env.COVER); if (c.cap === null) c.cap = Infinity; Object.assign(require("../../../lane-sim.js").DEFAULT_COVER, c); }

const { oilGrid } = require("./app-oil.js");
const SRC = __dirname + "/../../オイル分布と選手単位の難易度分析/data/";
const grids = JSON.parse(zlib.gunzipSync(fs.readFileSync(SRC + "pattern_grids.json.gz"))).grids;
const screens = JSON.parse(fs.readFileSync(SRC + "kegel_screens.json"));            // tools/fetch-kegel-screens.py
const [part, parts] = [+(process.argv[2] || 0), +(process.argv[3] || 1)];
const ids = Object.keys(grids).filter((_, i) => i % parts === part);
const BWFT = BM.BW / BM.FT, tgt = (lay, a) => lay + Math.tan(a * Math.PI / 180) * 15 / BWFT;
const out = [], t0 = Date.now();
for (const [n, id] of ids.entries()) {
  const g0 = grids[id];
  const p = { distance: g0.distance, reverseBrushDrop: g0.rbd ?? g0.distance, machine: /brunswick/i.test(g0.source_type || "") ? "brunswick" : "kegel",
    loads: g0.loads.map((l) => ({ dir: l.dir, b0: l.b0, b1: l.b1, loads: l.loads, ul: l.ul, d0: l.d0, d1: l.d1, speed: l.speed ?? null })),
    ...(screens[id] ? { screens: screens[id].map(([dir, d0, d1, speed]) => ({ dir, d0, d1, speed })) } : {}) };
  const grid = oilGrid(p);
  const R = BM.patternPlayability(grid), L = BM.patternPlayability(grid, { left: true });
  const rec = { pattern_id: id, name: g0.name, distance: p.distance, machine: p.machine, P_R: R.P, W_R: R.W, P_L: L.P, W_L: L.W };
  for (const t of ["stroker", "tweener", "cranker"]) {
    const b = R.per[t].best;
    Object.assign(rec, { [`P_${t}`]: b.p, [`lay_${t}`]: b.laydown, [`tgt_${t}`]: b.angle == null ? null : tgt(b.laydown, b.angle),
      [`bp_${t}`]: b.breakpoint ? b.breakpoint.board : null, [`bpft_${t}`]: b.breakpoint ? b.breakpoint.ft : null, [`entry_${t}`]: b.entryAngle ?? null });
  }
  out.push(rec);
  console.error(`[${part}] ${n + 1}/${ids.length} ${((Date.now() - t0) / 1000).toFixed(0)}s ${g0.name} P_R=${R.P.toFixed(3)}`);
}
fs.writeFileSync(__dirname + `/../out/${process.env.SIM_TAG || "sim_v4"}.part${part}.json`, JSON.stringify(out));
