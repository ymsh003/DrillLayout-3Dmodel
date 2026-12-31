#!/usr/bin/env node
"use strict";
/**
 * Builds js/data/core-shapes.js (format version 2) from the makers' core images.
 *
 *   node tools/core-shapes/fetch.js  <cache>     # download the official images (not committed)
 *   node tools/core-shapes/build.js  <cache> [--debug <dir>]
 *
 * See docs/CORE-SHAPES.md for the method, accuracy tiers and limits.
 */
const fs = require("fs"), path = require("path");
const { decodePNG } = require("./png.js");
const PR = require("./profile.js"), L = require("./lib.js");

const ROOT = path.resolve(__dirname, "../..");
const OUT = path.join(ROOT, "js/data/core-shapes.js");
const BALL_IN = 4.25;

// ---------------------------------------------------------------- colour classes
const RED = (r, g, b) => r > 90 && g < 0.5 * r && b < 0.5 * r;
const PURPLE = (r, g, b) => b > 110 && r > 80 && g < 0.62 * Math.max(r, b);
const YELLOW = (r, g, b) => r > 170 && g > 150 && b < 0.55 * g;
const BLUE = (r, g, b) => b > 110 && r < 0.6 * b && g < 0.75 * b;
const BRONZE = (r, g, b) => r > 55 && r - b > 28 && g > 0.5 * r && g < 0.92 * r && !RED(r, g, b);
const DARK = (r, g, b) => PR.lum(r, g, b) < 92 && !RED(r, g, b);

/**
 * One entry per weight block with a 360° image set. H = assumed overall height in inches (block +
 * cap, without the PIN) where the image has no ball to measure against. `asym` cores get a
 * non-circular section (see sectionRows).
 */
const CORES = {
  S_Velocity: { label: "Velocity", cap: RED, H: 5.8 },
  S_C3C: { label: "C3C", cap: RED, H: 5.6 },
  S_Capacitor: { label: "Capacitor", H: 5.3 },
  S_Surge_Core: { label: "Surge Core", H: 5.3 },
  S_Radius: { label: "Radius", cap: RED, H: 4.9 },
  S_Inverted_Fe2: { label: "Inverted Fe2", cap: RED, H: 5.8, outerAlpha: 0.55, inner: { pred: BRONZE, frame: 15, colour: [176, 124, 66] } },
  "S_RAD-TQ": { label: "RAD-TQ", cap: RED, H: 5.8, asym: true, outerAlpha: 0.34, colour: [150, 200, 208], inner: { pred: DARK, frame: 0, colour: [58, 52, 44] } },
  S_Cube: { label: "Cube", cube: true },
  S_3_Piece: { label: "3 Piece", shell: true, core: RED },
  G_3_Piece: { label: "3 Piece", shell: true, core: (r, g, b) => PR.lum(r, g, b) < 105 && b >= r },
  R_Hustle: { label: "Hustle", cap: PURPLE, H: 5.4 },
  R_Hyped_Up: { label: "Hyped Up", cap: YELLOW, H: 5.5 },
  R_Morph_Wing: { label: "Morph Wing", cap: PURPLE, H: 5.6, asym: true, wings: true },
  R_Rondure_TourX: { label: "Rondure TourX", cap: BLUE, H: 5.5, asym: true },
  // AI series: the core seen through a translucent ball → measured against the ball (8.5")
  S_Atmos_AI: { label: "Atmos AI", ai: true, cap: RED },
  S_Booster_AI: { label: "Booster AI", ai: true, cap: RED },
  S_Torsion_AI: { label: "Torsion AI", ai: true, cap: RED },
  S_Catalyst_AI: { label: "Catalyst AI", ai: true, cap: RED, asym: true },
  S_Element_Max_AI: { label: "Element Max AI", ai: true, cap: RED, asym: true },
  S_Element_Tour_AI: { label: "Element Tour AI", ai: true, cap: RED, asym: true },
  S_Solarion_AI: { label: "Solarion AI", ai: true, cap: RED, asym: true, wings: true },
  G_Blast_AI: { label: "Blast AI", ai: true },
  G_Strobe_AI: { label: "Strobe AI", ai: true, asym: true, wings: true },
  R_RST_AI: { label: "RST AI", ai: true, asym: true, core: BRONZE }
};
const NA = 32, NS_BODY = 36, MAX_H = 6.0, MAX_W = 4.8, MAX_W_ASYM = 5.5;

