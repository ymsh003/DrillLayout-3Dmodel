const test = require("node:test");
const assert = require("node:assert");
global.window = global.window || {};
require("../js/data/ball-spec-catalog.js");
require("../js/data/usbc-approved-ball-catalog.js");
const BC = require("../js/catalog.js");
const C = BC.createCatalog(window.BALL_SPEC_CATALOG, window.USBC_APPROVED_BALL_CATALOG);

test("katakana finds the English ball name", () => {
  const first = (q) => (C.searchJa(q, 5)[0] || {}).name || "";
  assert.match(first("ファントム"), /Phantom/);
  assert.match(first("ブラックウィドウ"), /Black Widow/);
  assert.match(first("ゼロマーシー"), /Zero Mercy/);
  assert.match(first("ザ・コード"), /The Code/);
  assert.match(first("ハイロード"), /Hy-Road/i);
  assert.match(first("phaze"), /phaze/i);
});
test("search covers only the Japanese distributors' brands", () => {
  const jp = new Set(BC.DISTRIBUTORS.flatMap((d) => d.brands.map(([b]) => b)));
  for (const q of ["ファントム", "パール", "ハンマー"]) for (const r of C.searchJa(q, 40)) assert.ok(jp.has(r.brand), r.brand);
});
test("distributor brands exist in the USBC list", () => {
  const all = new Set(C.allBrands().map((b) => b.brand));
  for (const d of BC.DISTRIBUTORS) for (const [b] of d.brands) assert.ok(all.has(b), b);
});
