"use strict";
/*
 * Brunswick group sites (Craft CMS): the product sitemap lists every ball page,
 * current and retired; a page has a "Core Numbers" table (weights × RG / DIFF /
 * ASY) and a "Spec Table" of label / value pairs. The same layout is used by the
 * group's DV8 and Radical sites. A site that cannot be reached is reported and
 * its balls keep their last values.
 */
const { inline } = require("../lib/text.js");
const { parsePage } = require("../lib/table.js");
const { ogImage } = require("../lib/image.js");

const SITES = [
  { brand: "Brunswick", host: "https://brunswickbowling.com" },
  { brand: "DV8", host: "https://dv8bowling.com" },
  { brand: "Radical", host: "https://radicalbowling.com" }
];

function parse(html, url, brand) {
  const h1 = /<h1[^>]*header-title[^>]*>([\s\S]*?)<\/h1>/i.exec(html) || /<h1[^>]*>([\s\S]*?)<\/h1>/i.exec(html);
  const name = h1 ? inline(h1[1]) : "", t = parsePage(html);
  if (!name || !t) return null;
  const asym = Object.values(t.specs).some(x => x.intDiff > 0);
  return {
    brand, name, ...t.fields, coreType: asym ? "asymmetric" : "symmetric",
    status: /\/retired\//.test(url) ? "retired" : "current",
    specsByWeight: t.specs, image: ogImage(html), sourceLabel: `${brand} 公式製品ページ`, sourceUrl: url
  };
}

async function sitemapBalls(client, host, errors) {
  const idx = await client.get(`${host}/sitemaps-1-sitemap.xml`);
  if (idx.status !== 200) { errors.push(`${host}: ${idx.error || "HTTP " + idx.status}`); return []; }
  const maps = [...idx.text.matchAll(/<loc>([^<]*bowlerProducts[^<]*)<\/loc>/gi)].map(m => m[1]);
  const urls = new Set();
  for (const sm of maps) {
    const r = await client.get(sm);
    if (r.status !== 200) { errors.push(`${sm}: HTTP ${r.status}`); continue; }
    for (const m of r.text.matchAll(/<loc>([^<]*\/products\/balls\/[^<]+)<\/loc>/gi)) urls.add(m[1].trim());
  }
  return [...urls];
}

async function run(client, ctx) {
  const records = [], errors = []; let pages = 0;
  for (const site of SITES) {
    const urls = await sitemapBalls(client, site.host, errors);
    for (const u of ctx.knownUrls) if (u.startsWith(site.host + "/products/balls/") && !urls.includes(u)) urls.push(u);
    for (const u of urls) {
      const r = await client.get(u); pages++;
      if (r.status !== 200) { if (r.status !== 404) errors.push(`${u}: ${r.error || "HTTP " + r.status}`); continue; }
      const rec = parse(r.text, u, site.brand);
      if (rec) records.push(rec);
    }
  }
  return { records, errors, pages };
}

module.exports = { id: "brunswick", label: "Brunswick / DV8 / Radical", url: "https://brunswickbowling.com/products/balls/current", brands: SITES.map(s => s.brand), sites: SITES, run, parse };
