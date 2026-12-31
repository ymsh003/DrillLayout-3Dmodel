const test = require("node:test");
const assert = require("node:assert");
global.window = global.window || {};
require("../js/data/ball-spec-catalog.js");
require("../js/data/usbc-approved-ball-catalog.js");
require("../js/data/ball-names-ja.js");
const BC = require("../js/catalog.js");
const C = BC.createCatalog(window.BALL_SPEC_CATALOG, window.USBC_APPROVED_BALL_CATALOG, window.BALL_NAMES_JA);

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

test("every official Japanese name finds its ball (distributors' own lists)", () => {
  const n = (s) => String(s).toLowerCase().replace(/[^a-z0-9]/g, "");
  const miss = window.BALL_NAMES_JA.names.filter((e) => !C.searchJa(e.ja, 10).some((r) => n(r.name) === n(e.n) && n(r.brand) === n(e.b)));
  assert.deepStrictEqual(miss.map((e) => e.ja), []);
});
test("Japanese spellings people type", () => {
  const has = (q, re) => assert.ok(C.searchJa(q, 8).some((r) => re.test(r.name)), q);
  has("ブラックウイドウ", /Black Widow/);       // big イ, ウ for ー
  has("ぶらっくうぃどー", /Black Widow/);       // hiragana
  has("ベンジャンス", /Vengeance/i);            // ヴェ = ベ
  has("フェイズⅡ", /Phaze II/i);
  has("ゲームブレーカー", /Game Breaker/);      // ブレイカー = ブレーカー
  has("アイキュー", /^!Q /);                    // IQ read as letters (Storm writes !Q)
  has("ジ・ワン", /The One/);
  has("ラベージ", /Ravage/);                    // レジェンドスター (MoRich)
  has("ハンマーヘッド", /Hammerhead/);
});
test("an exact official name comes first", () => {
  assert.match(C.searchJa("ハンマーヘッド", 3)[0].name, /^Hammerhead$/);
  assert.match(C.searchJa("セオレム", 3)[0].name, /^Theorem$/);
});
test("a model that only a Japanese distributor lists can be chosen", () => {
  const r = C.searchJa("ハニーバジャー・ブラックエディション", 3)[0];
  assert.ok(r && r.jpOnly && C.products(r.brand).some((p) => p.key === r.key));
});
test("kana normaliser", () => {
  assert.strictEqual(BC.kanaKey("ブラック・ウィドー"), BC.kanaKey("ぶらっくういどう"));
  assert.strictEqual(BC.kanaKey("フェイズII"), BC.kanaKey("フェイズ２"));
});
