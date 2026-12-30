const test = require("node:test");
const assert = require("node:assert");
global.window = global.window || {};
require("../js/data/pattern-notes.js");
const RC = require("../js/recommend.js");
const N = window.PATTERN_NOTES;

const rows = (ps) => ps.map(([laydown, p]) => ({ laydown, p, angle: p > 0 ? 0 : null, breakpoint: { board: 10, ft: 42 }, entryAngle: 5 }));

test("summary: best laydown and the unbroken run within 80 % of it", () => {
  const s = RC.summarize(rows([[7, 0.2], [11, 0.5], [15, 0.7], [17, 0.72], [19, 0.6], [23, 0.3], [27, 0.62]]));
  assert.strictEqual(s.best.laydown, 17);
  assert.deepStrictEqual(s.range, [15, 19]);   // 27 is good too but not next to the best
});
test("ranking: strike rate first, a wider range breaks near-ties", () => {
  const a = { id: "a", ...RC.summarize(rows([[15, 0.7], [17, 0.7], [19, 0.7], [21, 0.7]])) };
  const b = { id: "b", ...RC.summarize(rows([[17, 0.705]])) };
  const c = { id: "c", ...RC.summarize(rows([[17, 0.9]])) };
  assert.deepStrictEqual(RC.rank([b, a, c]).map((x) => x.id), ["c", "a", "b"]);
});
test("no line reaches the pocket: no recommendation", () => {
  assert.deepStrictEqual(RC.rank([{ id: "x", ...RC.summarize(rows([[7, 0], [11, 0]])) }]), []);
});
test("reasons cite their source and follow the length rules", () => {
  const top = { ...RC.summarize(rows([[11, 0.7]])) };
  const r = RC.reasons(top, { distance: 41, ratio: 2.5 }, N);
  assert.ok(r.some((x) => /31 の法則.*41−31＝10/.test(x.text) && x.src === N.sources.r31));
  assert.ok(r.some((x) => /レシオ 2.5/.test(x.text)));
  const long = RC.reasons(top, { distance: 48, ratio: 4 }, N);
  assert.ok(long.some((x) => /当てはまらない/.test(x.text)));
});
test("pattern reviews: found by name and compared with the simulated breakpoint", () => {
  const n = RC.noteFor("2024 PBA Shark", N);
  assert.strictEqual(n.name, "シャーク"); assert.ok(n.source.url.startsWith("https://"));
  const top = { best: { breakpoint: { board: 7.5 } } };
  assert.match(RC.versusNote(top, n), /より外.*10 枚目より外は使えない/);
  assert.match(RC.versusNote({ best: { breakpoint: { board: 14.5 } } }, n), /合っています/);
  assert.strictEqual(RC.noteFor("JPBA全日本パターン 38ft", N), null);
});

require("../js/data/cover-strength.js");
const CS = window.COVER_STRENGTH;
test("cover strength: place on the maker's own chart", () => {
  const st = RC.coverStrength({ brand: "Storm", cover: "TX-25 Pearl" }, CS);
  assert.strictEqual(st.name, "TX-25"); assert.strictEqual(st.rank, 8);
  assert.strictEqual(RC.coverStrength({ brand: "Storm", cover: "R2S Hybrid" }, CS).name, "R2S");          // not R2S Nano / DEEP
  assert.strictEqual(RC.coverStrength({ brand: "Storm", cover: "GI26_Solid" }, CS).name, "GI-26");
  assert.strictEqual(RC.coverStrength({ brand: "Storm", cover: "ARC Pearl" }, CS).s, 1);
  assert.strictEqual(RC.coverStrength({ brand: "Storm", cover: "U1S Urethane Pearl" }, CS).s, 0);
  const rg = RC.coverStrength({ brand: "Roto Grip", cover: "GR1_Solid" }, CS);
  assert.strictEqual(rg.name, "G-R1 Solid"); assert.strictEqual(rg.rank, 8);
  assert.strictEqual(RC.coverStrength({ brand: "Roto Grip", cover: "Microtrax Pearl" }, CS).name, "MicroTrax Pearl");
  assert.strictEqual(RC.coverStrength({ brand: "900 Global", cover: "94_Solid" }, CS).s, 1);
  assert.strictEqual(RC.coverStrength({ brand: "900 Global", cover: "Reserve Blend 801 Pearl" }, CS), null);   // the older numbering is not the RB scale
  assert.strictEqual(RC.coverStrength({ brand: "Hammer", cover: "HK22 - Aggression Solid" }, CS), null);     // no chart
  assert.strictEqual(RC.coverStrength({ brand: "Storm", cover: "Clear Polyester" }, CS), null);
});
test("cover strength weighting: heavier oil asks for a stronger cover; fit moves the score at most ±10 %", () => {
  assert.ok(RC.targetStrength({ ml: 30, distance: 45 }) > RC.targetStrength({ ml: 20, distance: 33 }));
  assert.strictEqual(RC.weigh(0.5, 1), 0.55);
  assert.strictEqual(RC.weigh(0.5, 0), 0.45);
  assert.strictEqual(RC.weigh(0.5, null), 0.5);
  const shiny = RC.surfFor({ cover: "TX-25 Pearl", surface: "Power Edge" }, { s: 0.8 }, 0.2), dull = RC.surfFor({ cover: "TX-25 Solid", surface: "2000 Grit" }, { s: 0.8 }, 0.2);
  assert.ok(dull > shiny);
});
test("catalog picks: current, sold in Japan, on a chart, one of each model, closest strength first", () => {
  const mk = (brand, name, cover, date, ja = name) => ({ b: { brand, name, cover, releaseDate: date, coverType: "solid" }, sp: { rgLow: 2.5, diff: 0.04 + name.length / 1000 }, ja });
  const items = [mk("Storm", "Strong", "EXO Solid", "2026-01-01"), mk("Storm", "Old", "EXO Solid", "2019-01-01"), mk("Storm", "NoJa", "EXO Solid", "2026-01-01", ""),
    mk("Storm", "Weak", "U1S Urethane Pearl", "2025-01-01"), mk("Hammer", "NoChart", "HK22 Solid", "2026-01-01"), mk("Storm", "Strong - Blue", "EXO Solid", "2026-02-01")];
  const p = RC.pickCatalog(items, CS, 0.95);
  assert.deepStrictEqual(p.map((x) => x.b.name), ["Strong - Blue", "Weak"]);
});