// ---------------------------------------------------------------- helpers
const round2 = v => Math.round(v * 100) / 100;
const loadFrame = (cache, key, t) => decodePNG(fs.readFileSync(path.join(cache, key, String(t).padStart(5, "0") + ".png")));

/** Resample per-row values (top..bottom) to n slices by averaging the rows each slice covers. */
function toSlices(rows, n) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const a = i / n * rows.length, b = (i + 1) / n * rows.length; let s = 0, wsum = 0;
    for (let y = Math.floor(a); y < Math.ceil(b); y++) { const w = Math.min(b, y + 1) - Math.max(a, y); s += rows[Math.min(rows.length - 1, y)] * w; wsum += w; }
    out.push(s / wsum);
  }
  return out;
}
const medianFilter = (a, r) => a.map((v, i) => L.median(a.slice(Math.max(0, i - r), i + r + 1)));
const smooth1 = (a, w = 0.25, passes = 1) => { let r = a.slice(); for (let p = 0; p < passes; p++) r = r.map((v, i) => w * r[Math.max(0, i - 1)] + (1 - 2 * w) * v + w * r[Math.min(r.length - 1, i + 1)]); return r; };

/** Mask of the core in a frame. */
function coreMask(img, cfg) {
  const { width: w, height: h } = img;
  const fg = PR.maskOf(img, (r, g, b, a) => a >= 235);
  if (!cfg.ai && !cfg.shell) return { fg, core: PR.largest(PR.open(fg, w, h, 1), w, h), w, h };
  const sc = PR.shellCircle(fg, w, h);
  let pred = cfg.core;
  if (!pred) {
    // translucent ball: its luminance in a ring inside the rim; the core is darker than that (or coloured)
    const ring = []; const d = img.data;
    for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) { const rr = Math.hypot(x - sc.cx, y - sc.cy) / sc.r; if (rr > 0.84 && rr < 0.93 && fg[y * w + x]) { const i = (y * w + x) * 4; ring.push(PR.lum(d[i], d[i + 1], d[i + 2])); } }
    const shellL = L.median(ring);
    pred = (r, g, b) => PR.lum(r, g, b) < shellL - 9 || (cfg.cap && cfg.cap(r, g, b)) || PR.sat(r, g, b) > 0.35;
  }
  const inBall = (x, y) => Math.hypot(x - sc.cx, y - sc.cy) < sc.r * 0.94;
  let core = PR.maskOf(img, (r, g, b, a, x, y) => a >= 235 && ((inBall(x, y) && pred(r, g, b)) || (cfg.ai && YELLOW(r, g, b) && y < sc.cy)));
  core = PR.largest(PR.fill(PR.open(PR.close(core, w, h, 3), w, h, 2), w, h), w, h);
  return { fg, core, w, h, shell: sc };
}

