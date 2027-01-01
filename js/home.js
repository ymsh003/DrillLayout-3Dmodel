/*
 * Home, the screen after sign-in (staff): three tiles in the order of the work — お客様 (register / choose; once chosen,
 * only that customer: 別のお客様にする opens the list again, 選択を外す lets go, お客様の画面を見る previews the customer app),
 * メジャーシート and アーセナル — each saying what it holds now (NN/g "Recognition rather than recall"). Nothing else:
 * 軌道予測 and 在庫 are in the app bar. Who is signed in is in the app bar; its customer chip is hidden here.
 * The sample-data button shows only while there is no customer. Settings live in the app-bar menu (#menu).
 */
(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const visible = () => !$("wsHome").hidden;

  function render() {
    const PS = window.ProShop, ST = window.ProStore;
    const st = PS ? PS.store : null, n = st ? st.db.customers.length : 0;
    const cur = PS ? PS.current() : {}, c = cur.customer, it = cur.item;
    $("hDemo").hidden = n > 0;
    document.querySelectorAll(".h-tile:not(.h-t-cust)").forEach((t) => {
      t.classList.toggle("h-off", !c);
      const a = t.querySelector("a.h-top"); a.setAttribute("aria-disabled", String(!c)); if (!c) a.tabIndex = -1; else a.removeAttribute("tabindex");
    });

    // メジャーシート: the latest sheet of the chosen customer
    const ms = c && Array.isArray(c.measures) ? c.measures : [];
    const lastM = ms.length ? ms[ms.length - 1] : null;
    $("hsMeasure").innerHTML = c
      ? (lastM ? `最新 <b>${esc(lastM.date || "—")}</b>${ms.length > 1 ? `（${ms.length} 枚）` : ""}` : "まだ測っていません")
      : "お客様を選ぶと開けます";
    $("hMeasureActs").hidden = !c;
    $("hMeasureActs").querySelector("button").textContent = lastM ? "開く" : "測る";
    // アーセナル: the chosen customer's balls
    const all = c && st ? st.arsenalOf(c.id) : [], balls = all.length;
    const nOwned = all.filter((a) => a.status === "owned").length, nPlan = all.filter((a) => a.status === "planned").length;
    const b = it && st ? st.resolveBall(it) : null;
    $("hsDrill").innerHTML = c
      ? (balls ? `<b>${balls} 個</b>（所持 ${nOwned}・これから開ける ${nPlan}）${b ? `<br>開いているボール <b>${esc([b.brand, b.name].filter(Boolean).join(" "))}</b>` : ""}` : "ボールはまだありません")
      : "お客様を選ぶと開けます";
    $("hArsenalActs").hidden = !c;
    $("hArsenalActs").querySelector('[data-hgo="layout"]').hidden = !balls;
    renderPick();
  }

  // the customer. Once one is chosen, the page is about that customer only: the first tile holds the name and its
  // actions; the list opens only to switch (別のお客様にする). Pressing a name always chooses it (it never lets go).
  let switching = false;
  function renderPick() {
    const PS = window.ProShop, ST = window.ProStore, st = PS ? PS.store : null; if (!st) return;
    const cur = PS.current().customer, picking = !cur || switching;
    const q = $("hCustQ").value.trim();
    const named = st.db.customers.filter((x) => ST.displayName(x));
    if (cur) {
      const all = st.arsenalOf(cur.id), ms = Array.isArray(cur.measures) ? cur.measures.length : 0;
      $("hCur").innerHTML = `<div class="hc-who"><b>${esc(ST.displayName(cur) || "新しいお客様")} 様</b>`
        + `<span>${[esc(cur.kana || ""), `シート ${ms} 枚`, `ボール ${all.length} 個`].filter(Boolean).join("・")}</span></div>`
        + `<div class="hc-acts"><button type="button" class="btn" id="hcInfo">お客様情報</button>`
        + `<button type="button" class="btn hc-view" id="hcView">お客様の画面を見る</button>`
        + (window.LabCustomer ? `<button type="button" class="btn" id="hcApp" aria-haspopup="dialog">お客様アプリ</button>` : "")
        + `<button type="button" class="btn" id="hcSwitch" aria-expanded="${switching}" aria-controls="hPicker">${switching ? "切り替えをやめる" : "別のお客様にする"}</button>`
        + `<button type="button" class="btn linkish" id="hcClear">選択を外す</button></div>`;
    } else {
      $("hCur").innerHTML = "";
    }
    // no customer chosen: the list is the page (the work cards need a customer); switching: the list opens above them
    $("wsHome").classList.toggle("no-cust", !cur);
    $("hPicker").hidden = !picking;
    $("hPickH").textContent = cur ? "別のお客様にする" : "お客様を選ぶ";
    $("hPickClose").hidden = !cur;
    if (!picking) return;
    const list = q ? st.customers(q).filter((x) => ST.displayName(x)).slice(0, 30)
      : named.slice().sort((x, y) => String(y.updatedAt || "").localeCompare(String(x.updatedAt || ""))).slice(0, 12);
    $("hCustQ").hidden = named.length < 2 && !q;
    $("hCustList").innerHTML = list.map((x) => {
      const on = cur && cur.id === x.id;
      return `<li><button type="button" class="h-cust${on ? " on" : ""}" data-cid="${esc(x.id)}" aria-current="${on ? "true" : "false"}"><b>${esc(ST.displayName(x))} 様</b><small>${[on ? "選択中" : "", esc(x.kana || ""), esc(String(x.updatedAt || "").slice(0, 10).replace(/-/g, "/"))].filter(Boolean).join("・")}</small></button></li>`;
    }).join("") + (q && !list.length ? `<li class="h-none">見つかりません</li>` : "")
      + (!q && !named.length ? `<li class="h-none">まだお客様がいません。「＋ 新しいお客様を登録」から始めます。</li>` : "");
  }
  $("hCustQ").addEventListener("input", renderPick);
  // choosing a customer: the page turns to that customer; the focus goes to the first work card
  $("hCustList").addEventListener("click", (e) => {
    const t = e.target.closest("[data-cid]"); if (!t || !window.ProShop) return;
    const PS = window.ProShop, cur = PS.current().customer;
    if (!cur || cur.id !== t.dataset.cid) PS.selectCustomer(t.dataset.cid);
    switching = false; $("hCustQ").value = ""; render();
    const f = document.querySelector('.h-tile:not(.h-t-cust) a.h-top'); if (f) f.focus();
  });
  $("hCur").addEventListener("click", (e) => {
    const PS = window.ProShop; if (!PS) return;
    if (e.target.closest("#hcInfo")) { window.LabShell.go("drill"); window.UIShell.go("customer"); return; }
    if (e.target.closest("#hcView")) { window.LabShell.go("me"); return; }
    if (e.target.closest("#hcApp")) { const c = window.ProShop.current().customer; if (c) window.LabCustomer.openApp(c); return; }
    if (e.target.closest("#hcSwitch")) { switching = !switching; renderPick(); const q = $("hCustQ"); if (switching && !q.hidden) q.focus(); else $("hcSwitch").focus(); return; }
    if (e.target.closest("#hcClear")) { switching = false; PS.selectCustomer(null); render(); const n = $("hCustList").querySelector("[data-cid]"); if (n) n.focus(); }
  });
  $("hPickClose").addEventListener("click", () => { switching = false; renderPick(); const b = $("hcSwitch"); if (b) b.focus(); });
  $("hNewCust").addEventListener("click", () => {
    const PS = window.ProShop; if (!PS) return;
    const n = PS.store.addCustomer({}); PS.selectCustomer(n.id);
    window.LabShell.go("drill"); window.UIShell.go("customer");
    requestAnimationFrame(() => { const f = document.getElementById("pm_familyName"); if (f) f.focus(); });
  });

  // shortcuts: straight to a screen inside a task
  document.querySelector(".h-flow").addEventListener("click", (e) => {
    const t = e.target.closest("[data-hgo]"); if (!t) return;
    e.preventDefault();
    if (t.closest(".h-off")) return;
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
