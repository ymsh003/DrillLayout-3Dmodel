/* Pro-shop data store (store.js) and the evaluation pipeline (evaluate.js). */
const test = require("node:test");
const assert = require("node:assert/strict");
const S = require("../js/store.js");
const E = require("../js/evaluate.js");

const fresh = () => S.createStore(S.memoryBackend());

test("customer CRUD, measurement history and cascade delete", () => {
  const st = fresh();
  const c = st.addCustomer({ name: "テスト", kana: "てすと", profile: { papOver: 5.25 } });
  assert.equal(c.profile.papOver, 5.25);
  assert.equal(c.profile.rpm, S.PROFILE_DEFAULTS.rpm, "profile defaults filled");
  assert.equal(c.measures.length, 1, "a first measurement sheet is created");
  st.updateMeasure(c.id, c.measures[0].id, { date: "2026-01-01", spanMiddle: 4.25 });
  const m2 = st.addMeasure(c.id, { date: "2026-06-01", bridge: 0.3125 });
  assert.equal(m2.spanMiddle, 4.25, "a re-measure copies the current sheet");
  assert.equal(st.currentMeasure(st.customer(c.id)).id, m2.id, "newest date is current");
  st.removeMeasure(c.id, m2.id);
  st.removeMeasure(c.id, c.measures[0].id); // the last sheet is kept
  assert.equal(st.customer(c.id).measures.length, 1);
  const b = st.addBall({ name: "X" });
  st.addItem(c.id, b.id);
  assert.equal(st.removeBall(b.id), false, "a ball in someone's arsenal cannot be deleted");
  st.removeCustomer(c.id);
  assert.equal(st.db.arsenal.length, 0, "arsenal goes with the customer");
  assert.equal(st.removeBall(b.id), true);
});

test("persistence, export and import (merge keeps ids, replace swaps)", () => {
  const be = S.memoryBackend();
  const a = S.createStore(be);
  const c = a.addCustomer({ name: "A" });
  const b = S.createStore(be);
  assert.equal(b.customer(c.id).name, "A", "reloaded from the backend");
  const json = a.exportJson();
  const other = fresh();
  other.addCustomer({ name: "B" });
  assert.deepEqual(other.importJson(json, "merge"), { customers: 1, balls: 0, arsenal: 0 });
  assert.deepEqual(other.importJson(json, "merge"), { customers: 0, balls: 0, arsenal: 0 }, "same ids are not duplicated");
  other.importJson(json, "replace");
  assert.deepEqual(other.customers().map(x => x.name), ["A"]);
  assert.throws(() => other.importJson("not json"));
});

test("per-weight ball specs and designer state mapping", () => {
  const st = fresh();
  const c = st.addCustomer({ profile: { handedness: "left", papOver: 4.5 } });
  st.updateMeasure(c.id, c.measures[0].id, { ringDia: 0.875 });
  const b = st.addBall({ coreType: "asymmetric", rgLow: 2.48, diff: 0.05, intDiff: 0.015, muDry: 0.27, byWeight: { 14: { rgLow: 2.52, diff: 0.045 } } });
  const it = st.addItem(c.id, b.id, { weightLb: 14, drill: 60, muDry: 0.3 });
  const s = S.toDesignerState({ customer: st.customer(c.id), measure: st.currentMeasure(st.customer(c.id)), ball: b, item: it, settings: st.db.settings });
  assert.equal(s.handedness, "left"); assert.equal(s.papOver, 4.5);
  assert.equal(s.ringDia, 0.875);
  assert.equal(s.rgLow, 2.52); assert.equal(s.diff, 0.045); assert.equal(s.intDiff, 0.015, "missing per-weight value falls back");
  assert.equal(s.muDry, 0.3, "item surface overrides the catalog");
  assert.equal(s.drill, 60); assert.equal(s.patLen, 42);
  assert.deepEqual(Object.keys(S.itemFieldsFromDesigner(s)).sort(), ["cgAngle", "drill", "pinErr", "pinErrDir", "pinPap", "pinToCg", "pinToMb", "psaErr", "psaErrDir", "topWeight", "val", "weightLb"].sort());
  const b2 = st.addBall({});
  b2.byWeight[15] = { rgLow: 2.6 };
  assert.equal(st.ball(b.id).byWeight[15], undefined, "per-weight tables are not shared between balls");
});

test("evaluate(): defaults reproduce the designer's numbers and summaries are finite", () => {
  const ev = E.evaluate({}, { tolerance: true });
  const s = E.summary(ev);
  assert.ok(Math.abs(s.flarePerRev - 0.361) < 0.01, `flare ${s.flarePerRev}`);
  assert.ok(Math.abs(s.diff - 0.0477) < 0.001, `diff after drilling ${s.diff}`);
  for (const k of ["breakpointFt", "hookBoards", "entryAngle", "rpm"]) assert.ok(Number.isFinite(s[k]), k);
  assert.equal(ev.tolerance.cases, 625);
});

test("evaluate(): a different ring-finger hole changes the drilled specs", () => {
  const a = E.core({}), b = E.core({ ringDia: 1.0, ringDepth: 2.25 });
  assert.ok(b.drill.massAfter < a.drill.massAfter, "bigger hole removes more mass");
  assert.notEqual(a.drill.staticWeights.side.toFixed(4), b.drill.staticWeights.side.toFixed(4));
});

test("evaluate(): layout candidates separate (lower pin-PAP near 3⅜″ flares more than 6″)", () => {
  const near = E.core({ drill: 45, pinPap: 3.375, val: 45 }), far = E.core({ drill: 45, pinPap: 6, val: 45 });
  assert.ok(near.flare.migrationPerRev > far.flare.migrationPerRev * 1.5);
});
