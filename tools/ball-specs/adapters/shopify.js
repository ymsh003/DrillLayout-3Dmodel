"use strict";
/*
 * Brunswick-group brands on Shopify: Hammer, Track, Columbia 300, Ebonite.
 * /products.json lists every product. Hammer writes the values in the description
 * ("BALL SPECS" list and "15 lb - RG (2.474) DIFF (0.053) ASY (0.016)" lines); the
 * others show a "Core Numbers" table on the product page, which is then fetched.
 */
const { inline } = require("../lib/text.js");
const { parsePage } = require("../lib/table.js");
const { official, ogImage } = require("../lib/image.js");

const SITES = [
  { brand: "Hammer", host: "https://hammerbowling.com" },
  { brand: "Track Inc.", host: "https://trackbowling.com" },
  { brand: "Columbia 300", host: "https://columbia300.com" },
  { brand: "Ebonite", host: "https://ebonite.com" }
];
const LABELS = { "part number": "sku", color: "color", core: "core", coverstock: "cover", finish: "surface", "release date": "releaseDate", performance: "line" };
const WEIGHT_RX = /(\d{1,2})\s*(?:lb|lbs|#)\.?\s*[-–:]?\s*RG\s*[:(]?\s*(\d?\.\d+)\)?\s*(?:DIFF|DIFFERENTIAL)\s*[:(]?\s*(\d?\.\d+)\)?(?:\s*(?:ASY|ASYM|PSA|MB|INT\.?(?:ERMEDIATE)?\s*(?:DIFF)?)\s*[:(]?\s*(\d?\.\d+)\)?)?/gi;

/** Values written in the product description (Hammer). */
function parseBody(html) {
  const f = {};
  for (const m of String(html || "").matchAll(/<li[^>]*>([\s\S]*?)<\/li>/gi)) {
    const lab = /<strong[^>]*>([\s\S]*?)<\/strong>/i.exec(m[1]); if (!lab) continue;
    const k = inline(lab[1]).toLowerCase().replace(/[:\s]+$/, "");
    if (LABELS[k] && !f[k]) f[LABELS[k]] = inline(m[1].replace(lab[0], ""));
  }
  const specs = {};
  for (const m of inline(html).matchAll(WEIGHT_RX)) {
    const w = +m[1]; if (specs[w]) continue;
    specs[w] = { rg: parseFloat(m[2]), diff: parseFloat(m[3]) };
    if (m[4] && parseFloat(m[4]) > 0) specs[w].intDiff = parseFloat(m[4]);
  }
  return { fields: f, specs };
}
const isBall = p => (p.tags || []).some(t => /^(new |retired )?balls?$/i.test(String(t).trim())) || /\bball\b/i.test(p.product_type || "");
const retired = p => (p.tags || []).some(t => /retired/i.test(t));

const firstImage = p => official(((p.images || [])[0] || {}).src || "");
function record(site, p, url, specs, fields, html) {
  const asym = Object.values(specs).some(s => s.intDiff > 0);
  return { brand: site.brand, name: inline(p.title), ...fields, coreType: asym ? "asymmetric" : "symmetric", ...(retired(p) ? { status: "retired" } : {}),
    specsByWeight: specs, image: firstImage(p) || (html ? ogImage(html) : ""), sourceLabel: `${site.brand} 公式製品ページ`, sourceUrl: url };
}
/** Hammer-style product (values in the description), or null. */
function parseProduct(p, site = SITES[0]) {
  if (!isBall(p)) return null;
  const b = parseBody(p.body_html);
  return Object.keys(b.specs).length ? record(site, p, `${site.host}/products/${p.handle}`, b.specs, b.fields) : null;
}

async function run(client) {
  const records = [], errors = []; let pages = 0;
  for (const site of SITES) {
    const products = [];
    for (let page = 1; page <= 20; page++) {
      const r = await client.get(`${site.host}/products.json?limit=250&page=${page}`);
      if (r.status !== 200) { errors.push(`${site.host} products.json page ${page}: ${r.error || "HTTP " + r.status}`); break; }
      let list; try { list = JSON.parse(r.text).products || []; } catch { errors.push(`${site.host} products.json page ${page}: JSONとして読めない`); break; }
      if (!list.length) break;
      products.push(...list.filter(isBall)); pages++;
    }
    for (const p of products) {
      const inBody = parseProduct(p, site);
      if (inBody) { records.push(inBody); continue; }
      const url = `${site.host}/products/${p.handle}`, r = await client.get(url); pages++;
      if (r.status !== 200) { if (r.status !== 404) errors.push(`${url}: ${r.error || "HTTP " + r.status}`); continue; }
      const t = parsePage(r.text);
      if (t) records.push(record(site, p, url, t.specs, t.fields, r.text));
    }
  }
  return { records, errors, pages };
}

module.exports = { id: "shopify", label: "Hammer / Track / Columbia 300 / Ebonite", url: "https://hammerbowling.com/collections/balls", brands: SITES.map(s => s.brand), sites: SITES, run, parseProduct, parseBody };