/** Extract the parts of one weight block from frame 0 (+ inner part from another frame). */
function extract(cache, key, cfg) {
  const img = loadFrame(cache, key, 0), { width: w, height: h } = img;
  const { core, shell } = coreMask(img, cfg);
  const pf = PR.profileOf(core, w, h);
  let half = medianFilter(pf.half, 2);
  let rows = half.length;
  // the cap (flip block) is the run of bottom rows in the cap colour
  let capRows = 0;
  if (cfg.cap) {
    const capM = PR.maskOf(img, (r, g, b, a) => a >= 235 && cfg.cap(r, g, b));
    const fr0 = PR.rowFraction(core, capM, w, pf.top, pf.bottom), fr = fr0.map((v, i) => L.median(fr0.slice(Math.max(0, i - 6), i + 7)));
    let y = rows - 1 - Math.round(rows * 0.012); while (y > rows * 0.5 && fr[y] < 0.35) y--; // skip a shadowy last row or two
    const end = y; while (y > rows * 0.5 && fr[y] >= 0.35) y--;
    capRows = end >= rows - 30 ? end - y : 0;
    if (capRows) { half = half.slice(0, end + 1); }
  }
  rows = half.length;
  const bodyRows = rows - capRows;
  // scale: px → in
  let pxPerIn;
  // AI / 3 Piece images show the ball: measured against it. The AI renders come out 6.5–7″ tall,
  // larger than a block can be inside a ball with its cover, so every block is held to a plausible
  // size: height ≤ MAX_H and width ≤ MAX_W (cores without a ball in the image get the assumed height H).
  const rowsNow = half.length, wPx = 2 * Math.max(...half);
  if (shell) pxPerIn = shell.r / BALL_IN;
  else pxPerIn = rowsNow / cfg.H;
  pxPerIn = Math.max(pxPerIn, rowsNow / MAX_H, wPx / (cfg.asym ? MAX_W_ASYM : MAX_W));
  const bodyM = PR.maskOf(img, (r, g, b, a) => a >= 235 && !(cfg.cap && cfg.cap(r, g, b)) && !YELLOW(r, g, b));
  const andM = (a, b) => a.map((v, i) => v && b[i]);
  const col = PR.medianColour(img, andM(core, bodyM), pf.top, pf.top + bodyRows - 1);
  const parts = [];
  const zTop = 0, inch = px => px / pxPerIn;
  const body = { n: "body", c: col, z: [zTop, zTop - inch(bodyRows)], rows: half.slice(0, bodyRows).map(inch), left: pf.left.slice(0, bodyRows).map(inch), right: pf.right.slice(0, bodyRows).map(inch) };
  if (cfg.outerAlpha) body.a = cfg.outerAlpha;
  if (cfg.colour) body.c = cfg.colour;
  parts.push(body);
  if (capRows) {
    const capHalf = L.median(half.slice(bodyRows + Math.floor(capRows * 0.2), rows - Math.floor(capRows * 0.3)));
    const capM = PR.maskOf(img, (r, g, b, a) => a >= 235 && cfg.cap(r, g, b));
    parts.push({ n: "cap", c: PR.medianColour(img, andM(core, capM), pf.top + bodyRows, pf.bottom), z: [body.z[1], body.z[1] - inch(capRows)], rows: Array(capRows).fill(inch(capHalf)) });
  }
  if (cfg.inner) parts.push(extractInner(cache, key, cfg, pf, pxPerIn, img));
  return { parts, pxPerIn, profile: pf, capRows, core, img };
}

/**
 * Inner core seen through a translucent outer core. Frame 0 (RAD-TQ) is a front view; for the
 * Inverted Fe2 the inner block shows only in the tilted frames, so the image is turned so that the
 * PIN points up (its foreshortening is ignored: the inner block is nearly round).
 */
function extractInner(cache, key, cfg, pf0, pxPerIn, img0) {
  const ic = cfg.inner, img = ic.frame ? loadFrame(cache, key, ic.frame) : img0, { width: w, height: h } = img;
  let m = PR.maskOf(img, (r, g, b, a) => a >= 235 && ic.pred(r, g, b));
  m = PR.largest(PR.fill(PR.close(m, w, h, 4), w, h), w, h);
  let ax = 0, ay = -1, ox = 0, oy = 0, topRef = null;
  if (ic.frame) {
    // PIN direction: from the inner block's centre to the yellow PIN
    const pin = PR.maskOf(img, (r, g, b, a) => a >= 235 && YELLOW(r, g, b));
    let px = 0, py = 0, n = 0, cx = 0, cy = 0, k = 0;
    for (let i = 0; i < w * h; i++) { if (pin[i]) { px += i % w; py += (i / w) | 0; n++; } if (m[i]) { cx += i % w; cy += (i / w) | 0; k++; } }
    px /= n; py /= n; cx /= k; cy /= k;
    const d = Math.hypot(px - cx, py - cy); ax = (px - cx) / d; ay = (py - cy) / d; ox = cx; oy = cy;
    // outer top along the axis: farthest non-PIN foreground point toward the PIN
    const fg = PR.maskOf(img, (r, g, b, a) => a >= 235 && !YELLOW(r, g, b));
    let best = -1e9; for (let i = 0; i < w * h; i++) if (fg[i]) { const t = ((i % w) - ox) * ax + (((i / w) | 0) - oy) * ay; if (t > best && Math.abs(((i % w) - ox) * ay - (((i / w) | 0) - oy) * ax) < 30) best = t; }
    topRef = best;
  }
  // rows along the axis: t = distance toward the PIN
  const bins = new Map();
  for (let i = 0; i < w * h; i++) if (m[i]) {
    const x = i % w, y = (i / w) | 0;
    const t = ic.frame ? Math.round((x - ox) * ax + (y - oy) * ay) : -y, s = ic.frame ? (x - ox) * ay - (y - oy) * ax : x - pf0.axisX;
    const b = bins.get(t) || [1e9, -1e9]; b[0] = Math.min(b[0], s); b[1] = Math.max(b[1], s); bins.set(t, b);
  }
  const ts = [...bins.keys()].sort((a, b) => b - a), tTop = ts[0], tBot = ts[ts.length - 1];
  const rows = []; for (let t = tTop; t >= tBot; t--) { const b = bins.get(t); rows.push(b ? (b[1] - b[0]) / 2 : rows.length ? rows[rows.length - 1] : 0); }
  const zTop = ic.frame ? -(topRef - tTop) / pxPerIn : -((-tTop) - pf0.top) / pxPerIn;
  return { n: "inner", c: ic.colour, z: [zTop, zTop - rows.length / pxPerIn], rows: medianFilter(rows, 2).map(v => v / pxPerIn) };
}

