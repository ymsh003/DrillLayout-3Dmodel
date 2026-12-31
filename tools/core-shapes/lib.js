"use strict";
/**
 * Pure functions of the core-shape generator (no I/O). Used by build.js and tests/core-shapes.test.js.
 *
 * Note on the source images: the maker's 360° viewer does not turn the weight block about a fixed
 * vertical axis — it tumbles (the PIN tips toward the viewer, then sideways), and the PIN's path is
 * not even an ellipse, so the frames cannot be combined by silhouette intersection about one axis.
 * Frame 0 is a clean front view with the PIN straight up; build.js measures that (profile.js).
 */
const V = {
  add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
  sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  scale: (a, s) => [a[0] * s, a[1] * s, a[2] * s],
  dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  norm: a => Math.hypot(a[0], a[1], a[2]),
  unit: a => { const n = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / n, a[1] / n, a[2] / n]; }
};

// ---------------------------------------------------------------- cleaning of slice grids
const wrap = (k, n) => ((k % n) + n) % n;
const median = a => { const b = a.slice().sort((x, y) => x - y); return b.length % 2 ? b[b.length >> 1] : (b[b.length / 2 - 1] + b[b.length / 2]) / 2; };

/** Remove spikes: a radius above `k`× the median of its 3×3 neighbourhood (slices × angles) is pulled to it. */
function despike(s, k = 1.12) {
  const NS = s.length, NA = s[0].length;
  return s.map((row, i) => row.map((v, j) => {
    const nb = []; for (let di = -1; di <= 1; di++) { const ii = i + di; if (ii < 0 || ii >= NS) continue; for (let dj = -1; dj <= 1; dj++) nb.push(s[ii][wrap(j + dj, NA)]); }
    const m = median(nb); return v > m * k ? m * k : v < m / k ? m / k : v;
  }));
}

/** Separable smoothing with weights [w,1-2w,w] around the angle (wrap) and along the slices (clamped). */
function smooth(s, { wa = 0.25, ws = 0.2, passes = 1 } = {}) {
  let r = s.map(x => x.slice());
  const NS = r.length, NA = r[0].length;
  for (let p = 0; p < passes; p++) {
    r = r.map(row => row.map((v, j) => wa * row[wrap(j - 1, NA)] + (1 - 2 * wa) * v + wa * row[wrap(j + 1, NA)]));
    r = r.map((row, i) => row.map((v, j) => {
      const a = i > 0 ? r[i - 1][j] : v, b = i < NS - 1 ? r[i + 1][j] : v; return ws * a + (1 - 2 * ws) * v + ws * b;
    }));
  }
  return r;
}

/** Exact rotational symmetry: every slice becomes a circle of its mean radius (area-preserving). */
function rotSym(s) { return s.map(row => { const m = Math.sqrt(row.reduce((a, v) => a + v * v, 0) / row.length); return row.map(() => m); }); }
/** n-fold symmetry about the axis (e.g. 3 for a cube standing on a corner). */
function nfoldSym(s, n) {
  const NA = s[0].length, step = NA / n;
  if (!Number.isInteger(step)) throw new Error("angles must be divisible by n");
  return s.map(row => row.map((v, j) => { let a = 0; for (let q = 0; q < n; q++) a += row[wrap(j + q * step, NA)]; return a / n; }));
}
/** Mirror symmetry about the planes through angle 0 and angle 90° (the wing plane and its normal). */
function mirrorSym(s, planes = 2) {
  const NA = s[0].length;
  return s.map(row => row.map((v, j) => {
    const vals = [v, row[wrap(-j, NA)]];
    if (planes > 1) vals.push(row[wrap(NA / 2 - j, NA)], row[wrap(NA / 2 + j, NA)]);
    return vals.reduce((a, b) => a + b, 0) / vals.length;
  }));
}
/** Relative deviation from rotational symmetry (max over slices of (max-min)/mean of the slice). */
function asymmetry(s) {
  let w = 0; for (const row of s) { const m = row.reduce((a, b) => a + b, 0) / row.length; if (m > 1e-6) w = Math.max(w, (Math.max(...row) - Math.min(...row)) / m); }
  return w;
}

/** Resample a slice grid to NS slices (linear along the axis). */
function resampleSlices(s, NS) {
  const n = s.length;
  return Array.from({ length: NS }, (_, i) => {
    const t = NS === 1 ? 0 : i / (NS - 1) * (n - 1), a = Math.floor(t), b = Math.min(n - 1, a + 1), f = t - a;
    return s[a].map((v, j) => v * (1 - f) + s[b][j] * f);
  });
}

