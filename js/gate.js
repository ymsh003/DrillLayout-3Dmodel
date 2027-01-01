/*
 * Sign-in screen, account menu, admin screen, and the role check the other screens ask (LabGate.can / assert).
 * Accounts and roles: js/auth.js. The shell (js/shell.js) sends every route to #login until someone is signed in,
 * except #admin: the admin page is its own sign-in path (masters only) and asks a signed-in master for the password
 * again before it opens (admin mode, js/auth.js). Elements marked data-perm="<permission>" are shown only to those who
 * hold it.
 * Service mode (js/service.js): the same screens with accounts on the server — sign-in by shop ID, name and password,
 * a new shop can register when the operator allows it, and the shop's data is loaded on sign-in (LabSync).
 */
(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const A = window.LabAuth;
  const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
  const usable = (s) => { try { const k = "__t"; s.setItem(k, "1"); s.removeItem(k); return s; } catch (e) { return null; } };
  const secure = !!(window.crypto && window.crypto.subtle);
  const SV = window.LabService, SERVICE = !!(SV && SV.on), SYNC = window.LabSync;
  const firstWs = location.hash.slice(1);   // the shell may send it to #login before the server answers
  /** This page is the customer app (index.html: ?app=customer): nobody signs in as staff here. */
  const CUSTOMER_APP = window.LAB_APP === "customer";
  const random = (n) => window.crypto.getRandomValues(new Uint8Array(n));
  const device = usable(window.localStorage) || mem();
  // the trial's customer app: kept in the exchange shared with the customer app (js/exchange.js, js/customer-local.js)
  const localCustomers = !SERVICE && secure && window.LabExchange && window.LabCustomerLocal
    ? (h) => window.LabCustomerLocal.create({ exchange: window.LabExchange.browserExchange(), staff: CUSTOMER_APP ? () => null : h.staff, log: h.log, subtle: window.crypto.subtle, random, device })
    : null;
  const auth = SERVICE ? SV.createAuth() : A.createLocal({
    storage: device,
    session: usable(window.sessionStorage) || mem(),
    subtle: secure ? window.crypto.subtle : null,
    random,
    customers: localCustomers
  });
  const listeners = new Set();
  let user = CUSTOMER_APP ? null : auth.resume();
  const toast = (m) => { const t = $("toast"); if (!t) return; t.textContent = m; t.classList.add("show"); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove("show"), 2600); };

  function changed() {
    document.body.classList.toggle("role-master", !!user && user.role === "master");
    document.body.classList.toggle("signed-in", !!user);
    document.querySelectorAll("[data-perm]").forEach((el) => { el.hidden = !A.can(user, el.dataset.perm); });
    renderChip(); renderMenu();
    listeners.forEach((f) => { try { f(user); } catch (e) { console.error(e); } });
  }
  const startWs = () => { let s = "home"; try { s = localStorage.getItem("lab.start") || "home"; } catch (e) { /* ignore */ } if (s !== "last") return "home"; let w = "home"; try { w = localStorage.getItem("lab.ws") || "home"; } catch (e) { /* ignore */ } return w; };
  function enter(u, ws) {
    if (CUSTOMER_APP) return;
    user = u; lastInput = Date.now(); changed();
    $("lgPw").value = ""; $("suPw").value = ""; $("suPw2").value = "";
    if (SERVICE) SYNC.start();
    if (window.LabShell) window.LabShell.go(ws || startWs());
    checkTerms();
  }

  // ---------------------------------------------------------------- terms (service): a master agrees to each new version
  function checkTerms() {
    if (!SERVICE || !auth.termsDue()) return;
    const t = auth.terms(), d = $("termsDlg");
    const eff = /^\d{4}-\d{2}-\d{2}$/.test(t.effective || "") ? `${+t.effective.slice(0, 4)}年${+t.effective.slice(5, 7)}月${+t.effective.slice(8, 10)}日` : "";
    $("termsP").textContent = t.agreed
      ? `利用規約とプライバシーポリシーが第 ${t.current} 版に改定されました${eff ? `（${eff}施行）` : ""}。内容を確認し、店舗の管理者として同意してください。`
      : `この店舗では、まだ利用規約とプライバシーポリシー（第 ${t.current} 版）への同意が記録されていません。内容を確認し、店舗の管理者として同意してください。`;
    $("termsMsg").textContent = "";
    if (!d.open) d.showModal();
    $("termsOk").focus();
  }
  $("termsDlg").addEventListener("cancel", (e) => e.preventDefault());   // agree or sign out: Esc does not skip it
  $("termsOk").addEventListener("click", async () => {
    $("termsOk").disabled = true;
    try { await auth.agreeTerms(); $("termsDlg").close(); toast("同意を記録しました"); if (document.body.dataset.ws === "admin") renderAdmin(); }
    catch (err) { $("termsMsg").textContent = err.message; }
    finally { $("termsOk").disabled = false; }
  });
  $("termsOut").addEventListener("click", () => { $("termsDlg").close(); signOut(); });
  function signOut(msg) {
    auth.signOut(); user = null;
    if (SERVICE) SYNC.stop();
    if (window.ProShop) window.ProShop.selectCustomer(null);   // the next person does not see the last customer
    const m = $("menu"); if (m && m.open) m.close();
    const td = $("termsDlg"); if (td && td.open) td.close();
    changed(); renderLogin();
    if (window.LabShell) window.LabShell.go("login");
    if (msg) $("lgMsg").textContent = msg;
  }

  // ---------------------------------------------------------------- sign-in screen
  let pick = null, signupOpen = false;
  function renderLoginService() {
    const cfg = auth.config(), canSignup = cfg.signup !== "closed";
    if (!canSignup) signupOpen = false;
    document.querySelectorAll("#wsLogin .svc").forEach((el) => { el.hidden = false; });
    $("lgShop").hidden = true; $("lgUsersF").hidden = true; $("lgPwL").hidden = false; $("lgGo").disabled = false;
    $("lgSetup").hidden = !signupOpen; $("lgForm").hidden = signupOpen; $("lgAdmin").hidden = signupOpen;
    $("lgSignup").hidden = !canSignup; $("suSignupL").hidden = cfg.signup !== "code";
    $("lgH").textContent = signupOpen ? "新しい店舗を登録" : "サインイン";
    document.querySelector("#lgSetup h2").textContent = "店舗と最初の管理者を登録します";
    document.querySelector("#lgSetup .lg-note").textContent = "店舗 ID はサインインのたびに使います。管理者はスタッフのアカウントを作り、お客様の削除やデータの書き出しができます。";
    if (!$("lgCode").value) $("lgCode").value = auth.lastShopCode();
  }
  function renderLogin() {
    if (SERVICE) { renderLoginService(); return; }
    const shop = auth.shop.name;
    $("lgShop").textContent = shop || "";
    $("lgShop").hidden = !shop;
    const setup = auth.needsSetup();
    $("lgSetup").hidden = !setup; $("lgForm").hidden = setup; $("lgAdmin").hidden = setup;
    $("lgH").textContent = setup ? "はじめに" : "サインイン";
    if (!secure) { const m = setup ? $("suMsg") : $("lgMsg"); m.textContent = "この接続ではパスワードを安全に扱えないため、サインインできません（https で開いてください）"; }
    if (setup) return;
    const us = auth.users().filter((u) => !u.disabled);
    if (pick && !us.some((u) => u.id === pick)) pick = null;
    if (!pick && us.length === 1) pick = us[0].id;
    $("lgUsers").innerHTML = us.map((u) => `<label class="lg-u"><input type="radio" name="lgUser" value="${esc(u.id)}"${u.id === pick ? " checked" : ""}><span class="lg-av" aria-hidden="true">${esc(u.name.slice(0, 1))}</span><b>${esc(u.name)}</b><small>${A.ROLES[u.role]}</small></label>`).join("");
    $("lgPwL").hidden = !pick; $("lgGo").disabled = !pick;
  }
  $("lgUsers").addEventListener("change", (e) => {
    if (e.target.name !== "lgUser") return;
    pick = e.target.value; $("lgMsg").textContent = ""; $("lgPwL").hidden = false; $("lgGo").disabled = false; $("lgPw").focus();
  });
  $("lgForm").addEventListener("submit", async (e) => {
    e.preventDefault(); if (!SERVICE && !pick) return;
    $("lgGo").disabled = true; $("lgMsg").textContent = "";
    try { enter(SERVICE ? await auth.signIn($("lgCode").value, $("lgName").value, $("lgPw").value) : await auth.signIn(pick, $("lgPw").value)); }
    catch (err) { $("lgMsg").textContent = err.message; $("lgPw").select(); }
    finally { $("lgGo").disabled = !SERVICE && !pick; }
  });
  $("lgSetup").addEventListener("submit", async (e) => {
    e.preventDefault();
    const msg = $("suMsg"); msg.textContent = "";
    if ($("suPw").value !== $("suPw2").value) { msg.textContent = "確認のパスワードが一致しません"; return; }
    try {
      if (SERVICE) {
        if (!$("suAgree").checked) { msg.textContent = "利用規約とプライバシーポリシーを確認し、同意のチェックを入れてください"; $("suAgree").focus(); return; }
        enter(await auth.signup({ shopCode: $("suCode").value, shopName: $("suShop").value, name: $("suName").value, password: $("suPw").value, signupCode: $("suSignup").value, agree: true }));
        signupOpen = false; $("suAgree").checked = false;
      }
      else enter(await auth.setup({ shopName: $("suShop").value, name: $("suName").value, password: $("suPw").value }));
    }
    catch (err) { msg.textContent = err.message; }
  });
  $("lgSignup").addEventListener("click", (e) => { e.preventDefault(); signupOpen = true; renderLogin(); $("suCode").focus(); });
  $("suBack").addEventListener("click", (e) => { e.preventDefault(); signupOpen = false; renderLogin(); $("lgCode").focus(); });

  // ---------------------------------------------------------------- idle sign-out (the shop's setting, 30 min by default)
  let lastInput = Date.now(), lastTouch = 0;
  let lastAdm = 0;
  const seen = () => {
    lastInput = Date.now(); if (user && lastInput - lastTouch > 15000) { lastTouch = lastInput; auth.touch(); }
    if (document.body.dataset.ws === "admin" && lastInput - lastAdm > 5000 && auth.elevated()) { lastAdm = lastInput; auth.touchAdmin(); }
  };
  ["pointerdown", "keydown", "wheel"].forEach((t) => document.addEventListener(t, seen, { passive: true, capture: true }));
  setInterval(() => { if (user && auth.idleExpired(lastInput)) signOut("しばらく操作がなかったため、サインアウトしました"); }, 20000);
  // admin mode: the time left on the page, and the page locked again when it runs out
  let wasElevated = false;
  setInterval(() => {
    if (document.body.dataset.ws !== "admin") return;
    const el = auth.elevated();
    if (wasElevated && !el) renderAdmin(`${A.ELEV_MS / 60000} 分操作がなかったため、管理者ページを閉じました。続けるにはパスワードを入れてください。`);
    else if (el) tick();
  }, 5000);

  // ---------------------------------------------------------------- app bar chip and the account part of the settings menu
  function renderChip() {
    const b = $("abUser"); if (!b) return;
    b.hidden = !user;
    if (user) { b.innerHTML = `<span class="lg-av" aria-hidden="true">${esc(user.name.slice(0, 1))}</span><span class="t"><b>${esc(user.name)}</b><small>${A.ROLES[user.role]}</small></span><span class="sr">の設定</span>`; b.removeAttribute("aria-label"); }
  }
  function renderMenu() {
    if (!$("mWho")) return;
    $("mAcct").hidden = !user; if (!user) return;
    const shop = auth.shop.name;
    $("mWho").innerHTML = `<b>${esc(user.name)}</b>（${A.ROLES[user.role]}）${shop ? `<br><small>${esc(shop)}</small>` : ""}`;
    $("mAdmin").hidden = !A.can(user, "users.manage");
    $("mLegal").hidden = !SERVICE;
    let s = "home"; try { s = localStorage.getItem("lab.start") || "home"; } catch (e) { /* ignore */ }
    $("mStart").querySelectorAll("[data-start]").forEach((x) => { const on = x.dataset.start === s; x.setAttribute("aria-checked", on); x.tabIndex = on ? 0 : -1; });
  }
  $("abUser").addEventListener("click", () => $("btnMenu").click());
  $("mSignOut").addEventListener("click", () => signOut());
  $("mAdmin").addEventListener("click", () => { $("menu").close(); window.LabShell.go("admin"); });
  $("adEnd").addEventListener("click", () => { auth.leaveAdmin(); window.LabShell.go("home"); });
  $("mPwBtn").addEventListener("click", () => { const f = $("mPw"), on = f.hidden; f.hidden = !on; $("mPwBtn").setAttribute("aria-expanded", on); if (on) $("mPwOld").focus(); });
  $("mPw").addEventListener("submit", async (e) => {
    e.preventDefault(); const m = $("mPwMsg");
    try { await auth.changeOwnPassword($("mPwOld").value, $("mPwNew").value); m.textContent = "変更しました"; m.className = "msg ok"; $("mPwOld").value = ""; $("mPwNew").value = ""; }
    catch (err) { m.textContent = err.message; m.className = "msg err"; }
  });
  const setStart = (v) => { try { localStorage.setItem("lab.start", v); } catch (e) { /* ignore */ } renderMenu(); };
  $("mStart").addEventListener("click", (e) => { const b = e.target.closest("[data-start]"); if (b) setStart(b.dataset.start); });
  $("mStart").addEventListener("keydown", (e) => {
    if (!/^Arrow/.test(e.key)) return; e.preventDefault();
    const bs = [...$("mStart").querySelectorAll("[data-start]")], i = bs.findIndex((b) => b.getAttribute("aria-checked") === "true");
    const n = bs[(i + 1) % bs.length]; setStart(n.dataset.start); n.focus();
  });

  // ---------------------------------------------------------------- admin screen
  const fmt = (iso) => {   // the device's local time (records are kept in UTC)
    const d = iso ? new Date(iso) : null; if (!d || isNaN(d)) return "—";
    const p = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}/${p(d.getMonth() + 1)}/${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
  };
  const armedAt = new Map();
  /** Two presses within 4 s for anything that cannot be undone (sandboxed viewers may block confirm()). */
  function twice(btn, key, label, act) {
    if (armedAt.get(key) > Date.now() - 4000) { armedAt.delete(key); act(); return; }
    armedAt.set(key, Date.now()); const old = btn.textContent; btn.textContent = label; btn.classList.add("bad");
    setTimeout(() => { if (btn.isConnected) { btn.textContent = old; btn.classList.remove("bad"); } }, 4000);
  }
  // the gate: sign in as a master (not signed in, or a staff account), or the master's password again
  let adPick = null;
  function renderGate(msg) {
    const me = !!user && user.role === "master", masters = auth.users().filter((u) => u.role === "master" && !u.disabled);
    const setup = auth.needsSetup();
    $("adGateH").textContent = me ? "パスワードの確認" : "管理者サインイン";
    $("adGateNote").textContent = setup ? "まだアカウントがありません。最初の管理者は通常のサインイン画面で登録します。"
      : me ? `${user.name} さん、管理者ページに入るためにパスワードをもう一度入れてください。このページで ${A.ELEV_MS / 60000} 分操作がないと、もう一度聞きます。`
      : user ? `このページは管理者だけが使えます。いまは ${user.name}（${A.ROLES[user.role]}）でサインインしています。管理者でサインインすると、そのアカウントに切り替わります。`
      : "アカウントの管理、店舗の設定、データの書き出し・読み込み、操作の記録は、管理者のアカウントでここから行います。";
    $("adGateUsersF").hidden = me || setup || SERVICE;
    $("adGateSvc").hidden = me || !SERVICE;
    if (SERVICE && !me) {
      if (!$("adGateCode").value) $("adGateCode").value = auth.shop.code || auth.lastShopCode();
      $("adGatePwL").hidden = false; $("adGateGo").hidden = false; $("adGateGo").disabled = false;
      $("adGateMsg").textContent = msg || "";
      $("adGateLinks").innerHTML = user ? '<a href="#home">‹ ホームへ戻る</a>' : '<a href="#login">‹ スタッフのサインインへ</a>';
      $("adGatePw").value = "";
      return;
    }
    if (!me) {
      if (adPick && !masters.some((u) => u.id === adPick)) adPick = null;
      if (!adPick && masters.length === 1) adPick = masters[0].id;
      $("adGateUsers").innerHTML = masters.map((u) => `<label class="lg-u"><input type="radio" name="adUser" value="${esc(u.id)}"${u.id === adPick ? " checked" : ""}><span class="lg-av" aria-hidden="true">${esc(u.name.slice(0, 1))}</span><b>${esc(u.name)}</b><small>${A.ROLES[u.role]}</small></label>`).join("");
    }
    $("adGatePwL").hidden = setup || (!me && !adPick); $("adGateGo").hidden = setup; $("adGateGo").disabled = !me && !adPick;
    $("adGateMsg").textContent = msg || "";
    $("adGateLinks").innerHTML = user ? '<a href="#home">‹ ホームへ戻る</a>' : '<a href="#login">‹ スタッフのサインインへ</a>';
    $("adGatePw").value = "";
  }
  $("adGateUsers").addEventListener("change", (e) => {
    if (e.target.name !== "adUser") return;
    adPick = e.target.value; $("adGateMsg").textContent = ""; $("adGatePwL").hidden = false; $("adGateGo").disabled = false; $("adGatePw").focus();
  });
  $("adGateForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const me = !!user && user.role === "master", pw = $("adGatePw").value;
    if (!me && !adPick && !SERVICE) return;
    $("adGateGo").disabled = true; $("adGateMsg").textContent = "";
    try {
      if (me) await auth.elevate(pw);
      else {
        const switching = !!user;
        if (switching && SERVICE) { auth.signOut(); SYNC.stop(); }
        user = SERVICE ? await auth.signIn($("adGateCode").value, $("adGateName").value, pw, { admin: true }) : await auth.signIn(adPick, pw, { admin: true });
        lastInput = Date.now();
        if (switching && window.ProShop) window.ProShop.selectCustomer(null);   // the last person's customer is not carried over
        changed();
        if (SERVICE) { SYNC.start(); checkTerms(); }
      }
      await renderAdmin(); const t = document.querySelector("#adTabs [aria-pressed=true]"); if (t) t.focus();
    } catch (err) { $("adGateMsg").textContent = err.message; $("adGatePw").select(); }
    finally { $("adGateGo").disabled = false; }
  });
  function tick() {
    const left = Math.ceil(auth.elevatedLeft() / 60000);
    $("adLeft").textContent = `操作がないと ${left} 分で閉じます`;
  }
  let adTab = "users";
  $("adTabs").addEventListener("click", (e) => { const b = e.target.closest("[data-adtab]"); if (!b) return; adTab = b.dataset.adtab; showTab(); });
  function showTab() {
    document.querySelectorAll("#adTabs [data-adtab]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.adtab === adTab)));
    document.querySelectorAll("#adBody [data-adpane]").forEach((p) => { p.hidden = p.dataset.adpane !== adTab; });
  }
  async function renderAdmin(msg) {
    const el = auth.elevated();
    wasElevated = el;
    $("adGate").hidden = el; $("adBody").hidden = !el; $("adMode").hidden = !el;
    $("adShopLbl").textContent = auth.shop.name || "";
    if (!el) { renderGate(msg); return; }
    $("adWho").innerHTML = `<b>${esc(user.name)}</b>（管理者）`; tick(); showTab();
    let us = auth.users(), log = [];
    try { if (SERVICE) us = await auth.loadUsers(); log = await auth.log(); }
    catch (err) { if (!auth.elevated()) { renderAdmin(err.message); return; } adMsg("adMsg", err.message, false); }
    const permCell = (u) => u.role === "master" ? `<small>すべてできます</small>`
      : Object.entries(A.GRANTABLE).map(([k, v]) => `<label class="ad-grant"><input type="checkbox" data-act="perm" value="${k}"${A.permsOf(u.perms).includes(k) ? " checked" : ""}> ${esc(v)}</label>`).join("");
    $("adUsers").innerHTML = `<thead><tr><th scope="col">名前</th><th scope="col">権限</th><th scope="col">追加の権限</th><th scope="col">最後のサインイン</th><th scope="col"><span class="sr">操作</span></th></tr></thead><tbody>${us.map((u) => `
      <tr data-uid="${esc(u.id)}"${u.disabled ? ' class="off"' : ""}>
        <th scope="row">${esc(u.name)}${u.id === user.id ? " <small>（自分）</small>" : ""}${u.disabled ? " <small>（停止中）</small>" : ""}</th>
        <td><select data-act="role" aria-label="${esc(u.name)} の権限">${Object.entries(A.ROLES).map(([k, v]) => `<option value="${k}"${k === u.role ? " selected" : ""}>${v}</option>`).join("")}</select></td>
        <td><fieldset class="ad-grants"><legend class="sr">${esc(u.name)} の追加の権限</legend>${permCell(u)}</fieldset></td>
        <td>${fmt(u.lastLogin)}</td>
        <td><div class="acts"><button type="button" class="btn" data-act="pw">パスワード再設定</button>${u.id === user.id ? "" : `<button type="button" class="btn" data-act="off">${u.disabled ? "再開" : "停止"}</button><button type="button" class="btn" data-act="del">削除</button>`}</div></td>
      </tr>`).join("")}</tbody>`;
    $("adPerms").innerHTML = Object.values(A.MASTER_ONLY).map((t) => `<li>${esc(t)}</li>`).join("");
    $("adGrants").innerHTML = Object.values(A.GRANTABLE).map((t) => `<li>${esc(t)}</li>`).join("");
    $("adShopName").value = auth.shop.name || ""; $("adIdle").value = auth.shop.idleMin || 30;
    $("adTermsBox").hidden = !SERVICE;
    if (SERVICE) {
      const t = auth.terms() || {};
      $("adTerms").textContent = t.agreed
        ? `第 ${t.agreed} 版に、${fmt(t.agreedAt)} ${t.agreedBy || ""} さんが同意しています。${t.agreed !== t.current ? `（最新は第 ${t.current} 版です）` : ""}`
        : "同意の記録がありません。";
      $("adDataNote").textContent = "お客様・メジャーシート・ボールのデータはサーバーに保存され、毎日バックアップされます。書き出したファイルは個人情報を含むので、取り扱いに注意してください。";
    }
    $("adLog").innerHTML = `<thead><tr><th scope="col">日時</th><th scope="col">だれが</th><th scope="col">内容</th></tr></thead><tbody>${log.slice(0, 100).map((l) => `<tr><td>${fmt(l.at)}</td><td>${esc(l.by)}</td><td>${esc(l.action)}${l.detail ? `：${esc(l.detail)}` : ""}</td></tr>`).join("")}</tbody>`;
  }
  const adMsg = (id, t, ok = true) => { $(id).textContent = t; $(id).className = "msg " + (ok ? "ok" : "err"); };
  $("adUsers").addEventListener("change", async (e) => {
    const pc = e.target.closest("[data-act=perm]");
    if (pc) {
      const tr = pc.closest("tr"), id = tr.dataset.uid, name = tr.querySelector("th").firstChild.textContent;
      const perms = [...tr.querySelectorAll("[data-act=perm]:checked")].map((x) => x.value);
      try { await auth.setPerms(id, perms); user = auth.current(); adMsg("adMsg", `${name} の権限を変えました`); changed(); }
      catch (err) { adMsg("adMsg", err.message, false); }
      renderAdmin(); return;
    }
    const s = e.target.closest("[data-act=role]"); if (!s) return;
    const id = s.closest("tr").dataset.uid;
    try { await auth.setRole(id, s.value); user = auth.current(); adMsg("adMsg", "権限を変えました"); changed(); if (!A.can(user, "users.manage")) { auth.leaveAdmin(); window.LabShell.go("home"); return; } }
    catch (err) { adMsg("adMsg", err.message, false); }
    renderAdmin();
  });
  $("adUsers").addEventListener("click", async (e) => {
    const b = e.target.closest("[data-act]"); if (!b || b.tagName === "SELECT") return;
    const tr = b.closest("tr"), id = tr.dataset.uid, u = auth.users().find((x) => x.id === id);
    try {
      if (b.dataset.act === "off") { await auth.setDisabled(id, !u.disabled); adMsg("adMsg", u.disabled ? `${u.name} を再開しました` : `${u.name} を停止しました`); renderAdmin(); }
      if (b.dataset.act === "del") twice(b, "del" + id, "もう一度押すと削除", async () => { try { await auth.removeUser(id); adMsg("adMsg", `${u.name} を削除しました`); } catch (err) { adMsg("adMsg", err.message, false); } renderAdmin(); });
      if (b.dataset.act === "pw") {
        const cell = b.closest(".acts");
        if (cell.querySelector("form")) return;
        const f = document.createElement("form"); f.className = "ad-pw"; f.noValidate = true;
        f.innerHTML = `<label>新しいパスワード<input type="text" autocomplete="off" required></label><button type="submit" class="btn primary">設定</button>`;
        cell.appendChild(f); f.querySelector("input").focus();
        f.addEventListener("submit", async (ev) => { ev.preventDefault(); try { await auth.resetPassword(id, f.querySelector("input").value); adMsg("adMsg", `${u.name} のパスワードを再設定しました`); renderAdmin(); } catch (err) { adMsg("adMsg", err.message, false); } });
      }
    } catch (err) { adMsg("adMsg", err.message, false); }
  });
  $("adAdd").addEventListener("submit", async (e) => {
    e.preventDefault();
    try { const u = await auth.addUser({ name: $("adName").value, role: $("adRole").value, password: $("adPw").value }); adMsg("adMsg", `${u.name}（${A.ROLES[u.role]}）を追加しました`); $("adName").value = ""; $("adPw").value = ""; renderAdmin(); }
    catch (err) { adMsg("adMsg", err.message, false); }
  });
  $("adShop").addEventListener("submit", async (e) => {
    e.preventDefault();
    try { await auth.setShop({ name: $("adShopName").value, idleMin: $("adIdle").value }); adMsg("adShopMsg", "保存しました"); renderAdmin(); renderMenu(); }
    catch (err) { adMsg("adShopMsg", err.message, false); }
  });
  $("adExport").addEventListener("click", async () => {
    try {
      if (SERVICE) {   // the server's copy (all of the shop's data), recorded there
        const data = await auth.exportData(), a = document.createElement("a");
        a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
        a.download = `bowling-lab-${auth.shop.code}-${new Date().toISOString().slice(0, 10)}.json`;
        document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
        toast("書き出しました（個人情報を含むので取り扱いに注意）");
      } else { window.ProShop.exportData(); auth.record("全データを書き出し"); }
      renderAdmin();
    } catch (err) { adMsg("adDataMsg", err.message, false); }
  });
  $("adImp").addEventListener("change", async (e) => {
    const f = e.target.files[0]; if (!f) return;
    if (SERVICE) {
      try {
        let data; try { data = JSON.parse(await f.text()); } catch (err) { throw new Error("読み込めませんでした（JSON の形式を確認してください）"); }
        const r = await auth.importData(data, $("adImpReplace").checked);
        await SYNC.reload();
        adMsg("adDataMsg", `読み込みました：お客様 ${r.customers}・ボール ${r.balls}・アーセナル ${r.arsenal}・パターン ${r.patterns}`); renderAdmin();
      } catch (err) { adMsg("adDataMsg", err.message, false); }
      e.target.value = ""; return;
    }
    try { const r = await window.ProShop.importData(f, $("adImpReplace").checked); auth.record($("adImpReplace").checked ? "データを読み込んで入れ替え" : "データを読み込み", `お客様 ${r.customers}`); adMsg("adDataMsg", `読み込みました：お客様 ${r.customers}・ボール ${r.balls}・アーセナル ${r.arsenal}`); renderAdmin(); }
    catch (err) { adMsg("adDataMsg", err.message || "読み込めませんでした（JSON の形式を確認してください）", false); }
    e.target.value = "";
  });

  window.LabGate = {
    user: () => user,
    shopName: () => (auth.shop && auth.shop.name) || "",
    can: (p) => A.can(user, p),
    /** Throws (and says so) when the signed-in account may not do this; the store calls it before destructive changes. */
    assert(p) {
      const m = !A.can(user, p) ? A.denyText(p) : A.ADMIN_PAGE[p] && !auth.elevated() ? "管理者ページでパスワードを入れ直してください" : "";
      if (!m) return true; toast(m); throw new Error(m);
    },
    leaveAdmin: () => auth.leaveAdmin(),
    record: (action, detail) => auth.record(action, detail),
    shop: () => auth.shop,
    onChange: (f) => { listeners.add(f); return () => listeners.delete(f); },
    renderLogin, renderAdmin, signOut,
    /** The customer app's accounts (js/customer-app.js): the trial's exchange, or the server. */
    customers: auth.customers,
    /** "customer" on the customer app's page, else "staff". */
    app: CUSTOMER_APP ? "customer" : "staff"
  };
  renderLogin();
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", changed, { once: true }); else changed();

  // ---------------------------------------------------------------- service mode: the session is on the server
  if (SERVICE) {
    const envM = document.querySelector('meta[name="lab-env"]');   // a test environment (server: APP_ENV)
    if (envM) { const b = $("envBand"); b.textContent = `${envM.content}：実在のお客様の情報は入れないでください。データは予告なく初期化されます。`; b.hidden = false; }
    document.documentElement.classList.add("booting");   // no flash of the sign-in screen while the server answers
    const ready = () => document.documentElement.classList.remove("booting");
    setTimeout(ready, 4000);
    SV.onUnauthorized(() => { if (user) signOut("サインインの期限が切れました。もう一度サインインしてください"); });
    SYNC.onState((st) => {
      const el = $("abSync"); if (!el) return;
      el.hidden = st === "idle"; el.dataset.s = st;
      el.textContent = { pending: "保存待ち", saving: "保存中…", saved: "保存済み", offline: "未保存・再接続中" }[st] || "";
    });
    const boot = async () => {
      if (CUSTOMER_APP) { await auth.loadConfig(); await window.LabCustomer.boot().catch(() => false); ready(); return; }
      const u = await auth.boot();
      renderLogin();
      if (u) enter(u, firstWs && firstWs !== "login" ? firstWs : startWs());
      else if (firstWs === "admin" && window.LabShell) window.LabShell.go("admin");
      ready();
    };
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot, { once: true }); else setTimeout(boot, 0);
  }
})();
