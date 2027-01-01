/*
 * Pro-shop workflow, built into the app's layout (left: inputs, right: 3D view and results):
 *
 *   1. お客様          personal information only (name, kana, registration number,
 *                      contact, handedness, bowling style), with a change history.
 *   2. メジャーシート   dated sheets per customer. The selected sheet is loaded into the
 *                      "メジャーシート" fieldset (js/app.js) and every edit there is saved
 *                      back to it; a re-measure adds a new sheet (history is kept).
 *   3. レイアウト       the designer draws the layout and the holes on the ball in 3D from
 *                      the sheet, ball and layout (js/evaluate.js), with the marking steps.
 *   4. ボール           maker catalog values (js/catalog.js): search, weight, RG / Diff
 *                      at that weight, source; balls not in it can be registered here.
 *   5. アーセナル        the customer's owned balls and balls to be drilled, each with its
 *                      ball, weight, marks, the sheet it is drilled with and its layout.
 *
 * Data: js/store.js (browser localStorage only; nothing is sent anywhere).
 */
(function () {
  "use strict";
  const FS = window.FitStats;
  const S = window.ProStore, E = window.Evaluate, L = window.DrillLayout, MS = window.MeasureSheet, BC = window.BallCatalog;
  const API = window.DesignerAPI;
  // service mode (js/service.js): the shop's data lives on the server and only in memory here — nothing personal is
  // written to this device; otherwise localStorage on the device
  const SERVICE = !!(window.LabSync && window.LabSync.on);
  const store = S.createStore(SERVICE || window.LAB_APP === "customer" ? S.memoryBackend() : null, { guard: p => (window.LabGate ? window.LabGate.assert(p) : true) });
  const CAT = store.catalog;
  const $ = sel => document.querySelector(sel);
  const G = () => window.LabGate;
  const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const fi = v => (Number.isFinite(v) ? L.formatInches(v) : "—");
  const f64 = v => (Number.isFinite(v) ? L.formatInches(v, { den: 64 }) : "—"); // measure-sheet values (1/64 grid)
  const fx = (v, n = 1) => (v == null || !Number.isFinite(v) ? "—" : (+v).toFixed(n));
  const layoutText = it => `${Math.round(it.drill)}° × ${fi(it.pinPap)} × ${Math.round(it.val)}°`;
  const LABEL = {
    status: S.ITEM_STATUS,
    core: { asymmetric: "非対称", symmetric: "対称" },
    hand: { right: "右投げ", left: "左投げ" },
    style: Object.fromEntries(MS.BOWLING_STYLES.map(t => [t.value, t.label]))
  };
  const COVER = BC.COVER_TYPES;
  const coverTypeOf = b => (b ? (b.coverType && b.coverType !== "unknown" ? b.coverType : BC.coverTypeOf(b.cover)) : "unknown");
  /** "パール（リアクティブ）・HK22 Aggression Pearl / 箱出し 1500 Grit Polished / 硬度 73-75" */
  function coverLine(b, { surface } = {}) {
    if (!b) return "—";
    const t = coverTypeOf(b);
    return [`${COVER[t] || COVER.unknown}${b.cover ? "・" + esc(b.cover) : ""}`,
      b.surface ? `箱出し ${esc(b.surface)}` : "", surface ? `現在 ${esc(surface)}` : "", b.hardness ? `硬度 ${esc(b.hardness)}` : ""].filter(Boolean).join(" / ");
  }
  const near = (a, b) => (typeof a === "number" && typeof b === "number" ? Math.abs(a - b) < 1e-6 : a === b);

  const ui = { customerId: null, measureId: null, itemId: null, ballRef: null, search: "", catQ: "", catFind: "", catBrand: "", armed: null, specWeight: null };

  function toast(msg) {
    const t = $("#toast"); t.textContent = msg; t.classList.add("show");
    clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove("show"), 2200);
  }
  // a save that fails (storage full, private browsing) is said at once, wherever the user is, and again when it recovers
  let lastPersisted = store.persisted;
  store.onChange(() => {
    if (store.persisted === lastPersisted) return;
    lastPersisted = store.persisted;
    const t = $("#toast"); t.textContent = store.persisted ? "保存できるようになりました" : "この端末に保存できませんでした。お客様一覧の「データの保存・移動」→「書き出し」でファイルに残してください";
    t.classList.add("show"); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove("show"), store.persisted ? 2200 : 6000);
  });
  /** Two-step confirmation inside the page (sandboxed viewers may block confirm()). */
  function armed(btn, key, label, action) {
    if (ui.armed === key) { ui.armed = null; action(); return; }
    ui.armed = key; btn.textContent = label; btn.classList.add("bad");
    setTimeout(() => { if (ui.armed === key) { ui.armed = null; renderAll(); } }, 4000);
  }

  // ===================================================================== small form helpers
  const canDrill = () => !window.LabGate || window.LabGate.can("layout.confirm");
  function txt(k, label, v, { type = "text", area = false, opts = null, ph = "" } = {}) {
    const id = "pm_" + k;
    const input = area ? `<textarea id="${id}" data-k="${k}" rows="2">${esc(v)}</textarea>`
      : opts ? `<select id="${id}" data-k="${k}">${opts.map(([o, l]) => `<option value="${esc(o)}"${String(v) === String(o) ? " selected" : ""}>${esc(l)}</option>`).join("")}</select>`
        : `<input id="${id}" type="${type}" data-k="${k}" value="${esc(v)}" autocomplete="off" placeholder="${esc(ph)}"${type === "number" ? ' step="any"' : ""}>`;
    return `<div class="field txt"><div class="row"><label for="${id}">${esc(label)}</label></div>${input}</div>`;
  }
  function readForm(root) {
    const o = {};
    root.querySelectorAll("[data-k]").forEach(el => {
      let v = el.value;
      if (el.type === "number") v = el.value === "" ? null : parseFloat(el.value);
      o[el.dataset.k] = typeof v === "string" ? v.trim() : v;
    });
    return o;
  }
  function bind(root, onChange) {
    root.querySelectorAll("[data-k]").forEach(el => el.addEventListener("change", () => {
      let v = el.value;
      if (el.type === "number") { v = el.value === "" ? null : parseFloat(el.value); if (v != null && !Number.isFinite(v)) return; }
      onChange(el.dataset.k, v);
    }));
  }
  /** Re-render a box but keep its <details> open/closed state. */
  function keepOpen(box, render) {
    const open = [...box.querySelectorAll("details[id]")].filter(d => d.open).map(d => d.id);
    render();
    open.forEach(id => { const d = document.getElementById(id); if (d) d.open = true; });
  }

  // ===================================================================== helpers
  const customer = () => (ui.customerId ? store.customer(ui.customerId) : null);
  const item = () => (ui.itemId ? store.item(ui.itemId) : null);
  const sheet = () => { const c = customer(); return c ? store.measure(c, ui.measureId) || store.currentMeasure(c) : null; };
  const nameOf = c => store.displayName(c) || "（氏名未入力）";
  function ballName(b) { return b ? `${b.brand ? b.brand + " " : ""}${b.name || "（名称未設定）"}` : "（ボール未設定）"; }
  const itemBall = it => store.resolveBall(it);
  const sheetLabel = m => (m ? `${m.date || "日付なし"}　スパン ${fi(m.middleSpan)}` : "—");
  /** Designer state for an arsenal item (its own sheet). */
  const itemState = it => ({ ...API.getState(), ...S.toDesignerState(store.itemContext(it)) });

  // ===================================================================== 1. customer (personal info) + 2. sheet selection
  function renderCustomer() { const box = $("#customerBody"); keepOpen(box, () => drawCustomer(box)); }
  // Home page. No customer chosen: the customer list. A customer chosen: their personal info.
  function drawCustomer(box) {
    const c = customer();
    const title = $("#appTitle"); if (title) title.textContent = !c ? "ボウリング ドリル設計" : (!c.familyName && !c.givenName) ? "新しいお客様" : `${nameOf(c)} 様`;
    if (!c) {
      const q = (ui.search || "").trim(), all = store.db.customers.length;
      const list = store.customers(q);
      box.innerHTML = `
        <h2 class="home-h">お客様</h2>
        ${all ? `<input id="custSearch" type="search" value="${esc(ui.search)}" placeholder="名前・ふりがな・番号・電話で探す" autocomplete="off" aria-label="お客様を探す">` : ""}
        <div class="clist">${list.slice(0, 100).map(x => `<button type="button" class="crow" data-cid="${x.id}"><b>${esc(nameOf(x))}</b><span>${LABEL.hand[x.handedness]}</span><small>${esc(x.kana || "")}${x.code ? `　No.${esc(x.code)}` : ""}</small></button>`).join("")}</div>
        ${all && !list.length ? `<p class="note">見つかりません。</p>` : ""}
        ${!all ? `<p class="note">まだお客様がいません</p>` : ""}
        <div class="btnrow"><button class="btn primary" id="btnNewCust" type="button">＋ 新しいお客様</button>
          ${all ? "" : `<button class="btn" id="btnDemo" type="button">見本のデータで試す</button>`}</div>
        ${store.persisted ? "" : `<p class="note warn">この環境では自動保存できません。</p>`}
        ${G() && G().can("data.export") ? `<p class="note">データの書き出し・読み込みは<a href="#admin">管理画面</a>から。</p>` : ""}`;
      const sb = $("#custSearch");
      if (sb) sb.addEventListener("input", e => { ui.search = e.target.value; const pos = e.target.selectionStart; renderCustomer(); const s2 = $("#custSearch"); s2.focus(); s2.setSelectionRange(pos, pos); });
      box.querySelectorAll("[data-cid]").forEach(b => b.addEventListener("click", () => { selectCustomer(b.dataset.cid); window.UIShell.go("measure"); }));
      $("#btnNewCust").addEventListener("click", () => {
        const n = store.addCustomer({});
        ui.search = ""; selectCustomer(n.id);
        const f = $("#pm_familyName"); if (f) f.focus();
      });
      const demo = $("#btnDemo"); if (demo) demo.addEventListener("click", addDemo);
      return;
    }
    const isNew = !c.familyName && !c.givenName;
    box.innerHTML = `
      <div class="btnrow"><button class="btn" id="btnBack" type="button">‹ お客様の一覧</button></div>
      ${isNew ? "" : `<div class="custsum"><b>${esc(nameOf(c))} 様</b><span>${[LABEL.hand[c.handedness], LABEL.style[c.bowlingStyle]].join("・")}</span></div>
      <button class="btn primary next" type="button" data-go="measure">メジャーシートへ →</button>`}
      <details class="more" id="dCustEdit"${isNew || ui.custEditOpen ? " open" : ""}><summary>${isNew ? "お客様情報" : "お客様情報を直す"}</summary>
      <div id="custInfo" class="custinfo">
        <div class="pair">${txt("familyName", "姓", c.familyName)}${txt("givenName", "名", c.givenName)}</div>
        <div class="pair">${txt("kanaFamily", "せい", c.kanaFamily)}${txt("kanaGiven", "めい", c.kanaGiven)}</div>
        ${txt("handedness", "利き手", c.handedness, { opts: Object.entries(LABEL.hand) })}
        ${txt("bowlingStyle", "投げ方", c.bowlingStyle, { opts: Object.entries(LABEL.style) })}
        ${c.bowlingStyle === "twoHand" ? txt("twoHandThumbUse", "両手投げの親指", c.twoHandThumbUse, { opts: [["yes", "入れる"], ["no", "入れない"]] }) : ""}
      </div>
      </details>
      ${isNew ? `<button class="btn primary next" type="button" data-go="measure">メジャーシートへ →</button>` : ""}
      <details class="more" id="dCustMore"><summary>会員番号・連絡先・メモ（任意）</summary>
        <p class="note">どれも任意です。個人情報は必要なものだけを入れてください（持たない情報は漏れません）。メールアドレスは、お客様アプリの自動でつなぐ照合にだけ使われます。</p>
        ${txt("code", "会員番号", c.code)}
        ${txt("phone", "電話（任意）", c.phone, { type: "tel" })}
        ${txt("email", "メール（任意）", c.email, { type: "email" })}
        ${txt("notes", "メモ", c.notes, { area: true })}
      </details>
      <details class="more" id="dCustLog"><summary>変更の記録・削除</summary>
        ${c.history.length ? `<table class="data tight">${c.history.slice().reverse().slice(0, 20).map(h => `<tr><td>${esc((h.at || "").slice(0, 10))}</td><td>${esc(h.summary)}</td></tr>`).join("")}</table>` : ""}
        ${G() && G().can("customers.delete") ? `<div class="btnrow"><button class="btn bad" id="btnDelCust" type="button">このお客様を削除</button></div>` : `<p class="note">お客様の削除は管理者だけができます。</p>`}
      </details>`;
    $("#btnBack").addEventListener("click", () => selectCustomer(null));
    // each field saves on its own when it is left; only the two-hand field needs a redraw
    const saveField = (k, v) => {
      if (typeof v === "string") v = v.trim();
      if (v === c[k]) return;
      store.updateCustomer(c.id, { [k]: v });
      if (S.CUSTOMER_MODEL_KEYS.includes(k)) API.apply(S.toDesignerState({ customer: store.customer(c.id) }));
      const t = $("#appTitle"); if (t) t.textContent = nameOf(store.customer(c.id)) + " 様";
      if (k === "bowlingStyle") { ui.custEditOpen = true; renderCustomer(); ui.custEditOpen = false; }
    };
    bind($("#custInfo"), saveField); bind($("#dCustMore"), saveField);
    // furigana from the IME: the reading typed before conversion fills せい／めい until the user edits them
    window.Furigana.attach($("#pm_familyName"), $("#pm_kanaFamily"), v => saveField("kanaFamily", v));
    window.Furigana.attach($("#pm_givenName"), $("#pm_kanaGiven"), v => saveField("kanaGiven", v));
    const delC = $("#btnDelCust");
    if (delC) delC.addEventListener("click", e => armed(e.currentTarget, "delc", "もう一度押すと削除します（シート・ボールも消えます）", () => {
      try { store.removeCustomer(c.id); } catch (err) { return; }
      if (window.LabGate) window.LabGate.record("お客様を削除", nameOf(c));
      ui.customerId = null; ui.itemId = null; renderAll(); toast("削除しました");
    }));
  }
  // ===================================================================== 2. measure sheet: selection, history, re-measure
  /**
   * Starting point from this shop's good fits (js/fit-stats.js): the span (E-G) and
   * grip angle of customers with the same grip style, at this hand length when
   * there are enough records with one; and this sheet's own values beside it.
   */
  /** Taylor / Jayhawk thumb pitch chart: the reference thumb pitch for this sheet's span. */
  function drawFitChart(c, m) {
    const el = $("#fitChart"); if (!el) return;
    const cur = FS.sheetFit(m, c.handedness === "left" ? "left" : "right");
    const ch = cur && FS.chartThumbPitch(cur.span, m.thumbFlex);
    if (!m.thumbFlex || !ch) { el.innerHTML = m.thumbFlex && !cur ? `<p class="note">サム穴がないシートです。</p>` : ""; return; }
    const pt = v => Math.abs(v) < 1e-9 ? "0" : `${f64(Math.abs(v)).replace("″", "")} ${v > 0 ? "フォワード" : "リバース"}`;
    const sh = +m.thumbPitchFwd || 0, d = sh - ch.fwd;
    el.innerHTML = `<p class="note">ピッチ表の目安：サム <b>${pt(ch.fwd)}</b>${ch.inChart ? "" : `<span class="warn">（表の範囲外）</span>`}${Math.abs(d) < 1 / 32 ? "" : `（このシートは ${pt(sh)}）`}</p>`;
  }
  function drawFitEst(c, m) {
    drawFitChart(c, m);
    const el = $("#fitEst"); if (!el) return;
    const i32 = v => f64(Math.round(v * 32) / 32), deg = v => `${v.toFixed(1)}°`;
    const cur = FS.sheetFit(m, c.handedness === "left" ? "left" : "right");
    if (!m.gripStyle) { el.innerHTML = ""; return; }
    const e = FS.estimate(FS.records(store.db.customers, m.id), m.gripStyle, +m.handLengthMm);
    el.innerHTML = e.mode === "reg"
      ? `<p class="note">この店の記録 ${e.nHand} 件からの目安：スパン <b>${i32(e.span.est)}</b>・握り角 <b>${deg(e.angle.est)}</b></p>`
      : e.mode === "dist" ? `<p class="note">この店の記録 ${e.n} 件からの目安：スパン <b>${i32(e.span.med)}</b>・握り角 <b>${deg(e.angle.med)}</b></p>` : "";
  }
  function renderSheetBox() {
    const box = $("#sheetBox"), c = customer();
    if (!c) { box.innerHTML = `<div class="btnrow"><button class="btn" type="button" data-go="customer">お客様を選ぶ</button></div>`; return; }
    keepOpen(box, () => drawSheetBox(box, c));
  }
  function drawSheetBox(box, c) {
    const ms = store.sheets(c), m = sheet();
    ui.measureId = m.id;
    const fresh = MS.KEYS.every(k => near(m[k], MS.DEFAULTS[k]));
    box.innerHTML = `
      ${fresh ? `<p class="note warn">まだ最初の値（見本）のままです。お客様の手を測った値に直してください。</p>` : ""}
      <div class="fitbox" id="fitInfo">
        ${txt("gripStyle", "指の入れ方", m.gripStyle || "", { opts: FS.STYLES.map(x => [x.value, x.label]) })}
        <div class="fit-est" id="fitEst"></div>
        ${txt("thumbFlex", "親指の反り", m.thumbFlex || "", { opts: FS.THUMB_FLEX.map(x => [x.value, x.label]) })}
        <div class="fit-est" id="fitChart"></div>
        ${txt("fit", "投げてもらった感想", m.fit || "", { opts: FS.FITS.map(x => [x.value, x.label]) })}
        <details class="more" id="dHand"><summary>手の長さ（補正に使うときだけ）</summary>
          ${txt("handLengthMm", "手首のしわから中指の先まで（mm）", m.handLengthMm ?? "", { type: "number", ph: "例：178" })}
        </details>
      </div>
      ${ms.length > 1 ? `<div class="field txt"><div class="row"><label for="measSel">測った日</label></div>
        <select id="measSel">${ms.map((x, i) => `<option value="${x.id}"${x.id === m.id ? " selected" : ""}>${esc(x.date || "日付なし")}${i === 0 ? "（最新）" : ""}</option>`).join("")}</select></div>` : ""}
      <details class="more" id="dMeasInfo"><summary>${esc(m.date || "")} に測定 ・ メモ・印刷・測り直し</summary>
      <div id="measInfo">${txt("date", "測定日", m.date, { type: "date" })}${txt("notes", "メモ（カット・ベベル・テープなど）", m.notes, { area: true })}</div>
      <div class="btnrow"><button class="btn" id="btnMeasNew" type="button" title="今のシートを元に、今日の日付の新しいシートを作ります（前のシートは履歴として残ります）">測り直す（新しいシート）</button>
        <button class="btn" id="btnMeasPrint" type="button">印刷</button>${ms.length > 1 ? `<button class="btn bad" id="btnMeasDel" type="button">このシートを削除</button>` : ""}</div></details>`;
    if ($("#measSel")) $("#measSel").addEventListener("change", e => { ui.measureId = e.target.value; ui.itemId = null; loadSheet(); renderAll(); });
    bind($("#fitInfo"), (k, v) => { store.updateMeasure(c.id, m.id, { [k]: k === "handLengthMm" ? (Number.isFinite(v) && v > 0 ? v : null) : v }); drawFitEst(c, sheet()); });
    drawFitEst(c, m);
    bind($("#measInfo"), (k, v) => { store.updateMeasure(c.id, m.id, { [k]: v }); if (k === "date") { renderCustomer(); renderSheetBox(); } });
    $("#btnMeasNew").addEventListener("click", () => {
      const n = store.addMeasure(c.id, S.sheetFieldsFromDesigner(API.getState()));
      ui.measureId = n.id; ui.itemId = null; renderAll(); toast("新しいシートを作りました（前のシートは履歴に残ります）");
    });
    $("#btnMeasPrint").addEventListener("click", () => printSheet(measureSheetHtml(c, m), `メジャーシート_${nameOf(c)}`));
    const del = $("#btnMeasDel");
    if (del) del.addEventListener("click", e => {
      if (store.db.arsenal.some(a => a.customerId === c.id && a.measureId === m.id)) { toast("このシートでドリルしたボールがあるため削除できません"); return; }
      armed(e.currentTarget, "delm", "もう一度押すと削除", () => { store.removeMeasure(c.id, m.id); ui.measureId = null; loadSheet(); renderAll(); });
    });
  }
  /** Load the selected customer's personal model fields + selected sheet into the designer. */
  function loadSheet() {
    const c = customer(); if (!c) return;
    API.apply(S.toDesignerState({ customer: c, measure: sheet() }));
  }
  // a customer opened with 「＋ 新しいお客様」 and left with nothing entered is not kept
  const isBlank = c => c && !c.familyName && !c.givenName && !c.kana && !c.kanaFamily && !c.kanaGiven && !c.phone && !c.code
    && !store.db.arsenal.some(a => a.customerId === c.id)
    && c.measures.length === 1 && MS.KEYS.every(k => near(c.measures[0][k], MS.DEFAULTS[k]));
  function selectCustomer(id, quiet) {
    const prev = customer();
    if (prev && prev.id !== id && isBlank(prev)) store.removeCustomer(prev.id, { blank: true });
    ui.customerId = id; ui.measureId = null; ui.itemId = null; ui.adding = false; ui.arView = "list";
    const c = customer();
    if (c) loadSheet();
    renderAll();
  }
  /** Designer edits → the selected sheet (and the customer's handedness / style). */
  function syncToStore() {
    const c = customer(); if (!c) return false;
    const st = API.getState();
    let changed = false;
    const m = sheet();
    if (m && S.SHEET_MODEL_KEYS.some(k => !near(st[k], m[k]))) { store.updateMeasure(c.id, m.id, S.sheetFieldsFromDesigner(st)); changed = true; }
    const cp = Object.fromEntries(S.CUSTOMER_MODEL_KEYS.map(k => [k, st[k]]));
    if (S.CUSTOMER_MODEL_KEYS.some(k => cp[k] !== c[k])) {
      store.updateCustomer(c.id, cp, { summary: "利き手・投球スタイルの変更", reason: "設計画面で変更" }); changed = true;
    }
    return changed;
  }
  function addDemo() {
    const pick = (brand, name) => CAT.list().find(b => b.brand === brand && b.name.toUpperCase() === name.toUpperCase());
    const asym = pick("Storm", "PHAZE II") || CAT.list().find(b => b.coreType === "asymmetric" && b.specsByWeight["15"]) || CAT.list()[0];
    const sym = CAT.list().find(b => b.coreType === "symmetric" && b.specsByWeight["15"] && b !== asym) || CAT.list()[1];
    const other = CAT.list().find(b => b !== asym && b !== sym && b.specsByWeight["15"]) || CAT.list()[2];
    const c = store.addCustomer({ familyName: "見本", givenName: "太郎", kanaFamily: "みほん", kanaGiven: "たろう", code: "0001", handedness: "right", bowlingStyle: "oneHand", notes: "デモ用の架空のお客様です" },
      { date: S.today(), middleSpan: 4 + 3 / 32, ringSpanOffset: 1 / 32, bridge: 1 / 4, papOver: 5, papUp: 0.5 });
    if (asym) store.addItem(c.id, { ballKey: asym.key }, { status: "owned", drill: 70, pinPap: 5, val: 50, pinToCg: 2.5, drilledAt: S.today() });
    if (sym) store.addItem(c.id, { ballKey: sym.key }, { status: "owned", drill: 45, pinPap: 4, val: 40, pinToCg: 3 });
    if (other) store.addItem(c.id, { ballKey: other.key }, { status: "planned", drill: 50, pinPap: 4.5, val: 45, pinToCg: 3 });
    // a few balls on the shelf (fictitious USBC Nos. and prices), when this account may add stock
    if (!window.LabGate || window.LabGate.can("stock.manage")) {
      const sh = [pick("Storm", "PHAZE II"), sym, CAT.list().find(b => b.brand === "Roto Grip" && b.specsByWeight["15"])].filter(Boolean);
      try {
        if (sh[0]) store.addStock({ ballKey: sh[0].key }, { weightLb: 15, serials: ["DEMO0001", "DEMO0002"], cost: 17000, price: 24800, note: "見本（架空の番号）" });
        if (sh[1]) store.addStock({ ballKey: sh[1].key }, { weightLb: 14, serials: ["DEMO0101"], cost: 15500, price: 22000, note: "見本（架空の番号）" });
        if (sh[2]) store.addStock({ ballKey: sh[2].key }, { weightLb: 15, count: 1, price: 26400, note: "見本・番号は入荷後に入力" });
      } catch (e) { /* the sample shelf is optional */ }
    }
    selectCustomer(c.id);
  }
  /** Admin screen (js/gate.js): the store refuses both without the permission. */
  function exportData() {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([store.exportJson()], { type: "application/json" }));
    a.download = `drilllayout-backup-${S.today()}.json`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    toast("書き出しました（個人情報を含むので取り扱いに注意）");
  }
  async function importData(file, replace) {
    let r;
    try { r = store.importJson(await file.text(), replace ? "replace" : "merge"); }
    catch (err) { if (/管理者/.test(err.message)) throw err; throw new Error("読み込めませんでした（JSON の形式を確認してください）"); }
    ui.itemId = null; if (ui.customerId && !store.customer(ui.customerId)) ui.customerId = null;
    renderAll(); return r;
  }

  // ===================================================================== 4. ball: maker catalog
  function renderCatalog() { const box = $("#catalogBox"); keepOpen(box, () => drawCatalog(box)); }
  function specLine(b, w) {
    const s = S.ballSpec(b, w);
    if (!s) return "RG・Diffの公表値なし";
    return `RG ${s.rgLow.toFixed(3)} / Diff ${s.diff.toFixed(3)}${b.coreType === "asymmetric" ? ` / 中間Diff ${s.intDiff.toFixed(3)}` : ""}（${s.weight} lb${s.exact ? "" : "の値で代用"}）`;
  }
  // Pick a ball as maker → model (→ weight, in the field below). The maker list is the
  // USBC Approved Ball List plus the maker spec catalog; models with published RG /
  // differential are marked ★ and load them, the others take the box values by hand.
  const CUSTOM_BRAND = "__shop";
  const productCache = new Map();
  const productsOf = brand => {
    if (brand === CUSTOM_BRAND) return store.balls().map(b => ({ key: "i:" + b.id, name: ballName(b), approved: "", hasSpec: true, ball: b, custom: true }));
    if (!productCache.has(brand)) productCache.set(brand, CAT.allBrands && CAT.products ? CAT.products(brand) : []);
    return productCache.get(brand);
  };
  const refKey = ref => !ref ? "" : ref.ballId ? "i:" + ref.ballId : ref.ballKey || "";
  function productOptions(brand, q, selKey) {
    const t = String(q || "").toLowerCase().replace(/\s+/g, "");
    const list = productsOf(brand).filter(p => !t || p.name.toLowerCase().replace(/\s+/g, "").includes(t));
    const groups = new Map();
    for (const p of list) { const y = p.custom ? "この店で登録" : p.approved ? `${p.approved.slice(0, 4)}年 公認` : "公認年不明"; if (!groups.has(y)) groups.set(y, []); groups.get(y).push(p); }
    const opt = p => `<option value="${esc(p.key)}"${p.key === selKey ? " selected" : ""}>${p.hasSpec && !p.custom ? "★ " : ""}${esc(p.name)}</option>`;
    return { n: list.length, html: `<option value="">${list.length ? `— ボールを選ぶ（${list.length}件）—` : "該当なし"}</option>` + [...groups].map(([g, ps]) => `<optgroup label="${esc(g)}">${ps.map(opt).join("")}</optgroup>`).join("") };
  }
  const hitList = hits => hits.map(h => {
    const jp = CAT.jpBrand(h.brand);
    const meta = [h.ja ? h.name : "", jp ? jp.ja : h.brand, h.approved ? `${h.approved.slice(0, 4)}年` : "", h.hasSpec ? "メーカー値あり" : "", h.jpOnly ? "国内発売・USBC一覧に未掲載" : ""].filter(Boolean).join("・");
    return `<button type="button" class="cathit" data-hit="${esc(JSON.stringify([h.brand, h.key]))}"><b>${esc(h.ja || h.name)}</b><span>${esc(meta)}</span></button>`;
  }).join("");
  function drawCatalog(box) {
    const st = API.getState();
    const cur = store.resolveBall(ui.ballRef);
    if (cur && !ui.catBrand) ui.catBrand = ui.ballRef.ballId ? CUSTOM_BRAND : cur.brand;
    const brands = CAT.allBrands();
    const jpSet = new Set(BC.DISTRIBUTORS.flatMap(d => d.brands.map(([b]) => b.toLowerCase())));
    const byName = new Map(brands.map(b => [b.brand.toLowerCase(), b]));
    const custom = store.balls();
    const brandOpt = (b, ja) => `<option value="${esc(b.brand)}"${b.brand === ui.catBrand ? " selected" : ""}>${esc(b.brand)}${ja ? `（${esc(ja)}）` : ""}</option>`;
    const hits = ui.catFind ? CAT.searchJa(ui.catFind, 40) : [];
    const po = productOptions(ui.catBrand, ui.catQ, refKey(ui.ballRef));
    const spec = cur ? S.ballSpec(cur, st.weightLb) : null;
    const usbc = cur ? CAT.usbc(cur.brand, cur.name) : null;
    box.innerHTML = `
      <div class="field txt"><div class="row"><label for="catFind">ボール名で探す</label></div>
        <input id="catFind" type="search" value="${esc(ui.catFind || "")}" placeholder="例：ブラックウィドー、ファントム、Phaze" autocomplete="off">
        <div class="cathits" id="catHits">${hitList(hits)}</div></div>
      <div class="field txt"><div class="row"><label for="catBrand">メーカーから選ぶ</label></div>
        <select id="catBrand"><option value="">— メーカー —</option>
          ${custom.length ? `<option value="${CUSTOM_BRAND}"${ui.catBrand === CUSTOM_BRAND ? " selected" : ""}>この店で登録したボール（${custom.length}）</option>` : ""}
          ${BC.DISTRIBUTORS.map(d => `<optgroup label="${esc(d.name)}">${d.brands.map(([b, ja]) => byName.get(b.toLowerCase()) ? brandOpt(byName.get(b.toLowerCase()), ja) : "").join("")}</optgroup>`).join("")}
          <optgroup label="国内の正規取扱いなし">${brands.filter(b => !jpSet.has(b.brand.toLowerCase())).sort((x, y) => x.brand.localeCompare(y.brand, "en")).map(b => brandOpt(b)).join("")}</optgroup>
        </select></div>
      ${ui.catBrand ? `<div class="field txt"><div class="row"><label for="catSel">ボール</label><span class="unit">★＝メーカー値あり</span></div>
        <select id="catSel">${po.html}</select>
        <input id="catQ" type="search" value="${esc(ui.catQ)}" placeholder="名前で絞り込み" autocomplete="off" style="margin-top:6px"></div>` : ""}
      ${cur ? `<div class="ballcard">
          <div class="bc-name">${esc(ballName(cur))}</div>
          ${(() => { const j = CAT.jaNames ? CAT.jaNames(cur.brand, cur.name) : []; return j.length ? `<div class="bc-ja">${j.map(x => `${esc(x.ja)}<small>（${esc(x.dist)}）</small>`).join(" ／ ")}</div>` : ""; })()}
          <div class="bc-grid">
            <span>コア</span><b>${LABEL.core[st.coreType]}${cur.core ? `・${esc(cur.core)}` : ""}</b>
            <span>カバー</span><b>${coverLine(cur)}</b>
            <span>3Dのコア</span><b>${coreLine(cur)}</b>
            <span>${st.weightLb} lb</span><b>${spec ? `RG ${spec.rgLow.toFixed(3)}・Diff ${spec.diff.toFixed(3)}${cur.coreType === "asymmetric" ? `・中間 ${spec.intDiff.toFixed(3)}` : ""}${spec.exact ? "" : `（${spec.weight} lb の値）`}` : `<span class="warn">メーカー値なし（RG・Diffに箱の値を入力）</span>`}</b>
            ${cur.variantOf ? `<span>メーカー値</span><b>色違いのため「${esc(cur.variantOf)}」の値</b>` : ""}
            <span>USBC</span><b>${usbc ? `公認（${esc(usbc.approvedDate)}）` : "—"}</b>
            ${cur.source === "maker" && cur.sourceUrl ? `<span>出典</span><b><a href="${esc(cur.sourceUrl)}" target="_blank" rel="noopener">${esc(cur.sourceLabel || "メーカー公式")}</a></b>` : ""}
          </div>
          ${cur.source !== "maker" ? `<details class="more" id="dCatCover"${!cur.cover ? " open" : ""}><summary>カバー</summary><div id="catCover">
            ${txt("coverType", "カバーの種類", coverTypeOf(cur), { opts: Object.entries(COVER) })}
            ${txt("cover", "カバー名", cur.cover || "", { ph: "例：HK22 Aggression Pearl" })}
            ${txt("surface", "箱出し表面", cur.surface || "", { ph: "例：1500 Grit Polished" })}
            ${txt("hardness", "硬度（デュロメーター）", cur.hardness || "", { ph: "例：73-75" })}
          </div></details>` : ""}</div>` : ""}
      <details class="more" id="dCatCustom"><summary>一覧にないボール</summary><div id="catInfo">
        ${txt("brand", "メーカー", "")}${txt("name", "ボール名", "")}${txt("core", "コア名", "")}${txt("coverType", "カバーの種類", "unknown", { opts: Object.entries(COVER) })}${txt("cover", "カバー名", "")}${txt("surface", "箱出し表面", "")}${txt("hardness", "硬度", "")}${txt("notes", "メモ", "", { area: true })}
        <div class="btnrow"><button class="btn" id="catAdd" type="button">登録</button>${ui.ballRef && ui.ballRef.ballId && (!G() || G().can("balls.delete")) ? `<button class="btn" id="catDel" type="button">選択中の登録ボールを削除</button>` : ""}</div>
        <span class="msg" id="catMsg"></span>
      </div></details>`;
    $("#catBrand").addEventListener("change", e => { ui.catBrand = e.target.value; ui.catQ = ""; renderCatalog(); });
    const find = $("#catFind");
    find.addEventListener("input", () => { ui.catFind = find.value; $("#catHits").innerHTML = hitList(ui.catFind ? CAT.searchJa(ui.catFind, 40) : []); });
    $("#catHits").addEventListener("click", e => {
      const b = e.target.closest("[data-hit]"); if (!b) return;
      const [brand, key] = JSON.parse(b.dataset.hit), p = productsOf(brand).find(x => x.key === key); if (!p) return;
      ui.catBrand = brand; ui.catFind = "";
      ui.ballRef = p.hasSpec ? { ballKey: p.key } : { ballKey: p.key, ball: p.ball };
      applyBall(store.resolveBall(ui.ballRef));
      renderCatalog(); renderArsenal(); renderModelBall();
      toast(p.hasSpec ? `${p.name} のメーカー値を読み込みました` : `${p.name}：RG・Diffを箱の値で入力してください`);
    });
    const cc = $("#catCover");
    if (cc) bind(cc, (k, v) => {
      if (ui.ballRef.ballId) store.updateBall(ui.ballRef.ballId, { [k]: v || "" });
      else if (ui.ballRef.ball) ui.ballRef.ball = { ...ui.ballRef.ball, [k]: v || "" };
      renderArsenal();
    });
    const sel = $("#catSel");
    if (sel) sel.addEventListener("change", e => {
      const p = productsOf(ui.catBrand).find(x => x.key === e.target.value);
      if (!p) return;
      ui.ballRef = p.custom ? { ballId: p.ball.id } : p.hasSpec ? { ballKey: p.key } : { ballKey: p.key, ball: p.ball };
      applyBall(store.resolveBall(ui.ballRef));
      renderCatalog(); renderArsenal(); renderModelBall();
      toast(p.hasSpec ? `${p.name} のメーカー値を読み込みました` : `${p.name}：RG・Diffを箱の値で入力してください`);
    });
    const q = $("#catQ");
    if (q) q.addEventListener("input", () => { ui.catQ = q.value; const r = productOptions(ui.catBrand, ui.catQ, refKey(ui.ballRef)); $("#catSel").innerHTML = r.html; });
    $("#catAdd").addEventListener("click", () => {
      const f = readForm($("#catInfo")); if (!f.name) { $("#catMsg").textContent = "ボール名を入力してください"; return; }
      const s2 = API.getState();
      const b = store.addBall({ ...f, coreType: s2.coreType,
        specsByWeight: { [s2.weightLb]: { rgLow: s2.rgLow, diff: s2.diff, intDiff: s2.coreType === "asymmetric" ? s2.intDiff : 0 } } });
      ui.ballRef = { ballId: b.id }; ui.catBrand = CUSTOM_BRAND; productCache.delete(CUSTOM_BRAND); renderCatalog(); renderArsenal(); toast("登録しました");
    });
    const del = $("#catDel");
    if (del) del.addEventListener("click", () => {
      let ok; try { ok = store.removeBall(ui.ballRef.ballId); } catch (err) { return; }
      if (!ok) { $("#catMsg").textContent = "アーセナルで使用中のボールは削除できません"; return; }
      ui.ballRef = null; renderCatalog(); renderArsenal(); toast("削除しました");
    });
  }
  const coreLine = b => {
    const CS = window.CORE_SHAPES, k = coreShapeOf(b);
    if (!CS) return "標準形状";
    if (!k) return `推定形状（${CS.methods.estimate}。このボールのコア画像なし）`;
    const c = CS.cores[k];
    return `${esc(c.label)}（${CS.methods[c.m] || ""}${c.m === "traced" ? "" : "。概形"}）`;
  };
  const coreShapeOf = b => (b && window.CORE_SHAPES ? window.CORE_SHAPES.balls[b.key || BC.keyOf(b.brand, b.name)] || null : null);
  function applyBall(b, weight) {
    API.setCoreShape(coreShapeOf(b));
    if (!b) { API.setLocked([]); return; }
    const st = API.getState(), w = weight ?? st.weightLb, s = S.ballSpec(b, w);
    // a maker's published values are not edited by hand
    API.setLocked(b.source === "maker" && s ? ["coreType", "rgLow", "diff", "intDiff"] : []);
    ui.specWeight = w;
    if (b.source === "usbc" && !s) return; // no maker values: core shape and RG / Diff are entered from the box
    API.apply({ coreType: b.coreType, ...(s ? { rgLow: s.rgLow, diff: s.diff, intDiff: s.intDiff } : {}) });
  }

  // ===================================================================== 5. arsenal
  function renderArsenal() { const box = $("#arsenalBody"); keepOpen(box, () => drawArsenal(box)); }
  const ART = () => window.BallArt;
  function ballPic(a, size = 56) {
    const b = itemBall(a);
    return ART() ? ART().svg(b || {}, { size, photo: a.photo || "", title: "" }) : "";
  }
  function arsenalTable(items) {
    return `<div class="arcards">${items.map(a => {
      const b = itemBall(a), sp = S.ballSpec(b, a.weightLb), c = store.customer(a.customerId), m = store.measure(c, a.measureId);
      const miss = [a.layoutKnown === false ? "レイアウト不明" : "", a.status === "owned" && !a.drilledAt ? "ドリル日なし" : "", a.status === "owned" && !a.surface ? "現在の表面なし" : ""].filter(Boolean);
      const when = a.status === "owned" ? (a.drilledAt ? `ドリル ${esc(a.drilledAt)}` : "") : a.status === "planned" ? "まだ穴をあけていません" : (a.drilledAt ? `ドリル ${esc(a.drilledAt)}` : "");
      const fav = c && isFav(c, a);
      return `<div class="arcard st-${a.status}${a.id === ui.itemId ? " cur" : ""}">
        <button type="button" class="ac-main" data-iid="${a.id}" aria-pressed="${a.id === ui.itemId}">
        <span class="ac-pic" aria-hidden="true">${ballPic(a)}</span>
        <span class="ac-body">
        <span class="ac-name"><span class="ac-st">${esc(LABEL.status[a.status] || "")}</span>${esc(ballName(b))} <i>${a.weightLb} lb</i></span>
        ${when || a.surface ? `<span class="ac-meta">${[when, a.surface ? `表面 ${esc(a.surface)}` : ""].filter(Boolean).join("・")}</span>` : ""}
        <span class="ac-row"><em>カバー</em>${coverLine(b, { surface: a.surface })}</span>
        <span class="ac-row"><em>コア</em>${b ? LABEL.core[b.coreType] : "—"}${b && b.core ? "・" + esc(b.core) : ""}${sp ? `　RG ${sp.rgLow.toFixed(3)} / ΔRG ${sp.diff.toFixed(3)}` : `　<span class="warn">RG・ΔRG 未入力</span>`}</span>
        <span class="ac-row"><em>${a.status === "owned" ? "ドリル済み" : "レイアウト"}</em>${a.layoutKnown !== false ? `${esc(layoutText(a))}${fav ? ` <span class="fav-tag">★ お気に入り</span>` : ""}　<small>${a.layoutSavedAt ? `${esc(savedAt(a.layoutSavedAt))} 保存・` : ""}シート ${esc(m ? m.date : "—")}</small>` : "不明"}</span>
        ${a.status === "planned" && (a.candidates || []).length ? `<span class="ac-row"><em>検討中の案</em>${a.candidates.map(x => esc(layoutText(x))).join("、")}</span>` : ""}
        ${miss.length ? `<span class="ac-miss">未記録：${miss.join("・")}</span>` : ""}
        </span></button>
        <button type="button" class="btn ac-lyt" data-lyt="${a.id}">${a.status === "owned" ? "ドリルレイアウトを見る →" : "ドリルレイアウトを決める →"}</button>
      </div>`;
    }).join("")}</div>`;
  }
  /** Chart drawn at the width it is shown at, so its text stays readable on a phone. */
  function chartSize() {
    const w = Math.round(Math.max(300, Math.min(760, (($("#arsenalBody") || {}).clientWidth || 640) - 2)));
    return { width: w, height: Math.round(Math.max(270, Math.min(420, w * 0.6))), uid: "acp" };
  }
  // redraw when the list's width changes (phone rotation, the tab becoming visible)
  let chartW = -1, chartT = 0;
  if (window.ResizeObserver && $("#arsenalBody")) new ResizeObserver(es => {
    const w = Math.round(es[0].contentRect.width);
    if (!w || Math.abs(w - chartW) < 8) return;
    chartW = w; clearTimeout(chartT);
    chartT = setTimeout(() => { if (document.querySelector("#arsenalBody .archart")) renderArsenal(); }, 120);
  }).observe($("#arsenalBody"));
  /** RG × ΔRG chart of the customer's balls (plus the ball being added). */
  function arsenalChart(items, candidate) {
    if (!window.ArsenalChart || !ART()) return "";
    const pts = [], unknown = [];
    for (const a of items) {
      const b = itemBall(a), sp = S.ballSpec(b, a.weightLb);
      if (!sp) { unknown.push(a); continue; }
      pts.push({ id: a.id, ball: b || {}, rg: sp.rgLow, diff: sp.diff, weight: sp.weight, exact: sp.exact, status: a.status, label: ballName(b), short: b ? b.name : "", drilled: a.status !== "planned", photo: a.photo || "", current: a.id === ui.itemId });
    }
    if (candidate) {
      const sp = S.ballSpec(candidate, API.getState().weightLb);
      if (sp) pts.push({ ball: candidate, rg: sp.rgLow, diff: sp.diff, weight: sp.weight, exact: sp.exact, status: "candidate", label: ballName(candidate), short: candidate.name });
    }
    if (!pts.length && !unknown.length) return "";
    const rows = pts.map(p => `<tr><th scope="row">${esc(p.label)}</th><td>${esc({ owned: "所持", planned: "これから開ける", candidate: "追加前" }[p.status])}</td><td>${p.rg.toFixed(3)}</td><td>${p.diff.toFixed(3)}</td><td>${p.weight} lb${p.exact ? "" : "の値"}</td></tr>`).join("");
    return `<figure class="archart-box">
      <div class="archart-wrap">${pts.length ? window.ArsenalChart.svg(pts, chartSize()) : ""}</div>
      <figcaption class="ac-legend"><span class="lg-owned">所持</span><span class="lg-planned">これから開ける</span>${candidate ? `<span class="lg-cand">追加前</span>` : ""}<span class="note small">各ボールの重さのメーカー値。ボールを押すと開きます。</span></figcaption>
      ${unknown.length ? `<p class="note small warn">RG・ΔRGが未入力のためグラフにないボール：${unknown.map(a => esc(ballName(itemBall(a)))).join("、")}</p>` : ""}
      ${pts.length ? `<details class="more"><summary>表で見る</summary><table class="ac-table"><thead><tr><th scope="col">ボール</th><th scope="col">状態</th><th scope="col">RG</th><th scope="col">ΔRG</th><th scope="col">重さ</th></tr></thead><tbody>${rows}</tbody></table></details>` : ""}
    </figure>`;
  }
  /** "ソリッド 2・パール 1" over the owned + planned balls. */
  function coverMix(items) {
    const n = {};
    for (const a of items) { const t = coverTypeOf(itemBall(a)); n[t] = (n[t] || 0) + 1; }
    return Object.entries(n).map(([t, k]) => `${(COVER[t] || t).replace(/（.*）/, "")} ${k}`).join("・");
  }
  /*
   * The ball tab has three screens, never mixed:
   *   list — the customer's arsenal (chart + cards) and「＋ ボールを登録」
   *   add  — register a ball: choose it, weight and values, marks, then planned or owned
   *   item — one ball: status, record, photo, its layouts, weight and marks
   * ui.arView picks the screen; every screen but the list has「← アーセナル」.
   */
  function arView() {
    if (ui.arView === "add") return "add";
    if (ui.arView === "item" && item()) return "item";
    return "list";
  }
  function goArsenal(view, scroll = true) {
    ui.arView = view;
    if (view === "add") { ui.adding = true; ui.itemId = null; ui.ballRef = null; ui.catBrand = ""; ui.catQ = ""; ui.catFind = ""; resetBall(); }
    else ui.adding = false;
    const toCard = !!ui.flashItem;   // the list scrolls to the ball just registered instead
    renderAll();
    if (scroll && !toCard) { const t = document.querySelector('section.tab[data-tab="arsenal"]'); if (t) t.scrollIntoView({ block: "start" }); window.scrollTo({ top: 0 }); }
    const h = $("#arHead h2"); if (h && view !== "list") h.focus({ preventScroll: true });
  }
  /** Registering a ball: the shop's stock first. Reserving one makes it this customer's planned ball at once. */
  function drawStockPick(c) {
    const box = $("#arStock"); if (!box) return;
    const groups = c ? store.stockGroups().filter(g => g.stock > 0) : [];
    if (!c || !groups.length) { box.innerHTML = ""; return; }
    const label = g => { const b = g.ball, ja = b && CAT.jaNames ? CAT.jaNames(b.brand, b.name) : []; return ja.length ? ja[0].ja : ballName(b); };
    box.innerHTML = `<fieldset class="ar-stockpick"><legend>店の在庫から選ぶ（${groups.reduce((n, g) => n + g.stock, 0)} 個）</legend>
      <ul class="asp-list">${groups.map(g => {
        const us = g.units.filter(u => u.status === "stock");
        return `<li><span class="asp-n"><b>${esc(label(g))}</b><small>${esc(ballName(g.ball))}・${g.weightLb} lb・在庫 ${g.stock}${g.price ? `・¥${g.price[0].toLocaleString("ja-JP")}${g.price[1] !== g.price[0] ? "〜" : ""}` : ""}</small></span>
          <select aria-label="${esc(label(g))} ${g.weightLb} lb の USBC No.">${us.map((u, i) => `<option value="${esc(u.id)}">${u.serial ? `USBC No. ${esc(u.serial)}` : `番号なし（${i + 1}）`}</option>`).join("")}</select>
          <button type="button" class="btn" data-reserve>押さえて登録</button></li>`;
      }).join("")}</ul>
      <p class="note small">押さえたボールは、このお客様の「これから開けるボール」になります（お気に入りのレイアウトから始まります）。在庫にないボールは下の 1. から選びます。</p></fieldset>`;
    box.querySelectorAll("[data-reserve]").forEach(b => b.addEventListener("click", () => {
      const id = b.parentElement.querySelector("select").value;
      try {
        const it = store.reserveStock(id, c.id), u = store.stockUnit(id);
        ui.itemId = it.id; ui.flashItem = it.id;
        toast(`${ballName(store.resolveBall(it))}${u.serial ? `（USBC No. ${u.serial}）` : ""} を押さえて、これから開けるボールに登録しました`);
        goArsenal("list");
      } catch (e) { toast(e.message); }
    }));
  }
  function drawArsenal(box) {
    const c = customer();
    const act = $("#arsenalActions"), head = $("#arHead");
    if (!c) {
      $("#ballEditor").hidden = true; $("#cardArsenal").hidden = false; head.innerHTML = "";
      $("#hintArsenal").textContent = "";
      box.innerHTML = `<div class="btnrow"><button class="btn" type="button" data-go="customer">お客様を選ぶ</button></div>`;
      act.innerHTML = "";
      return;
    }
    const owned = store.arsenalOf(c.id, "owned"), planned = store.arsenalOf(c.id, "planned"), retired = store.arsenalOf(c.id, "retired");
    const view = arView();
    const it = view === "item" ? item() : null, m = sheet();
    $("#hintArsenal").textContent = "";   // the counts are in the group headings
    const itB = it ? itemBall(it) : null;
    const curBall = view === "add" ? store.resolveBall(ui.ballRef) : null;
    const total = owned.length + planned.length + retired.length;
    $("#cardArsenal").hidden = view !== "list";
    $("#ballEditor").hidden = view === "list";
    head.innerHTML = view === "list" ? "" : `<div class="ar-head">
        <button class="btn back" id="arBack" type="button">← アーセナル</button>
        ${view === "add" ? `<h2 tabindex="-1">ボールを登録</h2>` : `<span class="ac-pic" aria-hidden="true">${ballPic(it, 44)}</span><h2 tabindex="-1">${esc(ballName(itB))}<small>${esc(LABEL.status[it.status] || "")} · ${it.weightLb} lb</small></h2>`}
      </div>`;
    if (view === "list") {
      const cur = ui.itemId && store.item(ui.itemId) ? ui.itemId : null;
      box.innerHTML = `
      <div class="btnrow ar-top"><button class="btn primary" id="arNew" type="button">＋ ボールを登録</button></div>
      ${total ? arsenalChart([...owned, ...planned], null) : ""}
      ${owned.length ? `<h3 class="sub" aria-level="2">所持 <small>${owned.length} 個</small></h3>${arsenalTable(owned)}` : ""}
      ${planned.length ? `<h3 class="sub" aria-level="2">これから開ける <small>${planned.length} 個</small></h3>${arsenalTable(planned)}` : ""}
      ${retired.length ? `<details class="more" id="dArRetired"><summary>引退（${retired.length}）</summary>${arsenalTable(retired)}</details>` : ""}
      ${total ? "" : `<p class="note">まだボールがありません。お持ちのボールや、これから開けるボールを登録してください。</p>`}`;
      act.innerHTML = "";
      const open = iid => { loadItem(iid, true); goArsenal("item"); };
      box.querySelectorAll(".ac-main[data-iid]").forEach(tr => tr.addEventListener("click", () => open(tr.dataset.iid)));
      box.querySelectorAll(".ac-pt[data-iid]").forEach(g => {
        g.addEventListener("click", () => open(g.dataset.iid));
        g.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(g.dataset.iid); } });
      });
      box.querySelectorAll("[data-lyt]").forEach(b => b.addEventListener("click", () => openLayouts(b.dataset.lyt)));
      $("#arNew").addEventListener("click", () => goArsenal("add"));
      if (cur && ui.flashItem === cur) { ui.flashItem = null; const card = box.querySelector(`.ac-main[data-iid="${cur}"]`); if (card) { card.closest(".arcard").classList.add("flash"); card.scrollIntoView({ block: "center" }); } }
      return;
    }
    $("#arBack").addEventListener("click", () => goArsenal("list"));
    // RG・Diff and marks only once a ball is chosen
    document.querySelectorAll("#ballEditor .after-pick").forEach(f => { f.hidden = !(it || curBall); });
    // a ball already in the arsenal is not searched for again
    $("#catalogBox").hidden = !!it;
    const makerVals = !!(it && itB && itB.source === "maker" && S.ballSpec(itB, it.weightLb));
    if (it && makerVals) $("#cardRgDiff").hidden = true;
    $("#ballEditor").querySelector("#cardBall legend").textContent = it ? "重さ" : "1. ボールを選ぶ";
    { const lg = $("#cardRgDiff legend"); if (lg) lg.textContent = it ? "RG・Diff" : "2. RG・Diff（箱の値）"; }
    { const mk = document.querySelector("#ballEditor fieldset.after-pick:not(#cardRgDiff) legend"); if (mk) mk.textContent = it ? "このボールの刻印" : "3. このボールの刻印（わかれば）"; }
    drawStockPick(it ? null : c);
    const su = it && it.stockId ? store.stockUnit(it.stockId) : null;
    act.innerHTML = it ? `
        <fieldset class="ar-rec"><legend>状態と記録</legend><div id="arInfo">
          ${su ? `<p class="ar-stock">店の在庫から：${su.serial ? `USBC No. <code>${esc(su.serial)}</code>・` : ""}${esc(store.STOCK_STATUS[su.status])}${su.price != null ? `・売価 ¥${su.price.toLocaleString("ja-JP")}` : ""}${su.receivedAt ? `・入荷 ${esc(su.receivedAt)}` : ""}</p>` : ""}
          <div class="ar-st" role="group" aria-label="このボールの状態">${Object.entries(LABEL.status).map(([v, l]) => { const lock = v === "owned" && it.status === "planned" && !canDrill(); return `<button type="button" class="chip" data-st="${v}" aria-pressed="${it.status === v}"${lock ? ' aria-disabled="true"' : ""}>${esc(l)}</button>`; }).join("")}</div>
          <p class="note small">${it.status === "planned" ? (canDrill() ? "穴をあけたら「所持」を押すと、今日の日付がドリル日に入ります。" : "穴をあけたら、ドリラー（レイアウトを確定する権限のある人）が「所持」にします。") : it.status === "retired" ? "引退のボールは一覧の下にたたんで表示し、軌道予測の候補から外します。" : "使っているボールです。"}</p>
          <h4 class="ar-h" aria-level="3">管理</h4>
          <div class="ar-grid">${txt("drilledAt", "ドリル日", it.drilledAt, { type: "date" })}${txt("acquiredAt", "購入日", it.acquiredAt, { type: "date" })}
          ${txt("surface", "現在の表面", it.surface, { ph: "例：2000 Grit" })}${su ? `<div class="field txt"><div class="row"><span class="lbl">USBC No.（シリアル）</span></div><p class="ro">${esc(it.serial || "未入力")} <small>在庫の画面で変えます</small></p></div>` : txt("serial", "USBC No.（シリアル）", it.serial)}</div>
          <h4 class="ar-h" aria-level="3">ドリルの記録</h4>
          <div class="ar-grid">${txt("measureId", "使ったメジャーシート", it.measureId || "", { opts: store.sheets(c).map(x => [x.id, sheetLabel(x)]) })}
          ${txt("layoutKnown", "レイアウト", it.layoutKnown === false ? "no" : "yes", { opts: [["yes", "記録あり"], ["no", "不明"]] })}
          ${it.ballKey && CAT.get(it.ballKey) ? "" : `${txt("b_coverType", "カバーの種類", coverTypeOf(itB), { opts: Object.entries(COVER) })}${txt("b_cover", "カバー名", (itB && itB.cover) || "")}`}</div>
          ${txt("notes", "メモ", it.notes, { area: true })}
        </div>
          <h4 class="ar-h" aria-level="3">写真</h4>
          <div class="ar-photo"><span class="ac-pic" aria-hidden="true">${ballPic(it, 72)}</span>
            <div><label class="btn" for="arPhoto">${it.photo ? "写真を変える" : "写真を撮る・選ぶ"}</label><input id="arPhoto" type="file" accept="image/*" capture="environment" class="sr">
            ${it.photo ? `<button class="btn" id="arPhotoDel" type="button">写真をやめる</button>` : ""}
            <p class="note small">写真がないときは、メーカーの公式画像を表示します（公式画像もないときは「画像なし」）。</p></div></div>
        </div>
        <div class="btnrow"><button class="btn primary" id="arLyt" type="button">${it.status === "owned" ? "ドリルレイアウトを見る →" : "ドリルレイアウトを決める →"}</button>
          ${it.status !== "retired" ? `<button class="btn" id="arTraj" type="button">軌道予測で見る</button>` : ""}
          <button class="btn" id="arSheet" type="button">メジャーシート印刷</button><button class="btn bad" id="arDel" type="button">削除</button></div></fieldset>`
      : `<fieldset class="ar-reg"><legend>4. 登録</legend>
        ${curBall ? `<p class="note">${esc(ballName(curBall))}・${API.getState().weightLb} lb を登録します。</p>` : `<p class="note">まず 1. でボールを選んでください。</p>`}
        <div class="btnrow">
        <button class="btn primary" id="arAddPlan" type="button"${curBall ? "" : " disabled"}>これから開けるボールとして登録</button>
        <button class="btn" id="arAddOwn" type="button"${curBall ? "" : " disabled"}>所持ボール（穴あけ済み）として登録</button>
        <button class="btn" id="arCancel" type="button">やめる</button></div></fieldset>`;
    // the open ball's status and record come first, its weight and marks after
    { const ed = $("#ballEditor"); if (it) ed.prepend(act); else ed.append(act); }
    if (!it) {
      const add = status => {
        if (!curBall) return;
        const s2 = API.getState();
        let ref = ui.ballRef;
        if (ref.ball && !CAT.get(ref.ballKey)) // USBC-only model: keep the box values entered here with the item
          ref = { ...ref, ball: { ...ref.ball, coreType: s2.coreType, specsByWeight: { [s2.weightLb]: { rgLow: s2.rgLow, diff: s2.diff, intDiff: s2.coreType === "asymmetric" ? s2.intDiff : 0 } } } };
        const fv = store.favLayout(c.id), f0 = S.itemFieldsFromDesigner(s2);
        if (fv) Object.assign(f0, fv); else for (const k of S.LAYOUT_KEYS) delete f0[k];   // the favourite, else the defaults
        const n = store.addItem(c.id, ref, { ...f0, status, measureId: m ? m.id : null, drilledAt: status === "owned" ? S.today() : "" });
        ui.itemId = n.id; ui.flashItem = n.id; toast(`${ballName(curBall)} を${status === "owned" ? "所持ボール" : "これから開けるボール"}に登録しました`);
        goArsenal("list");
      };
      $("#arAddPlan").addEventListener("click", () => add("planned"));
      $("#arAddOwn").addEventListener("click", () => add("owned"));
      $("#arCancel").addEventListener("click", () => goArsenal("list"));
      return;
    }
    $("#arLyt").addEventListener("click", () => openLayouts(it.id));
    const tj = $("#arTraj"); if (tj) tj.addEventListener("click", () => openTrajectory(it.id));
    $("#arPhoto").addEventListener("change", async e => {
      const file = e.target.files && e.target.files[0]; if (!file) return;
      try { store.updateItem(it.id, { photo: await photoData(file) }); renderArsenal(); renderModelBall(); toast("写真を登録しました"); }
      catch { toast("写真を読み込めませんでした"); }
    });
    const pd = $("#arPhotoDel"); if (pd) pd.addEventListener("click", () => { store.updateItem(it.id, { photo: "" }); renderArsenal(); toast("写真をやめました"); });
    act.querySelectorAll("[data-st]").forEach(b => b.addEventListener("click", () => {
      const v = b.dataset.st; if (v === it.status) return;
      if (b.getAttribute("aria-disabled") === "true") { toast("「所持」にするのはドリラーです（レイアウトを確定する権限が要ります）"); return; }
      if (v === "owned" && it.status === "planned" && !it.drilledAt) store.markDrilled(it.id); else store.updateItem(it.id, { status: v });
      renderArsenal(); renderModelBall(); toast(`${LABEL.status[v]}にしました`);
      const nb = $("#arsenalActions [data-st='" + v + "']"); if (nb) nb.focus();
    }));
    $("#arSheet").addEventListener("click", () => printSheet(drillSheetHtml(it), `メジャーシート_${nameOf(customer())}_${ballName(itemBall(it))}`));
    bind($("#arInfo"), (k, v) => {
      if (k.startsWith("b_")) { store.updateItem(it.id, { ball: { ...(it.ball || {}), [k.slice(2)]: v || "" } }); renderArsenal(); return; }
      if (k === "layoutKnown") v = v !== "no";
      store.updateItem(it.id, { [k]: v });
      if (k === "measureId") { loadItem(it.id, true); return; }
      renderArsenal(); renderModelBall();
    });
    $("#arDel").addEventListener("click", e => armed(e.currentTarget, "deli", "もう一度押すと削除", () => { store.removeItem(it.id); ui.itemId = null; ui.ballRef = null; resetBall(); toast("削除しました"); goArsenal("list"); }));
  }
  // Ball shown in the model: the standard ball unless one of the customer's arsenal balls is picked.
  const BALL_RESET_KEYS = ["coreType", "rgLow", "diff", "intDiff", "pinToCg", "cgAngle", "cgInput", "pinToMb", "topWeight", "pinErr", "pinErrDir", "psaErr", "psaErrDir"];
  function resetBall() {
    API.setCoreShape(null); API.setLocked([]); ui.specWeight = null;
    API.apply(Object.fromEntries(BALL_RESET_KEYS.map(k => [k, API.DEFAULTS[k]])));
  }
  /** Open a ball's drill layout in the layout tab. */
  /** 軌道予測 (a sub tool): this ball, drilled as saved, thrown on the chosen pattern. */
  function openTrajectory(iid) {
    const LS = window.LabShell, BA = window.BallApp;
    if (!LS || !BA || !BA.useItem) { toast("軌道予測を開けませんでした"); return; }
    LS.go("ball"); BA.useItem(iid); LS.sub("ball", "result");
  }
  function openLayouts(iid) {
    if (ui.itemId !== iid) loadItem(iid, true);
    window.UIShell.go("layout");
    const lb = $("#modelBall"); if (lb) lb.scrollIntoView({ block: "nearest" });
  }
  /** A photo, cut to a centred square and made small (JPEG, 192 px), as a data URL kept with the ball. */
  function photoData(file) {
    return new Promise((res, rej) => {
      const url = URL.createObjectURL(file), img = new Image();
      img.onload = () => {
        const n = 192, s = Math.min(img.naturalWidth, img.naturalHeight), cv = document.createElement("canvas");
        cv.width = cv.height = n;
        cv.getContext("2d").drawImage(img, (img.naturalWidth - s) / 2, (img.naturalHeight - s) / 2, s, s, 0, 0, n, n);
        URL.revokeObjectURL(url); res(cv.toDataURL("image/jpeg", 0.8));
      };
      img.onerror = () => { URL.revokeObjectURL(url); rej(new Error("image")); };
      img.src = url;
    });
  }
  // ---- the layout of the ball open in the model (layout tab): one ball, one layout
  const LK = () => S.LAYOUT_KEYS, MK = () => S.MARK_KEYS;
  const sameLayout = (a, b) => !!(a && b) && LK().every(k => near(a[k], b[k]));
  const isFav = (c, a) => sameLayout(store.favLayout(c.id), a);
  /** What differs from the saved ball: {layout, marks} (booleans). */
  function unsaved(it) {
    if (!it) return { layout: false, marks: false };
    const st = API.getState();
    return { layout: it.layoutKnown === false || LK().some(k => !near(st[k], it[k])), marks: MK().some(k => !near(st[k], it[k])) };
  }
  const marksOf = st => Object.fromEntries(MK().map(k => [k, st[k]]));
  const layOf = st => Object.fromEntries(LK().map(k => [k, st[k]]));
  /** Ctrl/⌘+S on the layout tab saves the ball's layout. */
  let saveShortcut = null;
  document.addEventListener("keydown", e => {
    if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== "s" || e.shiftKey || e.altKey) return;
    const tab = document.querySelector('#wsDrill section.tab[data-tab="layout"]');
    if (!saveShortcut || !tab || !tab.classList.contains("active") || document.body.dataset.ws !== "drill") return;
    e.preventDefault(); saveShortcut();
  });
  function renderModelBall() {
    const ae0 = document.activeElement, refocus = ae0 && ae0.matches("button[id]") && ae0.closest("#layoutSave") ? ae0.id : null;
    renderModelBall0();
    if (refocus) { const b = document.getElementById(refocus); if (b) b.focus({ preventScroll: true }); }
  }
  function renderModelBall0() {
    saveShortcut = null;
    const box = $("#modelBall"); if (!box) return;
    const ae = document.activeElement;
    if (ae && ae.matches("input") && ae.closest("#modelBall, #layoutSave")) return; // typing a note
    const c = customer();
    const items = c ? store.arsenalOf(c.id).filter(a => a.status !== "retired") : [];
    const cur = item();
    const st = API.getState(), fav = c ? store.favLayout(c.id) : null;
    const sel = `<div class="ctl"><label class="frow" for="selModelBall"><span class="n">ボール</span><select class="fsel" id="selModelBall">
      <option value="">${items.length ? "見本のボール" : "見本のボール（ボール未登録）"}</option>
      ${items.map(a => `<option value="${a.id}"${cur && cur.id === a.id ? " selected" : ""}>${esc(LABEL.status[a.status])}：${esc(ballName(itemBall(a)))} ${a.weightLb} lb</option>`).join("")}
      ${!cur && ui.ballRef ? `<option value="__cur" selected>${esc(ballName(store.resolveBall(ui.ballRef)))}（登録前）</option>` : ""}
    </select></label></div>`;
    const favRow = c ? `<div class="fav-row"><span class="fav-k">★ お気に入り</span><b>${fav ? esc(layoutText(fav)) : "未設定"}</b>
        ${fav && sameLayout(fav, st) ? `<span class="fav-tag">表示中のレイアウト</span>` : ""}</div>` : "";
    const favBtns = c ? `${fav && !sameLayout(fav, st) ? `<button class="btn" id="favApply" type="button">お気に入りを当てる</button>` : ""}
        ${!fav || !sameLayout(fav, st) ? `<button class="btn" id="favSet" type="button">このレイアウトをお気に入りにする</button>` : `<button class="btn" id="favClear" type="button">お気に入りをやめる</button>`}` : "";
    const ls = $("#layoutSave");
    if (!cur) {
      box.innerHTML = sel + (c ? `<p class="note small">${items.length ? "お客様のボールを選ぶと、そのボールのドリルレイアウトを保存できます。" : "ボール画面でボールを登録すると、ボールごとにドリルレイアウトを保存できます。"}</p>` : "") + favRow;
      if (ls) ls.innerHTML = c ? `<div class="lyt-save"><div class="btnrow lyt-act">${favBtns}</div><p class="note small">お気に入りのレイアウトは、新しく登録するボールの初めのレイアウトになります。</p></div>` : "";
      bindModelSel(); bindFav(c); return;
    }
    const u = unsaved(cur), owned = cur.status === "owned", name = ballName(itemBall(cur));
    const saved = store.item(cur.id);   // read back from the store: what is really kept
    const when = savedAt(saved.layoutSavedAt);
    const diff = LK().filter(k => saved.layoutKnown !== false && !near(st[k], saved[k]));
    const LBL = { drill: "ドリル角", pinPap: "PIN–PAP", val: "VAL" };
    const cands = owned ? [] : (saved.candidates || []);
    box.innerHTML = sel + `<div class="lyt-saved${u.layout ? " off" : " ok"}" role="status" aria-live="polite">
        <div class="ls-h">${u.layout ? `<span class="ls-badge warn">未保存の変更あり</span>` : `<span class="ls-badge ok">✓ 保存済み</span>`}<span class="ls-k">${owned ? "このボールの穴（ドリル済み）" : "このボールのドリルレイアウト"}</span></div>
        <b class="ls-v">${saved.layoutKnown === false ? "記録なし" : esc(layoutText(saved))}</b>
        <small>${when ? `${when} に保存` : ""}${saved.layoutNote ? `${when ? "・" : ""}${esc(saved.layoutNote)}` : ""}</small>
        ${u.layout && saved.layoutKnown !== false ? `<p class="ls-diff">表示中：<b>${esc(layoutText(st))}</b>（${diff.map(k => LBL[k]).join("・") || "—"} が違います）</p>` : ""}
      </div>` + favRow
      + (owned ? `<div class="btnrow"><button type="button" class="btn" id="lytTraj">このボールを軌道予測で見る</button></div>` : "")
      + (owned ? "" : `<div class="cand" role="group" aria-label="検討中の案">
        <div class="cand-h"><span>検討中の案 <small>${cands.length} / ${S.MAX_CANDIDATES}</small></span>${!window.LabGate || window.LabGate.can("layout.confirm") ? "" : `<small class="cand-who">案はだれでも残せます。決めるのはドリラーです。</small>`}</div>
        ${cands.length ? `<ul class="cand-list">${cands.map((x, i) => `<li class="cand-row${sameLayout(x, st) ? " cur" : ""}">
            <span class="cand-n">案 ${i + 1}</span><b>${esc(layoutText(x))}</b>${x.note ? `<small>${esc(x.note)}</small>` : ""}
            <span class="cand-a"><button type="button" class="btn sm" data-cshow="${x.id}"${sameLayout(x, st) ? " aria-pressed=\"true\"" : ""}>表示</button>${!window.LabGate || window.LabGate.can("layout.confirm") ? `<button type="button" class="btn sm" data-cpick="${x.id}">この案に決める</button>` : ""}<button type="button" class="btn sm bad" data-cdel="${x.id}">削除</button></span></li>`).join("")}</ul>`
          : `<p class="note small">ドリルする前に、いくつかのレイアウトを案として残して比べられます。</p>`}
        <div class="btnrow"><button type="button" class="btn" id="candAdd"${cands.length >= S.MAX_CANDIDATES || cands.some(x => sameLayout(x, st)) || (sameLayout(saved, st) && saved.layoutKnown !== false) ? " disabled" : ""}>＋ 表示中のレイアウトを案に加える</button>
          <button type="button" class="btn primary" id="candSim">軌道予測で比べる →</button></div>
        <p class="note small">「軌道予測で比べる」は、決めたレイアウト${cands.length ? `と案 ${cands.length} 件` : ""}を、このお客様の手と投げ方・選んでいるパターンで投げ比べます。</p>
      </div>`);
    // fixing the layout is a driller's decision (layout.confirm); others leave it as a candidate (相談) for the driller
    const canFix = !window.LabGate || window.LabGate.can("layout.confirm");
    const asCand = u.layout && !canFix && !owned, inCands = asCand && cands.some(x => sameLayout(x, st));
    const blocked = u.layout && !canFix && owned;
    const dirty = !!(u.layout || u.marks) && !inCands && !blocked;
    const label = !dirty ? (inCands ? "✓ 案に残してあります" : blocked ? "ドリル済みの穴は書き換えられません" : "✓ 保存済み") : asCand ? "案として残す" : "保存";
    const line = inCands ? "このレイアウトは検討中の案にあります。ボールのレイアウトにするのはドリラーです。"
      : blocked ? "ドリル済みの穴の記録は、ドリラー（レイアウトを確定する権限のある人）だけが書き換えられます。"
      : asCand ? "あなたのアカウントではレイアウトを確定できません。案として残すと、ドリラーが確定します。"
      : dirty ? `変更は「${esc(name)}」にまだ保存されていません` : `「${esc(name)}」に保存されています${when ? `（${when}）` : ""}`;
    if (ls) ls.innerHTML = `<div class="lyt-save" role="group" aria-label="ドリルレイアウトの保存">
        <button class="btn save-btn${dirty ? " primary" : " done"}${blocked ? " blocked" : ""}" id="lytSave" type="button" aria-disabled="${!dirty}">${label}</button>
        <p class="lyt-state${dirty || blocked ? " dirty" : ""}">${line}
          ${u.layout || u.marks ? `<button class="linkbtn" id="lytRevert" type="button">変更を取り消す</button>` : ""}</p>
        ${txt("lytNote", "メモ", cur.layoutNote || "", { ph: "例：オイル多めのとき用" })}
        <div class="btnrow lyt-act">${favBtns}</div>
      </div>`;
    bindModelSel(); bindFav(c);
    const doSave = () => {
      if (!dirty) return;
      const s2 = API.getState();
      if (u.marks) store.updateItem(cur.id, marksOf(s2));
      if (asCand) {
        const k = store.addCandidate(cur.id, layOf(s2));
        renderArsenal(); renderModelBall();
        toast(k ? `案として残しました：${layoutText(k)}（確定はドリラーが行います）` : "案に加えられませんでした（5 件まで）");
        return;
      }
      if (u.layout) store.saveLayout(cur.id, layOf(s2));
      renderArsenal(); renderModelBall();
      toast(`保存しました：「${name}」${layoutText(store.item(cur.id))}`);
      const b2 = $("#lytSave"); if (b2) { b2.classList.add("flash"); b2.focus({ preventScroll: true }); }
    };
    $("#lytSave").addEventListener("click", doSave);
    saveShortcut = doSave;
    const rv = $("#lytRevert"); if (rv) rv.addEventListener("click", () => { API.apply({ ...layOf(saved), ...marksOf(saved) }); renderModelBall(); toast("保存した値に戻しました"); });
    const nt = document.querySelector("#layoutSave [data-k='lytNote'], #lytNote");
    if (nt) nt.addEventListener("change", () => { store.updateItem(cur.id, { layoutNote: nt.value.trim() }); nt.blur(); renderModelBall(); toast("メモを保存しました"); });
    if (owned) { const lt = $("#lytTraj"); if (lt) lt.addEventListener("click", () => openTrajectory(cur.id)); return; }
    const ca = $("#candAdd"); if (ca) ca.addEventListener("click", () => {
      const k = store.addCandidate(cur.id, layOf(API.getState()));
      renderArsenal(); renderModelBall(); toast(k ? `案に加えました：${layoutText(k)}` : "加えられませんでした（同じ案があるか、5 件まで）");
    });
    box.querySelectorAll("[data-cshow]").forEach(bt => bt.addEventListener("click", () => {
      const x = (store.item(cur.id).candidates || []).find(y => y.id === bt.dataset.cshow); if (!x) return;
      API.apply(layOf(x)); renderModelBall(); toast(`案を表示しました：${layoutText(x)}（ボールのレイアウトはまだ変わっていません）`);
    }));
    box.querySelectorAll("[data-cpick]").forEach(bt => bt.addEventListener("click", () => {
      const x = (store.item(cur.id).candidates || []).find(y => y.id === bt.dataset.cpick); if (!x) return;
      store.chooseCandidate(cur.id, x.id); API.apply(layOf(store.item(cur.id)));
      renderArsenal(); renderModelBall(); toast(`このボールのドリルレイアウトを ${layoutText(x)} に決めて保存しました（前のレイアウトは案に残しました）`);
    }));
    box.querySelectorAll("[data-cdel]").forEach(bt => bt.addEventListener("click", e => armed(e.currentTarget, "cdel" + bt.dataset.cdel, "もう一度押すと削除", () => {
      store.removeCandidate(cur.id, bt.dataset.cdel); renderArsenal(); renderModelBall(); toast("案を削除しました");
    })));
    $("#candSim").addEventListener("click", () => {
      if (!window.BallApp || !window.BallApp.compareItem) { toast("軌道予測を開けませんでした"); return; }
      window.LabShell.go("ball"); window.BallApp.useItem(cur.id); if (window.LabShell.sub) window.LabShell.sub("ball", "rec");
      window.BallApp.compareItem(cur.id);
    });
  }
  /** "12/31 14:05" (today: "今日 14:05"). */
  function savedAt(iso) {
    if (!iso) return "";
    const d = new Date(iso); if (isNaN(d)) return "";
    const p2 = n => String(n).padStart(2, "0"), t = `${p2(d.getHours())}:${p2(d.getMinutes())}`;
    const now = new Date();
    return d.toDateString() === now.toDateString() ? `今日 ${t}` : `${d.getFullYear() !== now.getFullYear() ? d.getFullYear() + "/" : ""}${d.getMonth() + 1}/${d.getDate()} ${t}`;
  }
  function bindFav(c) {
    if (!c) return;
    const fs = $("#favSet"); if (fs) fs.addEventListener("click", () => { store.setFavLayout(c.id, layOf(API.getState())); renderArsenal(); renderModelBall(); toast("お気に入りのレイアウトにしました（新しいボールはこのレイアウトから始まります）"); });
    const fa = $("#favApply"); if (fa) fa.addEventListener("click", () => { API.apply(store.favLayout(c.id)); renderModelBall(); toast("お気に入りのレイアウトを当てました（まだ保存していません）"); });
    const fc = $("#favClear"); if (fc) fc.addEventListener("click", e => armed(e.currentTarget, "favclr", "もう一度押すとやめます", () => { store.setFavLayout(c.id, null); renderArsenal(); renderModelBall(); toast("お気に入りをやめました"); }));
  }
  function bindModelSel() {
    $("#selModelBall").addEventListener("change", e => {
      const v = e.target.value;
      if (v === "__cur") return;
      if (v) { loadItem(v); return; }
      ui.itemId = null; ui.ballRef = null; ui.catBrand = ""; resetBall(); renderAll();
    });
  }
  function loadItem(id, quiet) {
    const it = store.item(id); if (!it) return;
    ui.itemId = id; ui.ballRef = it.ballKey ? (CAT.get(it.ballKey) ? { ballKey: it.ballKey } : { ballKey: it.ballKey, ball: it.ball }) : it.ballId ? { ballId: it.ballId } : null; ui.catBrand = "";
    const ctx = store.itemContext(it);
    API.setCoreShape(coreShapeOf(ctx.ball));
    ui.measureId = ctx.measure ? ctx.measure.id : null;
    ui.specWeight = it.weightLb;
    API.apply(S.toDesignerState(ctx));
    API.setLocked(ctx.ball && ctx.ball.source === "maker" && S.ballSpec(ctx.ball, it.weightLb) ? ["coreType", "rgLow", "diff", "intDiff"] : []);
    renderAll();
    if (!quiet) toast(`${ballName(ctx.ball)} を読み込みました（シート ${ctx.measure ? ctx.measure.date : "—"}）`);
  }
  // ===================================================================== printable sheets
  // The sheet as a page of its own (A4, black on white) that prints itself when opened.
  const PRINT_CSS = `@page{size:A4;margin:12mm}body{font:11pt/1.45 system-ui,-apple-system,"Hiragino Sans","Yu Gothic",sans-serif;color:#000;background:#fff;margin:0}
    h1{font-size:16pt;margin:0 0 4pt}h2{font-size:12pt;margin:10pt 0 4pt;border-bottom:1px solid #000}table{border-collapse:collapse;width:100%}
    th,td{border:1px solid #999;padding:2pt 5pt;text-align:left;font-size:10pt;vertical-align:top}th{width:42%;font-weight:500;background:#f2f2f2}
    .cols{display:grid;grid-template-columns:1fr 1fr;gap:14pt}.sign{margin-top:24pt}@media screen{body{max-width:190mm;margin:12mm auto;padding:0 6mm}}`;
  const printDoc = (html, title) => `<!DOCTYPE html><html lang="ja"><head><meta charset="utf-8"><title>${esc(title)}</title><style>${PRINT_CSS}</style></head><body>${html}<script>addEventListener("load",function(){setTimeout(function(){print()},300)})<\/script></body></html>`;
  /**
   * Print. In a normal browser tab: the print dialog. Inside a frame that refuses window.print (an embedded
   * viewer): the sheet is saved as an HTML file that opens and prints itself.
   */
  async function printSheet(html, title) {
    const framed = (() => { try { return window.self !== window.top; } catch (e) { return true; } })();
    const name = `${(title || "メジャーシート").replace(/[\\/:*?"<>|\s]+/g, "_")}_${S.today()}.html`;
    if (framed) {
      const blob = new Blob([printDoc(html, title || "メジャーシート")], { type: "text/html" });
      try {
        const dl = window.claude && window.claude.use ? await window.claude.use("downloads") : null;
        if (dl) { await dl.save({ filename: name, data: blob }); toast("印刷用のファイルを保存しました。開くと印刷画面になります"); return; }
        const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 2000); toast("印刷用のファイルを保存しました。開くと印刷画面になります");
      } catch (e) { toast("保存できませんでした"); }
      return;
    }
    $("#printSheet").innerHTML = html;
    document.body.classList.add("printing");
    const done = () => { document.body.classList.remove("printing"); window.removeEventListener("afterprint", done); };
    window.addEventListener("afterprint", done);
    setTimeout(() => { try { window.print(); } catch (e) { toast("この環境では印刷できません"); } setTimeout(done, 500); }, 50);
  }
  function measureSheetHtml(c, m) { return `<style>${FORM_CSS}</style>${measureFormSvg(c, m, null)}`; }
  function drillSheetHtml(it) {
    const { customer: c, measure: m } = store.itemContext(it);
    return `<style>${FORM_CSS}</style>${measureFormSvg(c, m, it)}`;
  }

  // ===================================================================== the measure sheet (printed)
  // Content as in the pro-shop fitting specification sheets in use (AMF "Fitting Specification Sheet", Jayhawk
  // "Bowler Spec Sheet"): the grip drawn as the hand sees it — two finger holes on top, the thumb below — with the span
  // on an arrow from the thumb to each finger, the bridge between the fingers, and the pitches in boxes beside each hole
  // whose arrows say the direction (finger: リバース ↑ / フォワード ↓, thumb: フォワード ↑ / リバース ↓, 左右 with side
  // arrows). Drawn as a Japanese business form (帳票): black ruled cells on white, grey label cells, a heavier outer
  // rule, the title centred, No. and date at the top right and seal boxes for each person in charge. The weights after
  // drilling are measured on the scale and written in by hand: the sheet leaves them blank. One landscape A4 page.
  const FORM_CSS = `@page{size:A4 landscape;margin:8mm}.mform{display:block;width:100%;height:auto;max-height:192mm}`;
  const NAME_JA = { middle: "中指", ring: "薬指", thumb: "サム" };
  const GRIP_PRINT = [["conventional", "コンベンショナル"], ["semi", "セミフィンガー"], ["fingertip", "フィンガーチップ"]];
  function measureFormSvg(c, m, it) {
    const K = "#000", G = "#444", GR = "#e9ebee", HD = "#d5d9de", L2 = "#9aa1a9";
    const esc2 = (x) => esc(String(x));
    const t = (x, y, s, o = {}) => (s === "" || s == null ? "" : `<text x="${x}" y="${y}" font-size="${o.fs || 12}"${o.a ? ` text-anchor="${o.a}"` : ""}${o.b ? ' font-weight="700"' : ""}${o.ls ? ` letter-spacing="${o.ls}"` : ""} fill="${o.c || K}">${esc2(s)}</text>`);
    const lab = (x, y, s, o = {}) => t(x, y, s, { fs: 10, c: G, ...o });
    const ln = (x1, y1, x2, y2, w = 0.8, col = K, dash) => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${col}" stroke-width="${w}"${dash ? ` stroke-dasharray="${dash}"` : ""}/>`;
    const rect = (x, y, w, h, o = {}) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${o.fill || "#fff"}" stroke="${o.stroke || K}" stroke-width="${o.sw || 0.8}"/>`;
    // a ruled cell; a label cell is grey with its text centred
    const cell = (x, y, w, h, val, o = {}) => rect(x, y, w, h) + t(o.a === "middle" ? x + w / 2 : x + 6, y + h / 2 + (o.fs || 12.5) * 0.36, val, { fs: o.fs || 12.5, b: o.b !== false, a: o.a });
    const lcell = (x, y, w, h, s, o = {}) => rect(x, y, w, h, { fill: GR }) + t(x + w / 2, y + h / 2 + 3.6, s, { fs: o.fs || 10.5, a: "middle" });
    const section = (x, y, w, s, note) => rect(x, y, w, 20, { fill: HD, sw: 1.4 }) + t(x + 8, y + 14, s, { fs: 11.5, b: true }) + (note ? lab(x + w - 8, y + 14, note, { a: "end", fs: 9.5, c: K }) : "");
    const check = (x, y, on, label) => rect(x, y - 9.5, 10, 10, { sw: 0.9 }) + (on ? `<path d="M${x + 1.8},${y - 4.5}l2.6,2.8l4,-5.6" fill="none" stroke="${K}" stroke-width="1.7"/>` : "") + t(x + 14, y, label, { fs: 11.5 });
    const arrowHead = (x, y, dir, sz = 5.5, col = K) => {
      const d = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }[dir], px = -d[1], py = d[0];
      return `<path d="M${x},${y}L${x - d[0] * sz + px * sz * 0.6},${y - d[1] * sz + py * sz * 0.6}L${x - d[0] * sz - px * sz * 0.6},${y - d[1] * sz - py * sz * 0.6}Z" fill="${col}"/>`;
    };
    const arrow = (x1, y1, x2, y2, dir, w = 1.1) => ln(x1, y1, x2, y2, w) + arrowHead(x2, y2, dir);
    const F = (x) => (x == null || !Number.isFinite(+x) ? "" : f64(+x));
    const left = c.handedness === "left", hand = left ? -1 : 1, thumbHole = !!m && MS.hasThumbHole(c) && MS.hasThumbHole({ ...c, ...m });

    // ---- grip drawing (drawn in its own coordinates, then moved into the frame)
    const midL = left ? "ring" : "middle", midR = left ? "middle" : "ring";
    const FL = [205, 250], FR = [395, 250], TH = [300, 436], RF = 50, RT = 56;
    const pitchOf = (h) => (m ? { f: +m[h + "PitchFwd"] || 0, l: +m[h + "PitchLat"] || 0 } : null);
    // a value box: its label above, the value inside
    const vbox = (x, y, w, label, val, o = {}) => lab(x + w / 2, y - 4, label, { a: "middle", fs: 9.5, c: K }) + rect(x, y, w, 26, { sw: 0.9 }) + t(x + w / 2, y + 18, val, { a: "middle", fs: o.fs || 13.5, b: true });
    const latVal = (l) => (l ? F(Math.abs(l)) : "0");
    const latDir = (l) => (l ? ((l > 0) === (hand > 0) ? "right" : "left") : null);
    const fingerPitch = (cx, cy, side, h) => {
      const p = pitchOf(h), x = side < 0 ? cx - RF - 96 : cx + RF + 26, w = 70, xa = x + w / 2;
      const rev = p ? (p.f < 0 ? F(-p.f) : "") : "", fwd = p ? (p.f > 0 ? F(p.f) : p.f === 0 ? "0" : "") : "";
      const ld = p && latDir(p.l);
      return vbox(x, cy - 76, w, "リバース", rev) + arrow(xa, cy - 82 - 9, xa, cy - 82 - 22, "up")
        + vbox(x, cy - 13, w, "左右", p ? latVal(p.l) : "") + (ld ? arrow(ld === "left" ? x - 3 : x + w + 3, cy, ld === "left" ? x - 20 : x + w + 20, cy, ld) : arrowHead(x - 12, cy, "left", 5, L2) + arrowHead(x + w + 12, cy, "right", 5, L2))
        + vbox(x, cy + 48, w, "フォワード", fwd) + arrow(xa, cy + 78, xa, cy + 94, "down");
    };
    const thumbPitch = () => {
      const p = thumbHole ? pitchOf("thumb") : null, w = 70, x = TH[0] - w / 2;
      const fwd = p ? (p.f > 0 ? F(p.f) : p.f === 0 ? "0" : "") : "", rev = p ? (p.f < 0 ? F(-p.f) : "") : "";
      const ld = p && latDir(p.l), lx = TH[0] - RT - 92, rx = TH[0] + RT + 22, yy = TH[1] - 13;
      const yf = TH[1] - RT - 44, yr = TH[1] + RT + 14;   // forward: arrow above its label (beside it would cross the span); reverse: beside the box
      return vbox(x, yf, w, "フォワード", fwd) + arrow(TH[0], yf - 16, TH[0], yf - 30, "up")
        + vbox(x, yr, w, "リバース", rev) + arrow(x + w + 12, yr + 2, x + w + 12, yr + 23, "down")
        + vbox(ld === "right" ? rx : lx, yy, w, "左右", p ? latVal(p.l) : "")
        + (ld ? arrow(ld === "left" ? lx - 3 : rx + w + 3, TH[1], ld === "left" ? lx - 20 : rx + w + 20, TH[1], ld) : "");
    };
    const holeCircle = (cx, cy, r, h) => {
      const none = m && h === "thumb" && !thumbHole;
      let g = `<circle cx="${cx}" cy="${cy}" r="${r}" fill="#fff" stroke="${K}" stroke-width="1.6"${none ? ' stroke-dasharray="6 5"' : ""}/>`
        + `<circle cx="${cx}" cy="${cy}" r="${r - 4}" fill="none" stroke="${L2}" stroke-width="0.6"/>` + t(cx, cy - r * 0.42, NAME_JA[h], { a: "middle", fs: 11, b: true });
      if (!m) return g;
      if (none) return g + t(cx, cy + 6, "穴なし", { a: "middle", fs: 11.5, c: G });
      const z = MS.holeSizing(m, h);
      return g + t(cx, cy + 9, F(z.drillDia), { a: "middle", fs: 19, b: true }) + t(cx, cy + 26, `深さ ${F(z.depth)}`, { a: "middle", fs: 10.5 });
    };
    const ringSpan = m ? m.middleSpan + m.ringSpanOffset : null, spanOf = (h) => (h === "middle" ? m.middleSpan : ringSpan);
    const spanArrow = (P1, side, h) => {
      const dx = P1[0] - TH[0], dy = P1[1] - TH[1], Ln = Math.hypot(dx, dy), ux = dx / Ln, uy = dy / Ln;
      const a = [TH[0] + ux * (RT + 3), TH[1] + uy * (RT + 3)], b = [P1[0] - ux * (RF + 3), P1[1] - uy * (RF + 3)];
      const ah = (x, y, vx, vy) => `<path d="M${x},${y}L${x - vx * 7 - vy * 3.5},${y - vy * 7 + vx * 3.5}L${x - vx * 7 + vy * 3.5},${y - vy * 7 - vx * 3.5}Z" fill="${K}"/>`;
      const mx = (a[0] + b[0]) / 2 + side * 52, my = (a[1] + b[1]) / 2 + 6;
      return ln(a[0], a[1], b[0], b[1], 1.1) + ah(b[0], b[1], ux, uy) + ah(a[0], a[1], -ux, -uy)
        + vbox(mx - 36, my - 13, 72, "スパン", m && thumbHole ? F(spanOf(h)) : "");
    };
    let grip = holeCircle(FL[0], FL[1], RF, midL) + holeCircle(FR[0], FR[1], RF, midR) + holeCircle(TH[0], TH[1], RT, "thumb")
      + fingerPitch(FL[0], FL[1], -1, midL) + fingerPitch(FR[0], FR[1], 1, midR) + thumbPitch()
      + spanArrow(FL, -1, midL) + spanArrow(FR, 1, midR)
      + arrow(272, FL[1], FL[0] + RF + 3, FL[1], "left") + arrow(328, FR[1], FR[0] - RF - 3, FR[1], "right")
      + vbox(272, FL[1] - 13, 56, "ブリッジ", m ? F(m.bridge) : "", { fs: 13 });

    // ---- shared facts
    let b = null; if (it) b = store.resolveBall(it);
    const lay = it && it.layoutKnown !== false ? it : null;
    const date = (it && it.drilledAt) || (m && m.date) || S.today();
    const extra = [];
    if (m) for (const h of ["thumb", "middle", "ring"]) { if (h === "thumb" && !thumbHole) continue; const z = MS.holeSizing(m, h); if (z.dd) extra.push(`${NAME_JA[h]} ダブルドリル ${z.dd.bits.map((x2) => `${F(x2.dia)}×${F(x2.to)}`).join(" / ")}`); }
    if (m && thumbHole && m.thumbOval === "yes") extra.push(`サム オーバル ${m.thumbOvalMm} mm・${m.thumbOvalAngle}°`);
    const memo = [...extra, m && m.notes, it && it.notes].filter(Boolean).join("　/　");

    // ---- title, No. and date
    let o = t(500, 40, "メジャーシート", { fs: 21, b: true, a: "middle", ls: 6 }) + ln(404, 47, 596, 47, 0.8) + ln(404, 50, 596, 50, 0.8)
      + lab(500, 64, "ボウリングボール ドリル仕様書（寸法はインチ）", { a: "middle", fs: 9.5 });
    o += lcell(770, 18, 46, 22, "No.") + cell(816, 18, 164, 22, "") + lcell(770, 40, 46, 22, "日付") + cell(816, 40, 164, 22, date, { fs: 12 });

    // ---- who (a two-row grid)
    const HY = 74;
    o += lcell(20, HY, 70, 26, "お名前") + cell(90, HY, 330, 26, `${nameOf(c)} 様`, { fs: 14 }) + lcell(420, HY, 70, 26, "会員番号") + cell(490, HY, 160, 26, c.code || "", { fs: 12.5 })
      + lcell(650, HY, 60, 26, "利き手") + rect(710, HY, 270, 26) + check(722, HY + 17, !left, "右") + check(772, HY + 17, left, "左");
    o += lcell(20, HY + 26, 70, 26, "指の入れ方") + rect(90, HY + 26, 890, 26) + GRIP_PRINT.map(([v2, l2], k) => check(104 + k * 150, HY + 43, m && m.gripStyle === v2, l2)).join("");
    o += rect(20, HY, 960, 52, { fill: "none", sw: 1.6 });

    // ---- grip
    const GY = 138, GH = 420;
    o += section(20, GY, 570, "グリップ", "指穴が上になるように見た図") + rect(20, GY + 20, 570, GH - 20, { fill: "none" }) + `<g transform="translate(0,${GY - 120})">${grip}</g>` + rect(20, GY, 570, GH, { fill: "none", sw: 1.6 });

    // ---- grip and insert table
    const rowsH = [midL, midR, ...(thumbHole || !m ? ["thumb"] : [])];
    if (m && m.pinky === "yes") rowsH.push("pinky");
    const cellOf = (h) => {
      if (!m) return ["", "", "", ""];
      if (h === "pinky") return ["素掘り", F(m.pinkyBareDia), "", F(m.pinkyDepth)];
      const z = MS.holeSizing(m, h), insert = !MS.isBare(z.type) && z.innerDia < z.drillDia;
      return [insert ? (h === "thumb" ? "サムソリッド" : z.label) : "素掘り", F(z.drillDia), insert ? F(z.innerDia) : "", F(z.depth)];
    };
    const TY = GY + GH + 10, cw = [70, 200, 100, 110, 90], cx0 = cw.reduce((a, w, k) => (a.push(a[k] + w), a), [20]);
    o += section(20, TY, 570, "グリップとインサート");
    ["穴", "グリップ・インサート", "穴径", "インサート内径", "深さ"].forEach((s2, k) => { o += lcell(cx0[k], TY + 20, cw[k], 20, s2, { fs: 10 }); });
    const rh = rowsH.length > 3 ? 20 : 22;
    rowsH.forEach((h, r) => {
      const y = TY + 40 + rh * r, cv = cellOf(h);
      o += lcell(cx0[0], y, cw[0], rh, h === "pinky" ? "小指" : NAME_JA[h], { fs: 11 }) + cv.map((v, k) => cell(cx0[k + 1], y, cw[k + 1], rh, v, { fs: 12, a: k ? "middle" : null, b: k > 0 })).join("");
    });
    o += rect(20, TY, 570, 40 + rh * rowsH.length, { fill: "none", sw: 1.6 });

    // ---- right column
    const RX = 606, RW = 374, LW = 92, VW = RW - LW;
    const rrow = (y, h, k, v2, o2 = {}) => lcell(RX, y, LW, h, k) + cell(RX + LW, y, VW, h, v2, { fs: 12.5, ...o2 });
    // ball
    let ry = 138;
    const cov = b ? ((b.coverType && b.coverType !== "unknown" ? COVER[b.coverType] : COVER[BC.coverTypeOf(b.cover)]) || "") : "";
    o += section(RX, ry, RW, "ボール");
    o += rrow(ry + 20, 24, "ボール名", b ? ballName(b) : "") + lcell(RX, ry + 44, LW, 24, "重さ") + cell(RX + LW, ry + 44, 90, 24, it ? `${it.weightLb} lb` : "", { a: "middle" })
      + lcell(RX + LW + 90, ry + 44, 64, 24, "シリアル") + cell(RX + LW + 154, ry + 44, VW - 154, 24, it && it.serial ? it.serial : "", { fs: 11.5 })
      + rrow(ry + 68, 24, "カバー", [cov, b && b.cover].filter(Boolean).join("　"), { fs: 11 }) + rrow(ry + 92, 24, "表面", it && it.surface ? it.surface : "", { fs: 11.5 });
    o += rect(RX, ry, RW, 116, { fill: "none", sw: 1.6 });
    // layout
    ry = 264;
    const c3 = RW / 3;
    o += section(RX, ry, RW, "レイアウト", "デュアルアングル");
    [["ドリル角", lay ? `${Math.round(lay.drill)}°` : ""], ["PIN → PAP", lay ? F(lay.pinPap) : ""], ["VAL 角", lay ? `${Math.round(lay.val)}°` : ""]].forEach(([k, v2], n) => {
      o += lcell(RX + c3 * n, ry + 20, c3, 20, k, { fs: 10 }) + cell(RX + c3 * n, ry + 40, c3, 30, v2, { a: "middle", fs: 15 });
    });
    o += lcell(RX, ry + 70, LW, 24, "PAP 位置", { fs: 10 }) + lcell(RX + LW, ry + 70, 34, 24, "横", { fs: 10 }) + cell(RX + LW + 34, ry + 70, 107, 24, m ? F(m.papOver) : "", { a: "middle" })
      + lcell(RX + LW + 141, ry + 70, 34, 24, m && m.papUp < 0 ? "下" : "上", { fs: 10 }) + cell(RX + LW + 175, ry + 70, VW - 175, 24, m ? F(Math.abs(m.papUp)) : "", { a: "middle" });
    o += rect(RX, ry, RW, 94, { fill: "none", sw: 1.6 });
    // weights after drilling: measured, written in by hand
    ry = 368;
    const wrow = (y, k, a, b2) => lcell(RX, y, LW + 28, 24, k, { fs: 10.5 }) + rect(RX + LW + 28, y, VW - 28, 24)
      + (a ? check(RX + LW + 38, y + 16, false, a) + check(RX + LW + 38 + (a.length + 2) * 11.5, y + 16, false, b2) : "")
      + t(RX + RW - 10, y + 16, "oz", { a: "end", fs: 11 }) + ln(RX + RW - 78, y + 18, RX + RW - 28, y + 18, 0.6, L2);
    const lbrow = (y, k) => lcell(RX, y, LW + 28, 24, k, { fs: 10.5 }) + rect(RX + LW + 28, y, VW - 28, 24)
      + ln(RX + LW + 50, y + 18, RX + LW + 100, y + 18, 0.6, L2) + t(RX + LW + 104, y + 16, "lb", { fs: 11 }) + ln(RX + LW + 140, y + 18, RX + LW + 200, y + 18, 0.6, L2) + t(RX + LW + 204, y + 16, "oz", { fs: 11 });
    o += section(RX, ry, RW, "重さとバランス", "スケールで計って記入");
    o += lbrow(ry + 20, "ドリル前の重さ") + lbrow(ry + 44, "ドリル後の重さ") + wrow(ry + 68, "トップ／ボトム", "トップ", "ボトム")
      + wrow(ry + 92, "サイド", "PAP 側", "反対側") + wrow(ry + 116, "フィンガー／サム", "フィンガー", "サム");
    o += rect(RX, ry, RW, 140, { fill: "none", sw: 1.6 });
    // remarks
    ry = 518;
    o += section(RX, ry, RW, "備考") + rect(RX, ry + 20, RW, 74)
      + `<foreignObject x="${RX + 8}" y="${ry + 24}" width="${RW - 16}" height="66"><div xmlns="http://www.w3.org/1999/xhtml" style="font:11.5px/1.55 'Hiragino Sans','Yu Gothic',sans-serif;color:#000;height:66px;overflow:hidden">${esc(memo)}</div></foreignObject>`
      + (memo ? "" : [ry + 44, ry + 68].map((y) => ln(RX + 8, y, RX + RW - 8, y, 0.5, L2, "2 2")).join(""));
    o += rect(RX, ry, RW, 94, { fill: "none", sw: 1.6 });
    // seal boxes
    ry = 622;
    const sw4 = RW / 4;
    ["受付", "計測", "ドリル", "確認"].forEach((s2, n) => { o += lcell(RX + sw4 * n, ry, sw4, 18, s2, { fs: 10 }) + rect(RX + sw4 * n, ry + 18, sw4, 50); });
    o += rect(RX, ry, RW, 68, { fill: "none", sw: 1.6 });

    return `<svg class="mform" viewBox="0 0 1000 707" xmlns="http://www.w3.org/2000/svg" font-family="'Hiragino Sans','Hiragino Kaku Gothic ProN','Yu Gothic','Noto Sans JP',Meiryo,sans-serif">
      <rect width="1000" height="707" fill="#fff"/>
      ${o}
    </svg>`;
  }

  // ===================================================================== wiring
  const changeListeners = new Set();
  function renderAll() {
    renderCustomer(); renderSheetBox(); renderCatalog(); renderArsenal(); renderModelBall();
    for (const f of changeListeners) { try { f(); } catch (e) { console.error(e); } }
  }
  let syncTimer = 0;
  API.onUpdate(kind => {
    if (kind !== "model") return;
    const st = API.getState();
    // weight changed with a catalog ball loaded → that weight's catalog values
    if (ui.ballRef && ui.specWeight != null && st.weightLb !== ui.specWeight) { applyBall(store.resolveBall(ui.ballRef), st.weightLb); return; }
    clearTimeout(syncTimer);
    syncTimer = setTimeout(() => {
      const changed = syncToStore();
      const a = document.activeElement;
      if (a && (a.closest("#customerBody") || a.closest("#sheetBox") || a.closest("#arsenalBody") || a.closest("#arsenalActions") || a.closest("#catalogBox") || a.closest("#modelBall"))) return; // don't redraw under the cursor
      // the save area always shows the current state (a focused button is focused again after the redraw; a note being typed is kept)
      if (a && a.matches("input, textarea, select") && a.closest("#layoutSave")) return;
      if (changed) { renderCustomer(); renderSheetBox(); }
      renderArsenal(); renderModelBall();
      if (ui.ballRef) renderCatalog();
    }, 300);
  });
  $("#btnList").addEventListener("click", () => { selectCustomer(null); window.UIShell.go("customer"); });
  renderAll();
  if (window.LabGate) window.LabGate.onChange(() => renderAll());   // delete buttons follow the signed-in role
  if (SERVICE) window.LabSync.attach(store, () => {   // data changed on the server (sign-in, another device)
    if (ui.customerId && !store.customer(ui.customerId)) { ui.customerId = null; ui.itemId = null; }
    if (ui.itemId && !store.db.arsenal.some(a => a.id === ui.itemId)) ui.itemId = null;
    renderAll();
  });
  window.ProShop = {
    store, ui, selectCustomer, loadItem, goArsenal,
    /** Fill in the sample customer and balls (the home page's "見本のデータで試す"). */
    demo: () => addDemo(),
    exportData, importData,
    /** The customer and arsenal ball open now (for the other workspaces of the lab app). */
    current: () => ({ customer: customer(), item: item() }),
    /** Called after every re-render (customer, measure or ball changed). Returns an unsubscribe function. */
    onChange(f) { changeListeners.add(f); return () => changeListeners.delete(f); }
  };
})();
