// Core outer shapes (js/data/core-shapes.js, format 2) and the generator in tools/core-shapes/.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs"), os = require("os"), path = require("path"), zlib = require("zlib");

global.window = global.window || {};
require("../js/data/core-shapes.js");
require("../js/data/ball-spec-catalog.js");
const CS = window.CORE_SHAPES;
const L = require("../tools/core-shapes/lib.js");
const PR = require("../tools/core-shapes/profile.js");
const B = require("../tools/core-shapes/build.js");
const { decodePNG } = require("../tools/core-shapes/png.js");

const rowsOf = part => part.s || part.p.map(r => [r]);
const BALL_R = 4.25;

// ---------------------------------------------------------------- data integrity
test("format 2: every ball maps to an existing core, every core has parts", () => {
  assert.equal(CS.version, 2);
  assert.ok(Object.keys(CS.balls).length >= 70, "the old ball keys are kept");
  for (const [ball, key] of Object.entries(CS.balls)) assert.ok(CS.cores[key], `${ball} → ${key} exists`);
  for (const [key, c] of Object.entries(CS.cores)) {
    assert.ok(typeof c.label === "string" && c.label, `${key} label`);
    assert.ok(CS.methods[c.m], `${key} method ${c.m}`);
    assert.ok(Array.isArray(c.parts) && c.parts.length >= 1, `${key} parts`);
    assert.ok(c.parts.some(p => p.n === "body"), `${key} has a body`);
  }
});

test("radii are finite, sizes plausible (inches), every part inside the ball", () => {
  for (const [key, c] of Object.entries(CS.cores)) {
    let top = -9, bot = 9, wmax = 0;
    for (const part of c.parts) {
      const [z0, z1] = part.z;
      assert.ok(Number.isFinite(z0) && Number.isFinite(z1) && z0 > z1, `${key}/${part.n} z`);
      top = Math.max(top, z0); bot = Math.min(bot, z1);
      const rows = rowsOf(part);
      assert.ok(rows.length >= 2, `${key}/${part.n} slices`);
      if (part.s) assert.ok(part.s.every(r => r.length === part.s[0].length), `${key}/${part.n} angles`);
      for (const r of rows.flat()) {
        assert.ok(Number.isFinite(r) && r >= 0 && r < 3.2, `${key}/${part.n} radius ${r}`);
        wmax = Math.max(wmax, 2 * r);
        assert.ok(Math.hypot(r, Math.max(Math.abs(z0), Math.abs(z1))) < BALL_R - 0.15, `${key}/${part.n} inside the ball`);
      }
      if (part.c) assert.ok(part.c.length === 3 && part.c.every(v => v >= 0 && v <= 255), `${key}/${part.n} colour`);
      if (part.a != null) assert.ok(part.a > 0 && part.a <= 1, `${key}/${part.n} alpha`);
    }
    const H = top - bot;
    const pancake = /3_Piece/.test(key);
    assert.ok(pancake ? H > 1 && H < 2.5 : H > 2.4 && H <= 6.3, `${key} height ${H.toFixed(2)}″`);
    assert.ok(wmax > 2 && wmax <= 5.7, `${key} width ${wmax.toFixed(2)}″`);
  }
});

test("symmetry: lathe parts, 'rot' cores round, 'mirror' cores mirrored, cube 3-fold", () => {
  for (const [key, c] of Object.entries(CS.cores)) {
    for (const part of c.parts) {
      if (!part.s) continue;
      const s = part.s, NA = s[0].length;
      if (c.sym === "rot") assert.ok(L.asymmetry(s) < 0.02, `${key} rotationally symmetric`);
      if (c.sym === "mirror") for (const row of s) for (let k = 0; k < NA; k++) assert.ok(Math.abs(row[k] - row[(NA - k) % NA]) < 0.03, `${key} mirror`);
      if (c.sym === "3fold") for (const row of s) for (let k = 0; k < NA; k++) assert.ok(Math.abs(row[k] - row[(k + NA / 3) % NA]) < 0.02, `${key} 3-fold`);
    }
  }
});

test("a ball the maker calls symmetric never gets an asymmetric (winged) core", () => {
  const cat = {}; for (const b of window.BALL_SPEC_CATALOG.balls) cat[`${b.brand}|${b.name}`] = b;
  for (const [ball, key] of Object.entries(CS.balls)) {
    const b = cat[ball]; if (!b || b.coreType !== "symmetric") continue;
    assert.notEqual(CS.cores[key].sym, "mirror", `${ball} (${key})`);
  }
});

