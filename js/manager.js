/*
 * Customer, measurement-sheet, ball-catalog and arsenal management, built into
 * the layout designer's own cards (no separate screens):
 *   - input card 0  "お客様 / メジャーシート": customer, bowler profile, measurement history
 *   - input card 1  "ボール": catalog picker / register
 *   - result card   "アーセナル": the customer's balls, load / save, coverage comparison, drill sheet
 *   - result card   "レイアウト候補の比較": candidate layouts for the current ball and customer
 * The designer's existing fields stay the single place where numbers are edited
 * (PAP and delivery in cards 2/6, grip in card 5, ball specs in cards 1/4, layout in card 3).
 *
 * Data: js/store.js (browser localStorage only). Physics: js/evaluate.js.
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
  const PROFILE_KEYS = ["handedness", "papOver", "papUp", "speed", "rpm", "axisRot", "axisTilt", "launch", "release"];
  const GRIP_KEYS = ["spanMiddle", "spanRing", "bridge", "fingerDia", "fingerDepth", "ringDia", "ringDepth", "thumbDia", "thumbDepth"];
  const near = (a, b) => (typeof a === "number" && typeof b === "number" ? Math.abs(a - b) < 1e-6 : a === b);

  const ui = { customerId: null, measureId: null, itemId: null, ballId: null, search: "", target: null, armed: null, cmp: null, cands: null };

  function toast(msg) {
    const t = $("#toast"); t.textContent = msg; t.classList.add("show");
    clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove("show"), 2000);
  }
  /** Two-step confirmation inside the page (sandboxed viewers may block confirm()). */
  function armed(btn, key, label, action) {
    if (ui.armed === key) { ui.armed = null; action(); return; }
    ui.armed = key; btn.textContent = label; btn.classList.add("bad");
    setTimeout(() => { if (ui.armed === key) { ui.armed = null; renderAll(); } }, 4000);
  }

  // ===================================================================== small form helpers (designer look)
  function txt(k, label, v, { type = "text", area = false, opts = null } = {}) {
    const id = "pm_" + k;
    const input = area ? `<textarea id="${id}" data-k="${k}" rows="2">${esc(v)}</textarea>`
      : opts ? `<select id="${id}" data-k="${k}">${opts.map(([o, l]) => `<option value="${esc(o)}"${String(v) === String(o) ? " selected" : ""}>${esc(l)}</option>`).join("")}</select>`
        : `<input id="${id}" type="${type}" data-k="${k}" value="${esc(v)}" autocomplete="off"${type === "number" ? ' step="any"' : ""}>`;
    return `<div class="field txt"><div class="row"><label for="${id}">${esc(label)}</label></div>${input}</div>`;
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
  function ballName(b) { return b ? `${b.brand ? b.brand + " " : ""}${b.name || "（名称未設定）"}` : "（カタログにないボール）"; }
  const patternOf = st => ({ patLen: st.patLen, patVol: st.patVol, house: st.house, muDry: st.muDry });
  /** Designer state for an arsenal item with the designer's current lane settings. */
  function itemState(it) {
    const c = store.customer(it.customerId), b = store.ball(it.ballId), cur = API.getState();
    const st = S.toDesignerState({ customer: c, measure: store.currentMeasure(c), ball: b, item: it });
    return { ...cur, ...st, patLen: cur.patLen, patVol: cur.patVol, house: cur.house, cover: cur.cover };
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

  // ===================================================================== card 0: customer / measurement sheet
  function renderCustomer() { const box = $("#customerBody"); keepOpen(box, () => drawCustomer(box)); }
  function drawCustomer(box) {
    const c = customer();
    const q = ui.search.trim().toLowerCase();
    const list = store.customers().filter(x => !q || [x.name, x.kana, x.phone, x.memberNo].some(v => String(v || "").toLowerCase().includes(q)));
    $("#hintCustomer").textContent = c ? (c.name || "（氏名未入力）") : "未選択";
    let html = `
      <div class="field txt"><div class="row"><label for="custSearch">検索（名前・ふりがな・電話・会員番号）</label></div>
        <input id="custSearch" type="search" value="${esc(ui.search)}" autocomplete="off"></div>
      <div class="field txt"><div class="row"><label for="custSel">お客様</label></div>
        <select id="custSel"><option value="">— 選択しない（作図のみ）—</option>${list.map(x => `<option value="${x.id}"${x.id === ui.customerId ? " selected" : ""}>${esc(x.name || "（氏名未入力）")}${x.memberNo ? "　No." + esc(x.memberNo) : ""}</option>`).join("")}</select></div>
      <div class="btnrow"><button class="btn" id="btnNewCust" type="button">＋ 新規のお客様</button>${store.db.customers.length ? "" : `<button class="btn" id="btnDemo" type="button" title="架空のお客様1名と汎用サンプルボール3個">デモデータ</button>`}</div>`;
    if (c) {
      const p = c.profile, st = API.getState();
      const ms = c.measures.slice().sort((a, b) => (b.date || "").localeCompare(a.date || ""));
      const m = ms.find(x => x.id === ui.measureId) || ms[0];
      ui.measureId = m.id;
      const profDiff = PROFILE_KEYS.filter(k => !near(st[k], p[k])).length;
      const gripDiff = GRIP_KEYS.filter(k => !near(st[k], m[k])).length;
      html += `
      <details class="more" id="dCustInfo"><summary>個人情報</summary><div id="custInfo">
        ${txt("name", "氏名", c.name)}${txt("kana", "ふりがな", c.kana)}${txt("memberNo", "会員番号", c.memberNo)}
        ${txt("phone", "電話", c.phone, { type: "tel" })}${txt("email", "メール", c.email, { type: "email" })}
        ${txt("style", "投球スタイル", p.style, { opts: Object.entries(LABEL.style) })}${txt("average", "アベレージ", p.average ?? "", { type: "number" })}
        ${txt("notes", "メモ（悩み・目標・来店履歴など）", c.notes, { area: true })}
        <p class="note">この端末のブラウザ内にだけ保存され、外部には送信されません。</p>
        <div class="btnrow"><button class="btn" id="btnDelCust" type="button">このお客様を削除</button></div>
      </div></details>
      <div class="field"><div class="row"><label>ボウラー情報（PAP・球速・回転数・アクシス）</label></div>
        <p class="note">お客様を選ぶと、カード2「ボウラー / PAP」とカード6「投球」に読み込みます。${profDiff ? ` <span class="warn">設計の値が保存内容と${profDiff}項目違います。</span>` : ""}</p>
        <div class="btnrow"><button class="btn" id="btnProfLoad" type="button">読み込む</button><button class="btn${profDiff ? " primary" : ""}" id="btnProfSave" type="button">設計の値を保存</button></div></div>
      <div class="field txt"><div class="row"><label for="measSel">メジャーシート</label><span class="unit">${ms.length}件</span></div>
        <select id="measSel">${ms.map((x, i) => `<option value="${x.id}"${x.id === m.id ? " selected" : ""}>${esc(x.date || "日付なし")}${i === 0 ? "（現在）" : ""}　中${esc(fi(x.spanMiddle))}・薬${esc(fi(x.spanRing))}</option>`).join("")}</select></div>
      <p class="note">スパン・ブリッジ・穴径・深さはカード5「グリップ穴・重量」で編集します。${gripDiff ? ` <span class="warn">カード5の値がこのシートと${gripDiff}項目違います。</span>` : ""}</p>
      <div class="btnrow"><button class="btn" id="btnMeasLoad" type="button">カード5に読み込む</button>
        <button class="btn${gripDiff ? " primary" : ""}" id="btnMeasSave" type="button">カード5の値でこのシートを更新</button>
        <button class="btn" id="btnMeasNew" type="button" title="カード5の値で今日の日付のシートを追加（履歴が残ります）">再測定として追加</button></div>
      <details class="more" id="dMeasInfo"><summary>シートの詳細（グリップ・ピッチ・インサート）</summary><div id="measInfo">
        ${txt("date", "測定日", m.date, { type: "date" })}${txt("fit", "グリップ", m.fit, { opts: Object.entries(LABEL.fit) })}
        ${txt("thumbInsert", "親指 インサート/スラグ", m.thumbInsert)}${txt("thumbPitchFwd", "親指 ピッチ 前後（＋フォワード, in）", m.thumbPitchFwd, { type: "number" })}${txt("thumbPitchLat", "親指 ピッチ 左右（＋手のひら側, in）", m.thumbPitchLat, { type: "number" })}
        ${txt("middleInsert", "中指 インサート", m.middleInsert)}${txt("middlePitchFwd", "中指 ピッチ 前後", m.middlePitchFwd, { type: "number" })}${txt("middlePitchLat", "中指 ピッチ 左右", m.middlePitchLat, { type: "number" })}
        ${txt("ringInsert", "薬指 インサート", m.ringInsert)}${txt("ringPitchFwd", "薬指 ピッチ 前後", m.ringPitchFwd, { type: "number" })}${txt("ringPitchLat", "薬指 ピッチ 左右", m.ringPitchLat, { type: "number" })}
        ${txt("cutNotes", "カット・ベベル・テープ", m.cutNotes, { area: true })}${txt("notes", "その他", m.notes, { area: true })}
        <p class="note">ピッチは記録用です（重量計算は穴をピッチ0として扱います）。</p>
        <div class="btnrow"><button class="btn" id="btnMeasPrint" type="button">メジャーシートを印刷</button>${ms.length > 1 ? `<button class="btn" id="btnMeasDel" type="button">このシートを削除</button>` : ""}</div>
      </div></details>`;
    }
    html += `<details class="more" id="dBackup"><summary>データのバックアップ</summary><div>
        <p class="note">${store.db.customers.length}名・${store.db.balls.length}ボール・${store.db.arsenal.length}アーセナル。データはこのブラウザ内（localStorage）だけに保存され、外部には送信されません。${store.persisted ? "" : ` <span class="warn">この環境では保存できません。書き出しで保存してください。</span>`}</p>
        <div class="btnrow"><button class="btn" id="btnExport" type="button">書き出し（JSON）</button><label class="btn" for="impFile">読み込み</label><input type="file" id="impFile" accept="application/json,.json" hidden></div>
        <label class="sw"><input type="checkbox" id="impReplace"> 読み込み時に今のデータを置き換える</label>
      </div></details>`;
    box.innerHTML = html;

    $("#custSearch").addEventListener("input", e => { ui.search = e.target.value; const pos = e.target.selectionStart; renderCustomer(); const s = $("#custSearch"); s.focus(); s.setSelectionRange(pos, pos); });
    $("#custSel").addEventListener("change", e => selectCustomer(e.target.value || null));
    $("#btnNewCust").addEventListener("click", () => {
      const st = API.getState();
      const n = store.addCustomer({ profile: Object.fromEntries(PROFILE_KEYS.map(k => [k, st[k]])), measures: [Object.fromEntries(GRIP_KEYS.map(k => [k, st[k]]))] });
      ui.customerId = n.id; ui.measureId = null; ui.itemId = null; ui.search = "";
      renderAll(); $("#dCustInfo").open = true; $("#pm_name").focus();
      toast("現在の設計値でお客様を作成しました。氏名を入力してください");
    });
    const demo = $("#btnDemo"); if (demo) demo.addEventListener("click", addDemo);
    $("#btnExport").addEventListener("click", exportData);
    $("#impFile").addEventListener("change", importData);
    if (!c) return;
    bind($("#custInfo"), (k, v) => {
      if (k === "style" || k === "average") store.updateCustomer(c.id, { profile: { [k]: v } });
      else store.updateCustomer(c.id, { [k]: v });
      if (k === "name" || k === "memberNo") { renderCustomer(); renderArsenal(); }
    });
    $("#btnDelCust").addEventListener("click", e => armed(e.currentTarget, "delc", "もう一度押すと削除（アーセナルも削除）", () => {
      store.removeCustomer(c.id); ui.customerId = null; ui.itemId = null; renderAll(); toast("削除しました");
    }));
    $("#btnProfLoad").addEventListener("click", () => { API.apply(S.toDesignerState({ customer: c })); toast("ボウラー情報を読み込みました"); });
    $("#btnProfSave").addEventListener("click", () => {
      const st = API.getState(); store.updateCustomer(c.id, { profile: Object.fromEntries(PROFILE_KEYS.map(k => [k, st[k]])) }); renderCustomer(); toast("ボウラー情報を保存しました");
    });
    const m = c.measures.find(x => x.id === ui.measureId);
    $("#measSel").addEventListener("change", e => { ui.measureId = e.target.value; API.apply(S.toDesignerState({ measure: c.measures.find(x => x.id === ui.measureId) })); renderCustomer(); });
    $("#btnMeasLoad").addEventListener("click", () => { API.apply(S.toDesignerState({ measure: m })); toast("メジャーシートをカード5に読み込みました"); });
    $("#btnMeasSave").addEventListener("click", () => { const st = API.getState(); store.updateMeasure(c.id, m.id, Object.fromEntries(GRIP_KEYS.map(k => [k, st[k]]))); renderCustomer(); toast("メジャーシートを更新しました"); });
    $("#btnMeasNew").addEventListener("click", () => { const st = API.getState(); const n = store.addMeasure(c.id, Object.fromEntries(GRIP_KEYS.map(k => [k, st[k]]))); ui.measureId = n.id; renderCustomer(); toast("再測定として追加しました（前回のシートは履歴に残ります）"); });
    bind($("#measInfo"), (k, v) => { store.updateMeasure(c.id, m.id, { [k]: v }); if (k === "date") renderCustomer(); });
    $("#btnMeasPrint").addEventListener("click", () => printSheet(measureSheetHtml(c, m)));
    const del = $("#btnMeasDel");
    if (del) del.addEventListener("click", e => armed(e.currentTarget, "delm", "もう一度押すと削除", () => { store.removeMeasure(c.id, m.id); ui.measureId = null; renderCustomer(); }));
  }
  function selectCustomer(id) {
    ui.customerId = id; ui.measureId = null; ui.itemId = null; ui.cmp = null; ui.cands = null; ui.target = null;
    const c = customer();
    if (c) API.apply(S.toDesignerState({ customer: c, measure: store.currentMeasure(c) }));
    renderAll();
    if (c) toast(`${c.name || "お客様"}のボウラー情報とメジャーシートを読み込みました`);
  }
  function addDemo() {
    const balls = addSampleBalls();
    const c = store.addCustomer({ name: "見本 太郎", kana: "みほん たろう", memberNo: "0001", notes: "デモ用の架空のお客様です",
      profile: { papOver: 5, papUp: 0.5, speed: 17, rpm: 350, axisRot: 45, axisTilt: 12, style: "tweener", average: 190 } });
    store.addItem(c.id, balls[0].id, { status: "drilled", drill: 70, pinPap: 5, val: 50, pinToCg: 2.5, drilledAt: S.today() });
    store.addItem(c.id, balls[1].id, { status: "drilled", drill: 45, pinPap: 4, val: 40, pinToCg: 3 });
    store.addItem(c.id, balls[2].id, { status: "planned", drill: 50, pinPap: 4.5, val: 45, pinToCg: 3 });
    selectCustomer(c.id);
  }
  function addSampleBalls() {
    const note = "汎用サンプル。実在の製品の値ではありません";
    return [
      { brand: "サンプル", name: "対称・弱め", coreType: "symmetric", rgLow: 2.55, diff: 0.030, intDiff: 0, cover: "パール", boxFinish: "ポリッシュ", muDry: 0.22, notes: note },
      { brand: "サンプル", name: "対称・中", coreType: "symmetric", rgLow: 2.50, diff: 0.045, intDiff: 0, cover: "ハイブリッド", boxFinish: "2000番", muDry: 0.25, notes: note },
      { brand: "サンプル", name: "非対称・強め", coreType: "asymmetric", rgLow: 2.48, diff: 0.054, intDiff: 0.018, cover: "ソリッド", boxFinish: "1500番", muDry: 0.28, notes: note }
    ].map(s => store.addBall(s));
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

  // ===================================================================== card 1: ball catalog
  function renderCatalog() { const box = $("#catalogBox"); keepOpen(box, () => drawCatalog(box)); }
  function drawCatalog(box) {
    const b = ui.ballId ? store.ball(ui.ballId) : null;
    const balls = store.balls();
    box.innerHTML = `
      <div class="field txt"><div class="row"><label for="catSel">ボールカタログ</label><span class="unit">${balls.length}件</span></div>
        <select id="catSel"><option value="">— カタログから選ぶ —</option>${balls.map(x => `<option value="${x.id}"${x.id === ui.ballId ? " selected" : ""}>${esc(ballName(x))}（${LABEL.core[x.coreType]} ${x.rgLow.toFixed(3)} / ${x.diff.toFixed(3)}）</option>`).join("")}</select></div>
      <details class="more" id="dCatInfo"><summary>${b ? "カタログの情報を編集" : "現在のスペックをカタログに登録"}</summary><div id="catInfo">
        ${txt("brand", "メーカー", b ? b.brand : "")}${txt("name", "ボール名", b ? b.name : "")}
        ${txt("cover", "カバー", b ? b.cover : "")}${txt("boxFinish", "箱出し表面", b ? b.boxFinish : "")}${txt("notes", "メモ", b ? b.notes : "", { area: true })}
        <p class="note">コアタイプはこのカード、RG・ディファレンシャルはカード4、カバー摩擦 μ_dry はカード6の値を登録します。</p>
        <div class="btnrow">${b ? `<button class="btn" id="catUpdate" type="button">現在のスペックで上書き</button><button class="btn" id="catDel" type="button">カタログから削除</button>` : ""}
          <button class="btn primary" id="catAdd" type="button">新規登録</button></div><span class="msg" id="catMsg"></span>
      </div></details>`;
    $("#catSel").addEventListener("change", e => {
      ui.ballId = e.target.value || null; const nb = ui.ballId && store.ball(ui.ballId);
      if (nb) { const st = API.getState(); API.apply({ coreType: nb.coreType, ...S.ballSpec(nb, st.weightLb), muDry: nb.muDry }); toast(`${ballName(nb)} のスペックを読み込みました`); }
      renderCatalog(); renderArsenal();
    });
    const form = () => Object.fromEntries([...$("#catInfo").querySelectorAll("[data-k]")].map(el => [el.dataset.k, el.value.trim()]));
    const spec = () => { const st = API.getState(); return { coreType: st.coreType, rgLow: st.rgLow, diff: st.diff, intDiff: st.coreType === "asymmetric" ? st.intDiff : 0, muDry: st.muDry }; };
    $("#catAdd").addEventListener("click", () => {
      const f = form(); if (!f.name) { $("#catMsg").textContent = "ボール名を入力してください"; return; }
      ui.ballId = store.addBall({ ...f, ...spec() }).id; renderCatalog(); renderArsenal(); toast("カタログに登録しました");
    });
    if (!b) return;
    bind($("#catInfo"), (k, v) => { store.updateBall(b.id, { [k]: v }); });
    $("#catUpdate").addEventListener("click", () => { store.updateBall(b.id, { ...form(), ...spec() }); renderCatalog(); renderArsenal(); toast("カタログを更新しました"); });
    $("#catDel").addEventListener("click", e => {
      if (store.db.arsenal.some(a => a.ballId === b.id)) { $("#catMsg").textContent = "アーセナルで使用中のボールは削除できません"; return; }
      armed(e.currentTarget, "delb", "もう一度押すと削除", () => { store.removeBall(b.id); ui.ballId = null; renderCatalog(); renderArsenal(); });
    });
  }

  // ===================================================================== result card: arsenal
  function renderArsenal() { const box = $("#arsenalBody"); keepOpen(box, () => drawArsenal(box)); }
  function drawArsenal(box) {
    const c = customer();
    if (!c) {
      $("#hintArsenal").textContent = "お客様を選ぶと表示";
      box.innerHTML = `<p class="note">カード0でお客様を選ぶと、そのお客様のボール（アーセナル）の一覧、設計への読み込みと保存、軌跡の比較、ドリルシートの印刷ができます。</p>`;
      return;
    }
    const items = store.arsenalOf(c.id).sort((a, b) => ["drilled", "planned", "retired"].indexOf(a.status) - ["drilled", "planned", "retired"].indexOf(b.status));
    const it = item();
    $("#hintArsenal").textContent = `${c.name || "お客様"} · ${items.filter(a => a.status !== "retired").length}球`;
    const st = API.getState();
    const dirty = it ? Object.entries(S.itemFieldsFromDesigner(st)).some(([k, v]) => !near(v, it[k])) : false;
    const curBall = ui.ballId ? store.ball(ui.ballId) : null;
    box.innerHTML = `
      ${items.length ? `<table class="data cmp pick tight"><tr><th>ボール</th><th>状態</th><th>レイアウト</th><th>曲がり</th><th>BP</th></tr>
        ${items.map(a => { const r = a.results; return `<tr data-iid="${a.id}" class="${a.id === ui.itemId ? "cur" : ""}" title="クリックで設計に読み込む">
          <td>${esc(ballName(store.ball(a.ballId)))} <span style="color:var(--faint)">${a.weightLb}lb</span></td><td>${LABEL.status[a.status]}</td><td>${esc(layoutText(a))}</td>
          <td>${r ? fx(r.hookBoards) : "—"}</td><td>${r ? fx(r.breakpointFt, 0) + "ft" : "—"}</td></tr>`; }).join("")}</table>
        <p class="note">行をクリックすると、ボール・個体スペック・レイアウトをカード1〜6に読み込みます。曲がり・BPは最後に保存・比較したときの計算値です。</p>`
        : `<p class="note">まだボールがありません。カード1の「ボールカタログ」でボールを選び、下のボタンで追加してください。</p>`}
      ${it ? `<div class="field"><div class="row"><label>読み込み中: <b>${esc(ballName(store.ball(it.ballId)))}</b> ${it.weightLb} lb</label></div>
          ${dirty ? `<p class="note warn">設計の値が保存内容と違います。</p>` : ""}
          <div class="btnrow"><button class="btn${dirty ? " primary" : ""}" id="arSave" type="button">設計の値を保存</button><button class="btn" id="arSheet" type="button">ドリルシート印刷</button><button class="btn" id="arClose" type="button">読み込みを解除</button></div></div>
        <details class="more" id="dArInfo"><summary>このボールの記録（状態・ドリル日・シリアル・表面・メモ）</summary><div id="arInfo">
          ${txt("status", "状態", it.status, { opts: Object.entries(LABEL.status) })}${txt("drilledAt", "ドリル日", it.drilledAt, { type: "date" })}
          ${txt("serial", "シリアル", it.serial)}${txt("surface", "表面（番手など）", it.surface)}${txt("notes", "メモ", it.notes, { area: true })}
          <div class="btnrow"><button class="btn" id="arDel" type="button">アーセナルから削除</button></div></div></details>` : ""}
      <div class="btnrow"><button class="btn" id="arAdd" type="button"${curBall ? "" : " disabled"}>＋ ${curBall ? esc(ballName(curBall)) + " を" : ""}現在の設計で追加</button></div>
      ${curBall ? "" : `<p class="note">追加するボールはカード1の「ボールカタログ」で選びます（なければ登録）。</p>`}
      <details class="more" id="dArCmp"${ui.cmp ? " open" : ""}><summary>アーセナル比較（役割の重複と隙間）</summary><div>
        <p class="note">予定・ドリル済のボールを、このお客様の投球とカード6のレーン設定で計算して軌跡を重ねます。立ち位置・狙いは固定なので、ボール同士の差として見てください。</p>
        <div class="btnrow"><button class="btn" id="arCmpRun" type="button">比較を計算</button></div>
        <div id="arCmp">${ui.cmp || ""}</div>
      </div></details>`;
    box.querySelectorAll("tr[data-iid]").forEach(tr => tr.addEventListener("click", () => loadItem(tr.dataset.iid)));
    $("#arAdd").addEventListener("click", () => {
      if (!curBall) return;
      const s2 = API.getState();
      const n = store.addItem(c.id, curBall.id, { ...S.itemFieldsFromDesigner(s2), muDry: near(s2.muDry, curBall.muDry) ? null : s2.muDry });
      ui.itemId = n.id; saveResults(n); renderArsenal(); toast("アーセナルに追加しました");
    });
    $("#arCmpRun").addEventListener("click", () => runCompare(c));
    const fill = $("#btnFillGap");
    if (fill) fill.addEventListener("click", () => { renderCandidates(); $("#cardCandidates").scrollIntoView({ behavior: "smooth", block: "start" }); runCandidates(); });
    if (!it) return;
    $("#arSave").addEventListener("click", () => {
      const s2 = API.getState(), b = store.ball(it.ballId);
      store.updateItem(it.id, { ...S.itemFieldsFromDesigner(s2), muDry: b && near(s2.muDry, b.muDry) ? null : s2.muDry });
      saveResults(store.item(it.id)); renderArsenal(); toast("保存しました");
    });
    $("#arSheet").addEventListener("click", () => printSheet(drillSheetHtml(it)));
    $("#arClose").addEventListener("click", () => { ui.itemId = null; renderArsenal(); });
    bind($("#arInfo"), (k, v) => { store.updateItem(it.id, { [k]: v }); if (k === "status") renderArsenal(); });
    $("#arDel").addEventListener("click", e => armed(e.currentTarget, "deli", "もう一度押すと削除", () => { store.removeItem(it.id); ui.itemId = null; renderArsenal(); }));
  }
  function loadItem(id) {
    const it = store.item(id); if (!it) return;
    ui.itemId = id; ui.ballId = it.ballId; ui.cands = null;
    const cur = API.getState(), c = store.customer(it.customerId);
    const st = S.toDesignerState({ customer: c, measure: store.currentMeasure(c), ball: store.ball(it.ballId), item: it });
    API.apply({ ...st, patLen: cur.patLen, patVol: cur.patVol, house: cur.house });
    renderAll();
    toast(`${ballName(store.ball(it.ballId))} を読み込みました`);
  }
  function saveResults(it) {
    try {
      const st = API.getState();
      store.updateItem(it.id, { results: { ...E.summary(E.evaluate(st)), pattern: patternOf(st), at: S.today() } });
    } catch (e) { console.error(e); }
  }

  // ---------------------------------------------------------------- arsenal comparison
  const OVERLAP = 1.5, GAP = 4;
  function runCompare(c) {
    const items = store.arsenalOf(c.id).filter(a => a.status !== "retired" && store.ball(a.ballId));
    if (!items.length) { $("#arCmp").innerHTML = `<p class="note">比較するボールがありません。</p>`; return; }
    $("#arCmp").innerHTML = `<p class="note">計算中…（${items.length}球）</p>`;
    const res = [];
    runQueue(items.map(itemState), (i, ev) => { res[i] = ev; }, () => {
      const pattern = patternOf(API.getState());
      const rows = items.map((it, i) => ({ it, ev: res[i], sum: res[i] ? E.summary(res[i]) : null, color: COLORS[i % COLORS.length] }));
      rows.forEach(r => { if (r.sum) store.updateItem(r.it.id, { results: { ...r.sum, pattern, at: S.today() } }); });
      const series = rows.filter(r => r.ev && r.ev.sim).map(r => ({ label: ballName(store.ball(r.it.ballId)), color: r.color, samples: r.ev.sim.drilled.samples, events: r.ev.sim.drilled.events }));
      const g = gapAnalysis(rows.filter(r => r.sum && !r.sum.gutter));
      if (g.target) ui.target = g.target;
      ui.cmp = legendHtml(series) + laneSvg(series, pattern, c.profile.handedness)
        + `<table class="data cmp tight"><tr><th>ボール</th><th>フレア</th><th>BP</th><th>曲がり</th><th>入射角</th></tr>${rows.map(r => `<tr><td><span class="dot" style="background:${r.color}"></span>${esc(ballName(store.ball(r.it.ballId)))}</td>`
          + (r.sum ? `<td>${fx(r.sum.flarePerRev, 2)}″</td><td>${fx(r.sum.breakpointFt, 0)}ft</td><td>${r.sum.gutter ? "ガター" : fx(r.sum.hookBoards) + "枚"}</td><td>${fx(r.sum.entryAngle)}°</td>` : `<td colspan="4">計算エラー</td>`) + `</tr>`).join("")}</table>` + g.html;
      renderArsenal(); renderCandidates();
    });
  }
  function gapAnalysis(rows) {
    if (rows.length < 2) return { html: `<p class="note">2球以上で役割の重複と隙間を判定します。</p>`, target: null };
    const s = rows.slice().sort((a, b) => a.sum.hookBoards - b.sum.hookBoards);
    const name = r => esc(ballName(store.ball(r.it.ballId)));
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
      <p class="note">現在のレイアウトと代表的なDual Angleレイアウトを、いまの設計（ボール・グリップ・投球・レーン）で比較します。目標を入れると近い順に並べます（曲がり1枚 ＝ BP 4 ft として合算。USBCの警告・ガターは減点）。</p>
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
        + legendHtml(series) + laneSvg(series, patternOf(base), base.handedness)
        + `<p class="note">⚠はUSBC規定・ピンバッファなどの警告（マウスを重ねると内容）。「適用」でカード3のレイアウトに反映します。アーセナルのボールを読み込み中なら、アーセナルの「設計の値を保存」で記録できます。</p>`;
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
    const P = { ...LS.DEFAULT_PATTERN, length: pattern.patLen, volume: pattern.patVol, house: pattern.house === "house" };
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
  function measureRows(m) {
    const pitch = (f, l) => `${L.formatInches(+f || 0, { plus: true })} / ${L.formatInches(+l || 0, { plus: true })}`;
    return row("測定日", m.date) + row("グリップ", LABEL.fit[m.fit] || m.fit)
      + row("スパン 中指 / 薬指", `${fi(m.spanMiddle)} / ${fi(m.spanRing)}`) + row("ブリッジ", fi(m.bridge))
      + row("親指 径 / 深さ", `${(+m.thumbDia).toFixed(3)}″ / ${fi(m.thumbDepth)}`) + row("親指 ピッチ 前後 / 左右", pitch(m.thumbPitchFwd, m.thumbPitchLat)) + row("親指 インサート", m.thumbInsert || "—")
      + row("中指 径 / 深さ", `${(+m.fingerDia).toFixed(3)}″ / ${fi(m.fingerDepth)}`) + row("中指 ピッチ", pitch(m.middlePitchFwd, m.middlePitchLat)) + row("中指 インサート", m.middleInsert || "—")
      + row("薬指 径 / 深さ", `${(+m.ringDia).toFixed(3)}″ / ${fi(m.ringDepth)}`) + row("薬指 ピッチ", pitch(m.ringPitchFwd, m.ringPitchLat)) + row("薬指 インサート", m.ringInsert || "—")
      + (m.cutNotes ? row("カット等", m.cutNotes) : "") + (m.notes ? row("メモ", m.notes) : "");
  }
  function measureSheetHtml(c, m) {
    return `<h1>メジャーシート</h1><p>${esc(c.name)} 様${c.memberNo ? "（会員番号 " + esc(c.memberNo) + "）" : ""} · ${c.profile.handedness === "left" ? "左投げ" : "右投げ"}</p><table>${measureRows(m)}</table>`;
  }
  function drillSheetHtml(it) {
    const c = store.customer(it.customerId), b = store.ball(it.ballId), m = store.currentMeasure(c), p = c.profile;
    let ev = null;
    try { ev = E.evaluate(itemState(it)); } catch (e) { console.error(e); }
    const s = ev ? E.summary(ev) : null, d = ev && ev.layout.derived, spec = S.ballSpec(b || {}, it.weightLb);
    return `<h1>ドリルシート</h1><p>${esc(c.name)} 様${c.memberNo ? "（会員番号 " + esc(c.memberNo) + "）" : ""} · 作成日 ${esc(S.today())}</p>
      <div class="cols"><div><h2>ボール</h2><table>${row("ボール", ballName(b))}${row("重量 / シリアル", `${it.weightLb} lb / ${it.serial || "—"}`)}
        ${row("コア / RG / Diff / 中間Diff", `${LABEL.core[b ? b.coreType : "symmetric"]} / ${fx(spec.rgLow, 3)} / ${fx(spec.diff, 3)} / ${fx(spec.intDiff, 3)}`)}
        ${row("PIN–CG / CGの向き / PIN–MB", `${fi(it.pinToCg)} / ${Math.round(it.cgAngle)}° / ${fi(it.pinToMb)}`)}${row("トップウェイト", `${it.topWeight} oz`)}${row("表面", it.surface || (b && b.boxFinish) || "—")}</table>
        <h2>レイアウト（Dual Angle）</h2><table>${row("レイアウト", layoutText(it))}${row("PAP", `${fi(p.papOver)} → ${fi(Math.abs(p.papUp))} ${p.papUp >= 0 ? "↑" : "↓"}（${p.handedness === "left" ? "左" : "右"}投げ）`)}
        ${d ? row("ピンバッファ / PIN–GC", `${fi(d.pinBuffer)} / ${fi(d.pinToGc)}`) : ""}</table></div>
        <div><h2>グリップ</h2><table>${m ? measureRows(m) : ""}</table></div></div>
      ${s ? `<h2>予測（ドリル後）</h2><table>${row("RG / Diff / 中間Diff", `${s.rgLow.toFixed(3)} / ${s.diff.toFixed(3)} / ${s.intDiff.toFixed(3)}`)}
        ${row("静的重量 トップ / サイド / フィンガー", `${fx(s.top, 2)} / ${fx(s.side, 2)} / ${fx(s.finger, 2)} oz`)}${row("フレア（1回転あたり）", `${fx(s.flarePerRev, 2)}″`)}
        ${row("ブレイクポイント / 曲がり幅 / 入射角", `${fx(s.breakpointFt, 0)} ft・${fx(s.breakpointBoard)}枚 / ${fx(s.hookBoards)}枚 / ${fx(s.entryAngle)}°`)}
        ${row("チェック", ev.warnings.filter(w => w.level === "warn").map(w => w.text).join(" / ") || "USBC規定の範囲内")}</table>` : ""}
      ${it.notes ? `<h2>メモ</h2><p>${esc(it.notes)}</p>` : ""}
      <p class="sign">ドリル担当 ＿＿＿＿＿＿　　確認 ＿＿＿＿＿＿　　ドリル日 ${esc(it.drilledAt || "＿＿＿＿")}</p>`;
  }

  // ===================================================================== wiring
  function renderAll() { renderCustomer(); renderCatalog(); renderArsenal(); renderCandidates(); }
  // Keep the "differs from the saved values" notes current while the designer is edited.
  let syncTimer = 0;
  API.onUpdate(kind => {
    if (kind !== "model" || !ui.customerId) return;
    clearTimeout(syncTimer);
    syncTimer = setTimeout(() => {
      const a = document.activeElement;
      if (a && (a.closest("#customerBody") || a.closest("#arsenalBody"))) return; // don't redraw under the cursor
      renderCustomer(); renderArsenal();
    }, 300);
  });
  renderAll();
  window.ProShop = { store, ui, selectCustomer, loadItem };
})();
