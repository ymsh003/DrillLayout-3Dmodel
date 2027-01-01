/*
 * The customer app (LabCustomer), on its own page (index.html?app=customer, or the customer artifact): a shop's customer
 * signs in with a code mailed to their address and sees only their own page (#me, js/customer-view.js): their details and
 * their arsenal.
 *
 *   customer  #c: e-mail address → a 6-digit code by mail → signed in; a new address then registers (their main center,
 *             the name the center may call them — a nickname will do — and the terms; an invite code is optional and links
 *             to a given record — #join=CODE fills it in). Nothing waits for the center: the record is there at once (the
 *             one with the same address, or a new one), with a 6-digit お客様番号 to say at the counter. The account can be
 *             deleted from the page. Kept small: no phone is asked, the address is not kept (the server keeps a keyed hash).
 *             Signing in again without a mail (the service): after a sign-in the page offers a passkey (Face ID, a
 *             fingerprint, the screen lock); later 「パスキーでサインイン」 on #c, or the address field's autofill, signs in
 *             in one step. The mailed code stays for registering and for a device without the passkey. Passkeys are
 *             listed and removed under アカウント. Not offered where WebAuthn is not available (the trial's frame).
 *   staff     (the shop's app) お客様アプリ on the chosen customer: whether they are in the app and their お客様番号; optional:
 *             a customer who had a record before the app is joined into it by typing the number on the old record (balls
 *             and sheets come along); an invite code (7 days, once); unlink. Nothing for the staff to approve.
 *
 * Accounts: js/customer-local.js (the trial: the exchange shared by the two apps, mails in a trial mailbox on #c) or
 * server/customer-api.js (the service, which sends real mail). The shop's app and the customer app are separate pages, so
 * a staff member and a customer can be signed in at the same time (two tabs, two devices).
 */
