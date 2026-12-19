// check JS midPatternOutsideOil against Python 05 output (bf_out_r0.5) for all grids. Usage: node test_evaluator.js <grids.json> <profile.csv>
const fs = require('fs'); const ev = require('./evaluator.js');
const G = JSON.parse(fs.readFileSync(process.argv[2], 'utf8')).grids;
const lines = fs.readFileSync(process.argv[3], 'utf8').trim().split('\n'); const hdr = lines[0].split(',');
const ci = hdr.indexOf('bf_out_r0.5'); let maxd = 0, n = 0;
for (const ln of lines.slice(1)) { const c = ln.split(','); const g = G[c[0]]; if (!g) continue;
  const v = ev.midPatternOutsideOil(g.loads, g.distance); maxd = Math.max(maxd, Math.abs(v - parseFloat(c[ci]))); n++; }
console.log('patterns', n, 'max abs diff JS vs Python', maxd.toExponential(2));
console.log(JSON.stringify(ev.evaluatePattern({ ratioSheet: 2.5 }))); console.log(JSON.stringify(ev.evaluatePattern({ ratioSheet: 1.25 })));
