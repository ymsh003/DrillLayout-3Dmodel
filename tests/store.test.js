/* Pro-shop data store (store.js) and the evaluation pipeline (evaluate.js). */
const test = require("node:test");
const assert = require("node:assert/strict");
const S = require("../js/store.js");
const E = require("../js/evaluate.js");


const MS = require("../js/measure.js");
const BC = require("../js/catalog.js");
global.window = global.window || {};
require("../js/data/ball-spec-catalog.js");
const CATALOG = BC.createCatalog(window.BALL_SPEC_CATALOG);
const fresh = () => S.createStore(S.memoryBackend(), { catalog: CATALOG });

test("workflow: customer (personal only) → measure sheet → model → maker catalog ball → arsenal", () => {
  const st = fresh();
  // 1. customer: personal information only
  const c = st.addCustomer({ familyName: "見本", givenName: "太郎", kana: "みほん たろう", code: "0001", phone: "000", handedness: "left", papOver: 9, speed: 99 });
  assert.equal(st.displayName(c), "見本 太郎");
  for (const k of ["papOver", "speed", "rpm", "profile", "spanMiddle"]) assert.equal(c[k], undefined, `${k} is not on the customer`);
  assert.deepEqual(st.customers("みほん").map(x => x.id), [c.id], "roster search by kana");
  assert.deepEqual(st.customers("0001").map(x => x.id), [c.id], "roster search by registration number");
  st.updateCustomer(c.id, { phone: "111" }, { summary: "電話番号変更", reason: "本人申告" });
  assert.equal(st.customer(c.id).history.at(-1).summary, "電話番号変更");
  assert.deepEqual(st.customer(c.id).history.at(-1).fields, ["phone"]);
  // 2. measure sheet: original measure-sheet fields
  const m0 = st.currentMeasure(c);
  for (const k of ["middleSpan", "ringSpanOffset", "bridge", "middleGripType", "middleGripOuter", "middleGripInner", "middleBareDia",
    "ringGripType", "thumbInner", "thumbSolid", "thumbSolidOuter", "middleDepth", "thumbPitchFwd", "papOver"]) assert.ok(k in m0, k);
  st.updateMeasure(c.id, m0.id, { date: "2026-01-01", middleSpan: 4.25, ringSpanOffset: 1 / 16, ringGripType: "none", ringBareDia: 0.8, thumbSolid: "yes", thumbSolidOuter: 1.375, thumbInner: 1 });
  const m1 = st.addMeasure(c.id, { date: "2026-06-01", bridge: 5 / 16 });
  assert.equal(m1.middleSpan, 4.25, "a re-measure starts from the current sheet");
  assert.equal(st.currentMeasure(st.customer(c.id)).id, m1.id, "newest sheet is current");
  // 4. ball from the maker catalog
  const ball = CATALOG.list().find(b => b.coreType === "asymmetric" && b.specsByWeight["15"]);
  assert.ok(ball, "catalog has an asymmetric ball with a 15 lb spec");
  // 5. arsenal: one owned, one to be drilled
  const owned = st.addItem(c.id, { ballKey: ball.key }, { status: "owned", weightLb: 15, drill: 60, pinPap: 4, val: 40, measureId: m0.id });
  const planned = st.addItem(c.id, { ballKey: ball.key }, { weightLb: 15, drill: 45, pinPap: 5, val: 50 });
  assert.equal(planned.status, "planned"); assert.equal(planned.measureId, m1.id, "new items use the current sheet");
  assert.equal(owned.ball.name, ball.name, "catalog values are kept with the item");
  assert.deepEqual(st.arsenalOf(c.id).map(a => a.status), ["owned", "planned"]);
  assert.equal(st.removeMeasure(c.id, m0.id), false, "a sheet used by a ball cannot be deleted");
  // 3. layout model from (customer, the item's sheet, catalog ball, layout)
  const ctx = st.itemContext(owned);
  assert.equal(ctx.measure.id, m0.id, "the item is modelled with the sheet it was drilled with");
  const ds = S.toDesignerState(ctx);
  assert.equal(ds.handedness, "left"); assert.equal(ds.middleSpan, 4.25); assert.equal(ds.ringBareDia, 0.8);
  assert.equal(ds.rgLow, ball.specsByWeight["15"].rgLow, "RG at the item's weight from the maker catalog");
  assert.equal(ds.diff, ball.specsByWeight["15"].diff);
  assert.equal(ds.drill, 60);
  const ev = E.core(ds);
  const ring = ev.drill.holes.find(h => h.name === "ring"), thumb = ev.drill.holes.find(h => h.name === "thumb");
  assert.equal(ring.dia, 0.8, "bare ring hole drilled at the bare diameter");
  assert.equal(thumb.dia, 1.375, "thumb drilled at the thumb solid outer diameter");
  assert.equal(thumb.innerDia, 1);
  st.markDrilled(planned.id, "2026-07-01");
  assert.equal(st.item(planned.id).status, "owned");
  st.removeCustomer(c.id);
  assert.equal(st.db.arsenal.length, 0, "arsenal goes with the customer");
});

