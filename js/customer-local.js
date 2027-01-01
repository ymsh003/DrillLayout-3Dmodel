/*
 * The customer app of the trial edition (LabCustomerLocal): the same interface and the same rules as the service's
 * customer API (server/customer-api.js, js/service.js createCustomers), kept in the exchange (js/exchange.js) instead of
 * on a server, and with the mails put in a trial mailbox on screen.
 *
 *   create({ exchange, staff, log, ... })   the interface the screens use (js/customer-app.js). On the shop's app, staff()
 *                                           is the signed-in staff member; on the customer app it is always null.
 *   attachShop({ exchange, store, ... })    the shop's app only: publishes the center's name and, for each customer in
 *                                           the app, what they may see (view.*); turns each registration note into a
 *                                           link at once: the one free record with the same address, or a new record
 *                                           (as the server does). The customer app never reads the shop's data itself.
 *
 * Sign-in: a 6-digit code to the address (10 minutes, 5 tries, 60 s between sends, 5 an hour); a new address gets a
 * ticket (30 minutes) to register. One center in the trial (this shop's app); its code is "local".
 *
 * No check by the center, as on the server: choosing the center links at once — to the record with the same address,
 * or to a new record made with the name given and a お客様番号. The customer app cannot write the shop's data, so in the
 * trial it leaves a note (req.*) and the shop's app makes the record as soon as it is open (at once when both are open);
 * the note, with the name on it, is then deleted. The staff may later join an older record (joinByNo). Kept small: an
 * account holds a hash of the address (SHA-256 here: the trial has no server secret), never the address, a name or a
 * phone; the trial mailbox keeps the last 5 mails (it stands for the customer's own inbox). The account can be deleted.
 */
