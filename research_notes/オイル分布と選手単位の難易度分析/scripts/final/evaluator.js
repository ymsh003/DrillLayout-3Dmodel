// Oil-pattern difficulty evaluator (see ../../final_analysis.md §7). Units: pins/game; negative = harder.
// Evidence base: skill-adjusted (bowler fixed-effect) pattern effects from official scores, 2016-2026.
//  - BETWEEN events (typical operating difficulty incl. venue/lane-surface effects that co-vary with the pattern):
//      ratio term fitted on 68 single-pattern events (PWBA/USBC/JPBA), network fixed effects.
//  - WITHIN an event (same venue, same bowlers): NO distribution feature passed the pre-registered validation;
//      the evaluator therefore returns 0 with SD 4.3 for the relative within-event term.
//  - midPatternOutsideOil: EXPLORATORY only (not pre-registered; failed selection-honest nested CV).
'use strict';

const NB = 39, NF = 60;

// loads: [{dir:'F'|'R', b0, b1, loads, ul, d0, d1}] (boards 1..39 from left, distances in ft; Kegel StartDistance/EndDistance)
function rawGrid(loads) {
  const g = Array.from({ length: NB + 1 }, () => new Float64Array(NF));
  for (const l of loads) {
    const amt = l.loads * l.ul;
    if (l.d1 - l.d0 < 1e-6) {
      const f = Math.min(Math.floor(l.d0), NF - 1);
      for (let b = l.b0; b <= l.b1; b++) g[b][f] += amt;
      continue;
    }
    const dens = amt / (l.d1 - l.d0);
    for (let f = Math.floor(l.d0); f < Math.min(Math.ceil(l.d1), NF); f++) {
      const ov = Math.min(l.d1, f + 1) - Math.max(l.d0, f);
      if (ov > 0) for (let b = l.b0; b <= l.b1; b++) g[b][f] += dens * ov;
    }
  }
  return g;
}

// ASSUMED brush-carry model (lambda = 4 ft, not from any source): forward oil carried down-lane up to Distance,
// reverse oil carried toward the foul line; then 1-2-1 lateral smoothing. Mirrors 05_grid_features.py::buffed.
function brushGrid(loads, distance, lambda = 4.0) {
  const out = Array.from({ length: NB + 1 }, () => new Float64Array(NF));
  for (const dir of ['F', 'R']) {
    const g = rawGrid(loads.filter(l => l.dir === dir));
    for (let b = 1; b <= NB; b++) for (let f = 0; f < NF; f++) {
      const v = g[b][f]; if (v === 0) continue;
      const ts = [];
      if (dir === 'F') for (let t = f; t < Math.min(Math.ceil(distance), NF); t++) ts.push(t);
      else for (let t = f; t >= 0; t--) ts.push(t);
      const w = ts.map(t => Math.exp(-Math.abs(t - f) / lambda)); const s = w.reduce((a, c) => a + c, 0);
      ts.forEach((t, i) => { out[b][t] += v * w[i] / s; });
    }
  }
  const sm = Array.from({ length: NB + 1 }, () => new Float64Array(NF));
  for (let b = 1; b <= NB; b++) for (let f = 0; f < NF; f++) {
    let num = 0, den = 0;
    for (const [x, w] of [[b - 1, 1], [b, 2], [b + 1, 1]]) if (x >= 1 && x <= NB) { num += out[x][f] * w; den += w; }
    sm[b][f] = num / den;
  }
  return sm;
}

// mean uL/board/ft on gutter-side boards 1-7 and 33-39, +-1 ft around 0.5 x Distance (feature bf_out_r0.5)
function midPatternOutsideOil(loads, distance) {
  const g = brushGrid(loads, distance);
  // Python round() (half to even) is used in the fitted feature; mirror it so coefficients apply exactly
  const roundHalfEven = v => { const r = Math.round(v); return (Math.abs(v % 1) === 0.5 && r % 2 !== 0) ? r - 1 : r; };
  const f0 = Math.max(0, Math.min(NF - 2, roundHalfEven(0.5 * distance)));
  const fs = [f0 - 1, f0, f0 + 1].filter(f => f >= 0);
  const mean = (b0, b1) => { let s = 0, n = 0; for (let b = b0; b <= b1; b++) for (const f of fs) { s += g[b][f]; n++; } return s / n; };
  return (mean(1, 7) + mean(33, 39)) / 2;
}

// p: { ratioSheet: Kegel header RATIO (= max(left,right) track-zone ratio), loads?, distance? }
function evaluatePattern(p) {
  const res = {};
  // (1) between-event typical difficulty, relative to an average sport/tour pattern (ln ratio = 0.905, ratio ~2.5)
  const b = 13.9, bLo = 8.4, bHi = 19.3, c = 0.905;
  const x = Math.log(p.ratioSheet) - c;
  res.betweenPins = b * x;
  res.betweenPinsCI = [Math.min(bLo * x, bHi * x), Math.max(bLo * x, bHi * x)]; // slope uncertainty only
  res.betweenPredictionSD = 8.0;     // leave-one-program-out RMSE (pins/game); venue/operation effects dominate
  res.betweenNote = 'venue-confounded association; does NOT transfer to within-event ordering (pair acc 0.53)';
  // (2) within-event relative difficulty: no validated distribution term
  res.withinPins = 0; res.withinSD = 4.3;
  // (3) exploratory mid-pattern outside oil (needs load program)
  if (p.loads && p.distance) {
    const o = midPatternOutsideOil(p.loads, p.distance);
    res.exploratory = { midPatternOutsideOil_ulPerBoardFt: o,
      betweenPins: -0.73 * (o - 4.6), betweenSlopeCI: [-1.00, -0.33],   // trained on single-pattern events
      withinSlope: -0.50, withinSlopeCI: [-0.93, 0.12],                  // within-event, program-cluster bootstrap
      note: 'not pre-registered; failed nested (selection-honest) LOPO CV; needs prospective validation' };
  }
  return res;
}

module.exports = { rawGrid, brushGrid, midPatternOutsideOil, evaluatePattern };