test("customer bowling style: thumbless / two-handed without thumb drill no thumb hole", () => {
  for (const [p, n] of [[{ bowlingStyle: "oneHand" }, 3], [{ bowlingStyle: "thumbless" }, 2], [{ bowlingStyle: "twoHand", twoHandThumbUse: "no" }, 2], [{ bowlingStyle: "twoHand", twoHandThumbUse: "yes" }, 3]]) {
    const ev = E.core({ ...p });
    assert.equal(ev.drill.holes.length, n, JSON.stringify(p));
  }
});

test("measure sheet geometry: span = thumb inner edge → finger opening edge, bridge between openings (both hands)", () => {
  const L = require("../js/layout-core.js"); const { sub, scale, dot, norm, normalize } = L.vec;
  for (const handedness of ["right", "left"]) {
    const c = E.core({ handedness, spanMode: "e2e", middleSpan: 4.25, ringSpanOffset: 0.125, bridge: 0.25, ringGripType: "none", ringBareDia: 0.8, middleGripOuter: 1 + 1 / 32, middleGripInner: 55 / 64 });
    const R = c.R, H = Object.fromEntries(c.drill.holes.map(h => [h.name, h]));
    const tan = (a, v) => normalize(sub(v, scale(a, dot(v, a))));
    const edge = (p, t, r) => L.step(p, tan(p, t), r, R);
    const chord = (a, b) => norm(sub(a, b)) * R;
    const span = f => { const a = edge(H.thumb.center, f.center, H.thumb.innerDia / 2); return chord(a, edge(f.center, a, f.dia / 2)); };
    assert.ok(Math.abs(span(H.middle) - 4.25) < 1e-6, `${handedness} middle span ${span(H.middle)}`);
    assert.ok(Math.abs(span(H.ring) - 4.375) < 1e-6, `${handedness} ring span ${span(H.ring)}`);
    const br = chord(edge(H.middle.center, H.ring.center, H.middle.dia / 2), edge(H.ring.center, H.middle.center, H.ring.dia / 2));
    assert.ok(Math.abs(br - 0.25) < 1e-6, `${handedness} bridge ${br}`);
    const s = handedness === "left" ? -1 : 1;
    assert.ok(s * dot(H.middle.center, c.layout.gripFrame.right) < 0, "middle finger on the non-dominant side");
  }
});

test("grip inserts: the drilled hole uses the outer diameter, the insert puts mass back", () => {
  const bare = E.core({ middleGripType: "none", middleBareDia: 31 / 32 });
  const grip = E.core({ middleGripType: "oval", middleGripOuter: 31 / 32, middleGripInner: 25 / 32 });
  const mb = bare.drill.holes.find(h => h.name === "middle"), mg = grip.drill.holes.find(h => h.name === "middle");
  assert.equal(mb.dia, mg.dia);
  assert.ok(mg.mass < mb.mass, "net removed mass is smaller with an insert");
  const w = MS.validate({ middleGripInner: 1, middleGripOuter: 31 / 32 });
  assert.ok(w.some(x => /内径が外径/.test(x.text)));
  assert.deepEqual(MS.innerOptions(31 / 32)[0], 36 / 64);
});

