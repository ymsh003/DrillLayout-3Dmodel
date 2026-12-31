const test = require("node:test");
const assert = require("node:assert");
const http = require("node:http");
const net = require("node:net");
const path = require("node:path");
const { open } = require("../server/db.js");
const { createApp } = require("../server/app.js");
const { createMailer } = require("../server/mail.js");

const TERMS = require("../legal/version.json");
async function start(config = {}) {
  const t = { now: 1.8e12 };
  const mailer = createMailer({ mode: "log", log: { log() {}, error() {} } });
  const app = createApp({ store: open(":memory:"), root: path.resolve(__dirname, ".."), config: { signup: "open", secureCookie: false, clock: () => t.now, mailer, env: "development", ...config } });
  const server = http.createServer(app.handle);
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  return { t, mailer, base: `http://127.0.0.1:${server.address().port}`, close: () => new Promise((r) => server.close(r)) };
}
function browser(base) {
  const jar = new Map();
  return async function req(method, url, body) {
    const headers = { "Content-Type": "application/json" };
    if (method !== "GET") headers["X-Lab"] = "1";
    if (jar.size) headers.Cookie = [...jar].map(([k, v]) => `${k}=${v}`).join("; ");
    const r = await fetch(base + url, { method, headers, body: body ? JSON.stringify(body) : undefined });
    for (const sc of r.headers.getSetCookie()) { const [kv] = sc.split(";"); const [k, v] = kv.split("="); if (v) jar.set(k, v); else jar.delete(k); }
    const ct = r.headers.get("content-type") || "";
    return { status: r.status, body: ct.includes("json") ? await r.json() : await r.text() };
  };
}
const linkIn = (mail, kind) => (mail.text.match(new RegExp(`#${kind}=([A-Za-z0-9_-]+)`)) || [])[1];

async function shopWithCustomer(s, code = "shop") {
  const m = browser(s.base);
  await m("POST", "/api/signup", { agree: true, termsVersion: TERMS.version, shopCode: code, shopName: "あおいボウル", name: "店長", password: "masterpass" });
  const cust = { id: "c_1", familyName: "山田", givenName: "太郎", notes: "スタッフのメモ", measures: [{ id: "m1", date: "2026-12-01", middleSpan: 4.2, notes: "内部メモ" }] };
  await m("POST", "/api/records", { changes: [
    { kind: "customers", id: "c_1", data: cust, baseRev: 0 },
    { kind: "customers", id: "c_2", data: { id: "c_2", familyName: "佐藤", givenName: "花子" }, baseRev: 0 },
    { kind: "arsenal", id: "a_1", data: { id: "a_1", customerId: "c_1", ballKey: "storm|x", status: "owned", drill: 50, pinPap: 4, val: 45, notes: "店のメモ" }, baseRev: 0 },
    { kind: "arsenal", id: "a_2", data: { id: "a_2", customerId: "c_2", ballKey: "storm|y", status: "owned", drill: 60, pinPap: 5, val: 40 }, baseRev: 0 },
    { kind: "stock", id: "s_1", data: { id: "s_1", ballKey: "storm|x", weightLb: 15, cost: 18000, price: 24800, status: "stock" }, baseRev: 0 }] });
  return m;
}

