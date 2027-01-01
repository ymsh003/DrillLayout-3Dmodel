/*
 * The customer app's API (installed by server/app.js). A customer signs in with a 6-digit code mailed to their address
 * (no password: one step for signing in and for registering, as Shopify's customer accounts and Square's booking sign-in
 * do). A new address then registers (name, main center) and chooses their main center (メインセンター). When the proven
 * address matches exactly one record of that center that is not in the app yet, they are linked at once (the address is
 * the identifier, as Mindbody and Square use it); otherwise the center finds their record by the reception number
 * (受付番号) and links it, makes a new one or declines: until then the customer sees no shop data. A one-time invite code
 * from a center links at once (shop-led sign-ups, perks). One account per person; several centers can be linked.
 *
 *   staff   POST   /api/customers/:id/app          an invite code for this customer (7 days, once); earlier unused codes end
 *           GET    /api/customers/:id/app          is the customer linked (address, last sign-in)? an invite open?
 *           DELETE /api/customers/:id/app          unlink (the customer can no longer see this shop's record); open codes end
 *           GET    /api/app/requests                registrations that chose this center and wait for it, with their 受付番号
 *           POST   /api/app/requests/:account      {customerId} link to that record, or {create: true} make a new customer from the profile
 *           DELETE /api/app/requests/:account      decline (the customer may fix the name and ask again)
 *   public  POST   /api/c/code                     {email} → a 6-digit code by mail (the same answer for every address)
 *           POST   /api/c/enter                    {email, code} → signed in ({state: "in"}), or {state: "new", ticket} for an
 *                                                   address with no account yet (the ticket lasts 30 minutes)
 *           POST   /api/c/register                 {ticket, familyName, givenName, kanaFamily, kanaGiven, phone, shop?, code?,
 *                                                   agree, termsVersion} → account + session (+ link or request to the center)
 *           GET    /api/c/shops?q=                 centers by name or ID (for choosing the main center)
 *   customer GET   /api/c/me                       the account, its profile, its main center (linked / waiting / declined) and linked shops
 *           POST   /api/c/main                     {shop} choose (or change) the main center
 *           PATCH  /api/c/profile                  {familyName, …} fix the name / kana / phone given at registration
 *           GET    /api/c/data?shop=code           this customer's own record and arsenal in that shop (staff notes left out)
 *           POST   /api/c/link                     {code} → link one more shop to the signed-in account
 *           POST   /api/c/logout
 *
 * Security: codes are random, only their SHA-256 is stored; a code lasts 10 minutes and allows 5 tries, a new code can be
 * sent after 60 s and at most 5 an hour per address; tickets and invite codes work once. Per-IP limits as for staff
 * sign-in. The session is its own cookie (lab_cs; HttpOnly, SameSite=Strict, Secure behind HTTPS), kept for 30 days and
 * ending after 14 days without use. Customers can read only their own linked record and change nothing of it.
 */
"use strict";
const crypto = require("node:crypto");
const A = require("../js/auth.js");

const COOKIE = "lab_cs", IDLE_MS = 14 * 24 * 3600 * 1000, ABS_MS = 30 * 24 * 3600 * 1000;
const C = A.CUSTOMER;

