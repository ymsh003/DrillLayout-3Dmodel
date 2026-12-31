const test = require("node:test");
const assert = require("node:assert");
const { webcrypto, randomBytes } = require("node:crypto");
global.btoa = global.btoa || ((s) => Buffer.from(s, "binary").toString("base64"));
global.atob = global.atob || ((s) => Buffer.from(s, "base64").toString("binary"));
const A = require("../js/auth.js");

const store = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), m }; };
function env(storage = store(), t = { now: 1e12 }) {
  return { storage, session: store(), subtle: webcrypto.subtle, random: (n) => new Uint8Array(randomBytes(n)), clock: () => t.now };
}

test("first account is the master; passwords are kept only as salted hashes", async () => {
  const e = env(), a = A.createLocal(e);
  assert.ok(a.needsSetup());
  const u = await a.setup({ shopName: "テスト店", name: "店長", password: "masterpass" });
  assert.strictEqual(u.role, "master");
  const raw = e.storage.getItem(A.KEY);
  assert.ok(!raw.includes("masterpass"));
  const saved = JSON.parse(raw).users[0];
  assert.ok(saved.hash && saved.salt && saved.iter === A.ITER);
  await assert.rejects(a.setup({ name: "x", password: "12345678" }), /すでに/);
});

test("staff cannot do master-only actions; masters can", async () => {
  assert.ok(A.can({ role: "master" }, "customers.delete"));
  assert.ok(!A.can({ role: "general" }, "customers.delete"));
  assert.ok(!A.can({ role: "general" }, "data.export"));
  assert.ok(A.can({ role: "general" }, "customers.edit"));   // anything not listed is daily work
  assert.ok(!A.can(null, "customers.edit"));
  const e = env(), a = A.createLocal(e);
  await a.setup({ name: "店長", password: "masterpass" });
  const s = await a.addUser({ name: "スタッフA", role: "general", password: "1234" });
  a.signOut();
  await a.signIn(s.id, "1234");
  await assert.rejects(a.addUser({ name: "B", role: "general", password: "1234" }), /管理者だけ/);
  assert.throws(() => a.setShop({ name: "x" }), /管理者だけ/);
  assert.throws(() => a.log(), /管理者だけ/);
});

test("wrong password is refused, and five in a row lock the account for 30 s", async () => {
  const t = { now: 1e12 }, e = env(store(), t), a = A.createLocal(e);
  const m = await a.setup({ name: "店長", password: "masterpass" }); a.signOut();
  for (let i = 0; i < 5; i++) await assert.rejects(a.signIn(m.id, "nope"), /違います/);
  await assert.rejects(a.signIn(m.id, "masterpass"), /待ってください/);
  t.now += 31000;
  assert.strictEqual((await a.signIn(m.id, "masterpass")).name, "店長");
});

test("the last master can be neither demoted, stopped nor removed; nobody removes themself", async () => {
  const a = A.createLocal(env());
  const m = await a.setup({ name: "店長", password: "masterpass" });
  const s = await a.addUser({ name: "スタッフ", role: "general", password: "abcd" });
  assert.throws(() => a.setRole(m.id, "general"), /管理者が 1 人も/);
  assert.throws(() => a.removeUser(m.id), /自分/);
  assert.throws(() => a.setDisabled(m.id, true), /自分/);
  a.setRole(s.id, "master");
  a.setRole(m.id, "general");                 // now another master exists
  assert.strictEqual(a.current().role, "general");
  assert.throws(() => a.removeUser(s.id), /管理者だけ/);
});

test("stopped accounts cannot sign in; reset password works; short passwords are refused", async () => {
  const a = A.createLocal(env());
  await a.setup({ name: "店長", password: "masterpass" });
  await assert.rejects(a.addUser({ name: "短い", role: "master", password: "1234" }), /8 文字以上/);
  await assert.rejects(a.addUser({ name: "店長", role: "general", password: "1234" }), /同じ名前/);
  const s = await a.addUser({ name: "スタッフ", role: "general", password: "abcd" });
  a.setDisabled(s.id, true);
  await a.resetPassword(s.id, "wxyz");
  a.signOut();
  await assert.rejects(a.signIn(s.id, "wxyz"), /使えません/);
});

