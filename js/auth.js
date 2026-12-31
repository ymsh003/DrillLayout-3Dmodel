/*
 * Sign-in and roles of the lab app.
 *
 * Two roles. 管理者 (master) may do everything; スタッフ (general) does the daily work (customers, measure sheets,
 * drilling, trajectory) but not the actions in MASTER_ONLY. The first account on a device is the master; only a master
 * adds, removes or changes accounts, and the last master can be neither removed nor demoted.
 *
 * Accounts live on this device (localStorage `lab.auth.v1`). Passwords are stored only as PBKDF2-SHA-256 hashes
 * (210,000 iterations, 16-byte salt; OWASP Password Storage Cheat Sheet) and compared in constant time; five wrong tries
 * lock that account for 30 s. This separates the people who share one shop device. It does not protect against someone
 * who can open the browser's developer tools on that device: for that, accounts and data must live on a server that
 * checks the role itself (SPECIFICATION.md, "Sign-in and roles"). The permission names below are the ones such a
 * server would check.
 *
 * The session lives in sessionStorage (closed tab = signed out) and ends after 30 minutes without input.
 *
 * Admin page (#admin, its own sign-in path): the actions in ADMIN_PAGE work only in admin mode, which a master enters by
 * typing the password again (a re-authentication step as in GitHub's "sudo mode" and the OWASP Authentication Cheat
 * Sheet's "re-authenticate before sensitive operations"), even when already signed in. Admin mode ends after 10 minutes
 * without input on the admin page, on leaving it, and on sign-out. Deleting a customer or a ball is done where the
 * work is and needs only the master role.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.LabAuth = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const KEY = "lab.auth.v1", SKEY = "lab.session.v1";
  const ITER = 210000, MAX_TRIES = 5, LOCK_MS = 30000, IDLE_MS = 30 * 60 * 1000;
  const ROLES = { master: "管理者", general: "スタッフ" };
  /** What only a master may do. Everything else is open to any signed-in account. */
  const MASTER_ONLY = {
    "users.manage": "アカウントの追加・削除・権限の変更・パスワードの再設定",
    "shop.settings": "店舗の設定（店名・自動ロックの時間）",
    "customers.delete": "お客様の削除",
    "balls.delete": "この店で登録したボールの削除",
    "data.export": "全データの書き出し",
    "data.import": "データの読み込み・入れ替え",
    "log.view": "操作の記録を見る"
  };
  /** Of those, the ones done on the admin page: only in admin mode (password typed again within ELEV_MS). */
  const ADMIN_PAGE = { "users.manage": 1, "shop.settings": 1, "data.export": 1, "data.import": 1, "log.view": 1 };
  const ELEV_MS = 10 * 60 * 1000;
  const MIN_LEN = { master: 8, general: 4 };
  /**
   * Given to staff one account at a time on the admin page (a master always has them): what a driller does, and the
   * shop's stock. A customer (later, the customer app) never confirms a layout: only proposes one.
   */
  const GRANTABLE = {
    "layout.confirm": "ドリルレイアウトを確定する（ドリラー）",
    "stock.manage": "在庫の登録・削除と、仕入れ値・売価の変更"
  };
  const permsOf = (list) => (Array.isArray(list) ? [...new Set(list.filter((p) => GRANTABLE[p]))] : []);
  const can = (user, perm) => {
    if (!user || user.role === "customer") return false;
    if (user.role === "master") return true;
    if (GRANTABLE[perm]) return permsOf(user.perms).includes(perm);
    return !MASTER_ONLY[perm];
  };
  /** Why an account may not do this (for messages). */
  const denyText = (perm) => (GRANTABLE[perm] ? `この操作には「${GRANTABLE[perm]}」の権限が要ります（管理者ページで付けられます）` : "この操作は管理者だけができます");

  /**
   * The customer app: a customer's own account (e-mail address and password), linked to their record in a shop.
   * Customers see only their own details and arsenal, never confirm a layout, and change nothing in the shop's data.
   */
  const CUSTOMER = {
    MIN_LEN: 8,
    INVITE_MS: 7 * 24 * 3600 * 1000,   // an invite code works for 7 days, once
    VERIFY_MS: 48 * 3600 * 1000,       // the link that confirms the address
    RESET_MS: 3600 * 1000,             // the password-reset link
    ALPHABET: "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"   // no 0/O, 1/I: read aloud or typed from paper
  };
  const normEmail = (e) => String(e || "").normalize("NFKC").trim().toLowerCase();
  const emailOk = (e) => e.length <= 254 && /^[^\s@<>"',;:\\]+@[^\s@<>"',;:\\]+\.[^\s@<>"',;:\\]{2,}$/.test(e);
  /** An invite code like "K7QM-3XPA" from random bytes (rejection sampling keeps every letter equally likely). */
  function inviteCode(randomBytes) {
    const A = CUSTOMER.ALPHABET; let out = "";
    while (out.length < 8) for (const b of randomBytes(16)) { if (b < 256 - (256 % A.length) && out.length < 8) out += A[b % A.length]; }
    return out.slice(0, 4) + "-" + out.slice(4);
  }
  const normCode = (c) => String(c || "").normalize("NFKC").toUpperCase().replace(/[^A-Z0-9]/g, "").replace(/^(.{4})(.{4})$/, "$1-$2");
  /** What a customer sees of their own record: no staff notes. */
  function shareCustomer(c) {
    if (!c) return null;
    const { notes, ...rest } = c;
    return { ...rest, measures: (Array.isArray(c.measures) ? c.measures : []).map(({ notes: n, ...m }) => m) };
  }
  /** …and of each of their balls: no staff notes. */
  const shareItem = (a) => { const { notes, ...rest } = a; return rest; };

  const b64 = (u8) => { let s = ""; for (const x of u8) s += String.fromCharCode(x); return btoa(s); };
  const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  const uid = () => "u_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const now = () => new Date().toISOString();

  /** PBKDF2-SHA-256 → base64. `subtle` is WebCrypto's (browser) or node:crypto's webcrypto.subtle. */
  async function hashPassword(subtle, password, saltB64, iter = ITER) {
    const key = await subtle.importKey("raw", new TextEncoder().encode(String(password).normalize("NFKC")), "PBKDF2", false, ["deriveBits"]);
    const bits = await subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: unb64(saltB64), iterations: iter }, key, 256);
    return b64(new Uint8Array(bits));
  }
  function sameText(a, b) { if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; }

  /**
   * Accounts on this device. env: { storage (getItem/setItem), session (getItem/setItem/removeItem), subtle, random(n) → Uint8Array, clock() }.
   */
  function createLocal(env) {
    const clock = env.clock || (() => Date.now());
    const read = () => { try { return JSON.parse(env.storage.getItem(KEY) || "null"); } catch (e) { return null; } };
    let st = read() || { v: 1, shop: { name: "", idleMin: 30 }, users: [], log: [] };
    const save = () => env.storage.setItem(KEY, JSON.stringify(st));
    const pub = (u) => (u ? { id: u.id, name: u.name, role: u.role, perms: permsOf(u.perms), disabled: !!u.disabled, lastLogin: u.lastLogin || "", created: u.created } : null);
    const find = (id) => st.users.find((u) => u.id === id) || null;
    const masters = () => st.users.filter((u) => u.role === "master" && !u.disabled);
    const log = (by, action, detail = "") => { st.log.push({ at: now(), by: by ? by.name : "", action, detail }); if (st.log.length > 500) st.log = st.log.slice(-500); };
    let current = null, sess = null;   // sess: { id, at (last input), adm (admin mode: last input on the admin page) }
    const writeSess = () => { try { if (sess) env.session.setItem(SKEY, JSON.stringify(sess)); else env.session.removeItem(SKEY); } catch (e) { /* ignore */ } };
    const elevated = () => !!current && current.role === "master" && !!sess && !!sess.adm && clock() - sess.adm < ELEV_MS;
    const need = (actor, perm) => {
      if (!can(actor, perm)) throw new Error(denyText(perm));
      if (ADMIN_PAGE[perm] && !elevated()) throw new Error("管理者ページでパスワードを入れ直してください");
    };
    /** The password of u, with the lock after MAX_TRIES wrong tries. */
    async function verify(u, password) {
      if (u.lockUntil && clock() < u.lockUntil) throw new Error(`続けて間違えたため、${Math.ceil((u.lockUntil - clock()) / 1000)} 秒待ってください`);
      const h = await hashPassword(env.subtle, password, u.salt, u.iter || ITER);
      if (!sameText(h, u.hash)) {
        u.tries = (u.tries || 0) + 1;
        if (u.tries >= MAX_TRIES) { u.lockUntil = clock() + LOCK_MS; u.tries = 0; log(u, "サインインの失敗が続いたため一時ロック"); }
        save();
        throw new Error("パスワードが違います");
      }
      u.tries = 0; u.lockUntil = 0;
    }
    const checkPw = (pw, role) => { if (String(pw || "").length < MIN_LEN[role]) throw new Error(`パスワードは ${MIN_LEN[role]} 文字以上にしてください`); };
    const checkName = (name, selfId) => {
      const n = String(name || "").trim(); if (!n) throw new Error("名前を入れてください");
      if (st.users.some((u) => u.id !== selfId && u.name === n)) throw new Error("同じ名前のアカウントがあります");
      return n;
    };
    async function setPw(u, pw) { u.salt = b64(env.random(16)); u.iter = ITER; u.hash = await hashPassword(env.subtle, pw, u.salt, ITER); }
    function startSession(u, admin) {
      current = pub(u);
      u.lastLogin = now(); u.tries = 0; u.lockUntil = 0;
      sess = { id: u.id, at: clock(), ...(admin ? { adm: clock() } : {}) }; writeSess();
      log(u, admin ? "管理者ページからサインイン" : "サインイン"); save();
      return current;
    }
    return {
      kind: "local",
      get shop() { return { ...st.shop }; },
      needsSetup: () => st.users.length === 0,
      users: () => st.users.map(pub),
      current: () => current,
      /** First run only: the shop's first account, a master. */
      async setup({ shopName, name, password }) {
        if (st.users.length) throw new Error("すでに管理者が登録されています");
        const n = checkName(name); checkPw(password, "master");
        const u = { id: uid(), name: n, role: "master", created: now() };
        await setPw(u, password);
        st.shop.name = String(shopName || "").trim();
        st.users.push(u); log(u, "管理者を登録"); save();
        return startSession(u, true);   // the password was just set: admin mode for the first accounts
      },
      /** opt.admin: the admin page's sign-in — masters only, and it starts in admin mode. */
      async signIn(id, password, opt = {}) {
        const u = find(id); if (!u || u.disabled) throw new Error("このアカウントは使えません");
        if (opt.admin && u.role !== "master") throw new Error("管理者のアカウントではありません");
        await verify(u, password);
        if (current && current.id !== id) log(current, "サインアウト（別のアカウントに切り替え）");
        return startSession(u, !!opt.admin);
      },
      /** Admin mode for the signed-in master: the password typed again. */
      async elevate(password) {
        const u = current && find(current.id);
        if (!u || u.role !== "master") throw new Error("管理者のアカウントでサインインしてください");
        await verify(u, password);
        sess = { ...(sess || { id: u.id }), at: clock(), adm: clock() }; writeSess();
        log(u, "管理者ページに入る"); save();
      },
      elevated,
      /** Ms left in admin mode (0 when not in it). */
      elevatedLeft: () => (elevated() ? ELEV_MS - (clock() - sess.adm) : 0),
      /** Input on the admin page: admin mode runs on. */
      touchAdmin() { if (elevated()) { sess.adm = clock(); sess.at = clock(); writeSess(); } },
      leaveAdmin() { if (sess && sess.adm) { delete sess.adm; writeSess(); if (current) { log(current, "管理者ページを出る"); save(); } } },
      /** The session of this tab, if it has not timed out. */
      resume() {
        let s = null; try { s = JSON.parse(env.session.getItem(SKEY) || "null"); } catch (e) { /* ignore */ }
        const u = s && find(s.id);
        if (!u || u.disabled || clock() - s.at > (st.shop.idleMin || 30) * 60000) { sess = null; writeSess(); return null; }
        sess = s; current = pub(u); return current;
      },
      /** Input seen: the idle timer starts again. */
      touch() { if (!current || !sess) return; sess.at = clock(); writeSess(); },
      idleExpired(lastInput) { return !!current && clock() - lastInput > (st.shop.idleMin || 30) * 60000; },
      signOut() { if (current) { log(current, "サインアウト"); save(); } current = null; sess = null; writeSess(); },
      async addUser({ name, role, password, perms }) {
        need(current, "users.manage");
        if (!ROLES[role]) throw new Error("権限を選んでください");
        const n = checkName(name); checkPw(password, role);
        const u = { id: uid(), name: n, role, perms: permsOf(perms), created: now() };
        await setPw(u, password); st.users.push(u); log(current, "アカウントを追加", `${n}（${ROLES[role]}）`); save();
        return pub(u);
      },
      setRole(id, role) {
        need(current, "users.manage");
        const u = find(id); if (!u || !ROLES[role]) throw new Error("見つかりません");
        if (u.role === "master" && role !== "master" && masters().length <= 1) throw new Error("管理者が 1 人もいなくなるため変更できません");
        u.role = role; log(current, "権限を変更", `${u.name} → ${ROLES[role]}`); save();
        if (current && current.id === id) current = pub(u);
      },
      /** Staff permissions given one by one (GRANTABLE). */
      setPerms(id, perms) {
        need(current, "users.manage");
        const u = find(id); if (!u) throw new Error("見つかりません");
        u.perms = permsOf(perms);
        log(current, "権限を変更", `${u.name}：${u.perms.map((p) => GRANTABLE[p]).join("・") || "追加の権限なし"}`); save();
        if (current && current.id === id) current = pub(u);
      },
      setDisabled(id, off) {
        need(current, "users.manage");
        const u = find(id); if (!u) throw new Error("見つかりません");
        if (off && current.id === id) throw new Error("自分のアカウントは止められません");
        if (off && u.role === "master" && masters().length <= 1) throw new Error("管理者が 1 人もいなくなるため止められません");
        u.disabled = !!off; log(current, off ? "アカウントを停止" : "アカウントを再開", u.name); save();
      },
      removeUser(id) {
        need(current, "users.manage");
        const u = find(id); if (!u) throw new Error("見つかりません");
        if (current.id === id) throw new Error("自分のアカウントは削除できません");
        if (u.role === "master" && masters().length <= 1) throw new Error("管理者が 1 人もいなくなるため削除できません");
        st.users = st.users.filter((x) => x.id !== id); log(current, "アカウントを削除", u.name); save();
      },
      async resetPassword(id, password) {
        need(current, "users.manage");
        const u = find(id); if (!u) throw new Error("見つかりません");
        checkPw(password, u.role); await setPw(u, password); u.tries = 0; u.lockUntil = 0;
        log(current, "パスワードを再設定", u.name); save();
      },
      async changeOwnPassword(oldPw, newPw) {
        const u = current && find(current.id); if (!u) throw new Error("サインインしてください");
        try { await verify(u, oldPw); } catch (e) { throw new Error(/違います/.test(e.message) ? "今のパスワードが違います" : e.message); }
        checkPw(newPw, u.role); await setPw(u, newPw); log(u, "自分のパスワードを変更"); save();
      },
      setShop(patch) {
        need(current, "shop.settings");
        if (patch.name != null) st.shop.name = String(patch.name).trim();
        if (patch.idleMin != null) st.shop.idleMin = Math.max(5, Math.min(240, Math.round(+patch.idleMin || 30)));
        log(current, "店舗の設定を変更"); save();
      },
      record(action, detail) { if (current) { log(current, action, detail); save(); } },
      log() { need(current, "log.view"); return st.log.slice().reverse(); },
      customers: localCustomers()
    };

    /**
     * The customer app on this device (the trial edition): the same steps as the service (invite code → e-mail and
     * password → confirmation link → sign-in; reset by a mailed link), with the mails put in a trial mailbox on screen
     * instead of being sent. One shop. The customer's session lasts until the tab is closed.
     */
    function localCustomers() {
      const CSKEY = "lab.csess.v1";
      const cs = () => { const c = st.cust || (st.cust = { accounts: [], links: [], invites: [], tokens: [], outbox: [] }); if (!c.requests) c.requests = []; return c; };
      const SHOP = "local";   // the trial edition has one center: this device's shop
      const txt = (v, n) => String(v ?? "").normalize("NFKC").trim().slice(0, n);
      const profile = (b) => {
        const p = { familyName: txt(b.familyName, 40), givenName: txt(b.givenName, 40), kanaFamily: txt(b.kanaFamily, 40), kanaGiven: txt(b.kanaGiven, 40), phone: txt(b.phone, 20).replace(/[^\d+\-() ]/g, "") };
        if (!p.familyName || !p.givenName) fail("お名前（姓・名）を入れてください");
        return p;
      };
      const pick = (a) => ({ familyName: a.familyName || "", givenName: a.givenName || "", kanaFamily: a.kanaFamily || "", kanaGiven: a.kanaGiven || "", phone: a.phone || "" });
      const setMain = (acc) => {
        acc.main = SHOP;
        if (cs().links.some((l) => l.account === acc.id)) { cs().requests = cs().requests.filter((r) => r.account !== acc.id); return; }
        const r = cs().requests.find((x) => x.account === acc.id);
        if (r) { r.declinedAt = null; r.created = now(); } else cs().requests.push({ account: acc.id, created: now(), declinedAt: null });
      };
      const mainOf = (acc) => {
        if (acc.main !== SHOP) return null;
        const r = cs().requests.find((x) => x.account === acc.id);
        return { code: SHOP, name: shopName(), state: cs().links.some((l) => l.account === acc.id) ? "linked" : r && r.declinedAt ? "declined" : "waiting" };
      };
      const meOf = (acc) => ({ account: { email: acc.email }, profile: pick(acc), main: mainOf(acc), shops: cs().links.filter((l) => l.account === acc.id).map((l) => ({ code: SHOP, name: shopName(), customerId: l.customerId })) });
      const reqIn = (id) => { const r = cs().requests.find((x) => x.account === id && !x.declinedAt); const a = r && cs().accounts.find((x) => x.id === id); if (!a) fail("この登録の申し込みは見つかりません"); return a; };
      const enc = (u8) => b64(u8).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
      const digest = async (t) => b64(new Uint8Array(await env.subtle.digest("SHA-256", new TextEncoder().encode(String(t)))));
      const shopName = () => st.shop.name || "ボウリング ラボ";
      let me = null;
      try { const s = JSON.parse(env.session.getItem(CSKEY) || "null"); if (s && cs().accounts.some((a) => a.id === s.id)) me = s; } catch (e) { /* ignore */ }
      const writeMe = () => { try { if (me) env.session.setItem(CSKEY, JSON.stringify(me)); else env.session.removeItem(CSKEY); } catch (e) { /* ignore */ } };
      const fail = (m) => { throw new Error(m); };
      const email = (e) => { const x = normEmail(e); if (!emailOk(x)) fail("メールアドレスを正しく入れてください"); return x; };
      const pwOk = (pw) => { if (String(pw || "").length < CUSTOMER.MIN_LEN) fail(`パスワードは ${CUSTOMER.MIN_LEN} 文字以上にしてください`); };
      const mail = (to, subject, text, action) => { const o = cs().outbox; o.unshift({ at: now(), to, subject, text, action }); if (o.length > 30) o.length = 30; };
      async function invite(code) {
        const h = await digest(normCode(code)), inv = cs().invites.find((i) => i.h === h);
        if (!inv || inv.expires < clock()) fail("招待コードが違うか、期限が切れています。お店で新しいコードを受け取ってください");
        return inv;
      }
      async function mailToken(acc, kind) {
        const t = enc(env.random(32));
        cs().tokens = cs().tokens.filter((x) => !(x.account === acc.id && x.kind === kind));
        cs().tokens.push({ h: await digest(t), kind, account: acc.id, expires: clock() + (kind === "verify" ? CUSTOMER.VERIFY_MS : CUSTOMER.RESET_MS) });
        mail(acc.email, kind === "verify" ? `【${shopName()}】メールアドレスの確認` : `【${shopName()}】パスワードの再設定`,
          kind === "verify" ? "ご登録ありがとうございます。下のボタンを押すと、メールアドレスの確認が終わり、サインインできるようになります（48 時間有効）。" : "パスワードを再設定するには、下のボタンを押してください（1 時間有効）。お心当たりがない場合は、このメールを破棄してください。",
          { kind, token: t });
      }
      async function useToken(t, kind) {
        const h = await digest(t), row = cs().tokens.find((x) => x.h === h && x.kind === kind);
        if (!row || row.expires < clock()) fail(kind === "verify" ? "確認のリンクが違うか、期限が切れています。サインインの画面から確認メールを送り直してください" : "再設定のリンクが違うか、期限が切れています。もう一度お申し込みください");
        cs().tokens = cs().tokens.filter((x) => x !== row);
        return cs().accounts.find((a) => a.id === row.account);
      }
      const linkOf = (customerId) => cs().links.find((l) => l.customerId === customerId);
      const stateOf = (customerId) => {
        const l = linkOf(customerId), a = l && cs().accounts.find((x) => x.id === l.account);
        const inv = cs().invites.find((i) => i.customerId === customerId && i.expires > clock());
        return { linked: a ? { email: a.email, verified: !!a.verifiedAt, since: l.created, lastLogin: a.lastLogin || "" } : null, invite: inv ? { expires: new Date(inv.expires).toISOString() } : null };
      };
      const staff = () => { if (!current) fail("スタッフとしてサインインしてください"); };
      return {
        kind: "local",
        // ---- staff
        async invite(customerId, label) {
          staff();
          if (linkOf(customerId)) fail("このお客様はすでにアプリに登録しています");
          const code = inviteCode(env.random), expires = clock() + CUSTOMER.INVITE_MS;
          cs().invites = cs().invites.filter((i) => i.customerId !== customerId);
          cs().invites.push({ h: await digest(code), customerId, expires, by: current.name });
          log(current, "お客様をアプリに招待", label || ""); save();
          return { code, link: "", expires: new Date(expires).toISOString(), ...stateOf(customerId) };
        },
        async appState(customerId) { staff(); return stateOf(customerId); },
        async unlink(customerId, label) {
          staff();
          const had = !!linkOf(customerId);
          cs().invites = cs().invites.filter((i) => i.customerId !== customerId);
          cs().links = cs().links.filter((l) => l.customerId !== customerId);
          if (me && !cs().links.some((l) => l.account === me.id)) { me = null; writeMe(); }
          log(current, had ? "お客様のアプリ連携を解除" : "アプリの招待を取り消し", label || ""); save();
          return stateOf(customerId);
        },
        /** Registrations that chose this center and wait (confirmed addresses only). */
        async requests() {
          staff();
          return {
            requests: cs().requests.filter((r) => !r.declinedAt).map((r) => ({ r, a: cs().accounts.find((x) => x.id === r.account) }))
              .filter((x) => x.a && x.a.verifiedAt).map(({ r, a }) => ({ id: a.id, email: a.email, ...pick(a), asked: r.created })),
            linked: cs().links.map((l) => l.customerId)
          };
        },
        /** Link a waiting registration to a record of this shop (made by the caller when it is a new customer). */
        async approve(id, { customerId }, label) {
          staff();
          const a = reqIn(id);
          if (!customerId) fail("お客様の記録を選んでください");
          if (linkOf(customerId)) fail("このお客様はすでに別のアカウントとつながっています");
          cs().links.push({ account: a.id, customerId, created: now() });
          cs().requests = cs().requests.filter((r) => r.account !== a.id);
          log(current, "アプリの登録をお客様の記録とつなぐ", label || `${a.familyName} ${a.givenName}`); save();
          return { customerId };
        },
        async decline(id) {
          staff();
          const a = reqIn(id);
          cs().requests.find((r) => r.account === a.id).declinedAt = now();
          log(current, "アプリの登録を断る", `${a.familyName} ${a.givenName}`); save();
          return { ok: true };
        },
        // ---- customer
        termsVersion: () => "1.0",
        async shops(q) { const t = txt(q, 40).toLowerCase(); return t && (shopName().toLowerCase().includes(t) || SHOP === t) ? [{ code: SHOP, name: shopName() }] : []; },
        async register({ code, email: e, password, agree, shop, ...rest }) {
          const mailAddr = email(e); pwOk(password);
          const p = profile(rest);
          const inv = String(code || "").trim() ? await invite(code) : null;
          if (!inv && shop && shop !== SHOP) fail("センターが見つかりません。もう一度選んでください");
          if (agree !== true) fail("利用規約とプライバシーポリシーを確認し、同意してください");
          if (cs().accounts.some((a) => a.email === mailAddr)) fail("このメールアドレスはすでに登録されています。サインインしてください（パスワードを忘れたときは再設定できます）");
          if (inv && linkOf(inv.customerId)) fail("このお客様はすでに別のアカウントとつながっています。お店にお問い合わせください");
          const acc = { id: "ca_" + uid().slice(2), email: mailAddr, created: now(), termsVersion: "1.0", termsAt: now(), ...p };
          await setPw(acc, password);
          cs().accounts.push(acc);
          if (inv) { cs().links.push({ account: acc.id, customerId: inv.customerId, created: now() }); cs().invites = cs().invites.filter((i) => i.customerId !== inv.customerId); }
          if (inv || shop === SHOP) setMain(acc);
          log(null, "お客様がアプリに登録", mailAddr);
          await mailToken(acc, "verify"); save();
          return { ok: true, email: mailAddr };
        },
        async verify(token) { const a = await useToken(token, "verify"); if (!a.verifiedAt) a.verifiedAt = now(); save(); return { ok: true, email: a.email }; },
        async resend(e) { const a = cs().accounts.find((x) => x.email === normEmail(e)); if (a && !a.verifiedAt) { await mailToken(a, "verify"); save(); } return { ok: true }; },
        async login(e, password) {
          const a = cs().accounts.find((x) => x.email === normEmail(e));
          if (!a) { await hashPassword(env.subtle, "x", "AAAAAAAAAAAAAAAAAAAAAA==", ITER); fail("メールアドレスかパスワードが違います"); }
          try { await verify(a, password); } catch (err) { fail(/違います/.test(err.message) ? "メールアドレスかパスワードが違います" : err.message); }
          if (!a.verifiedAt) fail("メールアドレスの確認がまだです。届いたメールのリンクを開いてください");
          a.lastLogin = now(); save();
          me = { id: a.id, email: a.email }; writeMe();
          return { ok: true };
        },
        async resetRequest(e) { const a = cs().accounts.find((x) => x.email === normEmail(e)); if (a) { await mailToken(a, "reset"); save(); } return { ok: true }; },
        async reset(token, password) {
          pwOk(password);
          const a = await useToken(token, "reset");
          await setPw(a, password); a.tries = 0; a.lockUntil = 0; if (!a.verifiedAt) a.verifiedAt = now(); save();
          if (me && me.id === a.id) { me = null; writeMe(); }
          return { ok: true, email: a.email };
        },
        async logout() { me = null; writeMe(); },
        /** The signed-in customer, or null: { account: { email }, shops: [{ code, name, customerId }] }. */
        async me() {
          const a = me && cs().accounts.find((x) => x.id === me.id);
          return a ? meOf(a) : null;
        },
        async setMain(code) {
          const a = me && cs().accounts.find((x) => x.id === me.id); if (!a) fail("サインインしてください");
          if (code !== SHOP) fail("センターが見つかりません。もう一度選んでください");
          setMain(a); save(); return meOf(a);
        },
        async updateProfile(b) {
          const a = me && cs().accounts.find((x) => x.id === me.id); if (!a) fail("サインインしてください");
          Object.assign(a, profile(b)); save(); return meOf(a);
        },
        async link(code) {
          const a = me && cs().accounts.find((x) => x.id === me.id); if (!a) fail("サインインしてください");
          const inv = await invite(code);
          if (cs().links.some((l) => l.account === me.id)) fail("このお店とはすでにつながっています");
          if (linkOf(inv.customerId)) fail("このお客様はすでに別のアカウントとつながっています。お店にお問い合わせください");
          cs().links.push({ account: me.id, customerId: inv.customerId, created: now() });
          cs().invites = cs().invites.filter((i) => i.customerId !== inv.customerId);
          setMain(a); save();
          return meOf(a);
        },
        /** The trial mailbox: what would have been mailed, newest first. */
        outbox: () => cs().outbox.slice(),
        clearOutbox() { cs().outbox = []; save(); }
      };
    }
  }

  return { CUSTOMER, normEmail, emailOk, inviteCode, normCode, shareCustomer, shareItem, KEY, SKEY, ITER, ROLES, MASTER_ONLY, GRANTABLE, ADMIN_PAGE, ELEV_MS, MIN_LEN, IDLE_MS, can, permsOf, denyText, hashPassword, createLocal };
});