/** Volume of a slice grid (slices evenly spaced over height h; polygon area per slice). */
function volumeOf(s, h) {
  const NA = s[0].length, dt = 2 * Math.PI / NA;
  return s.reduce((acc, row) => acc + row.reduce((a, r, j) => a + 0.5 * r * row[(j + 1) % NA] * Math.sin(dt), 0), 0) * h / s.length;
}

// ---------------------------------------------------------------- modelled shapes (from one image)
/** Smooth profile through control points [[u, r], …] (u ascending 0…1): smoothstep between points. */
function profileFn(pts) {
  return u => {
    if (u <= pts[0][0]) return pts[0][1];
    for (let i = 1; i < pts.length; i++) if (u <= pts[i][0]) { const [u0, r0] = pts[i - 1], [u1, r1] = pts[i], t = (u - u0) / (u1 - u0 || 1); return r0 + (r1 - r0) * t * t * (3 - 2 * t); }
    return pts[pts.length - 1][1];
  };
}
/** Radius of a superellipse section of half axes a (angle 0) and b at angle t; e = 2 is an ellipse. */
function superR(a, b, e, t) { const c = Math.abs(Math.cos(t)), s = Math.abs(Math.sin(t)); return 1 / Math.pow(Math.pow(c / a, e) + Math.pow(s / b, e), 1 / e); }
/** Regular n-gon section (flat sides) of circumradius-ish r. */
function polyR(r, n, t, rot = 0) { const a = Math.PI / n; const d = ((t - rot) % (2 * a) + 2 * a) % (2 * a) - a; return r * Math.cos(a) / Math.cos(d); }
/** Slices × angles of the outer boundary of `inside(x, y, z)` between z0 > z1 (march in from rmax). */
function sampleShape(inside, z0, z1, NS, NA, rmax, steps = 240) {
  const s = [];
  for (let i = 0; i < NS; i++) {
    const z = z0 - (i + 0.5) / NS * (z0 - z1), row = [];
    for (let k = 0; k < NA; k++) {
      const t = 2 * Math.PI * k / NA, c = Math.cos(t), sn = Math.sin(t); let r = 0;
      for (let m = 0; m <= steps; m++) { const rr = rmax * (1 - m / steps); if (inside(c * rr, sn * rr, z)) { r = rr; break; } }
      row.push(r);
    }
    s.push(row);
  }
  return s;
}

// ---------------------------------------------------------------- parametric families (inches)
/**
 * Parametric core for a ball with no core image (an estimate). Self-contained: build.js copies it
 * into js/data/core-shapes.js as CORE_SHAPES.parametric, where the 3D view calls it.
 * Input {coreType, rg, diff, intDiff}; output {family, H, W, parts} with parts in inches along the
 * PIN axis (z0 > z1, + toward the PIN), `s` = slices × angles, angle 0 = intermediate axis.
 * Heuristics:
 *  - Diff < 0.015 → "pancake" (a disc: polyester / spare balls; almost no Diff).
 *  - symmetric → "bulb": dome, neck and a flip-block cap at the bottom.
 *  - asymmetric, intDiff/Diff ≥ 0.25 → "wing": a core with two lobes along the intermediate axis.
 *  - asymmetric, weaker → "inverted": an egg with the big end toward the PIN, wider along the
 *    intermediate axis.
 *  - height 4.4″ at Diff 0.015 → 6.0″ at 0.065 (a taller block → more Diff); width grows as the
 *    RG falls (mass nearer the centre).
 */