// ---------------------------------------------------------------- sections
/**
 * Slices × angles for a part. Symmetric → circles. Asymmetric → the front width runs along angle 0
 * (the intermediate axis); the depth is the "body" (the narrower rows) scaled by q, and rows that
 * stick out past the body (wings, arms, fins) become rounded plates whose thickness follows the
 * height of their run (a horizontal arm of radius R is 2√(R²-y²) deep at height y from its centre).
 */
function sectionRows(rows, { asym, q = 0.8, wings = false, na = NA, rowIn = 1 }) {
  if (!asym) return rows.map(r => Array(na).fill(r));
  if (!wings) return rows.map(a => Array.from({ length: na }, (_, k) => { const t = 2 * Math.PI * k / na; return L.superR(a, a * q, 2.4, t); }));
  const sorted = rows.filter(r => r > 0).sort((a, b) => a - b), body = sorted[Math.floor(sorted.length * 0.35)] || 0;
  const wing = rows.map(r => r > body * 1.22);
  // runs of wing rows
  const runOf = new Array(rows.length).fill(null);
  for (let i = 0; i < rows.length;) { if (!wing[i]) { i++; continue; } let j = i; while (j < rows.length && wing[j]) j++; for (let k = i; k < j; k++) runOf[k] = [i, j]; i = j; }
  return rows.map((a, i) => {
    const core = Math.min(a, body), b = core * q;
    return Array.from({ length: na }, (_, k) => {
      const t = 2 * Math.PI * k / na, c = Math.cos(t), s = Math.sin(t);
      let r = 1 / Math.hypot(c / Math.max(core, 1e-6), s / Math.max(b, 1e-6)); // elliptic body section
      if (runOf[i]) {
        const [i0, i1] = runOf[i], R = (i1 - i0) / 2, yy = i - (i0 + i1 - 1) / 2;   // in rows
        const thick = Math.sqrt(Math.max(0, R * R - yy * yy)) * rowIn;                // in inches
        const tHalf = Math.min(b, Math.max(b * 0.28, thick));
        const plate = Math.min(a / Math.max(Math.abs(c), 1e-6), tHalf / Math.max(Math.abs(s), 1e-6));
        r = Math.max(r, plate);
      }
      return r;
    });
  });
}

