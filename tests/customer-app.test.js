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
const codeIn = (s, to) => { const m = s.mailer.recent().find((x) => x.to === to); return m && (m.subject.match(/(\d{6})/) || [])[1]; };
const CT = TERMS.customer.version;
/** E-mail → code → signed in (or a ticket for a new address). */
async function enter(s, b, email) {
  assert.strictEqual((await b("POST", "/api/c/code", { email })).status, 200);
  return (await b("POST", "/api/c/enter", { email, code: codeIn(s, require("../js/auth.js").normEmail(email)) })).body;
}
async function register(s, b, email, extra = {}) {
  const e = await enter(s, b, email);
  assert.strictEqual(e.state, "new");
  return b("POST", "/api/c/register", { ticket: e.ticket, familyName: "山田", givenName: "太郎", kanaFamily: "やまだ", kanaGiven: "たろう", phone: "090-1111-2222", agree: true, termsVersion: CT, ...extra });
}

async function shopWithCustomer(s, code = "shop") {
  const m = browser(s.base);
  await m("POST", "/api/signup", { agree: true, termsVersion: TERMS.version, shopCode: code, shopName: code === "shop" ? "あおいボウル" : `ボウル ${code}`, name: "店長", password: "masterpass" });
  const cust = { id: "c_1", familyName: "山田", givenName: "太郎", email: "Taro@Example.com", notes: "スタッフのメモ", measures: [{ id: "m1", date: "2026-12-01", middleSpan: 4.2, notes: "内部メモ" }] };
  await m("POST", "/api/records", { changes: [
    { kind: "customers", id: "c_1", data: cust, baseRev: 0 },
    { kind: "customers", id: "c_2", data: { id: "c_2", familyName: "佐藤", givenName: "花子", email: "family@example.com" }, baseRev: 0 },
    { kind: "customers", id: "c_3", data: { id: "c_3", familyName: "佐藤", givenName: "一郎", email: "family@example.com" }, baseRev: 0 },
    { kind: "arsenal", id: "a_1", data: { id: "a_1", customerId: "c_1", ballKey: "storm|x", status: "owned", drill: 50, pinPap: 4, val: 45, notes: "店のメモ" }, baseRev: 0 },
    { kind: "arsenal", id: "a_2", data: { id: "a_2", customerId: "c_2", ballKey: "storm|y", status: "owned", drill: 60, pinPap: 5, val: 40 }, baseRev: 0 },
    { kind: "stock", id: "s_1", data: { id: "s_1", ballKey: "storm|x", weightLb: 15, cost: 18000, price: 24800, status: "stock" }, baseRev: 0 }] });
  return m;
}

test("customer app: sign-in code — 10 minutes, 5 tries, 60 s between sends, 5 an hour; the same answer for every address; an account signs in without a password", async () => {
  const s = await start();
  try {
    const m = await shopWithCustomer(s), c = browser(s.base), c2 = browser(s.base);
    assert.strictEqual((await c("POST", "/api/c/code", { email: "not-an-address" })).status, 400);
    assert.deepStrictEqual((await c("POST", "/api/c/code", { email: " New@Example.com " })).body, { ok: true, email: "new@example.com" });
    const mail = s.mailer.recent()[0];
    assert.strictEqual(mail.to, "new@example.com"); assert.match(mail.subject, /サインインのコード \d{6}/); assert.match(mail.text, /10 分有効/);
    assert.strictEqual((await c("POST", "/api/c/code", { email: "new@example.com" })).status, 429, "60 s between sends");
    // wrong codes: 5 tries, then the code ends
    for (let i = 0; i < 4; i++) assert.match((await c("POST", "/api/c/enter", { email: "new@example.com", code: "000000" === codeIn(s, "new@example.com") ? "111111" : "000000" })).body.error, /コードが違います/);
    assert.match((await c("POST", "/api/c/enter", { email: "new@example.com", code: "999999" === codeIn(s, "new@example.com") ? "888888" : "999999" })).body.error, /5 回/);
    assert.strictEqual((await c("POST", "/api/c/enter", { email: "new@example.com", code: codeIn(s, "new@example.com") })).status, 400, "the code no longer works");
    // expiry
    s.t.now += 61000; await c("POST", "/api/c/code", { email: "new@example.com" });
    s.t.now += 11 * 60000;
    assert.match((await c("POST", "/api/c/enter", { email: "new@example.com", code: codeIn(s, "new@example.com") })).body.error, /期限/);
    // at most 5 sends an hour
    for (let i = 0; i < 3; i++) { s.t.now += 61000; assert.strictEqual((await c("POST", "/api/c/code", { email: "new@example.com" })).status, 200); }
    s.t.now += 61000; assert.strictEqual((await c("POST", "/api/c/code", { email: "new@example.com" })).status, 429, "five an hour");
    // a new address gets a ticket (no account yet); the ticket works once and for 30 minutes
    s.t.now += 3600000;
    const e = await enter(s, c, "new@example.com");
    assert.deepStrictEqual([e.state, e.email, typeof e.ticket], ["new", "new@example.com", "string"]);
    assert.strictEqual((await c("GET", "/api/c/me")).status, 401, "not signed in before registering");
    const reg = { ticket: e.ticket, familyName: "新井", givenName: "一郎", agree: true, termsVersion: CT };
    assert.strictEqual((await c("POST", "/api/c/register", { ...reg, agree: false })).status, 400);
    assert.strictEqual((await c("POST", "/api/c/register", { ...reg, givenName: "" })).status, 400);
    s.t.now += 31 * 60000;
    assert.match((await c("POST", "/api/c/register", reg)).body.error, /受付時間/);
    const e2 = await enter(s, c, "new@example.com");
    const r = await c("POST", "/api/c/register", { ...reg, ticket: e2.ticket });
    assert.strictEqual(r.status, 200, JSON.stringify(r.body));
    assert.deepStrictEqual([r.body.account.email, r.body.main, r.body.result], ["new@example.com", null, "none"]);
    assert.strictEqual((await c("POST", "/api/c/register", { ...reg, ticket: e2.ticket })).status, 400, "the ticket works once");
    assert.strictEqual((await c("GET", "/api/c/me")).status, 200, "registering signs in");
    // next time: the code signs in at once (a second browser; a used code needs no 60 s wait); sign-out ends only that session
    assert.deepStrictEqual(await enter(s, c2, "NEW@example.com"), { state: "in" });
    await c2("POST", "/api/c/logout");
    assert.strictEqual((await c2("GET", "/api/c/me")).status, 401);
    assert.strictEqual((await c("GET", "/api/c/me")).status, 200);
    // a customer session is not a staff session
    for (const [mm, u] of [["GET", "/api/data"], ["GET", "/api/me"], ["GET", "/api/customers/c_1/app"], ["GET", "/api/app/requests"]]) assert.strictEqual((await c(mm, u)).status, 401, u);
    assert.strictEqual((await c("POST", "/api/records", { changes: [{ kind: "arsenal", id: "a_1", data: { id: "a_1", customerId: "c_1", drill: 90 }, baseRev: 1 }] })).status, 401);
    assert.ok(m);
  } finally { await s.close(); }
});