function parametricCore(spec, NS, NA) {
  spec = spec || {}; NS = NS || 30; NA = NA || 32;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), lerp = (a, b, t) => a + (b - a) * t;
  const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const d = clamp(Number(spec.diff) || 0.04, 0.003, 0.07), rg = clamp(Number(spec.rg) || 2.55, 2.4, 2.85);
  const asym = spec.coreType && spec.coreType !== "symmetric" && Number(spec.intDiff) > 0;
  const ratio = asym ? clamp(Number(spec.intDiff) / d, 0, 0.45) : 0;
  const family = d < 0.015 ? "pancake" : !asym ? "bulb" : ratio >= 0.25 ? "wing" : "inverted";
  const H = family === "pancake" ? lerp(1.1, 2.0, (d - 0.003) / 0.012) : lerp(4.4, 6.0, clamp((d - 0.015) / 0.05, 0, 1));
  const W = family === "pancake" ? lerp(4.4, 3.8, (d - 0.003) / 0.012) : clamp(3.5 + (2.56 - rg) * 3, 3.2, 4.4);
  const capH = family === "pancake" ? 0 : 0.42, top = H / 2, capTop = -H / 2 + capH;
  const R = W / 2;
  // inside test of the block (not the cap) at (x along the intermediate axis, y, z)
  let inside;
  if (family === "pancake") {
    inside = (x, y, z) => Math.pow(Math.hypot(x, y) / R, 4) + Math.pow(z / (H / 2), 4) <= 1;
  } else if (family === "bulb") {
    const neck = lerp(0.58, 0.40, clamp((d - 0.015) / 0.05, 0, 1));
    const prof = u => { // u = 0 at the top … 1 at the cap
      const dome = Math.pow(Math.max(0, 1 - Math.pow((0.46 - Math.min(u, 0.46)) / 0.46, 2)), 0.5);
      const belly = u < 0.46 ? dome : lerp(1, neck, sstep(0.46, 0.82, u));
      return u > 0.82 ? lerp(neck, neck * 1.18, sstep(0.82, 1, u)) : belly;
    };
    inside = (x, y, z) => { const u = (top - z) / (top - capTop); return u >= 0 && u <= 1 && Math.hypot(x, y) <= R * prof(u); };
  } else if (family === "wing") {
    // a rounded column with two wings along the intermediate axis in its upper half
    const rb = R * 0.54, zl = H * 0.13, lx = R * (0.74 + 0.5 * (ratio - 0.25)), lr = [R * 0.62, R * 0.32, H * 0.16];
    const hub = (x, y, z) => {
      const u = (top - z) / (top - capTop); if (u < 0 || u > 1) return false;
      const taper = u < 0.16 ? Math.sqrt(Math.max(0, 1 - Math.pow((0.16 - u) / 0.16, 2))) : u > 0.75 ? lerp(1, 0.78, (u - 0.75) / 0.25) : 1;
      return Math.hypot(x, y * 1.05) <= rb * taper;
    };
    const lobe = (x, y, z) => { const ax = Math.abs(x); if (ax < rb * 0.5) return false; return Math.pow((ax - lx) / lr[0], 2) + Math.pow(y / lr[1], 2) + Math.pow((z - zl + 0.25 * (ax - lx)) / lr[2], 2) <= 1; };
    inside = (x, y, z) => hub(x, y, z) || lobe(x, y, z);
  } else {
    const q = 1 / (1 + 1.2 * ratio);
    const prof = u => { // egg: big end up
      const e = Math.sin(Math.PI * Math.pow(clamp(u, 0, 1), 0.78));
      return Math.max(0.5 * sstep(0.85, 1, u), e) * (u > 0.7 ? lerp(1, 0.82, sstep(0.7, 1, u)) : 1);
    };
    inside = (x, y, z) => { const u = (top - z) / (top - capTop); return u >= 0 && u <= 1 && Math.hypot(x, y / q) <= R * prof(u); };
  }
  const rmax = R * 2.2, s = [];
  for (let i = 0; i < NS; i++) {
    const z = top - (i + 0.5) / NS * (top - capTop), row = [];
    for (let k = 0; k < NA; k++) {
      const t = 2 * Math.PI * k / NA, c = Math.cos(t), sn = Math.sin(t);
      let r = 0; // outermost boundary along the ray
      for (let m = 0; m <= 220; m++) { const rr = rmax * (1 - m / 220); if (inside(c * rr, sn * rr, z)) { r = rr; break; } }
      row.push(Math.round(r * 100) / 100);
    }
    s.push(row);
  }
  const parts = [{ name: "body", z: [top, capTop], s }];
  if (capH) {
    const capR = Math.round(R * (family === "wing" ? 0.48 : 0.6) * 100) / 100;
    parts.push({ name: "cap", z: [capTop, -H / 2], p: [capR, capR, capR, Math.round(capR * 0.94 * 100) / 100] });
  }
  return { family, H, W, parts };
}

module.exports = {
  profileFn, superR, polyR, sampleShape,
  V, despike, smooth, rotSym, nfoldSym, mirrorSym, asymmetry,
  resampleSlices, volumeOf, parametricCore, median
};
