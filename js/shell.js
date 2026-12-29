/*
 * App shell of the lab: three workspaces (1 お客様・ドリル, 2 オイルパターン, 3 軌道予測) under one app bar.
 * The workspace is in the URL hash (#drill / #lane / #ball) and remembered. The chips in the bar show the customer and
 * the oil pattern chosen now; each opens the workspace where it is chosen.
 */
(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const WS = { drill: "wsDrill", lane: "wsLane", ball: "wsBall" };
  const bar = $("appbar");
  const setBarH = () => document.documentElement.style.setProperty("--abh", `${bar.offsetHeight}px`);
  new ResizeObserver(setBarH).observe(bar); setBarH();

  function go(ws, { push = true } = {}) {
    if (!WS[ws]) ws = "drill";
    for (const [k, id] of Object.entries(WS)) $(id).hidden = k !== ws;
    document.body.dataset.ws = ws;
    document.querySelectorAll("#appbar [data-ws]").forEach((b) => b.setAttribute("aria-current", b.dataset.ws === ws ? "page" : "false"));
    if (push && location.hash !== `#${ws}`) history.replaceState(null, "", `#${ws}`);
    try { localStorage.setItem("lab.ws", ws); } catch (e) { /* ignore */ }
    window.scrollTo({ top: 0, behavior: "auto" });
    requestAnimationFrame(() => {
      if (ws === "drill" && window.DesignerAPI) window.DesignerAPI.redraw();
      if (ws === "lane" && window.LaneApp) window.LaneApp.redraw();
      if (ws === "ball" && window.BallApp) window.BallApp.refresh();
    });
  }
  bar.addEventListener("click", (e) => { const b = e.target.closest("[data-ws]"); if (b) go(b.dataset.ws); });
  window.addEventListener("hashchange", () => go(location.hash.slice(1), { push: false }));

  function renderCtx() {
    const ps = window.ProShop, c = ps && ps.current().customer;
    const name = c ? (window.ProStore.displayName(c) || "新しいお客様") : "";
    $("ctxCustomer").innerHTML = c ? `<small>お客様</small><span>${name.replace(/[&<>"']/g, "")} 様</span>` : `<small>お客様</small><span>未選択</span>`;
    const LA = window.LaneApp, p = LA && LA.current();
    if (p) {
      $("ctxPattern").querySelector("span").innerHTML = `<small>パターン</small>${p.name.replace(/[&<>"']/g, "")}`;
      LA.drawThumb($("ctxThumb"), LA.state.grid, p.distance);
    }
  }
  if (window.ProShop) window.ProShop.onChange(renderCtx);
  if (window.LaneApp) window.LaneApp.onPattern(() => requestAnimationFrame(renderCtx));
  renderCtx();

  let first = location.hash.slice(1);
  if (!WS[first]) { try { first = localStorage.getItem("lab.ws") || "drill"; } catch (e) { first = "drill"; } }
  go(first);
  window.LabShell = { go };
})();
