"use strict";
/**
 * Front-view profile extraction (pure functions on decoded RGBA images).
 *
 * Frame 0 of the maker's 360° viewer is a front view with the PIN straight up. A body of revolution
 * is fully described by that silhouette (half width per height), so symmetric cores are turned from
 * it; for asymmetric cores it gives the width across the wings (see build.js for the depth).
 */

const lum = (r, g, b) => 0.299 * r + 0.587 * g + 0.114 * b;
const sat = (r, g, b) => { const mx = Math.max(r, g, b), mn = Math.min(r, g, b); return mx ? (mx - mn) / mx : 0; };

/** Boolean mask from a pixel predicate. */
function maskOf(img, pred) {
  const { width: w, height: h, data } = img, m = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) m[i] = pred(data[i * 4], data[i * 4 + 1], data[i * 4 + 2], data[i * 4 + 3], i % w, (i / w) | 0) ? 1 : 0;
  return m;
}

/** Binary morphology with a square of radius r (separable). */
function dilate(m, w, h, r) {
  const a = new Uint8Array(w * h), b = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) { let run = -1e9; for (let x = 0; x < w; x++) { if (m[y * w + x]) run = x; a[y * w + x] = x - run <= r ? 1 : 0; } run = 1e9; for (let x = w - 1; x >= 0; x--) { if (m[y * w + x]) run = x; if (run - x <= r) a[y * w + x] = 1; } }
  for (let x = 0; x < w; x++) { let run = -1e9; for (let y = 0; y < h; y++) { if (a[y * w + x]) run = y; b[y * w + x] = y - run <= r ? 1 : 0; } run = 1e9; for (let y = h - 1; y >= 0; y--) { if (a[y * w + x]) run = y; if (run - y <= r) b[y * w + x] = 1; } }
  return b;
}
const invert = m => m.map(v => (v ? 0 : 1));
const erode = (m, w, h, r) => invert(dilate(invert(m), w, h, r));
const close = (m, w, h, r) => erode(dilate(m, w, h, r), w, h, r);
const open = (m, w, h, r) => dilate(erode(m, w, h, r), w, h, r);

/** Largest 4-connected component; returns a new mask. */
function largest(m, w, h) {
  const comp = new Int32Array(w * h).fill(-1), sizes = [];
  for (let s = 0; s < w * h; s++) {
    if (!m[s] || comp[s] >= 0) continue;
    const id = sizes.length, st = [s]; comp[s] = id; let n = 0;
    while (st.length) {
      const p = st.pop(); n++; const x = p % w;
      if (x > 0 && m[p - 1] && comp[p - 1] < 0) { comp[p - 1] = id; st.push(p - 1); }
      if (x < w - 1 && m[p + 1] && comp[p + 1] < 0) { comp[p + 1] = id; st.push(p + 1); }
      if (p >= w && m[p - w] && comp[p - w] < 0) { comp[p - w] = id; st.push(p - w); }
      if (p < w * (h - 1) && m[p + w] && comp[p + w] < 0) { comp[p + w] = id; st.push(p + w); }
    }
    sizes.push(n);
  }
  const out = new Uint8Array(w * h); if (!sizes.length) return out;
  const best = sizes.indexOf(Math.max(...sizes));
  for (let i = 0; i < w * h; i++) out[i] = comp[i] === best ? 1 : 0;
  return out;
}

/** Fill holes (background regions not connected to the border). */
function fill(m, w, h) {
  const seen = new Uint8Array(w * h), st = [];
  const push = p => { if (!m[p] && !seen[p]) { seen[p] = 1; st.push(p); } };
  for (let x = 0; x < w; x++) { push(x); push((h - 1) * w + x); }
  for (let y = 0; y < h; y++) { push(y * w); push(y * w + w - 1); }
  while (st.length) { const p = st.pop(), x = p % w; if (x > 0) push(p - 1); if (x < w - 1) push(p + 1); if (p >= w) push(p - w); if (p < w * (h - 1)) push(p + w); }
  return m.map((v, i) => (v || !seen[i] ? 1 : 0));
}