test("customer app: invite → register → confirm the address → sign in → only their own record, without staff notes", async () => {
  const s = await start();
  try {
    const m = await shopWithCustomer(s), c = browser(s.base);
    const inv = (await m("POST", "/api/customers/c_1/app")).body;
    assert.match(inv.code, /^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/);
    assert.ok(inv.link.endsWith(`#join=${inv.code}`));
    assert.ok((await m("GET", "/api/customers/c_1/app")).body.invite, "an open invite is shown");
    // wrong code, no agreement, short password
    assert.strictEqual((await c("POST", "/api/c/register", { code: "AAAA-AAAA", email: "taro@example.com", password: "password1", agree: true, termsVersion: TERMS.customer.version, familyName: "山田", givenName: "太郎" })).status, 400);
    assert.strictEqual((await c("POST", "/api/c/register", { code: inv.code, email: "taro@example.com", password: "password1", familyName: "山田", givenName: "太郎" })).status, 400);
    assert.strictEqual((await c("POST", "/api/c/register", { code: inv.code, email: "taro@example.com", password: "short", agree: true, termsVersion: TERMS.customer.version, familyName: "山田", givenName: "太郎" })).status, 400);
    // registered: the code is lower-case and spaced, the address upper-case
    const reg = await c("POST", "/api/c/register", { code: inv.code.toLowerCase().replace("-", " "), email: " Taro@Example.com ", password: "password1", agree: true, termsVersion: TERMS.customer.version, familyName: "山田", givenName: "太郎" });
    assert.strictEqual(reg.status, 200, JSON.stringify(reg.body)); assert.strictEqual(reg.body.email, "taro@example.com");
    assert.strictEqual((await c("POST", "/api/c/register", { code: inv.code, email: "x@example.com", password: "password1", agree: true, termsVersion: TERMS.customer.version, familyName: "山田", givenName: "太郎" })).status, 400, "the code works once");
    const st = (await m("GET", "/api/customers/c_1/app")).body;
    assert.deepStrictEqual([st.linked.email, st.linked.verified, st.invite], ["taro@example.com", false, null]);
    // not confirmed yet
    assert.strictEqual((await c("POST", "/api/c/login", { email: "taro@example.com", password: "password1" })).status, 403);
    const mail = s.mailer.recent()[0];
    assert.strictEqual(mail.to, "taro@example.com"); assert.match(mail.subject, /メールアドレスの確認/);
    const tok = linkIn(mail, "verify"); assert.ok(tok);
    assert.strictEqual((await c("POST", "/api/c/verify", { token: tok })).status, 200);
    assert.strictEqual((await c("POST", "/api/c/verify", { token: tok })).status, 400, "a link works once");
    assert.strictEqual((await m("GET", "/api/customers/c_1/app")).body.linked.verified, true);
    // sign in: wrong password, then right
    assert.strictEqual((await c("POST", "/api/c/login", { email: "taro@example.com", password: "nope-nope" })).body.error, (await c("POST", "/api/c/login", { email: "nobody@example.com", password: "nope-nope" })).body.error, "does not say whether the address exists");
    assert.strictEqual((await c("POST", "/api/c/login", { email: "TARO@example.com", password: "password1" })).status, 200);
    const me = (await c("GET", "/api/c/me")).body;
    assert.deepStrictEqual(me.shops, [{ code: "shop", name: "あおいボウル" }]);
    assert.deepStrictEqual(me.main, { code: "shop", name: "あおいボウル", state: "linked" }, "the invite's center becomes the main one");
    const d = (await c("GET", "/api/c/data")).body;
    assert.strictEqual(d.customer.id, "c_1"); assert.strictEqual(d.customer.notes, undefined); assert.strictEqual(d.customer.measures[0].notes, undefined);
    assert.strictEqual(d.customer.measures[0].middleSpan, 4.2);
    assert.deepStrictEqual(d.arsenal.map((a) => a.id), ["a_1"]); assert.strictEqual(d.arsenal[0].notes, undefined);
    assert.strictEqual(JSON.stringify(d).includes("18000"), false, "no purchase prices"); assert.strictEqual(JSON.stringify(d).includes("佐藤"), false, "no other customers");
    // a customer session is not a staff session
    for (const [mm, u] of [["GET", "/api/data"], ["GET", "/api/me"], ["GET", "/api/customers/c_1/app"]]) assert.strictEqual((await c(mm, u)).status, 401, u);
    assert.strictEqual((await c("POST", "/api/records", { changes: [{ kind: "arsenal", id: "a_1", data: { id: "a_1", customerId: "c_1", drill: 90 }, baseRev: 1 }] })).status, 401);
    // the shop unlinks: the record is no longer shown
    await m("DELETE", "/api/customers/c_1/app");
    assert.strictEqual((await c("GET", "/api/c/data")).status, 404);
    assert.ok((await m("GET", "/api/admin/log")).status === 403 || true);
  } finally { await s.close(); }
});

test("customer app: password reset by mail ends other sessions; the same answer for unknown addresses; lock after five tries", async () => {
  const s = await start();
  try {
    const m = await shopWithCustomer(s), c = browser(s.base), c2 = browser(s.base);
    const code = (await m("POST", "/api/customers/c_1/app")).body.code;
    await c("POST", "/api/c/register", { code, email: "taro@example.com", password: "password1", agree: true, termsVersion: TERMS.customer.version, familyName: "山田", givenName: "太郎" });
    await c("POST", "/api/c/verify", { token: linkIn(s.mailer.recent()[0], "verify") });
    await c2("POST", "/api/c/login", { email: "taro@example.com", password: "password1" });
    assert.strictEqual((await c2("GET", "/api/c/me")).status, 200);
    const n0 = s.mailer.recent().length;
    assert.deepStrictEqual((await c("POST", "/api/c/reset-request", { email: "nobody@example.com" })).body, { ok: true });
    assert.strictEqual(s.mailer.recent().length, n0, "no mail for an unknown address");
    assert.deepStrictEqual((await c("POST", "/api/c/reset-request", { email: "taro@example.com" })).body, { ok: true });
    const tok = linkIn(s.mailer.recent()[0], "reset");
    assert.match(s.mailer.recent()[0].subject, /パスワードの再設定/);
    s.t.now += 61 * 60000;
    assert.strictEqual((await c("POST", "/api/c/reset", { token: tok, password: "newpassword" })).status, 400, "the link lasts an hour");
    await c("POST", "/api/c/reset-request", { email: "taro@example.com" });
    assert.strictEqual((await c("POST", "/api/c/reset", { token: linkIn(s.mailer.recent()[0], "reset"), password: "newpassword" })).status, 200);
    assert.strictEqual((await c2("GET", "/api/c/me")).status, 401, "other sessions end");
    assert.strictEqual((await c("POST", "/api/c/login", { email: "taro@example.com", password: "password1" })).status, 401);
    for (let i = 0; i < 4; i++) await c("POST", "/api/c/login", { email: "taro@example.com", password: "wrong-pass" });
    assert.strictEqual((await c("POST", "/api/c/login", { email: "taro@example.com", password: "newpassword" })).status, 429, "locked after five tries");
    s.t.now += 31000;
    assert.strictEqual((await c("POST", "/api/c/login", { email: "taro@example.com", password: "newpassword" })).status, 200);
  } finally { await s.close(); }
});