function installCustomerApi(h) {
  const { route, st, tx, readJson, HttpError, bad, audit, limitIp, clock, iso, sha, newId, cfg, mailer, originOf, TERMS, putRecord } = h;
  const CT = TERMS.customer || { version: "0" };
  const searches = new Map();   // center search, per IP (its own limit, apart from sign-in)
  const token = () => crypto.randomBytes(32).toString("base64url");
  const cookieOf = (req) => { const m = String(req.headers.cookie || "").match(new RegExp(`(?:^|;\\s*)${COOKIE}=([A-Za-z0-9_-]{20,})`)); return m ? m[1] : null; };
  const setCookie = (t) => `${COOKIE}=${t}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${ABS_MS / 1000}${cfg.secureCookie ? "; Secure" : ""}`;
  const clearCookie = () => `${COOKIE}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0${cfg.secureCookie ? "; Secure" : ""}`;
  const serviceName = () => (cfg.operator && cfg.operator.SERVICE_NAME) || "ボウリング ラボ";
  const email = (e) => { const x = A.normEmail(e); if (!A.emailOk(x)) throw bad("メールアドレスを正しく入れてください"); return x; };
  const record = (shopId, kind, id) => { const r = st("SELECT data FROM records WHERE shop_id = ? AND kind = ? AND id = ? AND deleted = 0").get(shopId, kind, id); return r ? JSON.parse(r.data) : null; };
  const name = (c) => [c.familyName, c.givenName].filter(Boolean).join(" ") || "お客様";

  /** A valid invite code → {shop_id, customer_id, code_hash}, else an error. */
  function invite(code) {
    const inv = st("SELECT i.*, s.disabled AS sdis FROM customer_invites i JOIN shops s ON s.id = i.shop_id WHERE code_hash = ?").get(sha(A.normCode(code)));
    if (!inv || inv.expires < clock() || inv.sdis) throw bad("招待コードが違うか、期限が切れています。お店で新しいコードを受け取ってください");
    if (!record(inv.shop_id, "customers", inv.customer_id)) throw bad("この招待コードは使えません。お店にお問い合わせください");
    return inv;
  }
  function sessionOf(req) {
    const t = cookieOf(req); if (!t) return null;
    const id = sha(t), s = st("SELECT s.*, a.email, a.disabled FROM customer_sessions s JOIN customer_accounts a ON a.id = s.account_id WHERE s.id = ?").get(id);
    if (!s) return null;
    if (s.disabled || clock() - s.last_seen > IDLE_MS || clock() - s.created > ABS_MS) { st("DELETE FROM customer_sessions WHERE id = ?").run(id); return null; }
    if (clock() - s.last_seen > 60000) st("UPDATE customer_sessions SET last_seen = ? WHERE id = ?").run(clock(), id);
    return { id, accountId: s.account_id, email: s.email };
  }
  const needCustomer = (req, res) => { const s = sessionOf(req); if (!s) { res.setHeader("Set-Cookie", clearCookie()); throw new HttpError(401, "サインインしてください"); } return s; };
  function links(accountId) {
    return st("SELECT l.shop_id, l.customer_id, s.code, s.name FROM customer_links l JOIN shops s ON s.id = l.shop_id WHERE l.account_id = ? AND s.disabled = 0 ORDER BY l.created").all(accountId)
      .filter((l) => record(l.shop_id, "customers", l.customer_id));
  }
  function link(acc, inv, by, action = "お客様がアプリに登録") {
    if (st("SELECT 1 FROM customer_links WHERE account_id = ? AND shop_id = ?").get(acc.id, inv.shop_id)) throw new HttpError(409, "このお店とはすでにつながっています");
    if (st("SELECT 1 FROM customer_links WHERE shop_id = ? AND customer_id = ?").get(inv.shop_id, inv.customer_id)) throw new HttpError(409, "このお客様はすでに別のアカウントとつながっています。お店にお問い合わせください");
    st("INSERT INTO customer_links (account_id, shop_id, customer_id, created) VALUES (?, ?, ?, ?)").run(acc.id, inv.shop_id, inv.customer_id, iso());
    st("DELETE FROM customer_invites WHERE shop_id = ? AND customer_id = ?").run(inv.shop_id, inv.customer_id);
    audit(inv.shop_id, by, action, name(record(inv.shop_id, "customers", inv.customer_id)), "");
  }

  // ---------------------------------------------------------------- profile and main center
  const txt = (v, n) => String(v ?? "").normalize("NFKC").replace(/[\u0000-\u001f]/g, "").trim().slice(0, n);
  function profile(b) {
    const p = { familyName: txt(b.familyName, 40), givenName: txt(b.givenName, 40), kanaFamily: txt(b.kanaFamily, 40), kanaGiven: txt(b.kanaGiven, 40), phone: txt(b.phone, 20).replace(/[^\d+\-() ]/g, "") };
    if (!p.familyName || !p.givenName) throw bad("お名前（姓・名）を入れてください");
    return p;
  }
  const profileOf = (a) => ({ familyName: a.family_name, givenName: a.given_name, kanaFamily: a.kana_family, kanaGiven: a.kana_given, phone: a.phone });
  const shopBy = (code) => { const x = st("SELECT id, code, name FROM shops WHERE code = ? AND disabled = 0").get(String(code || "").trim().toLowerCase()); if (!x) throw bad("センターが見つかりません。もう一度選んでください"); return x; };
  /** The shop's one record with this address that is not in the app yet, or null (none, or several: a family's address). */
  function byEmail(shopId, mail) {
    const rows = st("SELECT id, data FROM records WHERE shop_id = ? AND kind = 'customers' AND deleted = 0 AND lower(trim(json_extract(data, '$.email'))) = ?").all(shopId, mail);
    if (rows.length !== 1) return null;
    return st("SELECT 1 FROM customer_links WHERE shop_id = ? AND customer_id = ?").get(shopId, rows[0].id) ? null : rows[0].id;
  }
  /** A 受付番号 not used by another waiting request of the shop: what the customer says at the counter. */
  function receptionNo(shopId) {
    for (;;) { const n = String(crypto.randomInt(1000, 10000)); if (!st("SELECT 1 FROM customer_requests WHERE shop_id = ? AND no = ?").get(shopId, n)) return n; }
  }
  /**
   * The main center. Already linked: nothing to ask. The proven address matches exactly one free record: linked at once.
   * Otherwise a request to the center (with a 受付番号); an earlier waiting request elsewhere ends. → "linked" | "auto" | "waiting"
   */
  function setMain(accountId, shop) {
    st("UPDATE customer_accounts SET main_shop_id = ? WHERE id = ?").run(shop.id, accountId);
    st("DELETE FROM customer_requests WHERE account_id = ? AND shop_id <> ?").run(accountId, shop.id);
    if (st("SELECT 1 FROM customer_links WHERE account_id = ? AND shop_id = ?").get(accountId, shop.id)) { st("DELETE FROM customer_requests WHERE account_id = ?").run(accountId); return "linked"; }
    const acc = st("SELECT email FROM customer_accounts WHERE id = ?").get(accountId), cid = byEmail(shop.id, acc.email);
    if (cid) {
      link({ id: accountId }, { shop_id: shop.id, customer_id: cid }, acc.email, "お客様がアプリに登録（メールアドレスが記録と一致したため自動でつないだ）");
      st("DELETE FROM customer_requests WHERE account_id = ?").run(accountId);
      return "auto";
    }
    const old = st("SELECT no FROM customer_requests WHERE account_id = ? AND shop_id = ?").get(accountId, shop.id);
    st("INSERT INTO customer_requests (account_id, shop_id, created, no) VALUES (?, ?, ?, ?) ON CONFLICT (account_id, shop_id) DO UPDATE SET declined_at = NULL, created = excluded.created")
      .run(accountId, shop.id, iso(), old ? old.no : receptionNo(shop.id));
    return "waiting";
  }
  function mainOf(acc) {
    if (!acc.main_shop_id) return null;
    const sh = st("SELECT code, name FROM shops WHERE id = ? AND disabled = 0").get(acc.main_shop_id); if (!sh) return null;
    const linked = links(acc.id).some((l) => l.code === sh.code);
    const rq = st("SELECT declined_at, no FROM customer_requests WHERE account_id = ? AND shop_id = ?").get(acc.id, acc.main_shop_id);
    return { code: sh.code, name: sh.name, state: linked ? "linked" : rq && rq.declined_at ? "declined" : "waiting", no: !linked && rq ? rq.no : "" };
  }

  // ---------------------------------------------------------------- staff side
  route("GET", /^\/api\/app\/requests$/, ({ s }) => ({
    requests: st(`SELECT a.*, r.created AS asked, r.no FROM customer_requests r JOIN customer_accounts a ON a.id = r.account_id
                  WHERE r.shop_id = ? AND r.declined_at IS NULL AND a.verified_at IS NOT NULL AND a.disabled = 0 ORDER BY r.created`).all(s.shopId)
      .map((a) => ({ id: a.id, email: a.email, ...profileOf(a), asked: a.asked, no: a.no })),
    linked: st("SELECT customer_id FROM customer_links WHERE shop_id = ?").all(s.shopId).map((r) => r.customer_id)   // records already in the app
  }));
  const requestIn = (s, id) => {
    const a = st("SELECT a.* FROM customer_requests r JOIN customer_accounts a ON a.id = r.account_id WHERE r.shop_id = ? AND r.account_id = ? AND r.declined_at IS NULL AND a.verified_at IS NOT NULL AND a.disabled = 0").get(s.shopId, id);
    if (!a) throw new HttpError(404, "この登録の申し込みは見つかりません（ほかの端末で対応済みかもしれません）");
    return a;
  };
  route("POST", /^\/api\/app\/requests\/([\w-]+)$/, async ({ req, s, m, ip }) => {
    const b = await readJson(req);
    return tx(() => {
      const a = requestIn(s, m[1]);
      let cid = String(b.customerId || "");
      if (b.create === true) {
        const p = profileOf(a), at = iso();
        cid = newId("c");
        putRecord(s.shopId, "customers", { id: cid, ...p, kana: `${p.kanaFamily} ${p.kanaGiven}`.trim(), email: a.email, createdAt: at, updatedAt: at,
          history: [{ at, summary: "お客様アプリからの登録で作成", reason: "" }] }, s.user.name);
      } else customerIn(s, cid);
      link({ id: a.id }, { shop_id: s.shopId, customer_id: cid }, s.user.name);
      st("DELETE FROM customer_requests WHERE account_id = ? AND shop_id = ?").run(a.id, s.shopId);
      audit(s.shopId, s.user.name, b.create ? "アプリの登録から新しいお客様を作成" : "アプリの登録をお客様の記録とつなぐ", `${a.family_name} ${a.given_name}`, ip);
      return { customerId: cid };
    });
  });
  route("DELETE", /^\/api\/app\/requests\/([\w-]+)$/, ({ s, m, ip }) => {
    const a = requestIn(s, m[1]);
    st("UPDATE customer_requests SET declined_at = ? WHERE account_id = ? AND shop_id = ?").run(iso(), a.id, s.shopId);
    audit(s.shopId, s.user.name, "アプリの登録を断る", `${a.family_name} ${a.given_name}`, ip);
    return { ok: true };
  });
  const customerIn = (s, id) => { const c = record(s.shopId, "customers", id); if (!c) throw new HttpError(404, "お客様が見つかりません"); return c; };
  function appState(shopId, customerId) {
    const l = st("SELECT a.email, a.last_login, l.created FROM customer_links l JOIN customer_accounts a ON a.id = l.account_id WHERE l.shop_id = ? AND l.customer_id = ?").get(shopId, customerId);
    const inv = st("SELECT expires FROM customer_invites WHERE shop_id = ? AND customer_id = ? AND expires > ? ORDER BY expires DESC").get(shopId, customerId, clock());
    return { linked: l ? { email: l.email, since: l.created, lastLogin: l.last_login || "" } : null, invite: inv ? { expires: new Date(inv.expires).toISOString() } : null };
  }
  route("GET", /^\/api\/customers\/([\w.:-]+)\/app$/, ({ s, m }) => { customerIn(s, m[1]); return appState(s.shopId, m[1]); });
  route("POST", /^\/api\/customers\/([\w.:-]+)\/app$/, ({ req, s, m, ip }) => {
    const c = customerIn(s, m[1]);
    if (st("SELECT 1 FROM customer_links WHERE shop_id = ? AND customer_id = ?").get(s.shopId, m[1])) throw new HttpError(409, "このお客様はすでにアプリに登録しています");
    const code = A.inviteCode((n) => crypto.randomBytes(n)), expires = clock() + C.INVITE_MS;
    tx(() => {
      st("DELETE FROM customer_invites WHERE shop_id = ? AND customer_id = ?").run(s.shopId, m[1]);
      st("INSERT INTO customer_invites (code_hash, shop_id, customer_id, expires, created, created_by) VALUES (?, ?, ?, ?, ?, ?)").run(sha(code), s.shopId, m[1], expires, iso(), s.user.name);
      audit(s.shopId, s.user.name, "お客様をアプリに招待", name(c), ip);
    });
    return { code, link: `${originOf(req)}/?app=customer#join=${code}`, expires: new Date(expires).toISOString(), ...appState(s.shopId, m[1]) };
  });
  route("DELETE", /^\/api\/customers\/([\w.:-]+)\/app$/, ({ s, m, ip }) => {
    const c = customerIn(s, m[1]);
    tx(() => {
      st("DELETE FROM customer_invites WHERE shop_id = ? AND customer_id = ?").run(s.shopId, m[1]);
      const n = st("DELETE FROM customer_links WHERE shop_id = ? AND customer_id = ?").run(s.shopId, m[1]).changes;
      audit(s.shopId, s.user.name, n ? "お客様のアプリ連携を解除" : "アプリの招待を取り消し", name(c), ip);
    });
    return appState(s.shopId, m[1]);
  });

  // ---------------------------------------------------------------- customer side (public)
  const done = { ok: true };
  const CODE_MS = 10 * 60000, RESEND_MS = 60000, TICKET_MS = 30 * 60000;
  const newSession = (res, accountId) => {
    const t = token();
    st("INSERT INTO customer_sessions (id, account_id, created, last_seen) VALUES (?, ?, ?, ?)").run(sha(t), accountId, clock(), clock());
    st("UPDATE customer_accounts SET last_login = ? WHERE id = ?").run(iso(), accountId);
    res.setHeader("Set-Cookie", setCookie(t));
  };
  route("POST", /^\/api\/c\/code$/, async ({ req, ip }) => {
    limitIp(ip);
    const b = await readJson(req), mail = email(b.email), t = clock(), row = st("SELECT * FROM customer_codes WHERE email = ?").get(mail);
    if (row && t - row.sent_at < RESEND_MS) throw new HttpError(429, `コードを送ったばかりです。${Math.ceil((RESEND_MS - (t - row.sent_at)) / 1000)} 秒後にもう一度お試しください`);
    const inHour = row && t - row.sends_from < 3600000;
    if (inHour && row.sends >= 5) throw new HttpError(429, "コードを何度も送ったため、1 時間ほど待ってからもう一度お試しください");
    const code = String(crypto.randomInt(0, 1000000)).padStart(6, "0");
    st(`INSERT INTO customer_codes (email, code_hash, expires, tries, sent_at, sends, sends_from) VALUES (?, ?, ?, 0, ?, 1, ?)
        ON CONFLICT (email) DO UPDATE SET code_hash = excluded.code_hash, expires = excluded.expires, tries = 0, sent_at = excluded.sent_at,
        sends = ?, sends_from = ?`).run(mail, sha(code), t + CODE_MS, t, t, inHour ? row.sends + 1 : 1, inHour ? row.sends_from : t);
    try {
      await mailer.send({ to: mail, subject: `【${serviceName()}】サインインのコード ${code}`,
        text: `${serviceName()} のサインインのコードです。\n\n    ${code}\n\n画面に入れてください（10 分有効・1 回だけ使えます）。\nお心当たりがない場合は、このメールを破棄してください。コードを入れない限り、何も起きません。` });
    } catch (e) { console.error("mail", e.message); st("UPDATE customer_codes SET code_hash = '', expires = 0, sent_at = 0 WHERE email = ?").run(mail); throw new HttpError(503, "コードのメールを送れませんでした。少し待ってからもう一度お試しください"); }
    return { ok: true, email: mail };
  }, { auth: false });
  route("POST", /^\/api\/c\/enter$/, async ({ req, res, ip }) => {
    limitIp(ip);
    const b = await readJson(req), mail = A.normEmail(b.email), code = String(b.code || "").replace(/\D/g, "");
    // a wrong try is counted outside the transaction below (an error there would undo the count)
    const wrong = tx(() => {
      const row = st("SELECT * FROM customer_codes WHERE email = ?").get(mail);
      if (!row || row.expires < clock() || !row.code_hash) return "expired";
      if (code.length === 6 && crypto.timingSafeEqual(Buffer.from(sha(code)), Buffer.from(row.code_hash))) return null;
      if (row.tries + 1 >= 5) { st("UPDATE customer_codes SET code_hash = '', expires = 0 WHERE email = ?").run(mail); return "spent"; }   // the send count stays
      st("UPDATE customer_codes SET tries = tries + 1 WHERE email = ?").run(mail);
      return `あと ${4 - row.tries} 回`;
    });
    if (wrong === "expired") throw bad("コードの期限が切れています。新しいコードを送ってください");
    if (wrong === "spent") throw bad("コードを 5 回まちがえたため、このコードは使えなくなりました。新しいコードを送ってください");
    if (wrong) throw bad(`コードが違います（${wrong}）`);
    const out = tx(() => {
      if (!st("UPDATE customer_codes SET code_hash = '', expires = 0, sent_at = 0 WHERE email = ? AND expires > 0").run(mail).changes) throw bad("コードの期限が切れています。新しいコードを送ってください");   // used at the same moment elsewhere; once used, the next code needs no wait (the hourly limit stays)
      const acc = st("SELECT * FROM customer_accounts WHERE email = ?").get(mail);
      if (acc && acc.disabled) throw new HttpError(403, "このアカウントは使えません");
      if (acc) { if (!acc.verified_at) st("UPDATE customer_accounts SET verified_at = ? WHERE id = ?").run(iso(), acc.id); return { acc }; }
      const ticket = token();
      st("DELETE FROM customer_signups WHERE email = ?").run(mail);
      st("INSERT INTO customer_signups (ticket_hash, email, expires) VALUES (?, ?, ?)").run(sha(ticket), mail, clock() + TICKET_MS);
      return { ticket };
    });
    if (out.acc) { newSession(res, out.acc.id); return { state: "in" }; }
    return { state: "new", email: mail, ticket: out.ticket };
  }, { auth: false });
  route("POST", /^\/api\/c\/register$/, async ({ req, res, ip }) => {
    limitIp(ip);
    const b = await readJson(req), p = profile(b);
    if (b.agree !== true || String(b.termsVersion || "") !== CT.version) throw bad("利用規約とプライバシーポリシーを確認し、同意してください");
    const inv = String(b.code || "").trim() ? invite(b.code) : null;
    const main = inv ? null : String(b.shop || "").trim() ? shopBy(b.shop) : null;
    const id = newId("ca");
    const r = tx(() => {
      const t = st("SELECT * FROM customer_signups WHERE ticket_hash = ?").get(sha(String(b.ticket || "")));
      if (!t || t.expires < clock()) throw bad("登録の受付時間が過ぎました。もう一度メールアドレスからやり直してください");
      if (st("SELECT 1 FROM customer_accounts WHERE email = ?").get(t.email)) throw new HttpError(409, "このメールアドレスはすでに登録されています。サインインしてください");
      st("DELETE FROM customer_signups WHERE ticket_hash = ?").run(t.ticket_hash);
      st(`INSERT INTO customer_accounts (id, email, salt, hash, iter, verified_at, created, terms_version, terms_at, family_name, given_name, kana_family, kana_given, phone)
          VALUES (?, ?, '', '', 0, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(id, t.email, iso(), iso(), CT.version, iso(), p.familyName, p.givenName, p.kanaFamily, p.kanaGiven, p.phone);
      if (inv) { link({ id }, inv, t.email); setMain(id, { id: inv.shop_id }); return "invite"; }
      return main ? setMain(id, main) : "none";
    });
    newSession(res, id);
    return { ...meOf(id), result: r };
  }, { auth: false });

  // ---------------------------------------------------------------- customer side (signed in)
  route("GET", /^\/api\/c\/me$/, ({ req, res }) => {
    const s = needCustomer(req, res);
    return meOf(s.accountId);
  }, { auth: false });
  function meOf(accountId) {
    const a = st("SELECT * FROM customer_accounts WHERE id = ?").get(accountId);
    return { account: { email: a.email }, profile: profileOf(a), main: mainOf(a), shops: links(accountId).map((l) => ({ code: l.code, name: l.name })), terms: CT };
  }
  route("GET", /^\/api\/c\/shops$/, ({ req, url, ip }) => {
    { const t = clock(), e = searches.get(ip); if (!e || t > e.reset) searches.set(ip, { n: 1, reset: t + 15 * 60000 }); else if (++e.n > 200) throw new HttpError(429, "検索が多すぎます。しばらく待ってからもう一度お試しください"); }
    const q = txt(url.searchParams.get("q"), 40);
    if (!q) return { shops: [] };
    const like = `%${q.replace(/[\\%_]/g, (c) => "\\" + c)}%`;
    return { shops: st("SELECT code, name FROM shops WHERE disabled = 0 AND (name LIKE ? ESCAPE '\\' OR code = ?) ORDER BY name LIMIT 20").all(like, q.toLowerCase()) };
  }, { auth: false });
  route("POST", /^\/api\/c\/main$/, async ({ req, res }) => {
    const s = needCustomer(req, res), b = await readJson(req), sh = shopBy(b.shop);
    const r = tx(() => setMain(s.accountId, sh));
    return { ...meOf(s.accountId), result: r };
  }, { auth: false });
  route("PATCH", /^\/api\/c\/profile$/, async ({ req, res }) => {
    const s = needCustomer(req, res), p = profile(await readJson(req));
    st("UPDATE customer_accounts SET family_name = ?, given_name = ?, kana_family = ?, kana_given = ?, phone = ? WHERE id = ?").run(p.familyName, p.givenName, p.kanaFamily, p.kanaGiven, p.phone, s.accountId);
    return meOf(s.accountId);
  }, { auth: false });
  route("GET", /^\/api\/c\/data$/, ({ req, res, url }) => {
    const s = needCustomer(req, res), ls = links(s.accountId);
    if (!ls.length) throw new HttpError(404, "まだセンターの記録とつながっていません");
    const main = mainOf(st("SELECT * FROM customer_accounts WHERE id = ?").get(s.accountId));
    const want = url.searchParams.get("shop") || (main && main.code), l = ls.find((x) => x.code === want) || ls[0];
    const c = record(l.shop_id, "customers", l.customer_id);
    const arsenal = st("SELECT data FROM records WHERE shop_id = ? AND kind = 'arsenal' AND deleted = 0").all(l.shop_id).map((r) => JSON.parse(r.data)).filter((a) => a.customerId === c.id);
    const ballIds = new Set(arsenal.map((a) => a.ballId).filter(Boolean));
    const balls = [...ballIds].map((id) => record(l.shop_id, "balls", id)).filter(Boolean);
    return { shop: { code: l.code, name: l.name }, customer: A.shareCustomer(c), arsenal: arsenal.map(A.shareItem), balls };
  }, { auth: false });
  route("POST", /^\/api\/c\/link$/, async ({ req, res, ip }) => {
    const s = needCustomer(req, res); limitIp(ip);
    const b = await readJson(req), inv = invite(b.code);
    tx(() => {
      link({ id: s.accountId }, inv, s.email);
      const a = st("SELECT main_shop_id FROM customer_accounts WHERE id = ?").get(s.accountId);
      if (!a.main_shop_id || a.main_shop_id === inv.shop_id) setMain(s.accountId, { id: inv.shop_id });   // no main yet: this one
    });
    return meOf(s.accountId);
  }, { auth: false });
  route("POST", /^\/api\/c\/logout$/, ({ req, res }) => {
    const t = cookieOf(req); if (t) st("DELETE FROM customer_sessions WHERE id = ?").run(sha(t));
    res.setHeader("Set-Cookie", clearCookie());
    return done;
  }, { auth: false });

  /** Old sessions, codes and links (run hourly with the staff sweep). */
  return function sweep() {
    st("DELETE FROM customer_sessions WHERE created < ? OR last_seen < ?").run(clock() - ABS_MS, clock() - IDLE_MS);
    st("DELETE FROM customer_invites WHERE expires < ?").run(clock());
    st("DELETE FROM customer_tokens WHERE expires < ?").run(clock());
    st("DELETE FROM customer_codes WHERE expires < ? AND sends_from < ?").run(clock(), clock() - 3600000);
    st("DELETE FROM customer_signups WHERE expires < ?").run(clock());
    for (const [k, v] of searches) if (clock() > v.reset) searches.delete(k);
  };
}

module.exports = { installCustomerApi, COOKIE };
