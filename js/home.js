/*
 * Home, the screen after sign-in: ① choose the customer (recent ones first, or search), ② choose the work — the two
 * tasks, each saying what it does and what is chosen now (NN/g "Recognition rather than recall"), with shortcuts.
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

    // 1 customer and drill: who, how many balls, the ball open now
    const balls = c && st ? st.arsenalOf(c.id).length : 0;
    const b = it && st ? st.resolveBall(it) : null;
    $("hsDrill").innerHTML = c
      ? row("お客様", `<b>${esc(ST.displayName(c) || "新しいお客様")} 様</b>`) + row("ボール", balls ? `${balls} 個${b ? `（開いている：${esc([b.brand, b.name].filter(Boolean).join(" "))}）` : ""}` : "まだありません")
      : row("お客様", n ? `選んでいません（登録 ${n} 名）` : "まだ登録がありません");

    // 2 trajectory: the pattern, the last result, the last recommendation (only when they are for this customer and pattern)
    const r = BA && BA.last ? BA.last() : null;
    const same = r && p && r.pattern === p.name && (r.cid || null) === (c ? c.id : null);
    const rec = BA && BA.lastRec ? BA.lastRec() : null;
    $("hsBall").innerHTML = (p ? row("パターン", `<canvas id="hsLaneThumb" aria-hidden="true"></canvas><span><b>${esc(p.name)}</b>・${p.distance} ft</span>`) : row("パターン", "選んでいません"))
      + row("結果", same ? `ストライク率 <b>${Math.round(r.p * 100)}%</b>（リリース ${r.lay} 枚目・スパット ${r.tgt} 枚目）` : "まだ計算していません")
      + (rec && rec.fresh ? row("おすすめ", `<b>${esc(rec.label)}</b>（${Math.round(rec.p * 100)}%）`) : "");
    if (p && LA) LA.drawThumb($("hsLaneThumb"), LA.state.grid, p.distance);

    // greeting: who is signed in, at which shop
    const G = window.LabGate, u = G && G.user(), shop = G ? G.shop().name : "";
    $("hHello").innerHTML = u ? `<b>${esc(u.name)}</b> さん（${u.role === "master" ? "管理者" : "スタッフ"}）${shop ? `・${esc(shop)}` : ""}` : "";
    renderPick();
  }

  // ① the customer: with no search, the eight touched last; with a search, every match (up to 30)
  function renderPick() {
    const PS = window.ProShop, ST = window.ProStore, st = PS ? PS.store : null; if (!st) return;
    const q = $("hCustQ").value.trim(), cur = PS.current().customer;
    const named = st.db.customers.filter((x) => ST.displayName(x));
    const list = q ? st.customers(q).filter((x) => ST.displayName(x)).slice(0, 30)
      : named.slice().sort((x, y) => String(y.updatedAt || "").localeCompare(String(x.updatedAt || ""))).slice(0, 8);
    $("hCustQ").hidden = named.length < 2 && !q;
    $("hCustList").innerHTML = list.map((x) => {
      const n = st.arsenalOf(x.id).length, on = cur && cur.id === x.id;
      return `<li><button type="button" class="h-cust${on ? " on" : ""}" data-cid="${esc(x.id)}" aria-pressed="${!!on}"><b>${esc(ST.displayName(x))} 様</b><small>${[esc(x.kana || ""), n ? `ボール ${n} 個` : "", esc(String(x.updatedAt || "").slice(0, 10).replace(/-/g, "/"))].filter(Boolean).join("・")}</small></button></li>`;
    }).join("") + (q && !list.length ? `<li class="h-none">見つかりません</li>` : "")
      + (!q && !named.length ? `<li class="h-none">まだお客様がいません。「＋ 新しいお客様」から登録します。</li>` : "");
  }
  $("hCustQ").addEventListener("input", renderPick);
  const toStep2 = () => { const h = document.querySelector(".h-step2"); if (h) { h.tabIndex = -1; h.scrollIntoView({ block: "start", behavior: "smooth" }); h.focus({ preventScroll: true }); } };
  $("hCustList").addEventListener("click", (e) => {
    const t = e.target.closest("[data-cid]"); if (!t || !window.ProShop) return;
    window.ProShop.selectCustomer(t.dataset.cid); render(); toStep2();
  });
  $("hNewCust").addEventListener("click", () => {
    const PS = window.ProShop; if (!PS) return;
    const n = PS.store.addCustomer({}); PS.selectCustomer(n.id);
    window.LabShell.go("drill"); window.UIShell.go("customer");
    requestAnimationFrame(() => { const f = document.getElementById("pm_familyName"); if (f) f.focus(); });
  });
  $("hNoCust").addEventListener("click", () => { if (window.ProShop) window.ProShop.selectCustomer(null); render(); toStep2(); });

  // shortcuts: straight to a screen inside a task
  document.querySelector(".h-tasks").addEventListener("click", (e) => {
    const t = e.target.closest("[data-hgo]"); if (!t) return;
    const k = t.dataset.hgo, LS = window.LabShell;
    if (k === "customer") { if (window.ProShop) window.ProShop.selectCustomer(null); LS.go("drill"); window.UIShell.go("customer"); return; }
    if (k === "measure" || k === "arsenal") { LS.go("drill"); window.UIShell.go(k); return; }
    if (k === "lane") { LS.go("lane"); return; }
    LS.go("ball"); LS.sub("ball", k, { scroll: false });
    if (k === "rec") requestAnimationFrame(() => { const el = $("cardRec"); if (el) el.scrollIntoView({ block: "start" }); });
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
