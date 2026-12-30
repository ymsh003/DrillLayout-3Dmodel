const test = require("node:test");
const assert = require("node:assert");
const SF = require("../js/surface.js");

test("maker finishes are read as the last pad, polish and compounds as polish", () => {
  assert.strictEqual(SF.parse("2000 Grit"), 2000);
  assert.strictEqual(SF.parse("1000 Grit Abralon"), 1000);
  assert.strictEqual(SF.parse("500, 1000, 2000 Siaair Micro Pad"), 2000);
  assert.strictEqual(SF.parse("500, 1000, 1500 Siaair / Factory Compound"), "polish");
  assert.strictEqual(SF.parse("3500 Grit Polished"), "polish");
  assert.strictEqual(SF.parse("Reacta Gloss"), "polish");
  assert.strictEqual(SF.parse(""), null);
  assert.strictEqual(SF.parse("2500"), 3000);   // nearest on a log scale
  assert.strictEqual(SF.parse("1500 Grit"), 1500);
});

test("rougher is grippier, in the order of the USBC roughness data", () => {
  const f = [360, 500, 1000, 2000, 3000, 4000, "polish"].map(SF.factor);
  for (let i = 1; i < f.length; i++) assert.ok(f[i] < f[i - 1], `${i}`);
  assert.strictEqual(SF.factor(1000), 1);
  assert.ok(Math.abs(SF.factor(500) - 1.059) < 0.005);
});

test("the ratio is against the factory finish; factory finish itself changes nothing", () => {
  assert.strictEqual(SF.ratio("2000 Grit", "box"), 1);
  assert.strictEqual(SF.ratio("2000 Grit", 2000), 1);
  assert.ok(SF.ratio("2000 Grit", 500) > 1.1);
  assert.ok(SF.ratio("Reacta Gloss", 1000) > 1.3);   // sanding a polished ball to 1000 adds friction
  assert.ok(SF.ratio("", "polish") < 0.8);            // unknown factory finish counts as 1000
});