// ---------------------------------------------------------------- parametric families
test("parametric families follow core type, Diff and intDiff", () => {
  const P = CS.parametric;
  assert.equal(typeof P, "function");
  const pan = P({ coreType: "symmetric", rg: 2.68, diff: 0.006 });
  const lo = P({ coreType: "symmetric", rg: 2.56, diff: 0.025 }), hi = P({ coreType: "symmetric", rg: 2.48, diff: 0.055 });
  const wing = P({ coreType: "asymmetric", rg: 2.5, diff: 0.054, intDiff: 0.018 }), inv = P({ coreType: "asymmetric", rg: 2.5, diff: 0.05, intDiff: 0.006 });
  assert.equal(pan.family, "pancake"); assert.equal(lo.family, "bulb"); assert.equal(wing.family, "wing"); assert.equal(inv.family, "inverted");
  assert.ok(hi.H > lo.H, "more Diff → taller");
  assert.ok(lo.H >= 4.4 && hi.H <= 6.0 && pan.H < 2.5);
  for (const e of [pan, lo, hi, wing, inv]) for (const p of e.parts) for (const r of rowsOf(p).flat()) assert.ok(Number.isFinite(r) && r >= 0 && r < 3);
  assert.ok(L.asymmetry(lo.parts[0].s) < 1e-9, "symmetric family is round");
  const NA = wing.parts[0].s[0].length, reach = k => Math.max(...wing.parts[0].s.map(r => r[k]));
  assert.ok(reach(0) > 1.4 * reach(NA / 4), "wings along the intermediate axis (angle 0)");
  const ireach = k => Math.max(...inv.parts[0].s.map(r => r[k]));
  assert.ok(ireach(0) > ireach(NA / 4), "inverted: wider along the intermediate axis");
});