/** Part rows (inches, per image row) → part with NS slices (lathe `p` or slices `s`). */
function finishPart(part, { asym, q, NS, wings }) {
  const n = NS || Math.max(4, Math.min(wings ? 48 : NS_BODY, Math.round(part.rows.length / 6)));
  let rows = part.rows;
  if (asym) {
    let s = sectionRows(rows, { asym, q, wings, rowIn: Math.abs(part.z[0] - part.z[1]) / rows.length });
    s = toSlicesGrid(s, n, wings);
    // a wing is a "spike" across the angles: keep it (smooth along the slices only)
    s = wings ? L.smooth(s, { wa: 0, ws: 0.06 }) : L.smooth(L.despike(s, 1.25), { wa: 0.18, ws: 0.12 });
    s = L.mirrorSym(s, 2);
    return { n: part.n, c: part.c, a: part.a, z: part.z.map(round2), s: s.map(r => r.map(round2)) };
  }
  let p = toSlices(rows, n);
  p = smooth1(medianFilter(p, 1), 0.15, 1);
  return { n: part.n, c: part.c, a: part.a, z: part.z.map(round2), p: p.map(round2) };
}
// thin fins would vanish in an average over the rows of a slice: with wings, a slice takes the mean of
// the average and the largest row so a fin keeps most of its reach
function toSlicesGrid(s, n, wings = false) {
  const out = [];
  for (let k = 0; k < NA; k++) {
    const col = s.map(r => r[k]), avg = toSlices(col, n);
    avg.forEach((v, i) => {
      let m = v;
      if (wings) { const a = Math.floor(i / n * col.length), b = Math.max(a + 1, Math.ceil((i + 1) / n * col.length)); m = 0.5 * (v + Math.max(...col.slice(a, b))); }
      (out[i] = out[i] || [])[k] = m;
    });
  }
  return out;
}

/** A rounded cube standing on a corner (the PIN at that corner): slices × angles, exactly 3-fold symmetric. */
function cubeCore(edge, rounding = 0.22) {
  const NA = 36, NSl = 56, n = 8, a = edge / 2, diag = Math.sqrt(3) * a;
  // body diagonal along z; cube axes rotated so that (1,1,1) → z
  const e3 = L.V.unit([1, 1, 1]), e1 = L.V.unit([1, -1, 0]), e2 = L.V.cross(e3, e1);
  const inside = p => Math.pow(Math.abs(p[0]) / a, n) + Math.pow(Math.abs(p[1]) / a, n) + Math.pow(Math.abs(p[2]) / a, n) <= 1;
  const zTop = diag * Math.pow(3, -1 / n), s = [];
  for (let i = 0; i < NSl; i++) {
    const z = zTop - (i + 0.5) / NSl * 2 * zTop, row = [];
    for (let k = 0; k < NA; k++) {
      const t = 2 * Math.PI * k / NA; let lo = 0, hi = 2 * a;
      for (let it = 0; it < 30; it++) { const m = (lo + hi) / 2, q = L.V.add(L.V.add(L.V.scale(e3, z), L.V.scale(e1, Math.cos(t) * m)), L.V.scale(e2, Math.sin(t) * m)); if (inside(q)) lo = m; else hi = m; }
      row.push(lo);
    }
    s.push(row);
  }
  return { z: [zTop, -zTop], s: L.nfoldSym(s, 3) };
}

// ---------------------------------------------------------------- assembling a core
function centreParts(parts) {
  // overall box centred on the ball centre, nudged so that the top stays clear of the PIN surface
  let top = -1e9, bot = 1e9; for (const p of parts) { top = Math.max(top, p.z[0]); bot = Math.min(bot, p.z[1]); }
  const off = -(top + bot) / 2;
  for (const p of parts) p.z = [p.z[0] + off, p.z[1] + off];
  return parts;
}

function catalogStats(balls, cat, key) {
  const vals = Object.entries(balls).filter(([, v]) => v === key).map(([k]) => cat[k]).filter(Boolean)
    .map(b => b.specsByWeight && (b.specsByWeight["15"] || Object.values(b.specsByWeight)[0])).filter(Boolean);
  if (!vals.length) return null;
  const med = f => L.median(vals.map(f).filter(v => v != null));
  return { rg: med(v => v.rg), diff: med(v => v.diff), intDiff: med(v => v.intDiff ?? 0) };
}

// ---------------------------------------------------------------- Hammer (one 3/4 view per ball)
/**
 * Hammer shows each core once, tilted, in a 3/4 view, so a profile cannot be measured from it
 * directly. Each core is modelled instead from that image: a block profile (u = 0 at the PIN end …
 * 1 at the far end, radius as a fraction of R = W/2), its section, side lobes (mirrored along the
 * intermediate axis) and the disc on a stem at the PIN end where the image shows one.
 * H = block height, W = largest diameter (inches; assumed, see docs/CORE-SHAPES.md).
 */
