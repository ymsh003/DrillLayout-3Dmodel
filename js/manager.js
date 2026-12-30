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
  const store = S.createStore(null, { guard: p => (window.LabGate ? window.LabGate.assert(p) : true) });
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
      <details class="more" id="dCustMore"><summary>会員番号・連絡先・メモ</summary>
        ${txt("code", "会員番号", c.code)}
        ${txt("phone", "電話", c.phone, { type: "tel" })}
        ${txt("email", "メール", c.email, { type: "email" })}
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
    ui.customerId = id; ui.measureId = null; ui.itemId = null; ui.adding = false;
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
  function arsenalTable(items) {
    return `<div class="arcards">${items.map(a => {
      const b = itemBall(a), sp = S.ballSpec(b, a.weightLb), c = store.customer(a.customerId), m = store.measure(c, a.measureId);
      const miss = [a.layoutKnown === false ? "レイアウト不明" : "", a.status === "owned" && !a.drilledAt ? "ドリル日なし" : "", a.status === "owned" && !a.surface ? "現在の表面なし" : ""].filter(Boolean);
      const when = a.status === "owned" ? (a.drilledAt ? `ドリル ${esc(a.drilledAt)}` : "") : a.status === "planned" ? "まだ穴をあけていません" : (a.drilledAt ? `ドリル ${esc(a.drilledAt)}` : "");
      return `<button type="button" class="arcard st-${a.status}${a.id === ui.itemId ? " cur" : ""}" data-iid="${a.id}" aria-pressed="${a.id === ui.itemId}">
        <span class="ac-name"><span class="ac-st">${esc(LABEL.status[a.status] || "")}</span>${esc(ballName(b))} <i>${a.weightLb} lb</i></span>
        ${when || a.surface ? `<span class="ac-meta">${[when, a.surface ? `表面 ${esc(a.surface)}` : ""].filter(Boolean).join("・")}</span>` : ""}
        <span class="ac-row"><em>カバー</em>${coverLine(b, { surface: a.surface })}</span>
        <span class="ac-row"><em>コア</em>${b ? LABEL.core[b.coreType] : "—"}${b && b.core ? "・" + esc(b.core) : ""}${sp ? `　RG ${sp.rgLow.toFixed(3)} / Diff ${sp.diff.toFixed(3)}` : ""}</span>
        <span class="ac-row"><em>レイアウト</em>${a.layoutKnown === false ? "不明" : esc(layoutText(a))}　<small>シート ${esc(m ? m.date : "—")}</small></span>
        ${miss.length ? `<span class="ac-miss">未記録：${miss.join("・")}</span>` : ""}
      </button>`;
    }).join("")}</div>`;
  }
  /** "ソリッド 2・パール 1" over the owned + planned balls. */
  function coverMix(items) {
    const n = {};
    for (const a of items) { const t = coverTypeOf(itemBall(a)); n[t] = (n[t] || 0) + 1; }
    return Object.entries(n).map(([t, k]) => `${(COVER[t] || t).replace(/（.*）/, "")} ${k}`).join("・");
  }
  function drawArsenal(box) {
    const c = customer();
    const act = $("#arsenalActions");
    if (!c) {
      $("#ballEditor").hidden = false;
      $("#hintArsenal").textContent = "";
      box.innerHTML = `<div class="btnrow"><button class="btn" type="button" data-go="customer">お客様を選ぶ</button></div>`;
      act.innerHTML = "";
      return;
    }
    const owned = store.arsenalOf(c.id, "owned"), planned = store.arsenalOf(c.id, "planned"), retired = store.arsenalOf(c.id, "retired");
    const it = item(), m = sheet();
    $("#hintArsenal").textContent = "";   // the counts are in the group headings
    const st = API.getState();
    const itB = it ? itemBall(it) : null;
    const dirty = it ? Object.entries(S.itemFieldsFromDesigner(st)).some(([k, v]) => !near(v, it[k])) : false;
    const curBall = store.resolveBall(ui.ballRef);
    // the ball form only while adding a ball or editing one; otherwise the list stays short
    const editing = !!it || ui.adding || !(owned.length + planned.length + retired.length);
    $("#ballEditor").hidden = !editing;
    box.innerHTML = `
      ${owned.length ? `<h3 class="sub" aria-level="2">所持 <small>${owned.length} 個</small></h3>${arsenalTable(owned)}` : ""}
      ${planned.length ? `<h3 class="sub" aria-level="2">これから開ける <small>${planned.length} 個</small></h3>${arsenalTable(planned)}` : ""}
      ${retired.length ? `<details class="more" id="dArRetired"><summary>引退（${retired.length}）</summary>${arsenalTable(retired)}</details>` : ""}
      ${!(owned.length + planned.length + retired.length) ? `<p class="note">まだボールがありません</p>` : ""}
      <div class="btnrow">${editing ? "" : `<button class="btn primary" id="arNew" type="button">＋ ボールを追加</button>`}${editing && (owned.length + planned.length + retired.length) ? `<button class="btn" id="arClose" type="button">${it ? "閉じる" : "やめる"}</button>` : ""}</div>`;
    // RG・Diff and marks only once a ball is chosen
    document.querySelectorAll("#ballEditor .after-pick").forEach(f => { f.hidden = !(it || curBall); });
    // a ball already in the arsenal is not searched for again: its catalog values are on its card above
    $("#catalogBox").hidden = !!it;
    const makerVals = !!(it && itB && itB.source === "maker" && S.ballSpec(itB, it.weightLb));
    if (it && makerVals) $("#cardRgDiff").hidden = true;
    $("#ballEditor").querySelector("#cardBall legend").textContent = it ? "重さ" : "追加するボール";
    act.innerHTML = it ? `
        <fieldset class="ar-rec"><legend>${esc(ballName(itB))}</legend><div id="arInfo">
          <div class="ar-st" role="group" aria-label="このボールの状態">${Object.entries(LABEL.status).map(([v, l]) => `<button type="button" class="chip" data-st="${v}" aria-pressed="${it.status === v}">${esc(l)}</button>`).join("")}</div>
          <p class="note small">${it.status === "planned" ? "穴をあけたら「所持」を押すと、今日の日付がドリル日に入ります。" : it.status === "retired" ? "引退のボールは一覧の下にたたんで表示し、軌道予測の候補から外します。" : "使っているボールです。"}</p>
          <h4 class="ar-h" aria-level="3">管理</h4>
          <div class="ar-grid">${txt("drilledAt", "ドリル日", it.drilledAt, { type: "date" })}${txt("acquiredAt", "購入日", it.acquiredAt, { type: "date" })}
          ${txt("surface", "現在の表面", it.surface, { ph: "例：2000 Grit" })}${txt("serial", "シリアル", it.serial)}</div>
          <h4 class="ar-h" aria-level="3">ドリルの記録</h4>
          <div class="ar-grid">${txt("measureId", "使ったメジャーシート", it.measureId || "", { opts: store.sheets(c).map(x => [x.id, sheetLabel(x)]) })}
          ${txt("layoutKnown", "レイアウト", it.layoutKnown === false ? "no" : "yes", { opts: [["yes", "記録あり"], ["no", "不明"]] })}
          ${it.ballKey && CAT.get(it.ballKey) ? "" : `${txt("b_coverType", "カバーの種類", coverTypeOf(itB), { opts: Object.entries(COVER) })}${txt("b_cover", "カバー名", (itB && itB.cover) || "")}`}</div>
          ${txt("notes", "メモ", it.notes, { area: true })}
        </div>
        <div class="btnrow">${dirty ? `<button class="btn primary" id="arSave" type="button">レイアウトの変更を保存</button>` : ""}
          <button class="btn" id="arSheet" type="button">メジャーシート印刷</button><button class="btn bad" id="arDel" type="button">削除</button></div></fieldset>`
      : `<div class="btnrow">
        <button class="btn primary" id="arAddPlan" type="button"${curBall ? "" : " disabled"}>＋ これから開けるボールに追加</button>
        <button class="btn" id="arAddOwn" type="button"${curBall ? "" : " disabled"}>＋ 所持ボールに追加</button></div>`;
    // the open ball's status and record come first, its weight and marks after
    { const ed = $("#ballEditor"); if (it) ed.prepend(act); else ed.append(act); }
    box.querySelectorAll("[data-iid]").forEach(tr => tr.addEventListener("click", () => {
      if (tr.dataset.iid === ui.itemId) { ui.itemId = null; ui.adding = false; ui.ballRef = null; resetBall(); renderAll(); return; }
      loadItem(tr.dataset.iid);
      const rec = $("#arsenalActions"); if (rec && window.matchMedia("(max-width: 1100px)").matches) rec.scrollIntoView({ block: "start", behavior: "smooth" });
    }));
    const cl = $("#arClose"); if (cl) cl.addEventListener("click", () => { ui.itemId = null; ui.adding = false; renderArsenal(); renderModelBall(); });
    const nb = $("#arNew"); if (nb) nb.addEventListener("click", () => { ui.adding = true; ui.itemId = null; ui.ballRef = null; ui.catBrand = ""; ui.catQ = ""; resetBall(); renderAll(); $("#ballEditor").scrollIntoView({ behavior: "smooth", block: "start" }); });
    if (!it) {
      const add = status => {
        if (!curBall) return;
        const s2 = API.getState();
        let ref = ui.ballRef;
        if (ref.ball && !CAT.get(ref.ballKey)) // USBC-only model: keep the box values entered here with the item
          ref = { ...ref, ball: { ...ref.ball, coreType: s2.coreType, specsByWeight: { [s2.weightLb]: { rgLow: s2.rgLow, diff: s2.diff, intDiff: s2.coreType === "asymmetric" ? s2.intDiff : 0 } } } };
        const n = store.addItem(c.id, ref, { ...S.itemFieldsFromDesigner(s2), status, measureId: m ? m.id : null, drilledAt: status === "owned" ? S.today() : "" });
        ui.itemId = n.id; ui.adding = false; renderArsenal(); renderModelBall(); toast(`${ballName(curBall)} を追加しました`);
      };
      $("#arAddPlan").addEventListener("click", () => add("planned"));
      $("#arAddOwn").addEventListener("click", () => add("owned"));
      return;
    }
    const sv = $("#arSave"); if (sv) sv.addEventListener("click", () => {
      store.updateItem(it.id, S.itemFieldsFromDesigner(API.getState()));
      renderArsenal(); toast("保存しました");
    });
    act.querySelectorAll("[data-st]").forEach(b => b.addEventListener("click", () => {
      const v = b.dataset.st; if (v === it.status) return;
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
    $("#arDel").addEventListener("click", e => armed(e.currentTarget, "deli", "もう一度押すと削除", () => { store.removeItem(it.id); ui.itemId = null; ui.ballRef = null; resetBall(); renderAll(); }));
  }
  // Ball shown in the model: the standard ball unless one of the customer's arsenal balls is picked.
  const BALL_RESET_KEYS = ["coreType", "rgLow", "diff", "intDiff", "pinToCg", "cgAngle", "cgInput", "pinToMb", "topWeight", "pinErr", "pinErrDir", "psaErr", "psaErrDir"];
  function resetBall() {
    API.setCoreShape(null); API.setLocked([]); ui.specWeight = null;
    API.apply(Object.fromEntries(BALL_RESET_KEYS.map(k => [k, API.DEFAULTS[k]])));
  }
  function renderModelBall() {
    const box = $("#modelBall"); if (!box) return;
    const c = customer();
    const items = c ? store.arsenalOf(c.id).filter(a => a.status !== "retired") : [];
    const cur = item();
    box.innerHTML = `<div class="ctl"><label class="frow" for="selModelBall"><span class="n">表示するボール</span><select class="fsel" id="selModelBall">
      <option value="">${items.length ? "見本のボール" : "見本のボール（ボール未登録）"}</option>
      ${items.map(a => `<option value="${a.id}"${cur && cur.id === a.id ? " selected" : ""}>${esc(ballName(itemBall(a)))} ${a.weightLb} lb</option>`).join("")}
      ${!cur && ui.ballRef ? `<option value="__cur" selected>${esc(ballName(store.resolveBall(ui.ballRef)))}（追加前）</option>` : ""}
    </select></label></div>
      ${cur && Object.entries(S.itemFieldsFromDesigner(API.getState())).some(([k, v]) => !near(v, cur[k]))
        ? `<div class="btnrow"><button class="btn primary" id="modelSave" type="button">このレイアウトを保存</button></div>` : ""}`;
    const ms = $("#modelSave"); if (ms) ms.addEventListener("click", () => { store.updateItem(cur.id, S.itemFieldsFromDesigner(API.getState())); renderArsenal(); renderModelBall(); toast("保存しました"); });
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

  // ===================================================================== the paper measure sheet
  // The shop's paper form (landscape A4) drawn on the same 1024 × 630 grid as the original, values in blue ink.
  const NAME_JA = { middle: "中指", ring: "薬指" };
  const FORM_GRIP = { conventional: "Conventional", semi: "Semi Finger", fingertip: "Finger" };
  function measureFormSvg(c, m, it) {
    const INK = "#1747a6", K = "#000";
    const t = (x, y, s, o = {}) => `<text x="${x}" y="${y}" font-size="${o.fs || 12}"${o.a ? ` text-anchor="${o.a}"` : ""}${o.b ? ' font-weight="700"' : ""} fill="${o.ink ? INK : K}">${esc(s)}</text>`;
    const v = (x, y, s, o = {}) => (s === "" || s == null ? "" : t(x, y, s, { ...o, ink: true, fs: o.fs || 13 }));
    const ln = (x1, y1, x2, y2, w = 1) => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${K}" stroke-width="${w}"/>`;
    const rc = (x, y, w, h, sw = 1) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="#fff" stroke="${K}" stroke-width="${sw}"/>`;
    const radio = (x, y, on) => `<circle cx="${x}" cy="${y}" r="5" fill="${on ? INK : "#fff"}" stroke="${K}" stroke-width="1"/>`;
    const opt = (x, y, label, on, fs = 11) => radio(x, y - 4, on) + t(x + 10, y, label, { fs });
    const legendBox = (x, y, w, h, label) => rc(x, y, w, h) + `<rect x="${x + 10}" y="${y - 7}" width="${label.length * 6.2 + 8}" height="12" fill="#fff"/>` + t(x + 14, y + 3, label, { fs: 11 });
    const arrowHead = (x1, y1, x2, y2) => { const a = Math.atan2(y2 - y1, x2 - x1), L = 8, s = 0.45; return `<path d="M${x2},${y2}L${x2 - L * Math.cos(a - s)},${y2 - L * Math.sin(a - s)}L${x2 - L * Math.cos(a + s)},${y2 - L * Math.sin(a + s)}Z" fill="${K}"/>`; };
    const arrow = (x1, y1, x2, y2, both) => ln(x1, y1, x2, y2, 2) + arrowHead(x1, y1, x2, y2) + (both ? arrowHead(x2, y2, x1, y1) : "");
    const brk = (cx, cy, w = 34, h = 24) => `<path d="M${cx - w / 2 + 5},${cy - h / 2}Q${cx - w / 2},${cy - h / 2} ${cx - w / 2},${cy}Q${cx - w / 2},${cy + h / 2} ${cx - w / 2 + 5},${cy + h / 2}M${cx + w / 2 - 5},${cy - h / 2}Q${cx + w / 2},${cy - h / 2} ${cx + w / 2},${cy}Q${cx + w / 2},${cy + h / 2} ${cx + w / 2 - 5},${cy + h / 2}" fill="none" stroke="${K}" stroke-width="1.2"/>` + ln(cx - 9, cy, cx + 9, cy, 1.2);
    const F = x => (x == null || !Number.isFinite(+x) ? "" : f64(+x).replace(/″$/, ""));
    const left = c.handedness === "left", hand = left ? -1 : 1, thumbHole = MS.hasThumbHole(c) && MS.hasThumbHole({ ...c, ...m });
    // pitch: forward = toward the palm (fingers: down on the sheet, thumb: up), + lateral = toward the handed side
    const pitchBoxes = (h) => {
      const f = +m[h + "PitchFwd"] || 0, l = +m[h + "PitchLat"] || 0, o = {};
      if (f) o[(h === "thumb") === (f > 0) ? "up" : "down"] = F(Math.abs(f)); else o.up = "0";
      if (l) o[(l > 0) === (hand > 0) ? "right" : "left"] = F(Math.abs(l)); else o.right = "0";
      return o;
    };
    const cross = (cx, cy, h) => {
      const pb = m ? pitchBoxes(h) : {};
      const box = (x, y, val) => brk(x, y) + (val ? `<rect x="${x - 12}" y="${y - 9}" width="24" height="16" fill="#fff"/>` + v(x, y + 5, val, { a: "middle", fs: 12 }) : "");
      return box(cx, cy - 50, pb.up) + box(cx - 38, cy, pb.left) + box(cx + 38, cy, pb.right) + box(cx, cy + 48, pb.down)
        + arrow(cx, cy, cx, cy - 22) + arrow(cx, cy, cx, cy + 22) + arrow(cx, cy, cx - 20, cy) + arrow(cx, cy, cx + 20, cy);
    };
    const depth = (x, y, bx, val) => t(x, y, "Depth", { fs: 12 }) + `<path d="M${bx + 6},${y - 15}Q${bx},${y - 15} ${bx},${y - 3}Q${bx},${y + 10} ${bx + 6},${y + 10}M${bx + 40},${y - 15}Q${bx + 46},${y - 15} ${bx + 46},${y - 3}Q${bx + 46},${y + 10} ${bx + 40},${y + 10}" fill="none" stroke="${K}" stroke-width="1.2"/>`
      + (val ? v(bx + 23, y + 1, val, { a: "middle" }) : ln(bx + 14, y - 3, bx + 32, y - 3, 1.2));
    const hole = (cx, cy, r, h) => {
      if (!m || (h === "thumb" && !thumbHole)) return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="#fff" stroke="${K}" stroke-width="2"/>` + ln(cx - 22, cy, cx + 22, cy, 1.5);
      const z = MS.holeSizing(m, h);
      const big = h === "thumb" ? F(z.innerDia) : F(z.drillDia), sub = h === "thumb" ? "" : MS.isBare(z.type) ? "" : `${z.label} ${F(z.innerDia)}`;
      return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="#fff" stroke="${K}" stroke-width="2"/>` + v(cx, cy + 6, big, { a: "middle", fs: 17, b: true })
        + (sub ? v(cx, cy + 24, sub, { a: "middle", fs: 10 }) : "") + v(cx, cy - 18, h === "thumb" ? "" : NAME_JA[h], { a: "middle", fs: 10 });
    };
    // the item's ball, weights and balance (only on a ball's sheet)
    let ev = null, b = null;
    if (it) { b = store.resolveBall(it); try { ev = E.core(itemState(it)); } catch (e) { console.error(e); } }
    const lbsOz = (oz) => (oz == null ? ["", ""] : [String(Math.floor(oz / 16 + 1e-9)), (oz - 16 * Math.floor(oz / 16 + 1e-9)).toFixed(1)]);
    const [bLb, bOz] = ev ? lbsOz(ev.drill.massBefore) : ["", ""], [aLb, aOz] = ev ? lbsOz(ev.drill.massAfter) : ["", ""];
    const sw = ev ? ev.drill.staticWeights : null;
    const bal = (y, a, bLabel, val, aLabel) => rc(540, y, 140, 22) + opt(550, y + 15, aLabel, val != null && val >= 0.005) + opt(612, y + 15, bLabel, val != null && val <= -0.005)
      + ln(680, y + 21, 720, y + 21) + (val != null ? v(700, y + 17, Math.abs(val).toFixed(2), { a: "middle", fs: 12 }) : "") + t(725, y + 15, "OZ", { fs: 12 });
    const midL = left ? "ring" : "middle", midR = left ? "middle" : "ring";
    const ringSpan = m ? m.middleSpan + m.ringSpanOffset : null;
    const spanL = m && thumbHole ? F(midL === "middle" ? m.middleSpan : ringSpan) : "", spanR = m && thumbHole ? F(midR === "middle" ? m.middleSpan : ringSpan) : "";
    const solid = m && thumbHole ? (m.thumbSolid === "no" ? "none" : Math.abs(m.thumbSolidOuter - 1.25) < 1e-6 ? "125" : Math.abs(m.thumbSolidOuter - 1.125) < 1e-6 ? "1125" : "other") : "";
    const grip = m && FORM_GRIP[m.gripStyle];
    const extra = [];
    if (m) for (const [h, n] of [["thumb", "サム"], ["middle", "中指"], ["ring", "薬指"]]) { const z = MS.holeSizing(m, h); if (z.dd) extra.push(`${n} ダブルドリル ${z.dd.bits.map((x, i) => `${f64(x.dia)}×${f64(x.to)}${i ? "" : "（底まで）"}`).join(" / ")}`); }
    if (m && thumbHole && m.thumbOval === "yes") extra.push(`サム オーバル ${m.thumbOvalMm} mm・${m.thumbOvalAngle}°`);
    if (m && m.pinky === "yes") extra.push(`小指 スパン ${f64(m.pinkySpan)}・径 ${f64(m.pinkyBareDia)}・深さ ${f64(m.pinkyDepth)}`);
    const memo = [...extra, m && m.notes, it && it.notes].filter(Boolean).join("　/　");
    const date = (it && it.drilledAt) || (m && m.date) || S.today();
    const lay = it && it.layoutKnown !== false ? it : null;

    return `<svg class="mform" viewBox="0 0 1024 630" xmlns="http://www.w3.org/2000/svg" font-family="Arial, Helvetica, 'Hiragino Sans', 'Yu Gothic', sans-serif">
      <rect x="0" y="0" width="1024" height="630" fill="#fff"/>
      ${rc(4, 4, 1016, 622, 3)}
      ${ln(4, 38, 1020, 38)}${ln(4, 72, 1020, 72, 1.5)}${ln(305, 4, 305, 72)}${ln(762, 4, 762, 72)}
      ${t(8, 25, "Name", { fs: 14 })}${t(310, 25, "Address", { fs: 14 })}${t(770, 25, "TEL", { fs: 14 })}${t(8, 61, "Initial", { fs: 14 })}${t(764, 61, "DATE", { fs: 14 })}
      ${v(60, 27, `${nameOf(c)} 様`, { fs: 15 })}${v(808, 27, c.phone || "")}${v(812, 61, date)}${v(380, 61, c.code ? `会員番号 ${c.code}` : "", { fs: 12 })}
      ${ln(520, 72, 520, 626, 1.5)}
      ${ln(4, 530, 520, 530)}${ln(255, 530, 255, 578)}${ln(4, 578, 520, 578)}
      ${legendBox(200, 88, 128, 34, "Dominant  Hand")}
      ${opt(218, 113, "Left", left)}${opt(276, 113, "Right", !left)}
      ${cross(66, 187, midL)}${depth(24, 290, 75, m ? F(m[midL + "Depth"]) : "")}
      ${cross(459, 187, midR)}${depth(415, 290, 466, m ? F(m[midR + "Depth"]) : "")}
      ${hole(180, 235, 50, midL)}${hole(345, 235, 50, midR)}
      ${arrow(234, 235, 291, 235, true)}
      <path d="M216,190L232,170L292,170L308,190" fill="none" stroke="${K}" stroke-width="1.2"/>
      ${m ? v(262, 165, F(m.bridge), { a: "middle", fs: 12 }) : ""}
      ${arrow(198, 312, 188, 284)}${arrow(306, 312, 318, 282)}
      ${ln(192, 334, 230, 334, 1.2)}${ln(305, 334, 343, 334, 1.2)}
      ${v(211, 329, spanL, { a: "middle" })}${v(324, 329, spanR, { a: "middle" })}
      ${arrow(220, 350, 230, 390)}${arrow(292, 350, 280, 390)}
      ${cross(104, 407, "thumb")}${depth(62, 511, 108, m && thumbHole ? F(m.thumbDepth) : "")}
      ${hole(255, 440, 60, "thumb")}
      ${legendBox(384, 404, 118, 98, "Thumb Solid")}
      ${opt(398, 430, "1 1/4 Solid", solid === "125")}${opt(398, 451, "1 1/8 Solid", solid === "1125")}${opt(398, 472, "", solid === "other")}${solid === "other" ? v(412, 472, `${F(m.thumbSolidOuter)} Solid`, { fs: 11 }) : ""}${opt(398, 493, "なし", solid === "none")}
      ${t(10, 549, "Pin—", { fs: 13 })}${t(24, 570, "PAP", { fs: 13 })}${t(72, 559, "0", { fs: 18 })}${ln(92, 560, 130, 560, 1.2)}${t(134, 572, "in", { fs: 13 })}
      ${t(158, 560, "(", { fs: 22 })}${t(208, 545, "°", { fs: 14 })}${t(220, 560, ")", { fs: 22 })}${t(246, 545, "0", { fs: 10 })}
      ${lay ? v(111, 556, F(lay.pinPap), { a: "middle" }) + v(190, 556, `${Math.round(lay.drill)}×${Math.round(lay.val)}`, { a: "middle", fs: 11 }) + t(190, 574, "ドリル角×VAL", { a: "middle", fs: 7 }) : ""}
      ${t(262, 560, "PAP", { fs: 15 })}${ln(330, 560, 370, 560, 1.2)}${t(377, 560, "×", { fs: 14 })}${ln(418, 560, 455, 560, 1.2)}
      ${m ? v(350, 556, F(m.papOver), { a: "middle" }) + v(436, 556, F(Math.abs(m.papUp)), { a: "middle" }) : ""}
      ${rc(458, 532, 60, 44)}${opt(468, 551, "upper", m && m.papUp >= 0, 10)}${opt(468, 571, "lower", m && m.papUp < 0, 10)}
      ${t(10, 600, "Memo", { fs: 13 })}
      <foreignObject x="60" y="584" width="455" height="40"><div xmlns="http://www.w3.org/1999/xhtml" style="font:10px/1.35 'Hiragino Sans','Yu Gothic',sans-serif;color:${INK};overflow:hidden;height:40px">${esc(memo)}</div></foreignObject>
      ${ln(803, 72, 803, 138)}${ln(803, 104, 1020, 104)}${ln(520, 138, 1020, 138)}
      ${t(530, 91, "Ball Name", { fs: 13 })}${t(807, 89, "Ball No.", { fs: 12 })}${t(807, 121, "Hardness", { fs: 12 })}
      ${b ? v(534, 123, ballName(b), { fs: 15, b: true }) : ""}${it ? v(870, 89, it.serial || "", { fs: 12 }) : ""}${b ? v(875, 121, b.hardness || "", { fs: 12 }) : ""}
      ${it ? v(790, 123, `${it.weightLb} lb`, { a: "end", fs: 12 }) : ""}
      ${legendBox(540, 155, 180, 155, "Grip")}
      ${["Conventional", "Modified Conventional", "Semi", "Semi Finger", "Finger", "Full Finger Tip", ""].map((g, i) => opt(554, 181 + i * 19.4, g, g && g === grip)).join("")}
      ${legendBox(782, 155, 115, 105, "Rolling Type")}
      ${opt(797, 182, "Full Roller", false)}${opt(797, 205, "Semi  Roller", false)}${opt(797, 228, "Spinner", false)}${opt(797, 249, "", false)}
      ${rc(790, 289, 12, 12)}${t(808, 300, "Center  Focus", { fs: 11 })}
      ${t(807, 327, "Finger", { fs: 13 })}${ln(863, 330, 940, 330)}${t(918, 328, "in", { fs: 11 })}
      ${t(807, 352, "Thumb", { fs: 13 })}${ln(863, 355, 940, 355)}${t(918, 353, "in", { fs: 11 })}
      <rect x="545" y="341" width="10" height="10" fill="${K}"/>${t(564, 351, "Ball Weight", { fs: 13 })}
      ${t(565, 379, "Befor", { fs: 13 })}${ln(600, 382, 640, 382)}${t(650, 379, "LBS", { fs: 12 })}${ln(690, 382, 720, 382)}${t(725, 379, "OZ", { fs: 12 })}
      ${t(565, 403, "After", { fs: 13 })}${ln(600, 406, 640, 406)}${t(650, 403, "LBS", { fs: 12 })}${ln(690, 406, 720, 406)}${t(725, 403, "OZ", { fs: 12 })}
      ${v(620, 378, bLb, { a: "middle" })}${v(705, 378, bOz, { a: "middle", fs: 12 })}${v(620, 402, aLb, { a: "middle" })}${v(705, 402, aOz, { a: "middle", fs: 12 })}
      <rect x="545" y="414" width="10" height="10" fill="${K}"/>${t(564, 424, "Ball Balance", { fs: 13 })}
      ${bal(432, "", "Thumb", sw ? sw.finger : null, "Finger")}${bal(458, "", "N. Side", sw ? sw.side : null, "P. Side")}${bal(484, "", "Bottom", sw ? sw.top : null, "Top")}
      ${rc(760, 382, 244, 124, 2.5)}${[407, 432, 456, 481].map(y => ln(760, y, 1004, y, 1.5)).join("")}${ln(893, 382, 893, 506, 1.5)}
      ${["Measuring Fee", "Drilling Fee", "Ball Price", "Plugging Fee", "Total Fee"].map((s, i) => t(827, 400 + i * 24.7, s, { a: "middle", fs: 14 }) + t(900, 401 + i * 24.7, "¥", { fs: 13 })).join("")}
      <rect x="568" y="538" width="12" height="12" fill="${K}"/>${t(590, 551, "Measured by", { fs: 16 })}${ln(722, 556, 895, 556)}
      <rect x="568" y="586" width="12" height="12" fill="${K}"/>${t(590, 599, "Drilled by", { fs: 16 })}${ln(722, 604, 895, 604)}
    </svg>`;
  }
  const FORM_CSS = `@page{size:A4 landscape;margin:6mm}.mform{display:block;width:100%;height:auto;max-height:190mm}`;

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
      if (changed) { renderCustomer(); renderSheetBox(); }
      renderArsenal(); renderModelBall();
      if (ui.ballRef) renderCatalog();
    }, 300);
  });
  $("#btnList").addEventListener("click", () => { selectCustomer(null); window.UIShell.go("customer"); });
  renderAll();
  if (window.LabGate) window.LabGate.onChange(() => renderAll());   // delete buttons follow the signed-in role
  window.ProShop = {
    store, ui, selectCustomer, loadItem,
    /** Fill in the sample customer and balls (the home page's "見本のデータで試す"). */
    demo: () => addDemo(),
    exportData, importData,
    /** The customer and arsenal ball open now (for the other workspaces of the lab app). */
    current: () => ({ customer: customer(), item: item() }),
    /** Called after every re-render (customer, measure or ball changed). Returns an unsubscribe function. */
    onChange(f) { changeListeners.add(f); return () => changeListeners.delete(f); }
  };
})();
