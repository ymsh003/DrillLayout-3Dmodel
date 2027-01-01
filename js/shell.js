/*
 * App shell of the lab. The main content is the customer's メジャーシート and アーセナル (the drill workspace, #drill);
 * 軌道予測 (#ball) is a sub tool used to check a ball and its layout, reached from the bar's secondary entry or from a
 * ball. The oil pattern is part of 軌道予測: its screen (#lane) opens from there and goes back to it.
 * The workspace is in the URL hash (#home / #drill / #lane / #ball) and remembered. The chips in the bar show the customer and
 * the oil pattern chosen now; each opens the workspace where it is chosen.
 */
(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const WS = { login: "wsLogin", c: "wsCust", home: "wsHome", drill: "wsDrill", stock: "wsStock", me: "wsMe", lane: "wsLane", ball: "wsBall", admin: "wsAdmin" };
  const G = window.LabGate;
  const bar = $("appbar");
  const setBarH = () => document.documentElement.style.setProperty("--abh", `${bar.offsetHeight}px`);
  new ResizeObserver(setBarH).observe(bar); setBarH();

  function go(ws, { push = true } = {}) {
    if (!WS[ws]) ws = "home";
    // a customer signed in (js/customer-app.js) sees only their own page; the customer sign-in (#c) is open to anyone.
    // Nothing else opens before sign-in except the admin page, which is its own sign-in path and asks for a master's
    // password before it shows anything (js/gate.js); leaving it ends admin mode
    const CA = window.LabCustomer;
    if (window.LAB_APP === "customer") ws = CA && CA.active() ? "me" : "c";   // the customer app: their sign-in, then their page
    else if (ws === "c") ws = G && G.user() ? "home" : "login";
    else if (G && !G.user()) { if (ws !== "admin") ws = "login"; }
    else if (ws === "login") ws = "home";
    if (G && document.body.dataset.ws === "admin" && ws !== "admin") G.leaveAdmin();
    for (const [k, id] of Object.entries(WS)) $(id).hidden = k !== ws;
    document.body.dataset.ws = ws;
    markNav();
    if (push && location.hash !== `#${ws}`) history.replaceState(null, "", `#${ws}`);
    if (ws !== "login" && ws !== "admin" && ws !== "me" && ws !== "c") { try { localStorage.setItem("lab.ws", ws); } catch (e) { /* ignore */ } }
    window.scrollTo({ top: 0, behavior: "auto" });
    requestAnimationFrame(() => {
      if (ws === "drill" && window.DesignerAPI) window.DesignerAPI.redraw();
      if (ws === "lane" && window.LaneApp) window.LaneApp.redraw();
      if (ws === "ball" && window.BallApp) window.BallApp.refresh();
      if (ws === "home" && window.LabHome) window.LabHome.render();
      if (ws === "stock" && window.StockUI) window.StockUI.render();
      if (ws === "me" && window.CustomerView) window.CustomerView.render();
      if (ws === "c" && CA) CA.render();
      if (ws === "admin" && G) G.renderAdmin();
      if (ws === "login" && G) { G.renderLogin(); const f = document.querySelector("#wsLogin input:not([type=radio]):not([hidden]), #wsLogin input[type=radio]:checked"); if (f && f.offsetParent) f.focus(); }
      window.dispatchEvent(new Event("resize"));   // anything measured while its workspace was hidden measures again
    });
  }
  /** The bar marks where you are: メジャーシート, アーセナル (its ball list and drill layouts), 軌道予測 (with the pattern screen). */
  function markNav() {
    const ws = document.body.dataset.ws, tab = document.body.dataset.tab;
    const area = ws === "drill" ? (tab === "measure" ? "measure" : tab === "arsenal" || tab === "layout" ? "arsenal" : "") : ws === "lane" ? "ball" : ws;
    document.querySelectorAll("#appbar .wsnav [data-ws]").forEach((b) => b.setAttribute("aria-current", (b.dataset.tab || b.dataset.ws) === area ? "page" : "false"));
  }
  new MutationObserver(markNav).observe(document.body, { attributes: true, attributeFilter: ["data-tab"] });
  /** Open a main screen of the drill workspace (メジャーシート / アーセナル); without a customer, the customer list. */
  function goTab(tab) {
    go("drill");
    if (!window.UIShell) return;
    window.UIShell.go(tab);
    if (tab === "arsenal" && window.ProShop && window.ProShop.goArsenal) window.ProShop.goArsenal("list");
  }
  bar.addEventListener("click", (e) => { const b = e.target.closest("[data-ws]"); if (!b) return; if (b.dataset.tab) goTab(b.dataset.tab); else go(b.dataset.ws); });
  // links to a workspace (#home, #drill …) anywhere on the page: the same as the tabs, without a jump in history
  document.addEventListener("click", (e) => {
    const a = e.target.closest("a[href^='#']"); if (!a) return;
    const k = a.getAttribute("href").slice(1); if (!WS[k]) return;
    e.preventDefault(); go(k);
  });
  // the customer app only: invite links (#join=…), js/customer-app.js
  const special = (h) => window.LAB_APP === "customer" && !!(window.LabCustomer && window.LabCustomer.handle(h));
  window.addEventListener("hashchange", () => { const h = location.hash.slice(1); if (!special(h)) go(h, { push: false }); });

  function renderCtx() {
    const ps = window.ProShop, c = ps && ps.current().customer;
    const name = c ? (window.ProStore.displayName(c) || "新しいお客様") : "";
    $("ctxCustomer").innerHTML = c ? `<small>お客様</small><span>${name.replace(/[&<>"']/g, "")} 様</span>` : `<small>お客様</small><span>未選択</span>`;
    $("ctxCustomer").classList.toggle("none", !c);
    const LA = window.LaneApp, p = LA && LA.current();
    if (p) {
      $("ctxPattern").querySelector("span").innerHTML = `<small>パターン</small>${p.name.replace(/[&<>"']/g, "")}`;
      LA.drawThumb($("ctxThumb"), LA.state.grid, p.distance);
    }
  }
  if (window.ProShop) window.ProShop.onChange(renderCtx);
  if (window.LaneApp) window.LaneApp.onPattern(() => requestAnimationFrame(renderCtx));
  renderCtx();

  // ---------- phone and tablet: one part of a workspace at a time (the sub-tabs under the app bar) ----------
  const MQ = window.matchMedia("(max-width: 1100px)");
  const SUBS = { ball: { el: "wsBall", def: "result" } };   // the pattern screen is one page (choose / enter / import)
  function sub(ws, key, { scroll = true } = {}) {
    const S = SUBS[ws]; if (!S) return;
    const root = $(S.el);
    root.dataset.sub = key;
    root.querySelectorAll("[data-sub]").forEach((el) => el.classList.toggle("subhide", !el.dataset.sub.split(" ").includes(key)));
    root.querySelectorAll(".subnav [data-subgo]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.subgo === key)));
    try { localStorage.setItem(`lab.sub.${ws}`, key); } catch (e) { /* ignore */ }
    if (scroll && MQ.matches) window.scrollTo({ top: 0, behavior: "auto" });
    // canvases and charts drawn while hidden have no size: redraw them now
    requestAnimationFrame(() => window.dispatchEvent(new Event("resize")));
  }
  for (const [ws, S] of Object.entries(SUBS)) {
    let k = S.def; try { k = localStorage.getItem(`lab.sub.${ws}`) || S.def; } catch (e) { /* ignore */ }
    sub(ws, k, { scroll: false });
    const nav = $(S.el).querySelector(".subnav"); if (nav) nav.addEventListener("click", (e) => { const b = e.target.closest("[data-subgo]"); if (b) sub(ws, b.dataset.subgo); });
  }
  // choosing a pattern on a phone shows it; editing it goes back to the editor
  $("bStrip").addEventListener("click", () => sub("ball", "result"));
  $("laneBack").addEventListener("click", () => go("ball"));

  // ---------- explanations folded away on a phone: an ⓘ button on each card that has them ----------
  document.querySelectorAll(".lx .card").forEach((card) => {
    if (!card.querySelector(".help")) return;
    const h = card.querySelector("h2"); if (!h) return;
    const b = document.createElement("button");
    b.type = "button"; b.className = "helpbtn"; b.textContent = "ⓘ 説明"; b.setAttribute("aria-expanded", "false");
    b.addEventListener("click", () => { const on = card.classList.toggle("showhelp"); b.setAttribute("aria-expanded", String(on)); });
    h.appendChild(b);
  });

  // ---------- sideways-scrolling chip rows: mark when more is off to the right ----------
  for (const id of ["grpChips", "lenChips"]) {
    const row = $(id); if (!row) continue;
    const mark = () => row.classList.toggle("more", row.scrollLeft + row.clientWidth < row.scrollWidth - 2);
    row.addEventListener("scroll", mark, { passive: true }); window.addEventListener("resize", mark);
    new MutationObserver(mark).observe(row, { childList: true }); mark();
  }

  // ---------- in-page jumps (PC and phone) ----------
  document.querySelectorAll(".jump a[href^='#']").forEach((a) => a.addEventListener("click", (e) => {
    const t = $(a.getAttribute("href").slice(1)); if (!t) return;
    e.preventDefault();
    if (a.dataset.open) { const d = t.querySelector("details"); if (d) d.open = true; }
    t.scrollIntoView({ behavior: "smooth", block: "start" });
  }));
  // the input column of the trajectory scrolls on its own on a PC: jump inside it
  document.querySelectorAll(".injump [data-jump]").forEach((b) => b.addEventListener("click", () => {
    const col = b.closest(".b-in"), t = $(b.dataset.jump), nav = b.closest(".injump");
    if (col.scrollHeight > col.clientHeight + 2) col.scrollTo({ top: t.offsetTop - nav.offsetHeight - 8, behavior: "smooth" });
    else t.scrollIntoView({ behavior: "smooth", block: "start" });
  }));

  // which input section is in view (PC): the jump tab is marked
  {
    const col = document.querySelector(".b-in"), btns = [...document.querySelectorAll(".injump [data-jump]")];
    const spy = () => {
      const top = col.getBoundingClientRect().top + 60;
      let cur = btns[0];
      for (const b of btns) if ($(b.dataset.jump).getBoundingClientRect().top <= top) cur = b;
      btns.forEach((b) => b.setAttribute("aria-current", String(b === cur)));
    };
    col.addEventListener("scroll", spy, { passive: true }); window.addEventListener("scroll", spy, { passive: true });
    window.addEventListener("resize", spy); spy();   // measured again when the workspace is shown (hidden, every section reads 0)
  }

  // ---------- keyboard (PC): Alt+0 home, Alt+1 メジャーシート, Alt+2 アーセナル, Alt+3 軌道予測, Alt+4 在庫, "/" = search the pattern library ----------
  document.addEventListener("keydown", (e) => {
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement && document.activeElement.tagName);
    if (G && !G.user()) return;
    if (e.altKey && !e.ctrlKey && !e.metaKey && /^Digit[01234]$/.test(e.code)) {
      e.preventDefault(); const k = +e.code.slice(5);
      if (k === 1) goTab("measure"); else if (k === 2) goTab("arsenal"); else go(k === 3 ? "ball" : k === 4 ? "stock" : "home");
      return;
    }
    if (e.key === "/" && !typing && document.body.dataset.ws === "lane") { e.preventDefault(); $("search").focus(); }
  });

  // a link to a workspace opens it; otherwise the app opens where it was left (Apple HIG "Launching": restore the previous
  // state), and the very first time on the home page, which says what the app is for
  let first = location.hash.slice(1);
  if (window.LAB_APP === "customer") { special(first); first = "c"; }   // an invite link (#join=…) is taken in, then the sign-in
  else if (!WS[first] || first === "login") { try { first = localStorage.getItem("lab.ws") || "home"; } catch (e) { first = "home"; } }
  go(first);
  window.LabShell = { go, goTab, sub, isPhone: () => MQ.matches };
})();