test("customer app: invite code links at once; only their own record, without staff notes, prices or other customers; unlink", async () => {
  const s = await start();
  try {
    const m = await shopWithCustomer(s), c = browser(s.base);
    const inv = (await m("POST", "/api/customers/c_2/app")).body;
    assert.match(inv.code, /^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/);
    assert.ok(inv.link.endsWith(`/?app=customer#join=${inv.code}`));
    assert.ok((await m("GET", "/api/customers/c_2/app")).body.invite, "an open invite is shown");
    assert.strictEqual((await register(s, c, "hanako@example.com", { code: "AAAA-AAAA" })).status, 400, "a wrong code");
    s.t.now += 61000;
    const e = await enter(s, c, "hanako@example.com");
    const r = await c("POST", "/api/c/register", { ticket: e.ticket, code: inv.code.toLowerCase().replace("-", " "), familyName: "佐藤", givenName: "花子", agree: true, termsVersion: CT });
    assert.strictEqual(r.status, 200, JSON.stringify(r.body));
    assert.deepStrictEqual([r.body.result, r.body.main], ["invite", { code: "shop", name: "あおいボウル", state: "linked", no: "" }], "the invite's center becomes the main one");
    const st = (await m("GET", "/api/customers/c_2/app")).body;
    assert.deepStrictEqual([st.linked.email, st.invite], ["hanako@example.com", null]);
    const d = (await c("GET", "/api/c/data")).body;
    assert.strictEqual(d.customer.id, "c_2"); assert.deepStrictEqual(d.arsenal.map((a) => a.id), ["a_2"]);
    assert.strictEqual(JSON.stringify(d).includes("18000"), false, "no purchase prices"); assert.strictEqual(JSON.stringify(d).includes("太郎"), false, "no other customers");
    await m("DELETE", "/api/customers/c_2/app");
    assert.strictEqual((await c("GET", "/api/c/data")).status, 404);
  } finally { await s.close(); }
});

test("customer app: the proven address matching one record links at once (notes left out); a family's shared address goes to the center; one account for two shops", async () => {
  const s = await start();
  try {
    const a = await shopWithCustomer(s, "shop"), b = await shopWithCustomer(s, "shop-b"), c = browser(s.base), f = browser(s.base);
    const r = (await register(s, c, "taro@example.com", { shop: "shop" })).body;
    assert.deepStrictEqual([r.result, r.main.state], ["auto", "linked"], "the record's address (Taro@Example.com) is this one");
    const d = (await c("GET", "/api/c/data")).body;
    assert.strictEqual(d.customer.id, "c_1"); assert.strictEqual(d.customer.notes, undefined); assert.strictEqual(d.customer.measures[0].notes, undefined);
    assert.strictEqual(d.customer.measures[0].middleSpan, 4.2); assert.strictEqual(d.arsenal[0].notes, undefined);
    assert.ok((await a("GET", "/api/admin/log")).body.log.some((l) => /自動でつないだ/.test(l.action)), "the center's log says so");
    // the same person at a second shop: an invite links it too; the main center stays
    const codeB = (await b("POST", "/api/customers/c_2/app")).body.code;
    const after = (await c("POST", "/api/c/link", { code: codeB })).body;
    assert.deepStrictEqual([after.shops.length, after.main.code], [2, "shop"]);
    assert.strictEqual((await c("GET", "/api/c/data?shop=shop-b")).body.shop.code, "shop-b");
    // two records share the address: not guessed, the center is asked
    const rf = (await register(s, f, "family@example.com", { shop: "shop", familyName: "佐藤", givenName: "花子" })).body;
    assert.strictEqual(rf.result, "waiting"); assert.match(rf.main.no, /^\d{4}$/);
    assert.strictEqual((await a("GET", "/api/app/requests")).body.requests[0].no, rf.main.no, "the staff see the same 受付番号");
    assert.match(await (await fetch(s.base + "/dev/mail")).text(), /サインインのコード/);
  } finally { await s.close(); }
  const p = await start({ env: "production" });
  try { assert.strictEqual((await fetch(p.base + "/dev/mail")).status, 404); } finally { await p.close(); }
});

