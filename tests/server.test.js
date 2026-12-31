const test = require("node:test");
const assert = require("node:assert");
const http = require("node:http");
const path = require("node:path");
const { open } = require("../server/db.js");
const { createApp } = require("../server/app.js");

/** A server on a free port with a memory database and a clock the test moves. */
async function start(config = {}) {
  const t = { now: 1.8e12 };
  const store = open(":memory:");
  const app = createApp({ store, root: path.resolve(__dirname, ".."), config: { signup: "open", secureCookie: false, clock: () => t.now, ...config } });
  const server = http.createServer(app.handle);
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${server.address().port}`;
  return { t, base, store, app, close: () => new Promise((r) => server.close(r)) };
}
/** A browser: keeps its cookie, sends the CSRF header unless told not to. */
function browser(base) {
  let cookie = "";
  return async function req(method, url, body, { csrf = true, origin } = {}) {
    const headers = { "Content-Type": "application/json" };
    if (csrf && method !== "GET") headers["X-Lab"] = "1";
    if (origin) headers.Origin = origin;
    if (cookie) headers.Cookie = cookie;
    const r = await fetch(base + url, { method, headers, body: body ? JSON.stringify(body) : undefined });
    const sc = r.headers.get("set-cookie"); if (sc) cookie = sc.split(";")[0].endsWith("=") ? "" : sc.split(";")[0];
    const ct = r.headers.get("content-type") || "";
    return { status: r.status, headers: r.headers, body: ct.includes("json") ? await r.json() : await r.text() };
  };
}
const TERMS_V = require("../legal/version.json").version;
const cust = (id, name = "山田") => ({ id, familyName: name, givenName: "太郎", measures: [] });

test("sign-up, sign-in, CSRF, cookie flags and the generic failure message", async () => {
  const s = await start({ secureCookie: true });
  try {
    const a = browser(s.base);
    assert.strictEqual((await a("POST", "/api/signup", { agree: true, termsVersion: TERMS_V,  shopCode: "aoi-bowl", shopName: "あおいボウル", name: "店長", password: "masterpass" }, { csrf: false })).status, 403);   // no X-Lab
    const r = await a("POST", "/api/signup", { agree: true, termsVersion: TERMS_V,  shopCode: "aoi-bowl", shopName: "あおいボウル", name: "店長", password: "masterpass" });
    assert.strictEqual(r.status, 200);
    assert.match(r.headers.get("set-cookie"), /HttpOnly; SameSite=Strict; Secure/);
    assert.strictEqual((await a("GET", "/api/me")).body.user.name, "店長");
    assert.strictEqual((await a("POST", "/api/records", { changes: [] }, { origin: "https://evil.example" })).status, 403);   // foreign origin
    await a("POST", "/api/logout");
    assert.strictEqual((await a("GET", "/api/me")).status, 401);
    const wrong = await a("POST", "/api/login", { shopCode: "aoi-bowl", name: "店長", password: "nope" });
    const noUser = await a("POST", "/api/login", { shopCode: "aoi-bowl", name: "だれか", password: "nope" });
    const noShop = await a("POST", "/api/login", { shopCode: "nai", name: "店長", password: "nope" });
    assert.deepStrictEqual([wrong.status, noUser.status, noShop.status], [401, 401, 401]);
    assert.strictEqual(wrong.body.error, noShop.body.error);   // does not say which part was wrong
    assert.strictEqual((await a("POST", "/api/login", { shopCode: "AOI-BOWL", name: "店長", password: "masterpass" })).status, 200);
    assert.strictEqual((await a("POST", "/api/signup", { agree: true, termsVersion: TERMS_V,  shopCode: "aoi-bowl", shopName: "x", name: "y", password: "masterpass" })).status, 409);
  } finally { await s.close(); }
});

test("sign-up is closed or needs the code unless the operator opens it", async () => {
  const c = await start({ signup: "closed" });
  try { assert.strictEqual((await browser(c.base)("POST", "/api/signup", { agree: true, termsVersion: TERMS_V,  shopCode: "abc", shopName: "x", name: "y", password: "masterpass" })).status, 403); } finally { await c.close(); }
  const k = await start({ signup: "code", signupCode: "S3CRET" });
  try {
    const a = browser(k.base);
    assert.strictEqual((await a("POST", "/api/signup", { agree: true, termsVersion: TERMS_V,  shopCode: "abc", shopName: "x", name: "y", password: "masterpass", signupCode: "x" })).status, 403);
    assert.strictEqual((await a("POST", "/api/signup", { agree: true, termsVersion: TERMS_V,  shopCode: "abc", shopName: "x", name: "y", password: "masterpass", signupCode: "S3CRET" })).status, 200);
  } finally { await k.close(); }
});

test("shops never see each other's data", async () => {
  const s = await start();
  try {
    const a = browser(s.base), b = browser(s.base);
    await a("POST", "/api/signup", { agree: true, termsVersion: TERMS_V,  shopCode: "shop-a", shopName: "A", name: "店長", password: "masterpass" });
    await b("POST", "/api/signup", { agree: true, termsVersion: TERMS_V,  shopCode: "shop-b", shopName: "B", name: "店長", password: "masterpass" });
    await a("POST", "/api/records", { changes: [{ kind: "customers", id: "c_1", data: cust("c_1"), baseRev: 0 }] });
    assert.strictEqual((await a("GET", "/api/data")).body.data.customers.length, 1);
    assert.strictEqual((await b("GET", "/api/data")).body.data.customers.length, 0);
    // the same id in shop B is B's own record
    const r = await b("POST", "/api/records", { changes: [{ kind: "customers", id: "c_1", data: cust("c_1", "佐藤"), baseRev: 0 }] });
    assert.strictEqual(r.body.applied[0].rev, 1);
    assert.strictEqual((await a("GET", "/api/data")).body.data.customers[0].familyName, "山田");
  } finally { await s.close(); }
});

test("roles are checked on the server: staff cannot delete customers or use the admin API; admin mode needs the password again", async () => {
  const s = await start();
  try {
    const m = browser(s.base), g = browser(s.base);
    await m("POST", "/api/signup", { agree: true, termsVersion: TERMS_V,  shopCode: "shop", shopName: "店", name: "店長", password: "masterpass" });
    assert.strictEqual((await m("POST", "/api/admin/users", { name: "スタッフ", role: "general", password: "abcd" })).status, 200);   // admin mode right after sign-up
    await m("POST", "/api/records", { changes: [{ kind: "customers", id: "c_1", data: cust("c_1"), baseRev: 0 }, { kind: "customers", id: "c_2", data: { id: "c_2", familyName: "", givenName: "" }, baseRev: 0 }] });
    await g("POST", "/api/login", { shopCode: "shop", name: "スタッフ", password: "abcd" });
    assert.strictEqual((await g("POST", "/api/records", { changes: [{ kind: "customers", id: "c_1", deleted: true, baseRev: 1 }] })).status, 403);
    assert.strictEqual((await g("POST", "/api/records", { changes: [{ kind: "customers", id: "c_2", deleted: true, baseRev: 1 }] })).status, 200);   // a blank record may be tidied away
    assert.strictEqual((await g("GET", "/api/admin/users")).status, 403);
    assert.strictEqual((await g("POST", "/api/login", { shopCode: "shop", name: "スタッフ", password: "abcd", admin: true })).status, 403);
    assert.strictEqual((await g("POST", "/api/elevate", { password: "abcd" })).status, 403);
    // master: the ordinary sign-in is not admin mode
    await m("POST", "/api/logout"); await m("POST", "/api/login", { shopCode: "shop", name: "店長", password: "masterpass" });
    assert.strictEqual((await m("GET", "/api/admin/users")).body.error, "管理者ページでパスワードを入れ直してください");
    assert.strictEqual((await m("GET", "/api/admin/export")).status, 403);
    assert.strictEqual((await m("POST", "/api/elevate", { password: "wrong" })).status, 401);
    assert.strictEqual((await m("POST", "/api/elevate", { password: "masterpass" })).status, 200);
    assert.strictEqual((await m("GET", "/api/admin/users")).body.users.length, 2);
    s.t.now += 9 * 60000; assert.strictEqual((await m("GET", "/api/admin/log")).status, 200);   // input keeps it open
    s.t.now += 9 * 60000; assert.strictEqual((await m("GET", "/api/admin/log")).status, 200);
    s.t.now += 10 * 60000 + 1000; assert.strictEqual((await m("GET", "/api/admin/log")).status, 403);   // 10 minutes without input
    // the master may delete a customer without admin mode (it is daily work)
    assert.strictEqual((await m("POST", "/api/records", { changes: [{ kind: "customers", id: "c_1", deleted: true, baseRev: 1 }] })).status, 200);
    // the last master cannot be removed or demoted
    await m("POST", "/api/elevate", { password: "masterpass" });
    const me = (await m("GET", "/api/admin/users")).body.users.find((u) => u.role === "master");
    assert.strictEqual((await m("PATCH", `/api/admin/users/${me.id}`, { role: "general" })).status, 409);
    const log = (await m("GET", "/api/admin/log")).body.log.map((l) => l.action);
    assert.ok(log.includes("お客様を削除") && log.includes("管理者ページに入る") && log.includes("アカウントを追加"));
  } finally { await s.close(); }
});

test("lock after five wrong passwords; sessions end when idle, on password change and when the account is stopped", async () => {
  const s = await start();
  try {
    const m = browser(s.base), g = browser(s.base), g2 = browser(s.base);
    await m("POST", "/api/signup", { agree: true, termsVersion: TERMS_V,  shopCode: "shop", shopName: "店", name: "店長", password: "masterpass" });
    const st = (await m("POST", "/api/admin/users", { name: "スタッフ", role: "general", password: "abcd" })).body.user;
    for (let i = 0; i < 5; i++) await g("POST", "/api/login", { shopCode: "shop", name: "スタッフ", password: "x" });
    assert.match((await g("POST", "/api/login", { shopCode: "shop", name: "スタッフ", password: "abcd" })).body.error, /待ってください/);
    s.t.now += 31000;
    assert.strictEqual((await g("POST", "/api/login", { shopCode: "shop", name: "スタッフ", password: "abcd" })).status, 200);
    s.t.now += 29 * 60000; assert.strictEqual((await g("GET", "/api/me")).status, 200);
    s.t.now += 31 * 60000; assert.strictEqual((await g("GET", "/api/me")).status, 401);   // shop idle time: 30 min
    await g("POST", "/api/login", { shopCode: "shop", name: "スタッフ", password: "abcd" });
    await g2("POST", "/api/login", { shopCode: "shop", name: "スタッフ", password: "abcd" });
    assert.strictEqual((await g("POST", "/api/password", { oldPassword: "abcd", newPassword: "efgh" })).status, 200);
    assert.strictEqual((await g("GET", "/api/me")).status, 200);
    assert.strictEqual((await g2("GET", "/api/me")).status, 401);   // the other browser is signed out
    assert.strictEqual((await m("GET", "/api/me")).status, 401);   // the master was idle too
    await m("POST", "/api/login", { shopCode: "shop", name: "店長", password: "masterpass", admin: true });
    assert.strictEqual((await m("PATCH", `/api/admin/users/${st.id}`, { disabled: true })).status, 200);
    assert.strictEqual((await g("GET", "/api/me")).status, 401);
  } finally { await s.close(); }
});

test("sync: revisions, conflicts and the changes feed", async () => {
  const s = await start();
  try {
    const a = browser(s.base), b = browser(s.base);
    await a("POST", "/api/signup", { agree: true, termsVersion: TERMS_V,  shopCode: "shop", shopName: "店", name: "店長", password: "masterpass" });
    await a("POST", "/api/admin/users", { name: "スタッフ", role: "general", password: "abcd" });
    await b("POST", "/api/login", { shopCode: "shop", name: "スタッフ", password: "abcd" });
    const r1 = (await a("POST", "/api/records", { changes: [{ kind: "customers", id: "c_1", data: cust("c_1"), baseRev: 0 }] })).body;
    const seq0 = (await b("GET", "/api/data")).body.seq;
    // two devices edit the same customer from rev 1: the first wins, the second gets the stored version back
    const ra = (await a("POST", "/api/records", { changes: [{ kind: "customers", id: "c_1", data: cust("c_1", "山田2"), baseRev: 1 }] })).body;
    const rb = (await b("POST", "/api/records", { changes: [{ kind: "customers", id: "c_1", data: cust("c_1", "山田3"), baseRev: 1 }] })).body;
    assert.strictEqual(ra.applied[0].rev, 2);
    assert.strictEqual(rb.applied.length, 0);
    assert.strictEqual(rb.conflicts[0].data.familyName, "山田2");
    const ch = (await b("GET", `/api/changes?since=${seq0}`)).body;
    assert.deepStrictEqual(ch.changes.map((c) => [c.id, c.rev, c.data.familyName]), [["c_1", 2, "山田2"]]);
    assert.ok(r1.seq < ch.seq);
    // bad input is refused
    assert.strictEqual((await a("POST", "/api/records", { changes: [{ kind: "users", id: "x", data: { id: "x" }, baseRev: 0 }] })).status, 400);
    assert.strictEqual((await a("POST", "/api/records", { changes: [{ kind: "customers", id: "../x", data: { id: "../x" }, baseRev: 0 }] })).status, 400);
    assert.strictEqual((await a("POST", "/api/records", { changes: [{ kind: "customers", id: "c_9", data: { id: "c_8" }, baseRev: 0 }] })).status, 400);
    // export and import (admin mode)
    const ex = (await a("GET", "/api/admin/export")).body;
    assert.strictEqual(ex.customers.length, 1);
    const im = (await a("POST", "/api/admin/import", { mode: "replace", data: { customers: [cust("c_7", "新")], balls: [], arsenal: [] } })).body;
    assert.strictEqual(im.imported.customers, 1);
    assert.deepStrictEqual((await b("GET", "/api/data")).body.data.customers.map((c) => c.id), ["c_7"]);
  } finally { await s.close(); }
});

test("static files: the app only, with the security headers; the page carries the service marker and a CSP", async () => {
  const s = await start();
  try {
    const a = browser(s.base);
    const page = await a("GET", "/");
    assert.strictEqual(page.status, 200);
    assert.match(page.body, /<meta name="lab-service" content="1">/);
    const csp = page.headers.get("content-security-policy");
    assert.match(csp, /script-src 'self' 'sha256-[A-Za-z0-9+/=]+'/);
    assert.match(csp, /frame-ancestors 'none'/);
    assert.strictEqual(page.headers.get("x-content-type-options"), "nosniff");
    assert.strictEqual((await a("GET", "/js/store.js")).status, 200);
    const adm = await fetch(s.base + "/admin.html", { redirect: "manual" });
    assert.deepStrictEqual([adm.status, adm.headers.get("location")], [302, "/#admin"]);
    for (const p of ["/server/app.js", "/tests/server.test.js", "/package.json", "/.git/config", "/js/../server/db.js", "/%2e%2e/server/db.js", "/data/lab.sqlite", "/SPECIFICATION.md"])
      assert.strictEqual((await a("GET", p)).status, 404, p);
    assert.strictEqual((await a("GET", "/api/data")).status, 401);
  } finally { await s.close(); }
});

test("per-address limit on sign-in attempts", async () => {
  const s = await start();
  try {
    const a = browser(s.base);
    let last;
    for (let i = 0; i < 31; i++) last = await a("POST", "/api/login", { shopCode: "x", name: "y", password: "z" });
    assert.strictEqual(last.status, 429);
  } finally { await s.close(); }
});

test("terms: agreed at sign-up and recorded; a shop without a record (or with an older version) is asked, by a master only", async () => {
  const s = await start();
  try {
    const a = browser(s.base);
    const body = { shopCode: "shop", shopName: "店", name: "店長", password: "masterpass" };
    assert.strictEqual((await a("POST", "/api/signup", body)).status, 400);   // no agreement
    assert.strictEqual((await a("POST", "/api/signup", { ...body, agree: true, termsVersion: "0.1" })).status, 400);   // agreed to another version
    assert.strictEqual((await a("POST", "/api/signup", { ...body, agree: true, termsVersion: TERMS_V })).status, 200);
    const me = (await a("GET", "/api/me")).body;
    assert.strictEqual(me.terms.agreed, TERMS_V);
    assert.strictEqual(me.terms.agreedBy, "店長");
    assert.ok((await a("GET", "/api/admin/log")).body.log.some((l) => l.action === "利用規約とプライバシーポリシーに同意"));
    // a shop the operator made (or one that agreed to an older version): the master is asked; staff cannot agree for the shop
    await a("POST", "/api/admin/users", { name: "スタッフ", role: "general", password: "abcd" });
    s.store.st("UPDATE shops SET terms_version = '0.9'").run();
    assert.strictEqual((await a("GET", "/api/me")).body.terms.agreed, "0.9");
    const g = browser(s.base);
    await g("POST", "/api/login", { shopCode: "shop", name: "スタッフ", password: "abcd" });
    assert.strictEqual((await g("POST", "/api/terms/agree", { version: TERMS_V })).status, 403);
    assert.strictEqual((await a("POST", "/api/terms/agree", { version: "0.9" })).status, 409);
    const ok = await a("POST", "/api/terms/agree", { version: TERMS_V });
    assert.deepStrictEqual([ok.status, ok.body.terms.agreed], [200, TERMS_V]);
    assert.strictEqual((await a("POST", "/api/terms/agree", { version: TERMS_V }, { csrf: false })).status, 403);   // CSRF applies here too
  } finally { await s.close(); }
});

test("legal pages: the operator's details filled in (escaped), unset ones marked; the shop notice carries the signed-in shop's name", async () => {
  const s = await start({ operator: { OPERATOR_NAME: "株式会社<テスト>", OPERATOR_EMAIL: "support@example.jp" } });
  try {
    const a = browser(s.base);
    const t = await a("GET", "/legal/terms.html");
    assert.strictEqual(t.status, 200);
    assert.match(t.body, /株式会社&lt;テスト&gt;/);
    assert.match(t.body, /〔未設定：運営者の住所〕/);
    assert.doesNotMatch(t.body, /\{\{[A-Z_]+\}\}/);
    assert.match(t.body, new RegExp(`第 ${TERMS_V.replace(".", "\\.")} 版`));
    assert.match(t.headers.get("content-security-policy"), /default-src 'self'/);
    const p = await a("GET", "/legal/privacy.html");
    assert.match(p.body, /support@example\.jp/);
    assert.doesNotMatch(p.body, /\{\{[A-Z_]+\}\}/);
    assert.match((await a("GET", "/legal/shop-notice.html")).body, /〔店舗名〕/);
    await a("POST", "/api/signup", { agree: true, termsVersion: TERMS_V, shopCode: "aoi", shopName: "あおいボウル", name: "店長", password: "masterpass" });
    assert.match((await a("GET", "/legal/shop-notice.html")).body, /あおいボウル（以下「当店」）/);
    assert.strictEqual((await a("GET", "/legal/legal.css")).status, 200);
    assert.strictEqual((await a("GET", "/legal/../server/app.js")).status, 404);
    assert.strictEqual(t.headers.get("x-robots-tag"), null);   // production is indexable
  } finally { await s.close(); }
});

test("a test environment says so on every page and stays out of search engines; the demo shop is made and reset", async () => {
  const s = await start({ env: "staging" });
  try {
    const a = browser(s.base);
    const page = await a("GET", "/");
    assert.match(page.body, /<meta name="lab-env" content="テスト環境">/);
    assert.match(page.body, /<title>［テスト環境］/);
    assert.strictEqual(page.headers.get("x-robots-tag"), "noindex, nofollow");
    assert.strictEqual((await a("GET", "/api/config")).body.env, "テスト環境");
    assert.match((await a("GET", "/legal/terms.html")).body, /テスト環境：この文書は確認用です/);
    const { seedDemo, DEMO } = require("../server/demo.js");
    assert.deepStrictEqual(await seedDemo(s.store, { termsVersion: TERMS_V }), { created: true });
    assert.deepStrictEqual(await seedDemo(s.store, { termsVersion: TERMS_V }), { created: false });   // kept when it exists
    const r = await a("POST", "/api/login", { shopCode: DEMO.code, name: "店長", password: "demo-master" });
    assert.strictEqual(r.status, 200);
    const d = (await a("GET", "/api/data")).body;
    assert.ok(d.data.customers.length >= 1, "the demo customers are there");
    const c = d.data.customers[0];
    await a("POST", "/api/records", { changes: [{ kind: "customers", id: c.id, data: { ...c, notes: "テスターの変更" }, baseRev: d.revs[`customers:${c.id}`] }] });
    await seedDemo(s.store, { reset: true, termsVersion: TERMS_V });
    assert.strictEqual((await a("GET", "/api/me")).status, 401);   // the reset ends the demo sessions
    await a("POST", "/api/login", { shopCode: DEMO.code, name: "スタッフ", password: "demo-staff" });
    const after = (await a("GET", "/api/data")).body.data.customers.find((x) => x.id === c.id);
    assert.notStrictEqual(after.notes, "テスターの変更");
  } finally { await s.close(); }
});

test("granted permissions on the server: fixing a layout and changing stock need them; reserving a ball does not", async () => {
  const s = await start();
  try {
    const m = browser(s.base), g = browser(s.base);
    await m("POST", "/api/signup", { agree: true, termsVersion: TERMS_V, shopCode: "shop", shopName: "店", name: "店長", password: "masterpass" });
    const staff = (await m("POST", "/api/admin/users", { name: "スタッフ", role: "general", password: "abcd" })).body.user;
    assert.deepStrictEqual(staff.perms, []);
    const item = { id: "a_1", customerId: "c_1", ballKey: "storm|x", status: "planned", drill: 50, pinPap: 4.5, val: 45 };
    const unit = { id: "s_1", ballKey: "storm|x", weightLb: 15, serial: "AB1", cost: 18000, price: 24800, status: "stock" };
    assert.strictEqual((await m("POST", "/api/records", { changes: [{ kind: "customers", id: "c_1", data: cust("c_1"), baseRev: 0 }, { kind: "arsenal", id: "a_1", data: item, baseRev: 0 }, { kind: "stock", id: "s_1", data: unit, baseRev: 0 }] })).body.applied.length, 3);
    await g("POST", "/api/login", { shopCode: "shop", name: "スタッフ", password: "abcd" });
    assert.strictEqual((await g("GET", "/api/data")).body.data.stock.length, 1, "stock is synced");
    // staff without the grant: candidates and notes yes, the layout no; reserving yes, prices no
    assert.strictEqual((await g("POST", "/api/records", { changes: [{ kind: "arsenal", id: "a_1", data: { ...item, notes: "相談", candidates: [{ id: "L1", drill: 70, pinPap: 5, val: 30 }] }, baseRev: 1 }] })).status, 200);
    const r1 = await g("POST", "/api/records", { changes: [{ kind: "arsenal", id: "a_1", data: { ...item, drill: 70 }, baseRev: 2 }] });
    assert.strictEqual(r1.status, 403); assert.match(r1.body.error, /ドリラー/);
    assert.strictEqual((await g("POST", "/api/records", { changes: [{ kind: "stock", id: "s_1", data: { ...unit, status: "reserved", customerId: "c_1", itemId: "a_1" }, baseRev: 1 }] })).status, 200);
    assert.strictEqual((await g("POST", "/api/records", { changes: [{ kind: "stock", id: "s_1", data: { ...unit, status: "reserved", price: 1 }, baseRev: 2 }] })).status, 403);
    assert.strictEqual((await g("POST", "/api/records", { changes: [{ kind: "stock", id: "s_2", data: { ...unit, id: "s_2", serial: "AB2" }, baseRev: 0 }] })).status, 403);
    assert.strictEqual((await g("POST", "/api/records", { changes: [{ kind: "arsenal", id: "a_1", data: { ...item, status: "owned", drilledAt: "2026-12-31" }, baseRev: 2 }] })).status, 403, "drilling is the driller's");
    // the master gives the driller's permission
    assert.strictEqual((await m("PATCH", `/api/admin/users/${staff.id}`, { perms: ["layout.confirm", "nonsense"] })).body.user.perms.join(), "layout.confirm");
    assert.deepStrictEqual((await g("GET", "/api/me")).body.user.perms, ["layout.confirm"]);
    assert.strictEqual((await g("POST", "/api/records", { changes: [{ kind: "arsenal", id: "a_1", data: { ...item, drill: 70 }, baseRev: 2 }] })).status, 200);
    assert.ok((await m("GET", "/api/admin/log")).body.log.some((l) => l.action === "権限を変更" && /ドリラー/.test(l.detail)));
  } finally { await s.close(); }
});