const ORANGE = [236, 96, 40];
const HAMMER_MODELS = {
  vibe: { label: "Vibe", H: 5.0, W: 4.5, prof: [[0, 0.80], [0.05, 0.86], [0.46, 0.46], [0.54, 0.47], [0.82, 1.0], [0.9, 1.0], [1, 0.80]] },
  mushroom: { label: "LED", H: 5.4, W: 4.3, prof: [[0, 0.30], [0.07, 0.72], [0.18, 0.93], [0.30, 1.0], [0.35, 0.98], [0.37, 0.92], [0.40, 0.97], [0.47, 0.90], [0.53, 0.58], [0.94, 0.58], [1, 0.48]] },
  gasmask: { label: "Gas Mask", asym: true, H: 4.4, W: 4.0, e: 3.2, q: 0.82, disc: { r: 0.52, t: 0.24, gap: 0.42 },
    prof: [[0, 0.78], [0.05, 0.97], [0.12, 1.0], [0.6, 0.64], [0.94, 0.52], [1, 0.42]], lobes: [{ x: 0.66, u: 0.80, r: 0.40, ry: 0.36, rz: 0.34 }] },
  fallout: { label: "Fallout", H: 5.0, W: 4.4, disc: { r: 0.56, t: 0.2, gap: 0.36 },
    prof: [[0, 0.50], [0.07, 0.80], [0.15, 0.66], [0.24, 0.50], [0.90, 1.0], [0.96, 1.0], [1, 0.90]] },
  effect: { label: "Effect", asym: true, H: 5.0, W: 4.2, e: 2.6, q: 0.86, disc: { r: 0.56, t: 0.2, gap: 0.36 },
    prof: [[0, 0.46], [0.08, 0.66], [0.18, 0.58], [0.28, 0.56], [0.90, 1.0], [0.96, 1.0], [1, 0.9]], lobes: [{ x: 0.66, u: 0.24, r: 0.40, ry: 0.40, rz: 0.36 }] },
  hammerhead: { label: "Hammerhead", H: 4.8, W: 4.3, disc: { r: 0.92, t: 0.16, gap: 0.12 },
    prof: [[0, 0.52], [0.08, 0.86], [0.38, 1.0], [0.68, 0.90], [0.82, 0.78], [0.90, 0.90], [1, 0.86]] },
  raw: { label: "Raw Hammer", H: 5.2, W: 3.3, poly: 8, prof: [[0, 0.88], [0.03, 0.96], [0.06, 1.0], [0.62, 1.0], [0.88, 0.74], [1, 0.42]] },
  spawn: { label: "Spawn", asym: true, H: 4.6, W: 4.4, e: 4, q: 0.74, prof: [[0, 0.62], [0.08, 0.84], [0.5, 0.86], [0.9, 0.78], [1, 0.62]], lobes: [{ x: 0.70, u: 0.22, r: 0.36, ry: 0.30, rz: 0.22 }] },
  zero: { label: "Zero Mercy", asym: true, H: 5.0, W: 4.3, e: 2.4, q: 0.84, prof: [[0, 0.62], [0.14, 0.98], [0.28, 1.0], [0.48, 0.70], [0.62, 0.68], [0.84, 0.96], [1, 0.70]], lobes: [{ x: 0.62, u: 0.55, r: 0.34, ry: 0.30, rz: 0.30 }] }
};
const HAMMER_OF = {
  "H_arctic-vibe": ["vibe"], "H_deep-ocean-vibe": ["vibe"], "H_black-pearl-urethane": ["mushroom"], "H_nu-2-0": ["mushroom"],
  "H_black-widow-2-0-hybrid": ["gasmask"], "H_black-widow-3-0": ["gasmask"], "H_black-widow-3-0-dynasty": ["gasmask"], "H_black-widow-viz-a-ball": ["gasmask"],
  "H_black-widow-tour-v1": ["gasmask", { disc: null }], "H_fallout": ["fallout"], "H_full-effect": ["effect"], "H_hammer-effect-tour": ["effect", { disc: null }],
  "H_hammerhead-pearl": ["hammerhead"], "H_raw-hammer-black-grey": ["raw"], "H_raw-hammer-black-purple-teal": ["raw"], "H_spawn": ["spawn"], "H_zero-mercy-solid": ["zero"]
};
/** Parts of a modelled core (inches, z + toward the PIN; centred later). */
function modelCore(def, NS = 34) {
  const R = def.W / 2, prof = L.profileFn(def.prof), zTop = def.H / 2, zBot = -def.H / 2;
  const body = (x, y, z) => {
    const u = (zTop - z) / (zTop - zBot); if (u < 0 || u > 1) return false;
    const r = R * prof(u), t = Math.atan2(y, x), d = Math.hypot(x, y);
    const lim = def.poly ? L.polyR(r, def.poly, t, Math.PI / def.poly) : def.asym ? L.superR(r, r * def.q, def.e || 2, t) : r;
    return d <= lim;
  };
  const lobes = (def.lobes || []).map(l => ({ x: l.x * R, z: zTop - l.u * def.H, rx: l.r * R, ry: (l.ry || l.r) * R, rz: (l.rz || l.r) * R }));
  const inside = (x, y, z) => body(x, y, z) || lobes.some(l => Math.pow((Math.abs(x) - l.x) / l.rx, 2) + Math.pow(y / l.ry, 2) + Math.pow((z - l.z) / l.rz, 2) <= 1);
  let z0 = zTop, z1 = zBot; for (const l of lobes) { z0 = Math.max(z0, l.z + l.rz); z1 = Math.min(z1, l.z - l.rz); }
  const s = L.sampleShape(inside, z0, z1, NS, NA, R * 2.2);
  const parts = [def.asym || def.poly ? { n: "body", c: ORANGE, z: [z0, z1].map(round2), s: s.map(r => r.map(round2)) }
    : { n: "body", c: ORANGE, z: [z0, z1].map(round2), p: s.map(r => round2(r[0])) }];
  if (def.disc) {
    const d = def.disc, top = zTop + d.gap + d.t, rr = round2(d.r * R);
    parts.push({ n: "cap", c: [244, 120, 60], z: [top, top - d.t].map(round2), p: [rr * 0.9, rr, rr, rr].map(round2) });
    parts.push({ n: "stem", c: [214, 218, 224], z: [top - d.t, zTop].map(round2), p: [0.14, 0.14] });
  }
  return parts;
}

