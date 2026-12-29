/*
 * Home page: what the app is for, where the user left off, and the three tasks with what each takes in and gives back.
 * Each task card says where it stands now (customer, pattern, last trajectory result), so the page doubles as a
 * status board. Design notes: Apple HIG "Launching" (restore the previous state — the shell reopens the last screen;
 * here one tap continues), "Onboarding" (learn by doing — the sample data instead of a tutorial; shown only while
 * there is no customer), NN/g "Recognition rather than recall" (the current choices are shown, not remembered).
 */
(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const NAME = { drill: "お客様・ドリル", lane: "オイルパターン", ball: "軌道予測" };
  const visible = () => !$("wsHome").hidden;

  function render() {
    const PS = window.ProShop, LA = window.LaneApp, BA = window.BallApp;
    const st = PS ? PS.store : null, n = st ? st.db.customers.length : 0;
    const cur = PS ? PS.current() : {}, c = cur.customer, it = cur.item;
    const p = LA ? LA.current() : null;

    // continue where the user left off (not on the very first visit)
    let last = null; try { last = localStorage.getItem("lab.last"); } catch (e) { /* private mode */ }
    if (last && NAME[last]) {
      const what = last === "drill" ? (c ? `${esc(window.ProStore.displayName(c) || "新しいお客様")} 様` : "")
        : last === "lane" ? (p ? esc(p.name) : "") : (p ? esc(p.name) : "");
      $("hResumeT").innerHTML = `${NAME[last]}${what ? `<span>${what}</span>` : ""}`;
      $("hResumeGo").setAttribute("href", `#${last}`);
      $("hResume").hidden = false;
    } else $("hResume").hidden = true;
    $("hFirst").hidden = n > 0;

    // 1 customer and drill
    const balls = c && st ? st.arsenalOf(c.id).length : 0;
    const b = it && st ? st.resolveBall(it) : null;
    $("hsDrill").innerHTML = "<span>" + (c
      ? `<b>${esc(window.ProStore.displayName(c) || "新しいお客様")} 様</b>${b ? `・${esc([b.brand, b.name].filter(Boolean).join(" "))}` : balls ? `・ボール ${balls} 個` : ""}`
      : n ? `お客様 ${n} 名・まだ選んでいません` : "まだお客様がいません") + "</span>";

    // 2 pattern
    const ls = $("hsLane").querySelector("span");
    if (p) {
      ls.innerHTML = `<b>${esc(p.name)}</b>・${p.distance} ft`;
      LA.drawThumb($("hsLaneThumb"), LA.state.grid, p.distance);
      $("hsLaneThumb").hidden = false;
    } else { ls.textContent = "まだ選んでいません"; $("hsLaneThumb").hidden = true; }

    // 3 trajectory: the last result, only if it was for this customer and this pattern
    const r = BA && BA.last ? BA.last() : null;
    const same = r && p && r.pattern === p.name && (r.cid || null) === (c ? c.id : null);
    $("hsBall").innerHTML = "<span>" + (same
      ? `期待ストライク率 <b>${Math.round(r.p * 100)}%</b>・リリース ${r.lay} 枚目・スパット ${r.tgt}`
      : p ? "開くと最適なラインを計算します（数秒）" : "パターンを選ぶと計算できます") + "</span>";
  }

  $("hDemo").addEventListener("click", () => {
    const PS = window.ProShop;
    if (PS && PS.demo) PS.demo();
    window.LabShell.go("drill");
  });
  if (window.ProShop) window.ProShop.onChange(() => { if (visible()) render(); });
  if (window.LaneApp) window.LaneApp.onPattern(() => { if (visible()) requestAnimationFrame(render); });
  // ---------- colour theme: saved on this device, applied before first paint by the inline script in <head> ----------
  const themeBox = $("hTheme");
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
