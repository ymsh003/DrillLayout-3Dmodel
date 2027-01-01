/*
 * The service edition in a real browser (Playwright, Chromium): npm run e2e
 * Needs the playwright package and its Chromium (CI: .github/workflows/ci.yml installs both).
 * Starts the server in this process on a free port with a temporary database, as a test environment with the demo shop.
 */
const test = require("node:test");
const assert = require("node:assert");
const http = require("node:http");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { chromium } = require("playwright");
const { open } = require("../../server/db.js");
const { createApp } = require("../../server/app.js");
const { seedDemo } = require("../../server/demo.js");
const { createMailer } = require("../../server/mail.js");

const ROOT = path.resolve(__dirname, "..", "..");
let server, store, base, browser, tmp;
const mailer = createMailer({ mode: "log", log: { log() {}, error() {} }, keep: true });
const problems = [];   // page errors and CSP refusals, from every page

test.before(async () => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "lab-e2e-"));
  store = open(path.join(tmp, "lab.sqlite"));
  const app = createApp({ store, root: ROOT, config: { signup: "open", secureCookie: false, env: "development", mailer, operator: { OPERATOR_NAME: "テスト運営者" } } });
  await seedDemo(store, { termsVersion: app.TERMS.version });
  server = http.createServer(app.handle);
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${server.address().port}`;
  browser = await chromium.launch();
});
test.after(async () => {
  await browser.close();
  await new Promise((r) => server.close(r));
  store.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});
async function page(viewport = { width: 1280, height: 860 }) {
  const ctx = await browser.newContext({ viewport });
  const p = await ctx.newPage();
  p.on("pageerror", (e) => problems.push(`pageerror: ${e.message}`));
  p.on("console", (m) => { if (/Content Security Policy|Refused to/.test(m.text())) problems.push(`csp: ${m.text()}`); });
  return p;
}
async function signIn(p, code, name, pw) {
  await p.goto(base + "/"); await p.waitForSelector("#lgCode", { state: "visible" });
  await p.fill("#lgCode", code); await p.fill("#lgName", name); await p.fill("#lgPw", pw);
  await p.click("#lgGo");
}
const syncChip = (p) => p.locator("#abSync");

test("a new shop registers only after agreeing to the terms; the agreement is shown on the admin page in local time", async () => {
  const p = await page();
  await p.goto(base + "/");
  assert.match(await p.textContent("#envBand"), /開発環境：実在のお客様の情報は入れないでください/);
  assert.match(await p.title(), /^［開発環境］/);
  // the documents open from the sign-in screen, with the operator's name filled in
  const [doc] = await Promise.all([p.context().waitForEvent("page"), p.click(".lg-legal a[href='legal/terms.html']")]);
  await doc.waitForLoadState();
  assert.match(await doc.textContent("main"), /テスト運営者（以下「運営者」）/);
  await doc.close();
  await p.click("#lgSignup");
  await p.fill("#suCode", "aoi-bowl"); await p.fill("#suShop", "あおいボウル"); await p.fill("#suName", "店長");
  await p.fill("#suPw", "master123"); await p.fill("#suPw2", "master123");
  await p.click("#lgSetup button[type=submit]");
  assert.match(await p.textContent("#suMsg"), /同意のチェックを入れてください/);
  assert.strictEqual(await p.evaluate(() => document.body.dataset.ws), "login");
  await p.check("#suAgree");
  await p.click("#lgSetup button[type=submit]");
  await p.waitForFunction(() => document.body.dataset.ws === "home");
  assert.strictEqual(await p.locator("#termsDlg").isVisible(), false);   // agreed at sign-up: not asked again
  await p.evaluate(() => window.LabShell.go("admin"));
  await p.click("#adTabs [data-adtab=shop]");
  const rec = await p.textContent("#adTerms");
  const hh = new Date().getHours();
  assert.match(rec, /第 1\.3 版に、\d{4}\/\d{2}\/\d{2} (\d{2}):\d{2} 店長 さんが同意しています/);
  assert.ok(Math.abs(+rec.match(/ (\d{2}):\d{2} /)[1] - hh) <= 1, `shown in local time: ${rec}`);
  await p.click("#adTabs [data-adtab=data]");
  assert.match(await p.textContent("#adDataNote"), /サーバーに保存され/);
  await p.context().close();
});

test("a master is asked to agree when the shop has no record (or an older version); Esc does not skip it; staff are not asked", async () => {
  store.st("UPDATE shops SET terms_version = NULL, terms_at = NULL, terms_by = NULL WHERE code = 'demo'").run();
  const g = await page({ width: 390, height: 844 });
  await signIn(g, "demo", "スタッフ", "demo-staff");
  await g.waitForFunction(() => document.body.dataset.ws === "home");
  assert.strictEqual(await g.locator("#termsDlg").isVisible(), false);
  const m = await page();
  await signIn(m, "demo", "店長", "demo-master");
  await m.waitForSelector("#termsDlg[open]");
  assert.match(await m.textContent("#termsP"), /まだ利用規約とプライバシーポリシー（第 1\.3 版）への同意が記録されていません/);
  await m.keyboard.press("Escape");
  assert.strictEqual(await m.locator("#termsDlg").isVisible(), true);
  await m.click("#termsOk");
  await m.waitForSelector("#termsDlg", { state: "hidden" });
  const row = store.st("SELECT terms_version, terms_by FROM shops WHERE code = 'demo'").get();
  assert.deepStrictEqual({ ...row }, { terms_version: "1.3", terms_by: "店長" });
  // next sign-in: not asked again
  await m.evaluate(() => window.LabGate.signOut());
  await signIn(m, "demo", "店長", "demo-master");
  await m.waitForFunction(() => document.body.dataset.ws === "home");
  assert.strictEqual(await m.locator("#termsDlg").isVisible(), false);
  // a change on one device reaches the other
  const id = await m.evaluate(() => { const c = window.ProShop.store.db.customers[0]; window.ProShop.store.updateCustomer(c.id, { notes: "E2E の変更" }); return c.id; });
  await m.waitForFunction(() => document.getElementById("abSync").textContent === "保存済み");
  await g.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await g.waitForFunction((cid) => window.ProShop.store.customer(cid).notes === "E2E の変更", id);
  assert.strictEqual(await syncChip(g).textContent(), "保存済み");
  // staff cannot delete a customer, on the screen or by calling the API
  assert.match(await g.evaluate((cid) => { try { window.ProShop.store.removeCustomer(cid); return "deleted"; } catch (e) { return e.message; } }, id), /管理者だけ/);
  await g.context().close(); await m.context().close();
});

/** The customer app: e-mail → the mailed code (from the test mailer) → signed in, or the registration form. */
async function codeIn(c, email) {
  await c.fill("#caEmail", email); await c.click("#caEmailF .ca-go");
  await c.waitForSelector("#caOtp");
  const code = mailer.recent().find((m) => m.to === email).subject.match(/(\d{6})/)[1];
  await c.fill("#caOtp", code); await c.click("#caCodeF .ca-go");
}

test("customer app: its own page; staff invite → the customer opens the link, signs in with the mailed code, registers and sees only their own page; staff stay signed in on theirs", async () => {
  const s = await page();
  await signIn(s, "demo", "店長", "demo-master");
  await s.waitForSelector("#wsHome:not([hidden])");
  if (!(await s.evaluate(() => !!window.ProShop.current().customer))) { await s.click("#hCustList button"); await s.evaluate(() => window.LabShell.go("home")); }
  await s.evaluate(() => { const c = window.ProShop.current().customer; window.ProShop.store.updateCustomer(c.id, { notes: "スタッフだけのメモ" }); });
  await s.click("#hcApp"); await s.click(".app-inv summary"); await s.click("[data-app=invite]");
  const link = await s.inputValue("#appLink");
  assert.match(link, /\/\?app=customer#join=[A-Z2-9]{4}-[A-Z2-9]{4}$/);
  const c = await page({ width: 390, height: 844 });
  await c.goto(link);
  await c.waitForSelector("#caEmailF");
  assert.strictEqual(await c.evaluate(() => location.hash), "#c", "the code does not stay in the address bar");
  assert.match(await c.textContent(".ca-join"), /招待コード/);
  await codeIn(c, "hanako@example.com");
  await c.waitForSelector("#caRegF");
  assert.strictEqual(await c.isVisible("#caCode"), true, "the invite code is shown, filled in");
  assert.strictEqual(await c.locator("#caTel").count(), 0, "no phone is asked");
  await c.check("#caAgree"); await c.click("#caRegF .ca-go");
  await c.waitForSelector(".me-tabs");
  assert.strictEqual(await c.evaluate(() => document.body.dataset.ws), "me");
  assert.strictEqual(await c.isVisible("#appbar"), false);
  assert.strictEqual((await c.content()).includes("スタッフだけのメモ"), false);
  await c.evaluate(() => window.LabShell.go("stock"));
  assert.strictEqual(await c.evaluate(() => document.body.dataset.ws), "me", "a customer reaches nothing else");
  assert.strictEqual(await c.evaluate(async () => (await fetch("/api/data")).status), 401);
  // the staff page is still signed in (the customer app is a page of its own)
  await s.evaluate(() => window.LabShell.go("home"));
  assert.strictEqual(await s.evaluate(() => document.body.dataset.ws), "home");
  await c.click("#meCOut");
  await c.waitForSelector("#caEmailF");
  // next time: the code alone signs in
  await codeIn(c, "hanako@example.com");
  await c.waitForSelector(".me-tabs");
  await s.context().close(); await c.context().close();
});

test("customer app: self-registration with a main center found by search is ready at once (no check by the center); the new customer reaches the shop with a お客様番号; the staff may join it into an older record", async () => {
  const c = await page({ width: 390, height: 844 });
  await c.goto(base + "/?app=customer");
  await codeIn(c, "self@example.com");
  await c.waitForSelector("#caRegF");
  await c.fill("[data-shopq=caRegPick]", "demo");
  await c.waitForSelector("input[name=caRegPick]:checked");
  await c.fill("#caRegFam", "ジロー");
  await c.check("#caAgree"); await c.click("#caRegF .ca-go");
  await c.waitForSelector(".me-tabs");
  assert.match(await c.textContent("#meH"), /ジロー/);
  assert.match(await c.textContent(".me-stats"), /最新のメジャーまだ/, "a blank sheet is not shown as a measurement");
  await c.click("[data-metab=info]");
  const no = (await c.textContent(".ca-appno")).trim();
  assert.match(no, /^\d{6}$/);
  const s = await page();
  await signIn(s, "demo", "店長", "demo-master");
  await s.waitForSelector("#wsHome:not([hidden])");
  assert.strictEqual(await s.locator("#hReq, #reqDlg").count(), 0, "no queue of registrations");
  await s.waitForFunction((n) => window.ProShop.store.customers(n).length === 1, no);
  // optional: an older record of the same person
  await s.evaluate(() => { const x = window.ProShop.store.addCustomer({ familyName: "見本", givenName: "次郎" }); window.ProShop.selectCustomer(x.id); window.LabShell.go("home"); });
  await s.click("#hcApp");
  await s.waitForSelector("#appBody .app-more");
  await s.click("#appBody .app-more summary");
  await s.fill("#appNo", no); await s.click("#appNoF button");
  await s.waitForSelector(".app-st.ok");
  await s.waitForFunction(() => !window.ProShop.store.db.customers.some((x) => x.familyName === "ジロー"));
  await c.reload();
  await c.waitForSelector(".me-tabs");
  assert.match(await c.textContent("#meH"), /見本 次郎/);
  await s.context().close(); await c.context().close();
});

test("customer app: after a sign-in the page offers a passkey; with it the next sign-in takes one tap and no mail (Chromium's virtual authenticator)", async () => {
  const c = await page({ width: 390, height: 844 });
  const cdp = await c.context().newCDPSession(c);
  await cdp.send("WebAuthn.enable");
  await cdp.send("WebAuthn.addVirtualAuthenticator", { options: { protocol: "ctap2", transport: "internal", hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } });
  const host = base.replace("127.0.0.1", "localhost");   // an IP address cannot be a passkey's site
  await c.goto(host + "/?app=customer");
  await c.waitForSelector("[data-ca=pk]");
  assert.strictEqual(await c.getAttribute("#caEmail", "autocomplete"), "username webauthn", "the address field offers passkeys in its autofill");
  await codeIn(c, "pk@example.com");
  await c.waitForSelector("#caRegF");
  await c.fill("[data-shopq=caRegPick]", "demo");
  await c.waitForSelector("input[name=caRegPick]:checked");
  await c.fill("#caRegFam", "パス");
  await c.check("#caAgree"); await c.click("#caRegF .ca-go");
  await c.waitForSelector(".ca-pk");
  assert.match(await c.textContent(".ca-pk"), /メールなしでサインイン/);
  await c.click("[data-cm=pk-make]");
  await c.waitForSelector(".ca-pk", { state: "detached" });
  await c.click("[data-metab=info]");
  assert.match(await c.textContent(".ca-pks summary"), /1 個/);
  // sign out and in again, no mail: the address field's autofill (the virtual authenticator picks the passkey at once) …
  const mails = mailer.recent().length;
  const viaAutofill = c.waitForResponse((r) => r.url().endsWith("/api/c/passkey/enter") && r.ok());
  await c.click("#meCOut");
  await viaAutofill;
  await c.waitForSelector("#meCOut", { state: "visible" });
  assert.match(await c.textContent("#meH"), /パス/);
  // … or the button, where the browser has no passkey autofill
  await c.evaluate(() => { window.PublicKeyCredential.isConditionalMediationAvailable = async () => false; });
  await c.click("#meCOut");
  await c.waitForSelector("[data-ca=pk]", { state: "visible" });
  const viaButton = c.waitForResponse((r) => r.url().endsWith("/api/c/passkey/enter") && r.ok());
  await c.click("[data-ca=pk]");
  await viaButton;
  await c.waitForSelector("#meCOut", { state: "visible" });
  assert.match(await c.textContent("#meH"), /パス/);
  assert.strictEqual(mailer.recent().length, mails, "no mail was sent");
  // the passkey can be removed; then the offer comes back
  await c.click("[data-metab=info]");
  await c.evaluate(() => { document.querySelector(".ca-pks").open = true; });
  c.once("dialog", (d) => d.accept());
  await c.click("[data-cm=pk-del]");
  await c.waitForSelector(".ca-pk");
  await c.context().close();
});

test("no page errors or content-security-policy refusals on any page", () => {
  assert.deepStrictEqual(problems, []);
});
