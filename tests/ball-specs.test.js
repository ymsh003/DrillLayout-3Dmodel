/* Maker spec updater (tools/ball-specs): parsers on saved official pages, validation, merge, robots, name matching. */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const F = p => fs.readFileSync(path.join(__dirname, "fixtures/ball-specs", p), "utf8");
const storm = require("../tools/ball-specs/adapters/storm.js");
const shopify = require("../tools/ball-specs/adapters/shopify.js");
const brunswick = require("../tools/ball-specs/adapters/brunswick.js");
const usbc = require("../tools/ball-specs/adapters/usbc.js");
const { parsePage } = require("../tools/ball-specs/lib/table.js");
const { validate } = require("../tools/ball-specs/lib/validate.js");
const { merge } = require("../tools/ball-specs/lib/merge.js");
const { parseRobots, allowed, createClient } = require("../tools/ball-specs/lib/fetch.js");
const BC = require("../js/catalog.js");

test("Storm product page: one weight, PSA as intermediate differential, weight block as core", () => {
  const r = storm.parse(F("storm-ion-max.html"), "https://www.stormbowling.com/storm-ion-max-bowling-ball");
  assert.equal(r.brand, "Storm"); assert.equal(r.name, "Ion Max");
  assert.deepEqual(r.specsByWeight, { 15: { rg: 2.47, diff: 0.055, intDiff: 0.014 } });
  assert.equal(r.coreType, "asymmetric"); assert.equal(r.core, "Element Max AI"); assert.equal(r.cover, "NRG Solid");
  const links = storm.listingLinks(F("storm-listing.html"));
  assert.ok(links.products.every(u => /^https:\/\/www\.stormbowling\.com\/[a-z0-9-]+-bowling-ball$/.test(u)));
  assert.equal(links.pages.length, 2, "follows the listing's pages");
});

test("Hammer (Shopify description): every weight with RG / DIFF / ASY; accessories skipped", () => {
  const ps = JSON.parse(F("hammer-products.json")).products;
  const r = shopify.parseProduct(ps[0]);
  assert.equal(r.name, "Reckoning"); assert.equal(r.core, "Vindicator");
  assert.deepEqual(Object.keys(r.specsByWeight).sort(), ["12", "13", "14", "15", "16"]);
  assert.deepEqual(r.specsByWeight[15], { rg: 2.474, diff: 0.053, intDiff: 0.016 });
  assert.equal(shopify.parseProduct(ps[1]), null);
});

test("Core Numbers table in both orientations (Brunswick by column, Ebonite by row)", () => {
  const b = brunswick.parse(F("brunswick-combat-solid.html"), "https://brunswickbowling.com/products/balls/current/combat-solid", "Brunswick");
  assert.equal(b.name, "Combat Solid"); assert.equal(b.status, "current"); assert.equal(b.core, "Rampart");
  assert.deepEqual(b.specsByWeight[15], { rg: 2.502, diff: 0.051, intDiff: 0.019 });
  const e = parsePage(F("ebonite-go-time.html"));
  assert.deepEqual(e.specs[15], { rg: 2.508, diff: 0.054 }, "no ASY column: symmetric");
  assert.equal(e.fields.core, "Big Time"); assert.equal(e.fields.cover, "HK22 - GB 13.7 Solid");
});

test("USBC list text: brand / name / date rows, the list date, no page footers", () => {
  const l = usbc.parseText(F("usbc-sample.txt"));
  assert.match(l.updated, /^\d{1,2}\/\d{1,2}\/\d{4}$/);
  assert.ok(l.balls.length >= 10);
  assert.ok(l.balls.every(b => b.brand && b.name && b.approvedDate && !/page/i.test(b.name)));
});

test("validation rejects wrong numbers and scraped prose, keeps the good weights", () => {
  const ok = validate({ brand: "X", name: "Ball", core: "and cover combination work perfectly to make this a true winner", specsByWeight: { 15: { rg: 2.49, diff: 0.05 }, 14: { rg: 24.9, diff: 0.05 }, 30: { rg: 2.5, diff: 0.04 } } });
  assert.ok(ok.record);
  assert.deepEqual(Object.keys(ok.record.specsByWeight), ["15"]);
  assert.equal(ok.record.core, undefined, "prose in a short field is dropped");
  assert.ok(ok.warnings.length >= 3);
  assert.equal(validate({ brand: "X", name: "Ball", specsByWeight: { 15: { rg: 2.49, diff: 0.5 } } }).record, null);
  assert.equal(validate({ brand: "X", name: "This is a sentence. It should not be a name", specsByWeight: { 15: { rg: 2.49, diff: 0.05 } } }).record, null);
});

