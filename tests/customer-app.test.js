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
  const mailer = createMailer({ mode: "log", log: { log() {}, error() {} }, keep: true });
  const store = config.store || open(":memory:");
  const app = createApp({ store, root: path.resolve(__dirname, ".."), config: { signup: "open", secureCookie: false, clock: () => t.now, mailer, env: "development", ...config } });
  const server = http.createServer(app.handle);
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  return { t, mailer, store, app, base: `http://127.0.0.1:${server.address().port}`, close: () => new Promise((r) => server.close(r)) };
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
  return b("POST", "/api/c/register", { ticket: e.ticket, familyName: "山田", givenName: "太郎", kanaFamily: "やまだ", kanaGiven: "たろう", agree: true, termsVersion: CT, ...extra });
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
    const reg = { ticket: e.ticket, agree: true, termsVersion: CT };
    assert.strictEqual((await c("POST", "/api/c/register", { ...reg, agree: false })).status, 400);
    assert.strictEqual((await c("POST", "/api/c/register", { ...reg, shop: "nowhere" })).status, 400);
    s.t.now += 31 * 60000;
    assert.match((await c("POST", "/api/c/register", reg)).body.error, /受付時間/);
    const e2 = await enter(s, c, "new@example.com");
    const r = await c("POST", "/api/c/register", { ...reg, ticket: e2.ticket });
    assert.strictEqual(r.status, 200, JSON.stringify(r.body));
    assert.deepStrictEqual([r.body.account.email, r.body.main, r.body.result], [undefined, null, "none"], "no address is sent back (none is kept)");
    assert.strictEqual((await c("POST", "/api/c/register", { ...reg, ticket: e2.ticket })).status, 400, "the ticket works once");
    assert.strictEqual((await c("GET", "/api/c/me")).status, 200, "registering signs in");
    // next time: the code signs in at once (a second browser; a used code needs no 60 s wait); sign-out ends only that session
    assert.deepStrictEqual(await enter(s, c2, "NEW@example.com"), { state: "in" });
    await c2("POST", "/api/c/logout");
    assert.strictEqual((await c2("GET", "/api/c/me")).status, 401);
    assert.strictEqual((await c("GET", "/api/c/me")).status, 200);
    // a customer session is not a staff session
    for (const [mm, u] of [["GET", "/api/data"], ["GET", "/api/me"], ["GET", "/api/customers/c_1/app"], ["PUT", "/api/customers/c_1/app"]]) assert.strictEqual((await c(mm, u)).status, 401, u);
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
    assert.deepStrictEqual([r.body.result, r.body.main], ["invite", { code: "shop", name: "あおいボウル", state: "linked", appNo: "" }], "the invite's center becomes the main one");
    const st = (await m("GET", "/api/customers/c_2/app")).body;
    assert.deepStrictEqual([st.linked.email, typeof st.linked.since, st.invite], [undefined, "string", null]);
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
    const rf = (await register(s, f, "family@example.com", { shop: "shop", familyName: "佐藤" })).body;
    assert.deepStrictEqual([rf.result, rf.main.state], ["created", "linked"], "a new record, ready at once");
    assert.match(rf.main.appNo, /^\d{6}$/);
    assert.strictEqual((await a("PUT", "/api/customers/c_3/app", { no: rf.main.appNo })).body.linked ? "ok" : "", "ok", "the staff may join it to the right record later");
    assert.match(await (await fetch(s.base + "/dev/mail")).text(), /サインインのコード/);
  } finally { await s.close(); }
  const p = await start({ env: "production" });
  try { assert.strictEqual((await fetch(p.base + "/dev/mail")).status, 404); } finally { await p.close(); }
});

test("a test environment reachable from outside (DEV_MAIL_KEY): the mails it would send open only with the key", async () => {
  const s = await start({ devMailKey: "k".repeat(24) });
  try {
    await s.mailer.send({ to: "taro@example.com", subject: "【ラボ】サインインのコード 123456", text: "123456" });
    const none = await fetch(s.base + "/dev/mail"), bad = await fetch(s.base + "/dev/mail?key=wrong"), ok = await fetch(s.base + "/dev/mail?key=" + "k".repeat(24));
    assert.strictEqual(none.status, 401); assert.doesNotMatch(await none.text(), /123456/);
    assert.strictEqual(bad.status, 403); assert.doesNotMatch(await bad.text(), /123456/);
    assert.strictEqual(ok.status, 200); assert.match(await ok.text(), /123456/);
  } finally { await s.close(); }
});

