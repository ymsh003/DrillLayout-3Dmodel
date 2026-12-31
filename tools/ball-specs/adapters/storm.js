"use strict";
/*
 * Storm Products (Storm / Roto Grip / 900 Global): www.stormbowling.com.
 * Product pages carry a spec list of <strong>Label:</strong> value pairs with RG and
 * differential for one weight (and PSA = intermediate differential). Product URLs
 * come from the bowling-ball listing (all pages) plus the URLs already in the catalog.
 * robots.txt asks for a 10 s crawl delay; the client honours it.
 */
const { decode, tidy } = require("../lib/text.js");
const { ogImage } = require("../lib/image.js");

const HOST = "https://www.stormbowling.com";
const LIST = `${HOST}/products/equipment/bowling-balls/`;
const BRANDS = { storm: "Storm", "roto grip": "Roto Grip", "900 global": "900 Global" };

function listingLinks(html) {
  const products = new Set(), pages = new Set();
  for (const m of String(html).matchAll(/href=["'](?:https:\/\/www\.stormbowling\.com)?(\/[a-z0-9-]+-bowling-ball)["']/gi)) products.add(HOST + m[1]);
  for (const m of String(html).matchAll(/href=["'](https:\/\/www\.stormbowling\.com\/products\/equipment\/bowling-balls\/\d+\/\d+\/\d+\/)["']/gi)) pages.add(m[1]);
  return { products: [...products], pages: [...pages] };
}

function parse(html, url) {
  const f = {};
  for (const m of String(html).matchAll(/<strong>\s*([^<]{1,40}?)\s*:?\s*<\/strong>\s*:?\s*([^<]{0,120})/gi)) {
    const k = decode(m[1]).replace(/:$/, "").trim().toLowerCase();
    if (!(k in f)) f[k] = tidy(m[2]);
  }
  const h1 = /<h1[^>]*itemprop=["']name["'][^>]*>([^<]+)</i.exec(html);
  const brand = BRANDS[(f.brand || "").toLowerCase()];
  if (!h1 || !brand || !f["radius of gyration"]) return null;
  const w = parseInt(f.weight, 10) || 15;
  const psa = parseFloat(f.psa);
  const asym = /asym/i.test(f.symmetry || "") || psa > 0;
  return {
    brand, name: tidy(h1[1]), line: f.line || "",
    core: (f["weight block"] || "").replace(/_/g, " "), coreType: asym ? "asymmetric" : "symmetric",
    cover: f.coverstock || "", surface: f.finish || "", hardness: f.durometer || "", color: f.color || "",
    releaseDate: f["release date"] || "",
    specsByWeight: { [w]: { rg: parseFloat(f["radius of gyration"]), diff: parseFloat(f.differential), ...(asym && psa > 0 ? { intDiff: psa } : {}) } },
    image: ogImage(html), sourceLabel: `${brand} 公式製品ページ`, sourceUrl: url
  };
}

async function run(client, ctx) {
  const urls = new Set(ctx.knownUrls.filter(u => u.startsWith(HOST + "/") && /-bowling-ball$/.test(u)));
  const seenPages = new Set([LIST]), queue = [LIST];
  let listed = 0; const errors = [];
  while (queue.length && seenPages.size < 30) {
    const p = queue.shift(), r = await client.get(p);
    if (r.status !== 200) { errors.push(`${p}: ${r.error || "HTTP " + r.status}`); continue; }
    const { products, pages } = listingLinks(r.text);
    products.forEach(u => { if (!urls.has(u)) listed++; urls.add(u); });
    for (const n of pages) if (!seenPages.has(n)) { seenPages.add(n); queue.push(n); }
  }
  const records = [];
  for (const u of [...urls].sort()) {
    const r = await client.get(u);
    if (r.status === 404) { ctx.log(`  - ${u}: 掲載終了（既存の値を保持）`); continue; }
    if (r.status !== 200) { errors.push(`${u}: ${r.error || "HTTP " + r.status}`); continue; }
    const rec = parse(r.text, u);
    if (rec) records.push(rec); else ctx.log(`  - ${u}: RG・Diffの欄なし`);
  }
  return { records, errors, pages: urls.size, listed };
}

module.exports = { id: "storm", label: "Storm Products（Storm / Roto Grip / 900 Global）", url: LIST, brands: Object.values(BRANDS), run, parse, listingLinks };