// ---------------------------------------------------------------- generator on a synthetic silhouette
function encodePNG(w, h, rgba) {
  const raw = Buffer.alloc(h * (w * 4 + 1));
  for (let y = 0; y < h; y++) { raw[y * (w * 4 + 1)] = 0; Buffer.from(rgba.buffer, y * w * 4, w * 4).copy(raw, y * (w * 4 + 1) + 1); }
  const chunk = (name, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const nd = Buffer.concat([Buffer.from(name), data]); const crc = Buffer.alloc(4); crc.writeUInt32BE(zlib.crc32(nd) >>> 0); return Buffer.concat([len, nd, crc]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk("IHDR", ihdr), chunk("IDAT", zlib.deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}
// a vase: rod (PIN) on top, a body of revolution r(y), a red cap at the bottom, a faint floor shadow
const W = 400, Hh = 440, AX = 200, TOP = 60, BODY = 300, CAP = 40;
const vaseR = y => 70 + 60 * Math.sin(Math.PI * Math.min(1, y / BODY) * 0.9);   // y from the body top
function syntheticImage() {
  const px = new Uint8Array(W * Hh * 4);
  const put = (x, y, r, g, b, a) => { const i = (y * W + x) * 4; px[i] = r; px[i + 1] = g; px[i + 2] = b; px[i + 3] = a; };
  for (let y = 20; y < TOP; y++) for (let x = AX - 6; x < AX + 6; x++) put(x, y, 240, 220, 30, 255);           // PIN rod
  for (let y = 0; y < BODY; y++) { const r = vaseR(y); for (let x = Math.ceil(AX - r); x < AX + r; x++) put(x, TOP + y, 200, 202, 205, 255); }
  for (let y = 0; y < CAP; y++) for (let x = AX - 80; x < AX + 80; x++) put(x, TOP + BODY + y, 190, 30, 28, 255);
  for (let y = TOP + BODY + CAP; y < TOP + BODY + CAP + 8; y++) for (let x = AX - 120; x < AX + 120; x++) put(x, y, 0, 0, 0, 90); // shadow
  return encodePNG(W, Hh, px);
}

test("PNG decoder round-trips", () => {
  const img = decodePNG(syntheticImage());
  assert.equal(img.width, W); assert.equal(img.height, Hh);
  const i = ((TOP + 10) * W + AX) * 4; assert.deepEqual(Array.from(img.data.subarray(i, i + 4)), [200, 202, 205, 255]);
});

test("profile of a synthetic silhouette: PIN stripped, half widths match, cap found", () => {
  const img = decodePNG(syntheticImage()), fg = PR.maskOf(img, (r, g, b, a) => a >= 235);
  const pf = PR.profileOf(fg, W, Hh);
  assert.ok(Math.abs(pf.axisX - AX) <= 0.5, `axis ${pf.axisX}`);
  assert.ok(Math.abs(pf.top - TOP) <= 1, `top ${pf.top}`);
  assert.equal(pf.bottom, TOP + BODY + CAP - 1, "the half-transparent shadow is not part of the silhouette");
  for (const y of [5, 80, 150, 250]) assert.ok(Math.abs(pf.half[pf.top === TOP ? y : y + TOP - pf.top] - vaseR(y)) <= 1.5, `half width at ${y}`);
  const capM = PR.maskOf(img, (r, g, b, a) => a >= 235 && B.RED(r, g, b));
  const fr = PR.rowFraction(fg, capM, W, pf.top, pf.bottom);
  assert.ok(fr[fr.length - 5] > 0.9 && fr[100] === 0);
});

test("extract + finishPart on the synthetic image: a lathe body and a cap, scaled to the given height", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "coreshape-")), key = "T_Vase";
  fs.mkdirSync(path.join(dir, key)); fs.writeFileSync(path.join(dir, key, "00000.png"), syntheticImage());
  const ex = B.extract(dir, key, { label: "Vase", cap: B.RED, H: 5.0 });
  const names = ex.parts.map(p => p.n); assert.deepEqual(names, ["body", "cap"]);
  const total = ex.parts[0].z[0] - ex.parts[1].z[1];
  assert.ok(Math.abs(total - 5.0) < 0.05, `height ${total}`);
  const capH = ex.parts[1].z[0] - ex.parts[1].z[1];
  assert.ok(Math.abs(capH - 5.0 * CAP / (BODY + CAP)) < 0.12, `cap height ${capH}`);
  const body = B.finishPart(ex.parts[0], {}), cap = B.finishPart(ex.parts[1], {});
  assert.ok(body.p && body.p.length >= 20 && cap.p.length >= 4);
  const k = 5.0 / (BODY + CAP);  // inches per pixel
  const mid = body.p[Math.floor(body.p.length / 2)];
  assert.ok(Math.abs(mid - vaseR(BODY / 2) * k) < 0.06, `mid radius ${mid} vs ${(vaseR(BODY / 2) * k).toFixed(3)}`);
  assert.ok(Math.abs(cap.p[1] - 80 * k) < 0.05, "cap radius");
  const parts = B.centreParts([body, cap]);
  assert.ok(Math.abs(parts[0].z[0] + parts[1].z[1]) < 1e-9, "centred on the ball centre");
  fs.rmSync(dir, { recursive: true, force: true });
});

test("asymmetric sections: wider along angle 0, wings become plates, symmetric helpers", () => {
  const rows = [...Array(10).fill(1), ...Array(6).fill(2.2), ...Array(14).fill(1)];
  const s = B.sectionRows(rows, { asym: true, q: 0.7, wings: true }), NA = s[0].length;
  assert.ok(Math.abs(s[12][0] - 2.2) < 1e-6, "wing reach along angle 0");
  assert.ok(s[12][NA / 4] < 1, "wing is thin across");
  assert.ok(Math.abs(s[2][NA / 4] - 0.7) < 1e-6, "body depth = q × width");
  const e = B.sectionRows([1, 1.2], { asym: true, q: 0.8 });
  assert.ok(e[0][0] === 1 && Math.abs(e[0][NA / 4] - 0.8) < 1e-9);
  // cleaning helpers
  const noisy = [[1, 1, 1, 1], [1, 3, 1, 1], [1, 1, 1, 1]];
  assert.ok(L.despike(noisy, 1.1)[1][1] <= 1.1 + 1e-9, "spike removed");
  assert.ok(L.asymmetry(L.rotSym([[1, 2, 1, 2]])) === 0);
  const m = L.mirrorSym([[1, 2, 3, 4]], 1); assert.equal(m[0][1], m[0][3]);
  const c = B.cubeCore(2.9); assert.ok(L.asymmetry(c.s) > 0.05, "cube is not round");
  for (const def of Object.values(B.HAMMER_MODELS)) for (const p of B.modelCore(def)) for (const r of rowsOf(p).flat()) assert.ok(Number.isFinite(r) && r >= 0);
});