test("maker catalog: per-weight values, nearest-weight fallback, USBC list", () => {
  const b = CATALOG.list().find(x => Object.keys(x.specsByWeight).length === 1 && x.specsByWeight["16"]);
  const s = BC.specAt(b, 14);
  assert.equal(s.weight, 16); assert.equal(s.exact, false);
  assert.equal(BC.specAt(b, 16).exact, true);
  require("../js/data/usbc-approved-ball-catalog.js");
  const full = BC.createCatalog(window.BALL_SPEC_CATALOG, window.USBC_APPROVED_BALL_CATALOG);
  assert.ok(full.usbc("900 Global", "Alibi"), "name on the USBC Approved Ball List");
  assert.equal(full.usbc("900 Global", "No Such Ball 123"), null);
});

test("persistence, export and import (merge keeps ids, replace swaps)", () => {
  const be = S.memoryBackend();
  const a = S.createStore(be, { catalog: CATALOG });
  const c = a.addCustomer({ familyName: "A" });
  const b = S.createStore(be, { catalog: CATALOG });
  assert.equal(b.customer(c.id).familyName, "A", "reloaded from the backend");
  const json = a.exportJson();
  const other = fresh();
  other.addCustomer({ familyName: "B" });
  assert.deepEqual(other.importJson(json, "merge"), { customers: 1, balls: 0, arsenal: 0, stock: 0 });
  assert.deepEqual(other.importJson(json, "merge"), { customers: 0, balls: 0, arsenal: 0, stock: 0 }, "same ids are not duplicated");
  other.importJson(json, "replace");
  assert.deepEqual(other.customers().map(x => x.familyName), ["A"]);
  assert.throws(() => other.importJson("not json"));
});

test("version-1 data migrates: profile → sheet, drilled diameters → bare holes, drilled → owned", () => {
  const v1 = { version: 1, customers: [{ id: "c1", name: "山田 花子", kana: "やまだ", memberNo: "12", phone: "1", notes: "n",
      profile: { handedness: "left", papOver: 4.5, papUp: 0.25, rpm: 400, speed: 16, style: "twohand", average: 180 },
      measures: [{ id: "m1", date: "2025-01-01", spanMiddle: 4.25, spanRing: 4.375, bridge: 0.25, fingerDia: 0.844, ringDia: 0.875, thumbDia: 1.0, fingerDepth: 1.625, thumbPitchFwd: 0.25, middleInsert: "Vise" }] }],
    balls: [{ id: "b1", brand: "X", name: "Y", coreType: "asymmetric", rgLow: 2.5, diff: 0.05, intDiff: 0.01, byWeight: { 14: { rgLow: 2.52 } } }],
    arsenal: [{ id: "a1", customerId: "c1", ballId: "b1", status: "drilled", drill: 50 }] };
  const db = S.migrate(v1);
  const c = db.customers[0];
  assert.equal(c.familyName, "山田"); assert.equal(c.givenName, "花子"); assert.equal(c.code, "12");
  assert.equal(c.handedness, "left"); assert.equal(c.bowlingStyle, "twoHand"); assert.equal(c.profile, undefined);
  const m = c.measures[0];
  assert.equal(m.middleSpan, 4.25); assert.equal(m.ringSpanOffset, 0.125);
  assert.equal(m.middleGripType, "none"); assert.equal(m.middleBareDia, 0.844); assert.equal(m.thumbSolid, "no");
  assert.equal(m.papOver, 4.5); assert.equal(m.rpm, undefined, "delivery data is not kept"); assert.match(m.notes, /Vise/);
  assert.equal(db.balls[0].specsByWeight[14].rgLow, 2.52); assert.equal(db.balls[0].specsByWeight[14].diff, 0.05);
  assert.equal(db.arsenal[0].status, "owned");
  const st = S.createStore({ read: () => JSON.stringify(v1), write: () => {} }, { catalog: CATALOG });
  const ds = S.toDesignerState(st.itemContext(st.item("a1")));
  assert.equal(ds.rgLow, 2.5); assert.equal(ds.middleBareDia, 0.844);
});