test("merge keeps the last known good values and lists every change", () => {
  const old = [{ brand: "Storm", name: "PHAZE II", specsByWeight: { 14: { rg: 2.5, diff: 0.048 }, 16: { rg: 2.48, diff: 0.051 } }, sourceUrl: "pdf" },
    { brand: "Storm", name: "Retired One", specsByWeight: { 15: { rg: 2.55, diff: 0.04 } } }];
  const fresh = [{ brand: "Storm", name: "Phaze II", specsByWeight: { 16: { rg: 2.48, diff: 0.052 } }, sourceUrl: "page" },
    { brand: "Storm", name: "New Ball", specsByWeight: { 15: { rg: 2.5, diff: 0.05 } } }];
  const { balls, changes } = merge(old, fresh, { today: "2026-12-31", overrides: [{ brand: "Storm", name: "Retired One", core: "Fixed", reason: "test", source: "x" }] });
  const ph = balls.find(b => /phaze/i.test(b.name));
  assert.equal(balls.length, 3, "nothing removed; spelling differences are the same ball");
  assert.equal(ph.specsByWeight[14].rg, 2.5, "a weight missing from the new page is kept");
  assert.equal(ph.specsByWeight[16].diff, 0.052);
  assert.equal(ph.checked, "2026-12-31"); assert.equal(ph.sourceUrl, "page");
  assert.equal(changes.added.length, 1); assert.equal(changes.updated.length, 1);
  assert.equal(balls.find(b => b.name === "Retired One").core, "Fixed", "manual overrides win");
});

test("robots.txt: crawl delay and disallowed paths are honoured", async () => {
  const r = parseRobots("User-agent: Yandex\nDisallow: /\n\nUser-agent: *\nCrawl-delay: 10\nDisallow: /ajax\nDisallow: /*?*filter[\n");
  assert.equal(r.delay, 10);
  assert.equal(allowed(r, "/storm-phaze-ii-bowling-ball"), true);
  assert.equal(allowed(r, "/ajax/list"), false);
  assert.equal(allowed(r, "/x?a=1&filter[brand]=2"), false);
  const calls = [];
  const fake = async url => { calls.push(url); return { status: url.endsWith("robots.txt") ? 200 : 200, url, text: async () => (url.endsWith("robots.txt") ? "User-agent: *\nDisallow: /private\n" : "ok") }; };
  const c = createClient({ fetchImpl: fake, minDelayMs: 0 });
  assert.equal((await c.get("https://example.test/a")).status, 200);
  assert.equal((await c.get("https://example.test/private/x")).status, 0, "disallowed: not fetched");
  assert.equal(calls.filter(u => u.includes("/private")).length, 0);
});

test("catalog: USBC spellings and colour variants get their model's published values", () => {
  assert.equal(BC.baseName("Hustle (SNY) Salmon/Navy/Yellow"), "Hustle");
  assert.equal(BC.baseName("Black Widow Toxin Pearl Red/Black"), "Black Widow Toxin Pearl");
  assert.equal(BC.baseName("Effect Attack Red Solid"), "Effect Attack Red Solid", "no colour list: unchanged");
  assert.equal(BC.nameKey("PHAZE II"), BC.nameKey("Phaze 2"));
  const cat = BC.createCatalog({ balls: [{ brand: "Roto Grip", name: "Hustle", coreType: "symmetric", specsByWeight: { 15: { rg: 2.56, diff: 0.025 } } }] },
    { balls: [{ brand: "Roto Grip", name: "Hustle (SNY) Salmon/Navy/Yellow", approvedDate: "Jan-24" }, { brand: "Roto Grip", name: "HUSTLE", approvedDate: "Jan-20" }] });
  const ps = cat.products("Roto Grip");
  assert.equal(ps.length, 2, "the model once, its colour variant once");
  const v = ps.find(p => p.variantOf);
  assert.equal(v.hasSpec, true); assert.equal(v.ball.specsByWeight[15].rgLow, 2.56);
  assert.equal(cat.get(v.key).variantOf, "Hustle", "a saved variant key resolves to the model's values");
});

test("the shipped catalog passes validation", () => {
  global.window = global.window || {};
  require("../js/data/ball-spec-catalog.js");
  const raw = window.BALL_SPEC_CATALOG;
  assert.ok(raw.balls.length >= 90);
  const bad = raw.balls.filter(b => !validate(b).record).map(b => `${b.brand} ${b.name}`);
  assert.deepEqual(bad, []);
});
