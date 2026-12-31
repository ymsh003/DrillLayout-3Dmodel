"use strict";
/*
 * Checks one parsed maker record before it may enter the catalog.
 * Hard limits reject a value (a parser picked up the wrong number); the USBC
 * limits (13 lb and up: RG 2.447–2.813″, Diff ≤ 0.060″) only warn, because a
 * maker may publish a light-weight value outside them.
 */
const { clean, coverTypeOf } = require("../../../js/catalog.js");
const { official } = require("./image.js");

const HARD = { rg: [2.30, 2.95], diff: [0, 0.080], intDiff: [0, 0.040], weight: [6, 16] };
const USBC = { rg: [2.447, 2.813], diff: 0.060 };
const TEXT = ["sku", "cover", "surface", "color", "core", "hardness"];

/** → {record | null, errors: [..], warnings: [..]} */
function validate(r) {
  const errors = [], warnings = [];
  const brand = String(r.brand || "").trim(), name = String(r.name || "").replace(/\s+/g, " ").trim();
  if (!brand) errors.push("メーカー名なし");
  if (!name) errors.push("ボール名なし");
  else if (name.length > 60 || /[.!?。]\s+\S/.test(name)) errors.push(`ボール名が文章になっている: "${name.slice(0, 40)}…"`);
  const specs = {};
  for (const [wk, v] of Object.entries(r.specsByWeight || {})) {
    const w = Number(wk);
    if (!Number.isInteger(w) || w < HARD.weight[0] || w > HARD.weight[1]) { warnings.push(`重さ ${wk} lb は対象外として除外`); continue; }
    const rg = +v.rg, diff = v.diff == null || v.diff === "" ? NaN : +v.diff, intDiff = v.intDiff == null || v.intDiff === "" ? 0 : +v.intDiff;
    const bad = [];
    if (!Number.isFinite(rg) || rg < HARD.rg[0] || rg > HARD.rg[1]) bad.push(`RG ${v.rg}`);
    if (!Number.isFinite(diff) || diff < HARD.diff[0] || diff > HARD.diff[1]) bad.push(`Diff ${v.diff}`);
    if (!Number.isFinite(intDiff) || intDiff < HARD.intDiff[0] || intDiff > HARD.intDiff[1]) bad.push(`中間Diff ${v.intDiff}`);
    if (bad.length) { warnings.push(`${w} lb：範囲外の値を除外（${bad.join("・")}）`); continue; }
    if (w >= 13 && (rg < USBC.rg[0] || rg > USBC.rg[1])) warnings.push(`${w} lb：RG ${rg} はUSBCの範囲外`);
    if (w >= 13 && diff > USBC.diff) warnings.push(`${w} lb：Diff ${diff} はUSBCの上限超え`);
    specs[w] = intDiff > 0 ? { rg: round(rg), diff: round(diff), intDiff: round(intDiff) } : { rg: round(rg), diff: round(diff) };
  }
  if (!Object.keys(specs).length) errors.push("RG・Diffの有効な値なし");
  if (errors.length) return { record: null, errors, warnings };
  const out = { brand, name };
  for (const k of TEXT) { const raw = String(r[k] || "").trim(), c = clean(raw); if (c) out[k] = c; else if (raw) warnings.push(`${k} を除外（文章が混入）`); }
  const asym = r.coreType === "asymmetric" || Object.values(specs).some(s => s.intDiff > 0);
  out.coreType = asym ? "asymmetric" : "symmetric";
  if (out.cover) out.coverType = coverTypeOf(out.cover);
  for (const k of ["releaseDate", "sourceLabel", "sourceUrl", "line", "status"]) if (r[k]) out[k] = String(r[k]).trim();
  if (r.image) { const u = official(r.image); if (u) out.image = u; else warnings.push("画像URLを除外（公式の画像サーバーではない）"); }
  out.specsByWeight = specs;
  return { record: out, errors, warnings };
}
const round = v => Math.round(v * 10000) / 10000;

module.exports = { validate, HARD, USBC };
