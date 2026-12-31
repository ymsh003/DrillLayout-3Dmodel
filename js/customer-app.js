/*
 * The customer app (LabCustomer): a shop's customer signs in with their own e-mail address and password and sees only
 * their own page (#me, js/customer-view.js): their details and their arsenal.
 *
 *   staff     お客様アプリ on the chosen customer (home): an invite code (7 days, once) to hand over; whether the customer
 *             is registered; unlink.
 *   customer  #c: sign in · register with the invite code (#join=CODE fills it in) → a mail to confirm the address
 *             (#verify=…) → sign in · forgot the password → a mailed link (#reset=…) → a new password.
 *
 * Accounts: js/auth.js localCustomers (this device; the trial edition, whose mails go to a trial mailbox on #c) or
 * server/customer-api.js (the service, which sends real mail). A customer and a staff member are never signed in on the
 * same page at once: one signing in signs the other out. A customer reaches nothing but their page (js/shell.js).
 */
(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const A = window.LabAuth, G = window.LabGate, ST = window.ProStore;
  const C = G && G.customers;
  if (!C) return;
  const SERVICE = C.kind === "service";
  const P = () => window.ProShop;
  const shell = () => window.LabShell;
  const toast = (m) => { const t = $("toast"); if (!t) return; t.textContent = m; t.classList.add("show"); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove("show"), 3200); };
  const jpDate = (iso) => { const d = new Date(iso); return isNaN(d) ? "" : `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日 ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; };

  // ================================================================ signed-in customer
  let me = null, shop = null, noRecord = false;   // me: { account, shops }; shop: the one shown
  const active = () => !!me;

  async function enter(m, code) {
    me = m;
    if (G.user()) G.signOutQuiet();
    await show(code);
    if (shell()) shell().go("me");
  }
  /** The customer's record of one shop into the page (only theirs; nothing of it is written to this device in the service). */
  async function show(code) {
    const ps = P(); noRecord = false;
    if (!me.shops.length) { shop = null; noRecord = true; if (SERVICE) ps.store.load(null); ps.selectCustomer(null); renderBar(); return; }
    shop = me.shops.find((s) => s.code === code) || me.shops[0];
    if (SERVICE) {
      const d = await C.data(shop.code);
      shop = d.shop;
      ps.store.load({ version: 4, customers: [d.customer], balls: d.balls, arsenal: d.arsenal, stock: [] });
      ps.selectCustomer(d.customer.id);
    } else {
      if (!ps.store.db.customers.some((c) => c.id === shop.customerId)) { noRecord = true; ps.selectCustomer(null); renderBar(); return; }
      ps.selectCustomer(shop.customerId);
    }
    renderBar();
  }
  function renderBar() {
    const many = me && me.shops.length > 1;
    $("meCShop").innerHTML = !me ? "" : many
      ? `<label>お店 <select id="meCShopSel">${me.shops.map((s) => `<option value="${esc(s.code)}"${shop && s.code === shop.code ? " selected" : ""}>${esc(s.name)}</option>`).join("")}</select></label>`
      : `<span>${esc(me.account.email)}</span>`;
  }
  async function signOut({ quiet = false } = {}) {
    if (!me) return;
    me = null; shop = null;
    await C.logout();
    const ps = P(); if (SERVICE) ps.store.load(null); ps.selectCustomer(null);
    mode = "login"; flash = quiet ? "" : "サインアウトしました";
    if (!quiet && shell()) shell().go("c");
  }
  $("meCOut").addEventListener("click", () => signOut());
  $("meCShop").addEventListener("change", async (e) => {
    if (e.target.id !== "meCShopSel") return;
    try { await show(e.target.value); window.CustomerView.render(); } catch (err) { toast(err.message); }
  });

  /** What the customer page shows when the record is not there (unlinked, or no shop yet), and the account section. */
  function emptyHtml() {
    return `<section class="me-sec me-card ca-none"><h2>お店の記録がありません</h2>
      <p class="me-sub">お店とのつながりが解除されたか、まだお店の記録とつながっていません。お店で招待コードを受け取ったら、下に入れてください。</p>
      ${linkForm()}</section>`;
  }
  const linkForm = () => `<form class="ca-link" id="caLinkF" novalidate><label>招待コード<input id="caLinkCode" class="ca-codein" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="12" placeholder="XXXX-XXXX"></label><button type="submit" class="btn">お店を追加</button><p class="ca-msg" id="caLinkMsg" role="alert"></p></form>`;
  function accountHtml() {
    if (!me) return "";
    return `<section class="me-sec me-card"><h2>アカウント</h2>
      <dl class="me-dl big"><dt>メール</dt><dd>${esc(me.account.email)}</dd><dt>お店</dt><dd>${me.shops.map((s) => esc(s.name)).join("、") || "—"}</dd></dl>
      ${SERVICE ? `<details class="ca-more"><summary>ほかのお店の招待コードを入れる</summary>${linkForm()}</details>` : ""}
      <p class="me-sub">パスワードを変えるときは、サインアウトして「パスワードを忘れたとき」から再設定できます。</p></section>`;
  }
  $("meBody").addEventListener("submit", async (e) => {
    if (e.target.id !== "caLinkF") return;
    e.preventDefault();
    const msg = $("caLinkMsg"); msg.textContent = "";
    try { const r = await C.link($("caLinkCode").value); me = SERVICE ? { ...me, shops: r.shops } : r; await show(); toast("お店とつながりました"); window.CustomerView.render(); }
    catch (err) { msg.textContent = err.message; }
  });

  // ================================================================ #c: sign-in, registration, confirmation, reset
  let mode = "login", flash = "", pre = { code: "", email: "", token: "" }, needVerify = "";
  const field = (id, label, attrs) => `<label>${label}<input id="${id}" ${attrs}></label>`;
  const msgP = (id) => `<p class="ca-msg" id="${id}" role="alert"></p>`;
  const agree = () => SERVICE
    ? `<div class="ca-agree"><input type="checkbox" id="caAgree"><label for="caAgree"><a href="legal/customer-terms.html" target="_blank" rel="noopener">お客様アプリ利用規約<span class="sr">（新しいタブで開きます）</span></a>と<a href="legal/privacy.html" target="_blank" rel="noopener">プライバシーポリシー<span class="sr">（新しいタブで開きます）</span></a>に同意します</label></div>`
    : `<div class="ca-agree"><input type="checkbox" id="caAgree"><label for="caAgree">この試用版では、登録した内容がこの端末にだけ保存され、メールは送られずに下の「試用メールボックス」に届くことを確認しました</label></div>`;

  const VIEWS = {
    login: () => ({ h: "お客様のサインイン", body: `
      <p class="ca-lead">お店で登録したメールアドレスとパスワードでサインインすると、あなたのボールとメジャーシートを見られます。</p>
      <form class="ca-card" id="caLoginF" novalidate>
        ${field("caEmail", "メールアドレス", `type="email" autocomplete="username" inputmode="email" autocapitalize="none" spellcheck="false" value="${esc(pre.email)}"`)}
        ${field("caPw", "パスワード", `type="password" autocomplete="current-password"`)}
        <button type="submit" class="ca-go">サインイン</button>
        ${msgP("caMsg")}
        ${needVerify ? `<button type="button" class="ca-sub" data-ca="resend">確認メールを送り直す</button>` : ""}
      </form>
      <p class="ca-links"><button type="button" class="linkish" data-ca="forgot">パスワードを忘れたとき</button><button type="button" class="linkish" data-ca="register">招待コードで登録する</button></p>` }),
    register: () => ({ h: "アプリに登録", body: `
      <p class="ca-lead">お店で受け取った招待コードを入れて、サインインに使うメールアドレスとパスワードを決めてください。登録後、確認のメールが届きます。</p>
      <form class="ca-card" id="caRegF" novalidate>
        ${field("caCode", "招待コード", `class="ca-codein" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="12" placeholder="XXXX-XXXX" value="${esc(pre.code)}"`)}
        ${field("caEmail", "メールアドレス", `type="email" autocomplete="email" inputmode="email" autocapitalize="none" spellcheck="false" value="${esc(pre.email)}"`)}
        ${field("caPw", `パスワード（${A.CUSTOMER.MIN_LEN} 文字以上）`, `type="password" autocomplete="new-password" minlength="${A.CUSTOMER.MIN_LEN}"`)}
        ${field("caPw2", "パスワード（確認）", `type="password" autocomplete="new-password" minlength="${A.CUSTOMER.MIN_LEN}"`)}
        ${agree()}
        <button type="submit" class="ca-go">登録する</button>
        ${msgP("caMsg")}
      </form>
      <p class="ca-links"><button type="button" class="linkish" data-ca="login">‹ サインインへ戻る</button></p>` }),
    sent: () => ({ h: "メールを確認してください", body: `
      <div class="ca-card">
        <p class="ca-ok"><b>${esc(pre.email)}</b> に確認のメールを送りました。</p>
        <p class="ca-lead">メールのリンクを開くと登録が終わり、サインインできるようになります（48 時間有効）。${SERVICE ? "届かないときは、迷惑メールのフォルダも確かめてください。" : "この試用版では、メールは下の「試用メールボックス」に届きます。"}</p>
        <button type="button" class="ca-sub" data-ca="resend">確認メールを送り直す</button>
        ${msgP("caMsg")}
      </div>
      <p class="ca-links"><button type="button" class="linkish" data-ca="login">‹ サインインへ</button></p>` }),
    forgot: () => ({ h: "パスワードの再設定", body: `
      <p class="ca-lead">登録したメールアドレスに、パスワードを再設定するためのリンクを送ります（1 時間有効）。</p>
      <form class="ca-card" id="caForgotF" novalidate>
        ${field("caEmail", "メールアドレス", `type="email" autocomplete="email" inputmode="email" autocapitalize="none" spellcheck="false" value="${esc(pre.email)}"`)}
        <button type="submit" class="ca-go">再設定のメールを送る</button>
        ${msgP("caMsg")}
      </form>
      <p class="ca-links"><button type="button" class="linkish" data-ca="login">‹ サインインへ戻る</button></p>` }),
    forgotSent: () => ({ h: "メールを確認してください", body: `
      <div class="ca-card"><p class="ca-ok">${esc(pre.email)} が登録されていれば、再設定のメールを送りました。</p>
      <p class="ca-lead">メールのリンクを開き、新しいパスワードを決めてください。${SERVICE ? "届かないときは、迷惑メールのフォルダも確かめてください。" : "この試用版では、メールは下の「試用メールボックス」に届きます。"}</p></div>
      <p class="ca-links"><button type="button" class="linkish" data-ca="login">‹ サインインへ</button></p>` }),
    reset: () => ({ h: "新しいパスワード", body: `
      <form class="ca-card" id="caResetF" novalidate>
        ${field("caPw", `新しいパスワード（${A.CUSTOMER.MIN_LEN} 文字以上）`, `type="password" autocomplete="new-password" minlength="${A.CUSTOMER.MIN_LEN}"`)}
        ${field("caPw2", "新しいパスワード（確認）", `type="password" autocomplete="new-password" minlength="${A.CUSTOMER.MIN_LEN}"`)}
        <button type="submit" class="ca-go">パスワードを変える</button>
        ${msgP("caMsg")}
      </form>
      <p class="ca-links"><button type="button" class="linkish" data-ca="login">‹ サインインへ</button></p>` }),
    busy: () => ({ h: "確認しています", body: `<div class="ca-card"><p class="ca-lead" role="status">少しお待ちください…</p></div>` })
  };
  function render() {
    if ($("wsCust").hidden) return;
    const v = VIEWS[mode]();
    $("caH").textContent = v.h;
    $("caShop").textContent = (G.shopName && G.shopName()) || "ボウリング ラボ";
    $("caBody").innerHTML = (flash ? `<p class="ca-ok ca-flash" role="status">${esc(flash)}</p>` : "") + v.body;
    renderMail();
  }
  function setMode(m, opt = {}) {
    mode = m; flash = opt.flash || ""; if (m !== "login") needVerify = "";
    if (document.body.dataset.ws !== "c" && shell()) shell().go("c"); else render();
    if (opt.focus !== false) requestAnimationFrame(() => { const f = $("caBody").querySelector("input:not([type=checkbox]):not([value]), input:not([type=checkbox])[value='']") || $("caBody").querySelector("input, button"); if (f) f.focus(); else $("caH").focus(); });
  }
  const say = (t) => { const m = $("caMsg"); if (m) m.textContent = t; };
  const busy = async (form, fn) => {
    const b = form && form.querySelector(".ca-go"); if (b) b.disabled = true; say("");
    try { await fn(); } catch (err) { say(err.message); } finally { if (b && b.isConnected) b.disabled = false; }
  };
  $("caBody").addEventListener("submit", (e) => {
    e.preventDefault();
    const f = e.target, v = (id) => ($(id) ? $(id).value : "");
    if (f.id === "caLoginF") busy(f, async () => {
      pre.email = v("caEmail");
      try { await C.login(v("caEmail"), v("caPw")); }
      catch (err) { if (/確認がまだ/.test(err.message)) { needVerify = pre.email; render(); say(err.message); return; } $("caPw").select(); throw err; }
      needVerify = ""; flash = "";
      const m = await C.me();
      await enter(m);
    });
    if (f.id === "caRegF") busy(f, async () => {
      pre.code = v("caCode"); pre.email = v("caEmail");
      if (!A.normCode(pre.code).match(/^.{4}-.{4}$/)) throw new Error("招待コード（8 文字）を入れてください");
      if (v("caPw") !== v("caPw2")) throw new Error("確認のパスワードが一致しません");
      if (!$("caAgree").checked) throw new Error(SERVICE ? "利用規約とプライバシーポリシーを確認し、同意してください" : "試用版についての確認にチェックを入れてください");
      const r = await C.register({ code: pre.code, email: pre.email, password: v("caPw"), agree: true });
      pre.email = r.email; pre.code = "";
      setMode("sent", { focus: false }); $("caH").focus();
      if (r.mailFailed) say("確認メールを送れませんでした。少し待ってから「確認メールを送り直す」を押してください");
    });
    if (f.id === "caForgotF") busy(f, async () => {
      pre.email = v("caEmail");
      if (!A.emailOk(A.normEmail(pre.email))) throw new Error("メールアドレスを正しく入れてください");
      await C.resetRequest(pre.email);
      setMode("forgotSent", { focus: false }); $("caH").focus();
    });
    if (f.id === "caResetF") busy(f, async () => {
      if (v("caPw") !== v("caPw2")) throw new Error("確認のパスワードが一致しません");
      const r = await C.reset(pre.token, v("caPw"));
      pre.token = ""; pre.email = r.email;
      setMode("login", { flash: "パスワードを変えました。新しいパスワードでサインインしてください" });
    });
  });
  $("caBody").addEventListener("click", async (e) => {
    const b = e.target.closest("[data-ca]"); if (!b) return;
    const k = b.dataset.ca;
    if (k === "resend") {
      b.disabled = true;
      try { await C.resend(needVerify || pre.email); say(""); toast("確認メールを送り直しました"); if (mode === "login") { pre.email = needVerify; setMode("sent", { focus: false }); } else renderMail(); }
      catch (err) { say(err.message); } finally { if (b.isConnected) b.disabled = false; }
      return;
    }
    setMode(k);
  });

  /** The trial edition's mailbox: what the service would mail, with the link as a button. */
  function renderMail() {
    const box = $("caMail");
    if (SERVICE) {
      box.hidden = !(C.devMail && C.devMail());
      if (!box.hidden) box.innerHTML = `<h2 id="caMailH">テスト環境のメール</h2><p class="me-sub">テスト環境では、メールを送らずに記録しています。<a href="/dev/mail" target="_blank" rel="noopener">送信メールの記録を開く<span class="sr">（新しいタブで開きます）</span></a></p>`;
      return;
    }
    const list = C.outbox();
    box.hidden = !list.length;
    if (!list.length) return;
    box.innerHTML = `<h2 id="caMailH">試用メールボックス</h2>
      <p class="me-sub">試用版のため、お客様に送るメールはここに届きます。本番のサービスでは、登録したアドレスに届きます。</p>
      ${list.slice(0, 5).map((m, i) => `<article class="ca-m${i ? "" : " new"}" aria-label="${esc(m.subject)}">
        <p class="ca-mh"><b>${esc(m.subject)}</b><span>宛先 ${esc(m.to)}・${esc(jpDate(m.at))}</span></p>
        <p>${esc(m.text)}</p>
        ${m.action ? `<button type="button" class="ca-sub" data-mail="${esc(m.action.kind)}=${esc(m.action.token)}">${m.action.kind === "verify" ? "メールアドレスを確認する" : "パスワードを再設定する"}</button>` : ""}
      </article>`).join("")}`;
  }
  $("caMail").addEventListener("click", (e) => { const b = e.target.closest("[data-mail]"); if (b) handle(b.dataset.mail); });

  /** #join=CODE, #verify=TOKEN, #reset=TOKEN (from a mail or an invite): true when it was one of them. */
  function handle(h) {
    const m = /^(join|verify|reset)=([A-Za-z0-9_-]{4,})$/.exec(String(h || ""));
    if (!m) return false;
    try { history.replaceState(null, "", "#c"); } catch (e) { /* ignore */ }   // the token does not stay in the address bar or history
    const [, kind, val] = m;
    if (kind === "join") {
      if (me) { C.link(val).then(async (r) => { me = SERVICE ? { ...me, shops: r.shops } : r; await show(); toast("お店とつながりました"); window.CustomerView.render(); }).catch((err) => toast(err.message)); return true; }
      pre.code = A.normCode(val); setMode("register");
      return true;
    }
    if (kind === "reset") { pre.token = val; if (me) signOut({ quiet: true }); setMode("reset"); return true; }
    setMode("busy", { focus: false });
    C.verify(val).then((r) => {
      pre.email = r.email;
      if (me) { toast("メールアドレスを確認しました"); shell().go("me"); return; }
      setMode("login", { flash: "メールアドレスを確認しました。サインインしてください" });
    }).catch((err) => { setMode("login", { flash: "" }); say(err.message); });
    return true;
  }

  // ================================================================ staff: お客様アプリ on a customer
  let dlgFor = null, lastCode = null;
  async function openApp(c) {
    dlgFor = c; lastCode = null; $("appMsg").textContent = "";
    const d = $("appDlg"); if (!d.open) d.showModal();
    $("appBody").innerHTML = `<p role="status">読み込んでいます…</p>`;
    try { drawApp(await C.appState(c.id)); } catch (err) { $("appBody").innerHTML = ""; $("appMsg").textContent = err.message; }
  }
  function drawApp(s) {
    const c = dlgFor, name = esc(ST.displayName(c) || "お客様");
    let h;
    if (s.linked) {
      h = `<p class="app-st ok">✓ ${name} 様はアプリに登録しています</p>
        <dl class="app-dl"><dt>メール</dt><dd>${esc(s.linked.email)}</dd><dt>確認</dt><dd>${s.linked.verified ? "確認済み" : "まだ（届いたメールのリンクを開いてもらってください）"}</dd>
        <dt>最後のサインイン</dt><dd>${esc(jpDate(s.linked.lastLogin) || "まだ")}</dd><dt>登録</dt><dd>${esc(jpDate(s.linked.since))}</dd></dl>
        <p class="app-note">お客様は、自分の情報とボール（スタッフのメモと仕入れ値を除く）を見られます。変えることはできません。</p>
        <button type="button" class="btn danger" data-app="unlink">アプリとのつながりを解除</button>`;
    } else if (lastCode) {
      h = `<p class="app-note">このコードを ${name} 様にお渡しください。お客様アプリの「招待コードで登録する」で入れると、${name} 様の記録とつながります。</p>
        <p class="app-code" aria-label="招待コード ${esc(lastCode.code.split("").join(" "))}">${esc(lastCode.code)}</p>
        <p class="app-note">有効期限 ${esc(jpDate(lastCode.expires))}・1 回だけ使えます。</p>
        ${lastCode.link ? `<p class="app-link"><input readonly id="appLink" aria-label="招待のリンク" value="${esc(lastCode.link)}"><button type="button" class="btn" data-app="copy">リンクをコピー</button></p>` : `<button type="button" class="btn primary" data-app="try">この端末でお客様の登録画面を開く（試用版）</button>`}
        <button type="button" class="btn" data-app="revoke">招待を取り消す</button>`;
    } else if (s.invite) {
      h = `<p class="app-st">招待中（有効期限 ${esc(jpDate(s.invite.expires))}）</p>
        <p class="app-note">コードは発行したときにだけ表示されます。お客様がなくした場合は、新しく発行してください（前のコードは使えなくなります）。</p>
        <button type="button" class="btn primary" data-app="invite">新しいコードを発行</button><button type="button" class="btn" data-app="revoke">招待を取り消す</button>`;
    } else {
      h = `<p class="app-note">${name} 様がスマートフォンなどで、ご自身のボールとメジャーシートを見られるようにします。招待コードを発行してお渡しすると、お客様がメールアドレスとパスワードを決めて登録します。</p>
        <button type="button" class="btn primary" data-app="invite">招待コードを発行</button>`;
    }
    $("appBody").innerHTML = `<p class="app-who">${name} 様</p>${h}`;
  }
  $("appBody").addEventListener("click", async (e) => {
    const b = e.target.closest("[data-app]"); if (!b || !dlgFor) return;
    const k = b.dataset.app, c = dlgFor, label = ST.displayName(c) || "";
    $("appMsg").textContent = "";
    try {
      if (k === "invite") { lastCode = await C.invite(c.id, label); drawApp(lastCode); }
      else if (k === "revoke" || k === "unlink") {
        if (k === "unlink" && !confirm(`${label} 様のアプリとのつながりを解除しますか？お客様はこのお店の記録を見られなくなります（記録は消えません）。`)) return;
        lastCode = null; drawApp(await C.unlink(c.id, label)); toast(k === "unlink" ? "つながりを解除しました" : "招待を取り消しました");
      } else if (k === "copy") {
        const t = $("appLink"); t.select();
        try { await navigator.clipboard.writeText(t.value); toast("リンクをコピーしました"); } catch (err) { document.execCommand("copy"); toast("リンクをコピーしました"); }
      } else if (k === "try") {
        const code = lastCode.code; $("appDlg").close();
        G.signOut(); pre.code = code; setMode("register");
      }
    } catch (err) { $("appMsg").textContent = err.message; }
  });
  $("appClose").addEventListener("click", () => $("appDlg").close());

  // ================================================================ start
  /** At page load: a customer still signed in on this device (this tab locally; the service's cookie). */
  async function boot() {
    const m = await C.me(); if (!m) return false;
    await enter(m);
    return true;
  }
  window.LabCustomer = { active, handle, render, boot, signOut, openApp, emptyHtml, accountHtml, shopName: () => (shop && shop.name) || "", noRecord: () => noRecord };
  if (!SERVICE) boot().catch((e) => console.error(e));
})();
