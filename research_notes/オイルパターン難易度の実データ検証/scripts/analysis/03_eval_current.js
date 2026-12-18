// 03_eval_current.js — 現行評価器 oil-pattern-difficulty.js で各パターンの予測難度を計算。
// 入力: stdin に JSON 配列 [{id, length_ft, volume, ratio}]。出力: stdout に [{id, score, crown, components}]
// crownWidthBoards は 7 を既定。比率が到達不能な場合は 6,5,4,3 と細くしていく（使った値を記録）。taperFt=8。
const api = require('/home/user/DrillLayout-3Dmodel/oil-pattern-difficulty.js');
const rows = JSON.parse(require('fs').readFileSync(0, 'utf8'));
const out = rows.map((r) => {
  for (const cw of [7, 6, 5, 4, 3]) {
    try {
      const p = api.buildPattern({ lengthFt: r.length_ft, volumeMl: r.volume, ratio: Math.max(r.ratio, 1), crownWidthBoards: cw, taperFt: 8 });
      const e = api.evaluateDifficulty(p);
      const comp = {};
      for (const k of Object.keys(e.components)) comp[k] = +e.components[k].contribution.toFixed(2);
      return { id: r.id, score: e.score, crown: cw, measured_ratio: +e.metrics.ratio.toFixed(2), components: comp };
    } catch (err) { /* try narrower crown */ }
  }
  return { id: r.id, score: null, crown: null };
});
process.stdout.write(JSON.stringify(out));
