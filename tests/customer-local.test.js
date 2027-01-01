// The trial edition's customer app: the exchange between the shop's app and the customer app (js/exchange.js), kept in
// an artifact database, and the customer side on it (js/customer-local.js) with the same rules as the server.
const test = require("node:test");
const assert = require("node:assert");
const crypto = require("node:crypto");
const X = require("../js/exchange.js");
const L = require("../js/customer-local.js");
const S = require("../js/store.js");

const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), m }; };
const tick = () => new Promise((r) => setTimeout(r, 5));

/** A stand-in for the `db` capability: one collection, snapshots after each write (as the real store delivers them). */
function fakeDb() {
  const docs = new Map(), subs = new Set();
  const snap = () => ({ metadata: { fromCache: false }, docs: [...docs].map(([id, d]) => ({ id, data: () => JSON.parse(JSON.stringify(d)) })) });
  const fire = () => setTimeout(() => subs.forEach((f) => f(snap())), 1);
  return {
    docs,
    collection: () => ({
      doc: (id) => ({ set: async (d) => { docs.set(id, JSON.parse(JSON.stringify(d))); fire(); }, delete: async () => { docs.delete(id); fire(); } }),
      onSnapshot(next) { subs.add(next); setTimeout(() => next(snap()), 1); return () => subs.delete(next); }
    })
  };
}
const side = (ex, t, staffName) => L.create({ exchange: ex, staff: () => (staffName ? { name: staffName } : null), log: () => {}, subtle: crypto.webcrypto.subtle, random: (n) => crypto.randomBytes(n), clock: () => t.now, device: mem() });
const codeOf = (c, to) => (c.outbox().find((m) => m.to === to) || {}).code;

test("exchange: two devices share the records through the database; a record written before connecting is sent; deletions follow", async () => {
  const db = fakeDb(), a = X.createExchange({ storage: mem() }), b = X.createExchange({ storage: mem() });
  a.put({ id: "acc.1", email: "a@example.com" });   // before the database: kept and sent on connect
  assert.strictEqual(await a.connect(db, "data/users/u"), true);
  assert.strictEqual(a.mode(), "account");
  await a.flush(); await tick();
  assert.ok(db.docs.has("acc.1"));
  let heard = 0; b.onChange(() => heard++);
  await b.connect(db, "data/users/u"); await tick();
  assert.deepStrictEqual(b.get("acc.1"), { id: "acc.1", email: "a@example.com" });
  assert.ok(heard > 0, "the other device hears it");
  b.put({ id: "req.1", no: "1234" }); await b.flush(); await tick();
  assert.strictEqual(a.get("req.1").no, "1234");
  a.del("req.1"); await a.flush(); await tick();
  assert.strictEqual(b.get("req.1"), null, "a deletion reaches the other device");
  assert.deepStrictEqual(b.list("acc."), [{ id: "acc.1", email: "a@example.com" }]);
});

