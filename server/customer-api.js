/*
 * The customer app's API (installed by server/app.js). A customer registers by themself (e-mail address, password, name)
 * and chooses their main center (メインセンター). The center then finds their record and links it (or makes a new one, or
 * declines): until then the customer sees no shop data. A one-time invite code from a center links at once (kept for
 * shop-led sign-ups and perks). One account per person; several centers can be linked.
 *
 *   staff   POST   /api/customers/:id/app          an invite code for this customer (7 days, once); earlier unused codes end
 *           GET    /api/customers/:id/app          is the customer linked (address, confirmed, last sign-in)? an invite open?
 *           DELETE /api/customers/:id/app          unlink (the customer can no longer see this shop's record); open codes end
 *           GET    /api/app/requests                registrations that chose this center and wait for it (confirmed addresses only)
 *           POST   /api/app/requests/:account      {customerId} link to that record, or {create: true} make a new customer from the profile
 *           DELETE /api/app/requests/:account      decline (the customer is told to ask the center)
 *   public  POST   /api/c/register                 {email, password, familyName, givenName, kanaFamily, kanaGiven, phone, shop?, code?,
 *                                                   agree, termsVersion} → account (+ a request to the main center, or a link by
 *                                                   the code), mails the confirmation
 *           GET    /api/c/shops?q=                 centers by name or ID (for choosing the main center)
 *           POST   /api/c/verify                   {token} → the address is confirmed
 *           POST   /api/c/resend                   {email} → the confirmation again (same answer whether or not the address exists)
 *           POST   /api/c/login                    {email, password} → session (only once the address is confirmed)
 *           POST   /api/c/reset-request            {email} → mails a reset link (same answer whether or not the address exists)
 *           POST   /api/c/reset                    {token, password} → new password; every session of the account ends
 *   customer GET   /api/c/me                       the account, its profile, its main center (linked / waiting / declined) and linked shops
 *           POST   /api/c/main                     {shop} choose (or change) the main center: a request to it unless already linked
 *           PATCH  /api/c/profile                  {familyName, …} fix the name / kana / phone given at registration
 *           GET    /api/c/data?shop=code           this customer's own record and arsenal in that shop (staff notes left out)
 *           POST   /api/c/link                     {code} → link one more shop to the signed-in account
 *           POST   /api/c/logout
 *
 * Security: tokens and codes are random, only their SHA-256 is stored, and each works once; the reset link lasts an
 * hour, the confirmation 48 hours. Passwords as for staff (PBKDF2, 5 tries then 30 s, per-address limit). The session is
 * its own cookie (lab_cs; HttpOnly, SameSite=Strict, Secure behind HTTPS), kept for 30 days, ending after 14 days
 * without use and when the password changes. Customers can read only their own linked record and change nothing.
 */
"use strict";
const crypto = require("node:crypto");
const A = require("../js/auth.js");

const COOKIE = "lab_cs", IDLE_MS = 14 * 24 * 3600 * 1000, ABS_MS = 30 * 24 * 3600 * 1000;
const C = A.CUSTOMER;

