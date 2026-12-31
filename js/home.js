/*
 * Home, the screen after sign-in: the customer (once chosen, only that customer: 別のお客様にする opens the list again,
 * 選択を外す lets go), then the work — each part saying what it does and what it holds now (NN/g "Recognition rather than
 * recall"). The main work is メジャーシート and アーセナル; 軌道予測 follows as a tool, smaller, under them. Everything appears once: who is signed in is in
 * the app bar, the customer and pattern chips of the app bar are hidden here because this page shows both.
 * The sample-data button shows only while there is no customer. Settings live in the app-bar menu (#menu).
 */
(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const visible = () => !$("wsHome").hidden;

  const row = (k, v) => `<dt>${k}</dt><dd>${v}</dd>`;
  function render() {
    const PS = window.ProShop, LA = window.LaneApp, BA = window.BallApp, ST = window.ProStore;
    const st = PS ? PS.store : null, n = st ? st.db.customers.length : 0;
    const cur = PS ? PS.current() : {}, c = cur.customer, it = cur.item;
    const p = LA ? LA.current() : null;

    $("hDemo").hidden = n > 0;

    // メジャーシート: the latest sheet of the chosen customer
    const ms = c && Array.isArray(c.measures) ? c.measures : [];
    const lastM = ms.length ? ms[ms.length - 1] : null;
    $("hsMeasure").innerHTML = c
      ? (lastM ? `最新のシート <b>${esc(lastM.date || "—")}</b>${ms.length > 1 ? `（${ms.length} 枚）` : ""}` : "まだ測っていません")
      : "お客様を選ぶと開けます";
    // アーセナル: the chosen customer's balls; its screens need one
    const all = c && st ? st.arsenalOf(c.id) : [], balls = all.length;
    const nOwned = all.filter((a) => a.status === "owned").length, nPlan = all.filter((a) => a.status === "planned").length;
    const b = it && st ? st.resolveBall(it) : null;
    $("hsDrill").innerHTML = c
      ? (balls ? `ボール <b>${balls} 個</b>（所持 ${nOwned}・これから開ける ${nPlan}）${b ? `<br>開いているボール <b>${esc([b.brand, b.name].filter(Boolean).join(" "))}</b>` : ""}` : "ボールはまだありません")
      : "お客様を選ぶと開けます";
    document.querySelector("#hsDrill + .h-acts").hidden = !c;
    document.querySelector('.h-acts [data-hgo="layout"]').hidden = !balls;

    // 2 trajectory: the pattern, the last result, the last recommendation (only when they are for this customer and pattern)
    const r = BA && BA.last ? BA.last() : null;
    const same = r && p && r.pattern === p.name && (r.cid || null) === (c ? c.id : null);
    const rec = BA && BA.lastRec ? BA.lastRec() : null;
    $("hsBall").innerHTML = (p ? row("パターン", `<canvas id="hsLaneThumb" aria-hidden="true"></canvas><span><b>${esc(p.name)}</b>・${p.distance} ft</span>`) : row("パターン", "選んでいません"))
      + row("結果", same ? `ストライク率 <b>${Math.round(r.p * 100)}%</b>（リリース ${r.lay} 枚目・スパット ${r.tgt} 枚目）` : "まだ計算していません")
      + (rec && rec.fresh ? row("おすすめ", `<b>${esc(rec.label)}</b>（${Math.round(rec.p * 100)}%）`) : "");
    if (p && LA) LA.drawThumb($("hsLaneThumb"), LA.state.grid, p.distance);

    renderPick();
  }

  // the customer. Once one is chosen, the page is about that customer only: a card with the name and 別のお客様にする /
  // 選択を外す; the list of the others opens only to switch. Pressing a name always chooses it (it never lets go).
  let switching = false;
  function renderPick() {
    const PS = window.ProShop, ST = window.ProStore, st = PS ? PS.store : null; if (!st) return;
    const cur = PS.current().customer, picking = !cur || switching;
    const q = $("hCustQ").value.trim();
    const named = st.db.customers.filter((x) => ST.displayName(x));
    $("hCur").hidden = !cur;
    if (cur) {
      const all = st.arsenalOf(cur.id), ms = Array.isArray(cur.measures) ? cur.measures.length : 0;
      $("hCur").innerHTML = `<div class="hc-who"><small>選択中のお客様</small><b>${esc(ST.displayName(cur) || "新しいお客様")} 様</b>`
        + `<span>${[esc(cur.kana || ""), `メジャーシート ${ms} 枚`, `ボール ${all.length} 個`].filter(Boolean).join("・")}</span></div>`
        + `<div class="hc-acts"><button type="button" class="btn" id="hcInfo">お客様情報</button>`
        + `<button type="button" class="btn" id="hcSwitch" aria-expanded="${switching}" aria-controls="hPicker">${switching ? "切り替えをやめる" : "別のお客様にする"}</button>`
        + `<button type="button" class="btn linkish" id="hcClear">選択を外す</button></div>`;
    }
    $("hPicker").hidden = !picking;
    if (!picking) return;
    const list = q ? st.customers(q).filter((x) => ST.displayName(x)).slice(0, 30)
      : named.slice().sort((x, y) => String(y.updatedAt || "").localeCompare(String(x.updatedAt || ""))).slice(0, 8);
    $("hCustQ").hidden = named.length < 2 && !q;
    $("hCustList").innerHTML = list.map((x) => {
      const on = cur && cur.id === x.id;
      return `<li><button type="button" class="h-cust${on ? " on" : ""}" data-cid="${esc(x.id)}" aria-current="${on ? "true" : "false"}"><b>${esc(ST.displayName(x))} 様</b><small>${[on ? "選択中" : "", esc(x.kana || ""), esc(String(x.updatedAt || "").slice(0, 10).replace(/-/g, "/"))].filter(Boolean).join("・")}</small></button></li>`;
    }).join("") + (q && !list.length ? `<li class="h-none">見つかりません</li>` : "")
      + (!q && !named.length ? `<li class="h-none">まだお客様がいません</li>` : "");
  }
  $("hCustQ").addEventListener("input", renderPick);
  // choosing a customer: the page turns to that customer; the focus goes to the first work card
  $("hCustList").addEventListener("click", (e) => {
    const t = e.target.closest("[data-cid]"); if (!t || !window.ProShop) return;
    const PS = window.ProShop, cur = PS.current().customer;
    if (!cur || cur.id !== t.dataset.cid) PS.selectCustomer(t.dataset.cid);
    switching = false; $("hCustQ").value = ""; render();
    const f = document.querySelector('.h-tasks .h-top'); if (f) f.focus();
  });
  $("hCur").addEventListener("click", (e) => {
    const PS = window.ProShop; if (!PS) return;
    if (e.target.closest("#hcInfo")) { window.LabShell.go("drill"); window.UIShell.go("customer"); return; }
    if (e.target.closest("#hcSwitch")) { switching = !switching; renderPick(); const q = $("hCustQ"); if (switching && !q.hidden) q.focus(); else $("hcSwitch").focus(); return; }
    if (e.target.closest("#hcClear")) { switching = false; PS.selectCustomer(null); render(); const n = $("hCustList").querySelector("[data-cid]"); if (n) n.focus(); }
  });
  $("hNewCust").addEventListener("click", () => {
    const PS = window.ProShop; if (!PS) return;
    const n = PS.store.addCustomer({}); PS.selectCustomer(n.id);
    window.LabShell.go("drill"); window.UIShell.go("customer");
    requestAnimationFrame(() => { const f = document.getElementById("pm_familyName"); if (f) f.focus(); });
  });

  // shortcuts: straight to a screen inside a task
  document.querySelector(".h-tasks").addEventListener("click", (e) => {
    const t = e.target.closest("[data-hgo]"); if (!t) return;
    e.preventDefault();
    const k = t.dataset.hgo, LS = window.LabShell, PS = window.ProShop;
    if (k === "measure" || k === "arsenal") { LS.goTab(k); return; }
    if (k === "arsenal-add") { LS.goTab("arsenal"); if (PS && PS.goArsenal) PS.goArsenal("add"); return; }
    if (k === "layout") { LS.go("drill"); window.UIShell.go("layout"); }
  });

  $("hDemo").addEventListener("click", () => {
    const PS = window.ProShop;
    if (PS && PS.demo) PS.demo();
    window.LabShell.go("drill");
  });
  if (window.ProShop) window.ProShop.onChange(() => { if (visible()) render(); });
  if (window.LabGate) window.LabGate.onChange(() => { if (visible()) render(); });
  if (window.LaneApp) window.LaneApp.onPattern(() => { if (visible()) requestAnimationFrame(render); });
  // ---------- settings menu (app bar): colour theme, saved on this device and applied before first paint by <head> ----------
  const menu = $("menu"), themeBox = $("mTheme");
  $("btnMenu").addEventListener("click", () => { markTheme(); menu.showModal(); });
  $("menuClose").addEventListener("click", () => menu.close());
  menu.addEventListener("click", (e) => { if (e.target === menu) menu.close(); });   // tap outside the panel
  menu.addEventListener("close", () => $("btnMenu").focus());
  const curTheme = () => document.documentElement.dataset.theme || "default";
  const markTheme = () => themeBox.querySelectorAll("[data-theme-pick]").forEach((b) => {
    const on = b.dataset.themePick === curTheme(); b.setAttribute("aria-checked", on); b.tabIndex = on ? 0 : -1; });
  const setTheme = (t) => {
    if (t === "default") delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = t;
    try { if (t === "default") localStorage.removeItem("lab.theme"); else localStorage.setItem("lab.theme", t); } catch (e) {}
    markTheme(); window.dispatchEvent(new Event("resize"));   // canvases redraw with the new colours
  };
  themeBox.addEventListener("click", (e) => { const b = e.target.closest("[data-theme-pick]"); if (b) setTheme(b.dataset.themePick); });
  themeBox.addEventListener("keydown", (e) => {   // radio group: arrows move and select
    const k = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]; if (!k) return;
    const bs = [...themeBox.querySelectorAll("[data-theme-pick]")], i = bs.findIndex((b) => b.dataset.themePick === curTheme());
    const n = bs[(i + k + bs.length) % bs.length]; setTheme(n.dataset.themePick); n.focus(); e.preventDefault();
  });
  markTheme();

  window.LabHome = { render };
  render();
})();