/** Row extents [left, right] (inclusive) of a mask, or null for an empty row. */
function rowExtents(m, w, h) {
  const out = [];
  for (let y = 0; y < h; y++) { let l = -1, r = -1; for (let x = 0; x < w; x++) if (m[y * w + x]) { if (l < 0) l = x; r = x; } out.push(l < 0 ? null : [l, r]); }
  return out;
}

/**
 * Profile of a body from its mask: finds the axis column, strips the PIN rod at the top (rows narrower
 * than `pinFrac` of the widest row) and returns per-row half widths measured from the axis.
 * Returns {axisX, top, bottom, half:[...], left:[...], right:[...]} in pixels (rows top..bottom).
 */
function profileOf(m, w, h, { pinFrac = 0.16, axisX = null } = {}) {
  const ext = rowExtents(m, w, h);
  const widths = ext.map(e => (e ? e[1] - e[0] + 1 : 0)), wmax = Math.max(...widths);
  const first = widths.findIndex(v => v > 0);
  let top = widths.findIndex(v => v > pinFrac * wmax), bottom = h - 1 - widths.slice().reverse().findIndex(v => v > 0.03 * wmax);
  // a PIN rod: the top rows have a steady narrow width; the block starts where the width clearly
  // exceeds the rod's (so a rounded top is kept, not cut flat at pinFrac)
  if (top - first > 6) {
    const rod = widths.slice(first, first + Math.max(3, Math.floor((top - first) / 2))).sort((a, b) => a - b);
    const rw = rod[rod.length >> 1];
    let y = first; while (y < top && widths[y] <= rw * 1.6 + 2) y++;
    top = y;
  }
  // axis: the PIN rod's centre if there is one, else the mean of row centres of the upper body
  let ax = axisX;
  if (ax == null) {
    const pinRows = []; for (let y = 0; y < top; y++) if (ext[y]) pinRows.push((ext[y][0] + ext[y][1] + 1) / 2);
    if (pinRows.length > 8) { pinRows.sort((a, b) => a - b); ax = pinRows[pinRows.length >> 1]; }
    else { const c = []; for (let y = top; y <= bottom; y++) if (ext[y]) c.push((ext[y][0] + ext[y][1] + 1) / 2); c.sort((a, b) => a - b); ax = c[c.length >> 1]; }
  }
  const left = [], right = [], half = [];
  for (let y = top; y <= bottom; y++) {
    const e = ext[y]; if (!e) { left.push(0); right.push(0); half.push(0); continue; }
    const l = Math.max(0, ax - e[0]), r = Math.max(0, e[1] + 1 - ax); left.push(l); right.push(r); half.push((l + r) / 2);
  }
  return { axisX: ax, top, bottom, half, left, right };
}

/** Fraction of each row (top..bottom) of mask `m` that is also in mask `sub`. */
function rowFraction(m, sub, w, top, bottom) {
  const out = [];
  for (let y = top; y <= bottom; y++) { let a = 0, b = 0; for (let x = 0; x < w; x++) if (m[y * w + x]) { a++; if (sub[y * w + x]) b++; } out.push(a ? b / a : 0); }
  return out;
}

/** Median colour of the pixels of a mask (optionally rows y0..y1). */
function medianColour(img, m, y0 = 0, y1 = img.height - 1) {
  const r = [], g = [], b = [], { width: w, data } = img;
  for (let y = y0; y <= y1; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (m[i]) { r.push(data[i * 4]); g.push(data[i * 4 + 1]); b.push(data[i * 4 + 2]); } }
  const md = a => { if (!a.length) return 160; a.sort((p, q) => p - q); return a[a.length >> 1]; };
  return [md(r), md(g), md(b)];
}

/** Ball (shell) circle of an image whose foreground is the whole ball: centre and radius in pixels. */
function shellCircle(fg, w, h) {
  const ext = rowExtents(fg, w, h); let wmax = 0, yc = 0;
  ext.forEach((e, y) => { if (e && e[1] - e[0] > wmax) { wmax = e[1] - e[0]; yc = y; } });
  const e = ext[yc]; return { cx: (e[0] + e[1] + 1) / 2, cy: yc, r: (e[1] - e[0] + 1) / 2 };
}

module.exports = { lum, sat, maskOf, dilate, erode, close, open, largest, fill, rowExtents, profileOf, rowFraction, medianColour, shellCircle };
