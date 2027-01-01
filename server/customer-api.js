/*
 * The customer app's API (installed by server/app.js). A customer signs in with a 6-digit code mailed to their address
 * (no password: one step for signing in and for registering, as Shopify's customer accounts and Square's booking sign-in
 * do), and chooses their main center (メインセンター) with the name the center may call them (a nickname will do).
 * There is no check by the center and no waiting: the app is ready at once. When the proven address is on exactly one
 * record of that center that is not in the app yet, the account is linked to it; otherwise a new record is made at the
 * center, with a 6-digit お客様番号 (appNo) the customer can say at the counter so the staff find them (a help for
 * finding, not a proof). A customer who already had a record there (paper, or from before the app) can have it joined
 * later by the staff — optional: PUT with the number on the old record moves the link there and brings the app record's
 * balls and measure sheets along. A one-time invite code from a center links to a given record at once (perks).
 * One account per person; several centers can be linked.
 *
 *   staff   POST   /api/customers/:id/app          an invite code for this customer (7 days, once); earlier unused codes end
 *           GET    /api/customers/:id/app          is the customer linked (address, last sign-in)? an invite open?
 *           DELETE /api/customers/:id/app          unlink (the customer can no longer see this shop's record); open codes end
 *           PUT    /api/customers/:id/app          {no} join the app customer with this お客様番号 into this (older) record
 *   public  POST   /api/c/code                     {email} → a 6-digit code by mail (the same answer for every address)
 *           POST   /api/c/enter                    {email, code} → signed in ({state: "in"}), or {state: "new", ticket} for an
 *                                                   address with no account yet (the ticket lasts 30 minutes)
 *           POST   /api/c/register                 {ticket, shop?, familyName, givenName?, kanaFamily?, kanaGiven?, code?,
 *                                                   agree, termsVersion} → account + session, linked to the center at once
 *           GET    /api/c/shops?q=                 centers by name or ID (for choosing the main center)
 *   customer GET   /api/c/me                       the account, its main center (linked / unlinked), its お客様番号 there, linked shops
 *           POST   /api/c/main                     {shop, familyName, …} choose (or change) the main center: linked at once
 *           DELETE /api/c/account                  delete the account (links, requests, sessions); the shops keep their records
 *           GET    /api/c/data?shop=code           this customer's own record and arsenal in that shop (staff notes left out)
 *           POST   /api/c/link                     {code} → link one more shop to the signed-in account
 *           POST   /api/c/logout
 *           POST   /api/c/passkey/new              options to make a passkey for the signed-in account
 *           POST   /api/c/passkey                  {id, clientDataJSON, authenticatorData, publicKey, alg} → saved
 *           DELETE /api/c/passkey/:id              remove one of the account's passkeys
 *   passkey POST   /api/c/passkey/begin            options to sign in with a passkey (discoverable: no address asked)
 *           POST   /api/c/passkey/enter            {id, clientDataJSON, authenticatorData, signature} → session
 *
 * Security: codes are random, only their SHA-256 is stored; a code lasts 10 minutes and allows 5 tries, a new code can be
 * sent after 60 s and at most 5 an hour per address; tickets and invite codes work once. Per-IP limits as for staff
 * sign-in. The session is its own cookie (lab_cs; HttpOnly, SameSite=Strict, Secure behind HTTPS), kept for 30 days (NIST
 * SP 800-63B-4 AAL1: a reauthentication timeout of no more than 30 days; an inactivity timeout is optional, so none).
 * Signing in again need not be by mail: a customer may add a passkey (WebAuthn: Face ID, a fingerprint, the screen lock),
 * and later sign in with it in one step — no address typed, no mail. The mailed code stays for registering and for a
 * device without the passkey. Only the public key is stored; the signature is checked here with node:crypto (ES256 or
 * RS256; attestation "none": we need to know the key, not the device maker). Customers can read only their own linked
 * record and change nothing of it.
 *
 * Keeping as little as possible: the address is kept only as a keyed hash (emailKey, server/secrets.js) — a code is mailed
 * to the address typed each time, and a center's record is matched by hashing its address the same way. The name goes
 * only into the center's record (the center's own customer data), never onto the account; no phone is asked. Accounts
 * unused for 2 years are deleted, and a customer can delete theirs at any time.
 */
