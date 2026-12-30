/*
 * Home: the two tasks, each with what is chosen now (NN/g "Recognition rather than recall").
 * The sample-data button shows only while there is no customer. Settings live in the app-bar menu (#menu).
 */
(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
    const visible = () => !$("wsHome").hidden;

  function render() {
    const PS = window.ProShop, LA = window.LaneApp, BA = window.BallApp;
    const st = PS ? PS.store : null, n = st ? st.db.customers.length : 0;
    const cur = PS ? PS.current() : {}, c = cur.customer, it = cur.item;
    const p = LA ? LA.current() : null;

    $("hDemo").hidden = n > 0;

    // 1 customer and drill
    const balls = c && st ? st.arsenalOf(c.id).length : 0;
    const b = it && st ? st.resolveBall(it) : null;
    $("hsDrill").innerHTML = "<span>" + (c
      ? `<b>${esc(window.ProStore.displayName(c) || "新しいお客様")} 様</b>${b ? `・${esc([b.brand, b.name].filter(Boolean).join(" "))}` : balls ? `・ボール ${balls} 個` : ""}`
      : n ? `お客様 ${n} 名` : "") + "</span>";

    // 2 trajectory: the oil pattern chosen now, then the last result
    const ls = $("hsLane").querySelector("span");
    if (p) {
      ls.innerHTML = `<b>${esc(p.name)}</b>・${p.distance} ft`;
      LA.drawThumb($("hsLaneThumb"), LA.state.grid, p.distance);
      $("hsLaneThumb").hidden = false;
    } else { ls.textContent = ""; $("hsLaneThumb").hidden = true; }

    // the last result, only if it was for this customer and this pattern
    const r = BA && BA.last ? BA.last() : null;
    const same = r && p && r.pattern === p.name && (r.cid || null) === (c ? c.id : null);
    $("hsBall").innerHTML = same ? `<span>期待ストライク率 <b>${Math.round(r.p * 100)}%</b></span>` : "";
  }

  $("hDemo").addEventListener("click", () => {
    const PS = window.ProShop;
    if (PS && PS.demo) PS.demo();
    window.LabShell.go("drill");
  });
  if (window.ProShop) window.ProShop.onChange(() => { if (visible()) render(); });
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