test("session survives a reload of the tab, ends after the idle time and on sign-out", async () => {
  const t = { now: 1e12 }, storage = store(), session = store();
  const mk = () => A.createLocal({ ...env(storage, t), session });
  const a = mk();
  await a.setup({ name: "店長", password: "masterpass" });
  assert.strictEqual(mk().resume().name, "店長");
  t.now += 31 * 60000;
  assert.strictEqual(mk().resume(), null);
  const b = mk(); const id = b.users()[0].id; await b.signIn(id, "masterpass"); b.signOut();
  assert.strictEqual(mk().resume(), null);
});

test("the store refuses guarded actions when the guard throws", () => {
  global.window = global.window || {};
  const S = require("../js/store.js");
  const deny = (p) => { if (["customers.delete", "data.export", "data.import", "balls.delete"].includes(p)) throw new Error("この操作は管理者だけができます"); return true; };
  const st = S.createStore(S.memoryBackend(), { guard: deny });
  const c = st.addCustomer({ familyName: "山田" });
  assert.throws(() => st.removeCustomer(c.id), /管理者だけ/);
  assert.throws(() => st.exportJson(), /管理者だけ/);
  assert.throws(() => st.importJson("{}"), /管理者だけ/);
  assert.strictEqual(st.db.customers.length, 1);
  const blank = st.addCustomer({});
  st.removeCustomer(blank.id, { blank: true });   // an empty record from "new customer" is tidied away
  assert.strictEqual(st.db.customers.length, 1);
});

test("admin page: a master's admin actions need the password typed again, and admin mode times out", async () => {
  const t = { now: 1e12 }, e = env(store(), t), a = A.createLocal(e);
  const m = await a.setup({ name: "店長", password: "masterpass" });
  assert.ok(a.elevated());                                   // just set the password at setup
  const s = await a.addUser({ name: "スタッフ", role: "general", password: "abcd" });
  a.signOut();
  await a.signIn(m.id, "masterpass");                        // the ordinary sign-in
  assert.ok(!a.elevated());
  await assert.rejects(a.addUser({ name: "B", role: "general", password: "abcd" }), /入れ直して/);
  assert.throws(() => a.log(), /入れ直して/);
  await assert.rejects(a.elevate("wrong"), /違います/);
  await a.elevate("masterpass");
  assert.ok(a.elevated());
  a.setShop({ name: "店" });
  t.now += A.ELEV_MS - 1000; a.touchAdmin();               // input on the admin page keeps it on
  t.now += A.ELEV_MS - 1000; assert.ok(a.elevated());
  t.now += 2000; assert.ok(!a.elevated());                   // 10 minutes without input
  assert.throws(() => a.setShop({ name: "x" }), /入れ直して/);
  await a.elevate("masterpass"); a.leaveAdmin();             // leaving the page ends it
  assert.ok(!a.elevated());
  // the admin sign-in path: masters only, and it starts in admin mode
  a.signOut();
  await assert.rejects(a.signIn(s.id, "abcd", { admin: true }), /管理者のアカウントではありません/);
  await a.signIn(m.id, "masterpass", { admin: true });
  assert.ok(a.elevated());
  // staff can never enter it
  a.signOut(); await a.signIn(s.id, "abcd");
  await assert.rejects(a.elevate("abcd"), /管理者のアカウントで/);
  assert.ok(!a.elevated());
});

test("admin mode survives a reload of the tab, not a new tab", async () => {
  const t = { now: 1e12 }, storage = store(), session = store();
  const mk = () => A.createLocal({ ...env(storage, t), session });
  const a = mk(); await a.setup({ name: "店長", password: "masterpass" });
  const b = mk(); assert.ok(b.resume()); assert.ok(b.elevated());
  const c = A.createLocal({ ...env(storage, t), session: store() }); assert.strictEqual(c.resume(), null); assert.ok(!c.elevated());
});

test("grantable permissions: a master has them; staff only when given", () => {
  const A = require("../js/auth.js");
  const m = { role: "master" }, g = { role: "general" }, d = { role: "general", perms: ["layout.confirm", "bogus"] };
  assert.ok(A.can(m, "layout.confirm") && A.can(m, "stock.manage"));
  assert.ok(!A.can(g, "layout.confirm") && !A.can(g, "stock.manage"));
  assert.ok(A.can(d, "layout.confirm") && !A.can(d, "stock.manage"));
  assert.deepEqual(A.permsOf(d.perms), ["layout.confirm"], "unknown permissions are dropped");
  assert.ok(!A.can(d, "users.manage"), "a grant does not open master-only actions");
  assert.match(A.denyText("layout.confirm"), /ドリラー/);
});