"use strict";
const crypto = require("node:crypto");
const A = require("../js/auth.js");
const MS = require("../js/measure.js");

const COOKIE = "lab_cs", ABS_MS = 30 * 24 * 3600 * 1000, IDLE_MS = ABS_MS;   // no separate inactivity timeout (AAL1)
const C = A.CUSTOMER;

function installCustomerApi(h) {
  const { route, st, tx, readJson, HttpError, bad, audit, limitIp, clock, iso, sha, newId, cfg, mailer, originOf, TERMS, putRecord, setRecord, emailKey } = h;
  const UNUSED_MS = 730 * 24 * 3600 * 1000, APP = "お客様（アプリ）";
  // earlier releases kept the address, name and phone on the account: now only the keyed hash
  for (const a of st("SELECT id, email FROM customer_accounts WHERE email LIKE '%@%'").all())
    st("UPDATE customer_accounts SET email = ?, family_name = '', given_name = '', kana_family = '', kana_given = '', phone = '' WHERE id = ?").run(emailKey(a.email), a.id);
  st("DELETE FROM customer_requests");   // requests of earlier releases: no longer used (the app links at once)
  st("DELETE FROM customer_codes WHERE email LIKE '%@%'"); st("DELETE FROM customer_signups WHERE email LIKE '%@%'");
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
    const id = sha(t), s = st("SELECT s.*, a.disabled FROM customer_sessions s JOIN customer_accounts a ON a.id = s.account_id WHERE s.id = ?").get(id);
    if (!s) return null;
    if (s.disabled || clock() - s.last_seen > IDLE_MS || clock() - s.created > ABS_MS) { st("DELETE FROM customer_sessions WHERE id = ?").run(id); return null; }
    if (clock() - s.last_seen > 60000) st("UPDATE customer_sessions SET last_seen = ? WHERE id = ?").run(clock(), id);
    return { id, accountId: s.account_id };
  }
  const needCustomer = (req, res) => { const s = sessionOf(req); if (!s) { res.setHeader("Set-Cookie", clearCookie()); throw new HttpError(401, "サインインしてください"); } return s; };
  function links(accountId) {
    return st("SELECT l.shop_id, l.customer_id, s.code, s.name FROM customer_links l JOIN shops s ON s.id = l.shop_id WHERE l.account_id = ? AND s.disabled = 0 ORDER BY l.created").all(accountId)
      .filter((l) => record(l.shop_id, "customers", l.customer_id));
  }
  function link(acc, inv, by = APP, action = "お客様がアプリに登録") {
    if (st("SELECT 1 FROM customer_links WHERE account_id = ? AND shop_id = ?").get(acc.id, inv.shop_id)) throw new HttpError(409, "このお店とはすでにつながっています");
    if (st("SELECT 1 FROM customer_links WHERE shop_id = ? AND customer_id = ?").get(inv.shop_id, inv.customer_id)) throw new HttpError(409, "このお客様はすでに別のアカウントとつながっています。お店にお問い合わせください");
    st("INSERT INTO customer_links (account_id, shop_id, customer_id, created) VALUES (?, ?, ?, ?)").run(acc.id, inv.shop_id, inv.customer_id, iso());
    st("DELETE FROM customer_invites WHERE shop_id = ? AND customer_id = ?").run(inv.shop_id, inv.customer_id);
    audit(inv.shop_id, by, action, name(record(inv.shop_id, "customers", inv.customer_id)), "");
  }

  // ---------------------------------------------------------------- profile and main center
  const txt = (v, n) => String(v ?? "").normalize("NFKC").replace(/[\u0000-\u001f]/g, "").trim().slice(0, n);
  const shopBy = (code) => { const x = st("SELECT id, code, name FROM shops WHERE code = ? AND disabled = 0").get(String(code || "").trim().toLowerCase()); if (!x) throw bad("センターが見つかりません。もう一度選んでください"); return x; };
  /** The ids of the shop's records whose address hashes to this key. */
  const recordsWith = (shopId, key) => st("SELECT id, json_extract(data, '$.email') AS email FROM records WHERE shop_id = ? AND kind = 'customers' AND deleted = 0 AND coalesce(json_extract(data, '$.email'), '') <> ''").all(shopId)
    .filter((r) => emailKey(A.normEmail(r.email)) === key).map((r) => r.id);
  /** The shop's one record with this address that is not in the app yet, or null (none, or several: a family's address). */
  function byEmail(shopId, key) {
    const ids = recordsWith(shopId, key);
    if (ids.length !== 1) return null;
    return st("SELECT 1 FROM customer_links WHERE shop_id = ? AND customer_id = ?").get(shopId, ids[0]) ? null : ids[0];
  }
  /** The name the center may call the customer (a nickname will do): it goes into the center's record only. */
  function nameIn(b) {
    const p = { familyName: txt(b.familyName, 40), givenName: txt(b.givenName, 40), kanaFamily: txt(b.kanaFamily, 40), kanaGiven: txt(b.kanaGiven, 40) };
    if (!p.familyName) throw bad("センターで呼んでもらうお名前を入れてください（ニックネームでもかまいません）");
    return p;
  }
  /** A お客様番号 not used by another record of the shop. */
  function appNo(shopId) {
    for (;;) { const n = String(crypto.randomInt(100000, 1000000)); if (!st("SELECT 1 FROM records WHERE shop_id = ? AND kind = 'customers' AND deleted = 0 AND json_extract(data, '$.appNo') = ?").get(shopId, n)) return n; }
  }
  /**
   * The main center, linked at once: already linked → "linked"; the proven address on exactly one free record → "auto";
   * otherwise a new record at the center with the given name and a お客様番号 → "created".
   */
  function setMain(accountId, shop, who) {
    st("UPDATE customer_accounts SET main_shop_id = ? WHERE id = ?").run(shop.id, accountId);
    if (st("SELECT 1 FROM customer_links WHERE account_id = ? AND shop_id = ?").get(accountId, shop.id)) return "linked";
    const acc = st("SELECT email FROM customer_accounts WHERE id = ?").get(accountId), cid = byEmail(shop.id, acc.email);
    if (cid) { link({ id: accountId }, { shop_id: shop.id, customer_id: cid }, APP, "お客様がアプリに登録（メールアドレスが記録と一致したため自動でつないだ）"); return "auto"; }
    const p = nameIn(who || {}), at = iso(), id = newId("c");
    putRecord(shop.id, "customers", { id, ...p, kana: `${p.kanaFamily} ${p.kanaGiven}`.trim(), appNo: appNo(shop.id), createdAt: at, updatedAt: at, measures: [],
      history: [{ at, summary: "お客様アプリからの登録で作成", reason: "" }] }, APP);
    link({ id: accountId }, { shop_id: shop.id, customer_id: id }, APP, "お客様がアプリに登録（新しいお客様として作成）");
    return "created";
  }
  function mainOf(acc) {
    if (!acc.main_shop_id) return null;
    const sh = st("SELECT id, code, name FROM shops WHERE id = ? AND disabled = 0").get(acc.main_shop_id); if (!sh) return null;
    const l = links(acc.id).find((x) => x.code === sh.code), c = l && record(l.shop_id, "customers", l.customer_id);
    return { code: sh.code, name: sh.name, state: l ? "linked" : "unlinked", appNo: (c && c.appNo) || "" };
  }

  // ---------------------------------------------------------------- staff side
  const customerIn = (s, id) => { const c = record(s.shopId, "customers", id); if (!c) throw new HttpError(404, "お客様が見つかりません"); return c; };
  function appState(shopId, customerId) {
    const l = st("SELECT a.last_login, l.created FROM customer_links l JOIN customer_accounts a ON a.id = l.account_id WHERE l.shop_id = ? AND l.customer_id = ?").get(shopId, customerId);
    const inv = st("SELECT expires FROM customer_invites WHERE shop_id = ? AND customer_id = ? AND expires > ? ORDER BY expires DESC").get(shopId, customerId, clock());
    return { linked: l ? { since: l.created, lastLogin: l.last_login || "" } : null, invite: inv ? { expires: new Date(inv.expires).toISOString() } : null };
  }
  route("GET", /^\/api\/customers\/([\w.:-]+)\/app$/, ({ s, m }) => { customerIn(s, m[1]); return appState(s.shopId, m[1]); });
  /**
   * Optional: the customer already had a record here (paper, or before the app). The staff type the お客様番号 on that
   * record: the link moves to it, the app record's balls and measure sheets come along, and the app record goes.
   */
  route("PUT", /^\/api\/customers\/([\w.:-]+)\/app$/, async ({ req, s, m, ip }) => {
    const b = await readJson(req), no = String(b.no || "").replace(/\D/g, "");
    if (no.length !== 6) throw bad("お客様アプリに出ている 6 桁のお客様番号を入れてください");
    const target = customerIn(s, m[1]);
    tx(() => {
      const src = st("SELECT id, data FROM records WHERE shop_id = ? AND kind = 'customers' AND deleted = 0 AND json_extract(data, '$.appNo') = ?").get(s.shopId, no);
      if (!src) throw new HttpError(404, `お客様番号 ${no} は見つかりません。番号を確かめてください`);
      if (src.id === m[1]) throw new HttpError(409, "この記録がそのお客様のアプリの記録です");
      if (st("SELECT 1 FROM customer_links WHERE shop_id = ? AND customer_id = ?").get(s.shopId, m[1])) throw new HttpError(409, "この記録はすでに別のアプリのアカウントとつながっています");
      const l = st("SELECT account_id FROM customer_links WHERE shop_id = ? AND customer_id = ?").get(s.shopId, src.id);
      if (!l) throw new HttpError(404, `お客様番号 ${no} のお客様は、アプリとつながっていません`);
      const from = JSON.parse(src.data), at = iso();
      for (const r of st("SELECT kind, id, data FROM records WHERE shop_id = ? AND kind IN ('arsenal', 'stock') AND deleted = 0").all(s.shopId)) {   // balls, and stock reserved or sold to them
        const a = JSON.parse(r.data); if (a.customerId === src.id) setRecord(s.shopId, r.kind, r.id, { ...a, customerId: m[1] }, s.user.name);
      }
      const measures = [...(target.measures || []), ...(from.measures || []).filter((x) => !MS.isBlank(x))];   // a sheet nobody filled in stays behind
      setRecord(s.shopId, "customers", m[1], { ...target, appNo: no, measures, updatedAt: at,
        history: [...(target.history || []), { at, summary: `お客様アプリの記録（お客様番号 ${no}）をまとめた`, reason: "" }] }, s.user.name);
      setRecord(s.shopId, "customers", src.id, null, s.user.name);
      st("UPDATE customer_links SET customer_id = ? WHERE shop_id = ? AND customer_id = ?").run(m[1], s.shopId, src.id);
      st("DELETE FROM customer_invites WHERE shop_id = ? AND customer_id IN (?, ?)").run(s.shopId, src.id, m[1]);
      audit(s.shopId, s.user.name, "お客様アプリの記録を以前の記録にまとめた", name(target), ip);
    });
    return appState(s.shopId, m[1]);
  });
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
  // ---------------------------------------------------------------- passkeys (WebAuthn)
  const b64u = (buf) => Buffer.from(buf).toString("base64url"), unb64u = (s) => Buffer.from(String(s || ""), "base64url");
  const challenges = new Map();   // challenge → {kind, accountId, expires}: 5 minutes, once
  function challenge(kind, accountId) {
    const t = clock(); for (const [k, v] of challenges) if (v.expires < t) challenges.delete(k);
    if (challenges.size > 10000) throw new HttpError(429, "混み合っています。しばらく待ってからもう一度お試しください");
    const c = b64u(crypto.randomBytes(32)); challenges.set(c, { kind, accountId, expires: t + 5 * 60000 }); return c;
  }
  const rpOf = (req) => new URL(originOf(req)).hostname;
  /** clientDataJSON and authenticatorData checked against what we asked: → {cd, ad, ch}. */
  function checkClient(req, b, type) {
    const raw = unb64u(b.clientDataJSON); let cd;
    try { cd = JSON.parse(raw.toString("utf8")); } catch (e) { throw bad("パスキーの応答を読めませんでした"); }
    const ch = challenges.get(cd.challenge); challenges.delete(cd.challenge);
    if (cd.type !== type || !ch || ch.expires < clock() || ch.kind !== type) throw bad("パスキーの確認の期限が切れました。もう一度お試しください");
    if (cd.origin !== originOf(req) || cd.crossOrigin === true) throw bad("このページからのパスキーではありません");
    const ad = unb64u(b.authenticatorData);
    if (ad.length < 37 || !ad.subarray(0, 32).equals(crypto.createHash("sha256").update(rpOf(req)).digest())) throw bad("このサイトのパスキーではありません");
    if (!(ad[32] & 0x01)) throw bad("パスキーの確認が終わっていません");   // user present
    return { raw, ad, ch };
  }
  route("POST", /^\/api\/c\/passkey\/new$/, ({ req, res }) => {
    const s = needCustomer(req, res);
    return { publicKey: {
      challenge: challenge("webauthn.create", s.accountId), rp: { id: rpOf(req), name: serviceName() },
      user: { id: b64u(Buffer.from(s.accountId)), name: "お客様アプリ", displayName: `${serviceName()} お客様アプリ` },
      pubKeyCredParams: [{ type: "public-key", alg: -7 }, { type: "public-key", alg: -257 }],
      authenticatorSelection: { residentKey: "required", requireResidentKey: true, userVerification: "preferred" },
      excludeCredentials: st("SELECT id FROM customer_passkeys WHERE account_id = ?").all(s.accountId).map((r) => ({ type: "public-key", id: r.id })),
      attestation: "none", timeout: 300000 } };
  }, { auth: false });
  route("POST", /^\/api\/c\/passkey$/, async ({ req, res }) => {
    const s = needCustomer(req, res), b = await readJson(req), { ch } = checkClient(req, b, "webauthn.create");
    if (ch.accountId !== s.accountId) throw bad("パスキーの確認の期限が切れました。もう一度お試しください");
    const alg = +b.alg, id = String(b.id || "");
    if (![-7, -257].includes(alg) || !/^[\w-]{16,1400}$/.test(id)) throw bad("このパスキーは使えません");
    let key; try { key = crypto.createPublicKey({ key: unb64u(b.publicKey), format: "der", type: "spki" }); } catch (e) { throw bad("このパスキーは使えません"); }
    if ((alg === -7) !== (key.asymmetricKeyType === "ec")) throw bad("このパスキーは使えません");
    if (st("SELECT 1 FROM customer_passkeys WHERE id = ?").get(id)) throw new HttpError(409, "このパスキーはすでに登録されています");
    if (st("SELECT count(*) AS n FROM customer_passkeys WHERE account_id = ?").get(s.accountId).n >= 10) throw bad("パスキーは 10 個まで登録できます。使わないものを削除してください");
    st("INSERT INTO customer_passkeys (id, account_id, public_key, alg, sign_count, created) VALUES (?, ?, ?, ?, 0, ?)").run(id, s.accountId, b64u(key.export({ format: "der", type: "spki" })), alg, iso());
    return meOf(s.accountId);
  }, { auth: false });
  route("DELETE", /^\/api\/c\/passkey\/([\w-]{16,1400})$/, ({ req, res, m }) => {
    const s = needCustomer(req, res);
    if (!st("DELETE FROM customer_passkeys WHERE id = ? AND account_id = ?").run(m[1], s.accountId).changes) throw new HttpError(404, "パスキーが見つかりません");
    return meOf(s.accountId);
  }, { auth: false });
  route("POST", /^\/api\/c\/passkey\/begin$/, ({ req, ip }) => {
    limitIp(ip);
    return { publicKey: { challenge: challenge("webauthn.get", null), rpId: rpOf(req), userVerification: "preferred", allowCredentials: [], timeout: 300000 } };
  }, { auth: false });
  route("POST", /^\/api\/c\/passkey\/enter$/, async ({ req, res, ip }) => {
    limitIp(ip);
    const b = await readJson(req), { raw, ad } = checkClient(req, b, "webauthn.get");
    const pk = st("SELECT p.*, a.disabled FROM customer_passkeys p JOIN customer_accounts a ON a.id = p.account_id WHERE p.id = ?").get(String(b.id || ""));
    if (!pk || pk.disabled) throw new HttpError(401, "このパスキーは登録されていません。メールアドレスのコードでサインインしてください（アカウントを削除したか、パスキーを削除した場合）");
    const data = Buffer.concat([ad, crypto.createHash("sha256").update(raw).digest()]);
    let ok = false; try { ok = crypto.verify("sha256", data, crypto.createPublicKey({ key: unb64u(pk.public_key), format: "der", type: "spki" }), unb64u(b.signature)); } catch (e) { ok = false; }
    if (!ok) throw new HttpError(401, "パスキーを確かめられませんでした。もう一度お試しください");
    const count = ad.readUInt32BE(33);
    if (count && pk.sign_count && count <= pk.sign_count) throw new HttpError(401, "このパスキーは使えません（複製された可能性があります）。メールアドレスのコードでサインインし、パスキーを作り直してください");
    st("UPDATE customer_passkeys SET sign_count = ?, last_used = ? WHERE id = ?").run(count, iso(), pk.id);
    newSession(res, pk.account_id);
    return { state: "in" };
  }, { auth: false });

  route("POST", /^\/api\/c\/code$/, async ({ req, ip }) => {
    limitIp(ip);
    const b = await readJson(req), mail = email(b.email), key = emailKey(mail), t = clock(), row = st("SELECT * FROM customer_codes WHERE email = ?").get(key);
    if (row && t - row.sent_at < RESEND_MS) throw new HttpError(429, `コードを送ったばかりです。${Math.ceil((RESEND_MS - (t - row.sent_at)) / 1000)} 秒後にもう一度お試しください`);
    const inHour = row && t - row.sends_from < 3600000;
    if (inHour && row.sends >= 5) throw new HttpError(429, "コードを何度も送ったため、1 時間ほど待ってからもう一度お試しください");
    const code = String(crypto.randomInt(0, 1000000)).padStart(6, "0");
    st(`INSERT INTO customer_codes (email, code_hash, expires, tries, sent_at, sends, sends_from) VALUES (?, ?, ?, 0, ?, 1, ?)
        ON CONFLICT (email) DO UPDATE SET code_hash = excluded.code_hash, expires = excluded.expires, tries = 0, sent_at = excluded.sent_at,
        sends = ?, sends_from = ?`).run(key, sha(code), t + CODE_MS, t, t, inHour ? row.sends + 1 : 1, inHour ? row.sends_from : t);
    try {
      await mailer.send({ to: mail, subject: `【${serviceName()}】サインインのコード ${code}`,
        text: `${serviceName()} のサインインのコードです。\n\n    ${code}\n\n画面に入れてください（10 分有効・1 回だけ使えます）。\nお心当たりがない場合は、このメールを破棄してください。コードを入れない限り、何も起きません。` });
    } catch (e) { console.error("mail", e.message); st("UPDATE customer_codes SET code_hash = '', expires = 0, sent_at = 0 WHERE email = ?").run(key); throw new HttpError(503, "コードのメールを送れませんでした。少し待ってからもう一度お試しください"); }
    return { ok: true, email: mail };
  }, { auth: false });
  route("POST", /^\/api\/c\/enter$/, async ({ req, res, ip }) => {
    limitIp(ip);
    const b = await readJson(req), mail = A.normEmail(b.email), key = emailKey(mail), code = String(b.code || "").replace(/\D/g, "");
    // a wrong try is counted outside the transaction below (an error there would undo the count)
    const wrong = tx(() => {
      const row = st("SELECT * FROM customer_codes WHERE email = ?").get(key);
      if (!row || row.expires < clock() || !row.code_hash) return "expired";
      if (code.length === 6 && crypto.timingSafeEqual(Buffer.from(sha(code)), Buffer.from(row.code_hash))) return null;
      if (row.tries + 1 >= 5) { st("UPDATE customer_codes SET code_hash = '', expires = 0 WHERE email = ?").run(key); return "spent"; }   // the send count stays
      st("UPDATE customer_codes SET tries = tries + 1 WHERE email = ?").run(key);
      return `あと ${4 - row.tries} 回`;
    });
    if (wrong === "expired") throw bad("コードの期限が切れています。新しいコードを送ってください");
    if (wrong === "spent") throw bad("コードを 5 回まちがえたため、このコードは使えなくなりました。新しいコードを送ってください");
    if (wrong) throw bad(`コードが違います（${wrong}）`);
    const out = tx(() => {
      if (!st("UPDATE customer_codes SET code_hash = '', expires = 0, sent_at = 0 WHERE email = ? AND expires > 0").run(key).changes) throw bad("コードの期限が切れています。新しいコードを送ってください");   // used at the same moment elsewhere; once used, the next code needs no wait (the hourly limit stays)
      const acc = st("SELECT * FROM customer_accounts WHERE email = ?").get(key);
      if (acc && acc.disabled) throw new HttpError(403, "このアカウントは使えません");
      if (acc) { if (!acc.verified_at) st("UPDATE customer_accounts SET verified_at = ? WHERE id = ?").run(iso(), acc.id); return { acc }; }
      const ticket = token();
      st("DELETE FROM customer_signups WHERE email = ?").run(key);
      st("INSERT INTO customer_signups (ticket_hash, email, expires) VALUES (?, ?, ?)").run(sha(ticket), key, clock() + TICKET_MS);
      return { ticket };
    });
    if (out.acc) { newSession(res, out.acc.id); return { state: "in" }; }
    return { state: "new", email: mail, ticket: out.ticket };
  }, { auth: false });
  route("POST", /^\/api\/c\/register$/, async ({ req, res, ip }) => {
    limitIp(ip);
    const b = await readJson(req);
    if (b.agree !== true || String(b.termsVersion || "") !== CT.version) throw bad("利用規約とプライバシーポリシーを確認し、同意してください");
    const inv = String(b.code || "").trim() ? invite(b.code) : null;
    const main = inv ? null : String(b.shop || "").trim() ? shopBy(b.shop) : null;
    const id = newId("ca");
    const r = tx(() => {
      const t = st("SELECT * FROM customer_signups WHERE ticket_hash = ?").get(sha(String(b.ticket || "")));
      if (!t || t.expires < clock()) throw bad("登録の受付時間が過ぎました。もう一度メールアドレスからやり直してください");
      if (st("SELECT 1 FROM customer_accounts WHERE email = ?").get(t.email)) throw new HttpError(409, "このメールアドレスはすでに登録されています。サインインしてください");
      st("DELETE FROM customer_signups WHERE ticket_hash = ?").run(t.ticket_hash);
      st(`INSERT INTO customer_accounts (id, email, salt, hash, iter, verified_at, created, terms_version, terms_at) VALUES (?, ?, '', '', 0, ?, ?, ?, ?)`)
        .run(id, t.email, iso(), iso(), CT.version, iso());
      if (inv) { link({ id }, inv); setMain(id, { id: inv.shop_id }); return "invite"; }
      return main ? setMain(id, main, b) : "none";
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
    const passkeys = st("SELECT id, created, last_used FROM customer_passkeys WHERE account_id = ? ORDER BY created").all(accountId).map((p) => ({ id: p.id, created: p.created, lastUsed: p.last_used || "" }));
    return { account: { since: a.created }, main: mainOf(a), shops: links(accountId).map((l) => ({ code: l.code, name: l.name })), passkeys, terms: CT };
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
    const r = tx(() => setMain(s.accountId, sh, b));
    return { ...meOf(s.accountId), result: r };
  }, { auth: false });
  route("DELETE", /^\/api\/c\/account$/, ({ req, res }) => {
    const s = needCustomer(req, res);
    tx(() => {
      for (const l of st("SELECT shop_id, customer_id FROM customer_links WHERE account_id = ?").all(s.accountId))
        audit(l.shop_id, APP, "お客様がアプリのアカウントを削除", name(record(l.shop_id, "customers", l.customer_id) || {}), "");
      st("DELETE FROM customer_accounts WHERE id = ?").run(s.accountId);   // links, requests and sessions go with it
    });
    res.setHeader("Set-Cookie", clearCookie());
    return done;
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
      link({ id: s.accountId }, inv);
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

  /** Old sessions, codes, requests and unused accounts (run hourly with the staff sweep). */
  return function sweep() {
    st("DELETE FROM customer_sessions WHERE created < ? OR last_seen < ?").run(clock() - ABS_MS, clock() - IDLE_MS);
    st("DELETE FROM customer_invites WHERE expires < ?").run(clock());
    st("DELETE FROM customer_tokens WHERE expires < ?").run(clock());
    st("DELETE FROM customer_codes WHERE expires < ? AND sends_from < ?").run(clock(), clock() - 3600000);
    st("DELETE FROM customer_signups WHERE expires < ?").run(clock());
    st("DELETE FROM customer_accounts WHERE coalesce(last_login, created) < ?").run(new Date(clock() - UNUSED_MS).toISOString());   // 2 years unused
    for (const [k, v] of searches) if (clock() > v.reset) searches.delete(k);
  };
}

module.exports = { installCustomerApi, COOKIE };
