/*
 * The customer app (LabCustomer): a shop's customer signs in with their own e-mail address and password and sees only
 * their own page (#me, js/customer-view.js): their details and their arsenal.
 *
 *   customer  #c: sign in · register by themself (name, e-mail, password, their main center; an invite code is optional
 *             and links at once — #join=CODE fills it in) → a mail to confirm the address (#verify=…) → sign in · forgot
 *             the password → a mailed link (#reset=…) → a new password. Until the center links their record the page
 *             says it is waiting (or declined, with the name to fix and ask again).
 *   staff     home: アプリからの登録 — each registration that chose this center, with the shop's records that look like
 *             the same person: link one, make a new customer from it, or decline. お客様アプリ on the chosen customer:
 *             an invite code (7 days, once), whether the customer is registered, unlink.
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
    if (window.CustomerView) window.CustomerView.show("arsenal");   // each customer starts on their arsenal
    if (shell()) shell().go("me");
  }
  /** The customer's record of one shop into the page (only theirs; nothing of it is written to this device in the service). */
  async function show(code) {
    const ps = P(); noRecord = false;
    if (!me.shops.length) { shop = null; noRecord = true; if (SERVICE) ps.store.load(null); ps.selectCustomer(null); renderBar(); return; }
    shop = me.shops.find((s) => s.code === code) || me.shops.find((s) => me.main && s.code === me.main.code) || me.shops[0];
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
  const STATE = { linked: "つながっています", waiting: "センターの確認待ち", declined: "確認できませんでした" };
  const fullName = (p) => `${p.familyName || ""} ${p.givenName || ""}`.trim();
  const fullKana = (p) => `${p.kanaFamily || ""} ${p.kanaGiven || ""}`.trim();
  function emptyHtml() {
    const m = me && me.main, p = (me && me.profile) || {};
    const who = `<dl class="me-dl big"><dt>お名前</dt><dd>${esc(fullName(p))}${fullKana(p) ? `<small>${esc(fullKana(p))}</small>` : ""}</dd>${p.phone ? `<dt>電話</dt><dd>${esc(p.phone)}</dd>` : ""}<dt>メール</dt><dd>${esc(me.account.email)}</dd></dl>`;
    if (!m) return `<section class="me-sec me-card"><h2>メインセンターを選んでください</h2>
      <p class="me-sub">よく行くボウリングセンター（プロショップ）を選ぶと、センターがお客様の記録を確かめて、ボールとメジャーシートがここに出るようになります。</p>
      ${centerPick("caMainPick")}${shareNote()}<button type="button" class="ca-go ca-inline" data-cm="main">このセンターをメインにする</button><p class="ca-msg" id="caMainMsg" role="alert"></p></section>
      <details class="me-sec ca-more"><summary>招待コードをお持ちの方</summary>${linkForm()}</details>`;
    if (m.state === "declined") return `<section class="me-sec me-card ca-wait no"><h2>${esc(m.name)} で記録を確認できませんでした</h2>
      <p class="me-sub">登録したお名前・ふりがな・電話番号に誤りがないか確かめて、直してからもう一度申し込んでください。わからないときは、センターにお問い合わせください。</p>
      ${profileForm(p, "直してもう一度申し込む")}</section>
      <details class="me-sec ca-more"><summary>メインセンターを変える</summary>${centerPick("caMainPick")}<button type="button" class="ca-sub" data-cm="main">このセンターをメインにする</button><p class="ca-msg" id="caMainMsg" role="alert"></p></details>`;
    return `<section class="me-sec me-card ca-wait"><span class="ca-badge">確認待ち</span><h2>${esc(m.name)} がお客様の記録を確かめています</h2>
      <p class="me-sub">センターがお客様の記録とつなぐと、ボールとメジャーシートがここに出ます。来店のときにスタッフにお声がけいただくと、早く進みます。</p>
      ${who}</section>
      <details class="me-sec ca-more"><summary>登録したお名前を直す</summary>${profileForm(p, "保存する")}</details>
      <details class="me-sec ca-more"><summary>メインセンターを変える</summary>${centerPick("caMainPick")}<button type="button" class="ca-sub" data-cm="main">このセンターをメインにする</button><p class="ca-msg" id="caMainMsg" role="alert"></p></details>
      <details class="me-sec ca-more"><summary>招待コードをお持ちの方</summary>${linkForm()}</details>`;
  }
  const linkForm = () => `<form class="ca-link" id="caLinkF" novalidate><label>招待コード<input id="caLinkCode" class="ca-codein" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="12" placeholder="XXXX-XXXX"></label><button type="submit" class="btn">コードを使う</button><p class="ca-msg" id="caLinkMsg" role="alert"></p></form>`;
  /** Name fields (registration and fixing it later). */
  const nameFields = (p) => { p = p || {}; return `<div class="ca-row">${field("caFam", "姓", `autocomplete="family-name" value="${esc(p.familyName || "")}"`)}${field("caGiv", "名", `autocomplete="given-name" value="${esc(p.givenName || "")}"`)}</div>
    <div class="ca-row">${field("caKFam", "せい（ふりがな）", `autocomplete="off" value="${esc(p.kanaFamily || "")}"`)}${field("caKGiv", "めい（ふりがな）", `autocomplete="off" value="${esc(p.kanaGiven || "")}"`)}</div>
    ${field("caTel", "電話番号（任意・記録を探す手がかりになります）", `type="tel" autocomplete="tel" inputmode="tel" value="${esc(p.phone || "")}"`)}`; };
  const profileForm = (p, label) => `<form class="ca-prof" id="caProfF" novalidate>${nameFields(p)}<button type="submit" class="ca-sub">${label}</button><p class="ca-msg" id="caProfMsg" role="alert"></p></form>`;
  const readName = () => ({ familyName: $("caFam").value, givenName: $("caGiv").value, kanaFamily: $("caKFam").value, kanaGiven: $("caKGiv").value, phone: $("caTel").value });
  /** Choosing a center: this device's shop in the trial; a search by name or ID in the service. */
  function centerPick(id) {
    if (!SERVICE) { const n = (G.shopName && G.shopName()) || "このセンター"; return `<fieldset class="ca-pick" id="${id}"><legend>メインセンター</legend><div class="ca-res"><label class="ca-opt"><input type="radio" name="${id}" value="local" checked><span>${esc(n)}</span></label></div></fieldset>`; }
    return `<fieldset class="ca-pick" id="${id}"><legend>メインセンター</legend>
      <label class="ca-q">センター名か店舗 ID で探す<input type="search" data-shopq="${id}" autocomplete="off" placeholder="例：〇〇ボウル"></label>
      <div class="ca-res" role="status" aria-live="polite"></div></fieldset>`;
  }
  const picked = (id) => { const r = document.querySelector(`input[name="${id}"]:checked`); return r ? r.value : ""; };
  const shareNote = () => `<p class="ca-share">メインセンターには、お名前・ふりがな・電話番号・メールアドレスが伝わり、センターがお客様の記録と照らし合わせます。</p>`;
  let qT = 0;
  document.addEventListener("input", (e) => {
    const q = e.target.closest && e.target.closest("[data-shopq]"); if (!q) return;
    const box = $(q.dataset.shopq).querySelector(".ca-res"), id = q.dataset.shopq;
    clearTimeout(qT);
    qT = setTimeout(async () => {
      const v = q.value.trim(); if (!v) { box.innerHTML = ""; return; }
      try {
        const list = await C.shops(v);
        box.innerHTML = list.length ? list.map((x, i) => `<label class="ca-opt"><input type="radio" name="${id}" value="${esc(x.code)}"${list.length === 1 && i === 0 ? " checked" : ""}><span>${esc(x.name)}<small>${esc(x.code)}</small></span></label>`).join("")
          : `<p class="ca-none-hit">見つかりません。センター名の一部か、店舗 ID で探してください。</p>`;
      } catch (err) { box.innerHTML = `<p class="ca-msg">${esc(err.message)}</p>`; }
    }, 250);
  });
  function accountHtml() {
    if (!me) return "";
    const p = me.profile || {}, m = me.main, others = me.shops.filter((x) => !m || x.code !== m.code);
    return `<section class="me-sec me-card"><h2>アカウント</h2>
      <dl class="me-dl big"><dt>お名前</dt><dd>${esc(fullName(p) || "—")}${fullKana(p) ? `<small>${esc(fullKana(p))}</small>` : ""}</dd>
        <dt>メール</dt><dd>${esc(me.account.email)}</dd>
        <dt>メインセンター</dt><dd>${m ? `${esc(m.name)} <small>${STATE[m.state]}</small>` : "—"}</dd>
        ${others.length ? `<dt>ほかのセンター</dt><dd>${others.map((x) => esc(x.name)).join("、")}</dd>` : ""}</dl>
      <details class="ca-more"><summary>メインセンターを変える</summary>${centerPick("caMainPick")}${shareNote()}<button type="button" class="ca-sub" data-cm="main">このセンターをメインにする</button><p class="ca-msg" id="caMainMsg" role="alert"></p></details>
      <details class="ca-more"><summary>招待コードを入れる</summary>${linkForm()}</details>
      <details class="ca-more"><summary>登録したお名前を直す</summary>${m && m.state === "linked" ? `<p class="me-sub">アプリに登録したお名前だけが変わります。センターの記録（わたしの情報）が違っているときは、センターにお伝えください。</p>` : ""}${profileForm(p, "保存する")}</details>
      <p class="me-sub">パスワードを変えるときは、サインアウトして「パスワードを忘れたとき」から再設定できます。</p></section>`;
  }
  const refresh = async (m, msg) => { me = m; await show(); window.CustomerView.render(); if (msg) toast(msg); };
  $("meBody").addEventListener("click", async (e) => {
    const b = e.target.closest("[data-cm]"); if (!b) return;
    const out = $("caMainMsg"); if (out) out.textContent = "";
    const code = picked("caMainPick");
    if (!code) { if (out) out.textContent = "センターを探して選んでください"; return; }
    b.disabled = true;
    try { await refresh(await C.setMain(code), "メインセンターを登録しました"); } catch (err) { if (out) out.textContent = err.message; } finally { if (b.isConnected) b.disabled = false; }
  });
  $("meBody").addEventListener("submit", async (e) => {
    if (e.target.id === "caProfF") {
      e.preventDefault();
      const declined = me.main && me.main.state === "declined";
      try {
        let m = await C.updateProfile(readName());
        if (declined) m = await C.setMain(me.main.code);
        await refresh(m, declined ? "もう一度申し込みました" : "お名前を直しました");
      } catch (err) { $("caProfMsg").textContent = err.message; }
      return;
    }
    if (e.target.id !== "caLinkF") return;
    e.preventDefault();
    const msg = $("caLinkMsg"); msg.textContent = "";
    try { await refresh(await C.link($("caLinkCode").value), "センターの記録とつながりました"); }
    catch (err) { msg.textContent = err.message; }
  });

  // ================================================================ #c: sign-in, registration, confirmation, reset
  let mode = "login", flash = "", pre = { code: "", email: "", token: "", profile: null }, needVerify = "";
  const field = (id, label, attrs) => `<label>${label}<input id="${id}" ${attrs}></label>`;
  const msgP = (id) => `<p class="ca-msg" id="${id}" role="alert"></p>`;
  const agree = () => SERVICE
    ? `<div class="ca-agree"><input type="checkbox" id="caAgree"><label for="caAgree"><a href="legal/customer-terms.html" target="_blank" rel="noopener">お客様アプリ利用規約<span class="sr">（新しいタブで開きます）</span></a>と<a href="legal/privacy.html" target="_blank" rel="noopener">プライバシーポリシー<span class="sr">（新しいタブで開きます）</span></a>に同意します</label></div>`
    : `<div class="ca-agree"><input type="checkbox" id="caAgree"><label for="caAgree">この試用版では、登録した内容がこの端末にだけ保存され、メールは送られずに下の「試用メールボックス」に届くことを確認しました</label></div>`;

  const VIEWS = {
    login: () => ({ h: "お客様のサインイン", body: `
      <p class="ca-lead">登録したメールアドレスとパスワードでサインインすると、あなたのボールとメジャーシートを見られます。</p>
      <form class="ca-card" id="caLoginF" novalidate>
        ${field("caEmail", "メールアドレス", `type="email" autocomplete="username" inputmode="email" autocapitalize="none" spellcheck="false" value="${esc(pre.email)}"`)}
        ${field("caPw", "パスワード", `type="password" autocomplete="current-password"`)}
        <button type="submit" class="ca-go">サインイン</button>
        ${msgP("caMsg")}
        ${needVerify ? `<button type="button" class="ca-sub" data-ca="resend">確認メールを送り直す</button>` : ""}
      </form>
      <p class="ca-links"><button type="button" class="linkish" data-ca="forgot">パスワードを忘れたとき</button><button type="button" class="linkish" data-ca="register">はじめての方（新規登録）</button></p>` }),
    register: () => ({ h: "新規登録", body: `
      <p class="ca-lead">お名前とメールアドレス、パスワードを決めて、よく行くセンター（メインセンター）を選んでください。登録後、確認のメールが届きます。</p>
      <form class="ca-card" id="caRegF" novalidate>
        ${nameFields(pre.profile)}
        ${field("caEmail", "メールアドレス", `type="email" autocomplete="email" inputmode="email" autocapitalize="none" spellcheck="false" value="${esc(pre.email)}"`)}
        ${field("caPw", `パスワード（${A.CUSTOMER.MIN_LEN} 文字以上）`, `type="password" autocomplete="new-password" minlength="${A.CUSTOMER.MIN_LEN}"`)}
        ${field("caPw2", "パスワード（確認）", `type="password" autocomplete="new-password" minlength="${A.CUSTOMER.MIN_LEN}"`)}
        ${centerPick("caRegPick")}
        <details class="ca-more ca-code"${pre.code ? " open" : ""}><summary>招待コードをお持ちの方</summary>
          ${field("caCode", "招待コード（センターから受け取ったもの。入れるとすぐにお客様の記録とつながります）", `class="ca-codein" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="12" placeholder="XXXX-XXXX" value="${esc(pre.code)}"`)}
        </details>
        ${shareNote()}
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
      pre.code = v("caCode"); pre.email = v("caEmail"); pre.profile = readName();
      const shop = picked("caRegPick");
      if (!pre.profile.familyName.trim() || !pre.profile.givenName.trim()) throw new Error("お名前（姓・名）を入れてください");
      if (pre.code.trim() && !A.normCode(pre.code).match(/^.{4}-.{4}$/)) throw new Error("招待コードは 8 文字です（XXXX-XXXX）");
      if (!pre.code.trim() && !shop) throw new Error("メインセンターを探して選んでください");
      if (v("caPw") !== v("caPw2")) throw new Error("確認のパスワードが一致しません");
      if (!$("caAgree").checked) throw new Error(SERVICE ? "利用規約とプライバシーポリシーを確認し、同意してください" : "試用版についての確認にチェックを入れてください");
      const r = await C.register({ ...pre.profile, code: pre.code, shop: pre.code.trim() ? "" : shop, email: pre.email, password: v("caPw"), agree: true });
      pre.email = r.email; pre.code = ""; pre.profile = null;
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
  // a message about the form goes once the form is changed
  $("caBody").addEventListener("change", (e) => { if (e.target.closest("form")) say(""); });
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
      if (me) { C.link(val).then((m) => refresh(m, "センターの記録とつながりました")).catch((err) => toast(err.message)); return true; }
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
      h = `<p class="app-note">このコードを ${name} 様にお渡しください。お客様アプリの新規登録で「招待コードをお持ちの方」に入れると、すぐに ${name} 様の記録とつながります（すでに登録済みの方は、アカウントの「招待コードを入れる」から）。</p>
        <p class="app-code" aria-label="招待コード ${esc(lastCode.code.split("").join(" "))}">${esc(lastCode.code)}</p>
        <p class="app-note">有効期限 ${esc(jpDate(lastCode.expires))}・1 回だけ使えます。</p>
        ${lastCode.link ? `<p class="app-link"><input readonly id="appLink" aria-label="招待のリンク" value="${esc(lastCode.link)}"><button type="button" class="btn" data-app="copy">リンクをコピー</button></p>` : `<button type="button" class="btn primary" data-app="try">この端末でお客様の登録画面を開く（試用版）</button>`}
        <button type="button" class="btn" data-app="revoke">招待を取り消す</button>`;
    } else if (s.invite) {
      h = `<p class="app-st">招待中（有効期限 ${esc(jpDate(s.invite.expires))}）</p>
        <p class="app-note">コードは発行したときにだけ表示されます。お客様がなくした場合は、新しく発行してください（前のコードは使えなくなります）。</p>
        <button type="button" class="btn primary" data-app="invite">新しいコードを発行</button><button type="button" class="btn" data-app="revoke">招待を取り消す</button>`;
    } else {
      h = `<p class="app-note">${name} 様がスマートフォンなどで、ご自身のボールとメジャーシートを見られるようにします。お客様はアプリから自分で登録してこのセンターを選ぶこともでき、その場合はホームの「アプリからの登録」でこの記録とつなぎます。招待コードを渡すと、登録と同時にこの記録とつながります。</p>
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

  // ================================================================ staff: registrations that chose this center
  let reqs = [], linkedIds = new Set(), reqAt = 0, reqBusy = false;
  const digits = (t) => String(t || "").replace(/\D/g, "");
  const kanaKey = (a, b) => `${a || ""}${b || ""}`.replace(/[\s　]/g, "");
  /** The shop's records that look like the same person, best first, with why. */
  function matches(r) {
    const st = P().store, out = [];
    for (const c of st.db.customers) {
      const why = [];
      if (r.email && c.email && A.normEmail(c.email) === A.normEmail(r.email)) why.push("メール");
      if (digits(r.phone).length >= 8 && digits(c.phone) === digits(r.phone)) why.push("電話");
      if (kanaKey(r.kanaFamily, r.kanaGiven) && kanaKey(c.kanaFamily, c.kanaGiven) === kanaKey(r.kanaFamily, r.kanaGiven)) why.push("ふりがな");
      if (kanaKey(c.familyName, c.givenName) === kanaKey(r.familyName, r.givenName)) why.push("お名前");
      else if (c.familyName && c.familyName === r.familyName) why.push("姓");
      if (why.length && !(why.length === 1 && why[0] === "姓")) out.push({ c, why });
    }
    return out.sort((a, b) => b.why.length - a.why.length).slice(0, 4);
  }
  async function refreshRequests(force) {
    if (!G.user() || !C.requests || reqBusy || (!force && Date.now() - reqAt < 20000)) { drawBand(); return; }
    reqBusy = true;
    try { const r = await C.requests(); reqs = r.requests; linkedIds = new Set(r.linked || []); reqAt = Date.now(); } catch (e) { /* offline: next time */ } finally { reqBusy = false; }
    drawBand();
    if ($("reqDlg").open) drawReqs();
  }
  function drawBand() {
    const b = $("hReq"); if (!b) return;
    b.hidden = !G.user() || !reqs.length;
    if (!b.hidden) b.innerHTML = `<span class="h-req-ic" aria-hidden="true">✉</span><span><b>アプリからの登録 ${reqs.length} 件</b><small>お客様の記録とつないでください</small></span><button type="button" class="btn primary" id="hReqOpen" aria-haspopup="dialog">確認する</button>`;
  }
  /** The link button, or a note when that record is already someone's in the app. */
  const linkBtn = (c) => linkedIds.has(c.id) ? `<span class="req-taken">アプリ登録済み（別のアカウント）</span>` : `<button type="button" class="btn" data-rlink="${esc(c.id)}">この記録とつなぐ</button>`;
  const custLine = (c) => { const ST = window.ProStore; return `<b>${esc(ST.displayName(c) || "（名前なし）")}</b><small>${esc([`${c.kanaFamily || ""} ${c.kanaGiven || ""}`.trim() || c.kana, c.code ? `No.${c.code}` : "", c.phone].filter(Boolean).join("・"))}</small>`; };
  function drawReqs() {
    $("reqMsg").textContent = "";
    if (!reqs.length) { $("reqBody").innerHTML = `<p class="req-none">対応を待っている登録はありません。</p>`; return; }
    $("reqBody").innerHTML = reqs.map((r) => {
      const ms = matches(r);
      return `<article class="req" data-req="${esc(r.id)}" aria-labelledby="rq_${esc(r.id)}">
        <h3 id="rq_${esc(r.id)}">${esc(fullName(r))} <small>${esc(fullKana(r))}</small></h3>
        <p class="req-meta">${[r.phone ? `電話 ${esc(r.phone)}` : "", esc(r.email), `申し込み ${esc(jpDate(r.asked))}`].filter(Boolean).join("・")}</p>
        ${ms.length ? `<p class="req-h">似ている記録</p><ul class="req-list">${ms.map(({ c, why }) => `<li><span class="req-c">${custLine(c)}<span class="req-why">${why.map((w) => `<i>${w}が同じ</i>`).join("")}</span></span>${linkBtn(c)}</li>`).join("")}</ul>` : `<p class="req-h">似ている記録は見つかりませんでした。</p>`}
        <details class="req-find"><summary>ほかの記録を探す</summary><label>お名前・ふりがな・会員番号<input type="search" data-rq="${esc(r.id)}" autocomplete="off"></label><ul class="req-list" data-rres></ul></details>
        <div class="req-acts"><button type="button" class="btn primary" data-rnew>新しいお客様として登録</button><button type="button" class="btn danger" data-rno>断る</button></div>
      </article>`;
    }).join("");
  }
  document.addEventListener("click", (e) => { if (e.target.closest("#hReqOpen")) { drawReqs(); $("reqDlg").showModal(); refreshRequests(true); } });
  $("reqClose").addEventListener("click", () => $("reqDlg").close());
  $("reqBody").addEventListener("input", (e) => {
    const q = e.target.closest("[data-rq]"); if (!q) return;
    const out = q.closest(".req-find").querySelector("[data-rres]"), v = q.value.trim();
    out.innerHTML = v ? P().store.customers(v).slice(0, 6).map((c) => `<li><span class="req-c">${custLine(c)}</span>${linkBtn(c)}</li>`).join("") || `<li class="req-none">見つかりません</li>` : "";
  });
  $("reqBody").addEventListener("click", async (e) => {
    const b = e.target.closest("[data-rlink], [data-rnew], [data-rno]"); if (!b) return;
    const card = b.closest("[data-req]"), r = reqs.find((x) => x.id === card.dataset.req); if (!r) return;
    $("reqMsg").textContent = "";
    try {
      if (b.hasAttribute("data-rno")) {
        if (!confirm(`${fullName(r)} 様の登録を断りますか？お客様には「記録を確認できませんでした」と表示され、お名前を直して申し込み直せます。`)) return;
        await C.decline(r.id); toast("登録を断りました");
      } else if (b.hasAttribute("data-rnew")) {
        if (SERVICE) { await C.approve(r.id, { create: true }); if (window.LabSync) await window.LabSync.pollNow(); }
        else { const c = P().store.addCustomer({ familyName: r.familyName, givenName: r.givenName, kanaFamily: r.kanaFamily, kanaGiven: r.kanaGiven, phone: r.phone, email: r.email }); await C.approve(r.id, { customerId: c.id }, fullName(r)); }
        toast(`${fullName(r)} 様を新しいお客様として登録し、アプリとつなぎました`);
      } else {
        const cid = b.dataset.rlink, rec = P().store.db.customers.find((x) => x.id === cid);
        if (!confirm(`${fullName(r)} 様（${r.email}）を「${window.ProStore.displayName(rec)}」の記録とつなぎますか？お客様はこの記録を見られるようになります。`)) return;
        await C.approve(r.id, { customerId: cid }, window.ProStore.displayName(rec)); toast("記録とつなぎました");
      }
      reqs = reqs.filter((x) => x.id !== r.id); drawBand(); drawReqs();
      refreshRequests(true);
    } catch (err) { $("reqMsg").textContent = err.message; }
  });
  G.onChange(() => { reqs = []; reqAt = 0; drawBand(); });

  // ================================================================ start
  /** At page load: a customer still signed in on this device (this tab locally; the service's cookie). */
  async function boot() {
    const m = await C.me(); if (!m) return false;
    await enter(m);
    return true;
  }
  window.LabCustomer = { active, handle, render, boot, signOut, openApp, emptyHtml, accountHtml, refreshRequests, shopName: () => (shop && shop.name) || "", profileName: () => (me && me.profile ? fullName(me.profile) : ""), mainName: () => (me && me.main ? me.main.name : ""), noRecord: () => noRecord };
  if (!SERVICE) boot().catch((e) => console.error(e));
})();
