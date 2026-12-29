// Shape of the fresh oil over the 119 Kegel patterns of the library: centre peak, front/back third, end taper, 22 ft ratio.
// usage: node 03_library_shape.js   (LANE_APP=<copy of lane-app.js with speed: false> for the old model)
const path = require("path").resolve(__dirname, "../../..") + "/";
global.window = {}; require(path + "kegel-patterns.js");
const { oilGrid } = require(path + "research_notes/軌道シミュレーションによる検証/scripts/app-oil.js");
const P = window.KEGEL_PATTERNS.map((p) => ({ name: p.name, distance: p.distance, reverseBrushDrop: p.reverseBrushDrop, kegel: /^kegel:/.test(p.id),
  loads: p.loads.map(([dir, b0, b1, loads, ul, d0, d1, speed]) => ({ dir, b0, b1, loads, ul, d0, d1, speed })),
  ...(p.screens ? { screens: p.screens.map(([dir, d0, d1, speed]) => ({ dir, d0, d1, speed })) } : {}) }));
const rows = [];
for (const p of P) {
  const g = oilGrid(p), c = (ft) => [18, 19, 20, 21, 22].reduce((a, b) => a + g[b - 1][ft], 0) / 5, o = (ft) => [3, 4, 5, 6, 7, 33, 34, 35, 36, 37].reduce((a, b) => a + g[b - 1][ft], 0) / 10;
  let pk = 0, pf = 0; for (let ft = 0; ft < p.distance; ft++) if (c(ft) > pk) { pk = c(ft); pf = ft; }
  const D = p.distance, th = Math.floor(D / 3), avg = (a, b) => { let s = 0; for (let f = a; f < b; f++) for (let k = 1; k <= 39; k++) s += g[k - 1][f]; return s; };
  rows.push({ n: p.name, k: p.kegel, pf, fb: avg(0, th) / avg(D - th, D), end: c(D - 2) / c(Math.round(D * 0.6)), r22: c(22) / o(22) });
}
const q = (a, f) => { const v = a.map(f).sort((x, y) => x - y); return [0.1, 0.5, 0.9].map((t) => v[Math.floor(t * (v.length - 1))].toFixed(2)).join(" / "); };
const K = rows.filter((r) => r.k);
console.log(process.env.TAG || "", "Kegel patterns", K.length, "| centre peak ft p10/50/90:", q(K, (r) => r.pf), "| peak > 12 ft:", K.filter((r) => r.pf > 12).length,
  "| front/back third:", q(K, (r) => r.fb), "| centre end(D-2)/0.6D:", q(K, (r) => r.end), "| ratio 22ft:", q(K, (r) => r.r22));
if (process.env.LIST) for (const r of K.filter((r) => r.pf > 12)) console.log("  ", r.n, r.pf);