test("customer app: choosing a main center links at once — a new record at the center with a お客様番号, no check by the center; the staff may join an older record later", async () => {
  const s = await start();
  try {
    const m = await shopWithCustomer(s), c = browser(s.base), c2 = browser(s.base);
    assert.strictEqual((await register(s, c, "a@example.com", { shop: "nowhere" })).status, 400, "a center that does not exist");
    assert.deepStrictEqual((await c("GET", "/api/c/shops?q=" + encodeURIComponent("あおい"))).body.shops, [{ code: "shop", name: "あおいボウル" }]);
    assert.deepStrictEqual((await c("GET", "/api/c/shops?q=shop")).body.shops, [{ code: "shop", name: "あおいボウル" }]);
    assert.deepStrictEqual((await c("GET", "/api/c/shops?q=%25")).body.shops, [], "LIKE wildcards are literal");
    s.t.now += 61000;
    assert.match((await register(s, browser(s.base), "noname@example.com", { shop: "shop", familyName: "" })).body.error, /お名前/, "a name (a nickname will do) for the center");
    s.t.now += 61000;
    const seq0 = (await m("GET", "/api/data")).body.seq;
    const r = (await register(s, c, "yamada@example.com", { shop: "shop", familyName: "ヤマ" })).body;
    assert.deepStrictEqual([r.result, r.main.state, r.shops.length], ["created", "linked", 1]);
    assert.match(r.main.appNo, /^\d{6}$/);
    const d = (await c("GET", "/api/c/data")).body;
    assert.deepStrictEqual([d.customer.familyName, d.customer.appNo, d.arsenal], ["ヤマ", r.main.appNo, []], "their page works at once");
    // the staff receive the new customer as a change, findable by the number
    const ch = (await m("GET", `/api/changes?since=${seq0}`)).body.changes.find((x) => x.kind === "customers" && x.data && x.data.appNo === r.main.appNo);
    assert.ok(ch, "the new record reaches the shop"); assert.strictEqual(ch.data.email, undefined, "no address copied");
    assert.strictEqual((await m("GET", "/api/app/requests")).status, 404, "nothing for the center to approve");
    // optional: the customer had an older record (c_1); the staff type the number on it — balls and sheets come along
    await m("POST", "/api/records", { changes: [{ kind: "arsenal", id: "a_9", data: { id: "a_9", customerId: ch.id, ballKey: "storm|z", status: "planned", drill: 45, pinPap: 4, val: 40 }, baseRev: 0 }] });
    assert.strictEqual((await m("PUT", "/api/customers/c_1/app", { no: "12" })).status, 400);
    assert.strictEqual((await m("PUT", "/api/customers/c_1/app", { no: r.main.appNo === "999999" ? "100000" : "999999" })).status, 404);
    assert.strictEqual((await m("PUT", `/api/customers/${ch.id}/app`, { no: r.main.appNo })).status, 409, "not into itself");
    const st = (await m("PUT", "/api/customers/c_1/app", { no: r.main.appNo })).body;
    assert.ok(st.linked);
    const d2 = (await c("GET", "/api/c/data")).body;
    assert.strictEqual(d2.customer.id, "c_1"); assert.strictEqual(d2.customer.appNo, r.main.appNo);
    assert.deepStrictEqual(d2.arsenal.map((x) => x.id).sort(), ["a_1", "a_9"], "the ball added on the app record came along");
    const all = (await m("GET", "/api/data")).body.data;
    assert.ok(!all.customers.some((x) => x.id === ch.id), "the app record is gone");
    assert.ok((await m("GET", "/api/admin/log")).body.log.some((l) => /まとめた/.test(l.action)));
    // a record already in the app is not joined twice
    const r2 = (await register(s, c2, "hanako@example.com", { shop: "shop", familyName: "ハナ" })).body;
    assert.strictEqual((await m("PUT", "/api/customers/c_1/app", { no: r2.main.appNo })).status, 409);
    // the shop deletes the record: the app says it is no longer linked, and choosing the center again makes a new one
    const rev = (await m("GET", "/api/data")).body.revs;
    const id2 = Object.keys(rev).find((k) => k.startsWith("customers:") && !["customers:c_1", "customers:c_2", "customers:c_3"].includes(k)).slice(10);
    await m("POST", "/api/records", { changes: [{ kind: "customers", id: id2, deleted: true, baseRev: rev[`customers:${id2}`] }] });
    assert.strictEqual((await c2("GET", "/api/c/me")).body.main.state, "unlinked");
    assert.strictEqual((await c2("POST", "/api/c/main", { shop: "shop", familyName: "ハナ" })).body.main.state, "linked");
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

/** A software authenticator (ES256), as a browser's passkey would answer. */
function authenticator(origin) {
  const crypto = require("node:crypto"), b64 = (x) => Buffer.from(x).toString("base64url");
  const rp = new URL(origin).hostname, rpHash = crypto.createHash("sha256").update(rp).digest();
  const keys = crypto.generateKeyPairSync("ec", { namedCurve: "P-256" }), id = b64(crypto.randomBytes(32));
  let count = 0;
  const ad = (flags, c) => { const b = Buffer.alloc(37); rpHash.copy(b); b[32] = flags; b.writeUInt32BE(c, 33); return b; };
  const cd = (type, challenge, o = origin) => Buffer.from(JSON.stringify({ type, challenge, origin: o, crossOrigin: false }));
  return {
    id, keys,
    create(opts, o) { return { id, clientDataJSON: b64(cd("webauthn.create", opts.publicKey.challenge, o)), authenticatorData: b64(ad(0x45, 0)), publicKey: b64(keys.publicKey.export({ format: "der", type: "spki" })), alg: -7 }; },
    get(opts, { o, c = ++count, key = keys.privateKey, cid = id } = {}) {
      const a = ad(0x05, c), j = cd("webauthn.get", opts.publicKey.challenge, o);
      const sig = crypto.sign("sha256", Buffer.concat([a, crypto.createHash("sha256").update(j).digest()]), key);
      return { id: cid, clientDataJSON: b64(j), authenticatorData: b64(a), signature: b64(sig) };
    }
  };
}

test("passkeys: made after a sign-in, then sign in without a mail; challenges work once; a wrong origin, key or counter is refused; delete", async () => {
  const s = await start();
  try {
    await shopWithCustomer(s);
    const c = browser(s.base), d = browser(s.base), auth = authenticator(s.base);
    await register(s, c, "taro@example.com", { shop: "shop" });
    assert.strictEqual((await d("POST", "/api/c/passkey/new")).status, 401, "only for a signed-in account");
    const o = (await c("POST", "/api/c/passkey/new")).body;
    assert.deepStrictEqual([o.publicKey.rp.id, o.publicKey.attestation, o.publicKey.authenticatorSelection.residentKey], ["127.0.0.1", "none", "required"]);
    assert.strictEqual((await c("POST", "/api/c/passkey", auth.create(o, "https://evil.example"))).status, 400, "another origin");
    const o2 = (await c("POST", "/api/c/passkey/new")).body;
    const made = (await c("POST", "/api/c/passkey", auth.create(o2))).body;
    assert.strictEqual(made.passkeys.length, 1);
    assert.strictEqual((await c("POST", "/api/c/passkey", auth.create(o2))).status, 400, "a challenge works once");
    assert.ok(!JSON.stringify(s.store.st("SELECT * FROM customer_passkeys").all()).includes("taro"), "only the key and dates");
    // sign in on another browser: no mail
    const before = s.mailer.recent().length;
    const g = (await d("POST", "/api/c/passkey/begin")).body;
    assert.deepStrictEqual(g.publicKey.allowCredentials, [], "no address asked: the device offers its passkeys");
    assert.deepStrictEqual((await d("POST", "/api/c/passkey/enter", auth.get(g))).body, { state: "in" });
    assert.strictEqual((await d("GET", "/api/c/me")).status, 200);
    assert.strictEqual(s.mailer.recent().length, before, "no mail sent");
    // refused: replayed challenge, wrong origin, wrong key, counter going back, unknown id
    const e = browser(s.base);
    assert.strictEqual((await e("POST", "/api/c/passkey/enter", auth.get(g))).status, 400, "replay");
    let g2 = (await e("POST", "/api/c/passkey/begin")).body;
    assert.strictEqual((await e("POST", "/api/c/passkey/enter", auth.get(g2, { o: "https://evil.example" }))).status, 400);
    g2 = (await e("POST", "/api/c/passkey/begin")).body;
    const other = require("node:crypto").generateKeyPairSync("ec", { namedCurve: "P-256" }).privateKey;
    assert.strictEqual((await e("POST", "/api/c/passkey/enter", auth.get(g2, { key: other }))).status, 401, "signature by another key");
    g2 = (await e("POST", "/api/c/passkey/begin")).body;
    assert.strictEqual((await e("POST", "/api/c/passkey/enter", auth.get(g2, { c: 1 }))).status, 401, "the counter went back: a cloned key");
    g2 = (await e("POST", "/api/c/passkey/begin")).body;
    assert.strictEqual((await e("POST", "/api/c/passkey/enter", auth.get(g2, { cid: "A".repeat(43) }))).status, 401);
    assert.strictEqual((await e("GET", "/api/c/me")).status, 401);
    // the session lasts 30 days with no inactivity timeout (AAL1)
    s.t.now += 20 * 24 * 3600 * 1000;
    assert.strictEqual((await d("GET", "/api/c/me")).status, 200, "20 days without use: still signed in");
    s.t.now += 11 * 24 * 3600 * 1000;
    assert.strictEqual((await d("GET", "/api/c/me")).status, 401, "after 30 days: sign in again (one tap with the passkey)");
    // delete the passkey; deleting the account removes them too
    assert.strictEqual((await c("GET", "/api/c/me")).status, 401);
    g2 = (await c("POST", "/api/c/passkey/begin")).body;
    await c("POST", "/api/c/passkey/enter", auth.get(g2));
    assert.strictEqual((await c("DELETE", `/api/c/passkey/${auth.id}`)).body.passkeys.length, 0);
    g2 = (await e("POST", "/api/c/passkey/begin")).body;
    assert.strictEqual((await e("POST", "/api/c/passkey/enter", auth.get(g2))).status, 401, "a deleted passkey no longer signs in");
    const o3 = (await c("POST", "/api/c/passkey/new")).body;
    await c("POST", "/api/c/passkey", auth.create(o3));
    await c("DELETE", "/api/c/account");
    assert.strictEqual(s.store.st("SELECT count(*) AS n FROM customer_passkeys").get().n, 0);
  } finally { await s.close(); }
});

test("personal data: no address, name or phone on accounts; the customer can delete the account; unused accounts go; a deleted record's link goes; IPs masked", async () => {
  const s = await start();
  try {
    const m = await shopWithCustomer(s), c = browser(s.base), w = browser(s.base), d = browser(s.base);
    await register(s, c, "taro@example.com", { shop: "shop" });                 // auto-linked to c_1
    await register(s, w, "waiting@example.com", { shop: "shop", familyName: "ワタナベ" });
    const dump = JSON.stringify([...["customer_accounts", "customer_codes", "customer_signups", "customer_requests", "customer_links"]].map((t) => s.store.st(`SELECT * FROM ${t}`).all()));
    for (const x of ["taro@example.com", "waiting@example.com", "@", "090", "太郎"]) assert.ok(!dump.includes(x), `${x} is not kept in the customer tables`);
    // the same address signs in again (matched by the keyed hash)
    s.t.now += 61000;
    assert.deepStrictEqual(await enter(s, d, "Taro@example.com"), { state: "in" });
    // masked IPs in the log
    assert.ok((await m("GET", "/api/admin/log")).body.log.every((l) => !l.ip || /\.0$|::$/.test(l.ip)), "IP addresses are masked");
    // deleting the customer's record removes the app link
    const rev = (await m("GET", "/api/data")).body.revs["customers:c_1"];
    await m("POST", "/api/records", { changes: [{ kind: "customers", id: "c_1", deleted: true, baseRev: rev }] });
    assert.strictEqual(s.store.st("SELECT count(*) AS n FROM customer_links WHERE customer_id = 'c_1'").get().n, 0);
    // self-service deletion
    assert.strictEqual((await c("DELETE", "/api/c/account")).status, 200);
    assert.strictEqual((await c("GET", "/api/c/me")).status, 401);
    assert.strictEqual((await d("GET", "/api/c/me")).status, 401, "every session ends");
    assert.strictEqual(s.store.st("SELECT count(*) AS n FROM customer_accounts").get().n, 1);
    s.t.now += 31 * 24 * 3600 * 1000; s.app.sweep();
    assert.strictEqual(s.store.st("SELECT count(*) AS n FROM customer_requests").get().n, 0);
    assert.strictEqual((await w("GET", "/api/c/me")).status, 401, "the session ended (14 days idle)");
    // 2 years unused: the account goes
    s.t.now += 730 * 24 * 3600 * 1000; s.app.sweep();
    assert.strictEqual(s.store.st("SELECT count(*) AS n FROM customer_accounts").get().n, 0);
  } finally { await s.close(); }
});

test("personal data: accounts of earlier releases lose their address, name and phone at start", async () => {
  const store = open(":memory:");
  store.st("INSERT INTO customer_accounts (id, email, salt, hash, iter, verified_at, created, terms_version, terms_at, family_name, given_name, phone) VALUES ('ca_old', 'old@example.com', '', '', 0, '2026-01-01', '2026-01-01', '1.1', '2026-01-01', '古川', '一', '090-0000-0000')").run();
  const s = await start({ store });
  try {
    const row = store.st("SELECT * FROM customer_accounts WHERE id = 'ca_old'").get();
    assert.match(row.email, /^h1:/); assert.deepStrictEqual([row.family_name, row.given_name, row.phone], ["", "", ""]);
  } finally { await s.close(); }
});

test("personal data: backups are encrypted (AES-GCM) and open only with the key; the mail log masks addresses and codes", async () => {
  const fs = require("node:fs"), os = require("node:os");
  const S = require("../server/secrets.js");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "lab-enc-")), key = S.loadKey({ env: { DATA_KEY: "x".repeat(40) } }), other = S.loadKey({ env: { DATA_KEY: "y".repeat(40) } });
  try {
    fs.writeFileSync(path.join(dir, "a"), "SQLite format 3 山田 taro@example.com");
    S.encryptFile(path.join(dir, "a"), path.join(dir, "a.enc"), key);
    assert.ok(!fs.readFileSync(path.join(dir, "a.enc")).includes("taro"));
    assert.throws(() => S.decryptFile(path.join(dir, "a.enc"), path.join(dir, "b"), other), /DATA_KEY/);
    S.decryptFile(path.join(dir, "a.enc"), path.join(dir, "b"), key);
    assert.strictEqual(fs.readFileSync(path.join(dir, "b"), "utf8"), "SQLite format 3 山田 taro@example.com");
    assert.throws(() => S.loadKey({ env: {}, dataDir: dir, production: true }), /DATA_KEY/);
    assert.throws(() => S.loadKey({ env: { DATA_KEY: "short" } }), /32/);
    assert.deepStrictEqual([S.maskIp("203.0.113.57"), S.maskIp("::ffff:10.1.2.3"), S.maskIp("2001:db8:1:2::5")], ["203.0.113.0", "10.1.2.0", "2001:db8:1::"]);
    const out = path.join(dir, "outbox.jsonl"), mailer = createMailer({ mode: "log", outbox: out, log: { log() {}, error() {} } });
    await mailer.send({ to: "taro@example.com", subject: "【ラボ】サインインのコード 123456", text: "123456" });
    const line = fs.readFileSync(out, "utf8");
    assert.ok(!line.includes("taro@") && !line.includes("123456"), line);
    assert.match(line, /t\*\*\*@example\.com/);
    assert.deepStrictEqual(mailer.recent(), [], "outside a test environment nothing is kept in memory");
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