(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const A = window.LabAuth, G = window.LabGate, ST = window.ProStore;
  const C = G && G.customers;
  if (!C) return;
  const SERVICE = C.kind === "service";
  const APP = G.app === "customer";   // this page is the customer app
  /** The customer app's address: the customer artifact (named by the page that was published with it), else this page as the customer app. */
  const cappMeta = document.querySelector('meta[name="lab:customer-app"]');
  const cappUrl = (hash = "c") => (cappMeta && /^https:\/\//.test(cappMeta.content) ? cappMeta.content : `?app=customer#${hash}`);
  document.querySelectorAll("a[data-capp]").forEach((a) => { a.href = cappUrl(); });
  const P = () => window.ProShop;
  const shell = () => window.LabShell;
  const toast = (m) => { const t = $("toast"); if (!t) return; t.textContent = m; t.classList.add("show"); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove("show"), 3200); };
  const jpDate = (iso) => { const d = new Date(iso); return isNaN(d) ? "" : `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日 ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; };

  // ================================================================ signed-in customer
  let me = null, shop = null, noRecord = false, seen = "";   // seen: the record last shown (to redraw only on a change)   // me: { account, shops }; shop: the one shown
  const active = () => !!me;

  async function enter(m, code) {
    me = m;
    await show(code);
    if (window.CustomerView) window.CustomerView.show("arsenal");   // each customer starts on their arsenal
    if (shell()) shell().go("me");
  }
  /** The customer's record of one shop into the page (only theirs, in memory: this page keeps no shop data). */
  async function show(code) {
    const ps = P(); noRecord = false;
    if (!me.shops.length) { shop = null; noRecord = true; ps.store.load(null); ps.selectCustomer(null); renderBar(); return; }
    shop = me.shops.find((s) => s.code === code) || me.shops.find((s) => me.main && s.code === me.main.code) || me.shops[0];
    const d = await C.data(shop.code);
    seen = JSON.stringify(d);
    if (!d) { noRecord = true; ps.store.load(null); ps.selectCustomer(null); renderBar(); return; }   // the trial: the shop's app has not sent it yet
    shop = d.shop;
    ps.store.load({ version: 4, customers: [d.customer], balls: d.balls, arsenal: d.arsenal, stock: [] });
    ps.selectCustomer(d.customer.id);
    renderBar();
  }
  function renderBar() {
    const many = me && me.shops.length > 1;
    $("meCShop").innerHTML = !me ? "" : many
      ? `<label>お店 <select id="meCShopSel">${me.shops.map((s) => `<option value="${esc(s.code)}"${shop && s.code === shop.code ? " selected" : ""}>${esc(s.name)}</option>`).join("")}</select></label>`
      : shop ? `<span>${esc(shop.name)}</span>` : "";
  }
  async function signOut({ quiet = false } = {}) {
    if (!me) return;
    me = null; shop = null;
    await C.logout();
    const ps = P(); ps.store.load(null); ps.selectCustomer(null);
    mode = "email"; flash = quiet ? "" : "サインアウトしました";
    if (!quiet && shell()) shell().go("c");
  }
  $("meCOut").addEventListener("click", () => signOut());
  $("meCShop").addEventListener("change", async (e) => {
    if (e.target.id !== "meCShopSel") return;
    try { await show(e.target.value); window.CustomerView.render(); } catch (err) { toast(err.message); }
  });

  /** What the customer page shows when the record is not there (unlinked, or no shop yet), and the account section. */
  const STATE = { linked: "つながっています", pending: "お店の画面が開くとつながります（試用版）", unlinked: "つながりが解除されました" };
  /** The name the center may call the customer: it goes into the center's record only. */
  const nameFields = (p) => `<div class="ca-name">${field(`${p}Fam`, "センターで呼んでもらうお名前", `autocomplete="nickname" maxlength="40" placeholder="例：山田、ヤマちゃん"`)}
    ${field(`${p}Kana`, "フリガナ（任意）", `autocomplete="off" maxlength="40" placeholder="例：ヤマダ"`)}<p class="ca-hint">ニックネームでもかまいません。センターのお客様の記録にだけ入ります。</p></div>`;
  const nameOf = (p) => ({ familyName: ($(`${p}Fam`) || {}).value || "", kanaFamily: ($(`${p}Kana`) || {}).value || "" });
  function emptyHtml() {
    const m = me && me.main;
    if (!m || m.state === "unlinked") return `<section class="me-sec me-card"><h2>${m ? `${esc(m.name)} とのつながりが解除されました` : "メインセンターを選んでください"}</h2>
      <p class="me-sub">${m ? "センターで記録が消されたか、つながりが解除されました。もう一度選ぶと、新しく記録が作られます。" : "よく行くボウリングセンター（プロショップ）を選ぶと、すぐにそのセンターのお客様の記録ができ、ボールとメジャーシートがここに出るようになります。"}</p>
      ${centerPick("caMainPick")}${nameFields("caMain")}${shareNote()}<button type="button" class="ca-go ca-inline" data-cm="main">このセンターをメインにする</button><p class="ca-msg" id="caMainMsg" role="alert"></p></section>
      <details class="me-sec ca-more"><summary>招待コードをお持ちの方</summary>${linkForm()}</details>`;
    if (m.state === "pending") return `<section class="me-sec me-card ca-wait"><h2>${esc(m.name)} に登録しました</h2>
      <p class="me-sub">試用版では、お店の画面（ボウリング ラボ）が開くと、その場でお客様の記録ができます。本番のサービスでは、登録と同時にできます。</p></section>`;
    return `<section class="me-sec me-card ca-wait"><h2>${esc(m.name)} の記録とつながりました</h2>
      <p class="me-sub">記録を受け取っています。${SERVICE ? "少し待ってから開き直してください。" : "試用版では、お店の画面（ボウリング ラボ）が開いているときに届きます。"}</p></section>`;
  }
  const linkForm = () => `<form class="ca-link" id="caLinkF" novalidate><label>招待コード<input id="caLinkCode" class="ca-codein" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="12" placeholder="XXXX-XXXX"></label><button type="submit" class="btn">コードを使う</button><p class="ca-msg" id="caLinkMsg" role="alert"></p></form>`;
  /** Choosing a center: this device's shop in the trial; a search by name or ID in the service. */
  function centerPick(id) {
    if (!SERVICE) {   // the trial: the one center, as the shop's app named it in the exchange
      const sh = C.exchange.get("shop.local");
      return `<fieldset class="ca-pick" id="${id}"><legend>メインセンター</legend><div class="ca-res">${sh ? `<label class="ca-opt"><input type="radio" name="${id}" value="local" checked><span>${esc(sh.name)}</span></label>` : `<p class="ca-none-hit">センターがまだありません。試用版では、先にお店の画面（ボウリング ラボ）で店舗を登録してください。</p>`}</div></fieldset>`;
    }
    return `<fieldset class="ca-pick" id="${id}"><legend>メインセンター</legend>
      <label class="ca-q">センター名か店舗 ID で探す<input type="search" data-shopq="${id}" autocomplete="off" placeholder="例：〇〇ボウル"></label>
      <div class="ca-res" role="status" aria-live="polite"></div></fieldset>`;
  }
  const picked = (id) => { const r = document.querySelector(`input[name="${id}"]:checked`); return r ? r.value : ""; };
  const shareNote = () => `<p class="ca-share">電話番号はうかがいません。メールアドレスは、センターの記録と同じかどうかを確かめるだけで、センターにもこのサービスにも残りません（センターの記録にすでにある方は、その記録とつながります）。</p>`;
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
  // ---------------------------------------------------------------- passkeys (the service)
  const PK = () => (C && C.passkey && C.passkey.supported() ? C.passkey : null);
  const SKIP = "lab.pkSkip";
  const skipped = () => { try { return !!localStorage.getItem(SKIP); } catch (e) { return false; } };
  /** After a sign-in: make a passkey so that next time needs no mail (once per device, until made or declined). */
  function offerHtml() {
    if (!me || !PK() || (me.passkeys || []).length || skipped()) return "";
    return `<section class="me-sec me-card ca-pk" aria-labelledby="caPkH"><h2 id="caPkH">次回から、メールなしでサインイン</h2>
      <p class="me-sub">この端末の顔認証・指紋・画面ロックで、ワンタップでサインインできるようにします（パスキー）。指紋や顔の情報はこの端末から出ず、このサービスには届きません。</p>
      <div class="ca-pk-act"><button type="button" class="ca-go ca-inline" data-cm="pk-make">パスキーを作る</button><button type="button" class="ca-sub" data-cm="pk-skip">今はしない</button></div>
      <p class="ca-msg" id="caPkMsg" role="alert"></p></section>`;
  }
  function passkeysHtml() {
    if (!PK()) return "";
    const list = me.passkeys || [];
    return `<details class="ca-more ca-pks"><summary>パスキー<small>${list.length ? `${list.length} 個・` : ""}メールなしでサインイン</small></summary>
      <p class="me-sub">パスキーがあれば、この端末の顔認証・指紋・画面ロックでサインインでき、メールのコードはいりません。端末ごとに作れます（スマホとパソコンなど）。</p>
      ${list.length ? `<ul class="ca-pklist">${list.map((p, i) => `<li><span>パスキー ${i + 1}<small>登録 ${esc(jpDate(p.created))}${p.lastUsed ? `・最後に使った日 ${esc(jpDate(p.lastUsed))}` : ""}</small></span><button type="button" class="ca-sub" data-cm="pk-del" data-pk="${esc(p.id)}" aria-label="パスキー ${i + 1} を削除">削除</button></li>`).join("")}</ul>` : ""}
      <button type="button" class="ca-sub" data-cm="pk-make">${list.length ? "この端末のパスキーを作る" : "パスキーを作る"}</button><p class="ca-msg" id="caPksMsg" role="alert"></p></details>`;
  }
  async function makePasskey(out) {
    try { me = await PK().make(); try { localStorage.removeItem(SKIP); } catch (e) { /* ignore */ } window.CustomerView.render(); toast("パスキーを作りました。次回からメールなしでサインインできます"); }
    catch (err) { if (out) out.textContent = err && err.name === "NotAllowedError" ? "パスキーを作るのをやめました。もう一度押すと作れます" : err && err.name === "InvalidStateError" ? "この端末のパスキーはすでに登録されています" : err.message; }
  }
  function accountHtml() {
    if (!me) return "";
    const m = me.main, others = me.shops.filter((x) => !m || x.code !== m.code);
    return `<section class="me-sec me-card"><h2>アカウント</h2>
      <dl class="me-dl big"><dt>メインセンター</dt><dd>${m ? `${esc(m.name)} <small>${STATE[m.state]}</small>` : "—"}</dd>
        ${m && m.appNo ? `<dt>お客様番号</dt><dd><b class="ca-appno">${esc(m.appNo)}</b> <small>来店時にお伝えいただくと、すぐにお客様の記録を出せます</small></dd>` : ""}
        ${others.length ? `<dt>ほかのセンター</dt><dd>${others.map((x) => esc(x.name)).join("、")}</dd>` : ""}</dl>
      <details class="ca-more"><summary>メインセンターを変える</summary>${centerPick("caMainPick")}${nameFields("caMain")}${shareNote()}<button type="button" class="ca-sub" data-cm="main">このセンターをメインにする</button><p class="ca-msg" id="caMainMsg" role="alert"></p></details>
      <details class="ca-more"><summary>招待コードを入れる</summary>${linkForm()}</details>
      ${passkeysHtml()}
      <p class="me-sub">パスワードはありません。${PK() ? "パスキーか、" : ""}メールアドレスに届くコードでサインインします（サインインは 30 日続きます）。お名前などの記録はセンターが持っていて、直したいときはセンターにお伝えください。以前からセンターに記録がある方は、お客様番号を伝えると、スタッフがその記録にまとめます。</p>
      <p class="me-sub">このアプリが持っているのは、メールアドレスを元に戻せない形にしたもの・メインセンター・利用日だけです。2 年使わないと自動で消えます。</p>
      <details class="ca-more ca-del"><summary>アカウントを削除する</summary>
        <p class="me-sub">アプリのアカウントを消します。センターとのつながりも消え、元に戻せません。センターが持っているお客様の記録（ボールやメジャーシート）は消えません。消してほしいときはセンターにお伝えください。</p>
        <button type="button" class="ca-sub ca-danger" data-cm="delete">アカウントを削除する</button><p class="ca-msg" id="caDelMsg" role="alert"></p></details></section>`;
  }
  const refresh = async (m, msg) => { me = m; await show(); window.CustomerView.render(); if (msg) toast(msg); };
  const linkedMsg = (r) => (r && r.result === "linked") || (r && r.main && r.main.state === "linked") ? "センターの記録とつながりました" : "";
  $("meBody").addEventListener("click", async (e) => {
    const b = e.target.closest("[data-cm]"); if (!b) return;
    if (b.dataset.cm === "pk-make") { b.disabled = true; await makePasskey($("caPkMsg") || $("caPksMsg")); if (b.isConnected) b.disabled = false; return; }
    if (b.dataset.cm === "pk-skip") { try { localStorage.setItem(SKIP, "1"); } catch (err) { /* ignore */ } window.CustomerView.render(); toast("アカウントの「パスキー」から、いつでも作れます"); return; }
    if (b.dataset.cm === "pk-del") {
      if (!confirm("このパスキーを削除しますか？その端末では、メールのコードでサインインすることになります。")) return;
      try { me = await PK().remove(b.dataset.pk); window.CustomerView.render(); toast("パスキーを削除しました"); } catch (err) { const o = $("caPksMsg"); if (o) o.textContent = err.message; }
      return;
    }
    if (b.dataset.cm === "delete") {
      if (!confirm("アプリのアカウントを削除しますか？元に戻せません。")) return;
      b.disabled = true;
      try { await C.deleteAccount(); me = null; shop = null; const ps = P(); ps.store.load(null); ps.selectCustomer(null); mode = "email"; pre.email = ""; flash = "アカウントを削除しました"; if (shell()) shell().go("c"); }
      catch (err) { $("caDelMsg").textContent = err.message; if (b.isConnected) b.disabled = false; }
      return;
    }
    const out = $("caMainMsg"); if (out) out.textContent = "";
    const code = picked("caMainPick");
    if (!code) { if (out) out.textContent = "センターを探して選んでください"; return; }
    b.disabled = true;
    try { const r = await C.setMain(code, nameOf("caMain")); await refresh(r, linkedMsg(r) || "メインセンターを登録しました"); } catch (err) { if (out) out.textContent = err.message; } finally { if (b.isConnected) b.disabled = false; }
  });
  $("meBody").addEventListener("submit", async (e) => {
    if (e.target.id !== "caLinkF") return;
    e.preventDefault();
    const msg = $("caLinkMsg"); msg.textContent = "";
    try { await refresh(await C.link($("caLinkCode").value), "センターの記録とつながりました"); }
    catch (err) { msg.textContent = err.message; }
  });

  // ================================================================ #c: e-mail → code → (a new address) registration
  let mode = "email", flash = "", pre = { code: "", email: "", ticket: "" }, sentAt = 0;
  const field = (id, label, attrs) => `<label>${label}<input id="${id}" ${attrs}></label>`;
  const msgP = (id) => `<p class="ca-msg" id="${id}" role="alert"></p>`;
  const agree = () => SERVICE
    ? `<div class="ca-agree"><input type="checkbox" id="caAgree"><label for="caAgree"><a href="legal/customer-terms.html" target="_blank" rel="noopener">お客様アプリ利用規約<span class="sr">（新しいタブで開きます）</span></a>と<a href="legal/privacy.html" target="_blank" rel="noopener">プライバシーポリシー<span class="sr">（新しいタブで開きます）</span></a>に同意します</label></div>`
    : `<div class="ca-agree"><input type="checkbox" id="caAgree"><label for="caAgree">この試用版では、メールは送られずに下の「試用メールボックス」に届き、登録した内容はお店の画面（ボウリング ラボ）と共有されることを確認しました</label></div>`;
  const waitLeft = () => Math.max(0, 60 - Math.floor((Date.now() - sentAt) / 1000));
  const joinNote = () => pre.code ? `<p class="ca-ok ca-join">招待コード <b>${esc(pre.code)}</b> を受け付けました。サインイン（はじめての方は登録）すると使われます。</p>` : "";

  const VIEWS = {
    email: () => ({ h: "サインイン・新規登録", body: `
      ${joinNote()}
      ${PK() ? `<div class="ca-card ca-pkin"><button type="button" class="ca-go" data-ca="pk">パスキーでサインイン</button>
        <p class="ca-lead">パスキーを作った方は、顔認証・指紋・画面ロックだけでサインインできます（メールは届きません）。</p>${msgP("caPkInMsg")}</div>
        <p class="ca-or"><span>はじめての方・パスキーがない端末では</span></p>` : ""}
      <p class="ca-lead">メールアドレスを入れると、6 桁のコードが届きます。コードを入れるとサインインできます（はじめての方は、続けて登録します）。パスワードはいりません。</p>
      <form class="ca-card" id="caEmailF" novalidate>
        ${field("caEmail", "メールアドレス", `type="email" autocomplete="${PK() ? "username webauthn" : "email"}" inputmode="email" autocapitalize="none" spellcheck="false" value="${esc(pre.email)}"`)}
        <button type="submit" class="ca-go">コードを送る</button>
        ${msgP("caMsg")}
      </form>` }),
    code: () => ({ h: "コードを入れてください", body: `
      <form class="ca-card" id="caCodeF" novalidate>
        <p class="ca-ok"><b>${esc(pre.email)}</b> に 6 桁のコードを送りました（10 分有効）。</p>
        ${field("caOtp", "コード（6 桁）", `class="ca-otp" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]*" maxlength="7" spellcheck="false"`)}
        <button type="submit" class="ca-go">サインイン</button>
        ${msgP("caMsg")}
        <p class="ca-lead">${SERVICE ? "届かないときは、迷惑メールのフォルダも確かめてください。" : "この試用版では、メールは下の「試用メールボックス」に届きます。"}</p>
        <button type="button" class="ca-sub" data-ca="resend" id="caResend"${waitLeft() ? " disabled" : ""}>${waitLeft() ? `コードを送り直す（${waitLeft()} 秒後）` : "コードを送り直す"}</button>
      </form>
      <p class="ca-links"><button type="button" class="linkish" data-ca="email">‹ メールアドレスを変える</button></p>` }),
    profile: () => ({ h: "はじめての方の登録", body: `
      <p class="ca-lead"><b>${esc(pre.email)}</b> を確認しました。よく行くセンター（メインセンター）を選ぶと、すぐに使えます。センターの確認を待つことはありません。</p>
      <form class="ca-card" id="caRegF" novalidate>
        ${centerPick("caRegPick")}
        ${nameFields("caReg")}
        <details class="ca-more ca-code"${pre.code ? " open" : ""}><summary>招待コードをお持ちの方</summary>
          ${field("caCode", "招待コード（センターから受け取ったもの。入れるとお名前は不要で、センターの記録とつながります）", `class="ca-codein" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="12" placeholder="XXXX-XXXX" value="${esc(pre.code)}"`)}
        </details>
        ${shareNote()}
        ${agree()}
        <button type="submit" class="ca-go">登録する</button>
        ${msgP("caMsg")}
      </form>
      <p class="ca-links"><button type="button" class="linkish" data-ca="email">‹ やめて最初に戻る</button></p>` }),
    busy: () => ({ h: "確認しています", body: `<div class="ca-card"><p class="ca-lead" role="status">少しお待ちください…</p></div>` })
  };
  function render() {
    if ($("wsCust").hidden) return;
    const v = VIEWS[mode]();
    $("caH").textContent = v.h;
    $("caShop").textContent = "ボウリング ラボ お客様アプリ";
    $("caBody").innerHTML = (flash ? `<p class="ca-ok ca-flash" role="status">${esc(flash)}</p>` : "") + v.body;
    renderMail();
    autofill();
  }
  /** The address field offers this device's passkeys in its autofill (conditional mediation), while #c shows the e-mail view. */
  let acAbort = null;
  function stopAutofill() { if (acAbort) { acAbort.abort(); acAbort = null; } }
  async function autofill() {
    stopAutofill();
    if (mode !== "email" || !PK() || !(await PK().autofill())) return;
    const ac = acAbort = new AbortController();
    try { const r = await PK().enter({ conditional: true, signal: ac.signal }); if (r && acAbort === ac) { acAbort = null; flash = ""; await afterIn(); } }
    catch (err) { if (acAbort === ac && err && err.name !== "AbortError" && err.name !== "NotAllowedError") { acAbort = null; const m = $("caPkInMsg"); if (m) m.textContent = err.message; } }
  }
  async function passkeyIn(b) {
    stopAutofill();
    const m = $("caPkInMsg"); if (m) m.textContent = ""; b.disabled = true;
    try { const r = await PK().enter(); if (r) { flash = ""; await afterIn(); } }
    catch (err) { if (m) m.textContent = err && err.name === "NotAllowedError" ? "パスキーでのサインインをやめました。パスキーがない場合は、下のメールアドレスからサインインしてください" : err.message; if (b.isConnected) b.disabled = false; autofill(); }
  }
  function setMode(m, opt = {}) {
    mode = m; flash = opt.flash || "";
    if (document.body.dataset.ws !== "c" && shell()) shell().go("c"); else render();
    if (opt.focus !== false) requestAnimationFrame(() => { const f = $("caBody").querySelector("input:not([type=checkbox]):not([type=radio])"); if (f) f.focus(); else $("caH").focus(); });
  }
  const say = (t) => { const m = $("caMsg"); if (m) m.textContent = t; };
  const busy = async (form, fn) => {
    const b = form && form.querySelector(".ca-go"); if (b) b.disabled = true; say("");
    try { await fn(); } catch (err) { say(err.message); } finally { if (b && b.isConnected) b.disabled = false; }
  };
  // the resend button counts down
  setInterval(() => { const b = $("caResend"); if (!b || mode !== "code") return; const w = waitLeft(); b.disabled = w > 0; b.textContent = w ? `コードを送り直す（${w} 秒後）` : "コードを送り直す"; }, 1000);
  async function sendCode() {
    const r = await C.start(pre.email);
    pre.email = r.email; sentAt = Date.now();
  }
  async function afterIn(msg) {
    const m = await C.me();
    if (pre.code) {   // an invite link followed before signing in: used now
      const code = pre.code; pre.code = "";
      try { await enter(await C.link(code)); toast("センターの記録とつながりました"); return; } catch (err) { await enter(m); toast(err.message); return; }
    }
    await enter(m); if (msg) toast(msg);
  }
  $("caBody").addEventListener("submit", (e) => {
    e.preventDefault();
    const f = e.target, v = (id) => ($(id) ? $(id).value : "");
    if (f.id === "caEmailF") busy(f, async () => {
      pre.email = v("caEmail");
      if (!A.emailOk(A.normEmail(pre.email))) throw new Error("メールアドレスを正しく入れてください");
      await sendCode();
      setMode("code");
    });
    if (f.id === "caCodeF") busy(f, async () => {
      const r = await C.enter(pre.email, v("caOtp"));
      if (r.state === "in") { flash = ""; await afterIn(); return; }
      pre.ticket = r.ticket; pre.email = r.email;
      setMode("profile");
    });
    if (f.id === "caRegF") busy(f, async () => {
      pre.code = v("caCode");
      const shop = picked("caRegPick");
      if (pre.code.trim() && !A.normCode(pre.code).match(/^.{4}-.{4}$/)) throw new Error("招待コードは 8 文字です（XXXX-XXXX）");
      if (!pre.code.trim() && !shop) throw new Error("メインセンターを探して選んでください");
      const who = nameOf("caReg");
      if (!pre.code.trim() && !who.familyName.trim()) throw new Error("センターで呼んでもらうお名前を入れてください（ニックネームでもかまいません）");
      if (!$("caAgree").checked) throw new Error(SERVICE ? "利用規約とプライバシーポリシーを確認し、同意してください" : "試用版についての確認にチェックを入れてください");
      const r = await C.register({ ticket: pre.ticket, code: pre.code, shop: pre.code.trim() ? "" : shop, agree: true, ...(pre.code.trim() ? {} : who) });
      pre.code = ""; pre.ticket = "";
      await enter(r);
      toast(r.result === "pending" ? "登録しました" : "登録しました。すぐに使えます");
    });
  });
  // a message about the form goes once the form is changed
  $("caBody").addEventListener("change", (e) => { if (e.target.closest("form")) say(""); });
  $("caBody").addEventListener("click", async (e) => {
    const b = e.target.closest("[data-ca]"); if (!b) return;
    const k = b.dataset.ca;
    if (k === "pk") { passkeyIn(b); return; }
    if (k === "resend") {
      b.disabled = true;
      try { await sendCode(); say(""); toast("コードを送り直しました"); render(); }
      catch (err) { say(err.message); if (b.isConnected) b.disabled = false; }
      return;
    }
    setMode(k);
  });

  /** The trial edition's mailbox: what the service would mail, with the code ready to put in. */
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
      <p class="me-sub">試用版のため、お客様に送るメールはここに届きます。本番のサービスでは、入れたアドレスに届きます。</p>
      ${list.slice(0, 3).map((m, i) => `<article class="ca-m${i ? "" : " new"}" aria-label="${esc(m.subject)}">
        <p class="ca-mh"><b>${esc(m.subject)}</b><span>宛先 ${esc(m.to)}・${esc(jpDate(m.at))}</span></p>
        <p>${esc(m.text)}</p>
        ${m.code && i === 0 && mode === "code" ? `<button type="button" class="ca-sub" data-otp="${esc(m.code)}">このコードを入れる</button>` : ""}
      </article>`).join("")}`;
  }
  $("caMail").addEventListener("click", (e) => { const b = e.target.closest("[data-otp]"); if (b && $("caOtp")) { $("caOtp").value = b.dataset.otp; $("caOtp").focus(); } });

  /** #join=CODE (an invite link): true when it was one. Signed in: used at once; else kept for after the sign-in. */
  function handle(h) {
    const m = /^join=([A-Za-z0-9 -]{4,})$/.exec(String(h || ""));
    if (!m) return false;
    try { history.replaceState(null, "", "#c"); } catch (e) { /* ignore */ }
    if (me) { C.link(m[1]).then((x) => refresh(x, "センターの記録とつながりました")).catch((err) => toast(err.message)); return true; }
    pre.code = A.normCode(m[1]); setMode("email");
    return true;
  }

  // ================================================================ staff: お客様アプリ on a customer
  let dlgFor = null, lastCode = null;
  async function openApp(c) {
    dlgFor = c; lastCode = null; $("appMsg").textContent = "";
    const d = $("appDlg"); if (!d.open) d.showModal();
    $("appBody").innerHTML = `<p role="status">読み込んでいます…</p>`;
    try { if (window.LabSync && window.LabSync.saveNow) await window.LabSync.saveNow(); drawApp(await C.appState(c.id)); } catch (err) { $("appBody").innerHTML = ""; $("appMsg").textContent = err.message; }
  }
  function drawApp(s) {
    const c = dlgFor, name = esc(ST.displayName(c) || "お客様");
    let h;
    if (s.linked) {
      h = `<p class="app-st ok">✓ ${name} 様はアプリに登録しています</p>
        <dl class="app-dl">${c.appNo ? `<dt>お客様番号</dt><dd>${esc(c.appNo)}</dd>` : ""}<dt>最後のサインイン</dt><dd>${esc(jpDate(s.linked.lastLogin) || "まだ")}</dd><dt>登録</dt><dd>${esc(jpDate(s.linked.since))}</dd></dl>
        <p class="app-note">お客様は、自分の情報とボール（スタッフのメモと仕入れ値を除く）を見られます。変えることはできません。</p>
        <button type="button" class="btn danger" data-app="unlink">アプリとのつながりを解除</button>`;
    } else if (lastCode) {
      h = `<p class="app-note">このコードを ${name} 様にお渡しください。お客様アプリの登録で「招待コードをお持ちの方」に入れると、すぐに ${name} 様の記録とつながります（すでに登録済みの方は、アカウントの「招待コードを入れる」から）。</p>
        <p class="app-code" aria-label="招待コード ${esc(lastCode.code.split("").join(" "))}">${esc(lastCode.code)}</p>
        <p class="app-note">有効期限 ${esc(jpDate(lastCode.expires))}・1 回だけ使えます。</p>
        ${lastCode.link ? `<p class="app-link"><input readonly id="appLink" aria-label="招待のリンク" value="${esc(lastCode.link)}"><button type="button" class="btn" data-app="copy">リンクをコピー</button></p>` : `<a class="btn primary" href="${esc(cappMeta ? cappUrl() : cappUrl(`join=${lastCode.code}`))}" target="_blank" rel="noopener">お客様アプリを開く（試用版）<span class="sr">（新しいタブで開きます）</span></a>${cappMeta ? `<p class="app-note">お客様アプリでこのコードを入れてください。</p>` : ""}`}
        <button type="button" class="btn" data-app="revoke">招待を取り消す</button>`;
    } else if (s.invite) {
      h = `<p class="app-st">招待中（有効期限 ${esc(jpDate(s.invite.expires))}）</p>
        <p class="app-note">コードは発行したときにだけ表示されます。お客様がなくした場合は、新しく発行してください（前のコードは使えなくなります）。</p>
        <button type="button" class="btn primary" data-app="invite">新しいコードを発行</button><button type="button" class="btn" data-app="revoke">招待を取り消す</button>`;
    } else {
      h = `<p class="app-st">アプリには登録していません</p>
        <p class="app-note">お客様はアプリからいつでも登録でき、すぐに使えます（スタッフの作業はいりません）。登録すると、お客様一覧に新しいお客様として入ります。</p>
        <details class="app-more"><summary>アプリに登録済みの方の記録を、この記録にまとめる</summary>
          <p class="app-note">以前からの ${name} 様の記録と、アプリの登録でできた記録が別々になっているときに使います。アプリに出ている 6 桁のお客様番号を入れると、アプリの記録のボールとメジャーシートをこの記録に移し、アプリの記録は消えます（しなくても、お客様は使えます）。</p>
          <form class="app-no" id="appNoF" novalidate><label>お客様番号（6 桁）<input id="appNo" inputmode="numeric" autocomplete="off" maxlength="6" pattern="[0-9]*" placeholder="例：123456"></label><button type="submit" class="btn">この記録にまとめる</button></form></details>
        <details class="app-more app-inv"><summary>招待コードを渡す（特典など）</summary><p class="app-note">コードを渡すと、お客様の登録と同時にこの記録とつながります。</p><button type="button" class="btn" data-app="invite">招待コードを発行</button></details>`;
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
      }
    } catch (err) { $("appMsg").textContent = err.message; }
  });
  $("appBody").addEventListener("submit", async (e) => {
    if (e.target.id !== "appNoF" || !dlgFor) return;
    e.preventDefault();
    const c = dlgFor; $("appMsg").textContent = "";
    try { lastCode = null; drawApp(await joinByNo(c, $("appNo").value)); toast("アプリの記録をこの記録にまとめました"); }
    catch (err) { $("appMsg").textContent = err.message; }
  });
  /** The app customer with this お客様番号 joined into the record c (the server moves the data; the trial does it here). */
  async function joinByNo(c, v) {
    const no = String(v || "").replace(/\D/g, ""), label = ST.displayName(c) || "";
    if (no.length !== 6) throw new Error("お客様アプリに出ている 6 桁のお客様番号を入れてください");
    if (SERVICE) { const s = await C.joinByNo(c.id, no); await window.LabSync.pollNow(); dlgFor = P().store.customer(c.id) || c; return s; }
    const store = P().store, src = store.db.customers.find((x) => x.appNo === no);
    if (!src) throw new Error(`お客様番号 ${no} は見つかりません。番号を確かめてください`);
    if (src.id === c.id) throw new Error("この記録がそのお客様のアプリの記録です");
    const s = await C.moveLink(src.id, c.id, label);
    store.mergeCustomer(src.id, c.id);
    dlgFor = store.customer(c.id);
    return s;
  }
  $("appClose").addEventListener("click", () => $("appDlg").close());

  // ================================================================ start
  /** At page load (the customer app): a customer still signed in on this device (the service: its cookie). */
  async function boot() {
    const m = await C.me(); if (!m) return false;
    await enter(m);
    return true;
  }
  /** The customer app follows what the center does (linked, declined, the record changed) without reloading. */
  let liveT = 0;
  async function recheck() {
    if (!me) return;
    try {
      const m = await C.me(); if (!m) { await signOut(); return; }
      const before = JSON.stringify([me.main, me.shops, seen]), wasEmpty = noRecord;
      me = m; await show(shop && shop.code);
      if (before !== JSON.stringify([me.main, me.shops, seen])) window.CustomerView.render();
      if (wasEmpty && !noRecord) toast("センターの記録とつながりました");
    } catch (e) { /* offline: next time */ }
  }
  if (APP) {
    let last = 0;   // the service: every 15 s while the record is not there yet, else every minute while the page is shown
    if (SERVICE) setInterval(() => { if (me && document.visibilityState === "visible" && (noRecord || Date.now() - last > 60000)) { last = Date.now(); recheck(); } }, 15000);
    else C.exchange.onChange(() => { clearTimeout(liveT); liveT = setTimeout(recheck, 300); });
  } else if (!SERVICE) {
    // the shop's app in the trial: keeps the exchange up to date for the customer app, and shows new registrations at once
    window.LabCustomerLocal.attachShop({ exchange: C.exchange, store: P().store, shopName: () => (G.shopName && G.shopName()) || "",
      log: (a, d) => G.record(a, d), onAuto: (n) => { if (G.user()) toast(`${n} 様がお客様アプリに登録しました`); } });
  }
  window.LabCustomer = { active, handle, render, boot, signOut, openApp, emptyHtml, accountHtml, offerHtml, shopName: () => (shop && shop.name) || "", profileName: () => "", mainName: () => (me && me.main ? me.main.name : ""), noRecord: () => noRecord };
  if (APP && !SERVICE) boot().catch((e) => console.error(e));
})();
