/*
 * お客様の画面 (#me, CustomerView): what a customer sees of themself in the customer app — their own details and their
 * arsenal, nothing else (no other customers, no stock or purchase prices, no staff notes). Staff open it from home
 * (お客様の画面を見る) as a preview of the chosen customer: a bar on top says so and leads back; the staff app bar is hidden
 * so the page looks as the customer will see it. A customer signed in to the customer app (js/customer-app.js) sees this
 * same page with their own bar (their address or shops, サインアウト) and an アカウント section under わたしの情報. Layouts are shown, never changed here: a customer only proposes (相談); drillers confirm.
 * Its look is its own (a dark "lane at night" style with the ball pictures in front), independent of the staff theme.
 */
(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const S = window.ProStore, L = window.DrillLayout, MS = window.MeasureSheet, BC = window.BallCatalog;
  const fi = (v) => (Number.isFinite(+v) && v !== null && v !== "" ? L.formatInches(+v) : "—");
  const STYLE = Object.fromEntries(MS.BOWLING_STYLES.map((t) => [t.value, t.label]));
  const HAND = { right: "右投げ", left: "左投げ" };
  const ui = { tab: "arsenal" };

  const ps = () => window.ProShop;
  function names(b) {
    if (!b) return { ja: "（ボール未設定）", en: "" };
    const cat = ps().store.catalog, ja = cat.jaNames ? cat.jaNames(b.brand, b.name) : [];
    const en = [b.brand, b.name].filter(Boolean).join(" ");
    return { ja: ja.length ? ja[0].ja : en || "（名称未設定）", en: ja.length ? en : b.brand || "" };
  }
  /** The glow behind each ball: six clearly different hues in turn, so neighbouring cards never share one. */
  const HUES = [190, 330, 40, 265, 140, 215];
  const hue = (i) => HUES[i % HUES.length];
  const layout = (it) => `${Math.round(it.drill)}° × ${fi(it.pinPap)} × ${Math.round(it.val)}°`;
  const coverType = (b) => { const t = b && (b.coverType && b.coverType !== "unknown" ? b.coverType : BC.coverTypeOf(b.cover)); return t && t !== "unknown" ? BC.COVER_TYPES[t] : ""; };

  function render() {
    if ($("wsMe").hidden) return;
    const P = ps(); if (!P) return;
    const st = P.store, c = P.current().customer, CA = window.LabCustomer, cust = !!(CA && CA.active());
    $("mePreview").hidden = cust; $("meCBar").hidden = !cust;   // a signed-in customer: their own bar; staff: the preview bar
    if (!c) { $("meBody").innerHTML = cust ? `<header class="me-hero"><div class="me-brand"><span class="me-logo" aria-hidden="true"></span><span>${esc(CA.mainName() || "ボウリング ラボ")}</span></div><p class="me-hello">ようこそ</p><h1 class="me-name" id="meH">${esc(CA.profileName() || "お客様")} <small>さん</small></h1></header>${CA.offerHtml ? CA.offerHtml() : ""}${CA.emptyHtml()}` : `<p class="me-empty">お客様を選ぶと、そのお客様の画面を確かめられます。</p>`; $("mePreviewWho").textContent = ""; return; }
    const name = S.displayName(c) || "お客様";
    $("mePreviewWho").textContent = `${name} 様`;
    const items = st.arsenalOf(c.id), owned = items.filter((a) => a.status === "owned"), planned = items.filter((a) => a.status === "planned"), retired = items.filter((a) => a.status === "retired");
    // the newest sheet someone filled in (a new customer's blank first sheet is not a measurement)
    const MSH = window.MeasureSheet, ms = (Array.isArray(c.measures) ? c.measures : []).filter((x) => !(MSH && MSH.isBlank(x))), m = ms.length ? ms[ms.length - 1] : null;
    const shop = (cust ? CA.shopName() : window.LabGate && window.LabGate.shopName()) || "";
    $("meBody").innerHTML = `
      <header class="me-hero">
        <div class="me-brand"><span class="me-logo" aria-hidden="true"></span><span>${esc(shop || "ボウリング ラボ")}</span></div>
        <p class="me-hello">こんにちは</p>
        <h1 class="me-name" id="meH">${esc(name)} <small>さん</small></h1>
        <ul class="me-stats" aria-label="まとめ">
          <li><b>${owned.length}</b><span>所持</span></li>
          <li><b>${planned.length}</b><span>これから開ける</span></li>
          <li><b>${m ? esc(String(m.date || "").replace(/-/g, "/")) : "—"}</b><span>最新のメジャー</span></li>
        </ul>
      </header>
      ${cust && CA.offerHtml ? CA.offerHtml() : ""}
      <nav class="me-tabs" aria-label="お客様の画面">
        <button type="button" data-metab="arsenal" aria-pressed="${ui.tab === "arsenal"}">マイアーセナル</button>
        <button type="button" data-metab="info" aria-pressed="${ui.tab === "info"}">わたしの情報</button>
      </nav>
      <div class="me-pane">${ui.tab === "info" ? info(c, m) + (cust ? CA.accountHtml() : "") : arsenal(c, owned, planned, retired)}</div>`;
  }

  function card(a, i) {
    const st = ps().store, b = st.resolveBall(a), n = names(b), sp = S.ballSpec(b, a.weightLb), fav = c0 && c0.favLayout && ["drill", "pinPap", "val"].every((k) => +c0.favLayout[k] === +a[k]);
    const pic = window.BallArt ? window.BallArt.svg(b || {}, { size: 148, photo: a.photo || "", title: "" }) : "";
    const chips = [coverType(b), b && b.coreType ? (b.coreType === "asymmetric" ? "非対称コア" : "対称コア") : "", `${a.weightLb} lb`].filter(Boolean);
    const cands = a.status === "planned" ? (a.candidates || []) : [];
    const rows = [
      a.layoutKnown !== false ? ["レイアウト", `${esc(layout(a))}${fav ? ` <span class="me-fav">★ いつもの</span>` : ""}`] : ["レイアウト", "記録なし"],
      sp ? ["RG / ΔRG", `${sp.rgLow.toFixed(3)} / ${sp.diff.toFixed(3)}`] : null,
      a.status !== "planned" && a.drilledAt ? ["ドリル日", esc(a.drilledAt.replace(/-/g, "/"))] : null,
      a.surface ? ["表面", esc(a.surface)] : null,
      a.serial ? ["USBC No.", `<code>${esc(a.serial)}</code>`] : null
    ].filter(Boolean);
    return `<article class="me-ball st-${a.status}" style="--h:${hue(i)};--d:${Math.min(i, 8) * 60}ms" aria-labelledby="meb_${esc(a.id)}">
      <div class="me-stage" aria-hidden="true"><span class="me-glow"></span><span class="me-pic">${pic}</span></div>
      <div class="me-info">
        <span class="me-pill ${a.status}">${esc(S.ITEM_STATUS[a.status])}</span>
        <h3 id="meb_${esc(a.id)}">${esc(n.ja)}</h3>
        ${n.en ? `<p class="me-en">${esc(n.en)}</p>` : ""}
        <p class="me-chips">${chips.map((t) => `<span>${esc(t)}</span>`).join("")}</p>
        <dl class="me-dl">${rows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join("")}</dl>
        ${a.status === "planned" ? `<div class="me-talk"><b>レイアウトの相談</b>${cands.length ? `<ul>${cands.map((k) => `<li>${esc(layout(k))}${k.note ? ` <small>${esc(k.note)}</small>` : ""}</li>`).join("")}</ul>` : ""}<p>レイアウトはドリラーと相談して決めます。${cands.length ? `いま ${cands.length} 件の案があります。` : ""}</p></div>` : ""}
      </div>
    </article>`;
  }
  let c0 = null;
  function arsenal(c, owned, planned, retired) {
    c0 = c;
    if (!owned.length && !planned.length && !retired.length) return `<p class="me-empty">まだボールが登録されていません。お店でボールを登録すると、ここに並びます。</p>`;
    let i = 0;
    const sec = (title, list, sub) => list.length ? `<section class="me-sec" aria-label="${title}"><h2>${title} <small>${list.length}</small></h2>${sub ? `<p class="me-sub">${sub}</p>` : ""}<div class="me-grid">${list.map((a) => card(a, i++)).join("")}</div></section>` : "";
    const pts = [];
    for (const a of [...owned, ...planned]) {
      const b = ps().store.resolveBall(a), sp = S.ballSpec(b, a.weightLb);
      if (sp) pts.push({ id: a.id, ball: b || {}, rg: sp.rgLow, diff: sp.diff, weight: sp.weight, exact: sp.exact, status: a.status, label: names(b).ja, short: b ? b.name : "", drilled: a.status !== "planned", photo: a.photo || "" });
    }
    const w = Math.max(300, Math.min(900, (($("meBody") || {}).clientWidth || 700) - 40));
    const chart = pts.length > 1 && window.ArsenalChart ? `<section class="me-sec me-map" aria-labelledby="meMapH"><h2 id="meMapH">ボールの位置</h2><p class="me-sub">右ほど曲がり始めが遅く（RG が大きい）、上ほど大きく曲がる（ΔRG が大きい）ボールです。</p>
      <div class="me-chart archart-wrap">${window.ArsenalChart.svg(pts, { width: w, height: Math.round(Math.max(260, Math.min(400, w * 0.55))), uid: "mec" })}</div></section>` : "";
    return sec("所持しているボール", owned) + sec("これから開けるボール", planned, "お店で穴をあける予定のボールです。") + chart
      + (retired.length ? `<details class="me-retired"><summary>引退したボール（${retired.length}）</summary><div class="me-grid">${retired.map((a) => card(a, i++)).join("")}</div></details>` : "");
  }

  function info(c, m) {
    const rows = (list) => `<dl class="me-dl big">${list.filter(Boolean).map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join("")}</dl>`;
    const kana = [c.kanaFamily, c.kanaGiven].filter(Boolean).join(" ") || c.kana || "";
    const me = rows([["お名前", `${esc(S.displayName(c) || "—")}${kana ? `<small>${esc(kana)}</small>` : ""}`],
      c.code ? ["会員番号", esc(c.code)] : null,
      ["投げ方", `${esc(HAND[c.handedness] || "—")}・${esc(STYLE[c.bowlingStyle] || "—")}`],
      c.email ? ["メール", esc(c.email)] : null,
      c.phone ? ["電話", esc(c.phone)] : null,
      c.favLayout ? ["いつものレイアウト", esc(layout(c.favLayout))] : null]);
    const sheet = m ? rows([["測った日", esc(String(m.date || "—").replace(/-/g, "/"))],
      ["スパン（中指）", fi(m.middleSpan)],
      ["スパン（薬指）", fi(+m.middleSpan + (+m.ringSpanOffset || 0))],
      ["ブリッジ", fi(m.bridge)],
      ["サムホール", fi(m.thumbInner)],
      ["PAP", `${fi(Math.abs(m.papOver))} ${+m.papOver >= 0 ? "→" : "←"}・${fi(Math.abs(m.papUp))} ${+m.papUp >= 0 ? "↑" : "↓"}`]])
      : `<p class="me-empty">まだ測っていません。来店時に、お店で手を測ってメジャーシートを作ります。</p>`;
    return `<section class="me-sec me-card"><h2>プロフィール</h2>${me}</section>
      <section class="me-sec me-card"><h2>メジャーシート <small>最新</small></h2>${sheet}</section>
      <p class="me-sub">内容を変えたいときは、お店にお伝えください。</p>`;
  }

  $("meBody").addEventListener("click", (e) => {
    const t = e.target.closest("[data-metab]"); if (!t) return;
    ui.tab = t.dataset.metab; render();
    const b = document.querySelector(`[data-metab="${ui.tab}"]`); if (b) b.focus();
  });
  $("meBack").addEventListener("click", () => window.LabShell.go("home"));
  if (window.ProShop) window.ProShop.onChange(() => render());
  window.CustomerView = { render, show(tab) { if (tab) ui.tab = tab; render(); } };
})();