test("core(): defaults give the drilled holes and the drilled specs", () => {
  const c = E.core({});
  assert.ok(Math.abs(c.drill.after.diff - 0.0494) < 0.001, `diff after drilling ${c.drill.after.diff}`); // default sheet: oval grips 31/32, thumb solid 1 1/4
  assert.deepEqual(c.drill.holes.map(h => h.name).sort(), ["middle", "ring", "thumb"]);
});

test("evaluate(): a different ring-finger hole changes the drilled specs", () => {
  const a = E.core({}), b = E.core({ ringGripType: "none", ringBareDia: 1.0, ringDepth: 2.25 });
  assert.ok(b.drill.massAfter < a.drill.massAfter, "bigger hole removes more mass");
  assert.notEqual(a.drill.staticWeights.side.toFixed(4), b.drill.staticWeights.side.toFixed(4));
});

test("measured CG–MB distance gives the CG angle (spherical triangle) and round-trips", () => {
  const L = require("../js/layout-core.js");
  const R = 27 / (2 * Math.PI);
  const d = L.cgToMbDistance(3, 6.75, 30, R);
  assert.ok(Math.abs(L.cgAngleFromDistances(3, 6.75, d, R) - 30) < 1e-6);
  assert.ok(Number.isNaN(L.cgAngleFromDistances(3, 6.75, 3.5, R)), "3 + 3.5 < 6.75 is not a triangle");
  const c = E.core({ cgInput: "measured", cgToMb: d, cgSide: -1 });
  assert.ok(Math.abs(c.cgAngle + 30) < 1e-6, "side −1 = right of the PIN→MB line");
  assert.ok(Math.abs(c.layout.derived.pinToCg - 3) < 1e-6);
});

test("hole pitch tilts the hole axes and changes the drilled specs slightly", () => {
  const a = E.core({}), b = E.core({ thumbPitchFwd: 0.25, thumbPitchLat: -0.125, middlePitchFwd: 0.125 });
  const th = c => c.drill.holes.find(h => h.name === "thumb");
  const radial = h => -h.axis.reduce((s, v, i) => s + v * h.center[i], 0);
  assert.ok(radial(th(a)) > 0.999999, "zero pitch: radial axis");
  const ang = Math.acos(radial(th(b))) * 180 / Math.PI;
  const R = 27 / (2 * Math.PI);
  const expect = Math.atan(Math.hypot(Math.tan(Math.asin(0.25 / R)), Math.tan(Math.asin(0.125 / R)))) * 180 / Math.PI;
  assert.ok(Math.abs(ang - expect) < 0.01, `thumb axis tilt ${ang} vs ${expect}`);
  assert.notEqual(a.drill.after.diff.toFixed(6), b.drill.after.diff.toFixed(6));
  assert.ok(Math.abs(a.drill.after.diff - b.drill.after.diff) < 0.002, "pitch is a small effect");
});

test("coverstock: type from the cover name, scraped prose dropped, kept in the arsenal snapshot", () => {
  assert.equal(BC.coverTypeOf("TX-16 Solid"), "solid");
  assert.equal(BC.coverTypeOf("HK22 - Aggression Pearl"), "pearl");
  assert.equal(BC.coverTypeOf("HK22 - Cohesion Hybrid"), "hybrid");
  assert.equal(BC.coverTypeOf("Urethane Pearl 78D"), "urethane");
  assert.equal(BC.coverTypeOf("Clear Poly"), "polyester");
  assert.equal(BC.coverTypeOf("HK22 - CT Reactive Plus"), "reactive");
  assert.equal(BC.coverTypeOf(""), "unknown");
  assert.equal(BC.clean("makes this Widow unique! Hammer is proud to introduce another ball."), "");
  assert.equal(BC.clean("(9)The 500, 1000, 2000 Siaair Micro Pad"), "500, 1000, 2000 Siaair Micro Pad");
  for (const b of CATALOG.list()) assert.ok(b.cover.length <= 48 && !/[!?]|\.(?!\d)/.test(b.cover), b.name);
  const st = S.createStore(null, CATALOG);
  const c = st.addCustomer({ familyName: "A" });
  const ball = CATALOG.list().find(b => b.cover);
  const it = st.addItem(c.id, { ballKey: ball.key }, { status: "owned" });
  assert.equal(it.ball.cover, ball.cover);
  assert.equal(it.ball.coverType, BC.coverTypeOf(ball.cover));
});