(function (root, factory) {
  const api = factory(root);
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.LabCustomerLocal = api;
})(typeof self !== "undefined" ? self : this, function (root) {
  "use strict";
  const A = typeof module === "object" && module.exports ? require("./auth.js") : root.LabAuth;
  const SHOP = "local";
  const CODE_MS = 10 * 60000, RESEND_MS = 60000, TICKET_MS = 30 * 60000;
  const TERMS = "1.0";

  const txt = (v, n) => String(v ?? "").normalize("NFKC").replace(/[\u0000-\u001f]/g, "").trim().slice(0, n);
  const fail = (m) => { throw new Error(m); };
  const nameIn = (b) => ({ familyName: txt(b.familyName, 40), givenName: txt(b.givenName, 40), kanaFamily: txt(b.kanaFamily, 40), kanaGiven: txt(b.kanaGiven, 40) });
  /** The hash an account keeps in place of the address (the shop's app hashes its records' addresses the same way). */
  const emailKey = async (subtle, m) => "s1:" + hex(new Uint8Array(await subtle.digest("SHA-256", new TextEncoder().encode("lab/email:" + m))));
  const hex = (u8) => Array.from(u8, (b) => b.toString(16).padStart(2, "0")).join("");

  function create({ exchange: X, staff = () => null, log = () => {}, subtle, random, clock = () => Date.now(), device }) {
    const now = () => new Date(clock()).toISOString();
    const digest = async (t) => hex(new Uint8Array(await subtle.digest("SHA-256", new TextEncoder().encode(String(t)))));
    const token = () => hex(random(24));
    const email = (e) => { const x = A.normEmail(e); if (!A.emailOk(x)) fail("メールアドレスを正しく入れてください"); return x; };
    const shopRec = () => X.get(`shop.${SHOP}`);
    const shopName = () => (shopRec() && shopRec().name) || "このセンター";
    const accounts = () => X.list("acc.");
    const accByKey = (k) => accounts().find((a) => a.ekey === k) || null;
    const linkOf = (accId) => X.get(`lnk.${accId}.${SHOP}`);
    const linkByCustomer = (cid) => X.list("lnk.").find((l) => l.customerId === cid && l.shop === SHOP) || null;
    const reqOf = (accId) => X.get(`req.${accId}`);
    function mail(to, subject, text, code) {
      const at = clock();
      X.put({ id: `mail.${String(at).padStart(14, "0")}.${token().slice(0, 6)}`, at: now(), to, subject, text, code: code || "" });
      const all = X.list("mail."); for (const m of all.slice(0, Math.max(0, all.length - 5))) X.del(m.id);   // the mailbox keeps 5
    }
    /** The main center: linked at once when the shop's app is open (see the header) → "linked" | "pending". */
    function setMain(acc, who) {
      if (acc.main !== SHOP) X.put({ ...acc, main: SHOP });
      if (linkOf(acc.id)) { X.del(`req.${acc.id}`); return "linked"; }
      const n = nameIn(who || {});
      if (!n.familyName) fail("センターで呼んでもらうお名前を入れてください（ニックネームでもかまいません）");
      X.put({ id: `req.${acc.id}`, account: acc.id, shop: SHOP, created: now(), ekey: acc.ekey, ...n });
      return "pending";
    }
    function mainOf(acc) {
      if (acc.main !== SHOP) return null;
      const l = linkOf(acc.id), v = l && X.get(`view.${SHOP}.${l.customerId}`);
      return { code: SHOP, name: shopName(), state: l ? "linked" : reqOf(acc.id) ? "pending" : "unlinked", appNo: (v && v.customer && v.customer.appNo) || "" };
    }
    const meOf = (acc) => ({ account: { since: acc.created }, main: mainOf(acc), shops: linkOf(acc.id) ? [{ code: SHOP, name: shopName() }] : [], terms: { version: TERMS } });
    async function invite(code) {
      const inv = X.get(`inv.${await digest(A.normCode(code))}`);
      if (!inv || inv.expires < clock()) fail("招待コードが違うか、期限が切れています。お店で新しいコードを受け取ってください");
      return inv;
    }
    function link(accId, customerId, by, action = "お客様がアプリに登録") {
      if (linkOf(accId)) fail("このお店とはすでにつながっています");
      if (linkByCustomer(customerId)) fail("このお客様はすでに別のアカウントとつながっています。お店にお問い合わせください");
      X.put({ id: `lnk.${accId}.${SHOP}`, account: accId, shop: SHOP, customerId, created: now() });
      for (const i of X.list("inv.")) if (i.customerId === customerId) X.del(i.id);
      log(action, by);
    }
    // this device's customer session (the customer app): until sign-out, as an app stays signed in
    const SESS = "lab.csess.v2";
    let me = null;
    try { const s = JSON.parse(device.getItem(SESS) || "null"); if (s && X.get(s.id)) me = s; } catch (e) { /* ignore */ }
    const writeMe = () => { try { if (me) device.setItem(SESS, JSON.stringify(me)); else device.removeItem(SESS); } catch (e) { /* ignore */ } };
    const myAcc = () => { const a = me && X.get(me.id); if (!a) fail("サインインしてください"); return a; };
    const needStaff = () => { if (!staff()) fail("スタッフとしてサインインしてください"); };
    const stateOf = (customerId) => {
      const l = linkByCustomer(customerId), a = l && X.get(l.account);
      const inv = X.list("inv.").find((i) => i.customerId === customerId && i.expires > clock());
      return { linked: a ? { since: l.created, lastLogin: a.lastLogin || "" } : null, invite: inv ? { expires: new Date(inv.expires).toISOString() } : null };
    };

    return {
      kind: "local",
      exchange: X,
      // ---- staff
      async invite(customerId, label) {
        needStaff();
        if (linkByCustomer(customerId)) fail("このお客様はすでにアプリに登録しています");
        const code = A.inviteCode(random), expires = clock() + A.CUSTOMER.INVITE_MS;
        for (const i of X.list("inv.")) if (i.customerId === customerId) X.del(i.id);
        X.put({ id: `inv.${await digest(code)}`, shop: SHOP, customerId, expires, by: staff().name });
        log("お客様をアプリに招待", label || "");
        return { code, link: "", expires: new Date(expires).toISOString(), ...stateOf(customerId) };
      },
      async appState(customerId) { needStaff(); return stateOf(customerId); },
      async unlink(customerId, label) {
        needStaff();
        const l = linkByCustomer(customerId);
        for (const i of X.list("inv.")) if (i.customerId === customerId) X.del(i.id);
        if (l) X.del(l.id);
        log(l ? "お客様のアプリ連携を解除" : "アプリの招待を取り消し", label || "");
        return stateOf(customerId);
      },
      /** Optional: the app customer with this お客様番号 joined into an older record (the caller moves the shop's data, js/store.js mergeCustomer). */
      async moveLink(fromId, intoId, label) {
        needStaff();
        const l = linkByCustomer(fromId);
        if (!l) fail("このお客様番号のお客様は、アプリとつながっていません");
        if (linkByCustomer(intoId)) fail("この記録はすでに別のアプリのアカウントとつながっています");
        X.del(l.id); X.put({ ...l, customerId: intoId });
        log("お客様アプリの記録を以前の記録にまとめた", label || "");
        return stateOf(intoId);
      },
      // ---- customer
      termsVersion: () => TERMS,
      async shops(q) { const t = txt(q, 40).toLowerCase(), s = shopRec(); return s && t && (s.name.toLowerCase().includes(t) || SHOP === t) ? [{ code: SHOP, name: s.name }] : []; },
      async start(e) {
        const m = email(e), t = clock(), id = `code.${await digest(m)}`, row = X.get(id);
        if (row && t - row.sentAt < RESEND_MS) fail(`コードを送ったばかりです。${Math.ceil((RESEND_MS - (t - row.sentAt)) / 1000)} 秒後にもう一度お試しください`);
        const inHour = row && t - row.sendsFrom < 3600000;
        if (inHour && row.sends >= 5) fail("コードを何度も送ったため、1 時間ほど待ってからもう一度お試しください");
        const code = String((random(4).reduce((n, b) => n * 256 + b, 0)) % 1000000).padStart(6, "0");
        X.put({ id, h: await digest(code), expires: t + CODE_MS, tries: 0, sentAt: t, sends: inHour ? row.sends + 1 : 1, sendsFrom: inHour ? row.sendsFrom : t });
        mail(m, `【${shopName()}】サインインのコード ${code}`, "サインインのコードです。画面に入れてください（10 分有効・1 回だけ使えます）。お心当たりがない場合は、このメールを破棄してください。", code);
        return { ok: true, email: m };
      },
      async enter(e, c) {
        const m = A.normEmail(e), id = `code.${await digest(m)}`, row = X.get(id), code = String(c || "").replace(/\D/g, "");
        if (!row || !row.h || row.expires < clock()) fail("コードの期限が切れています。新しいコードを送ってください");
        if (code.length !== 6 || (await digest(code)) !== row.h) {
          if (row.tries + 1 >= 5) { X.put({ ...row, h: "", expires: 0 }); fail("コードを 5 回まちがえたため、このコードは使えなくなりました。新しいコードを送ってください"); }
          X.put({ ...row, tries: row.tries + 1 }); fail(`コードが違います（あと ${4 - row.tries} 回）`);
        }
        X.put({ ...row, h: "", expires: 0, sentAt: 0 });   // once used, the next code needs no wait (the hourly limit stays)
        const k = await emailKey(subtle, m), acc = accByKey(k);
        if (acc) { X.put({ ...acc, lastLogin: now() }); me = { id: acc.id }; writeMe(); return { state: "in" }; }
        const ticket = token();
        for (const t of X.list("tkt.")) if (t.ekey === k || t.expires < clock()) X.del(t.id);
        X.put({ id: `tkt.${await digest(ticket)}`, ekey: k, expires: clock() + TICKET_MS });
        return { state: "new", email: m, ticket };
      },
      async register({ ticket, code, agree, shop, ...who }) {
        if (agree !== true) fail("利用規約とプライバシーポリシーを確認し、同意してください");
        const inv = String(code || "").trim() ? await invite(code) : null;
        if (!inv && shop && shop !== SHOP) fail("センターが見つかりません。もう一度選んでください");
        if (!inv && shop && !nameIn(who).familyName) fail("センターで呼んでもらうお名前を入れてください（ニックネームでもかまいません）");
        const tid = `tkt.${await digest(String(ticket || ""))}`, t = X.get(tid);
        if (!t || t.expires < clock()) fail("登録の受付時間が過ぎました。もう一度メールアドレスからやり直してください");
        if (accByKey(t.ekey)) fail("このメールアドレスはすでに登録されています。サインインしてください");
        if (inv && linkByCustomer(inv.customerId)) fail("このお客様はすでに別のアカウントとつながっています。お店にお問い合わせください");
        X.del(tid);
        const acc = { id: `acc.${token().slice(0, 16)}`, ekey: t.ekey, created: now(), lastLogin: now(), termsVersion: TERMS, termsAt: now() };
        X.put(acc);
        const rec = () => X.get(acc.id);
        let result = "none";
        if (inv) { link(acc.id, inv.customerId, "お客様（アプリ）"); X.put({ ...rec(), main: SHOP }); result = "invite"; }
        else if (shop === SHOP) result = setMain(rec(), who);
        me = { id: acc.id }; writeMe();
        return { ...meOf(rec()), result };
      },
      async logout() { me = null; writeMe(); },
      async me() { const a = me && X.get(me.id); return a ? meOf(a) : null; },
      async setMain(code, who) { const a = myAcc(); if (code !== SHOP) fail("センターが見つかりません。もう一度選んでください"); const r = setMain(a, who); return { ...meOf(X.get(a.id)), result: r }; },
      /** Deletes the account with its link and request (the shop keeps its record). */
      async deleteAccount() {
        const a = myAcc();
        if (linkOf(a.id)) log("お客様がアプリのアカウントを削除", "");
        for (const x of [...X.list(`lnk.${a.id}.`), ...X.list(`req.${a.id}`)]) X.del(x.id);
        X.del(a.id); me = null; writeMe();
      },
      async link(code) {
        const a = myAcc(), inv = await invite(code);
        link(a.id, inv.customerId, "お客様（アプリ）");
        if (!a.main || a.main === SHOP) X.put({ ...X.get(a.id), main: SHOP });
        return meOf(X.get(a.id));
      },
      /** What the customer may see of their record: published by the shop's app (null until it has). */
      async data() {
        const a = myAcc(), l = linkOf(a.id);
        if (!l) fail("まだセンターの記録とつながっていません");
        return X.get(`view.${SHOP}.${l.customerId}`);
      },
      outbox: () => X.list("mail.").reverse(),
      clearOutbox() { for (const m of X.list("mail.")) X.del(m.id); }
    };
  }

  /**
   * The shop's app: keeps the exchange up to date from the shop's data (see the header). store: js/store.js;
   * onAuto(name): a registration was linked by its address (to tell the staff).
   */
  function attachShop({ exchange: X, store, shopName, log = () => {}, onAuto = () => {}, clock = () => Date.now(), subtle = globalThis.crypto && globalThis.crypto.subtle }) {
    const now = () => new Date(clock()).toISOString();
    const viewOf = (c) => {
      const arsenal = store.db.arsenal.filter((a) => a.customerId === c.id);
      const ids = new Set(arsenal.map((a) => a.ballId).filter(Boolean));
      return { shop: { code: SHOP, name: shopName() || "このセンター" }, customer: A.shareCustomer(c), arsenal: arsenal.map(A.shareItem), balls: store.db.balls.filter((b) => ids.has(b.id)) };
    };
    async function sync() {
      const name = shopName() || "このセンター";
      if (!X.get(`shop.${SHOP}`) || X.get(`shop.${SHOP}`).name !== name) X.put({ id: `shop.${SHOP}`, code: SHOP, name });
      // each registration: linked to the one free record with its address, or to a new record (as the server does)
      const taken = new Set(X.list("lnk.").filter((l) => l.shop === SHOP).map((l) => l.customerId));
      const waiting = X.list("req.").filter((x) => x.shop === SHOP);
      const keys = waiting.length ? await Promise.all(store.db.customers.map((c) => (c.email ? emailKey(subtle, A.normEmail(c.email)) : null))) : [];
      for (const r of waiting) {
        const a = X.get(r.account); if (!a || X.get(`lnk.${a.id}.${SHOP}`)) { X.del(r.id); continue; }
        const hits = store.db.customers.filter((c, i) => keys[i] && keys[i] === a.ekey);
        let cid, how;
        if (hits.length === 1 && !taken.has(hits[0].id)) { cid = hits[0].id; how = "メールアドレスが記録と一致したため自動でつないだ"; }
        else {   // a new record with the name given and a お客様番号 (what the customer can say at the counter)
          const used = new Set(store.db.customers.map((c) => c.appNo).filter(Boolean));
          let no; do { no = String(100000 + Math.floor(Math.random() * 900000)); } while (used.has(no));
          cid = store.addCustomer({ familyName: r.familyName, givenName: r.givenName, kanaFamily: r.kanaFamily, kanaGiven: r.kanaGiven, appNo: no }).id;
          how = "新しいお客様として作成";
        }
        const who = store.db.customers.find((c) => c.id === cid), n = `${who.familyName || ""} ${who.givenName || ""}`.trim();
        X.put({ id: `lnk.${a.id}.${SHOP}`, account: a.id, shop: SHOP, customerId: cid, created: now() });
        X.del(r.id); taken.add(cid);   // the note and the name on it go
        log(`お客様がアプリに登録（${how}）`, n);
        onAuto(n, how);
      }
      // what each customer in the app (or invited to it) may see; a view nobody needs goes
      const want = new Set([...taken, ...X.list("inv.").filter((i) => i.expires > clock()).map((i) => i.customerId)]);
      for (const cid of want) {
        const c = store.db.customers.find((x) => x.id === cid);
        const id = `view.${SHOP}.${cid}`;
        if (!c) { X.del(id); continue; }
        const v = { id, ...viewOf(c) }, old = X.get(id);
        if (!old || JSON.stringify({ ...old, at: 0 }) !== JSON.stringify({ ...v, at: 0 })) X.put({ ...v, at: now() });
      }
      for (const v of X.list(`view.${SHOP}.`)) if (!want.has(v.id.slice(`view.${SHOP}.`.length))) X.del(v.id);
    }
    let t = 0;
    const run = () => sync().catch((e) => console.error(e));
    const soon = () => { clearTimeout(t); t = setTimeout(run, 400); };
    store.onChange(soon); X.onChange(soon);
    run();
    return { sync };
  }

  return { create, attachShop, SHOP };
});
