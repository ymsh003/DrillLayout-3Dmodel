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

  // ===================================================================== the measure sheet (printed)
  // One landscape A4 page with only what drilling needs: who and which hand, the holes (where, how big, how deep, pitched
  // which way) on a drawing in the usual orientation (fingers at the top, thumb below, as the driller sees the ball),
  // the spans and bridge, the layout, the ball and its weights after drilling, a memo and two signatures.
  const NAME_JA = { middle: "中指", ring: "薬指", thumb: "サム" };
  function measureFormSvg(c, m, it) {
    const K = "#000", G = "#5b6470", LINE = "#9aa3ad";
    const t = (x, y, s, o = {}) => (s === "" || s == null ? "" : `<text x="${x}" y="${y}" font-size="${o.fs || 13}"${o.a ? ` text-anchor="${o.a}"` : ""}${o.b ? ' font-weight="700"' : ""} fill="${o.c || K}">${esc(String(s))}</text>`);
    const lab = (x, y, s, o = {}) => t(x, y, s, { fs: 11, c: G, ...o });
    const ln = (x1, y1, x2, y2, w = 1, col = K, dash) => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${col}" stroke-width="${w}"${dash ? ` stroke-dasharray="${dash}"` : ""}/>`;
    const blank = (x, y, w) => ln(x, y + 3, x + w, y + 3, 0.8, LINE);
    const F = (x) => (x == null || !Number.isFinite(+x) ? "" : f64(+x));
    const left = c.handedness === "left", thumbHole = !!m && MS.hasThumbHole(c) && MS.hasThumbHole({ ...c, ...m });
    const hand = left ? -1 : 1;
    // pitch in words: forward = toward the palm; lateral as seen on this drawing
    const pitch = (h) => {
      if (!m) return ["", ""];
      const f = +m[h + "PitchFwd"] || 0, l = +m[h + "PitchLat"] || 0;
      return [f ? `${f > 0 ? "フォワード" : "リバース"} ${F(Math.abs(f))}` : "0", l ? `${(l > 0) === (hand > 0) ? "右" : "左"} ${F(Math.abs(l))}` : "0"];
    };
    // one hole on the drawing: circle with its size
    const hole = (cx, cy, r, h) => {
      const none = !m || (h === "thumb" && !thumbHole);
      let svg = `<circle cx="${cx}" cy="${cy}" r="${r}" fill="#fff" stroke="${K}" stroke-width="2"${none && m ? ' stroke-dasharray="6 5"' : ""}/>`
        + t(cx, cy - r * 0.36, NAME_JA[h], { a: "middle", fs: 12, c: G });
      if (none) return svg + (m ? t(cx, cy + 8, "穴なし", { a: "middle", fs: 12, c: G }) : "");
      return svg + t(cx, cy + 9, F(MS.holeSizing(m, h).drillDia), { a: "middle", fs: 19, b: true }) + t(cx, cy + 26, "穴径", { a: "middle", fs: 10, c: G });
    };
    // drawing: fingers on top (a right-hander's middle finger on the left), thumb below
    const midL = left ? "ring" : "middle", midR = left ? "middle" : "ring";
    const FL = [190, 196], FR = [360, 196], TH = [275, 346], RF = 40, RT = 48;
    const ringSpan = m ? m.middleSpan + m.ringSpanOffset : null;
    const span = (P1, val, side) => {
      const dx = P1[0] - TH[0], dy = P1[1] - TH[1], L = Math.hypot(dx, dy), ux = dx / L, uy = dy / L;
      const a = [TH[0] + ux * (RT + 4), TH[1] + uy * (RT + 4)], b = [P1[0] - ux * (RF + 4), P1[1] - uy * (RF + 4)];
      const mx = (a[0] + b[0]) / 2 + side * 62, my = (a[1] + b[1]) / 2;
      return ln(a[0], a[1], b[0], b[1], 1.2, G, "5 4") + `<rect x="${mx - 38}" y="${my - 20}" width="76" height="34" rx="5" fill="#fff" stroke="${LINE}"/>`
        + t(mx, my - 6, "スパン", { a: "middle", fs: 10, c: G }) + t(mx, my + 10, val, { a: "middle", fs: 14, b: true });
    };
    const spanOf = (h) => (h === "middle" ? m.middleSpan : ringSpan);
    let draw = hole(FL[0], FL[1], RF, midL) + hole(FR[0], FR[1], RF, midR) + hole(TH[0], TH[1], RT, "thumb");
    if (m && thumbHole) draw += span(FL, F(spanOf(midL)), -1) + span(FR, F(spanOf(midR)), 1);
    if (m) draw += ln(FL[0] + RF, FL[1] - 54, FR[0] - RF, FR[1] - 54, 1.2, G) + ln(FL[0] + RF, FL[1] - 60, FL[0] + RF, FL[1] - 48, 1.2, G) + ln(FR[0] - RF, FR[1] - 60, FR[0] - RF, FR[1] - 48, 1.2, G)
      + t(275, FL[1] - 62, `ブリッジ ${F(m.bridge)}`, { a: "middle", fs: 13, b: true });
    // the holes in a table under the drawing (columns in the drawing's order)
    const cols = [midL, midR, "thumb"], TX = [150, 290, 430], TW = 140, TY = 420, RH = 25;
    const cell = (h, key) => {
      if (!m || (h === "thumb" && !thumbHole)) return h === "thumb" && m ? (key === "dia" ? "穴なし" : "") : "";
      const z = MS.holeSizing(m, h), [pf, pl] = pitch(h), insert = !MS.isBare(z.type) && z.innerDia < z.drillDia;
      return { dia: F(z.drillDia), grip: insert ? `${h === "thumb" ? "ソリッド" : z.label}・内径 ${F(z.innerDia)}` : "素掘り", depth: F(z.depth), pf, pl,
        oval: z.oval ? `${m.thumbOvalMm} mm・${m.thumbOvalAngle}°` : "", dd: z.dd ? z.dd.bits.map((x) => `${F(x.dia)}×${F(x.to)}`).join(" / ") : "" }[key];
    };
    const ROWS = [["dia", "穴径"], ["grip", "グリップ"], ["depth", "深さ"], ["pf", "ピッチ 前後"], ["pl", "ピッチ 左右"]];
    if (m && cols.some((h) => cell(h, "oval"))) ROWS.push(["oval", "オーバル"]);
    if (m && cols.some((h) => cell(h, "dd"))) ROWS.push(["dd", "ダブルドリル"]);
    let table = `<rect x="20" y="${TY}" width="550" height="${RH * (ROWS.length + 1)}" fill="none" stroke="${LINE}"/>`
      + `<rect x="20" y="${TY}" width="550" height="${RH}" fill="#eef1f4"/>`
      + cols.map((h, k) => t(TX[k] + TW / 2, TY + 17, NAME_JA[h], { a: "middle", fs: 12, b: true })).join("");
    ROWS.forEach(([key, label], r) => {
      const y = TY + RH * (r + 1);
      table += ln(20, y, 570, y, 0.8, LINE) + lab(30, y + 17, label, { fs: 12 })
        + cols.map((h, k) => { const v2 = cell(h, key); return v2 ? t(TX[k] + TW / 2, y + 17, v2, { a: "middle", fs: key === "dd" || key === "grip" ? 11.5 : 13.5, b: true }) : (m ? "" : blank(TX[k] + 20, y + 16, TW - 40)); }).join("");
    });
    table += TX.map((x) => ln(x, TY, x, TY + RH * (ROWS.length + 1), 0.8, LINE)).join("");
    draw += table;
    // ball, layout and weights (only on a ball's sheet; otherwise lines to write on)
    let ev = null, b = null;
    if (it) { b = store.resolveBall(it); try { ev = E.core(itemState(it)); } catch (e) { console.error(e); } }
    const lbOz = (oz) => (oz == null ? "" : `${Math.floor(oz / 16 + 1e-9)} lb ${(oz - 16 * Math.floor(oz / 16 + 1e-9)).toFixed(1)} oz`);
    const sw = ev ? ev.drill.staticWeights : null;
    const swTxt = (v, pos, neg) => (v == null ? "" : Math.abs(v) < 0.005 ? "0.00 oz" : `${v > 0 ? pos : neg} ${Math.abs(v).toFixed(2)} oz`);
    const lay = it && it.layoutKnown !== false ? it : null;
    const X0 = 600, VX = 720;
    const field = (y, k, v2, w = 250) => lab(X0, y, k) + (v2 ? t(VX, y, v2, { b: true, fs: 14 }) : blank(VX, y, w));
    const head = (y, s) => t(X0, y, s, { fs: 14, b: true }) + ln(X0, y + 7, 980, y + 7, 1, K);
    const extra = [];
    if (m && m.pinky === "yes") extra.push(`小指：スパン ${F(m.pinkySpan)}・穴径 ${F(m.pinkyBareDia)}・深さ ${F(m.pinkyDepth)}`);
    const memo = [...extra, m && m.notes, it && it.notes].filter(Boolean).join("　/　");
    const date = (it && it.drilledAt) || (m && m.date) || S.today();
    const gripJa = m && m.gripStyle ? ((FS.STYLES.find((x) => x.value === m.gripStyle) || {}).label || "") : "";

    return `<svg class="mform" viewBox="0 0 1000 707" xmlns="http://www.w3.org/2000/svg" font-family="'Hiragino Sans','Hiragino Kaku Gothic ProN','Yu Gothic','Noto Sans JP',Meiryo,sans-serif">
      <rect width="1000" height="707" fill="#fff"/>
      ${t(20, 42, "メジャーシート", { fs: 24, b: true })}
      ${lab(220, 26, "お客様")}${t(220, 48, `${nameOf(c)} 様`, { fs: 19, b: true })}
      ${c.code ? lab(470, 26, "会員番号") + t(470, 48, c.code, { fs: 14 }) : ""}
      ${lab(600, 26, "利き手")}${t(600, 48, left ? "左" : "右", { fs: 17, b: true })}
      ${lab(660, 26, "指の入れ方")}${gripJa ? t(660, 48, gripJa, { fs: 15, b: true }) : blank(660, 46, 120)}
      ${lab(830, 26, "日付")}${t(830, 48, date, { fs: 15, b: true })}
      ${ln(20, 66, 980, 66, 2)}
      ${t(20, 96, "穴", { fs: 14, b: true })}${lab(44, 96, "ボールを上から見た向き（指穴が上・サムが下）。寸法はインチ。")}
      ${ln(20, 103, 570, 103, 1)}
      ${draw}
      ${ln(580, 82, 580, 690, 0.8, LINE)}
      ${head(96, "ボール")}
      ${field(126, "ボール名", b ? ballName(b) : "")}
      ${field(154, "重さ", it ? `${it.weightLb} lb` : "", 90)}${lab(830, 154, "シリアル")}${it && it.serial ? t(880, 154, it.serial, { b: true, fs: 13 }) : blank(880, 154, 95)}
      ${head(198, "レイアウト")}
      ${field(228, "PIN → PAP", lay ? F(lay.pinPap) : "", 90)}
      ${field(256, "ドリル角 × VAL", lay ? `${Math.round(lay.drill)}° × ${Math.round(lay.val)}°` : "", 120)}
      ${field(284, "PAP の位置", m ? `横 ${F(m.papOver)}・${m.papUp >= 0 ? "上" : "下"} ${F(Math.abs(m.papUp))}` : "", 180)}
      ${lab(VX, 302, "グリップ中心（GC）からの横と上下", { fs: 10 })}
      ${head(338, "ドリル後")}
      ${field(368, "重さ", ev ? `${lbOz(ev.drill.massBefore)} → ${lbOz(ev.drill.massAfter)}` : "", 200)}
      ${field(396, "トップ／ボトム", sw ? swTxt(sw.top, "トップ", "ボトム") : "", 130)}
      ${field(424, "サイド", sw ? swTxt(sw.side, "PAP 側", "反対側") : "", 130)}
      ${field(452, "フィンガー／サム", sw ? swTxt(sw.finger, "フィンガー", "サム") : "", 130)}
      ${head(496, "メモ")}
      <foreignObject x="${X0}" y="508" width="380" height="96"><div xmlns="http://www.w3.org/1999/xhtml" style="font:12px/1.5 'Hiragino Sans','Yu Gothic',sans-serif;color:#000;height:96px;overflow:hidden">${esc(memo)}</div></foreignObject>
      ${memo ? "" : [530, 556, 582].map((y) => blank(X0, y, 380)).join("")}
      ${lab(X0, 650, "計測")}${blank(X0 + 36, 650, 140)}${lab(X0 + 200, 650, "ドリル")}${blank(X0 + 246, 650, 134)}
      ${lab(20, 664, "ピッチの前後：手のひら側へ傾けるのがフォワード、反対がリバース。左右：上の図の向きで見た左右。", { fs: 10.5 })}
      ${lab(20, 690, "ボウリング ラボで作成", { fs: 9 })}
    </svg>`;
  }
  const FORM_CSS = `@page{size:A4 landscape;margin:8mm}.mform{display:block;width:100%;height:auto;max-height:192mm}`;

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