test("USBC list: makers and models by brand, newest first, maker specs marked", () => {
  require("../js/data/usbc-approved-ball-catalog.js");
  const cat = BC.createCatalog(window.BALL_SPEC_CATALOG, window.USBC_APPROVED_BALL_CATALOG);
  const brands = cat.allBrands();
  assert.ok(brands.length > 100);
  assert.equal(brands[0].brand, "Storm");
  const ps = cat.products("Storm");
  assert.ok(ps.length > 500 && ps.some(p => p.hasSpec) && ps.some(p => !p.hasSpec));
  for (let i = 1; i < ps.length; i++) assert.ok((ps[i - 1].approved || "") >= (ps[i].approved || ""));
  assert.equal(BC.usbcYm("Oct-13"), "2013-10");
  assert.equal(BC.usbcYm("June 13, 2017"), "2017-06");
});

// ---------------------------------------------------------------- one layout per ball, favourite layout (v4)
test("each arsenal ball has one drill layout; a customer's favourite is where new balls start", () => {
  const st = fresh();
  const c = st.addCustomer({ familyName: "A" }, {});
  const key = CATALOG.list()[0].key;
  const it = st.addItem(c.id, { ballKey: key }, { status: "planned" });
  assert.deepEqual([it.drill, it.pinPap, it.val], [S.ITEM_DEFAULTS.drill, S.ITEM_DEFAULTS.pinPap, S.ITEM_DEFAULTS.val], "no favourite: the defaults");
  assert.equal("layouts" in it, false, "no list of layouts");
  st.saveLayout(it.id, { drill: 70, pinPap: 5, val: 30 }, "強め");
  assert.deepEqual([st.item(it.id).drill, st.item(it.id).pinPap, st.item(it.id).val, st.item(it.id).layoutNote], [70, 5, 30, "強め"]);
  assert.equal(st.saveLayout(it.id, { drill: "x", pinPap: 5, val: 30 }), null, "bad values are refused");
  assert.equal(st.favLayout(c.id), null);
  st.setFavLayout(c.id, { drill: 45, pinPap: 4, val: 60 });
  assert.deepEqual(st.favLayout(c.id), { drill: 45, pinPap: 4, val: 60 });
  const it2 = st.addItem(c.id, { ballKey: key }, { status: "planned" });
  assert.deepEqual([it2.drill, it2.pinPap, it2.val], [45, 4, 60], "a new ball starts from the favourite");
  assert.deepEqual([st.item(it.id).drill], [70], "setting a favourite does not change saved balls");
  const it3 = st.addItem(c.id, { ballKey: key }, { status: "owned", drill: 80, pinPap: 3, val: 20 });
  assert.equal(it3.drill, 80, "explicit values win over the favourite");
  st.setFavLayout(c.id, null);
  assert.equal(st.favLayout(c.id), null);
  const it4 = st.addItem(c.id, { ballKey: key }, { status: "owned", layoutKnown: false });
  st.updateItem(it4.id, { drill: 55 });
  assert.equal(st.item(it4.id).layoutKnown, true, "entering a layout makes it known");
});

