// usage: node 02_carrydown_ebt.js [../data/turnpike_api.json] [shots per bowler=45]   (CAP=, ABS= override the cover film of the reactive balls)
// Turnpike (Kegel, 41 ft) fresh vs after a block like the EBT Masters tape (Kegel "Breakdown and Carrydown – by the numbers")
const fs = require("fs");
const R = require("path").resolve(__dirname, "../../..") + "/";
const { oilGrid } = require(R + "research_notes/軌道シミュレーションによる検証/scripts/app-oil.js");
const BM = require(R + "ball-motion.js");
const p = require("./conv.js")(JSON.parse(fs.readFileSync(process.argv[2] || __dirname + "/../data/turnpike_api.json")));
const fresh = oilGrid(p);
const toSim = (g) => g.map((r) => Float64Array.from(r));
const ball = { rg: 2.5, diff: 0.045, pinPap: 4.5 };
const T = BM.BOWLERS, list = [];
const shotsEach = Number(process.argv[3] || 45);    // 12 games per lane ≈ 4 bowlers × 3 games? (6 games × 4 per pair = 12 per lane) → ~15 shots/game
const add = (t, left, lay) => {
  const ob = { ...T[t], left, ball };
  let aim = null, L = lay;
  for (const dl of [0, 3, -3, 6, -6, 9]) { aim = BM.aimAt(toSim(fresh), { ...ob, laydown: lay + dl }, { angleMax: 7 }); if (aim) { L = lay + dl; break; } }
  if (!aim) { console.log("no aim", t, left); return; }
  list.push({ shot: { ...ob, laydown: L, angle: aim.a }, shots: shotsEach });
  if (!process.env.Q) console.log(t, left ? "L" : "R", "laydown", L, "angle", aim.a.toFixed(2), "bp", aim.r.breakpoint.board.toFixed(1), "@", aim.r.breakpoint.ft.toFixed(1));
};
add("tweener", false, 18); add("cranker", false, 24); add("stroker", false, 12); add("tweener", false, 20);
for (const x of BM.spareShots(false, Math.round(shotsEach * 0.6))) list.push(x);
const t0 = Date.now();
const CAP = Number(process.env.CAP || Infinity), ABS = Number(process.env.ABS || 0);
if (process.env.CAP) for (const x of list) x.shot.cover = x.shot.ball && x.shot.ball.diff < 0.01 ? { cap: CAP, absorb: 0 } : { cap: CAP, absorb: ABS };
const worn = BM.wearMulti(toSim(fresh), list, { seed: 7 });
const n = list.reduce((a, b) => a + b.shots, 0);
console.log("shots", n, "time", ((Date.now() - t0) / 1000).toFixed(1), "s");
const avg = (g, b0, b1, ft) => { let s = 0; for (let b = b0; b <= b1; b++) s += g[b - 1][ft]; return s / (b1 - b0 + 1); };
console.log("ft  | all 2-38 fresh→after (%) | RH boards 6-14 | center 18-22");
for (const ft of [4, 8, 14, 22, 27, 32, 36, 39, 41, 43, 45, 48])
  console.log(String(ft).padStart(2), [[2, 38], [26, 34], [18, 22]].map(([a, b]) => { const f = avg(fresh, a, b, ft), w = avg(worn, a, b, ft); return `| ${f.toFixed(1).padStart(5)} → ${w.toFixed(1).padStart(5)} (${f > 0.05 ? ((w / f - 1) * 100).toFixed(0).padStart(4) + "%" : "  –  "})`; }).join(" "));
// boards minimum after / fresh at each distance (most depleted board)
for (const ft of [8, 22, 32, 39]) { let m = 9, mb = 0; for (let b = 2; b <= 38; b++) { const f = fresh[b - 1][ft]; if (f > 1) { const r = worn[b - 1][ft] / f; if (r < m) { m = r; mb = b; } } } console.log(`most depleted at ${ft} ft: board ${40 - mb} (RH) ${(m * 100).toFixed(0)}% left`); }
// carry-down past the pattern: max over boards and which board
for (const ft of [41, 42, 43, 44, 45, 46, 48, 50, 53]) { let m = 0, mb = 0; for (let b = 1; b <= 39; b++) if (worn[b - 1][ft] > m) { m = worn[b - 1][ft]; mb = b; } console.log(`past the pattern ${ft} ft: max ${m.toFixed(1)} u on board ${40 - mb} (RH)`); }