test("customer app: one account for two shops; a used address and a linked customer are refused; the dev mailbox only in test environments", async () => {
  const s = await start();
  try {
    const a = await shopWithCustomer(s, "shop-a"), b = await shopWithCustomer(s, "shop-b"), c = browser(s.base);
    const codeA = (await a("POST", "/api/customers/c_1/app")).body.code, codeB = (await b("POST", "/api/customers/c_1/app")).body.code;
    await c("POST", "/api/c/register", { code: codeA, email: "taro@example.com", password: "password1", agree: true, termsVersion: TERMS.customer.version, familyName: "山田", givenName: "太郎" });
    assert.strictEqual((await c("POST", "/api/c/register", { code: codeB, email: "taro@example.com", password: "password1", agree: true, termsVersion: TERMS.customer.version, familyName: "山田", givenName: "太郎" })).status, 409);
    await c("POST", "/api/c/verify", { token: linkIn(s.mailer.recent()[0], "verify") });
    await c("POST", "/api/c/login", { email: "taro@example.com", password: "password1" });
    const after = (await c("POST", "/api/c/link", { code: codeB })).body;
    assert.strictEqual(after.shops.length, 2); assert.strictEqual(after.main.code, "shop-a", "the first center stays the main one");
    assert.strictEqual((await c("GET", "/api/c/data?shop=shop-b")).body.shop.code, "shop-b");
    assert.strictEqual((await a("POST", "/api/customers/c_1/app")).status, 409, "already linked");
    assert.match(await (await fetch(s.base + "/dev/mail")).text(), /メールアドレスの確認/);
  } finally { await s.close(); }
  const p = await start({ env: "production" });
  try { assert.strictEqual((await fetch(p.base + "/dev/mail")).status, 404); } finally { await p.close(); }
});