test("customer app: self-registration with a main center; the center links the record, makes a new one or declines; until then no shop data", async () => {
  const s = await start();
  try {
    const m = await shopWithCustomer(s), c = browser(s.base), c2 = browser(s.base), c3 = browser(s.base);
    assert.strictEqual((await register(s, c, "a@example.com", { shop: "nowhere" })).status, 400, "a center that does not exist");
    assert.deepStrictEqual((await c("GET", "/api/c/shops?q=" + encodeURIComponent("あおい"))).body.shops, [{ code: "shop", name: "あおいボウル" }]);
    assert.deepStrictEqual((await c("GET", "/api/c/shops?q=shop")).body.shops, [{ code: "shop", name: "あおいボウル" }]);
    assert.deepStrictEqual((await c("GET", "/api/c/shops?q=%25")).body.shops, [], "LIKE wildcards are literal");
    s.t.now += 61000;
    const r = (await register(s, c, "yamada@example.com", { shop: "shop" })).body;
    assert.deepStrictEqual([r.result, r.main.state], ["waiting", "waiting"]);
    assert.strictEqual(r.profile.kanaFamily, "やまだ");
    assert.strictEqual((await c("GET", "/api/c/data")).status, 404, "no shop data while waiting");
    const rq = (await m("GET", "/api/app/requests")).body.requests;
    assert.deepStrictEqual(rq.map((x) => [x.email, x.familyName, x.phone, x.no]), [["yamada@example.com", "山田", "090-1111-2222", r.main.no]]);
    assert.strictEqual((await m("POST", `/api/app/requests/${rq[0].id}`, { customerId: "c_404" })).status, 404);
    assert.strictEqual((await m("POST", `/api/app/requests/${rq[0].id}`, { customerId: "c_1" })).status, 200);
    assert.deepStrictEqual((await c("GET", "/api/c/me")).body.main, { code: "shop", name: "あおいボウル", state: "linked", no: "" });
    assert.strictEqual((await c("GET", "/api/c/data")).body.customer.id, "c_1");
    assert.deepStrictEqual((await m("GET", "/api/app/requests")).body, { requests: [], linked: ["c_1"] }, "the staff are told which records are already in the app");
    // a second person: the center makes a new customer from the profile; it reaches the staff as a change
    await register(s, c2, "hanako@example.com", { shop: "shop", familyName: "鈴木", givenName: "花子" });
    const seq0 = (await m("GET", "/api/data")).body.seq;
    const id2 = (await m("GET", "/api/app/requests")).body.requests[0].id;
    const made = (await m("POST", `/api/app/requests/${id2}`, { create: true })).body;
    const ch = (await m("GET", `/api/changes?since=${seq0}`)).body.changes.find((x) => x.id === made.customerId);
    assert.deepStrictEqual([ch.kind, ch.data.familyName, ch.data.givenName, ch.data.email], ["customers", "鈴木", "花子", "hanako@example.com"]);
    assert.strictEqual((await c2("GET", "/api/c/data")).body.customer.familyName, "鈴木");
    // a third: declined, then fixes the profile and asks again (the same 受付番号)
    await register(s, c3, "jiro@example.com", { shop: "shop", givenName: "次郎" });
    const q3 = (await m("GET", "/api/app/requests")).body.requests[0];
    await m("DELETE", `/api/app/requests/${q3.id}`);
    assert.strictEqual((await c3("GET", "/api/c/me")).body.main.state, "declined");
    assert.deepStrictEqual((await m("GET", "/api/app/requests")).body.requests, []);
    assert.strictEqual((await c3("PATCH", "/api/c/profile", { familyName: "山田", givenName: "次郎", kanaFamily: "やまだ", kanaGiven: "じろう" })).body.profile.kanaGiven, "じろう");
    const again = (await c3("POST", "/api/c/main", { shop: "shop" })).body;
    assert.deepStrictEqual([again.main.state, again.main.no], ["waiting", q3.no]);
    assert.strictEqual((await m("GET", "/api/app/requests")).body.requests[0].kanaGiven, "じろう");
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
