/*
 * Pro-shop workflow, built into the app's layout (left: inputs, right: 3D view and results):
 *
 *   1. お客様          personal information only (name, kana, registration number,
 *                      contact, handedness, bowling style), with a change history.
 *   2. メジャーシート   dated sheets per customer. The selected sheet is loaded into the
 *                      "メジャーシート" fieldset (js/app.js) and every edit there is saved
 *                      back to it; a re-measure adds a new sheet (history is kept).
 *   3. 3D model        the designer draws the layout from the sheet, ball and layout and
 *                      computes the drilled specs and the flare (js/evaluate.js).
 *   4. ボール           maker catalog values (js/catalog.js): search, weight, RG / Diff
 *                      at that weight, source; balls not in it can be registered here.
 *   5. アーセナル        the customer's owned balls and balls to be drilled, each with its
 *                      ball, weight, marks, the sheet it is drilled with and its layout.
 *
 * Data: js/store.js (browser localStorage only; nothing is sent anywhere).
 */
(function () {
  "use strict";
  const S = window.ProStore, E = window.Evaluate, L = window.DrillLayout, LS = window.LaneSim, MS = window.MeasureSheet, BC = window.BallCatalog;
  const API = window.DesignerAPI;
  const store = S.createStore();
  const CAT = store.catalog;
  const $ = sel => document.querySelector(sel);
  const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const fi = v => (Number.isFinite(v) ? L.formatInches(v) : "—");
  const f64 = v => (Number.isFinite(v) ? L.formatInches(v, { den: 64 }) : "—"); // measure-sheet values (1/64 grid)
  const fx = (v, n = 1) => (v == null || !Number.isFinite(v) ? "—" : (+v).toFixed(n));
  const layoutText = it => `${Math.round(it.drill)}° × ${fi(it.pinPap)} × ${Math.round(it.val)}°`;
  const COLORS = ["#4cc2ff", "#ffb347", "#4ade80", "#ff7eb6", "#b98cff", "#ffd84d", "#ff6b6b", "#3fd5e6", "#c8d3df"];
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

  const ui = { customerId: null, measureId: null, itemId: null, ballRef: null, search: "", catQ: "", catBrand: "", target: null, armed: null, cmp: null, cands: null, specWeight: null };

  function toast(msg) {
    const t = $("#toast"); t.textContent = msg; t.classList.add("show");
    clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove("show"), 2200);
  }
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
  const patternOf = st => ({ patLen: st.patLen, patVol: st.patVol, house: st.house, oilPattern: st.oilPattern || "", muDry: st.muDry });
  const sheetLabel = m => (m ? `${m.date || "日付なし"}　スパン ${fi(m.middleSpan)}` : "—");
  /** Designer state for an arsenal item (its own sheet) with the designer's current lane settings. */
  function itemState(it) {
    const cur = API.getState();
    const st = S.toDesignerState(store.itemContext(it));
    return { ...cur, ...st, patLen: cur.patLen, patVol: cur.patVol, house: cur.house, oilPattern: cur.oilPattern, cover: cur.cover };
  }
  let runToken = 0;
  function runQueue(states, onEach, onDone) {
    const token = ++runToken; let i = 0;
    (function next() {
      if (token !== runToken) return;
      if (i >= states.length) { onDone(); return; }
      let ev = null;
      try { ev = E.evaluate(states[i]); } catch (e) { console.error(e); }
      onEach(i++, ev);
      setTimeout(next, 0);
    })();
  }

  // ===================================================================== 1. customer (personal info) + 2. sheet selection
  function renderCustomer() { const box = $("#customerBody"); keepOpen(box, () => drawCustomer(box)); }
  function drawCustomer(box) {
    const c = customer();
    // No browsing list: only the people the search finds (and the one selected).
    const q = (ui.search || "").trim();
    const list = q ? store.customers(q) : [];
    $("#hintCustomer").textContent = c ? nameOf(c) : "未選択";
    const hc = $("#hdrCustomer"); if (hc) { hc.textContent = c ? `${nameOf(c)} 様` : "お客様を選ぶ"; hc.classList.toggle("empty", !c); }
    let html = `
      <div class="field txt"><div class="row"><label for="custSearch">お客様を探す</label></div>
        <input id="custSearch" type="search" value="${esc(ui.search)}" placeholder="氏名・ふりがな・登録番号・電話" autocomplete="off"></div>
      ${list.length ? `<table class="data cmp pick tight"><tr><th>氏名</th><th>利き手</th><th>投球</th><th>更新日</th></tr>
        ${list.slice(0, 30).map(x => `<tr data-cid="${x.id}" class="${x.id === ui.customerId ? "cur" : ""}"><td>${esc(nameOf(x))}${x.code ? ` <span style="color:var(--faint)">No.${esc(x.code)}</span>` : ""}</td>
          <td>${LABEL.hand[x.handedness]}</td><td>${esc(LABEL.style[x.bowlingStyle] || "")}</td><td>${esc((x.updatedAt || "").slice(0, 10))}</td></tr>`).join("")}</table>`
        : `<p class="note">${!store.db.customers.length ? "まだお客様が登録されていません。" : q ? "該当するお客様はいません。" : `登録 ${store.db.customers.length}名`}</p>`}
      <div class="btnrow"><button class="btn" id="btnNewCust" type="button">＋ 新規のお客様</button>
        ${c ? `<button class="btn" id="btnUnsel" type="button">選択を解除</button>` : ""}
        ${store.db.customers.length ? "" : `<button class="btn" id="btnDemo" type="button" title="架空のお客様1名とメーカーカタログのボール3個">デモデータで試す</button>`}</div>`;
    if (c) {
      const ms = store.sheets(c), m = sheet();
      ui.measureId = m.id;
      html += `
      <details class="more" id="dCustInfo"${c.familyName || c.givenName ? "" : " open"}><summary>個人情報</summary><div id="custInfo">
        ${txt("familyName", "苗字", c.familyName)}${txt("givenName", "名前", c.givenName)}${txt("kana", "ふりがな", c.kana)}${txt("code", "登録番号", c.code)}
        ${txt("handedness", "利き手", c.handedness, { opts: Object.entries(LABEL.hand) })}
        ${txt("bowlingStyle", "投球スタイル", c.bowlingStyle, { opts: Object.entries(LABEL.style) })}
        ${c.bowlingStyle === "twoHand" ? txt("twoHandThumbUse", "両手投げのサム", c.twoHandThumbUse, { opts: [["yes", "使用する"], ["no", "使用しない"]] }) : ""}
        ${txt("phone", "電話", c.phone, { type: "tel" })}${txt("email", "メール", c.email, { type: "email" })}
        ${txt("notes", "メモ", c.notes, { area: true })}
        <details class="more" id="dCustLog"><summary>変更の記録（任意）</summary><div id="custLog">${txt("summary", "変更内容", "", { ph: "例：電話番号の変更" })}${txt("reason", "変更理由", "", { ph: "任意" })}</div></details>
        <div class="btnrow"><button class="btn primary" id="btnCustSave" type="button">個人情報を保存</button><button class="btn bad" id="btnDelCust" type="button">このお客様を削除</button></div>
        ${c.history.length ? `<details class="more" id="dCustHist"><summary>変更履歴（${c.history.length}件）</summary><table class="data tight">${c.history.slice().reverse().map(h => `<tr><td>${esc((h.at || "").slice(0, 10))}</td><td>${esc(h.summary)}${h.reason ? `<br><span style="color:var(--faint)">${esc(h.reason)}</span>` : ""}</td></tr>`).join("")}</table></details>` : ""}
      </div></details>`;
    }
    html += `<details class="more" id="dBackup"><summary>データのバックアップ</summary><div>
        <p class="note">${store.db.customers.length}名・登録ボール${store.db.balls.length}・アーセナル${store.db.arsenal.length}。この端末だけに保存。${store.persisted ? "" : ` <span class="warn">この環境では保存できません。書き出しで保存してください。</span>`}</p>
        <div class="btnrow"><button class="btn" id="btnExport" type="button">書き出し（JSON）</button><label class="btn" for="impFile">読み込み</label><input type="file" id="impFile" accept="application/json,.json" hidden></div>
        <label class="sw"><input type="checkbox" id="impReplace"> 読み込み時に今のデータを置き換える</label>
      </div></details>`;
    box.innerHTML = html;

    $("#custSearch").addEventListener("input", e => { ui.search = e.target.value; const pos = e.target.selectionStart; renderCustomer(); const s = $("#custSearch"); s.focus(); s.setSelectionRange(pos, pos); });
    box.querySelectorAll("tr[data-cid]").forEach(tr => tr.addEventListener("click", () => selectCustomer(tr.dataset.cid)));
    $("#btnNewCust").addEventListener("click", () => {
      const n = store.addCustomer({});
      ui.search = ""; selectCustomer(n.id, true);
      const d = $("#dCustInfo"); if (d) d.open = true; const f = $("#pm_familyName"); if (f) f.focus();
      toast("お客様を作成しました。個人情報を入力して保存してください");
    });
    const un = $("#btnUnsel"); if (un) un.addEventListener("click", () => selectCustomer(null));
    const demo = $("#btnDemo"); if (demo) demo.addEventListener("click", addDemo);
    $("#btnExport").addEventListener("click", exportData);
    $("#impFile").addEventListener("change", importData);
    if (!c) return;
    $("#btnCustSave").addEventListener("click", () => {
      const f = readForm($("#custInfo")), { summary, reason, ...personal } = f;
      const changed = S.CUSTOMER_KEYS.filter(k => personal[k] !== undefined && personal[k] !== c[k]);
      if (!changed.length) { toast("変更はありません"); return; }
      store.updateCustomer(c.id, personal, { summary: summary || "個人情報の更新", reason });
      API.apply(S.toDesignerState({ customer: store.customer(c.id) }));
      renderAll(); toast("個人情報を保存しました");
    });
    $("#btnDelCust").addEventListener("click", e => armed(e.currentTarget, "delc", "もう一度押すと削除（シート・アーセナルも削除）", () => {
      store.removeCustomer(c.id); ui.customerId = null; ui.itemId = null; renderAll(); toast("削除しました");
    }));
  }
  // ===================================================================== 2. measure sheet: selection, history, re-measure
  function renderSheetBox() {
    const box = $("#sheetBox"), c = customer();
    if (!c) { box.innerHTML = `<div class="btnrow"><button class="btn" type="button" data-go="customer">お客様を選ぶ</button></div>`; return; }
    keepOpen(box, () => drawSheetBox(box, c));
  }
  function drawSheetBox(box, c) {
    const ms = store.sheets(c), m = sheet();
    ui.measureId = m.id;
    box.innerHTML = `
      <div class="field txt"><div class="row"><label for="measSel">メジャーシート</label><span class="unit">${ms.length}件</span></div>
        <select id="measSel">${ms.map((x, i) => `<option value="${x.id}"${x.id === m.id ? " selected" : ""}>${esc(sheetLabel(x))}${i === 0 ? "（最新）" : ""}</option>`).join("")}</select></div>
      <details class="more" id="dMeasInfo"><summary>測定日・メモ・印刷・再測定</summary>
      <div id="measInfo">${txt("date", "測定日", m.date, { type: "date" })}${txt("notes", "シートのメモ（カット・ベベル・テープなど）", m.notes, { area: true })}</div>
      <div class="btnrow"><button class="btn" id="btnMeasNew" type="button" title="今のシートを元に、今日の日付の新しいシートを作ります（前のシートは履歴として残ります）">再測定（新しいシート）</button>
        <button class="btn" id="btnMeasPrint" type="button">メジャーシートを印刷</button>${ms.length > 1 ? `<button class="btn bad" id="btnMeasDel" type="button">このシートを削除</button>` : ""}</div></details>`;
    $("#measSel").addEventListener("change", e => { ui.measureId = e.target.value; ui.itemId = null; loadSheet(); renderAll(); });
    bind($("#measInfo"), (k, v) => { store.updateMeasure(c.id, m.id, { [k]: v }); if (k === "date") { renderCustomer(); renderSheetBox(); } });
    $("#btnMeasNew").addEventListener("click", () => {
      const n = store.addMeasure(c.id, S.sheetFieldsFromDesigner(API.getState()));
      ui.measureId = n.id; ui.itemId = null; renderAll(); toast("新しいシートを作りました（前のシートは履歴に残ります）");
    });
    $("#btnMeasPrint").addEventListener("click", () => printSheet(measureSheetHtml(c, m)));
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
  function selectCustomer(id, quiet) {
    ui.customerId = id; ui.measureId = null; ui.itemId = null; ui.adding = false; ui.cmp = null; ui.cands = null; ui.target = null;
    const c = customer();
    if (c) loadSheet();
    renderAll();
    if (c && !quiet) toast(`${nameOf(c)} 様のメジャーシート（${sheet().date}）を読み込みました`);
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
    const c = store.addCustomer({ familyName: "見本", givenName: "太郎", kana: "みほん たろう", code: "0001", handedness: "right", bowlingStyle: "oneHand", notes: "デモ用の架空のお客様です" },
      { date: S.today(), middleSpan: 4 + 3 / 32, ringSpanOffset: 1 / 32, bridge: 1 / 4, papOver: 5, papUp: 0.5, speed: 17, rpm: 350, axisRot: 45, axisTilt: 12 });
    if (asym) store.addItem(c.id, { ballKey: asym.key }, { status: "owned", drill: 70, pinPap: 5, val: 50, pinToCg: 2.5, drilledAt: S.today() });
    if (sym) store.addItem(c.id, { ballKey: sym.key }, { status: "owned", drill: 45, pinPap: 4, val: 40, pinToCg: 3 });
    if (other) store.addItem(c.id, { ballKey: other.key }, { status: "planned", drill: 50, pinPap: 4.5, val: 45, pinToCg: 3 });
    store.arsenalOf(c.id).forEach(saveResults);
    selectCustomer(c.id);
  }
  function exportData() {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([store.exportJson()], { type: "application/json" }));
    a.download = `drilllayout-backup-${S.today()}.json`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    toast("書き出しました（個人情報を含むので取り扱いに注意）");
  }
  async function importData(e) {
    const f = e.target.files[0]; if (!f) return;
    try {
      const r = store.importJson(await f.text(), $("#impReplace").checked ? "replace" : "merge");
      ui.itemId = null; if (ui.customerId && !store.customer(ui.customerId)) ui.customerId = null;
      renderAll(); toast(`読み込みました：お客様 ${r.customers}・ボール ${r.balls}・アーセナル ${r.arsenal}`);
    } catch (err) { console.error(err); toast("読み込めませんでした（JSONの形式を確認してください）"); }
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
  function drawCatalog(box) {
    const st = API.getState();
    const cur = store.resolveBall(ui.ballRef);
    if (cur && !ui.catBrand) ui.catBrand = ui.ballRef.ballId ? CUSTOM_BRAND : cur.brand;
    const brands = CAT.allBrands();
    const major = brands.slice(0, 12);
    const custom = store.balls();
    const brandOpt = b => `<option value="${esc(b.brand)}"${b.brand === ui.catBrand ? " selected" : ""}>${esc(b.brand)}${b.withSpec ? `（★${b.withSpec}）` : ""}</option>`;
    const po = productOptions(ui.catBrand, ui.catQ, refKey(ui.ballRef));
    const spec = cur ? S.ballSpec(cur, st.weightLb) : null;
    const usbc = cur ? CAT.usbc(cur.brand, cur.name) : null;
    box.innerHTML = `
      <div class="field txt"><div class="row"><label for="catBrand">メーカー</label><span class="unit">${brands.length}社</span></div>
        <select id="catBrand"><option value="">— メーカーを選ぶ —</option>
          ${custom.length ? `<option value="${CUSTOM_BRAND}"${ui.catBrand === CUSTOM_BRAND ? " selected" : ""}>この店で登録したボール（${custom.length}）</option>` : ""}
          <optgroup label="主要メーカー">${major.map(brandOpt).join("")}</optgroup>
          <optgroup label="すべて（ABC順）">${brands.slice().sort((x, y) => x.brand.localeCompare(y.brand, "en")).map(brandOpt).join("")}</optgroup>
        </select></div>
      ${ui.catBrand ? `<div class="field txt"><div class="row"><label for="catSel">ボール</label><span class="unit">★＝RG/Diffあり</span></div>
        <select id="catSel">${po.html}</select>
        <input id="catQ" type="search" value="${esc(ui.catQ)}" placeholder="名前で絞り込み" autocomplete="off" style="margin-top:6px"></div>` : ""}
      ${cur ? `<div class="ballcard">
          <div class="bc-name">${esc(ballName(cur))}</div>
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
        <div class="btnrow"><button class="btn" id="catAdd" type="button">登録</button>${ui.ballRef && ui.ballRef.ballId ? `<button class="btn" id="catDel" type="button">選択中の登録ボールを削除</button>` : ""}</div>
        <span class="msg" id="catMsg"></span>
      </div></details>`;
    $("#catBrand").addEventListener("change", e => { ui.catBrand = e.target.value; ui.catQ = ""; renderCatalog(); });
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
      const b = store.addBall({ ...f, coreType: s2.coreType, muDry: s2.muDry,
        specsByWeight: { [s2.weightLb]: { rgLow: s2.rgLow, diff: s2.diff, intDiff: s2.coreType === "asymmetric" ? s2.intDiff : 0 } } });
      ui.ballRef = { ballId: b.id }; ui.catBrand = CUSTOM_BRAND; productCache.delete(CUSTOM_BRAND); renderCatalog(); renderArsenal(); toast("登録しました");
    });
    const del = $("#catDel");
    if (del) del.addEventListener("click", () => {
      if (!store.removeBall(ui.ballRef.ballId)) { $("#catMsg").textContent = "アーセナルで使用中のボールは削除できません"; return; }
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
    if (!b) return;
    const st = API.getState(), w = weight ?? st.weightLb, s = S.ballSpec(b, w);
    ui.specWeight = w;
    if (b.source === "usbc" && !s) return; // no maker values: core shape and RG / Diff are entered from the box
    API.apply({ coreType: b.coreType, ...(s ? { rgLow: s.rgLow, diff: s.diff, intDiff: s.intDiff } : {}), muDry: S.ballMuDry(b) });
  }

  // ===================================================================== 5. arsenal
  function renderArsenal() { const box = $("#arsenalBody"); keepOpen(box, () => drawArsenal(box)); }
  function arsenalTable(items) {
    return `<div class="arcards">${items.map(a => {
      const b = itemBall(a), sp = S.ballSpec(b, a.weightLb), r = a.results, c = store.customer(a.customerId), m = store.measure(c, a.measureId);
      return `<button type="button" class="arcard${a.id === ui.itemId ? " cur" : ""}" data-iid="${a.id}" title="タップで3Dモデルに読み込む">
        <span class="ac-name">${esc(ballName(b))} <i>${a.weightLb} lb</i></span>
        <span class="ac-row"><em>カバー</em>${coverLine(b, { surface: a.surface })}</span>
        <span class="ac-row"><em>コア</em>${b ? LABEL.core[b.coreType] : "—"}${b && b.core ? "・" + esc(b.core) : ""}${sp ? `　RG ${sp.rgLow.toFixed(3)} / Diff ${sp.diff.toFixed(3)}` : ""}</span>
        <span class="ac-row"><em>レイアウト</em>${a.layoutKnown === false ? "不明" : esc(layoutText(a))}　<small>シート ${esc(m ? m.date : "—")}</small></span>
        ${r ? `<span class="ac-row"><em>予測</em>フレア ${fx(r.flarePerRev, 2)}″・曲がり ${r.gutter ? "ガター" : fx(r.hookBoards) + "枚"}・BP ${fx(r.breakpointFt, 0)} ft</span>` : ""}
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
    $("#hintArsenal").textContent = `所持${owned.length}・予定${planned.length}`;
    const st = API.getState();
    const itB = it ? itemBall(it) : null;
    const dirty = it ? Object.entries(S.itemFieldsFromDesigner(st)).some(([k, v]) => !near(v, it[k])) : false;
    const curBall = store.resolveBall(ui.ballRef);
    // the ball form only while adding a ball or editing one; otherwise the list stays short
    const editing = !!it || ui.adding || !(owned.length + planned.length + retired.length);
    $("#ballEditor").hidden = !editing;
    box.innerHTML = `
      ${owned.length ? `<h3 class="sub">所持</h3>${arsenalTable(owned)}` : ""}
      ${planned.length ? `<h3 class="sub">これから開ける</h3>${arsenalTable(planned)}` : ""}
      ${retired.length ? `<details class="more" id="dArRetired"><summary>引退（${retired.length}）</summary>${arsenalTable(retired)}</details>` : ""}
      <div class="btnrow"><button class="btn${editing ? "" : " primary"}" id="arNew" type="button">＋ ボールを追加</button>${editing && (owned.length + planned.length + retired.length) ? `<button class="btn" id="arClose" type="button">一覧だけ表示</button>` : ""}</div>
      ${owned.length + planned.length > 1 ? `<details class="more" id="dArCmp"${ui.cmp ? " open" : ""}><summary>アーセナル比較</summary><div>
        <div class="btnrow"><button class="btn" id="arCmpRun" type="button">比較を計算</button></div>
        <div id="arCmp">${ui.cmp || ""}</div>
      </div></details>` : ""}`;
    $("#ballEditor").querySelector("#cardBall legend").textContent = it ? `${ballName(itB)}（${LABEL.status[it.status]}）` : "追加するボール";
    act.innerHTML = it ? `
        <fieldset><legend>記録</legend><div id="arInfo">
          ${txt("status", "状態", it.status, { opts: Object.entries(LABEL.status) })}
          ${txt("measureId", "メジャーシート", it.measureId || "", { opts: store.sheets(c).map(x => [x.id, sheetLabel(x)]) })}
          ${txt("layoutKnown", "レイアウト", it.layoutKnown === false ? "no" : "yes", { opts: [["yes", "記録あり"], ["no", "不明"]] })}
          ${txt("drilledAt", "ドリル日", it.drilledAt, { type: "date" })}${txt("acquiredAt", "購入日", it.acquiredAt, { type: "date" })}
          ${txt("serial", "シリアル", it.serial)}${txt("surface", "現在の表面", it.surface, { ph: "例：2000 Grit" })}
          ${it.ballKey && CAT.get(it.ballKey) ? "" : `${txt("b_coverType", "カバーの種類", coverTypeOf(itB), { opts: Object.entries(COVER) })}${txt("b_cover", "カバー名", (itB && itB.cover) || "")}`}
          ${txt("notes", "メモ", it.notes, { area: true })}
        </div>
        <div class="btnrow"><button class="btn${dirty ? " primary" : ""}" id="arSave" type="button">保存${dirty ? "（変更あり）" : ""}</button>
          ${it.status === "planned" ? `<button class="btn" id="arDrilled" type="button">ドリル済にする</button>` : ""}
          <button class="btn" id="arSheet" type="button">ドリルシート印刷</button><button class="btn bad" id="arDel" type="button">削除</button></div></fieldset>`
      : `<div class="btnrow">
        <button class="btn primary" id="arAddPlan" type="button"${curBall ? "" : " disabled"}>＋ これから開けるボールに追加</button>
        <button class="btn" id="arAddOwn" type="button"${curBall ? "" : " disabled"}>＋ 所持ボールに追加</button></div>`;
    box.querySelectorAll("[data-iid]").forEach(tr => tr.addEventListener("click", () => loadItem(tr.dataset.iid)));
    const cl = $("#arClose"); if (cl) cl.addEventListener("click", () => { ui.itemId = null; ui.adding = false; renderArsenal(); renderModelBall(); });
    $("#arNew").addEventListener("click", () => { ui.adding = true; ui.itemId = null; ui.ballRef = null; ui.catBrand = ""; ui.catQ = ""; resetBall(); renderAll(); $("#ballEditor").scrollIntoView({ behavior: "smooth", block: "start" }); });
    const cmpBtn = $("#arCmpRun"); if (cmpBtn) cmpBtn.addEventListener("click", () => runCompare(c));
    if (!it) {
      const add = status => {
        if (!curBall) return;
        const s2 = API.getState();
        let ref = ui.ballRef;
        if (ref.ball && !CAT.get(ref.ballKey)) // USBC-only model: keep the box values entered here with the item
          ref = { ...ref, ball: { ...ref.ball, coreType: s2.coreType, specsByWeight: { [s2.weightLb]: { rgLow: s2.rgLow, diff: s2.diff, intDiff: s2.coreType === "asymmetric" ? s2.intDiff : 0 } } } };
        const n = store.addItem(c.id, ref, { ...S.itemFieldsFromDesigner(s2), status, measureId: m ? m.id : null, drilledAt: status === "owned" ? S.today() : "" });
        ui.itemId = n.id; ui.adding = false; saveResults(n); renderArsenal(); renderModelBall(); toast(`${ballName(curBall)} を追加しました`);
      };
      $("#arAddPlan").addEventListener("click", () => add("planned"));
      $("#arAddOwn").addEventListener("click", () => add("owned"));
      return;
    }
    $("#arSave").addEventListener("click", () => {
      store.updateItem(it.id, S.itemFieldsFromDesigner(API.getState()));
      saveResults(store.item(it.id)); renderArsenal(); toast("保存しました");
    });
    const dr = $("#arDrilled"); if (dr) dr.addEventListener("click", () => { store.markDrilled(it.id); renderArsenal(); toast("ドリル済にしました"); });
    $("#arSheet").addEventListener("click", () => printSheet(drillSheetHtml(it)));
    bind($("#arInfo"), (k, v) => {
      if (k.startsWith("b_")) { store.updateItem(it.id, { ball: { ...(it.ball || {}), [k.slice(2)]: v || "" } }); renderArsenal(); return; }
      if (k === "layoutKnown") v = v !== "no";
      if (k === "muDry" && v == null) v = null;
      store.updateItem(it.id, { [k]: v });
      if (k === "measureId" || k === "muDry") { loadItem(it.id, true); return; }
      renderArsenal(); renderModelBall();
    });
    $("#arDel").addEventListener("click", e => armed(e.currentTarget, "deli", "もう一度押すと削除", () => { store.removeItem(it.id); ui.itemId = null; ui.ballRef = null; resetBall(); renderAll(); }));
  }
  // Ball shown in the model: the standard ball unless one of the customer's arsenal balls is picked.
  const BALL_RESET_KEYS = ["coreType", "rgLow", "diff", "intDiff", "muDry", "pinToCg", "cgAngle", "cgInput", "pinToMb", "topWeight", "pinErr", "pinErrDir", "psaErr", "psaErrDir"];
  function resetBall() {
    API.setCoreShape(null); ui.specWeight = null;
    API.apply(Object.fromEntries(BALL_RESET_KEYS.map(k => [k, API.DEFAULTS[k]])));
  }
  function renderModelBall() {
    const box = $("#modelBall"); if (!box) return;
    const c = customer();
    const items = c ? store.arsenalOf(c.id).filter(a => a.status !== "retired") : [];
    const cur = item();
    box.innerHTML = `<div class="ctl"><label class="frow" for="selModelBall"><span class="n">コア</span><select class="fsel" id="selModelBall">
      <option value="">標準（指定なし）</option>
      ${items.map(a => `<option value="${a.id}"${cur && cur.id === a.id ? " selected" : ""}>${esc(ballName(itemBall(a)))} ${a.weightLb} lb</option>`).join("")}
      ${!cur && ui.ballRef ? `<option value="__cur" selected>${esc(ballName(store.resolveBall(ui.ballRef)))}（追加前）</option>` : ""}
    </select></label></div>`;
    $("#selModelBall").addEventListener("change", e => {
      const v = e.target.value;
      if (v === "__cur") return;
      if (v) { loadItem(v); return; }
      ui.itemId = null; ui.ballRef = null; ui.catBrand = ""; resetBall(); renderAll();
    });
  }
  function loadItem(id, quiet) {
    const it = store.item(id); if (!it) return;
    ui.itemId = id; ui.ballRef = it.ballKey ? (CAT.get(it.ballKey) ? { ballKey: it.ballKey } : { ballKey: it.ballKey, ball: it.ball }) : it.ballId ? { ballId: it.ballId } : null; ui.cands = null; ui.catBrand = "";
    const ctx = store.itemContext(it);
    API.setCoreShape(coreShapeOf(ctx.ball));
    ui.measureId = ctx.measure ? ctx.measure.id : null;
    ui.specWeight = it.weightLb;
    const cur = API.getState();
    API.apply({ ...S.toDesignerState(ctx), patLen: cur.patLen, patVol: cur.patVol, house: cur.house, oilPattern: cur.oilPattern });
    renderAll();
    if (!quiet) toast(`${ballName(ctx.ball)} を読み込みました（シート ${ctx.measure ? ctx.measure.date : "—"}）`);
  }
  function saveResults(it) {
    try {
      const st = itemState(it);
      store.updateItem(it.id, { results: { ...E.summary(E.evaluate(st)), pattern: patternOf(st), at: S.today() } });
    } catch (e) { console.error(e); }
  }

  // ---------------------------------------------------------------- arsenal comparison
  const OVERLAP = 1.5, GAP = 4;
  function runCompare(c) {
    const items = store.arsenalOf(c.id).filter(a => a.status !== "retired" && itemBall(a));
    if (!items.length) { $("#arCmp").innerHTML = `<p class="note">比較するボールがありません。</p>`; return; }
    $("#arCmp").innerHTML = `<p class="note">計算中…（${items.length}球）</p>`;
    const res = [];
    runQueue(items.map(itemState), (i, ev) => { res[i] = ev; }, () => {
      const pattern = patternOf(API.getState());
      const rows = items.map((it, i) => ({ it, ev: res[i], sum: res[i] ? E.summary(res[i]) : null, color: COLORS[i % COLORS.length] }));
      rows.forEach(r => { if (r.sum) store.updateItem(r.it.id, { results: { ...r.sum, pattern, at: S.today() } }); });
      const series = rows.filter(r => r.ev && r.ev.sim).map(r => ({ label: ballName(itemBall(r.it)), color: r.color, samples: r.ev.sim.drilled.samples, events: r.ev.sim.drilled.events }));
      const g = gapAnalysis(rows.filter(r => r.sum && !r.sum.gutter));
      if (g.target) ui.target = g.target;
      ui.cmp = legendHtml(series) + laneSvg(series, pattern, c.handedness)
        + hookBars(rows) + g.html
        + `<h3 class="sub">ボール別の狙い方（ポケット 17.5 枚目へ）</h3><div id="arStrike"><p class="note">計算中…</p></div>`;
      renderArsenal(); renderCandidates();
      strikeLines(rows.filter(r => r.sum)).then(html => {
        if (html == null) return;
        ui.cmp = ui.cmp.replace(/<div id="arStrike">[\s\S]*<\/div>$/, `<div id="arStrike">${html}</div>`);
        const box = $("#arStrike"); if (box) box.innerHTML = html;
      });
    });
  }
  /** Where each ball has to be thrown to reach the pocket at the best entry angle (Evaluate.strikePlanner), computed ball by ball between frames. */
  let strikeRun = 0;
  async function strikeLines(rows) {
    const run = ++strikeRun, tick = () => new Promise(res => setTimeout(res, 0)), out = [];
    for (const r of rows) {
      const P = E.strikePlanner(itemState(r.it)), got = [];
      for (const rel of P.rels) { await tick(); if (run !== strikeRun) return null; const x = P.rowAt(rel, false); if (x) got.push(x); }
      const rel = P.pick(got); await tick(); if (run !== strikeRun) return null;
      out.push({ r, b: rel == null ? null : (P.rowAt(rel, true) || P.rowAt(Math.round(rel), true)) });
    }
    return standChart(out, rows.length ? itemState(rows[0].it).handedness : "right")
      + `<p class="note">球速・回転数・軸は現在の「投球」の値です。</p>`;
  }
  /** Hook (boards) per ball as bars, breakpoint distance at the bar end. */
  function hookBars(rows) {
    const ok = rows.filter(r => r.sum && !r.sum.gutter), max = Math.max(10, ...ok.map(r => r.sum.hookBoards));
    const W = 380, rowH = 22, H = rows.length * rowH + 16, x0 = 6, X = v => x0 + v / max * (W - x0 - 112);
    const bars = rows.map((r, i) => {
      const y = 4 + i * rowH;
      if (!r.sum) return `<text x="${x0}" y="${y + 14}" fill="#8a98aa">計算エラー</text>`;
      if (r.sum.gutter) return `<text x="${x0}" y="${y + 14}" fill="#ffb347">ガター</text>`;
      return `<rect x="${x0}" y="${y + 4}" width="${(X(r.sum.hookBoards) - x0).toFixed(1)}" height="12" rx="3" fill="${r.color}"/>`
        + `<text x="${(X(r.sum.hookBoards) + 5).toFixed(1)}" y="${y + 14}" fill="#e7edf4">${Math.round(r.sum.hookBoards)}枚・BP ${Math.round(r.sum.breakpointFt)}ft</text>`;
    }).join("");
    return `<h3 class="sub">曲がり幅（同じ投球・同じオイル）</h3><svg class="lane-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="ボール別の曲がり幅" font-size="11">${bars}
      <text x="${x0}" y="${H - 2}" fill="#8a98aa" font-size="9">0</text><text x="${X(max)}" y="${H - 2}" fill="#8a98aa" font-size="9" text-anchor="middle">${Math.round(max)}枚</text></svg>`;
  }
  /** Per ball: where to release and where the ball breaks, across the lane width (boards, bowler's view), with the entry angle. */
  function standChart(out, hand) {
    const W = 380, rowH = 30, H = out.length * rowH + 18, x0 = 6, x1 = W - 52;
    const X = bd => hand === "left" ? x0 + bd / 39 * (x1 - x0) : x1 - bd / 39 * (x1 - x0);
    const grid = [5, 10, 15, 20, 25, 30, 35].map(bd => `<line x1="${X(bd)}" y1="0" x2="${X(bd)}" y2="${H - 14}" stroke="rgba(231,237,244,.08)"/><text x="${X(bd)}" y="${H - 3}" text-anchor="middle" fill="#8a98aa" font-size="9">${bd}</text>`).join("")
      + `<line x1="${X(17.5)}" y1="0" x2="${X(17.5)}" y2="${H - 14}" stroke="rgba(231,237,244,.35)" stroke-dasharray="2 3"/>`;
    const rowsSvg = out.map(({ r, b }, i) => {
      const y = 6 + i * rowH, cy = y + 10;
      if (!b) return `<text x="${x0}" y="${cy + 4}" fill="#ffb347" font-size="11">届くラインなし</text>`;
      const ok = b.entry >= 4 && b.entry <= 6;
      return `<rect x="${x0}" y="${cy - 5}" width="${x1 - x0}" height="10" rx="5" fill="#2a2116"/>`
        + `<line x1="${X(b.release)}" y1="${cy}" x2="${X(b.bp.board)}" y2="${cy}" stroke="${r.color}" stroke-width="3"/>`
        + `<circle cx="${X(b.release)}" cy="${cy}" r="5" fill="${r.color}" stroke="#0b0f14"/><circle cx="${X(b.bp.board)}" cy="${cy}" r="4" fill="#4cc2ff" stroke="#0b0f14"/>`
        + `<text x="${X(b.release)}" y="${cy + 16}" text-anchor="middle" fill="#e7edf4" font-size="9">${Math.round(b.release)}</text>`
        + `<text x="${X(b.bp.board)}" y="${cy + 16}" text-anchor="middle" fill="#4cc2ff" font-size="9">${Math.round(b.bp.board)}</text>`
        + `<text x="${W - 4}" y="${cy + 4}" text-anchor="end" font-size="12" font-weight="700" fill="${ok ? "#5fd3ad" : "#ffb347"}">${b.entry.toFixed(1)}°</text>`;
    }).join("");
    return `<svg class="lane-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="ボール別のリリースとブレイクポイント">${grid}${rowsSvg}</svg>
      <div class="lane-legend sk"><span><i style="background:#e7edf4"></i>リリース板目</span><span><i style="background:#4cc2ff"></i>ブレイク板目</span><span>右端：入射角（緑＝4–6°）</span></div>`;
  }
  function gapAnalysis(rows) {
    if (rows.length < 2) return { html: `<p class="note">2球以上で役割の重複と隙間を判定します。</p>`, target: null };
    const s = rows.slice().sort((a, b) => a.sum.hookBoards - b.sum.hookBoards);
    const name = r => esc(ballName(itemBall(r.it)));
    const lines = []; let best = null;
    for (let i = 1; i < s.length; i++) {
      const a = s[i - 1], b = s[i], d = b.sum.hookBoards - a.sum.hookBoards, dbp = Math.abs(b.sum.breakpointFt - a.sum.breakpointFt);
      if (d < OVERLAP && dbp < 3) lines.push(`<li class="warn">${name(a)} と ${name(b)}：曲がりの差 ${d.toFixed(1)}枚・BP差 ${dbp.toFixed(0)} ft。役割が重複しています</li>`);
      else if (d > GAP) { lines.push(`<li class="info">${name(a)} と ${name(b)} の間に ${d.toFixed(1)}枚の隙間があります</li>`); if (!best || d > best.d) best = { d, a, b }; }
      else lines.push(`<li class="ok">${name(a)} → ${name(b)}：${d.toFixed(1)}枚の段差</li>`);
    }
    const target = best ? { hook: +((best.a.sum.hookBoards + best.b.sum.hookBoards) / 2).toFixed(1), bp: Math.round((best.a.sum.breakpointFt + best.b.sum.breakpointFt) / 2) } : null;
    return {
      target,
      html: `<ul class="warnings">${lines.join("")}</ul><p class="note">目安：曲がりの差 ${OVERLAP}枚未満かつBP差3 ft未満で重複、${GAP}枚超で隙間。</p>`
        + (target ? `<div class="btnrow"><button class="btn primary" id="btnFillGap" type="button">隙間（曲がり ${target.hook}枚・BP ${target.bp} ft）に合うレイアウトを探す</button></div>` : "")
    };
  }

  // ===================================================================== result card: layout candidates
  const CANDIDATES = [
    { drill: 20, pinPap: 3.375, val: 30 }, { drill: 45, pinPap: 4, val: 45 }, { drill: 50, pinPap: 5, val: 45 },
    { drill: 60, pinPap: 4.5, val: 60 }, { drill: 70, pinPap: 5.5, val: 70 }, { drill: 90, pinPap: 5, val: 70 }
  ];
  const extraCands = [];
  let candRows = [];
  function renderCandidates() {
    const t = ui.target || {}, box = $("#candBody");
    box.innerHTML = `
      <div class="field"><div class="row"><label for="tHook">目標の曲がり幅</label><input class="val" id="tHook" inputmode="decimal" value="${t.hook ?? ""}" placeholder="任意"><span class="unit">枚</span></div></div>
      <div class="field"><div class="row"><label for="tBp">目標のブレイクポイント</label><input class="val" id="tBp" inputmode="decimal" value="${t.bp ?? ""}" placeholder="任意"><span class="unit">ft</span></div></div>
      <div class="field"><div class="row"><label for="cAdd">候補を追加</label><input class="val wide" id="cAdd" placeholder="60 × 4 1/2 × 50"><button class="btn" id="cAddBtn" type="button">追加</button></div></div>
      <div class="btnrow"><button class="btn primary" id="cRun" type="button">候補を計算</button></div>
      <div id="candOut">${ui.cands || ""}</div>`;
    const readT = () => { const h = parseFloat($("#tHook").value), b = parseFloat($("#tBp").value); ui.target = { hook: Number.isFinite(h) ? h : null, bp: Number.isFinite(b) ? b : null }; };
    $("#tHook").addEventListener("change", readT); $("#tBp").addEventListener("change", readT);
    $("#cAddBtn").addEventListener("click", () => {
      const parts = $("#cAdd").value.split(/[×xX*,]/).map(s => s.trim());
      const [d, p, v] = [parseFloat(parts[0]), L.parseInches(parts[1] || ""), parseFloat(parts[2])];
      if (![d, p, v].every(Number.isFinite)) { toast("例：60 × 4 1/2 × 50"); return; }
      extraCands.push({ drill: d, pinPap: p, val: v }); toast(`${layoutText({ drill: d, pinPap: p, val: v })} を候補に追加しました`); $("#cAdd").value = "";
    });
    $("#cRun").addEventListener("click", () => { readT(); runCandidates(); });
    bindCandButtons();
  }
  function runCandidates() {
    const base = API.getState(), t = ui.target || {};
    const list = [{ drill: base.drill, pinPap: base.pinPap, val: base.val, current: true }, ...CANDIDATES, ...extraCands]
      .filter((x, i, arr) => arr.findIndex(y => near(y.drill, x.drill) && near(y.pinPap, x.pinPap) && near(y.val, x.val)) === i);
    $("#candOut").innerHTML = `<p class="note">計算中…（${list.length}候補）</p>`;
    const res = [];
    runQueue(list.map(x => ({ ...base, drill: x.drill, pinPap: x.pinPap, val: x.val })), (i, ev) => { res[i] = ev; }, () => {
      const rows = list.map((x, i) => {
        const ev = res[i], sum = ev ? E.summary(ev) : null, warn = ev ? ev.warnings.filter(w => w.level === "warn") : [];
        let score = null;
        if (sum && (t.hook != null || t.bp != null)) {
          score = (t.hook != null ? Math.abs((sum.gutter ? 0 : sum.hookBoards) - t.hook) : 0) + (t.bp != null ? Math.abs(sum.breakpointFt - t.bp) / 4 : 0)
            + (sum.gutter ? 20 : 0) + warn.length * 10;
        }
        return { x, ev, sum, warn, score, color: COLORS[i % COLORS.length] };
      });
      const ranked = rows.some(r => r.score != null);
      const order = ranked ? rows.slice().sort((a, b) => (a.score ?? 99) - (b.score ?? 99)) : rows;
      const best = ranked ? order[0] : null;
      candRows = rows;
      const series = rows.filter(r => r.ev && r.ev.sim).map(r => ({ label: layoutText(r.x), color: r.color, samples: r.ev.sim.drilled.samples, events: r.ev.sim.drilled.events, width: r === best ? 3.4 : 1.6 }));
      ui.cands = `<table class="data cmp tight"><tr><th>レイアウト</th><th>バッファ</th><th>フレア</th><th>BP</th><th>曲がり</th>${ranked ? "<th>差</th>" : ""}<th></th></tr>`
        + order.map(r => { const s = r.sum, d = r.ev && r.ev.layout.derived, i = rows.indexOf(r);
          return `<tr class="${r === best ? "best" : ""}"><td><span class="dot" style="background:${r.color}"></span>${esc(layoutText(r.x))}${r.x.current ? ` <span style="color:var(--faint)">現在</span>` : ""}${r.warn.length ? ` <span class="warn" title="${esc(r.warn.map(w => w.text).join("\n"))}">⚠${r.warn.length}</span>` : ""}</td>`
            + (s ? `<td>${d ? fi(d.pinBuffer) : "—"}</td><td>${fx(s.flarePerRev, 2)}″</td><td>${fx(s.breakpointFt, 0)}ft</td><td>${s.gutter ? "ガター" : fx(s.hookBoards)}</td>${ranked ? `<td>${fx(r.score, 1)}</td>` : ""}`
              : `<td colspan="${ranked ? 5 : 4}">計算エラー</td>`)
            + `<td>${r.x.current ? "" : `<button class="lnk" data-apply="${i}" type="button">適用</button>`}</td></tr>`; }).join("") + `</table>`
        + legendHtml(series) + laneSvg(series, patternOf(base), base.handedness);
      $("#candOut").innerHTML = ui.cands;
      bindCandButtons();
    });
  }
  function bindCandButtons() {
    document.querySelectorAll("#candOut [data-apply]").forEach(b => b.addEventListener("click", () => {
      const r = candRows[+b.dataset.apply]; if (!r) return;
      API.apply({ drill: r.x.drill, pinPap: r.x.pinPap, val: r.x.val }); toast(`${layoutText(r.x)} を適用しました`);
    }));
  }

  // ===================================================================== lane chart (SVG, same look as the lane card)
  function laneSvg(series, pattern, hand) {
    const W = 380, H = 150, pl = 22, pr = 6, pt = 6, pb = 16;
    const X = ft => pl + ft / 60 * (W - pl - pr), Y = bd => pt + (H - pt - pb) - bd / 39 * (H - pt - pb);
    const P = { ...LS.DEFAULT_PATTERN, ...E.patternOf(pattern) };
    let oil = "";
    for (let i = 0; i < 60; i++) for (let j = 0; j < 13; j++) {
      const bd = (j + 0.5) * 3, u = LS.oilAt(i + 0.5, (hand === "left" ? 39 - bd : bd) * LS.BOARD, P);
      if (u > 0) oil += `<rect x="${X(i).toFixed(1)}" y="${Y((j + 1) * 3).toFixed(1)}" width="${(X(1) - X(0) + 0.6).toFixed(1)}" height="${(Y(0) - Y(3) + 0.6).toFixed(1)}" fill="rgba(76,194,255,${Math.min(0.5, u / 40).toFixed(2)})"/>`;
    }
    const ticks = [0, 20, 40].map(f => `<text x="${X(f)}" y="${H - 4}" text-anchor="middle">${f}</text>`).join("") + `<text x="${X(60)}" y="${H - 4}" text-anchor="end">60 ft</text>`
      + [5, 20, 35].map(b => `<text x="${pl - 3}" y="${Y(b) + 3}" text-anchor="end">${b}</text>`).join("");
    const paths = series.map(s => {
      const d = s.samples.filter((_, i) => i % 2 === 0).map((p, i) => `${i ? "L" : "M"}${X(p.x).toFixed(1)} ${Y(p.board).toFixed(1)}`).join("");
      const bp = s.events && s.events.breakpoint;
      return `<path d="${d}" fill="none" stroke="${s.color}" stroke-width="${s.width || 2}" stroke-linecap="round"/>`
        + (bp ? `<circle cx="${X(bp.x).toFixed(1)}" cy="${Y(bp.board).toFixed(1)}" r="3" fill="${s.color}" stroke="#0b0f14"/>` : "");
    }).join("");
    return `<svg class="lane-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="レーン上の軌跡の比較"><rect x="0" y="0" width="${W}" height="${H}" fill="#0d1218"/>
      <rect x="${X(0)}" y="${Y(39)}" width="${X(60) - X(0)}" height="${Y(0) - Y(39)}" fill="#2a2116"/>${oil}
      <rect x="${X(0)}" y="${Y(39)}" width="${X(60) - X(0)}" height="${Y(0) - Y(39)}" fill="none" stroke="rgba(231,237,244,.3)"/>
      <g fill="#8a98aa" font-size="9">${ticks}</g>${paths}</svg>`;
  }
  const legendHtml = series => `<div class="lane-legend">${series.map(s => `<span><i style="background:${s.color}"></i>${esc(s.label)}</span>`).join("")}</div>`;

  // ===================================================================== printable sheets
  function printSheet(html) {
    $("#printSheet").innerHTML = html;
    document.body.classList.add("printing");
    const done = () => { document.body.classList.remove("printing"); window.removeEventListener("afterprint", done); };
    window.addEventListener("afterprint", done);
    setTimeout(() => { try { window.print(); } catch (e) { toast("この環境では印刷できません"); } setTimeout(done, 500); }, 50);
  }
  const row = (k, v) => `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>`;
  const pitch = (f, l) => `${L.formatInches(+f || 0, { plus: true })} / ${L.formatInches(+l || 0, { plus: true })}`;
  function holeRows(m, profile) {
    let out = "";
    if (MS.hasThumbHole(profile)) {
      const t = MS.holeSizing(m, "thumb");
      out += row("サム", `${t.label}　内径 ${f64(t.innerDia)}${m.thumbSolid !== "no" ? `・ソリッド外径 ${f64(t.drillDia)}` : ""}・深さ ${f64(m.thumbDepth)}`)
        + row("サム ピッチ 前後 / 左右", pitch(m.thumbPitchFwd, m.thumbPitchLat));
    }
    for (const [f, n] of [["middle", "中指"], ["ring", "薬指"]]) {
      const z = MS.holeSizing(m, f);
      out += row(n, `${z.label}　${MS.isBare(z.type) ? `素掘り径 ${f64(z.drillDia)}` : `外径 ${f64(z.drillDia)}・内径 ${f64(z.innerDia)}`}・深さ ${f64(m[f + "Depth"])}`)
        + row(`${n} ピッチ 前後 / 左右`, pitch(m[f + "PitchFwd"], m[f + "PitchLat"]));
    }
    return out;
  }
  function measureRows(m, c) {
    const thumb = MS.hasThumbHole(c);
    return row("測定日", m.date)
      + (thumb ? row("メインスパン / 薬指スパン", `${f64(m.middleSpan)} / ${f64(m.middleSpan + m.ringSpanOffset)}（${L.formatInches(m.ringSpanOffset, { plus: true })}）`)
        : row("基準線オフセット 中指 / 薬指", `${f64(m.middleNoThumbOffset)} / ${f64(m.ringNoThumbOffset)}`))
      + row("ブリッジ", f64(m.bridge)) + holeRows(m, c)
      + row("PAP", `${f64(m.papOver)} ${c.handedness === "left" ? "←" : "→"} × ${f64(Math.abs(m.papUp))} ${m.papUp >= 0 ? "↑" : "↓"}`)
      + row("球速 / 回転数 / アクシス", `${fx(m.speed * 1.609344)} km/h / ${fx(m.rpm, 0)} rpm / ローテーション ${fx(m.axisRot, 0)}°・ティルト ${fx(m.axisTilt, 0)}°`)
      + (m.notes ? row("メモ", m.notes) : "");
  }
  function measureSheetHtml(c, m) {
    return `<h1>メジャーシート</h1><p>${esc(nameOf(c))} 様${c.code ? "（登録番号 " + esc(c.code) + "）" : ""} · ${LABEL.hand[c.handedness]} · ${esc(LABEL.style[c.bowlingStyle] || "")}</p><table>${measureRows(m, c)}</table>
      <p class="note">スパン：サム内径の端 → 指穴の開口（グリップ外径）の端。ブリッジ：指穴の開口どうしの最短距離。</p>`;
  }
  function drillSheetHtml(it) {
    const { customer: c, measure: m, ball: b } = store.itemContext(it);
    let ev = null;
    try { ev = E.evaluate(itemState(it)); } catch (e) { console.error(e); }
    const s = ev ? E.summary(ev) : null, d = ev && ev.layout.derived, spec = S.ballSpec(b, it.weightLb);
    return `<h1>ドリルシート</h1><p>${esc(nameOf(c))} 様${c.code ? "（登録番号 " + esc(c.code) + "）" : ""} · ${LABEL.hand[c.handedness]} · 作成日 ${esc(S.today())}</p>
      <div class="cols"><div><h2>ボール</h2><table>${row("ボール", ballName(b))}${row("重量 / シリアル", `${it.weightLb} lb / ${it.serial || "—"}`)}
        ${row("コア", `${b ? LABEL.core[b.coreType] : "—"}${b && b.core ? "・" + b.core : ""}`)}
        ${row("RG / Diff / 中間Diff", spec ? `${fx(spec.rgLow, 3)} / ${fx(spec.diff, 3)} / ${fx(spec.intDiff, 3)}（${spec.weight} lb${spec.exact ? "" : " の値で代用"}）` : "—")}
        ${row("カバー", `${b ? (COVER[coverTypeOf(b)] || "") + (b.cover ? "・" + b.cover : "") : "—"}`)}${row("表面（箱出し / 現在）", `${(b && b.surface) || "—"} / ${it.surface || "—"}`)}${b && b.hardness ? row("硬度", b.hardness) : ""}
        ${row("出典", b && b.source === "maker" ? (b.sourceLabel || "メーカー公式") : "この店で登録")}
        ${row("PIN–CG / CGの向き / PIN–MB", `${fi(it.pinToCg)} / ${Math.round(it.cgAngle)}° / ${fi(it.pinToMb)}`)}${row("トップウェイト", `${it.topWeight} oz`)}</table>
        <h2>レイアウト（Dual Angle）</h2><table>${row("レイアウト", layoutText(it))}
        ${d ? row("ピンバッファ / PIN–GC", `${fi(d.pinBuffer)} / ${fi(d.pinToGc)}`) : ""}</table></div>
        <div><h2>メジャーシート</h2><table>${m ? measureRows(m, c) : ""}</table></div></div>
      ${s ? `<h2>予測（ドリル後）</h2><table>${row("RG / Diff / 中間Diff", `${s.rgLow.toFixed(3)} / ${s.diff.toFixed(3)} / ${s.intDiff.toFixed(3)}`)}
        ${row("静的重量 トップ / サイド / フィンガー", `${fx(s.top, 2)} / ${fx(s.side, 2)} / ${fx(s.finger, 2)} oz`)}${row("フレア（1回転あたり）", `${fx(s.flarePerRev, 2)}″`)}
        ${row("ブレイクポイント / 曲がり幅 / 入射角", `${fx(s.breakpointFt, 0)} ft・${fx(s.breakpointBoard)}枚 / ${fx(s.hookBoards)}枚 / ${fx(s.entryAngle)}°`)}
        ${row("チェック", ev.warnings.filter(w => w.level === "warn").map(w => w.text).join(" / ") || "USBC規定の範囲内")}</table>` : ""}
      ${it.notes ? `<h2>メモ</h2><p>${esc(it.notes)}</p>` : ""}
      <p class="sign">ドリル担当 ＿＿＿＿＿＿　　確認 ＿＿＿＿＿＿　　ドリル日 ${esc(it.drilledAt || "＿＿＿＿")}</p>`;
  }

  /** One page for the customer: the ball, the delivery and oil it was planned for, and where to throw it. */
  function printProposal(strike) {
    const st = API.getState(), c = customer(), it = item(), b = strike && strike.best;
    if (!b) return;
    const ball = it ? itemBall(it) : store.resolveBall(ui.ballRef);
    const op = window.OilPattern ? window.OilPattern.find(st.oilPattern || window.OilPattern.DEFAULT_ID) : null;
    const oil = op ? `${op.name}（${op.length} ft・${fx(op.volume, 2)} mL）` : "";
    const base = E.laneInputs(E.core(st)).drilled;
    const r = LS.simulateShot({ ...base, shot: { ...base.shot, releaseBoard: b.release, launchAngle: b.launch } });
    const series = [{ label: "提案ライン", color: "#1f7a5c", samples: r.samples, events: r.events }];
    const hand = c ? c.handedness : st.handedness;
    printSheet(`<h1>ストライクラインのご提案</h1>
      <p>${c ? esc(nameOf(c)) + " 様 · " : ""}${LABEL.hand[hand] || ""} · ${esc(S.today())}</p>
      <div class="cols"><div><h2>ボール</h2><table>${row("ボール", ball ? ballName(ball) : "標準ボール")}${row("レイアウト", `${Math.round(st.drill)}° × ${L.formatInches(st.pinPap)} × ${Math.round(st.val)}°`)}${row("重量", `${st.weightLb} lb`)}</table>
        <h2>投球とレーン</h2><table>${row("球速", `${fx(st.speed * 1.609344)} km/h`)}${row("回転数（リリース）", `${fx(st.rpm, 0)} rpm`)}${row("アクシス", `ローテーション ${fx(st.axisRot, 0)}°・ティルト ${fx(st.axisTilt, 0)}°`)}${row("オイル", oil)}</table></div>
        <div><h2>狙い方</h2><table class="big">${row("リリース", `${fx(b.release, 0)} 枚目`)}${row("スパット（15 ft）", `${fx(b.spat, 0)} 枚目`)}${b.exit != null ? row(`オイル出口（${fx(b.exitFt, 0)} ft）`, `${fx(b.exit, 0)} 枚目（目安 ${strike.exitTarget}）`) : ""}${row("ブレイクポイント", `${fx(b.bp.board, 0)} 枚目・${fx(b.bp.x, 0)} ft`)}${row("ポケットへの入射角", `${fx(b.entry)}°（推奨 4–6°）`)}</table>
        <p class="note">板目は${hand === "left" ? "左" : "右"}のガターから数えています。ポケットは 17.5 枚目です。</p></div></div>
      <h2>ボールの通り道</h2>${laneSvg(series, st, hand).replace('fill="#0d1218"', 'fill="#fff"').replace('fill="#2a2116"', 'fill="#f1e3c8"').replace("rgba(231,237,244,.3)", "#777").replace('fill="#8a98aa"', 'fill="#333"')}<p class="note">横軸：ファウルラインからの距離　縦軸：板目　●：ブレイクポイント　青：オイル</p>
      <p class="note">ボールの性能・投球・オイルからの計算による目安です。レーンの状態（オイルの伸びや減り）で変わります。</p>`);
  }

  // ===================================================================== wiring
  function renderSheetLink() {
    const c = customer(), m = sheet(), el = $("#sheetLink"); if (!el) return;
    el.innerHTML = c ? `<b>${esc(nameOf(c))}</b> 様・${esc(m.date)} のシートを編集中（自動保存）${ui.itemId ? "・アーセナルのボールのドリル用シート" : ""}`
      : "お客様が未選択です（ここでの編集は保存されません）。「お客様」で選ぶとそのお客様のシートを読み込み、編集は自動で保存されます。";
  }
  function renderAll() { renderCustomer(); renderSheetBox(); renderSheetLink(); renderCatalog(); renderArsenal(); renderModelBall(); renderCandidates(); }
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
      if (a && (a.closest("#customerBody") || a.closest("#sheetBox") || a.closest("#arsenalBody") || a.closest("#arsenalActions") || a.closest("#catalogBox"))) return; // don't redraw under the cursor
      if (changed) { renderCustomer(); renderSheetBox(); }
      renderSheetLink(); renderArsenal();
      if (ui.ballRef) renderCatalog();
    }, 300);
  });
  renderAll();
  window.ProShop = { store, ui, selectCustomer, loadItem, printProposal };
})();