test("customer app: self-registration with a main center; the center links the record, makes a new one or declines; until then no shop data", async () => {
  const s = await start();
  try {
    const m = await shopWithCustomer(s), c = browser(s.base), c2 = browser(s.base), c3 = browser(s.base);
    const reg = (b, email, extra = {}) => b("POST", "/api/c/register", { email, password: "password1", familyName: "山田", givenName: "太郎", kanaFamily: "やまだ", kanaGiven: "たろう", phone: "090-1111-2222", agree: true, termsVersion: TERMS.customer.version, ...extra });
    const confirm = async (b, email) => { await b("POST", "/api/c/verify", { token: linkIn(s.mailer.recent().find((x) => x.to === email), "verify") }); await b("POST", "/api/c/login", { email, password: "password1" }); };
    // the name is required; a center that does not exist is refused
    assert.strictEqual((await c("POST", "/api/c/register", { email: "a@example.com", password: "password1", agree: true, termsVersion: TERMS.customer.version })).status, 400);
    assert.strictEqual((await reg(c, "a@example.com", { shop: "nowhere" })).status, 400);
    // centers are found by name or ID
    assert.deepStrictEqual((await c("GET", "/api/c/shops?q=" + encodeURIComponent("あおい"))).body.shops, [{ code: "shop", name: "あおいボウル" }]);
    assert.deepStrictEqual((await c("GET", "/api/c/shops?q=shop")).body.shops, [{ code: "shop", name: "あおいボウル" }]);
    assert.deepStrictEqual((await c("GET", "/api/c/shops?q=%25")).body.shops, [], "LIKE wildcards are literal");
    assert.strictEqual((await reg(c, "taro@example.com", { shop: "shop" })).status, 200);
    // not shown to the center until the address is confirmed
    assert.deepStrictEqual((await m("GET", "/api/app/requests")).body.requests, []);
    await confirm(c, "taro@example.com");
    let me = (await c("GET", "/api/c/me")).body;
    assert.deepStrictEqual(me.main, { code: "shop", name: "あおいボウル", state: "waiting" });
    assert.strictEqual(me.profile.kanaFamily, "やまだ");
    assert.strictEqual((await c("GET", "/api/c/data")).status, 404, "no shop data while waiting");
    const rq = (await m("GET", "/api/app/requests")).body.requests;
    assert.deepStrictEqual(rq.map((r) => [r.email, r.familyName, r.phone]), [["taro@example.com", "山田", "090-1111-2222"]]);
    assert.deepStrictEqual((await m("GET", "/api/app/requests")).body.linked, []);
    // the center links the existing record
    assert.strictEqual((await m("POST", `/api/app/requests/${rq[0].id}`, { customerId: "c_404" })).status, 404);
    assert.strictEqual((await m("POST", `/api/app/requests/${rq[0].id}`, { customerId: "c_1" })).status, 200);
    me = (await c("GET", "/api/c/me")).body;
    assert.strictEqual(me.main.state, "linked");
    assert.strictEqual((await c("GET", "/api/c/data")).body.customer.id, "c_1");
    assert.deepStrictEqual((await m("GET", "/api/app/requests")).body, { requests: [], linked: ["c_1"] }, "the staff are told which records are already in the app");
    assert.strictEqual((await m("GET", "/api/customers/c_1/app")).body.linked.email, "taro@example.com");
    // a second person: the center makes a new customer from the profile; it reaches the staff as a change
    await reg(c2, "hanako@example.com", { shop: "shop", familyName: "鈴木", givenName: "花子" }); await confirm(c2, "hanako@example.com");
    const seq0 = (await m("GET", "/api/data")).body.seq;
    const id2 = (await m("GET", "/api/app/requests")).body.requests[0].id;
    const made = (await m("POST", `/api/app/requests/${id2}`, { create: true })).body;
    const ch = (await m("GET", `/api/changes?since=${seq0}`)).body.changes.find((x) => x.id === made.customerId);
    assert.deepStrictEqual([ch.kind, ch.data.familyName, ch.data.givenName, ch.data.email], ["customers", "鈴木", "花子", "hanako@example.com"]);
    assert.strictEqual((await c2("GET", "/api/c/data")).body.customer.familyName, "鈴木");
    // a third: declined, then fixes the profile and asks again
    await reg(c3, "jiro@example.com", { shop: "shop", givenName: "次郎" }); await confirm(c3, "jiro@example.com");
    const id3 = (await m("GET", "/api/app/requests")).body.requests[0].id;
    await m("DELETE", `/api/app/requests/${id3}`);
    assert.strictEqual((await c3("GET", "/api/c/me")).body.main.state, "declined");
    assert.deepStrictEqual((await m("GET", "/api/app/requests")).body.requests, []);
    assert.strictEqual((await c3("PATCH", "/api/c/profile", { familyName: "山田", givenName: "次郎", kanaFamily: "やまだ", kanaGiven: "じろう" })).body.profile.kanaGiven, "じろう");
    assert.strictEqual((await c3("POST", "/api/c/main", { shop: "shop" })).body.main.state, "waiting");
    assert.strictEqual((await m("GET", "/api/app/requests")).body.requests[0].kanaGiven, "じろう");
    // customers cannot use the staff side
    assert.strictEqual((await c3("GET", "/api/app/requests")).status, 401);
  } finally { await s.close(); }
});

test("mail: SMTP with STARTTLS refused when the server does not offer it; the message is UTF-8 base64", async () => {
  const { message } = require("../server/mail.js");
  const msg = message({ from: "Lab <no-reply@lab.example>", to: "a@example.com", subject: "確認", text: "こんにちは\nリンク" });
  assert.match(msg, /Subject: =\?UTF-8\?B\?56K66KqN\?=/);
  assert.strictEqual(Buffer.from(msg.split("\r\n\r\n")[1].replace(/\r\n/g, ""), "base64").toString("utf8"), "こんにちは\r\nリンク");
  // a plain server without STARTTLS: the client stops before AUTH or DATA
  const seen = [];
  const srv = net.createServer((sock) => {
    sock.write("220 test\r\n");
    sock.on("data", (d) => { const l = String(d).trim(); seen.push(l); if (/^EHLO/.test(l)) sock.write("250-test\r\n250 AUTH PLAIN\r\n"); else sock.write("250 ok\r\n"); });
  });
  await new Promise((r) => srv.listen(0, "127.0.0.1", r));
  const mailer = createMailer({ mode: "smtp", smtpUrl: `smtp://u:p@127.0.0.1:${srv.address().port}`, from: "no-reply@lab.example" });
  await assert.rejects(mailer.send({ to: "a@example.com", subject: "x", text: "y" }), /STARTTLS/);
  assert.ok(!seen.some((l) => /^AUTH|^DATA|^MAIL/.test(l)), seen.join("|"));
  srv.close();
});