test("v3 data: the adopted saved layout becomes the ball's one layout", () => {
  const be = S.memoryBackend();
  be.write(JSON.stringify({ version: 3, customers: [{ id: "c1", familyName: "B", measures: [{ id: "m1", date: "2026-01-01" }] }], balls: [],
    arsenal: [{ id: "a1", customerId: "c1", status: "owned", drill: 50, pinPap: 4, val: 40, layoutId: "L2",
      layouts: [{ id: "L1", name: "案 1", drill: 50, pinPap: 4, val: 40 }, { id: "L2", name: "案 2", drill: 60, pinPap: 5, val: 45, note: "ドライ用" }] },
      { id: "a2", customerId: "c1", status: "planned", layoutKnown: false, layouts: [], layoutId: null }] }));
  const st = S.createStore(be, { catalog: CATALOG });
  const a1 = st.item("a1"), a2 = st.item("a2");
  assert.deepEqual([a1.drill, a1.pinPap, a1.val, a1.layoutNote], [60, 5, 45, "ドライ用"]);
  assert.equal("layouts" in a1 || "layoutId" in a1, false);
  assert.equal(a2.layoutKnown, false, "an unknown layout stays unknown");
  // a v2 record from another device (no layouts at all) keeps its values
  st.applyRemote([{ kind: "arsenal", id: "a3", data: { id: "a3", customerId: "c1", status: "owned", drill: 30, pinPap: 3, val: 70 } }]);
  assert.equal(st.item("a3").drill, 30);
});

test("planned ball: candidate layouts, choosing one, save time", () => {
  const be = S.memoryBackend(), st = S.createStore(be, { catalog: CATALOG });
  const c = st.addCustomer({ familyName: "A" }, {});
  const it = st.addItem(c.id, { ballKey: "x" }, { status: "planned" });
  assert.ok(it.layoutSavedAt, "a new ball records when its layout was saved");
  const k1 = st.addCandidate(it.id, { drill: 70, pinPap: 5, val: 30 }, "強め");
  assert.equal(st.addCandidate(it.id, { drill: 70, pinPap: 5, val: 30 }), null, "no duplicate");
  assert.equal(st.addCandidate(it.id, { drill: 999, pinPap: 5, val: 30 }), null, "invalid rejected");
  for (let i = 0; i < 4; i++) st.addCandidate(it.id, { drill: 20 + i, pinPap: 3, val: 40 });
  assert.equal(st.item(it.id).candidates.length, S.MAX_CANDIDATES);
  assert.equal(st.addCandidate(it.id, { drill: 10, pinPap: 3, val: 40 }), null, "at most MAX_CANDIDATES");
  const before = st.item(it.id).layoutSavedAt;
  st.removeCandidate(it.id, st.item(it.id).candidates[4].id);
  st.chooseCandidate(it.id, k1.id);
  const x = st.item(it.id);
  assert.deepEqual([x.drill, x.pinPap, x.val, x.layoutNote], [70, 5, 30, "強め"]);
  assert.ok(x.candidates.some((y) => y.drill === 50 && y.pinPap === 4.5), "the replaced layout stays as a candidate");
  assert.ok(!x.candidates.some((y) => y.id === k1.id));
  assert.ok(x.layoutSavedAt >= before);
  // survives a reload
  const st2 = S.createStore(be, { catalog: CATALOG });
  assert.equal(st2.item(it.id).candidates.length, x.candidates.length);
});

