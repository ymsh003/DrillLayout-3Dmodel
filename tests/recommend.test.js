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
