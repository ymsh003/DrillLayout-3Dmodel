/*
 * Arsenal chart (ArsenalChart): RG on the x axis, differential (ΔRG) on the y axis,
 * each ball drawn as its picture (BallArt) at its published values for the weight
 * it is (or will be) drilled at.
 *
 *   ArsenalChart.svg(points, { width, height }) → "<svg …>"
 *   points: [{ id, ball, rg, diff, status: owned | planned | candidate, label, photo, drilled, current }]
 *
 * Balls close together are pushed apart just enough to stay visible; a thin line
 * then joins the picture to its exact position (a small dot).
 */
(function (root, factory) {
  const api = factory(root.BallArt || (typeof require === "function" ? require("./ball-art.js") : null));
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.ArsenalChart = api;
})(typeof self !== "undefined" ? self : this, function (BallArt) {
  "use strict";
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const f = v => (Math.round(v * 10) / 10).toString();

  /** Axis range: padded around the data, at least `span` wide, on `step` ticks. */
  function range(vals, { lo, hi, span, step, pad }) {
    let a = Math.min(...vals) - pad, b = Math.max(...vals) + pad;
    if (!vals.length) { a = lo; b = lo + span; }
    if (b - a < span) { const m = (a + b) / 2; a = m - span / 2; b = m + span / 2; }
    a = Math.max(lo, Math.floor(a / step + 1e-9) * step); b = Math.min(hi, Math.ceil(b / step - 1e-9) * step);
    if (b - a < span) { if (a === lo) b = a + span; else a = b - span; }
    return [a, b];
  }

  /** Approximate width of a label in px (11 px font: CJK full width, Latin about 0.6 em). */
  const textW = t => [...String(t || "")].reduce((w, ch) => w + (/[\u3000-\u9fff\uff00-\uffef]/.test(ch) ? 11 : 6.6), 0);
  /**
   * Push overlapping marks apart. Each mark is a box: the ball and its name below
   * it. Overlaps are resolved along the axis of least overlap, with a weak pull back
   * to the true position, inside the plot.
   */
  function separate(pts, r, box) {
    for (const p of pts) { p.w = Math.max(2 * r, textW(p.short || p.label)) + 6; p.h = 2 * r + 17; }
    const cy = p => p.y + 8.5; // box centre (ball centre + half the label)
    for (let it = 0; it < 200; it++) {
      let moved = false;
      for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) {
        const a = pts[i], b = pts[j];
        const dx = b.x - a.x, dy = cy(b) - cy(a);
        const ox = (a.w + b.w) / 2 - Math.abs(dx), oy = (a.h + b.h) / 2 - Math.abs(dy);
        if (ox <= 0 || oy <= 0) continue;
        moved = true;
        if (oy * 1.4 < ox) { const s = (dy || (j % 2 ? 1 : -1)) > 0 ? 1 : -1; a.y -= s * oy / 2; b.y += s * oy / 2; }
        else { const s = (dx || (j % 2 ? 1 : -1)) > 0 ? 1 : -1; a.x -= s * ox / 2; b.x += s * ox / 2; }
      }
      for (const p of pts) {
        p.x += (p.x0 - p.x) * .01; p.y += (p.y0 - p.y) * .01;
        p.x = Math.max(box.x0 + p.w / 2, Math.min(box.x1 - p.w / 2, p.x)); p.y = Math.max(box.y0 + r, Math.min(box.y1 - r - 16, p.y));
      }
      if (!moved) break;
    }
    return pts;
  }

  function svg(points, { width = 640, height = 400, uid = "ac" } = {}) {
    const W = width, H = height, m = { l: 58, r: 14, t: 14, b: 48 };
    const box = { x0: m.l, x1: W - m.r, y0: m.t, y1: H - m.b };
    const pts = points.filter(p => Number.isFinite(p.rg) && Number.isFinite(p.diff));
    const [x0, x1] = range(pts.map(p => p.rg), { lo: 2.40, hi: 2.86, span: 0.06, step: 0.01, pad: 0.012 });
    // ΔRG from zero: the distance from the axis is the size of the differential
    const y0 = 0, y1 = Math.min(0.08, Math.max(0.06, Math.ceil((Math.max(0, ...pts.map(p => p.diff)) + 0.008) / 0.01) * 0.01));
    const X = v => box.x0 + (v - x0) / (x1 - x0) * (box.x1 - box.x0);
    const Y = v => box.y1 - (v - y0) / (y1 - y0) * (box.y1 - box.y0);
    const R = Math.max(12, Math.min(22, (box.x1 - box.x0) / 22));
    const P = pts.map((p, i) => ({ ...p, i, x0: X(p.rg), y0: Y(p.diff), x: X(p.rg), y: Y(p.diff) }));
    separate(P, R, box);

    const xt = [], yt = [];
    const xs = (x1 - x0) > 0.16 ? 0.04 : 0.02;
    for (let v = Math.ceil(x0 / xs - 1e-9) * xs; v <= x1 + 1e-9; v += xs) xt.push(v);
    for (let v = Math.ceil(y0 / 0.01 - 1e-9) * 0.01; v <= y1 + 1e-9; v += 0.01) yt.push(v);
    const grid = xt.map(v => `<line x1="${f(X(v))}" x2="${f(X(v))}" y1="${box.y0}" y2="${box.y1}" class="ac-grid"/><text x="${f(X(v))}" y="${box.y1 + 16}" class="ac-tick" text-anchor="middle">${v.toFixed(2)}</text>`).join("")
      + yt.map(v => `<line x1="${box.x0}" x2="${box.x1}" y1="${f(Y(v))}" y2="${f(Y(v))}" class="ac-grid"/><text x="${box.x0 - 6}" y="${f(Y(v) + 4)}" class="ac-tick" text-anchor="end">${v.toFixed(3)}</text>`).join("");
    const axes = `<line x1="${box.x0}" x2="${box.x1}" y1="${box.y1}" y2="${box.y1}" class="ac-axis"/><line x1="${box.x0}" x2="${box.x0}" y1="${box.y0}" y2="${box.y1}" class="ac-axis"/>
      <text x="${f((box.x0 + box.x1) / 2)}" y="${H - 8}" class="ac-lab" text-anchor="middle">RG（小さいほど早く回転が立ち上がる）</text>
      <text transform="translate(14 ${f((box.y0 + box.y1) / 2)}) rotate(-90)" class="ac-lab" text-anchor="middle">ΔRG（大きいほどフレアが大きい）</text>
      <text x="${box.x0 + 8}" y="${box.y0 + 14}" class="ac-zone">早く転がり・フレア大</text>
      <text x="${box.x1 - 8}" y="${box.y1 - 8}" class="ac-zone" text-anchor="end">奥まで走り・フレア小</text>`;
    const defs = P.map(p => BallArt.defs(p.ball, `${uid}${p.i}`)).join("");
    const order = P.slice().sort((a, b) => (a.current ? 1 : 0) - (b.current ? 1 : 0));   // the selected ball on top
    const marks = order.map(p => {
      const id = `${uid}${p.i}`, moved = Math.hypot(p.x - p.x0, p.y - p.y0) > 3;
      const lead = moved ? `<line x1="${f(p.x0)}" y1="${f(p.y0)}" x2="${f(p.x)}" y2="${f(p.y)}" class="ac-lead"/><circle cx="${f(p.x0)}" cy="${f(p.y0)}" r="2.5" class="ac-dot"/>` : "";
      const st = { owned: "所持", planned: "これから開ける", candidate: "追加前" }[p.status] || "";
      const tip = `${p.label}（${st}）RG ${p.rg.toFixed(3)} / ΔRG ${p.diff.toFixed(3)}${p.weight ? `・${p.weight} lb` : ""}${p.exact === false ? "の値" : ""}`;
      const ly = p.y + R + 13;
      return `<g class="ac-pt st-${p.status}${p.current ? " cur" : ""}"${p.id ? ` data-iid="${esc(p.id)}" tabindex="0" role="button"` : ""} aria-label="${esc(tip)}"${p.current ? ' aria-pressed="true"' : p.id ? ' aria-pressed="false"' : ""}>
        <title>${esc(tip)}</title>${lead}
        <circle cx="${f(p.x)}" cy="${f(p.y)}" r="${f(R + 6)}" class="ac-hit"/>
        <circle cx="${f(p.x)}" cy="${f(p.y)}" r="${f(R + 2.5)}" class="ac-ring"/>
        <g${p.status === "candidate" ? ' opacity=".6"' : ""}>${BallArt.body(p.ball, id, p.x, p.y, R, { drilled: p.drilled, photo: p.photo })}</g>
        <text x="${f(p.x)}" y="${f(ly)}" class="ac-name" text-anchor="middle">${esc(p.short || p.label)}</text>
      </g>`;
    }).join("");
    return `<svg class="archart" viewBox="0 0 ${W} ${H}" role="group" aria-label="アーセナルのRGとΔRG"><defs>${defs}</defs>${grid}${axes}${marks}</svg>`;
  }

  return { svg, range, separate, textW };
});