// ---------------------------------------------------------------- main
function main() {
  const args = process.argv.slice(2), cache = args[0];
  const dbgDir = args.includes("--debug") ? args[args.indexOf("--debug") + 1] : null;
  if (!cache) { console.error("usage: build.js <image cache dir> [--debug <dir>]"); process.exit(1); }
  global.window = {};
  require(path.join(ROOT, "js/data/ball-spec-catalog.js"));
  const SRC = JSON.parse(fs.readFileSync(path.join(__dirname, "sources.json"), "utf8"));
  const OLD = { balls: SRC.balls, cores: SRC.hammer }, CAT = {};
  for (const b of window.BALL_SPEC_CATALOG.balls) CAT[`${b.brand}|${b.name}`] = b;
  const cores = {}, report = [];
  for (const [key, cfg] of Object.entries(CORES)) {
    if (!cfg.cube && !fs.existsSync(path.join(cache, key))) { console.warn("no images for", key); continue; }
    const stats = catalogStats(OLD.balls, CAT, key);
    const asym = !!cfg.asym;
    const q = asym && stats && stats.diff ? 1 / (1 + 1.2 * Math.min(0.4, (stats.intDiff || 0) / stats.diff)) : 0.85;
    let parts;
    if (cfg.cube) {
      // Clear Storm: a rounded cube in a clear ball; edge from the image relative to the ball? (no ball in
      // the image) → assumed 2.9″, the size of a typical clear spare-ball block
      const c = cubeCore(2.9);
      parts = [{ n: "body", c: [228, 232, 236], z: c.z.map(round2), s: c.s.map(r => r.map(round2)) }];
      report.push(`${key}: parametric rounded cube 2.9″`);
    } else {
      const ex = extract(cache, key, cfg);
      parts = ex.parts.map(p => finishPart(p, { asym: asym && p.n !== "cap", q, wings: cfg.wings && p.n === "body" }));
      report.push(`${key}: rows ${ex.profile.half.length}, cap rows ${ex.capRows}, px/in ${ex.pxPerIn.toFixed(1)}, height ${(ex.profile.half.length / ex.pxPerIn).toFixed(2)}″, width ${(2 * Math.max(...ex.profile.half) / ex.pxPerIn).toFixed(2)}″${stats ? `, q ${q.toFixed(2)}` : ""}`);
      if (dbgDir) debugOverlay(dbgDir, key, ex);
    }
    cores[key] = { label: cfg.label, m: cfg.cube ? "model" : cfg.ai ? "cutaway" : "traced", sym: asym ? "mirror" : cfg.cube ? "3fold" : "rot", parts: centreParts(parts) };
  }
  // Hammer (one image per ball, profiles from format 1)
  for (const [key, old] of Object.entries(OLD.cores)) {
    if (cores[key] || !HAMMER_OF[key]) continue;
    const [mk, over] = HAMMER_OF[key], def = { ...HAMMER_MODELS[mk], ...(over || {}) };
    cores[key] = { label: old.label, m: "image", model: def.label, sym: def.asym ? "mirror" : def.poly ? `${def.poly}fold` : "rot", parts: centreParts(modelCore(def)) };
  }
  const balls = {}; for (const [k, v] of Object.entries(OLD.balls)) if (cores[v]) balls[k] = v;
  const data = {
    version: 2,
    updated: new Date().toISOString().slice(0, 10),
    source: "Storm Products の360°コア画像（正面図から回転体として算出）、AIシリーズの断面入り画像、Hammer のコア画像。どれもない場合はコアの種類・RG・Diffから形の系統を選んで推定",
    note: "外形のみ（表示用）。寸法はインチ、z はPIN側が正。慣性値はメーカー公表のRG・Diffを使う。",
    units: "in",
    angles: NA,
    methods: { traced: "公式360°画像から算出", cutaway: "公式の断面入り画像から推定", image: "公式のコア画像（1方向）から推定", model: "公式画像をもとに形を作成", estimate: "コアの種類・RG・Diffから推定" },
    cores, balls,
    families: { pancake: "低Diffの円盤形", bulb: "電球形（首と底のキャップ）", wing: "ウイング形（中間軸方向に張り出し）", inverted: "逆さ形（PIN側が大きい卵形）" }
  };
  const js = "/* Generated by tools/core-shapes/build.js: core outer shapes (inches) from the makers' official core images, or parametric estimates. See docs/CORE-SHAPES.md. */\n" +
    "window.CORE_SHAPES = " + JSON.stringify(data) + ";\n" +
    "/** Parametric core for a ball without a core image (estimate): {family, H, W, parts}. */\n" +
    "window.CORE_SHAPES.parametric = " + L.parametricCore.toString().replace(/^function parametricCore/, "function") + ";\n";
  fs.writeFileSync(OUT, js);
  console.log(report.join("\n"));
  console.log("wrote", OUT, (js.length / 1024).toFixed(0) + " KB", Object.keys(cores).length, "cores", Object.keys(balls).length, "balls");
}

