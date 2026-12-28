const BM = require("../../../ball-motion.js"), { oilGrid, ROOT } = require("./viewer-oil.js");
global.window = {}; require(ROOT + "/kegel-patterns.js"); const LIB = window.KEGEL_PATTERNS;
const name = process.argv[2] || "2024 PBA Shark", type = process.argv[3] || "tweener";
const e = LIB.find((x) => x.name === name);
const p = { distance: e.distance, reverseBrushDrop: e.reverseBrushDrop, machine: "kegel", loads: e.loads.map(([dir, b0, b1, loads, ul, d0, d1]) => ({ dir, b0, b1, loads, ul, d0, d1 })) };
const g = oilGrid(p), b = BM.BOWLERS[type];
console.log("units by board (from right) at 10/20/30/40 ft:"); for (const f of [10, 20, 30, 40]) console.log(f, Array.from({ length: 20 }, (_, i) => g[38 - i][f].toFixed(0)).join(" "));
const R = BM.bestLines(g, b);
for (const r of R.rows) {
  if (r.angle == null) { console.log(r.laydown, "-"); continue; }
  const s = BM.simulate(g, { ...b, laydown: r.laydown, angle: r.angle });
  const t = r.laydown + Math.tan(r.angle * Math.PI / 180) * 15 / (BM.BW / BM.FT);
  console.log(`lay ${r.laydown} tgt ${t.toFixed(1)} p ${r.p.toFixed(2)} | bp ${s.breakpoint.board.toFixed(1)}@${s.breakpoint.ft.toFixed(0)} entry ${s.entryBoard.toFixed(1)} ${s.entryAngle.toFixed(1)}° roll ${s.rollFt && s.rollFt.toFixed(0)}`);
}
