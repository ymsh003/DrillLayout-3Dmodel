// The app's oil grid (js/lane-app.js, Hooper 2023 two-brush model) on the two patterns of the paper:
// Highway to Hell (fit) and Boardwalk (check). Prints board totals, the latitude ratio at 22 ft and where the oil peaks.
// usage: node 01_hooper_check.js
const fs = require("fs"), path = require("path");
const { oilGrid, UL_PER_UNIT } = require("../../軌道シミュレーションによる検証/scripts/app-oil.js");
for (const f of ["highway_to_hell_50ul.json", "boardwalk_50ul.json"]) {
  const d = JSON.parse(fs.readFileSync(path.join(__dirname, "../data", f)));
  const p = { distance: d.Distance, reverseBrushDrop: d.ReverseDropBrushDistance, loads: d.LoadScreens.map((l) => ({ dir: l.Type === "Forward" ? "F" : "R",
    b0: Math.min(l.Start, l.Stop), b1: Math.max(l.Start, l.Stop), loads: l.Loads, ul: l.Microliter, d0: Math.min(l.StartDistance, l.EndDistance), d1: Math.max(l.StartDistance, l.EndDistance) })) };
  const g = oilGrid(p), at = (bs, ft) => bs.reduce((a, b) => a + g[b - 1][ft], 0) / bs.length;
  const want = (b) => p.loads.reduce((a, l) => a + (b >= l.b0 && b <= l.b1 ? l.loads * l.ul : 0), 0);
  const tot = (b) => g[b - 1].reduce((a, x) => a + x, 0) * UL_PER_UNIT;
  const centre = [18, 19, 20, 21, 22], out = [3, 4, 5, 6, 7, 33, 34, 35, 36, 37];
  const peak = (bs) => { let m = 0, fm = 0; for (let ft = 0; ft < 60; ft++) { const v = at(bs, ft); if (v > m) { m = v; fm = ft; } } return `${fm}–${fm + 1} ft (${m.toFixed(1)} u)`; };
  console.log(`${d.Name}  ${d.Distance} ft`);
  console.log(`  board totals µL: 2 = ${tot(2).toFixed(0)}, 20 = ${tot(20).toFixed(0)}   (load table: 2 = ${want(2)}, 20 = ${want(20)}; the app blends neighbouring boards σ 1.5 after the brush model)`);
  console.log(`  latitude 18L–18R : 3–7 at 22 ft = ${(at(centre, 22) / at(out, 22)).toFixed(2)} : 1`);
  console.log(`  peak of the centre (18L–18R): ${peak(centre)},  of the outside (3–7): ${peak(out)}`);
  console.log(`  centre per ft: ${Array.from({ length: d.Distance }, (_, ft) => at(centre, ft).toFixed(0)).join(" ")}`);
}