test("trial customer app: code sign-in, registration choosing the center, auto-link by address in the shop's app, views without staff notes; the customer app never reads the shop's data", async () => {
  const db = fakeDb(), t = { now: 1.8e12 };
  // the shop's app (PC) and the customer app (phone): separate browsers, one database
  const shopX = X.createExchange({ storage: mem() }), custX = X.createExchange({ storage: mem() });
  await shopX.connect(db, "data/users/u"); await custX.connect(db, "data/users/u");
  const store = S.createStore(S.memoryBackend());
  const c1 = store.addCustomer({ familyName: "山田", givenName: "太郎", email: "Taro@Example.com", notes: "スタッフのメモ" });
  store.addCustomer({ familyName: "佐藤", givenName: "花子" });
  const autos = [];
  L.attachShop({ exchange: shopX, store, shopName: () => "あおいボウル", onAuto: (n) => autos.push(n), clock: () => t.now });
  const staff = side(shopX, t, "店長"), cust = side(custX, t, null);
  await shopX.flush(); await tick();
  // the center is found from the customer app
  assert.deepStrictEqual(await cust.shops("あおい"), [{ code: "local", name: "あおいボウル" }]);
  // code: wrong tries count, 60 s between sends
  await cust.start("taro@example.com");
  await assert.rejects(cust.start("taro@example.com"), /送ったばかり/);
  const code = codeOf(cust, "taro@example.com");
  assert.match(code, /^\d{6}$/);
  await assert.rejects(cust.enter("taro@example.com", code === "000000" ? "111111" : "000000"), /あと 4 回/);
  await assert.rejects(cust.enter("taro@example.com", code === "000000" ? "111111" : "000000"), /あと 3 回/);
  const e = await cust.enter("TARO@example.com", code);
  assert.strictEqual(e.state, "new");
  await assert.rejects(cust.enter("taro@example.com", code), /期限/, "a code works once");
  await assert.rejects(cust.register({ ticket: e.ticket, shop: "local" }), /同意/);
  await assert.rejects(cust.register({ ticket: e.ticket, shop: "local", agree: true }), /お名前/);
  const r = await cust.register({ ticket: e.ticket, shop: "local", agree: true, familyName: "タロウ" });
  assert.deepStrictEqual([r.result, r.main.state], ["pending", "pending"], "the shop's app links it as soon as it is open");
  await custX.flush(); await tick(); await new Promise((res) => setTimeout(res, 450));   // the shop's app handles it
  assert.deepStrictEqual(autos, ["山田 太郎"], "the address on exactly one record: linked to it by the shop's app");
  await shopX.flush(); await tick();
  const me = await cust.me();
  assert.deepStrictEqual([me.main.state, me.shops.length], ["linked", 1]);
  const v = await cust.data();
  assert.strictEqual(v.customer.id, c1.id); assert.strictEqual(v.customer.notes, undefined); assert.strictEqual(JSON.stringify(v).includes("佐藤"), false);
  // the shop changes the record: the view follows
  store.updateCustomer(c1.id, { phone: "090-0000-1111" });
  await new Promise((res) => setTimeout(res, 450)); await shopX.flush(); await tick();
  assert.strictEqual((await cust.data()).customer.phone, "090-0000-1111");
  // no matching record: a new record with the name given and a お客様番号, linked at once; no check by the center
  t.now += 61000;
  const cust2 = side(custX, t, null);
  await cust2.start("jiro@example.com");
  const e2 = await cust2.enter("jiro@example.com", codeOf(cust2, "jiro@example.com"));
  await cust2.register({ ticket: e2.ticket, shop: "local", agree: true, familyName: "ジロー" });
  await custX.flush(); await tick(); await new Promise((res) => setTimeout(res, 450)); await shopX.flush(); await tick(); await new Promise((res) => setTimeout(res, 450)); await shopX.flush(); await tick();
  const made = store.db.customers.find((c) => c.familyName === "ジロー");
  assert.ok(made); assert.match(made.appNo, /^\d{6}$/);
  const m2 = await cust2.me();
  assert.deepStrictEqual([m2.main.state, m2.main.appNo], ["linked", made.appNo]);
  assert.strictEqual(custX.list("req.").length, 0, "the note with the name is gone");
  assert.strictEqual(staff.requests, undefined, "nothing for the center to approve");
  // optional: the staff join it into an older record
  const old = store.addCustomer({ familyName: "山田", givenName: "次郎" });
  store.mergeCustomer(made.id, old.id);
  await staff.moveLink(made.id, old.id, "山田 次郎");
  await assert.rejects(cust2.moveLink(made.id, old.id), /スタッフ/);
  assert.strictEqual(store.db.customers.find((c) => c.id === old.id).appNo, made.appNo);
  await new Promise((res) => setTimeout(res, 450)); await shopX.flush(); await tick();
  assert.strictEqual((await cust2.data()).customer.id, old.id);
  // an invite code links at once
  const inv = await staff.invite(store.db.customers[1].id, "佐藤 花子");
  await shopX.flush(); await tick();
  t.now += 61000;
  const cust3 = side(custX, t, null);
  await cust3.start("hanako@example.com");
  const e3 = await cust3.enter("hanako@example.com", codeOf(cust3, "hanako@example.com"));
  const r3 = await cust3.register({ ticket: e3.ticket, code: inv.code, agree: true });
  assert.deepStrictEqual([r3.result, r3.main.state], ["invite", "linked"]);
  // signing in again: the code signs in the registered address
  await cust.logout();
  t.now += 61000;
  await cust.start("taro@example.com");
  assert.deepStrictEqual(await cust.enter("taro@example.com", codeOf(cust, "taro@example.com")), { state: "in" });
  // kept small: apart from the trial mailbox (the customer's own inbox), no address, and no name outside a waiting request
  await custX.flush(); await tick();
  const kept = JSON.stringify(custX.list("").filter((x) => !x.id.startsWith("mail.") && !x.id.startsWith("view.")));
  for (const w of ["@example.com", "ジロー", "タロウ"]) assert.ok(!kept.includes(w), `${w} is not kept`);
  assert.ok(custX.list("mail.").length <= 5, "the mailbox keeps 5");
  // the customer deletes the account: link and request go, the shop keeps its record
  await cust.deleteAccount();
  assert.strictEqual(await cust.me(), null);
  assert.strictEqual(custX.list("lnk.").filter((l) => l.customerId === c1.id).length, 0);
  assert.ok(store.db.customers.some((c) => c.id === c1.id));
});
