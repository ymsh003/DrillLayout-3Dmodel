// Fresh oil from the app's brush model (js/lane-app.js) for a Kegel API pattern: centre/outside by distance and the 22 ft ratio.
// usage: node 01_fresh_profile.js ../data/turnpike_api.json   (LANE_APP=<copy of lane-app.js> to try other constants)
const fs = require("fs"), conv = require("./conv.js");
const { oilGrid } = require("../../軌道シミュレーションによる検証/scripts/app-oil.js");
const p = conv(JSON.parse(fs.readFileSync(process.argv[2])));
if (process.env.NOSCREENS) delete p.screens;
const g = oilGrid(p), avg = (b0, b1, ft) => { let s = 0; for (let b = b0; b <= b1; b++) s += g[b - 1][ft]; return s / (b1 - b0 + 1); };
const C = [18, 22], O = (ft) => (avg(3, 7, ft) + avg(33, 37, ft)) / 2;
console.log(p.name, p.distance, "speeds F:", p.screens.filter((s) => s.dir === "F").map((s) => `${s.d0}-${s.d1}@${s.speed}`).join(" "), " R:", p.screens.filter((s) => s.dir === "R").map((s) => `${s.d1}-${s.d0}@${s.speed}`).join(" "));
let pk = 0, pf = 0; for (let ft = 0; ft < p.distance; ft++) { const v = avg(18, 22, ft); if (v > pk) { pk = v; pf = ft; } }
console.log(`  ratio 22ft (18L-18R : 3-7) ${(avg(18, 22, 22) / O(22)).toFixed(2)}  centre peak ${pf} ft`);
console.log("  ft  all2-38  centre  outside");
for (const ft of [2, 5, 8, 14, 22, 27, 32, 36, 39, p.distance - 2]) console.log("  ", String(ft).padStart(2), avg(2, 38, ft).toFixed(1).padStart(7), avg(18, 22, ft).toFixed(1).padStart(7), O(ft).toFixed(1).padStart(7));