/** Debug: frame 0 with the extracted outline (red) and cap split (blue). */
function debugOverlay(dir, key, ex) {
  fs.mkdirSync(dir, { recursive: true });
  const { img, profile: pf, capRows, core } = ex, { width: w, height: h, data } = img;
  const out = Buffer.alloc(w * h * 3);
  for (let i = 0; i < w * h; i++) { const a = data[i * 4 + 3] / 255; for (let c = 0; c < 3; c++) out[i * 3 + c] = Math.round(data[i * 4 + c] * a + 70 * (1 - a)); if (core[i] && !(i % 7)) { out[i * 3 + 1] = 255; } }
  pf.half.forEach((hw, j) => {
    const y = pf.top + j; for (const x of [Math.round(pf.axisX - hw), Math.round(pf.axisX + hw)]) for (let d = -1; d <= 1; d++) { const xx = x + d; if (xx >= 0 && xx < w) { const o = (y * w + xx) * 3; out[o] = 255; out[o + 1] = 0; out[o + 2] = 0; } }
  });
  if (capRows) { const y = pf.top + pf.half.length - capRows; for (let x = 0; x < w; x++) { const o = (y * w + x) * 3; out[o] = 0; out[o + 1] = 80; out[o + 2] = 255; } }
  fs.writeFileSync(path.join(dir, key + ".ppm"), Buffer.concat([Buffer.from(`P6 ${w} ${h} 255\n`), out]));
}

if (require.main === module) main();
module.exports = { CORES, RED, extract, sectionRows, finishPart, cubeCore, modelCore, HAMMER_MODELS, toSlices, centreParts };