test("stock: one record per ball with its USBC No.; reserve → planned ball, drilled → sold, removed → back on the shelf", () => {
  const st = fresh();
  const b = CATALOG.list().find((x) => x.brand === "Storm");
  const c = st.addCustomer({ familyName: "A" });
  const units = st.addStock({ ballKey: b.key }, { weightLb: 15, serials: ["ab-123 45", "AB12346"], cost: 18000, price: "24800" });
  assert.equal(units.length, 2);
  assert.equal(units[0].serial, "AB12345", "USBC No. normalised (upper case, no spaces or hyphens)");
  assert.equal(units[1].price, 24800);
  assert.throws(() => st.addStock({ ballKey: b.key }, { serials: ["AB12345"] }), /すでに/, "the same USBC No. is not counted twice");
  assert.throws(() => st.addStock({ ballKey: b.key }, {}), /個数/);
  assert.equal(st.addStock({ ballKey: b.key }, { weightLb: 14, count: 2 }).length, 2, "units without a USBC No. yet");
  const g = st.stockGroups().find((x) => x.weightLb === 15);
  assert.deepEqual([g.stock, g.reserved, g.sold, g.price], [2, 0, 0, [24800, 24800]]);

  const it = st.reserveStock(units[0].id, c.id);
  assert.equal(it.status, "planned"); assert.equal(it.serial, "AB12345"); assert.equal(it.stockId, units[0].id); assert.equal(it.weightLb, 15);
  assert.equal(st.stockUnit(units[0].id).status, "reserved");
  assert.throws(() => st.reserveStock(units[0].id, c.id), /もう/);
  assert.throws(() => st.removeStock(units[0].id), /削除できません/);

  st.markDrilled(it.id, "2026-12-30");
  assert.deepEqual([st.stockUnit(units[0].id).status, st.stockUnit(units[0].id).soldAt], ["sold", "2026-12-30"]);
  st.updateItem(it.id, { status: "planned" });
  assert.equal(st.stockUnit(units[0].id).status, "reserved", "back to planned → reserved again");

  st.removeItem(it.id);
  const u = st.stockUnit(units[0].id);
  assert.deepEqual([u.status, u.customerId, u.itemId], ["stock", null, null], "a removed planned ball goes back on the shelf");
  const it2 = st.reserveStock(units[1].id, c.id); st.markDrilled(it2.id);
  st.removeCustomer(c.id);
  assert.equal(st.stockUnit(units[1].id).status, "sold", "a sold ball stays sold (sales record)");

  st.updateStock(units[0].id, { serial: "zz 9", price: "" });
  assert.deepEqual([st.stockUnit(units[0].id).serial, st.stockUnit(units[0].id).price], ["ZZ9", null]);
  assert.throws(() => st.updateStock(units[0].id, { serial: "AB12346" }), /別のボール/);
  assert.ok(st.removeStock(units[0].id));
  // kept through export / import
  const json = st.exportJson(), other = fresh();
  assert.equal(other.importJson(json, "merge").stock, st.stock().length);
});

test("permissions: fixing a drill layout and managing stock need the granted permission", () => {
  const denied = new Set(["layout.confirm", "stock.manage"]);
  const st = S.createStore(S.memoryBackend(), { catalog: CATALOG, guard: (p) => { if (denied.has(p)) throw new Error("no " + p); return true; } });
  const c = st.addCustomer({ familyName: "A" });
  const b = CATALOG.list()[0];
  const it = st.addItem(c.id, { ballKey: b.key }, { status: "planned" });
  assert.ok(st.addCandidate(it.id, { drill: 70, pinPap: 5, val: 30 }), "proposing a candidate is open to everyone");
  assert.throws(() => st.saveLayout(it.id, { drill: 70, pinPap: 5, val: 30 }), /layout\.confirm/);
  assert.throws(() => st.chooseCandidate(it.id, st.item(it.id).candidates[0].id), /layout\.confirm/);
  assert.doesNotThrow(() => st.updateItem(it.id, { notes: "x", weightLb: 14 }), "other values are not guarded");
  assert.doesNotThrow(() => st.updateItem(it.id, { drill: st.item(it.id).drill }), "the same layout again is not a change");
  assert.throws(() => st.markDrilled(it.id), /layout\.confirm/, "marking a planned ball drilled is the driller's");
  assert.throws(() => st.addStock({ ballKey: b.key }, { count: 1 }), /stock\.manage/);
});

test("a customer app record joined into an older one: balls, stock and filled-in sheets move, the blank first sheet stays behind", () => {
  const s = S.createStore(S.memoryBackend());
  const old = s.addCustomer({ familyName: "山田", givenName: "次郎" }), app = s.addCustomer({ familyName: "ジロー", appNo: "123456" });
  assert.ok(MS.isBlank(s.currentMeasure(app)), "a new customer's first sheet is blank");
  assert.ok(!MS.isBlank({ ...s.currentMeasure(app), middleSpan: 4.25 }));
  const ball = s.addBall({ brand: "X", name: "Y" });
  const item = s.addItem(app.id, ball.id);
  s.mergeCustomer(app.id, old.id);
  assert.strictEqual(s.customer(app.id), null);
  assert.deepStrictEqual([s.customer(old.id).appNo, s.customer(old.id).measures.length], ["123456", 1]);
  assert.strictEqual(s.arsenalOf(old.id).map((a) => a.id)[0], item.id);
  assert.strictEqual(s.customers("123456")[0].id, old.id, "found by the お客様番号");
});
