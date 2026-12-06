/*
 * Pro-shop management screens: customers (personal info + bowler profile),
 * measurement sheets with history, each customer's arsenal, the ball catalog,
 * arsenal coverage comparison, layout-candidate comparison and drill sheets.
 *
 * Data: js/store.js (browser localStorage only). Physics: js/evaluate.js.
 * Talks to the layout designer (js/app.js) through window.DesignerAPI.
 */
(function () {
  "use strict";
  const S = window.ProStore, E = window.Evaluate, L = window.DrillLayout, LS = window.LaneSim;
  const API = window.DesignerAPI;
  const store = S.createStore();
  const $ = sel => document.querySelector(sel);
  const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const fi = v => (Number.isFinite(v) ? L.formatInches(v) : "—");
  const fx = (v, n = 1) => (v == null || !Number.isFinite(v) ? "—" : (+v).toFixed(n));
  const layoutText = it => `${Math.round(it.drill)}° × ${fi(it.pinPap)} × ${Math.round(it.val)}°`;
  const COLORS = ["#4cc2ff", "#ffb347", "#4ade80", "#ff7eb6", "#b98cff", "#ffd84d", "#ff6b6b", "#3fd5e6", "#c8d3df"];

  const LABEL = {
    status: { planned: "予定", drilled: "ドリル済", retired: "引退" },
    fit: { fingertip: "フィンガーチップ", semi: "セミフィンガー", conventional: "コンベンショナル" },
    style: { stroker: "ストローカー", tweener: "ツイナー", cranker: "クランカー", twohand: "両手投げ" },
    core: { asymmetric: "非対称", symmetric: "対称" }
  };
  const opts = o => Object.entries(o);

  // ===================================================================== form builder
  // kind: text | tel | email | date | area | sel | num | in (fractions allowed) | dia (3 decimals)
  const CUSTOMER_FIELDS = [
    { k: "name", label: "氏名", kind: "text" }, { k: "kana", label: "ふりがな", kind: "text" },
    { k: "memberNo", label: "会員番号", kind: "text" }, { k: "phone", label: "電話", kind: "tel" },
    { k: "email", label: "メール", kind: "email" },
    { k: "notes", label: "メモ（悩み・目標・来店履歴など）", kind: "area", wide: true }
  ];
  const PROFILE_FIELDS = [
    { k: "handedness", label: "利き手", kind: "sel", opts: [["right", "右投げ"], ["left", "左投げ"]] },
    { k: "style", label: "投球スタイル", kind: "sel", opts: opts(LABEL.style) },
    { k: "average", label: "アベレージ", kind: "num", step: 1, blank: true },
    { k: "papOver", label: "PAP 横（利き手側）", kind: "in" },
    { k: "papUp", label: "PAP 縦（↑指穴側＋）", kind: "in", signed: true },
    { k: "speed", label: "球速", kind: "num", step: 0.1, unit: "mph" },
    { k: "rpm", label: "回転数", kind: "num", step: 5, unit: "rpm" },
    { k: "axisRot", label: "アクシスローテーション", kind: "num", step: 1, unit: "°" },
    { k: "axisTilt", label: "アクシスティルト", kind: "num", step: 1, unit: "°" },
    { k: "launch", label: "投射角（外向き）", kind: "num", step: 0.1, unit: "°" },
    { k: "release", label: "リリース位置", kind: "num", step: 0.5, unit: "枚目" }
  ];
  const MEASURE_GROUPS = [
    { title: "基本", fields: [{ k: "date", label: "測定日", kind: "date" }, { k: "fit", label: "グリップ", kind: "sel", opts: opts(LABEL.fit) }] },
    { title: "スパン・ブリッジ", fields: [
      { k: "spanMiddle", label: "スパン 中指", kind: "in" }, { k: "spanRing", label: "スパン 薬指", kind: "in" }, { k: "bridge", label: "ブリッジ", kind: "in" }] },
    { title: "親指", fields: [
      { k: "thumbDia", label: "穴径", kind: "dia" }, { k: "thumbDepth", label: "深さ", kind: "in" }, { k: "thumbInsert", label: "インサート/スラグ", kind: "text" },
      { k: "thumbPitchFwd", label: "ピッチ 前後（＋フォワード）", kind: "in", signed: true }, { k: "thumbPitchLat", label: "ピッチ 左右（＋手のひら側）", kind: "in", signed: true }] },
    { title: "中指", fields: [
      { k: "fingerDia", label: "穴径", kind: "dia" }, { k: "fingerDepth", label: "深さ", kind: "in" }, { k: "middleInsert", label: "インサート", kind: "text" },
      { k: "middlePitchFwd", label: "ピッチ 前後", kind: "in", signed: true }, { k: "middlePitchLat", label: "ピッチ 左右", kind: "in", signed: true }] },
    { title: "薬指", fields: [
      { k: "ringDia", label: "穴径", kind: "dia" }, { k: "ringDepth", label: "深さ", kind: "in" }, { k: "ringInsert", label: "インサート", kind: "text" },
      { k: "ringPitchFwd", label: "ピッチ 前後", kind: "in", signed: true }, { k: "ringPitchLat", label: "ピッチ 左右", kind: "in", signed: true }] },
    { title: "メモ", fields: [{ k: "cutNotes", label: "カット・ベベル・テープ", kind: "area", wide: true }, { k: "notes", label: "その他", kind: "area", wide: true }] }
  ];
  const BALL_FIELDS = [
    { k: "brand", label: "メーカー", kind: "text" }, { k: "name", label: "ボール名", kind: "text" },
    { k: "coreType", label: "コア", kind: "sel", opts: opts(LABEL.core) },
    { k: "rgLow", label: "RG（低RG軸）", kind: "num", step: 0.001, unit: "″" },
    { k: "diff", label: "トータルDiff", kind: "num", step: 0.001, unit: "″" },
    { k: "intDiff", label: "中間Diff（非対称）", kind: "num", step: 0.001, unit: "″" },
    { k: "cover", label: "カバー", kind: "text" }, { k: "boxFinish", label: "箱出し表面", kind: "text" },
    { k: "muDry", label: "カバー摩擦 μ_dry（目安）", kind: "num", step: 0.005 },
    { k: "notes", label: "メモ", kind: "area", wide: true }
  ];
  const ITEM_FIELDS = [
    { k: "status", label: "状態", kind: "sel", opts: opts(LABEL.status) },
    { k: "drilledAt", label: "ドリル日", kind: "date" },
    { k: "weightLb", label: "重量", kind: "num", step: 1, unit: "lb" },
    { k: "serial", label: "シリアル", kind: "text" },
    { k: "pinToCg", label: "PIN–CG", kind: "in" },
    { k: "cgAngle", label: "CGの向き", kind: "num", step: 1, unit: "°" },
    { k: "pinToMb", label: "PIN–MB", kind: "in" },
    { k: "topWeight", label: "トップウェイト", kind: "num", step: 0.125, unit: "oz" },
    { k: "drill", label: "ドリリングアングル", kind: "num", step: 1, unit: "°" },
    { k: "pinPap", label: "PIN–PAP", kind: "in" },
    { k: "val", label: "VALアングル", kind: "num", step: 1, unit: "°" },
    { k: "surface", label: "表面（番手など）", kind: "text" },
    { k: "muDry", label: "μ_dry（空欄=カタログ値）", kind: "num", step: 0.005, blank: true },
    { k: "pinErr", label: "低RG軸のずれ（実測）", kind: "in" },
    { k: "pinErrDir", label: "ずれの向き", kind: "num", step: 5, unit: "°" },
    { k: "psaErr", label: "高RG軸のずれ（実測）", kind: "in" },
    { k: "psaErrDir", label: "ずれの向き", kind: "num", step: 5, unit: "°" },
    { k: "notes", label: "メモ", kind: "area", wide: true }
  ];

  function fmtVal(f, v) {
    if (v == null || v === "") return "";
    if (f.kind === "in") return L.formatInches(+v, { unit: false, plus: f.signed });
    if (f.kind === "dia") return (+v).toFixed(3);
    return String(v);
  }
  function parseVal(f, raw) {
    if (["text", "tel", "email", "date", "area", "sel"].includes(f.kind)) return raw;
    if (raw.trim() === "") return f.blank ? null : undefined;
    const v = f.kind === "in" ? L.parseInches(raw) : parseFloat(raw.replace(/[−–]/g, "-"));
    return Number.isFinite(v) ? v : undefined;
  }
  function formHtml(fields, obj) {
    return `<div class="form">${fields.map(f => {
      const v = fmtVal(f, obj[f.k]);
      const unit = f.kind === "in" || f.kind === "dia" ? "″" : f.unit || "";
      let input;
      if (f.kind === "area") input = `<textarea data-k="${f.k}" rows="3">${esc(v)}</textarea>`;
      else if (f.kind === "sel") input = `<select data-k="${f.k}">${f.opts.map(([o, l]) => `<option value="${esc(o)}"${String(obj[f.k]) === String(o) ? " selected" : ""}>${esc(l)}</option>`).join("")}</select>`;
      else {
        const type = ["tel", "email", "date"].includes(f.kind) ? f.kind : f.kind === "num" ? "number" : "text";
        const extra = f.kind === "num" ? ` step="${f.step || "any"}" inputmode="decimal"` : f.kind === "in" || f.kind === "dia" ? ` inputmode="decimal"` : "";
        input = `<input type="${type}" data-k="${f.k}" value="${esc(v)}"${extra} autocomplete="off">`;
      }
      return `<label class="ff${f.wide ? " wide" : ""}"><span>${esc(f.label)}</span><span class="in">${input}${unit ? `<i>${esc(unit)}</i>` : ""}</span></label>`;
    }).join("")}</div>`;
  }
  function bindForm(root, fields, onChange) {
    const byKey = Object.fromEntries(fields.map(f => [f.k, f]));
    root.querySelectorAll("[data-k]").forEach(el => {
      const f = byKey[el.dataset.k]; if (!f) return;
      el.addEventListener("change", () => {
        const v = parseVal(f, el.value);
        if (v === undefined) { el.classList.add("invalid"); return; }
        el.classList.remove("invalid");
        onChange(f.k, v);
        if (f.kind === "in" || f.kind === "dia") el.value = fmtVal(f, v);
      });
    });
  }

  // ===================================================================== UI state
  const ui = {
    mode: "customers", customerId: null, tab: "info", measureId: null, search: "",
    ballId: null, ballSearch: "", candItemId: null, target: null,
    ctx: null // designer context: { customerId, itemId }
  };
  const PREF_KEY = "drilllayout.ui.v1";
  try { Object.assign(ui, JSON.parse(localStorage.getItem(PREF_KEY) || "{}"), { ctx: null, target: null }); } catch { /* ignore */ }
  const savePrefs = () => { try { localStorage.setItem(PREF_KEY, JSON.stringify({ customerId: ui.customerId, tab: ui.tab, ballId: ui.ballId })); } catch { /* ignore */ } };
  let runToken = 0;

  function toast(msg) {
    const t = $("#toast"); t.textContent = msg; t.classList.add("show");
    clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove("show"), 2000);
  }

  // ===================================================================== evaluation helpers
  function itemState(item, pattern) {
    const c = store.customer(item.customerId), b = store.ball(item.ballId);
    return S.toDesignerState({ customer: c, measure: store.currentMeasure(c), ball: b, item, settings: { pattern: pattern || store.db.settings.pattern } });
  }
  function ballName(b) { return b ? `${b.brand ? b.brand + " " : ""}${b.name || "（名称未設定）"}` : "（カタログにないボール）"; }
  /** Evaluate a list of designer states one by one without freezing the page. */
  function runQueue(states, onEach, onDone) {
    const token = ++runToken; let i = 0;
    (function next() {
      if (token !== runToken) return;
      if (i >= states.length) { if (onDone) onDone(); return; }
      let ev = null;
      try { ev = E.evaluate(states[i]); } catch (e) { console.error(e); }
      onEach(i++, ev);
      setTimeout(next, 0);
    })();
  }

  // ===================================================================== lane chart (SVG)
  function laneSvg(series, pattern, hand, { height = 230 } = {}) {
    const W = 720, H = height, pl = 30, pr = 10, pt = 10, pb = 22;
    const X = ft => pl + ft / 60 * (W - pl - pr), Y = bd => pt + (H - pt - pb) - bd / 39 * (H - pt - pb);
    const P = { ...LS.DEFAULT_PATTERN, length: pattern.patLen, volume: pattern.patVol, house: pattern.house === "house" };
    let oil = "";
    for (let i = 0; i < 60; i++) for (let j = 0; j < 13; j++) {
      const bd = (j + 0.5) * 3, yin = (hand === "left" ? 39 - bd : bd) * LS.BOARD;
      const u = LS.oilAt(i + 0.5, yin, P);
      if (u > 0) oil += `<rect x="${X(i).toFixed(1)}" y="${Y((j + 1) * 3).toFixed(1)}" width="${(X(1) - X(0) + 0.6).toFixed(1)}" height="${(Y(0) - Y(3) + 0.6).toFixed(1)}" fill="rgba(76,194,255,${Math.min(0.5, u / 40).toFixed(2)})"/>`;
    }
    const grid = [5, 10, 15, 20, 25, 30, 35].map(b => `<line x1="${X(0)}" x2="${X(60)}" y1="${Y(b)}" y2="${Y(b)}" stroke="rgba(255,255,255,.07)"/>`).join("");
    const arrows = [5, 10, 15, 20, 25, 30, 35].map(b => `<path d="M${X(15) + 4} ${Y(b)} l-7 -3 v6z" fill="rgba(231,237,244,.45)"/>`).join("");
    const ticks = [0, 10, 20, 30, 40, 50].map(f => `<text x="${X(f)}" y="${H - 6}" text-anchor="middle">${f}</text>`).join("") + `<text x="${X(60)}" y="${H - 6}" text-anchor="end">60 ft</text>`
      + [5, 20, 35].map(b => `<text x="${pl - 4}" y="${Y(b) + 3}" text-anchor="end">${b}</text>`).join("");
    const paths = series.map(s => {
      if (!s.samples) return "";
      const d = s.samples.filter((_, i) => i % 2 === 0).map((p, i) => `${i ? "L" : "M"}${X(p.x).toFixed(1)} ${Y(p.board).toFixed(1)}`).join("");
      const bp = s.events && s.events.breakpoint;
      return `<path d="${d}" fill="none" stroke="${s.color}" stroke-width="${s.width || 2.2}" stroke-linecap="round"${s.dash ? ` stroke-dasharray="${s.dash}"` : ""}/>`
        + (bp ? `<circle cx="${X(bp.x).toFixed(1)}" cy="${Y(bp.board).toFixed(1)}" r="3.5" fill="${s.color}" stroke="#0b0f14"/>` : "");
    }).join("");
    return `<svg class="lane-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="レーン上の軌跡の比較">
      <rect x="${X(0)}" y="${Y(39)}" width="${X(60) - X(0)}" height="${Y(0) - Y(39)}" fill="#2a2116"/>${oil}${grid}${arrows}
      <rect x="${X(0)}" y="${Y(39)}" width="${X(60) - X(0)}" height="${Y(0) - Y(39)}" fill="none" stroke="rgba(231,237,244,.3)"/>
      <g fill="#8a98aa" font-size="10">${ticks}</g>${paths}</svg>`;
  }
  const legendHtml = series => `<div class="lane-legend">${series.map(s => `<span><i style="background:${s.color}"></i>${esc(s.label)}</span>`).join("")}</div>`;

  // ===================================================================== shell & mode switch
  const mgr = $("#mgr");
  function setMode(m) {
    ui.mode = m;
    document.body.classList.toggle("mode-mgr", m !== "design");
    mgr.hidden = m === "design";
    document.querySelectorAll("[data-mode]").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.mode === m)));
    if (m === "design") { renderCtx(); requestAnimationFrame(() => API.redraw()); }
    else render();
  }
  document.querySelectorAll("[data-mode]").forEach(b => b.addEventListener("click", () => setMode(b.dataset.mode)));

  function render() {
    runToken++; // cancel running comparisons
    if (ui.mode === "customers") renderCustomers();
    else if (ui.mode === "balls") renderBalls();
    savePrefs();
  }

  // ===================================================================== customers
  function renderCustomers() {
    const q = ui.search.trim().toLowerCase();
    const list = store.customers().filter(c => !q || [c.name, c.kana, c.phone, c.memberNo, c.email].some(v => String(v || "").toLowerCase().includes(q)));
    if (ui.customerId && !store.customer(ui.customerId)) ui.customerId = null;
    mgr.innerHTML = `
      <div class="mgr-page">
        <aside class="mgr-list">
          <div class="mgr-list-head">
            <input type="search" id="custSearch" placeholder="名前・ふりがな・電話・会員番号" value="${esc(ui.search)}" aria-label="顧客検索">
            <button class="btn primary" id="btnNewCustomer">＋ 新規顧客</button>
          </div>
          <ul class="list" id="custList">${list.map(c => {
            const n = store.arsenalOf(c.id).filter(a => a.status !== "retired").length;
            return `<li><button data-cid="${c.id}" aria-pressed="${c.id === ui.customerId}"><b>${esc(c.name || "（氏名未入力）")}</b>
              <span>${esc(c.kana)}${c.memberNo ? " · No." + esc(c.memberNo) : ""}</span><span class="badge">${n}球</span></button></li>`;
          }).join("") || `<li class="empty">${store.db.customers.length ? "該当なし" : "顧客が登録されていません"}</li>`}</ul>
          ${dataFooter()}
        </aside>
        <div class="mgr-main" id="custDetail">${ui.customerId ? "" : welcomeHtml()}</div>
      </div>`;
    $("#custSearch").addEventListener("input", e => {
      ui.search = e.target.value; const pos = e.target.selectionStart;
      renderCustomers(); const s = $("#custSearch"); s.focus(); s.setSelectionRange(pos, pos);
    });
    $("#btnNewCustomer").addEventListener("click", () => {
      const c = store.addCustomer({ name: "" }); ui.customerId = c.id; ui.tab = "info"; renderCustomers();
      const n = mgr.querySelector('[data-k="name"]'); if (n) n.focus();
    });
    mgr.querySelectorAll("[data-cid]").forEach(b => b.addEventListener("click", () => { ui.customerId = b.dataset.cid; ui.measureId = null; renderCustomers(); }));
    bindDataFooter();
    if (ui.customerId) renderCustomerDetail();
    else bindWelcome();
  }

  function welcomeHtml() {
    return `<div class="welcome">
      <h2>ドリラーの仕事を1つの画面で</h2>
      <ol>
        <li><b>顧客</b>を登録し、ボウラー情報（PAP・球速・回転数・アクシス）を入力</li>
        <li><b>メジャーシート</b>を記録（スパン・穴径・深さ・ピッチ・インサート）。再測定すると履歴が残ります</li>
        <li><b>ボール</b>タブでカタログ（RG・Diff・中間Diff・カバー）を登録</li>
        <li><b>アーセナル</b>にボールを追加。<b>レイアウト候補の比較</b>で、穴あけ前にフレア・ブレイクポイント・曲がり幅を数値で比べて決定</li>
        <li><b>アーセナル比較</b>で手持ちボールの役割の重複と隙間を確認し、次の1球を提案</li>
        <li>決めたレイアウトは<b>ドリルシート</b>として印刷</li>
      </ol>
      <p class="note">データはこのブラウザ内（localStorage）だけに保存され、外部には送信されません。端末を移すときや定期的なバックアップには、左下の「書き出し」を使ってください。</p>
      ${store.db.customers.length ? "" : `<p><button class="btn" id="btnDemo">デモデータを入れて試す</button> <span class="note">架空の顧客1名と汎用サンプルボール3個（実在の製品ではありません）</span></p>`}
    </div>`;
  }
  function bindWelcome() {
    const b = $("#btnDemo"); if (!b) return;
    b.addEventListener("click", () => {
      const balls = addSampleBalls();
      const c = store.addCustomer({ name: "見本 太郎", kana: "みほん たろう", memberNo: "0001", notes: "デモ用の架空の顧客です",
        profile: { papOver: 5, papUp: 0.5, speed: 17, rpm: 350, axisRot: 45, axisTilt: 12, style: "tweener", average: 190 } });
      store.addItem(c.id, balls[0].id, { status: "drilled", drill: 70, pinPap: 5, val: 50, pinToCg: 2.5, drilledAt: S.today() });
      store.addItem(c.id, balls[1].id, { status: "drilled", drill: 45, pinPap: 4, val: 40, pinToCg: 3 });
      store.addItem(c.id, balls[2].id, { status: "planned", drill: 50, pinPap: 4.5, val: 45, pinToCg: 3 });
      ui.customerId = c.id; ui.tab = "arsenal"; renderCustomers();
    });
  }
  function addSampleBalls() {
    const samples = [
      { brand: "サンプル", name: "対称・弱め（汎用）", coreType: "symmetric", rgLow: 2.55, diff: 0.030, intDiff: 0, cover: "パール", boxFinish: "ポリッシュ", muDry: 0.22, notes: "汎用サンプル。実在の製品の値ではありません" },
      { brand: "サンプル", name: "対称・中（汎用）", coreType: "symmetric", rgLow: 2.50, diff: 0.045, intDiff: 0, cover: "ハイブリッド", boxFinish: "2000番", muDry: 0.25, notes: "汎用サンプル。実在の製品の値ではありません" },
      { brand: "サンプル", name: "非対称・強め（汎用）", coreType: "asymmetric", rgLow: 2.48, diff: 0.054, intDiff: 0.018, cover: "ソリッド", boxFinish: "1500番", muDry: 0.28, notes: "汎用サンプル。実在の製品の値ではありません" }
    ];
    return samples.map(s => store.addBall(s));
  }

  const TABS = [["info", "基本情報"], ["measure", "メジャーシート"], ["arsenal", "アーセナル"], ["compare", "アーセナル比較"], ["cand", "レイアウト候補"]];
  function renderCustomerDetail() {
    const c = store.customer(ui.customerId), box = $("#custDetail");
    const nItems = store.arsenalOf(c.id).length;
    box.innerHTML = `
      <div class="detail-head">
        <div><h2>${esc(c.name || "（氏名未入力）")}</h2><span class="muted">${esc(c.kana)}${c.memberNo ? " · 会員番号 " + esc(c.memberNo) : ""} · ${c.profile.handedness === "left" ? "左投げ" : "右投げ"} · PAP ${fi(c.profile.papOver)} → ${fi(Math.abs(c.profile.papUp))} ${c.profile.papUp >= 0 ? "↑" : "↓"}</span></div>
        <div class="actions"><button class="btn primary" id="btnOpenDesigner" title="ボウラー情報と最新のメジャーシートをレイアウト設計に反映">レイアウト設計で開く</button></div>
      </div>
      <nav class="tabs" role="tablist">${TABS.map(([k, l]) => `<button role="tab" data-tab="${k}" aria-selected="${ui.tab === k}">${l}${k === "arsenal" ? ` (${nItems})` : ""}</button>`).join("")}</nav>
      <div id="tabBody"></div>`;
    box.querySelectorAll("[data-tab]").forEach(b => b.addEventListener("click", () => { ui.tab = b.dataset.tab; savePrefs(); renderCustomerDetail(); }));
    $("#btnOpenDesigner").addEventListener("click", () => openDesigner(c.id, null));
    const body = $("#tabBody");
    ({ info: tabInfo, measure: tabMeasure, arsenal: tabArsenal, compare: tabCompare, cand: tabCandidates })[ui.tab](c, body);
  }

  function refreshListOnly() {
    // keep the detail (and focus) intact; only refresh names in the list
    const c = store.customer(ui.customerId); if (!c) return;
    const btn = mgr.querySelector(`[data-cid="${c.id}"] b`); if (btn) btn.textContent = c.name || "（氏名未入力）";
    const h = mgr.querySelector(".detail-head h2"); if (h) h.textContent = c.name || "（氏名未入力）";
  }

  // ---------------------------------------------------------------- tab: info
  function tabInfo(c, body) {
    body.innerHTML = `
      <section class="panel"><h3>個人情報</h3>${formHtml(CUSTOMER_FIELDS, c)}
        <p class="note">個人情報はこの端末のブラウザ内にだけ保存されます。共有端末では使用後にブラウザのデータ管理にご注意ください。</p></section>
      <section class="panel"><h3>ボウラー情報（レイアウトとレーン計算に使用）</h3>${formHtml(PROFILE_FIELDS, c.profile)}
        <p class="note">PAPはグリップセンターから「横 → 縦」で測った値。回転数は箱出し（穴なし）基準で、ドリル後はPAP軸RGに合わせて自動補正します。</p></section>
      <section class="panel danger"><h3>削除</h3><p class="note">顧客を削除すると、メジャーシートとアーセナルも削除されます（カタログのボールは残ります）。</p>
        <button class="btn bad" id="btnDelCustomer">この顧客を削除</button></section>`;
    const [p1, p2] = body.querySelectorAll(".panel");
    bindForm(p1, CUSTOMER_FIELDS, (k, v) => { store.updateCustomer(c.id, { [k]: v }); refreshListOnly(); });
    bindForm(p2, PROFILE_FIELDS, (k, v) => { store.updateCustomer(c.id, { profile: { [k]: v } }); });
    $("#btnDelCustomer").addEventListener("click", () => {
      if (!confirm(`「${c.name || "（氏名未入力）"}」とそのメジャーシート・アーセナルを削除します。元に戻せません。`)) return;
      store.removeCustomer(c.id); ui.customerId = null; renderCustomers(); toast("削除しました");
    });
  }

  // ---------------------------------------------------------------- tab: measurement sheet
  const MEASURE_COMPARE = ["fit", "spanMiddle", "spanRing", "bridge", "thumbDia", "thumbDepth", "thumbInsert", "thumbPitchFwd", "thumbPitchLat",
    "fingerDia", "fingerDepth", "middleInsert", "middlePitchFwd", "middlePitchLat", "ringDia", "ringDepth", "ringInsert", "ringPitchFwd", "ringPitchLat"];
  const MEASURE_FIELD = Object.fromEntries(MEASURE_GROUPS.flatMap(g => g.fields.map(f => [f.k, { ...f, group: g.title }])));
  function tabMeasure(c, body) {
    const ms = c.measures.slice().sort((a, b) => (b.date || "").localeCompare(a.date || ""));
    let m = ms.find(x => x.id === ui.measureId) || ms[0];
    ui.measureId = m.id;
    const idx = ms.indexOf(m), prev = ms[idx + 1];
    const changes = prev ? MEASURE_COMPARE.filter(k => String(prev[k] ?? "") !== String(m[k] ?? "")) : [];
    const show = (k, v) => { const f = MEASURE_FIELD[k]; return f.kind === "sel" ? LABEL.fit[v] || v : f.kind === "in" ? L.formatInches(+v, { plus: f.signed }) : f.kind === "dia" ? (+v).toFixed(3) + "″" : (v || "—"); };
    body.innerHTML = `
      <div class="history">
        <span class="muted">測定履歴</span>
        ${ms.map(x => `<button class="chipbtn" data-mid="${x.id}" aria-pressed="${x.id === m.id}">${esc(x.date || "日付なし")}${x === ms[0] ? "（現在）" : ""}</button>`).join("")}
        <button class="btn" id="btnRemeasure" title="現在のメジャーをコピーして新しい測定を作成">＋ 再測定</button>
        <button class="btn" id="btnPrintMeasure">印刷</button>
      </div>
      <div class="measure-grid">
        <div>${MEASURE_GROUPS.map(g => `<section class="panel"><h3>${g.title}</h3>${formHtml(g.fields, m)}</section>`).join("")}
          <p class="note">ピッチは記録用です。重量計算は穴をピッチ0（球心向き）として扱います（影響は小さい）。</p>
          ${ms.length > 1 ? `<button class="btn bad" id="btnDelMeasure">この測定を削除</button>` : ""}</div>
        <div>
          <section class="panel"><h3>グリップ図</h3><div id="gripSvg">${gripSvg(m, c.profile.handedness)}</div></section>
          <section class="panel"><h3>前回からの変更</h3>${prev ? (changes.length ? `<table class="data cmp"><tr><th>項目</th><th>${esc(prev.date)}</th><th>${esc(m.date)}</th></tr>${changes.map(k => `<tr><td>${esc(MEASURE_FIELD[k].group)} ${esc(MEASURE_FIELD[k].label)}</td><td>${esc(show(k, prev[k]))}</td><td>${esc(show(k, m[k]))}</td></tr>`).join("")}</table>` : `<p class="note">変更なし</p>`) : `<p class="note">最初の測定です</p>`}</section>
        </div>
      </div>`;
    body.querySelectorAll("[data-mid]").forEach(b => b.addEventListener("click", () => { ui.measureId = b.dataset.mid; tabMeasure(c, body); }));
    body.querySelectorAll(".measure-grid .panel .form").forEach(form => bindForm(form, MEASURE_GROUPS.flatMap(g => g.fields), (k, v) => {
      store.updateMeasure(c.id, m.id, { [k]: v });
      if (k === "date") tabMeasure(c, body); else $("#gripSvg").innerHTML = gripSvg(m, c.profile.handedness);
    }));
    $("#btnRemeasure").addEventListener("click", () => { const n = store.addMeasure(c.id); ui.measureId = n.id; tabMeasure(c, body); toast("新しい測定を作成しました（前回の値をコピー）"); });
    $("#btnPrintMeasure").addEventListener("click", () => printSheet(measureSheetHtml(c, m)));
    const del = $("#btnDelMeasure");
    if (del) del.addEventListener("click", () => { if (confirm(`${m.date} の測定を削除しますか？`)) { store.removeMeasure(c.id, m.id); ui.measureId = null; tabMeasure(c, body); } });
  }
  /** Schematic grip (not to scale across the curved surface): thumb at the bottom, fingers on top. */
  function gripSvg(m, hand = "right") {
    const s = 34, cx = 150, ty = 190; // px per inch
    const span = (m.spanMiddle + m.spanRing) / 2;
    const tR = m.thumbDia / 2 * s, mR = m.fingerDia / 2 * s, rR = m.ringDia / 2 * s;
    const tTop = ty - tR; // thumb front edge
    // Seen from outside the ball, fingers up: the ring finger is on the PAP (dominant) side.
    const side = hand === "left" ? -1 : 1;
    const mx = cx - side * (m.bridge / 2 + m.fingerDia / 2) * s, rx = cx + side * (m.bridge / 2 + m.ringDia / 2) * s;
    const lx = Math.min(mx - mR, rx - rR) - 14, rxx = Math.max(mx + mR, rx + rR) + 14;
    const mDimX = side > 0 ? lx : rxx, rDimX = side > 0 ? rxx : lx;
    const myc = tTop - m.spanMiddle * s + mR, ryc = tTop - m.spanRing * s + rR;
    return `<svg viewBox="0 0 300 230" class="grip-svg" role="img" aria-label="グリップ図">
      <circle cx="${cx}" cy="${ty}" r="${tR}" class="hole"/><circle cx="${mx}" cy="${myc}" r="${mR}" class="hole"/><circle cx="${rx}" cy="${ryc}" r="${rR}" class="hole"/>
      <line x1="${mDimX}" x2="${mDimX}" y1="${tTop}" y2="${myc - mR}" class="dim"/><text x="${mDimX + (side > 0 ? -4 : 4)}" y="${(tTop + myc - mR) / 2}" text-anchor="${side > 0 ? "end" : "start"}">中 ${esc(fi(m.spanMiddle))}</text>
      <line x1="${rDimX}" x2="${rDimX}" y1="${tTop}" y2="${ryc - rR}" class="dim"/><text x="${rDimX + (side > 0 ? 4 : -4)}" y="${(tTop + ryc - rR) / 2}" text-anchor="${side > 0 ? "start" : "end"}">薬 ${esc(fi(m.spanRing))}</text>
      <line x1="${cx - 40}" x2="${cx + 40}" y1="${tTop}" y2="${tTop}" class="ref"/>
      <text x="${cx}" y="${Math.min(myc, ryc) - Math.max(mR, rR) - 8}" text-anchor="middle">ブリッジ ${esc(fi(m.bridge))}</text>
      <text x="${cx}" y="${ty + tR + 16}" text-anchor="middle">親指 ${(+m.thumbDia).toFixed(3)}″ / 深さ ${esc(fi(m.thumbDepth))}</text>
      <text x="${mx}" y="${myc + mR + 14}" text-anchor="middle" class="small">${(+m.fingerDia).toFixed(3)}″</text>
      <text x="${rx}" y="${ryc + rR + 14}" text-anchor="middle" class="small">${(+m.ringDia).toFixed(3)}″</text>
    </svg><p class="note">スパンは親指穴前縁から指穴前縁まで。ボールの外側から見た模式図（指穴が上、${hand === "left" ? "左" : "右"}投げ）。平均スパン ${esc(fi(span))}</p>`;
  }

  // ---------------------------------------------------------------- tab: arsenal
  function tabArsenal(c, body) {
    const items = store.arsenalOf(c.id).sort((a, b) => ["drilled", "planned", "retired"].indexOf(a.status) - ["drilled", "planned", "retired"].indexOf(b.status));
    const balls = store.balls();
    body.innerHTML = `
      <section class="panel add-item"><h3>ボールを追加</h3>
        ${balls.length ? `<div class="row">
          <select id="addBall" aria-label="カタログのボール">${balls.map(b => `<option value="${b.id}">${esc(ballName(b))}（${LABEL.core[b.coreType]} RG ${b.rgLow.toFixed(3)} / ${b.diff.toFixed(3)}）</option>`).join("")}</select>
          <label class="inline">重量 <input type="number" id="addWeight" value="15" min="6" max="16" step="1" style="width:60px"> lb</label>
          <button class="btn primary" id="btnAddItem">追加</button></div>` : `<p class="note">先に「ボール」タブでカタログにボールを登録してください。</p>`}
      </section>
      <div class="items">${items.map(it => itemCard(it)).join("") || `<p class="note">アーセナルは空です。</p>`}</div>`;
    const add = $("#btnAddItem");
    if (add) add.addEventListener("click", () => {
      const it = store.addItem(c.id, $("#addBall").value, { weightLb: +$("#addWeight").value || 15 });
      ui.openItem = it.id; tabArsenal(c, body); renderTabsCount(c);
    });
    body.querySelectorAll(".item").forEach(card => bindItemCard(card, c, body));
  }
  function renderTabsCount(c) {
    const t = mgr.querySelector('[data-tab="arsenal"]'); if (t) t.textContent = `アーセナル (${store.arsenalOf(c.id).length})`;
    const li = mgr.querySelector(`[data-cid="${c.id}"] .badge`); if (li) li.textContent = store.arsenalOf(c.id).filter(a => a.status !== "retired").length + "球";
  }
  function resultLine(r) {
    if (!r) return `<span class="muted">未計算</span>`;
    return `フレア ${fx(r.flarePerRev, 2)}″/回転 · ブレイクポイント ${fx(r.breakpointFt, 0)} ft・${fx(r.breakpointBoard)}枚 · 曲がり幅 ${fx(r.hookBoards)}枚 · 入射角 ${fx(r.entryAngle)}°`
      + (r.pattern ? ` <span class="muted">（${r.pattern.patLen} ft${r.pattern.house === "house" ? "・ハウス" : ""}）</span>` : "");
  }
  function itemCard(it) {
    const b = store.ball(it.ballId);
    return `<article class="item status-${it.status}" data-iid="${it.id}">
      <header>
        <span class="badge s-${it.status}">${LABEL.status[it.status]}</span>
        <b>${esc(ballName(b))}</b><span class="muted">${it.weightLb} lb${it.serial ? " · " + esc(it.serial) : ""}</span>
        <span class="chip">${esc(layoutText(it))}</span>
        <span class="spacer"></span>
        <button class="btn" data-act="design">設計で開く</button>
        <button class="btn" data-act="cand">候補比較</button>
        <button class="btn" data-act="sheet">ドリルシート</button>
      </header>
      <div class="res">${resultLine(it.results)} <button class="link" data-act="calc">再計算</button></div>
      <details${ui.openItem === it.id ? " open" : ""}><summary>詳細を編集</summary>${formHtml(ITEM_FIELDS, it)}
        <p class="note">PIN–CG・トップウェイト・CGの向きはボール個体のスペック（箱・測定値）。低RG軸／高RG軸のずれは、スピナーで実測した場合のみ入力します。</p>
        <button class="btn bad" data-act="del">アーセナルから削除</button></details>
    </article>`;
  }
  function bindItemCard(card, c, body) {
    const it = store.item(card.dataset.iid);
    bindForm(card.querySelector(".form"), ITEM_FIELDS, (k, v) => {
      store.updateItem(it.id, { [k]: v });
      if (["status", "weightLb", "serial", "drill", "pinPap", "val"].includes(k)) { ui.openItem = it.id; tabArsenal(c, body); }
    });
    card.querySelectorAll("[data-act]").forEach(btn => btn.addEventListener("click", () => {
      const act = btn.dataset.act;
      if (act === "design") openDesigner(c.id, it.id);
      else if (act === "cand") { ui.tab = "cand"; ui.candItemId = it.id; renderCustomerDetail(); }
      else if (act === "sheet") printSheet(drillSheetHtml(it));
      else if (act === "calc") {
        btn.textContent = "計算中…";
        setTimeout(() => { recalcItem(it); ui.openItem = null; tabArsenal(c, body); toast("再計算しました"); }, 10);
      } else if (act === "del") {
        if (!confirm("このボールをアーセナルから削除しますか？")) return;
        store.removeItem(it.id); tabArsenal(c, body); renderTabsCount(c);
      }
    }));
  }
  function recalcItem(it, pattern) {
    const p = pattern || store.db.settings.pattern;
    const ev = E.evaluate(itemState(it, p));
    const r = { ...E.summary(ev), pattern: { ...p }, at: S.today() };
    store.updateItem(it.id, { results: r });
    return { ev, r };
  }

  // ---------------------------------------------------------------- pattern picker (shared)
  const PATTERNS = [
    { label: "ハウス 40ft", patLen: 40, patVol: 1, house: "house" }, { label: "ハウス 42ft", patLen: 42, patVol: 1, house: "house" },
    { label: "スポーツ 45ft", patLen: 45, patVol: 1.2, house: "flat" }, { label: "USBC研究 53ft", patLen: 53, patVol: 1, house: "flat" },
    { label: "ショート 35ft", patLen: 35, patVol: 0.8, house: "flat" }
  ];
  function patternHtml() {
    const p = store.db.settings.pattern;
    return `<div class="pattern">
      <span class="muted">オイルパターン</span>
      ${PATTERNS.map((x, i) => `<button class="chipbtn" data-pat="${i}" aria-pressed="${x.patLen === p.patLen && x.patVol === p.patVol && x.house === p.house}">${x.label}</button>`).join("")}
      <label class="inline">長さ <input type="number" id="patLen" min="30" max="56" step="1" value="${p.patLen}" style="width:58px"> ft</label>
      <label class="inline">量 <input type="number" id="patVol" min="0.3" max="2" step="0.05" value="${p.patVol}" style="width:58px">×</label>
      <select id="patHouse" aria-label="パターン形状"><option value="house"${p.house === "house" ? " selected" : ""}>ハウス（外側が薄い）</option><option value="flat"${p.house !== "house" ? " selected" : ""}>フラット</option></select>
    </div>`;
  }
  function bindPattern(root, rerun) {
    root.querySelectorAll("[data-pat]").forEach(b => b.addEventListener("click", () => { const { label, ...v } = PATTERNS[+b.dataset.pat]; store.setSettings({ pattern: v }); rerun(); }));
    const upd = () => { store.setSettings({ pattern: { patLen: +$("#patLen").value || 42, patVol: +$("#patVol").value || 1, house: $("#patHouse").value } }); rerun(); };
    ["#patLen", "#patVol", "#patHouse"].forEach(s => root.querySelector(s).addEventListener("change", upd));
  }

  // ---------------------------------------------------------------- tab: arsenal comparison
  function tabCompare(c, body) {
    const items = store.arsenalOf(c.id).filter(a => a.status !== "retired" && store.ball(a.ballId));
    const pattern = { ...store.db.settings.pattern };
    body.innerHTML = `
      <section class="panel">${patternHtml()}
        <p class="note">同じボウラー（球速・回転数・アクシス・PAP）が同じラインで投げたときの、ドリル後の各ボールの軌跡を計算しています。ボールの差だけを比べるための図で、実際の立ち位置・目標の調整は含みません。</p>
      </section>
      ${items.length ? `<section class="panel"><div id="cmpChart"><p class="note">計算中…</p></div><table class="data cmp" id="cmpTable"></table></section>
      <section class="panel"><h3>役割の重複と隙間</h3><div id="gapBox"><p class="note">計算中…</p></div></section>` : `<p class="note">比較するボール（予定・ドリル済）がありません。</p>`}`;
    bindPattern(body, () => tabCompare(c, body));
    if (!items.length) return;
    const res = [];
    runQueue(items.map(it => itemState(it, pattern)), (i, ev) => { res[i] = ev; }, () => {
      const rows = items.map((it, i) => ({ it, ev: res[i], sum: res[i] ? E.summary(res[i]) : null, color: COLORS[i % COLORS.length] }));
      rows.forEach(r => { if (r.sum) store.updateItem(r.it.id, { results: { ...r.sum, pattern, at: S.today() } }); });
      const series = rows.filter(r => r.ev && r.ev.sim).map(r => ({ label: ballName(store.ball(r.it.ballId)), color: r.color, samples: r.ev.sim.drilled.samples, events: r.ev.sim.drilled.events }));
      $("#cmpChart").innerHTML = legendHtml(series) + laneSvg(series, pattern, c.profile.handedness);
      $("#cmpTable").innerHTML = `<tr><th>ボール</th><th>レイアウト</th><th>フレア″/回</th><th>BP ft</th><th>BP 枚</th><th>曲がり幅</th><th>入射角</th><th>ピン到達</th></tr>`
        + rows.map(r => `<tr><td><span class="dot" style="background:${r.color}"></span>${esc(ballName(store.ball(r.it.ballId)))}</td><td>${esc(layoutText(r.it))}</td>`
          + (r.sum ? `<td>${fx(r.sum.flarePerRev, 2)}</td><td>${fx(r.sum.breakpointFt, 0)}</td><td>${fx(r.sum.breakpointBoard)}</td><td>${fx(r.sum.hookBoards)}</td><td>${fx(r.sum.entryAngle)}°</td><td>${r.sum.gutter ? "ガター" : fx(r.sum.pinsBoard) + "枚"}</td>` : `<td colspan="6">計算エラー</td>`) + `</tr>`).join("");
      const g = gapAnalysis(rows.filter(r => r.sum && !r.sum.gutter));
      $("#gapBox").innerHTML = g.html;
      const btn = $("#btnFillGap");
      if (btn) btn.addEventListener("click", () => { ui.target = g.target; ui.tab = "cand"; renderCustomerDetail(); });
    });
  }
  /**
   * Order by total hook (boards). Neighbours closer than OVERLAP do the same job;
   * a step larger than GAP leaves a hole in the arsenal.
   */
  const OVERLAP = 1.5, GAP = 4;
  function gapAnalysis(rows) {
    if (rows.length < 2) return { html: `<p class="note">2球以上で比較できます。</p>`, target: null };
    const s = rows.slice().sort((a, b) => a.sum.hookBoards - b.sum.hookBoards);
    const name = r => esc(ballName(store.ball(r.it.ballId)));
    const lines = []; let best = null;
    for (let i = 1; i < s.length; i++) {
      const a = s[i - 1], b = s[i], d = b.sum.hookBoards - a.sum.hookBoards, dbp = Math.abs(b.sum.breakpointFt - a.sum.breakpointFt);
      if (d < OVERLAP && dbp < 3) lines.push(`<li class="warn">${name(a)} と ${name(b)}：曲がり幅の差 ${d.toFixed(1)}枚・ブレイクポイントの差 ${dbp.toFixed(0)} ft。<b>役割が重複</b>しています（表面・レイアウトの変更を検討）</li>`);
      else if (d > GAP) {
        lines.push(`<li class="info">${name(a)}（${a.sum.hookBoards.toFixed(1)}枚）と ${name(b)}（${b.sum.hookBoards.toFixed(1)}枚）の間に <b>${d.toFixed(1)}枚の隙間</b></li>`);
        if (!best || d > best.d) best = { d, a, b };
      } else lines.push(`<li class="ok">${name(a)} → ${name(b)}：${d.toFixed(1)}枚の段差（適度）</li>`);
    }
    const strongest = s[s.length - 1], weakest = s[0];
    let target = null;
    if (best) target = { hook: +((best.a.sum.hookBoards + best.b.sum.hookBoards) / 2).toFixed(1), bp: Math.round((best.a.sum.breakpointFt + best.b.sum.breakpointFt) / 2) };
    return {
      target,
      html: `<p class="note">曲がり幅の小さい順：${s.map(r => `${name(r)} ${r.sum.hookBoards.toFixed(1)}枚`).join(" → ")}。基準：差 ${OVERLAP}枚未満かつブレイクポイント差3 ft未満で重複、${GAP}枚超で隙間（目安。お店の基準に合わせて調整してください）。</p>
        <ul class="warnings">${lines.join("")}</ul>
        <p class="note">最も曲がるボール：${name(strongest)}（${strongest.sum.hookBoards.toFixed(1)}枚）／最も曲がらないボール：${name(weakest)}（${weakest.sum.hookBoards.toFixed(1)}枚）</p>
        ${target ? `<button class="btn primary" id="btnFillGap">隙間（曲がり幅 ${target.hook}枚・BP ${target.bp} ft）を埋めるレイアウトを探す</button>` : ""}`
    };
  }

  // ---------------------------------------------------------------- tab: layout candidates
  const CANDIDATES = [
    { drill: 20, pinPap: 3.375, val: 30 }, { drill: 45, pinPap: 4, val: 45 }, { drill: 50, pinPap: 5, val: 45 },
    { drill: 60, pinPap: 4.5, val: 60 }, { drill: 70, pinPap: 5.5, val: 70 }, { drill: 90, pinPap: 5, val: 70 }
  ];
  function tabCandidates(c, body) {
    const items = store.arsenalOf(c.id).filter(a => store.ball(a.ballId));
    if (!items.length) { body.innerHTML = `<p class="note">アーセナルにボールを追加すると、穴あけ前にレイアウト候補を比較できます。</p>`; return; }
    let it = items.find(a => a.id === ui.candItemId) || items.find(a => a.status === "planned") || items[0];
    ui.candItemId = it.id;
    ui.cands = ui.cands && ui.cands.forItem === it.id ? ui.cands : { forItem: it.id, list: [{ drill: it.drill, pinPap: it.pinPap, val: it.val, current: true }, ...CANDIDATES.map(x => ({ ...x }))] };
    const t = ui.target || {};
    const pattern = { ...store.db.settings.pattern };
    body.innerHTML = `
      <section class="panel">
        <div class="row wrap">
          <label class="inline">ボール <select id="candItem">${items.map(a => `<option value="${a.id}"${a.id === it.id ? " selected" : ""}>${esc(ballName(store.ball(a.ballId)))} ${a.weightLb} lb（${LABEL.status[a.status]}）</option>`).join("")}</select></label>
          <label class="inline">目標の曲がり幅 <input type="number" id="tHook" step="0.5" value="${t.hook ?? ""}" placeholder="任意" style="width:70px"> 枚</label>
          <label class="inline">目標のブレイクポイント <input type="number" id="tBp" step="1" value="${t.bp ?? ""}" placeholder="任意" style="width:70px"> ft</label>
        </div>
        ${patternHtml()}
        <p class="note">候補ごとにドリル後のRG・バランス・フレア・レーン上の軌跡を計算します。目標を入れると近い順に並べます（曲がり幅1枚 ＝ ブレイクポイント4 ft として合算。USBC上限超えやピンバッファ不足は大きく減点）。</p>
      </section>
      <section class="panel">
        <table class="data cmp cand" id="candTable"></table>
        <div class="row"><span class="muted">候補を追加</span>
          <input id="cDrill" type="number" step="1" placeholder="角度°" style="width:70px"><input id="cPinPap" placeholder="PIN–PAP ″" style="width:80px"><input id="cVal" type="number" step="1" placeholder="VAL°" style="width:70px">
          <button class="btn" id="btnAddCand">追加</button></div>
        <div id="candChart"></div>
      </section>`;
    $("#candItem").addEventListener("change", e => { ui.candItemId = e.target.value; ui.cands = null; tabCandidates(c, body); });
    ["#tHook", "#tBp"].forEach(s => $(s).addEventListener("change", () => {
      const h = parseFloat($("#tHook").value), b = parseFloat($("#tBp").value);
      ui.target = { hook: Number.isFinite(h) ? h : null, bp: Number.isFinite(b) ? b : null }; tabCandidates(c, body);
    }));
    bindPattern(body, () => tabCandidates(c, body));
    $("#btnAddCand").addEventListener("click", () => {
      const d = parseFloat($("#cDrill").value), p = L.parseInches($("#cPinPap").value), v = parseFloat($("#cVal").value);
      if (![d, p, v].every(Number.isFinite)) { toast("角度・PIN–PAP・VALを入力してください"); return; }
      ui.cands.list.push({ drill: d, pinPap: p, val: v }); tabCandidates(c, body);
    });
    const base = itemState(it, pattern);
    const list = ui.cands.list;
    const states = list.map(x => ({ ...base, drill: x.drill, pinPap: x.pinPap, val: x.val }));
    $("#candTable").innerHTML = `<tr><td class="muted" colspan="11">計算中…（${list.length}候補）</td></tr>`;
    const res = [];
    runQueue(states, (i, ev) => { res[i] = ev; }, () => {
      const rows = list.map((x, i) => {
        const ev = res[i], sum = ev ? E.summary(ev) : null;
        const warn = ev ? ev.warnings.filter(w => w.level === "warn") : [];
        let score = null;
        if (sum && (t.hook != null || t.bp != null)) {
          score = 0;
          if (t.hook != null) score += Math.abs((sum.gutter ? 0 : sum.hookBoards) - t.hook);
          if (t.bp != null) score += Math.abs(sum.breakpointFt - t.bp) / 4;
          if (sum.gutter) score += 20;
          score += warn.length * 10;
        }
        return { x, ev, sum, warn, score, color: COLORS[i % COLORS.length] };
      });
      const order = rows.slice().sort((a, b) => (a.score == null ? 0 : a.score) - (b.score == null ? 0 : b.score));
      const bestRow = rows.some(r => r.score != null) ? order[0] : null;
      $("#candTable").innerHTML = `<tr><th>レイアウト</th><th>ピンバッファ</th><th>RG/Diff（後）</th><th>フレア″/回</th><th>BP ft・枚</th><th>曲がり幅</th><th>入射角</th><th>トップ/サイド/指 oz</th><th>判定</th>${bestRow ? "<th>目標差</th>" : ""}<th></th></tr>`
        + (bestRow ? order : rows).map(r => {
          const i = rows.indexOf(r), s = r.sum, d = r.ev && r.ev.layout.derived;
          return `<tr class="${r === bestRow ? "best" : ""}">
            <td><span class="dot" style="background:${r.color}"></span>${esc(layoutText(r.x))}${r.x.current ? ` <span class="muted">現在</span>` : ""}</td>`
            + (s ? `<td>${d ? fi(d.pinBuffer) : "—"}</td><td>${s.rgLow.toFixed(3)} / ${s.diff.toFixed(3)}</td><td>${fx(s.flarePerRev, 2)}</td><td>${fx(s.breakpointFt, 0)}・${fx(s.breakpointBoard)}</td>
              <td>${s.gutter ? "ガター" : fx(s.hookBoards)}</td><td>${fx(s.entryAngle)}°</td><td>${fx(s.top, 2)} / ${fx(s.side, 2)} / ${fx(s.finger, 2)}</td>
              <td title="${esc(r.warn.map(w => w.text).join("\n"))}">${r.warn.length ? `<span class="warn">注意 ${r.warn.length}</span>` : `<span class="ok">OK</span>`}</td>${bestRow ? `<td>${fx(r.score, 1)}</td>` : ""}`
              : `<td colspan="${bestRow ? 9 : 8}">計算エラー</td>`)
            + `<td class="acts"><button class="link" data-adopt="${i}">採用</button> <button class="link" data-open="${i}">設計</button>${r.x.current ? "" : ` <button class="link" data-rm="${i}" aria-label="候補を削除">×</button>`}</td></tr>`;
        }).join("");
      const series = rows.filter(r => r.ev && r.ev.sim).map(r => ({ label: layoutText(r.x), color: r.color, samples: r.ev.sim.drilled.samples, events: r.ev.sim.drilled.events, width: r === bestRow ? 3.4 : 1.8 }));
      $("#candChart").innerHTML = legendHtml(series) + laneSvg(series, pattern, c.profile.handedness);
      body.querySelectorAll("[data-adopt]").forEach(b => b.addEventListener("click", () => {
        const r = rows[+b.dataset.adopt];
        store.updateItem(it.id, { drill: r.x.drill, pinPap: r.x.pinPap, val: r.x.val, results: r.sum ? { ...r.sum, pattern, at: S.today() } : null });
        ui.cands = null; toast(`${layoutText(r.x)} を採用しました`); tabCandidates(c, body);
      }));
      body.querySelectorAll("[data-open]").forEach(b => b.addEventListener("click", () => {
        const r = rows[+b.dataset.open]; openDesigner(c.id, it.id, { drill: r.x.drill, pinPap: r.x.pinPap, val: r.x.val });
      }));
      body.querySelectorAll("[data-rm]").forEach(b => b.addEventListener("click", () => { list.splice(+b.dataset.rm, 1); tabCandidates(c, body); }));
    });
  }

  // ===================================================================== ball catalog
  const WEIGHTS = [16, 15, 14, 13, 12];
  function renderBalls() {
    const q = ui.ballSearch.trim().toLowerCase();
    const balls = store.balls().filter(b => !q || `${b.brand} ${b.name} ${b.cover}`.toLowerCase().includes(q));
    if (ui.ballId && !store.ball(ui.ballId)) ui.ballId = null;
    const use = id => store.db.arsenal.filter(a => a.ballId === id);
    mgr.innerHTML = `
      <div class="mgr-page">
        <aside class="mgr-list">
          <div class="mgr-list-head">
            <input type="search" id="ballSearch" placeholder="メーカー・ボール名・カバー" value="${esc(ui.ballSearch)}" aria-label="ボール検索">
            <button class="btn primary" id="btnNewBall">＋ 新規ボール</button>
          </div>
          <ul class="list">${balls.map(b => `<li><button data-bid="${b.id}" aria-pressed="${b.id === ui.ballId}"><b>${esc(b.name || "（名称未設定）")}</b>
            <span>${esc(b.brand)} · ${LABEL.core[b.coreType]} · ${b.rgLow.toFixed(3)} / ${b.diff.toFixed(3)}${b.coreType === "asymmetric" ? " / " + b.intDiff.toFixed(3) : ""}</span><span class="badge">${use(b.id).length}</span></button></li>`).join("")
            || `<li class="empty">${store.db.balls.length ? "該当なし" : "ボールが登録されていません"}</li>`}</ul>
          <div class="mgr-foot"><button class="btn" id="btnSamples" title="実在の製品ではない汎用サンプルを3個追加">汎用サンプルを追加</button></div>
          ${dataFooter()}
        </aside>
        <div class="mgr-main" id="ballDetail"></div>
      </div>`;
    $("#ballSearch").addEventListener("input", e => { ui.ballSearch = e.target.value; const pos = e.target.selectionStart; renderBalls(); const s = $("#ballSearch"); s.focus(); s.setSelectionRange(pos, pos); });
    $("#btnNewBall").addEventListener("click", () => { const b = store.addBall({ name: "" }); ui.ballId = b.id; renderBalls(); const n = mgr.querySelector('[data-k="name"]'); if (n) n.focus(); });
    $("#btnSamples").addEventListener("click", () => { const a = addSampleBalls(); ui.ballId = a[0].id; renderBalls(); });
    mgr.querySelectorAll("[data-bid]").forEach(b => b.addEventListener("click", () => { ui.ballId = b.dataset.bid; savePrefs(); renderBalls(); }));
    bindDataFooter();
    const box = $("#ballDetail");
    const b = ui.ballId && store.ball(ui.ballId);
    if (!b) {
      box.innerHTML = `<div class="welcome"><h2>ボールカタログ</h2><p>メーカーのスペック表（重量別のRG・ディファレンシャル・中間ディファレンシャル）とカバーの情報を登録します。登録したボールは顧客のアーセナルに追加して、レイアウトとレーン上の挙動を計算できます。</p>
        <p class="note">RGとディファレンシャルは重量によって違います。ボールの詳細画面で重量別の値を入力すると、アーセナルの重量に合わせて使い分けます。</p></div>`;
      return;
    }
    const users = use(b.id);
    box.innerHTML = `
      <div class="detail-head"><div><h2>${esc(ballName(b))}</h2><span class="muted">${LABEL.core[b.coreType]}コア</span></div></div>
      <section class="panel"><h3>スペック（基準の重量。通常は15 lb）</h3>${formHtml(BALL_FIELDS, b)}
        <p class="note">USBC規格（13 lb以上）: RG 2.447″–2.813″、トータルDiff ≤ 0.060″。中間Diff ≥ 0.010″ のボールはPSAマーク必須。μ_dry は表面状態の目安で、メーカーは数値を公表していません。</p></section>
      <section class="panel"><h3>重量別スペック（空欄 = 上の値）</h3>
        <table class="data cmp weights-tbl"><tr><th>重量</th><th>RG</th><th>Diff</th><th>中間Diff</th></tr>
        ${WEIGHTS.map(w => { const s = (b.byWeight || {})[w] || {}; return `<tr><td>${w} lb</td>${["rgLow", "diff", "intDiff"].map(k => `<td><input type="number" step="0.001" data-w="${w}" data-wk="${k}" value="${s[k] ?? ""}" placeholder="${(b[k] ?? 0).toFixed(3)}"></td>`).join("")}</tr>`; }).join("")}</table></section>
      <section class="panel"><h3>使用中（${users.length}）</h3>${users.length ? `<ul class="plain">${users.map(a => { const c = store.customer(a.customerId); return `<li><button class="link" data-goto="${a.customerId}">${esc(c ? c.name || "（氏名未入力）" : "?")}</button> ${a.weightLb} lb · ${esc(layoutText(a))} · ${LABEL.status[a.status]}</li>`; }).join("")}</ul>` : `<p class="note">まだどの顧客にも使われていません。</p>`}
        <button class="btn bad" id="btnDelBall"${users.length ? " disabled title=\"使用中のボールは削除できません\"" : ""}>カタログから削除</button></section>`;
    bindForm(box.querySelector(".form"), BALL_FIELDS, (k, v) => {
      store.updateBall(b.id, { [k]: v });
      if (["name", "brand", "coreType", "rgLow", "diff", "intDiff"].includes(k)) renderBalls();
    });
    box.querySelectorAll("[data-w]").forEach(inp => inp.addEventListener("change", () => {
      const w = inp.dataset.w, k = inp.dataset.wk, v = parseFloat(inp.value);
      const cur = { ...((b.byWeight || {})[w] || {}) };
      if (Number.isFinite(v)) cur[k] = v; else delete cur[k];
      const byWeight = { ...(b.byWeight || {}) };
      if (Object.keys(cur).length) byWeight[w] = cur; else delete byWeight[w];
      store.updateBall(b.id, { byWeight });
    }));
    box.querySelectorAll("[data-goto]").forEach(x => x.addEventListener("click", () => { ui.customerId = x.dataset.goto; ui.tab = "arsenal"; setMode("customers"); }));
    $("#btnDelBall").addEventListener("click", () => { if (confirm("このボールをカタログから削除しますか？") && store.removeBall(b.id)) { ui.ballId = null; renderBalls(); } });
  }

  // ===================================================================== backup (export / import)
  function dataFooter() {
    const n = store.db;
    return `<div class="mgr-foot data">
      <span class="muted">${n.customers.length}名 · ${n.balls.length}ボール · ${n.arsenal.length}アーセナル${store.persisted ? "" : ` · <span class="warn">保存できません（ブラウザの設定を確認）</span>`}</span>
      <div class="row"><button class="btn" id="btnExport">書き出し</button><button class="btn" id="btnImport">読み込み</button></div>
    </div>`;
  }
  function bindDataFooter() {
    $("#btnExport").addEventListener("click", () => {
      const text = store.exportJson();
      const blob = new Blob([text], { type: "application/json" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob); a.download = `drilllayout-backup-${S.today()}.json`;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      toast("バックアップ（JSON）を書き出しました。個人情報を含むので取り扱いに注意してください");
    });
    $("#btnImport").addEventListener("click", openImportDialog);
  }
  function openImportDialog() {
    const dlg = $("#dlg");
    dlg.innerHTML = `<form method="dialog" class="dlg">
      <h3>バックアップの読み込み</h3>
      <p class="note">「書き出し」で保存したJSONファイルを選ぶか、内容を貼り付けてください。</p>
      <input type="file" id="impFile" accept="application/json,.json">
      <textarea id="impText" rows="6" placeholder="JSONを貼り付け"></textarea>
      <label class="inline"><input type="radio" name="impMode" value="merge" checked> 追加（同じIDのデータはそのまま）</label>
      <label class="inline"><input type="radio" name="impMode" value="replace"> 置き換え（今のデータをすべて消して読み込む）</label>
      <div class="row end"><button class="btn" value="cancel">キャンセル</button><button class="btn primary" id="impGo" value="ok">読み込む</button></div>
    </form>`;
    $("#impFile").addEventListener("change", async e => { const f = e.target.files[0]; if (f) $("#impText").value = await f.text(); });
    $("#impGo").addEventListener("click", e => {
      e.preventDefault();
      const mode = dlg.querySelector('[name="impMode"]:checked').value;
      if (mode === "replace" && !confirm("今のデータをすべて置き換えます。よろしいですか？")) return;
      try {
        const r = store.importJson($("#impText").value, mode);
        dlg.close(); render();
        toast(`読み込みました：顧客 ${r.customers}・ボール ${r.balls}・アーセナル ${r.arsenal}`);
      } catch (err) { toast("読み込めませんでした（JSONの形式を確認してください）"); console.error(err); }
    });
    dlg.showModal();
  }

  // ===================================================================== designer integration
  function openDesigner(customerId, itemId, override) {
    const c = store.customer(customerId); if (!c) return;
    const it = itemId ? store.item(itemId) : null;
    const st = S.toDesignerState({ customer: c, measure: store.currentMeasure(c), ball: it ? store.ball(it.ballId) : null, item: it, settings: store.db.settings });
    API.apply(it ? { ...API.DEFAULTS, ...st, ...(override || {}) } : st);
    ui.ctx = { customerId, itemId: it ? it.id : null };
    setMode("design");
  }
  function renderCtx() {
    const bar = $("#ctxBar");
    const c = ui.ctx && store.customer(ui.ctx.customerId);
    document.body.classList.toggle("has-ctx", !!c);
    if (!c) { bar.hidden = true; ui.ctx = null; return; }
    const it = ui.ctx.itemId && store.item(ui.ctx.itemId);
    bar.hidden = false;
    bar.innerHTML = `<span class="ctx-who"><b>${esc(c.name || "（氏名未入力）")}</b>${it ? ` · ${esc(ballName(store.ball(it.ballId)))} ${it.weightLb} lb` : ` · <span class="muted">ボール未選択</span>`}</span>
      <button class="btn" id="ctxMeasure" title="ボウラー情報と最新のメジャーシートを設計に反映">メジャー反映</button>
      <button class="btn primary" id="ctxSave">アーセナルに保存</button>
      <button class="btn" id="ctxBack">顧客へ戻る</button>
      <button class="btn icon" id="ctxClose" title="顧客との関連付けを解除" aria-label="閉じる">×</button>`;
    $("#ctxMeasure").addEventListener("click", () => {
      API.apply(S.toDesignerState({ customer: c, measure: store.currentMeasure(c) }));
      toast("ボウラー情報とメジャーシートを反映しました");
    });
    $("#ctxSave").addEventListener("click", () => saveFromDesigner(c, it));
    $("#ctxBack").addEventListener("click", () => { ui.customerId = c.id; ui.tab = it ? "arsenal" : "info"; setMode("customers"); });
    $("#ctxClose").addEventListener("click", () => { ui.ctx = null; renderCtx(); });
  }
  const PROFILE_KEYS = ["handedness", "papOver", "papUp", "speed", "rpm", "axisRot", "axisTilt", "launch", "release"];
  const GRIP_KEYS = ["spanMiddle", "spanRing", "bridge", "fingerDia", "fingerDepth", "ringDia", "ringDepth", "thumbDia", "thumbDepth"];
  const near = (a, b) => (typeof a === "number" && typeof b === "number" ? Math.abs(a - b) < 1e-6 : a === b);
  function saveFromDesigner(c, it) {
    const st = API.getState();
    const m = store.currentMeasure(c);
    const profChanged = PROFILE_KEYS.filter(k => !near(st[k], c.profile[k]));
    const gripChanged = m ? GRIP_KEYS.filter(k => !near(st[k], m[k])) : [];
    const balls = store.balls();
    const dlg = $("#dlg");
    dlg.innerHTML = `<form method="dialog" class="dlg">
      <h3>アーセナルに保存</h3>
      ${it ? `<p>${esc(ballName(store.ball(it.ballId)))} ${it.weightLb} lb のレイアウトとボール個体のスペックを、設計中の値で更新します。</p>`
        : `<label class="ff"><span>ボール</span><select id="svBall">${balls.map(b => `<option value="${b.id}">${esc(ballName(b))}</option>`).join("")}<option value="__new">＋ 設計中のRG値で新しいボールを登録</option></select></label>
           <label class="ff" id="svNameRow" hidden><span>新しいボールの名前</span><input id="svName" placeholder="例：メーカー ボール名"></label>`}
      ${profChanged.length ? `<label class="inline"><input type="checkbox" id="svProfile"> ボウラー情報も更新（${profChanged.length}項目：PAP・球速など）</label>` : ""}
      ${gripChanged.length ? `<label class="inline"><input type="checkbox" id="svGrip"> グリップを新しいメジャーシートとして記録（${gripChanged.length}項目）</label>` : ""}
      <p class="note">保存時に、現在のオイルパターンで結果（フレア・ブレイクポイント・曲がり幅）を計算して記録します。</p>
      <div class="row end"><button class="btn" value="cancel">キャンセル</button><button class="btn primary" id="svGo" value="ok">保存</button></div>
    </form>`;
    const sel = $("#svBall");
    if (sel) { if (!balls.length) sel.value = "__new"; const tog = () => { $("#svNameRow").hidden = sel.value !== "__new"; }; sel.addEventListener("change", tog); tog(); }
    $("#svGo").addEventListener("click", e => {
      e.preventDefault();
      let item = it;
      if (!item) {
        let ballId = sel.value;
        if (ballId === "__new") {
          const name = $("#svName").value.trim();
          if (!name) { toast("新しいボールの名前を入力してください"); return; }
          ballId = store.addBall({ name, coreType: st.coreType, rgLow: st.rgLow, diff: st.diff, intDiff: st.intDiff, muDry: st.muDry }).id;
        }
        item = store.addItem(c.id, ballId, {});
      }
      const ball = store.ball(item.ballId);
      const fields = S.itemFieldsFromDesigner(st);
      fields.muDry = ball && near(st.muDry, ball.muDry) ? null : st.muDry;
      const pattern = { patLen: st.patLen, patVol: st.patVol, house: st.house };
      let results = null;
      try { results = { ...E.summary(E.evaluate(st)), pattern, at: S.today() }; } catch (err) { console.error(err); }
      store.updateItem(item.id, { ...fields, results });
      if ($("#svProfile") && $("#svProfile").checked) store.updateCustomer(c.id, { profile: Object.fromEntries(PROFILE_KEYS.map(k => [k, st[k]])) });
      if ($("#svGrip") && $("#svGrip").checked) store.addMeasure(c.id, Object.fromEntries(GRIP_KEYS.map(k => [k, st[k]])));
      ui.ctx = { customerId: c.id, itemId: item.id };
      dlg.close(); renderCtx(); toast("アーセナルに保存しました");
    });
    dlg.showModal();
  }

  // ===================================================================== printable sheets
  function printSheet(html) {
    const box = $("#printSheet");
    box.innerHTML = html;
    document.body.classList.add("printing");
    const done = () => { document.body.classList.remove("printing"); window.removeEventListener("afterprint", done); };
    window.addEventListener("afterprint", done);
    setTimeout(() => { window.print(); setTimeout(done, 500); }, 50);
  }
  const row = (k, v) => `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>`;
  function measureRows(m) {
    const pitch = (f, l) => `${L.formatInches(f, { plus: true })} / ${L.formatInches(l, { plus: true })}`;
    return row("測定日", m.date) + row("グリップ", LABEL.fit[m.fit] || m.fit)
      + row("スパン 中指 / 薬指", `${fi(m.spanMiddle)} / ${fi(m.spanRing)}`) + row("ブリッジ", fi(m.bridge))
      + row("親指 径 / 深さ", `${(+m.thumbDia).toFixed(3)}″ / ${fi(m.thumbDepth)}`) + row("親指 ピッチ 前後 / 左右", pitch(m.thumbPitchFwd, m.thumbPitchLat)) + row("親指 インサート", m.thumbInsert || "—")
      + row("中指 径 / 深さ", `${(+m.fingerDia).toFixed(3)}″ / ${fi(m.fingerDepth)}`) + row("中指 ピッチ", pitch(m.middlePitchFwd, m.middlePitchLat)) + row("中指 インサート", m.middleInsert || "—")
      + row("薬指 径 / 深さ", `${(+m.ringDia).toFixed(3)}″ / ${fi(m.ringDepth)}`) + row("薬指 ピッチ", pitch(m.ringPitchFwd, m.ringPitchLat)) + row("薬指 インサート", m.ringInsert || "—")
      + (m.cutNotes ? row("カット等", m.cutNotes) : "") + (m.notes ? row("メモ", m.notes) : "");
  }
  function measureSheetHtml(c, m) {
    return `<h1>メジャーシート</h1><p>${esc(c.name)} 様${c.memberNo ? "（会員番号 " + esc(c.memberNo) + "）" : ""} · ${c.profile.handedness === "left" ? "左投げ" : "右投げ"}</p>
      <div class="cols"><table>${measureRows(m)}</table><div>${gripSvg(m, c.profile.handedness)}</div></div>`;
  }
  function drillSheetHtml(it) {
    const c = store.customer(it.customerId), b = store.ball(it.ballId), m = store.currentMeasure(c), p = c.profile;
    let ev = null;
    try { ev = E.evaluate(itemState(it), { lane: true }); } catch (e) { console.error(e); }
    const s = ev ? E.summary(ev) : null, d = ev && ev.layout.derived;
    const spec = S.ballSpec(b || {}, it.weightLb);
    return `<h1>ドリルシート</h1>
      <p>${esc(c.name)} 様${c.memberNo ? "（会員番号 " + esc(c.memberNo) + "）" : ""} · 作成日 ${esc(S.today())}</p>
      <div class="cols">
        <div><h2>ボール</h2><table>${row("ボール", ballName(b))}${row("重量 / シリアル", `${it.weightLb} lb / ${it.serial || "—"}`)}
          ${row("コア / RG / Diff / 中間Diff", `${LABEL.core[b ? b.coreType : "symmetric"]} / ${fx(spec.rgLow, 3)} / ${fx(spec.diff, 3)} / ${fx(spec.intDiff, 3)}`)}
          ${row("PIN–CG / CGの向き / PIN–MB", `${fi(it.pinToCg)} / ${Math.round(it.cgAngle)}° / ${fi(it.pinToMb)}`)}${row("トップウェイト", `${it.topWeight} oz`)}${row("表面", it.surface || (b && b.boxFinish) || "—")}</table>
          <h2>レイアウト（Dual Angle）</h2><table>${row("レイアウト", layoutText(it))}${row("PAP", `${fi(p.papOver)} → ${fi(Math.abs(p.papUp))} ${p.papUp >= 0 ? "↑" : "↓"}（${p.handedness === "left" ? "左" : "右"}投げ）`)}
          ${d ? row("ピンバッファ / PIN–GC", `${fi(d.pinBuffer)} / ${fi(d.pinToGc)}`) + row("PSA–PAP", fi(d.psaToPap)) : ""}</table></div>
        <div><h2>グリップ</h2><table>${m ? measureRows(m) : ""}</table></div>
      </div>
      ${s ? `<h2>予測（ドリル後・${esc(store.db.settings.pattern.patLen)} ft）</h2><table>
        ${row("RG / Diff / 中間Diff（ドリル後）", `${s.rgLow.toFixed(3)} / ${s.diff.toFixed(3)} / ${s.intDiff.toFixed(3)}`)}
        ${row("静的重量 トップ / サイド / フィンガー", `${fx(s.top, 2)} / ${fx(s.side, 2)} / ${fx(s.finger, 2)} oz`)}
        ${row("フレア（1回転あたり）", `${fx(s.flarePerRev, 2)}″`)}${row("ブレイクポイント", `${fx(s.breakpointFt, 0)} ft・${fx(s.breakpointBoard)}枚`)}
        ${row("曲がり幅 / 入射角", `${fx(s.hookBoards)}枚 / ${fx(s.entryAngle)}°`)}
        ${row("チェック", ev.warnings.filter(w => w.level === "warn").map(w => w.text).join(" / ") || "USBC規定の範囲内")}</table>` : ""}
      ${it.notes ? `<h2>メモ</h2><p>${esc(it.notes)}</p>` : ""}
      <p class="sign">ドリル担当 ＿＿＿＿＿＿　　確認 ＿＿＿＿＿＿　　ドリル日 ${esc(it.drilledAt || "＿＿＿＿")}</p>`;
  }

  // ===================================================================== start
  store.onChange(() => { if (ui.mode === "design") renderCtx(); });
  const startMode = location.hash.length > 1 ? "design" : (store.db.customers.length || !location.hash ? "customers" : "design");
  setMode(startMode);
  window.ProShop = { store, setMode, openDesigner, ui };
})();
