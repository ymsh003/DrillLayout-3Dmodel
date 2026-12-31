"use strict";
/*
 * Spec blocks shared by the Brunswick-group pages (Craft CMS and Shopify themes):
 * a "Core Numbers" table in either orientation
 *   by row:    Weight | RG | DIFF | ASY | 16 lb | 2.517 | 0.047 | … | 15 lb | …
 *   by column: 16 lb | 15 lb | … | RG | 2.515 | 2.502 | … | DIFF | … | ASY | …
 * and label / value pairs ("Part Number", "Core", "Coverstock", …).
 */
const { cells } = require("./text.js");

const isW = c => /^\d{1,2}\s*(?:lb|lbs|#)\.?$/i.test(c);
const isV = c => /^\d?\.\d{2,4}$/.test(c);
const col = l => (/^RG$/i.test(l) ? "rg" : /^DIFF/i.test(l) ? "diff" : /^(ASY|ASYM|MB|PSA|INT)/i.test(l) ? "intDiff" : null);
const LABELS = { "part number": "sku", color: "color", core: "core", coverstock: "cover", finish: "surface", "release date": "releaseDate", level: "line", performance: "line" };

function coreNumbers(c) {
  const i = c.findIndex(x => /^core numbers$/i.test(x));
  if (i < 0) return null;
  const specs = {};
  let j = i + 1;
  if (/^weight$/i.test(c[j] || "")) {                 // by row
    const head = []; j++;
    while (j < c.length && col(c[j])) head.push(col(c[j++]));
    while (j < c.length && isW(c[j])) {
      const w = parseInt(c[j++], 10), row = {};
      for (const h of head) { if (!isV(c[j] || "")) break; row[h] = parseFloat(c[j++]); }
      if (row.rg) specs[w] = row;
    }
  } else {                                            // by column
    const ws = [];
    while (j < c.length && isW(c[j])) ws.push(parseInt(c[j++], 10));
    while (j < c.length && col(c[j])) {
      const h = col(c[j++]); let k = 0;
      while (j < c.length && isV(c[j]) && k < ws.length) { (specs[ws[k]] = specs[ws[k]] || {})[h] = parseFloat(c[j++]); k++; }
    }
    for (const w of Object.keys(specs)) if (!specs[w].rg) delete specs[w];
  }
  for (const s of Object.values(specs)) if (!(s.intDiff > 0)) delete s.intDiff;
  return Object.keys(specs).length ? specs : null;
}

function labelled(c) {
  const f = {};
  const s = c.findIndex(x => /^(spec table|specifications|ball specs)$/i.test(x));
  const from = s >= 0 ? s + 1 : 0, to = s >= 0 ? Math.min(c.length - 1, s + 50) : c.length - 1;
  for (let k = from; k < to; k++) { const key = LABELS[c[k].toLowerCase()]; if (key && !f[key] && !LABELS[c[k + 1].toLowerCase()]) f[key] = c[++k]; }
  return f;
}

/** → {specs, fields} from a product page, or null without a Core Numbers table. */
function parsePage(html) {
  const c = cells(html), specs = coreNumbers(c);
  return specs ? { specs, fields: labelled(c) } : null;
}

module.exports = { parsePage, coreNumbers, labelled };