function installCustomerApi(h) {
  const { route, st, tx, readJson, HttpError, bad, audit, hashPw, pwOk, limitIp, clock, iso, sha, newId, cfg, mailer, originOf, TERMS, putRecord } = h;
  const CT = TERMS.customer || { version: "0" };
  const searches = new Map();   // center search, per IP (its own limit, apart from sign-in)
  const token = () => crypto.randomBytes(32).toString("base64url");
  const cookieOf = (req) => { const m = String(req.headers.cookie || "").match(new RegExp(`(?:^|;\\s*)${COOKIE}=([A-Za-z0-9_-]{20,})`)); return m ? m[1] : null; };
  const setCookie = (t) => `${COOKIE}=${t}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${ABS_MS / 1000}${cfg.secureCookie ? "; Secure" : ""}`;
  const clearCookie = () => `${COOKIE}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0${cfg.secureCookie ? "; Secure" : ""}`;
  const serviceName = () => (cfg.operator && cfg.operator.SERVICE_NAME) || "ボウリング ラボ";
  const checkPw = (pw) => { const s = String(pw || ""); if (s.length < C.MIN_LEN) throw bad(`パスワードは ${C.MIN_LEN} 文字以上にしてください`); if (s.length > 200) throw bad("パスワードが長すぎます"); return s; };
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
  async function mailToken(req, acc, kind) {
    const t = token();
    st("DELETE FROM customer_tokens WHERE account_id = ? AND kind = ?").run(acc.id, kind);
    st("INSERT INTO customer_tokens (token_hash, kind, account_id, expires) VALUES (?, ?, ?, ?)").run(sha(t), kind, acc.id, clock() + (kind === "verify" ? C.VERIFY_MS : C.RESET_MS));
    const link = `${originOf(req)}/#${kind}=${t}`;
    const text = kind === "verify"
      ? `${serviceName()} にご登録いただきありがとうございます。\n\n次のリンクを開くと、メールアドレスの確認が終わり、サインインできるようになります（48 時間有効）。\n\n${link}\n\nお心当たりがない場合は、このメールを破棄してください。`
      : `${serviceName()} のパスワードを再設定するには、次のリンクを開いてください（1 時間有効）。\n\n${link}\n\nお心当たりがない場合は、このメールを破棄してください。パスワードは変わりません。`;
    await mailer.send({ to: acc.email, subject: kind === "verify" ? `【${serviceName()}】メールアドレスの確認` : `【${serviceName()}】パスワードの再設定`, text });
  }
  function useToken(t, kind) {
    const row = st("SELECT * FROM customer_tokens WHERE token_hash = ? AND kind = ?").get(sha(String(t || "")), kind);
    if (!row || row.expires < clock()) throw bad(kind === "verify" ? "確認のリンクが違うか、期限が切れています。サインインの画面から確認メールを送り直してください" : "再設定のリンクが違うか、期限が切れています。もう一度お申し込みください");
    st("DELETE FROM customer_tokens WHERE token_hash = ?").run(row.token_hash);
    return st("SELECT * FROM customer_accounts WHERE id = ?").get(row.account_id);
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
  function link(acc, inv, by) {
    if (st("SELECT 1 FROM customer_links WHERE account_id = ? AND shop_id = ?").get(acc.id, inv.shop_id)) throw new HttpError(409, "このお店とはすでにつながっています");
    if (st("SELECT 1 FROM customer_links WHERE shop_id = ? AND customer_id = ?").get(inv.shop_id, inv.customer_id)) throw new HttpError(409, "このお客様はすでに別のアカウントとつながっています。お店にお問い合わせください");
    st("INSERT INTO customer_links (account_id, shop_id, customer_id, created) VALUES (?, ?, ?, ?)").run(acc.id, inv.shop_id, inv.customer_id, iso());
    st("DELETE FROM customer_invites WHERE shop_id = ? AND customer_id = ?").run(inv.shop_id, inv.customer_id);
    audit(inv.shop_id, by, "お客様がアプリに登録", name(record(inv.shop_id, "customers", inv.customer_id)), "");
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
  /** The main center: asked to find the customer unless already linked; an earlier waiting request elsewhere ends. */
  function setMain(accountId, shop) {
    st("UPDATE customer_accounts SET main_shop_id = ? WHERE id = ?").run(shop.id, accountId);
    st("DELETE FROM customer_requests WHERE account_id = ? AND shop_id <> ?").run(accountId, shop.id);
    if (st("SELECT 1 FROM customer_links WHERE account_id = ? AND shop_id = ?").get(accountId, shop.id)) { st("DELETE FROM customer_requests WHERE account_id = ?").run(accountId); return; }
    st("INSERT INTO customer_requests (account_id, shop_id, created) VALUES (?, ?, ?) ON CONFLICT (account_id, shop_id) DO UPDATE SET declined_at = NULL, created = excluded.created").run(accountId, shop.id, iso());
  }
  function mainOf(acc) {
    if (!acc.main_shop_id) return null;
    const sh = st("SELECT code, name FROM shops WHERE id = ? AND disabled = 0").get(acc.main_shop_id); if (!sh) return null;
    const linked = links(acc.id).some((l) => l.code === sh.code);
    const rq = st("SELECT declined_at FROM customer_requests WHERE account_id = ? AND shop_id = ?").get(acc.id, acc.main_shop_id);
    return { code: sh.code, name: sh.name, state: linked ? "linked" : rq && rq.declined_at ? "declined" : "waiting" };
  }

  // ---------------------------------------------------------------- staff side
  route("GET", /^\/api\/app\/requests$/, ({ s }) => ({
    requests: st(`SELECT a.*, r.created AS asked FROM customer_requests r JOIN customer_accounts a ON a.id = r.account_id
                  WHERE r.shop_id = ? AND r.declined_at IS NULL AND a.verified_at IS NOT NULL AND a.disabled = 0 ORDER BY r.created`).all(s.shopId)
      .map((a) => ({ id: a.id, email: a.email, ...profileOf(a), asked: a.asked })),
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
    const l = st("SELECT a.email, a.verified_at, a.last_login, l.created FROM customer_links l JOIN customer_accounts a ON a.id = l.account_id WHERE l.shop_id = ? AND l.customer_id = ?").get(shopId, customerId);
    const inv = st("SELECT expires FROM customer_invites WHERE shop_id = ? AND customer_id = ? AND expires > ? ORDER BY expires DESC").get(shopId, customerId, clock());
    return { linked: l ? { email: l.email, verified: !!l.verified_at, since: l.created, lastLogin: l.last_login || "" } : null, invite: inv ? { expires: new Date(inv.expires).toISOString() } : null };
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
    return { code, link: `${originOf(req)}/#join=${code}`, expires: new Date(expires).toISOString(), ...appState(s.shopId, m[1]) };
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
  route("POST", /^\/api\/c\/register$/, async ({ req, ip }) => {
    limitIp(ip);
    const b = await readJson(req), mail = email(b.email), pw = checkPw(b.password), p = profile(b);
    const inv = String(b.code || "").trim() ? invite(b.code) : null;
    const main = inv ? st("SELECT id, code, name FROM shops WHERE id = ?").get(inv.shop_id) : String(b.shop || "").trim() ? shopBy(b.shop) : null;
    if (b.agree !== true || String(b.termsVersion || "") !== CT.version) throw bad("利用規約とプライバシーポリシーを確認し、同意してください");
    if (st("SELECT 1 FROM customer_accounts WHERE email = ?").get(mail)) throw new HttpError(409, "このメールアドレスはすでに登録されています。サインインしてください（パスワードを忘れたときは再設定できます）");
    const hh = await hashPw(pw), id = newId("ca");
    tx(() => {
      st(`INSERT INTO customer_accounts (id, email, salt, hash, iter, created, terms_version, terms_at, family_name, given_name, kana_family, kana_given, phone)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(id, mail, hh.salt, hh.hash, hh.iter, iso(), CT.version, iso(), p.familyName, p.givenName, p.kanaFamily, p.kanaGiven, p.phone);
      if (inv) link({ id }, inv, mail);
      if (main) setMain(id, main);
    });
    try { await mailToken(req, { id, email: mail }, "verify"); }
    catch (e) { console.error("mail", e.message); return { ok: true, email: mail, mailFailed: true }; }   // the account stays: 確認メールを送り直す
    return { ok: true, email: mail };
  }, { auth: false });
  route("POST", /^\/api\/c\/verify$/, async ({ req }) => {
    const b = await readJson(req), acc = tx(() => useToken(b.token, "verify"));
    if (!acc.verified_at) st("UPDATE customer_accounts SET verified_at = ? WHERE id = ?").run(iso(), acc.id);
    return { ok: true, email: acc.email };
  }, { auth: false });
  route("POST", /^\/api\/c\/resend$/, async ({ req, ip }) => {
    limitIp(ip);
    const b = await readJson(req), acc = st("SELECT * FROM customer_accounts WHERE email = ?").get(A.normEmail(b.email));
    if (acc && !acc.verified_at && !acc.disabled) await mailToken(req, acc, "verify").catch((e) => console.error("mail", e.message));
    return done;
  }, { auth: false });
  route("POST", /^\/api\/c\/login$/, async ({ req, res, ip }) => {
    limitIp(ip);
    const b = await readJson(req), acc = st("SELECT * FROM customer_accounts WHERE email = ?").get(A.normEmail(b.email));
    const fail = new HttpError(401, "メールアドレスかパスワードが違います");
    if (!acc) { await A.hashPassword(crypto.webcrypto.subtle, "x", "AAAAAAAAAAAAAAAAAAAAAA==", A.ITER); throw fail; }
    if (acc.disabled) throw new HttpError(403, "このアカウントは使えません");
    if (acc.lock_until && clock() < acc.lock_until) throw new HttpError(429, `続けて間違えたため、${Math.ceil((acc.lock_until - clock()) / 1000)} 秒待ってください`);
    if (!(await pwOk(acc, b.password))) {
      const n = acc.tries + 1;
      if (n >= 5) st("UPDATE customer_accounts SET tries = 0, lock_until = ? WHERE id = ?").run(clock() + 30000, acc.id); else st("UPDATE customer_accounts SET tries = ? WHERE id = ?").run(n, acc.id);
      throw fail;
    }
    if (!acc.verified_at) throw new HttpError(403, "メールアドレスの確認がまだです。届いたメールのリンクを開いてください");
    const t = token();
    st("INSERT INTO customer_sessions (id, account_id, created, last_seen) VALUES (?, ?, ?, ?)").run(sha(t), acc.id, clock(), clock());
    st("UPDATE customer_accounts SET tries = 0, lock_until = 0, last_login = ? WHERE id = ?").run(iso(), acc.id);
    res.setHeader("Set-Cookie", setCookie(t));
    return done;
  }, { auth: false });
  route("POST", /^\/api\/c\/reset-request$/, async ({ req, ip }) => {
    limitIp(ip);
    const b = await readJson(req), acc = st("SELECT * FROM customer_accounts WHERE email = ?").get(A.normEmail(b.email));
    if (acc && !acc.disabled) await mailToken(req, acc, "reset").catch((e) => console.error("mail", e.message));
    return done;
  }, { auth: false });
  route("POST", /^\/api\/c\/reset$/, async ({ req, ip }) => {
    limitIp(ip);
    const b = await readJson(req), pw = checkPw(b.password), hh = await hashPw(pw);
    const acc = tx(() => {
      const a = useToken(b.token, "reset");
      st("UPDATE customer_accounts SET salt = ?, hash = ?, iter = ?, tries = 0, lock_until = 0, verified_at = COALESCE(verified_at, ?) WHERE id = ?").run(hh.salt, hh.hash, hh.iter, iso(), a.id);   // the link proves the address
      st("DELETE FROM customer_sessions WHERE account_id = ?").run(a.id);
      return a;
    });
    return { ok: true, email: acc.email };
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
    tx(() => setMain(s.accountId, sh));
    return meOf(s.accountId);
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
    for (const [k, v] of searches) if (clock() > v.reset) searches.delete(k);
  };
}

module.exports = { installCustomerApi, COOKIE };
