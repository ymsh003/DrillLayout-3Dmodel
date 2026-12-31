/*
 * The customer app's API (installed by server/app.js). A customer has one account (e-mail address + password) for
 * every shop they use; a shop links it to its customer record with a one-time invite code.
 *
 *   staff   POST   /api/customers/:id/app          an invite code for this customer (7 days, once); earlier unused codes end
 *           GET    /api/customers/:id/app          is the customer linked (address, confirmed, last sign-in)? an invite open?
 *           DELETE /api/customers/:id/app          unlink (the customer can no longer see this shop's record); open codes end
 *   public  POST   /api/c/register                 {code, email, password, agree, termsVersion} → account + link, mails the confirmation
 *           POST   /api/c/verify                   {token} → the address is confirmed
 *           POST   /api/c/resend                   {email} → the confirmation again (same answer whether or not the address exists)
 *           POST   /api/c/login                    {email, password} → session (only once the address is confirmed)
 *           POST   /api/c/reset-request            {email} → mails a reset link (same answer whether or not the address exists)
 *           POST   /api/c/reset                    {token, password} → new password; every session of the account ends
 *   customer GET   /api/c/me                       the account and the shops it is linked to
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
  const { route, st, tx, readJson, HttpError, bad, audit, hashPw, pwOk, limitIp, clock, iso, sha, newId, cfg, mailer, originOf, TERMS } = h;
  const CT = TERMS.customer || { version: "0" };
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

  // ---------------------------------------------------------------- staff side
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
    const b = await readJson(req), inv = invite(b.code), mail = email(b.email), pw = checkPw(b.password);
    if (b.agree !== true || String(b.termsVersion || "") !== CT.version) throw bad("利用規約とプライバシーポリシーを確認し、同意してください");
    if (st("SELECT 1 FROM customer_accounts WHERE email = ?").get(mail)) throw new HttpError(409, "このメールアドレスはすでに登録されています。サインインしてから招待コードを入れてください");
    const hh = await hashPw(pw), id = newId("ca");
    tx(() => {
      st("INSERT INTO customer_accounts (id, email, salt, hash, iter, created, terms_version, terms_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)").run(id, mail, hh.salt, hh.hash, hh.iter, iso(), CT.version, iso());
      link({ id }, inv, mail);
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
    return { account: { email: s.email }, shops: links(s.accountId).map((l) => ({ code: l.code, name: l.name })), terms: CT };
  }, { auth: false });
  route("GET", /^\/api\/c\/data$/, ({ req, res, url }) => {
    const s = needCustomer(req, res), ls = links(s.accountId);
    if (!ls.length) throw new HttpError(404, "つながっているお店がありません。お店で招待コードを受け取ってください");
    const want = url.searchParams.get("shop"), l = ls.find((x) => x.code === want) || ls[0];
    const c = record(l.shop_id, "customers", l.customer_id);
    const arsenal = st("SELECT data FROM records WHERE shop_id = ? AND kind = 'arsenal' AND deleted = 0").all(l.shop_id).map((r) => JSON.parse(r.data)).filter((a) => a.customerId === c.id);
    const ballIds = new Set(arsenal.map((a) => a.ballId).filter(Boolean));
    const balls = [...ballIds].map((id) => record(l.shop_id, "balls", id)).filter(Boolean);
    return { shop: { code: l.code, name: l.name }, customer: A.shareCustomer(c), arsenal: arsenal.map(A.shareItem), balls };
  }, { auth: false });
  route("POST", /^\/api\/c\/link$/, async ({ req, res, ip }) => {
    const s = needCustomer(req, res); limitIp(ip);
    const b = await readJson(req), inv = invite(b.code);
    tx(() => link({ id: s.accountId }, inv, s.email));
    return { shops: links(s.accountId).map((l) => ({ code: l.code, name: l.name })) };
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
  };
}

module.exports = { installCustomerApi, COOKIE };
