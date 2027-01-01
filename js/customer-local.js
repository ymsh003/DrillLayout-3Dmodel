/*
 * The customer app of the trial edition (LabCustomerLocal): the same interface and the same rules as the service's
 * customer API (server/customer-api.js, js/service.js createCustomers), kept in the exchange (js/exchange.js) instead of
 * on a server, and with the mails put in a trial mailbox on screen.
 *
 *   create({ exchange, staff, log, ... })   the interface the screens use (js/customer-app.js). On the shop's app, staff()
 *                                           is the signed-in staff member; on the customer app it is always null.
 *   attachShop({ exchange, store, ... })    the shop's app only: publishes the center's name and, for each customer in
 *                                           the app, what they may see (view.*); links a waiting registration whose
 *                                           address is on exactly one free record (as the server does at once). The
 *                                           customer app never reads the shop's data itself.
 *
 * Sign-in: a 6-digit code to the address (10 minutes, 5 tries, 60 s between sends, 5 an hour); a new address gets a
 * ticket (30 minutes) to register. One center in the trial (this shop's app); its code is "local".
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
  function profile(b) {
    const p = { familyName: txt(b.familyName, 40), givenName: txt(b.givenName, 40), kanaFamily: txt(b.kanaFamily, 40), kanaGiven: txt(b.kanaGiven, 40), phone: txt(b.phone, 20).replace(/[^\d+\-() ]/g, "") };
    if (!p.familyName || !p.givenName) fail("お名前（姓・名）を入れてください");
    return p;
  }
  const pick = (a) => ({ familyName: a.familyName || "", givenName: a.givenName || "", kanaFamily: a.kanaFamily || "", kanaGiven: a.kanaGiven || "", phone: a.phone || "" });
  const hex = (u8) => Array.from(u8, (b) => b.toString(16).padStart(2, "0")).join("");

  function create({ exchange: X, staff = () => null, log = () => {}, subtle, random, clock = () => Date.now(), device }) {
    const now = () => new Date(clock()).toISOString();
    const digest = async (t) => hex(new Uint8Array(await subtle.digest("SHA-256", new TextEncoder().encode(String(t)))));
    const token = () => hex(random(24));
    const email = (e) => { const x = A.normEmail(e); if (!A.emailOk(x)) fail("メールアドレスを正しく入れてください"); return x; };
    const shopRec = () => X.get(`shop.${SHOP}`);
    const shopName = () => (shopRec() && shopRec().name) || "このセンター";
    const accounts = () => X.list("acc.");
    const accByEmail = (m) => accounts().find((a) => a.email === m) || null;
    const linkOf = (accId) => X.get(`lnk.${accId}.${SHOP}`);
    const linkByCustomer = (cid) => X.list("lnk.").find((l) => l.customerId === cid && l.shop === SHOP) || null;
    const reqOf = (accId) => X.get(`req.${accId}`);
    function mail(to, subject, text, code) {
      const at = clock();
      X.put({ id: `mail.${String(at).padStart(14, "0")}.${token().slice(0, 6)}`, at: now(), to, subject, text, code: code || "" });
      const all = X.list("mail."); for (const m of all.slice(0, Math.max(0, all.length - 20))) X.del(m.id);   // the mailbox keeps 20
    }
    function receptionNo() {
      const used = new Set(X.list("req.").map((r) => r.no));
      for (;;) { const n = String(1000 + (random(2)[0] * 256 + random(2)[1]) % 9000); if (!used.has(n)) return n; }
    }
    /** The main center; linked → nothing to ask; otherwise a request with a 受付番号 (the shop's app may link it at once). */
    function setMain(acc) {
      X.put({ ...acc, main: SHOP });
      if (linkOf(acc.id)) { X.del(`req.${acc.id}`); return "linked"; }
      const r = reqOf(acc.id);
      X.put({ id: `req.${acc.id}`, account: acc.id, shop: SHOP, created: now(), declinedAt: null, no: r ? r.no : receptionNo() });
      return "waiting";
    }
    function mainOf(acc) {
      if (acc.main !== SHOP) return null;
      const linked = !!linkOf(acc.id), r = reqOf(acc.id);
      return { code: SHOP, name: shopName(), state: linked ? "linked" : r && r.declinedAt ? "declined" : "waiting", no: !linked && r ? r.no : "" };
    }
    const meOf = (acc) => ({ account: { email: acc.email }, profile: pick(acc), main: mainOf(acc), shops: linkOf(acc.id) ? [{ code: SHOP, name: shopName() }] : [], terms: { version: TERMS } });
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
      return { linked: a ? { email: a.email, since: l.created, lastLogin: a.lastLogin || "" } : null, invite: inv ? { expires: new Date(inv.expires).toISOString() } : null };
    };
    const reqIn = (id) => { const r = reqOf(id), a = r && !r.declinedAt && X.get(id); if (!a) fail("この登録の申し込みは見つかりません（ほかの端末で対応済みかもしれません）"); return a; };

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
      async requests() {
        needStaff();
        return {
          requests: X.list("req.").filter((r) => r.shop === SHOP && !r.declinedAt).map((r) => ({ r, a: X.get(r.account) })).filter((x) => x.a)
            .sort((x, y) => (x.r.created < y.r.created ? -1 : 1)).map(({ r, a }) => ({ id: a.id, email: a.email, ...pick(a), asked: r.created, no: r.no })),
          linked: X.list("lnk.").filter((l) => l.shop === SHOP).map((l) => l.customerId)
        };
      },
      /** Link a waiting registration to a record (the caller makes the record first when it is a new customer). */
      async approve(id, { customerId }, label) {
        needStaff();
        const a = reqIn(id);
        if (!customerId) fail("お客様の記録を選んでください");
        link(a.id, customerId, label || `${a.familyName} ${a.givenName}`, "アプリの登録をお客様の記録とつなぐ");
        X.del(`req.${a.id}`);
        return { customerId };
      },
      async decline(id) {
        needStaff();
        const a = reqIn(id);
        X.put({ ...reqOf(a.id), declinedAt: now() });
        log("アプリの登録を断る", `${a.familyName} ${a.givenName}`);
        return { ok: true };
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
        X.put({ id, email: m, h: await digest(code), expires: t + CODE_MS, tries: 0, sentAt: t, sends: inHour ? row.sends + 1 : 1, sendsFrom: inHour ? row.sendsFrom : t });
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
        const acc = accByEmail(m);
        if (acc) { X.put({ ...acc, lastLogin: now() }); me = { id: acc.id }; writeMe(); return { state: "in" }; }
        const ticket = token();
        for (const t of X.list("tkt.")) if (t.email === m || t.expires < clock()) X.del(t.id);
        X.put({ id: `tkt.${await digest(ticket)}`, email: m, expires: clock() + TICKET_MS });
        return { state: "new", email: m, ticket };
      },
      async register({ ticket, code, agree, shop, ...rest }) {
        const p = profile(rest);
        if (agree !== true) fail("利用規約とプライバシーポリシーを確認し、同意してください");
        const inv = String(code || "").trim() ? await invite(code) : null;
        if (!inv && shop && shop !== SHOP) fail("センターが見つかりません。もう一度選んでください");
        const tid = `tkt.${await digest(String(ticket || ""))}`, t = X.get(tid);
        if (!t || t.expires < clock()) fail("登録の受付時間が過ぎました。もう一度メールアドレスからやり直してください");
        if (accByEmail(t.email)) fail("このメールアドレスはすでに登録されています。サインインしてください");
        if (inv && linkByCustomer(inv.customerId)) fail("このお客様はすでに別のアカウントとつながっています。お店にお問い合わせください");
        X.del(tid);
        const acc = { id: `acc.${token().slice(0, 16)}`, email: t.email, created: now(), lastLogin: now(), termsVersion: TERMS, termsAt: now(), ...p };
        X.put(acc);
        const rec = () => X.get(acc.id);
        let result = "none";
        if (inv) { link(acc.id, inv.customerId, acc.email); setMain(rec()); result = "invite"; }
        else if (shop === SHOP) result = setMain(rec());
        me = { id: acc.id }; writeMe();
        return { ...meOf(rec()), result };
      },
      async logout() { me = null; writeMe(); },
      async me() { const a = me && X.get(me.id); return a ? meOf(a) : null; },
      async setMain(code) { const a = myAcc(); if (code !== SHOP) fail("センターが見つかりません。もう一度選んでください"); const r = setMain(a); return { ...meOf(X.get(a.id)), result: r }; },
      async updateProfile(b) { const a = myAcc(); X.put({ ...a, ...profile(b) }); return meOf(X.get(a.id)); },
      async link(code) {
        const a = myAcc(), inv = await invite(code);
        link(a.id, inv.customerId, a.email);
        if (!a.main || a.main === SHOP) setMain(X.get(a.id));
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
  function attachShop({ exchange: X, store, shopName, log = () => {}, onAuto = () => {}, clock = () => Date.now() }) {
    const now = () => new Date(clock()).toISOString();
    const viewOf = (c) => {
      const arsenal = store.db.arsenal.filter((a) => a.customerId === c.id);
      const ids = new Set(arsenal.map((a) => a.ballId).filter(Boolean));
      return { shop: { code: SHOP, name: shopName() || "このセンター" }, customer: A.shareCustomer(c), arsenal: arsenal.map(A.shareItem), balls: store.db.balls.filter((b) => ids.has(b.id)) };
    };
    function sync() {
      const name = shopName() || "このセンター";
      if (!X.get(`shop.${SHOP}`) || X.get(`shop.${SHOP}`).name !== name) X.put({ id: `shop.${SHOP}`, code: SHOP, name });
      // a waiting registration whose address is on exactly one record not yet in the app: linked (as the server does)
      const taken = new Set(X.list("lnk.").filter((l) => l.shop === SHOP).map((l) => l.customerId));
      for (const r of X.list("req.").filter((x) => x.shop === SHOP && !x.declinedAt)) {
        const a = X.get(r.account); if (!a || X.get(`lnk.${a.id}.${SHOP}`)) continue;
        const hits = store.db.customers.filter((c) => c.email && A.normEmail(c.email) === a.email);
        if (hits.length !== 1 || taken.has(hits[0].id)) continue;
        X.put({ id: `lnk.${a.id}.${SHOP}`, account: a.id, shop: SHOP, customerId: hits[0].id, created: now() });
        X.del(r.id); taken.add(hits[0].id);
        log("お客様がアプリに登録（メールアドレスが記録と一致したため自動でつないだ）", `${a.familyName} ${a.givenName}`);
        onAuto(`${a.familyName} ${a.givenName}`);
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
    const soon = () => { clearTimeout(t); t = setTimeout(sync, 400); };
    store.onChange(soon); X.onChange(soon);
    sync();
    return { sync };
  }

  return { create, attachShop, SHOP };
});
