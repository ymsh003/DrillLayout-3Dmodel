/* DrillLayout 3D — UI, 3D view and 2D layout map. Geometry lives in layout-core.js. */
(function () {
  "use strict";
  const L = window.DrillLayout;
  const D = window.DrillPhysics;
  const MS = window.MeasureSheet;
  const LS = window.LaneSim;
  const { add, sub, scale, dot, cross, normalize, rotate } = L.vec;
  const $ = sel => document.querySelector(sel);
  const css = name => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

  // ================================================================= state
  // Shared with the management screens (js/evaluate.js), so both use one definition.
  const DEFAULTS = { ...window.Evaluate.DEFAULTS };
  const state = { ...DEFAULTS };
  const layers = { core: true, construction: true, rings: false, polhode: false, holes: true, spans: true, drilled: false, track: false, back: true, labels: true };
  let model = null; // computed result

  // ================================================================= field definitions
  const F = (o) => o;
  const KMH = 1.609344; // display factor: km/h per mph
  const FIELDS = {
    layout: [
      F({ key: "drill", label: "ドリルアングル", kind: "deg", min: 0, max: 120, step: 1, band: [10, 90],
          sub: () => state.coreType === "asymmetric" ? "PIN点で PIN→MB線 と PIN→PAP線 のなす角" : "PIN点で PIN→CG線 と PIN→PAP線 のなす角" }),
      F({ key: "pinPap", label: "PIN-PAP距離", kind: "in", min: 0, max: 6.75, step: 1 / 16,
          sub: () => "フレア量を決める。3 3/8″で慣性的な軸移動が最大" }),
      F({ key: "val", label: "VAL角", kind: "deg", min: 0, max: 120, step: 1, band: [20, 70],
          sub: () => "PAP点で PIN–PAP線 と VAL（上向き）のなす角" })
    ],
    bowler: [
      F({ key: "papOver", label: "PAP左右", kind: "in", min: -7, max: 7, step: 1 / 16, band: [3.5, 6.5], dir: "hand" }),
      F({ key: "papUp", label: "PAP上下", kind: "in", min: -3, max: 3, step: 1 / 16, signed: true, dir: ["↑", "↓"] })
    ],
    // The measure sheet (spans, grips, thumb, depths, pitches, PAP) is edited in js/sheet-ui.js.
    gripMore: [
      F({ key: "density", label: "穴部分の密度", kind: "num", min: 0.8, max: 2.0, step: 0.05, digits: 2, unitLabel: "g/cm³",
          note: () => "既定 1.0：USBCバランスホール実測（RG +0.009–0.011″）に較正。インサートは 1.15 g/cm³ で戻します" })
    ],
    weight: [
      F({ key: "weightLb", label: "重量", kind: "num", min: 10, max: 16, step: 1, digits: 0, unitLabel: "lb" })
    ],
    ball: [
      F({ key: "topWeight", label: "トップウェイト", kind: "num", min: 0, max: 6, step: 0.125, digits: 2, unitLabel: "oz", band: [0, 5], bandLabel: "USBC上限",
          sub: () => "箱表示の値（ドリル前）。CGマーク方向の静的重量" }),
      F({ key: "circumference", label: "円周", kind: "num", min: 26.70, max: 27.00, step: 0.01, digits: 2, unit: "in", band: [26.704, 27.002], bandLabel: "USBC",
          note: () => `直径 ${(state.circumference / Math.PI).toFixed(3)}″（USBC 8.500″–8.595″）` }),
      F({ key: "pinToCg", label: "ピンアウト", kind: "in", min: 0, max: 6.75, step: 1 / 16, band: [1.5, 6.75],
          note: () => state.coreType === "symmetric" && state.pinToCg < 1.5 ? `<span class="warn">MoRichは1½″以上を前提</span>` : "",
          sub: () => "PINからCGマークまでの球面距離" }),
      F({ key: "pinToMb", label: "PIN-MB距離", kind: "in", min: 1, max: 6.75, step: 1 / 16, asym: true,
          sub: () => "PINからMBマークまでの球面距離。MBは非対称コアの高RG軸（質量の偏り）の向きを示す刻印" })
    ],
    cg: [
      F({ key: "cgAngle", label: "CGの向き", kind: "deg", min: -180, max: 180, step: 1, asym: true, mode: "angle",
          sub: () => "PIN点でPIN→MB線から測った角度（外側から見て反時計回り＋）" }),
      F({ key: "cgToMb", label: "CG-MB距離", kind: "in", min: 0.25, max: 9, step: 1 / 16, asym: true, mode: "measured",
          sub: () => "CGマークからMBマークまでの球面距離" })
    ],
    marks: [
      F({ key: "pinErr", label: "低RG軸のずれ", kind: "in", min: 0, max: 1.5, step: 1 / 16, band: [0, 1], bandLabel: "USBC許容",
          sub: () => "USBC: 低RG軸はPIN中心から半径1″以内（パンケーキ型コアは例外）" }),
      F({ key: "pinErrDir", label: "ずれの向き", kind: "deg", min: -180, max: 180, step: 5,
          sub: () => "PIN点で基準線（PIN→MB／PIN→CG）から測った角度。外側から見て反時計回り＋" }),
      F({ key: "psaErr", label: "高RG軸のずれ", kind: "in", min: 0, max: 2, step: 1 / 16, band: [0, 1.5], bandLabel: "USBC許容", asym: true,
          sub: () => "USBC: 高RG軸はMB（PSA）マーク中心から半径1.5″以内" }),
      F({ key: "psaErrDir", label: "ずれの向き ", kind: "deg", min: -180, max: 180, step: 5, asym: true })
    ],
    physics: [
      F({ key: "rgLow", label: "RG", sub: () => "低RG軸（PIN軸）まわりのRG。メーカー公表値（ドリル前）", kind: "num", min: 2.40, max: 2.85, step: 0.001, digits: 3, unit: "in", band: [2.46, 2.80] }),
      F({ key: "diff", label: "トータルDiff", sub: () => "トータルディファレンシャル（高RG − 低RG）", kind: "num", min: 0, max: 0.08, step: 0.001, digits: 3, unit: "in", band: [0, 0.06], bandLabel: "USBC上限" }),
      F({ key: "intDiff", label: "中間Diff", sub: () => "中間ディファレンシャル（非対称コア）", kind: "num", min: 0, max: 0.03, step: 0.001, digits: 3, unit: "in", asym: true })
    ],
    // Delivery: saved with the measure sheet
    delivery: [
      F({ key: "speed", label: "球速", kind: "num", min: 16, max: 38, step: 0.5, digits: 1, unitLabel: "km/h", k: KMH }), // stored in mph
      F({ key: "rpm", label: "回転数", kind: "num", min: 100, max: 650, step: 5, digits: 0, unitLabel: "rpm" }),
      F({ key: "axisRot", label: "アクシスローテーション", kind: "deg", min: 0, max: 90, step: 1,
          sub: () => "回転軸を<b>上から見た</b>向き（進行方向に対する横向きの角度）。0° = 縦回転、90° = 真横の回転" }),
      F({ key: "axisTilt", label: "アクシスティルト", kind: "deg", min: 0, max: 45, step: 1,
          sub: () => "回転軸を<b>後ろから見た</b>傾き（水平からの角度）。0° = 水平、大きいほどスピナー" }),
      F({ key: "release", label: "リリース位置", kind: "num", min: 3, max: 39, step: 0.5, digits: 1, unitLabel: "枚目" }),
      F({ key: "launch", label: "投射角（外向き）", kind: "num", min: -8, max: 14, step: 0.1, digits: 1, unitLabel: "°" })
    ]
  };
  const PRESETS = [
    { drill: 10, pinPap: 4, val: 20, label: "10° × 4″ × 20°" },
    { drill: 50, pinPap: 5, val: 45, label: "50° × 5″ × 45°" },
    { drill: 90, pinPap: 5, val: 70, label: "90° × 5″ × 70°" }
  ];

  // ================================================================= field builder
  const fieldEls = {};
  function dirSyms(f) {
    if (f.dir === "hand") return state.handedness === "left" ? ["←", "→"] : ["→", "←"];
    return f.dir;
  }
  function fmtField(f, v) {
    if (f.dir) {
      const [pos, neg] = dirSyms(f);
      return `${L.formatInches(Math.abs(v), { unit: false })} ${v < 0 ? neg : pos}`;
    }
    if (f.kind === "in") return L.formatInches(v, { plus: f.signed });
    if (f.kind === "deg") return `${v > 0 ? "+" : ""}${Math.round(v)}°`.replace("-", "−");
    const u = f.unit === "in" ? " in" : f.unitLabel ? ` ${f.unitLabel}` : "";
    return v.toFixed(f.digits ?? 2) + u;
  }
  function parseField(f, text) {
    let t = String(text).trim();
    let sign = 1;
    if (f.dir) {
      const [pos, neg] = dirSyms(f);
      if (t.includes(neg)) sign = -1;
      t = t.split(pos).join("").split(neg).join("");
    }
    t = t.replace(/(km\/h|in|lb|oz|mph|rpm|ft|枚目|g\/cm³|×|°|″|")/g, "").trim();
    if (f.kind === "in") { const v = L.parseInches(t); return Number.isFinite(v) ? sign * v : NaN; }
    const v = parseFloat(t.replace(/[−–]/g, "-"));
    return Number.isFinite(v) ? sign * v : NaN;
  }
  // Every numeric item is a one-line "label … dropdown" row: the options run from
  // min to max in the item's step, so a value is picked rather than dragged.
  const keyOfV = v => (Math.round(v * 1e6) / 1e6).toString();
  function optionValues(f) {
    const n = Math.round((f.max - f.min) / f.step);
    const out = [];
    for (let i = 0; i <= n; i++) out.push(+(f.min + i * f.step).toFixed(6));
    return out;
  }
  function fillOptions(el) {
    const { f, sel } = el;
    const sig = f.dir ? state.handedness : "";
    if (el.sig === sig && sel.options.length) return;
    el.sig = sig;
    sel.innerHTML = optionValues(f).map(v => {
      const out = f.band && (v < f.band[0] - 1e-9 || v > f.band[1] + 1e-9);
      return `<option value="${keyOfV(v)}">${fmtField(f, v)}${out ? "（範囲外）" : ""}</option>`;
    }).join("");
  }
  function buildFields(container, list) {
    for (const f of list) {
      const wrap = document.createElement("div");
      wrap.className = "ctl";
      if (f.asym) wrap.dataset.asym = "1";
      if (f.mode) wrap.dataset.mode = f.mode;
      const id = "f_" + f.key;
      wrap.innerHTML = `
        <label class="frow" for="${id}"><span class="n">${f.label}</span><select class="fsel" id="${id}"></select></label>
        <p class="fnote"></p>`;
      container.appendChild(wrap);
      const sel = wrap.querySelector("select");
      sel.addEventListener("change", () => { const v = +sel.value; if (Number.isFinite(v)) set(f.key, Math.min(f.max, Math.max(f.min, v)) / (f.k || 1)); });
      fieldEls[f.key] = { f, wrap, sel, sub: wrap.querySelector(".fsub"), note: wrap.querySelector(".fnote"), sig: null };
    }
  }
  function syncFields() {
    const asym = state.coreType === "asymmetric";
    const measured = asym && state.cgInput === "measured";
    for (const el of Object.values(fieldEls)) {
      const { f, wrap, sel, sub, note } = el;
      const v = state[f.key] * (f.k || 1);
      fillOptions(el);
      const k = keyOfV(v);
      let off = sel.querySelector("option[data-off]");
      if (![...sel.options].some(o => o.value === k && !o.dataset.off)) { // a value off the step grid (e.g. a catalog value)
        if (!off) { off = document.createElement("option"); off.dataset.off = "1"; sel.prepend(off); }
        off.value = k; off.textContent = fmtField(f, v);
      } else if (off) off.remove();
      if (document.activeElement !== sel) sel.value = k;
      const outside = f.band && (v < f.band[0] - 1e-9 || v > f.band[1] + 1e-9);
      sel.classList.toggle("out", !!outside);
      const n = f.note ? f.note() : "";
      note.innerHTML = outside ? `<span class="warn">${f.bandLabel || "推奨"} ${fmtField(f, f.band[0])} – ${fmtField(f, f.band[1])} の範囲外</span>${n ? "　" + n : ""}` : n;
      note.style.display = note.innerHTML ? "" : "none";
      if (sub) sub.innerHTML = f.sub();
      const thumb = MS.hasThumbHole(state);
      const hide = (f.asym && !asym) || (f.mode === "angle" && measured) || (f.mode === "measured" && !measured)
        || (f.thumb && !thumb) || (f.noThumb && thumb);
      wrap.style.display = hide ? "none" : "";
    }
    document.querySelectorAll("[data-asym]:not(.ctl), .ctl-s[data-asym]").forEach(el => {
      el.style.display = !asym || (el.dataset.measured && !measured) ? "none" : "";
    });
    document.querySelectorAll("select[data-bind]").forEach(sel => { sel.value = String(state[sel.dataset.bind]); });
  }

  function set(key, value) {
    if (state[key] === value) return;
    // switching to measured input: start from the CG–MB distance of the current angle
    if (key === "cgInput" && value === "measured" && model && model.cgTriangle) {
      state.cgToMb = Math.round(model.cgTriangle.cgToMb * 16) / 16;
      state.cgSide = model.cgAngle < 0 ? -1 : 1;
    }
    state[key] = value;
    update();
  }

  // ================================================================= compute
  function compute() {
    // Geometry + drilled specs come from the shared evaluator (js/evaluate.js), so the
    // designer, the arsenal comparison and the layout candidates use one calculation.
    const c = window.Evaluate.core(state);
    const { R, layout, M, Fr } = c;
    const spin = L.spinDynamics(layout.pap, Fr, M, R);
    const curve = L.flareCurve(Fr.low, L.tangentToward(Fr.low, layout.pap), Fr, M, R, 90);
    const maxMig = curve.reduce((a, b) => (b.migrationPerRev > a.migrationPerRev ? b : a));
    return { ...c, spin, curve, maxMig, polhode: null };
  }

  // ================================================================= lane simulation (debounced)
  let sim = null, simTimer = 0;
  function simInputs() {
    const m = model, lay = m.layout, d = m.drill;
    const shot = { speedMph: state.speed, axisRotation: state.axisRot, axisTilt: state.axisTilt, launchAngle: state.launch, releaseBoard: state.release };
    const pattern = window.Evaluate.patternOf(state);
    const common = { handedness: state.handedness, pattern, cover: { enabled: state.cover }, dt: 5e-4, sampleEvery: 4 };
    const c0 = lay.cg ? scale(lay.cg, state.topWeight * m.R / d.massBefore) : [0, 0, 0];
    return {
      box: { ...common, shot: { ...shot, rpm: state.rpm },
        ball: { radiusIn: m.R, massOz: d.massBefore, inertia: d.inertiaBefore, cgOffsetIn: c0, pap: lay.pap, gc: lay.gripCenter } },
      drilled: { ...common, shot: { ...shot, rpm: m.rpmDrilled },
        ball: { radiusIn: m.R, massOz: d.massAfter, inertia: d.inertia, cgOffsetIn: d.cgOffset, pap: lay.pap, gc: lay.gripCenter } }
    };
  }
  const SPAT_FT = window.Evaluate.SPAT_FT;

  // ----------------------------------------------------------------- strike line proposal
  // Where to stand and aim so this ball enters the pocket (17.5 board) at the target
  // entry angle. The search (Evaluate.strikePlanner) runs a few simulations per
  // release board; the steps run between frames so the page stays responsive.
  let strikeJob = 0, strike = null, strikeKey = "";
  function scheduleStrike() {
    const { release, launch, ...rest } = state;
    const key = JSON.stringify(rest);
    if (key === strikeKey && strike) return;
    strikeKey = key;
    const job = ++strikeJob;
    if (document.body.dataset.tab !== "sim") { strike = null; renderStrike("pending"); return; }
    renderStrike("busy");
    setTimeout(() => runStrike(job), 400);
  }
  async function runStrike(job) {
    const P = window.Evaluate.strikePlanner(state);
    const rows = [];
    for (const r of P.rels) {
      await new Promise(res => setTimeout(res, 0));
      if (job !== strikeJob) return;
      const row = P.rowAt(r, false); if (row) rows.push(row);
    }
    const rel = P.pick(rows);
    await new Promise(res => setTimeout(res, 0));
    if (job !== strikeJob) return;
    const best = rel == null ? null : (P.rowAt(rel, true) || P.rowAt(Math.round(rel), true));
    strike = { best, rows, pocket: P.pocket, exitTarget: P.exitTarget, exitFt: P.exitFt, band: P.band };
    renderStrike();
  }
  document.querySelectorAll('[data-tab="sim"],[data-go="sim"]').forEach(b => b.addEventListener("click", () => setTimeout(() => { if (!strike) scheduleStrike(); }, 0)));
  // Top view of the proposed line: lane 0–60 ft (left→right), boards counted from the
  // bowling-hand gutter (1 at the bottom). Oil from the pattern's own load data.
  const SC = { line: "#5fd3ad", spat: "#ffd84d", exit: "#ff9f43", bp: "#4cc2ff", pocket: "#e7edf4" };
  function strikeSvg(st, b) {
    const W = 380, H = 168, pl = 20, pr = 8, pt = 8, pb = 18;
    const X = ft => pl + ft / 60 * (W - pl - pr), Y = bd => pt + (H - pt - pb) * (1 - bd / 39);
    const P = { ...LS.DEFAULT_PATTERN, ...window.Evaluate.patternOf(state) }, hand = state.handedness;
    let oil = "";
    for (let i = 0; i < 60; i++) for (let j = 0; j < 13; j++) {
      const bd = (j + 0.5) * 3, u = LS.oilAt(i + 0.5, (hand === "left" ? 39 - bd : bd) * LS.BOARD, P);
      if (u > 0) oil += `<rect x="${X(i).toFixed(1)}" y="${Y((j + 1) * 3).toFixed(1)}" width="${(X(1) - X(0) + .6).toFixed(1)}" height="${(Y(0) - Y(3) + .6).toFixed(1)}" fill="rgba(76,194,255,${Math.min(.55, u / 40).toFixed(2)})"/>`;
    }
    const arrows = [5, 10, 15, 20, 25, 30, 35].map(bd => `<path d="M${X(14.2)} ${Y(bd) - 3}L${X(16)} ${Y(bd)}L${X(14.2)} ${Y(bd) + 3}Z" fill="rgba(231,237,244,.35)"/>`).join("");
    const path = b.samples.filter((_, i) => i % 2 === 0).map((p, i) => `${i ? "L" : "M"}${X(p.x).toFixed(1)} ${Y(p.board).toFixed(1)}`).join("");
    const dot = (x, bd, c, r = 4) => `<circle cx="${X(x).toFixed(1)}" cy="${Y(bd).toFixed(1)}" r="${r}" fill="${c}" stroke="#0b0f14" stroke-width="1.2"/>`;
    const tgt = strike.exitTarget != null ? `<circle cx="${X(strike.exitFt)}" cy="${Y(strike.exitTarget)}" r="6" fill="none" stroke="${SC.exit}" stroke-width="1.5" stroke-dasharray="2 2"/>` : "";
    const ticks = [0, 15, 30, 45].map(f => `<text x="${X(f)}" y="${H - 5}" text-anchor="middle">${f}</text>`).join("") + `<text x="${X(60)}" y="${H - 5}" text-anchor="end">60 ft</text>`
      + [5, 20, 35].map(bd => `<text x="${pl - 3}" y="${Y(bd) + 3}" text-anchor="end">${bd}</text>`).join("");
    return `<svg class="lane-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="提案ラインを上から見た図">
      <rect x="${X(0)}" y="${Y(39)}" width="${X(60) - X(0)}" height="${Y(0) - Y(39)}" fill="#2a2116"/>${oil}${arrows}
      <line x1="${X(P.length)}" y1="${Y(39)}" x2="${X(P.length)}" y2="${Y(0)}" stroke="rgba(76,194,255,.7)" stroke-dasharray="3 3"/>
      <rect x="${X(0)}" y="${Y(39)}" width="${X(60) - X(0)}" height="${Y(0) - Y(39)}" fill="none" stroke="rgba(231,237,244,.3)"/>
      <g fill="#8a98aa" font-size="9">${ticks}</g>
      <path d="${path}" fill="none" stroke="${SC.line}" stroke-width="2.2" stroke-linecap="round"/>
      ${tgt}${dot(0, b.release, SC.line)}${dot(SPAT_FT, b.spat, SC.spat)}${b.exit != null ? dot(b.exitFt, b.exit, SC.exit) : ""}${dot(b.bp.x, b.bp.board, SC.bp)}${dot(60, strike.pocket, SC.pocket, 3.5)}
    </svg>`;
  }
  // Entry angle on a 0–8° scale with the USBC 4–6° band.
  function entryGauge(e, band) {
    const W = 380, H = 34, X = v => 10 + Math.max(0, Math.min(8, v)) / 8 * (W - 20), ok = e >= band[0] && e <= band[1];
    return `<svg class="lane-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="入射角 ${e.toFixed(1)}°">
      <rect x="${X(0)}" y="10" width="${X(8) - X(0)}" height="8" rx="4" fill="#1c2430"/>
      <rect x="${X(band[0])}" y="10" width="${X(band[1]) - X(band[0])}" height="8" fill="rgba(95,211,173,.45)"/>
      <path d="M${X(e)} 21L${X(e) - 5} 30L${X(e) + 5} 30Z" fill="${ok ? "#5fd3ad" : "#ff9f43"}"/>
      <rect x="${X(e) - 1.5}" y="6" width="3" height="16" fill="${ok ? "#5fd3ad" : "#ff9f43"}"/>
      <g fill="#8a98aa" font-size="9">${[0, 2, 4, 6, 8].map(v => `<text x="${X(v)}" y="8" text-anchor="middle" dy="-0">${v}°</text>`).join("")}</g>
    </svg>`;
  }
  function renderStrike(mode) {
    const box = $("#strikeBox"); if (!box) return;
    if (mode === "busy") { box.innerHTML = `<p class="note">計算中…</p>`; return; }
    if (mode === "pending" || !strike) { box.innerHTML = `<div class="btnrow"><button class="btn" type="button" id="btnStrikeRun">提案を計算</button></div>`; $("#btnStrikeRun").onclick = () => { strikeJob++; renderStrike("busy"); runStrike(strikeJob); }; return; }
    const b = strike.best, r0 = v => Math.round(v);
    if (!b) { box.innerHTML = `<p class="note warn">この投球・オイルでは、ガターに頼らずポケット（${strike.pocket}枚目）へ届くラインがありません。</p>`; return; }
    const ok = b.entry >= strike.band[0] && b.entry <= strike.band[1];
    const key = (c, t, v) => `<span><i style="background:${c}"></i>${t} <b>${v}</b></span>`;
    box.innerHTML = strikeSvg(state, b)
      + `<div class="lane-legend sk">
        ${key(SC.line, "リリース", `${r0(b.release)}枚目`)}
        ${key(SC.spat, "スパット", `${r0(b.spat)}枚目`)}
        ${b.exit != null ? key(SC.exit, "オイル出口", `${r0(b.exit)}枚目${strike.exitTarget != null ? `（目安 ${strike.exitTarget}）` : ""}`) : ""}
        ${key(SC.bp, "ブレイク", `${r0(b.bp.x)}ft・${r0(b.bp.board)}枚目`)}
      </div>
      <div class="sk-entry"><span>入射角 <b class="${ok ? "" : "warn"}">${b.entry.toFixed(1)}°</b></span>${entryGauge(b.entry, strike.band)}</div>
      ${ok ? "" : `<p class="note warn">推奨（緑：4–6°）より${b.entry < strike.band[0] ? "浅い角度です。このボール・投球ではピンアクションが弱くなりやすいライン" : "深い角度です。曲がりすぎて割れ（スプリット）が出やすいライン"}です。</p>`}
      <div class="btnrow"><button class="btn primary" type="button" id="btnStrikeUse">このラインで投げる</button>${window.ProShop ? `<button class="btn" type="button" id="btnStrikePrint">提案シートを印刷</button>` : ""}</div>`;
    const pr = $("#btnStrikePrint"); if (pr) pr.onclick = () => window.ProShop.printProposal(strike);
    $("#btnStrikeUse").onclick = () => {
      Object.assign(state, { release: b.release, launch: Math.round(b.launch * 100) / 100 });
      update();
      setTimeout(() => { if (laneView) { laneView.seek(0); laneView.play(); } window.scrollTo({ top: 0, behavior: "smooth" }); }, 500);
    };
  }

  function scheduleSim() {
    clearTimeout(simTimer);
    $("#laneStatus").textContent = "計算中…";
    simTimer = setTimeout(runSim, 140);
  }
  let tol = null;
  function runTolerance() {
    const m = model, asym = state.coreType === "asymmetric";
    tol = D.markTolerance({
      layout: m.layout, rgLow: state.rgLow, differential: state.diff, intermediateDifferential: asym ? state.intDiff : 0,
      weightLb: state.weightLb, topWeightOz: state.topWeight, densityGcc: state.density, grip: m.grip,
      holesPrecomputed: m.drill.holesPrecomputed, ...m.markRefs
    });
    updateTolerancePanel();
  }
  function runSim() {
    try { runTolerance(); } catch (err) { console.error(err); }
    const inp = simInputs();
    try {
      sim = { box: LS.simulateShot(inp.box), drilled: LS.simulateShot(inp.drilled), pattern: inp.box.pattern };
      $("#laneStatus").textContent = "";
    } catch (err) {
      sim = null;
      $("#laneStatus").textContent = "計算エラー";
      console.error(err);
    }
    drawLane();
    updateLaneView();
    updateLaneTable();
    requestDraw();
    emit("sim");
  }

  function physicsWarnings() {
    const out = [];
    const U = L.USBC;
    const dia = state.circumference / Math.PI;
    if (dia < U.diameterMin - 1e-6 || dia > U.diameterMax + 1e-6) out.push({ level: "warn", text: `直径 ${dia.toFixed(3)}″ がUSBC規格 8.500″–8.595″ の外です` });
    if (state.weightLb > U.weightMaxLb) out.push({ level: "warn", text: `重量 ${state.weightLb} lb がUSBC上限 16.00 lb を超えています` });
    const rgHigh = state.rgLow + state.diff;
    if (state.weightLb >= U.physicalSpecMinWeightLb) {
      if (state.rgLow < U.rgMin || rgHigh > U.rgMax) out.push({ level: "warn", text: `RG（${state.rgLow.toFixed(3)}″–${rgHigh.toFixed(3)}″）がUSBC規格 2.447″–2.813″ の外です` });
      if (state.diff > U.differentialMax + 1e-9) out.push({ level: "warn", text: `ディファレンシャル ${state.diff.toFixed(3)}″ がUSBC上限 0.060″ を超えています` });
    } else {
      out.push({ level: "info", text: `${state.weightLb} lb：RG・ディファレンシャル・摩擦係数のUSBC規格は13 lb以上のボールに適用されます` });
    }
    if (state.weightLb <= U.gripExemptMaxLb) out.push({ level: "info", text: "12 lb以下のボールはグリップ穴の規定（指・親指で必ず使用）の対象外です" });
    if (state.coreType === "asymmetric") {
      if (state.intDiff <= U.psaMarkForbiddenIntDiff) out.push({ level: "info", text: "中間ディファレンシャル ≤ 0.003″ はUSBC上MB（PSA）マークを付けられません（実質対称コア）。対称コアとして扱うのが妥当です" });
      else if (state.intDiff < U.psaMarkRequiredIntDiff) out.push({ level: "info", text: "中間ディファレンシャル 0.004″–0.009″：MB（PSA）マークは任意です（付いていないボールもあります）" });
      if (state.intDiff > state.diff) out.push({ level: "warn", text: "中間ディファレンシャルがトータルディファレンシャルを超えています" });
      if (state.psaErr > U.psaToMarkMax + 1e-9) out.push({ level: "warn", text: `高RG軸とMBマークのずれ ${L.formatInches(state.psaErr)} がUSBC許容 1.5″ を超えています` });
    }
    if (state.pinErr > U.pinToLowRgAxisMax + 1e-9) out.push({ level: "warn", text: `低RG軸とPINのずれ ${L.formatInches(state.pinErr)} がUSBC許容 1″ を超えています（パンケーキ型コアを除く）` });
    if (state.pinErr > 0 || state.psaErr > 0) out.push({ level: "info", text: "マークのずれを入力中：作図はマーク基準、RG・フレア・レーン計算は実際の軸で行っています" });
    return out;
  }

  // ================================================================= camera
  let cam = null;            // 3x3 rows: view x, y, z expressed in ball frame
  let zoom = 1;
  let anim = null;
  const mat = {
    mulV: (m, v) => [dot(m[0], v), dot(m[1], v), dot(m[2], v)],
    mul: (a, b) => { // a·b, rows representation
      const bt = [[b[0][0], b[1][0], b[2][0]], [b[0][1], b[1][1], b[2][1]], [b[0][2], b[1][2], b[2][2]]];
      return a.map(r => bt.map(c => dot(r, c)));
    },
    axisAngle(u, a) {
      const [x, y, z] = u, c = Math.cos(a), s = Math.sin(a), t = 1 - c;
      return [[t * x * x + c, t * x * y - s * z, t * x * z + s * y], [t * x * y + s * z, t * y * y + c, t * y * z - s * x], [t * x * z - s * y, t * y * z + s * x, t * z * z + c]];
    },
    ortho(m) {
      const z = normalize(m[2]);
      const x = normalize(cross(m[1], z));
      return [x, cross(z, x), z];
    },
    toQuat(m) {
      const [[m00, m01, m02], [m10, m11, m12], [m20, m21, m22]] = m;
      const tr = m00 + m11 + m22;
      let w, x, y, z;
      if (tr > 0) { const S = Math.sqrt(tr + 1) * 2; w = .25 * S; x = (m21 - m12) / S; y = (m02 - m20) / S; z = (m10 - m01) / S; }
      else if (m00 > m11 && m00 > m22) { const S = Math.sqrt(1 + m00 - m11 - m22) * 2; w = (m21 - m12) / S; x = .25 * S; y = (m01 + m10) / S; z = (m02 + m20) / S; }
      else if (m11 > m22) { const S = Math.sqrt(1 + m11 - m00 - m22) * 2; w = (m02 - m20) / S; x = (m01 + m10) / S; y = .25 * S; z = (m12 + m21) / S; }
      else { const S = Math.sqrt(1 + m22 - m00 - m11) * 2; w = (m10 - m01) / S; x = (m02 + m20) / S; y = (m12 + m21) / S; z = .25 * S; }
      return [w, x, y, z];
    },
    fromQuat([w, x, y, z]) {
      return [[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)], [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)], [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]];
    }
  };
  function qslerp(a, b, t) {
    let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
    if (d < 0) { b = b.map(v => -v); d = -d; }
    if (d > .9995) { const r = a.map((v, i) => v + (b[i] - v) * t); const n = Math.hypot(...r); return r.map(v => v / n); }
    const th = Math.acos(d), s = Math.sin(th);
    return a.map((v, i) => (v * Math.sin((1 - t) * th) + b[i] * Math.sin(t * th)) / s);
  }
  function frameFrom(zAxis, yHint) {
    const z = normalize(zAxis);
    let y = sub(yHint, scale(z, dot(yHint, z)));
    y = normalize(y);
    return [cross(y, z), y, z];
  }
  function viewMatrix(name) {
    const lay = model.layout;
    if (name === "grip") return [lay.gripFrame.right, lay.gripFrame.up, lay.gripFrame.outward];
    if (name === "pin") return frameFrom(lay.pin, lay.gripFrame.up);
    if (name === "pap") return frameFrom(lay.pap, lay.valAxis.up);
    if (name === "side") return frameFrom(model.Fr.mid, model.Fr.low);
    if (name === "home") {
      const ref = lay.mb || lay.cg;
      let z = sub(ref, scale(lay.pin, dot(ref, lay.pin)));
      if (Math.hypot(...z) < 1e-6) z = lay.gripFrame.up;
      // tilt a little toward the PIN so the top of the ball (PIN) stays visible, as in the first version
      return frameFrom(add(normalize(z), scale(lay.pin, 0.12)), lay.pin);
    }
    if (name === "layout") return frameFrom(add(add(lay.pin, lay.pap), scale(lay.gripCenter, 1.4)), lay.gripFrame.up);
    return cam;
  }
  let currentView = "home";
  function setView(name, animate = true) {
    currentView = name;
    document.querySelectorAll("[data-view]").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.view === name)));
    const target = viewMatrix(name);
    if (!cam || !animate) { cam = target; requestDraw(); return; }
    const q0 = mat.toQuat(cam), q1 = mat.toQuat(target), t0 = performance.now();
    anim = { q0, q1, t0, dur: 450 };
    requestDraw();
  }

  // ================================================================= 3D drawing
  const canvas = $("#view3d");
  const ctx = canvas.getContext("2d");
  let W = 0, H = 0, CX = 0, CY = 0, K = 1;
  let spinOn = false, lastT = 0;
  let drawQueued = false;
  function requestDraw() { if (!drawQueued) { drawQueued = true; requestAnimationFrame(frame); } }
  function frame(t) {
    drawQueued = false;
    if (anim) {
      const k = Math.min(1, (t - anim.t0) / anim.dur);
      const e = k < .5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
      cam = mat.fromQuat(qslerp(anim.q0, anim.q1, e));
      if (k >= 1) anim = null;
    }
    if (spinOn) {
      const dt = lastT ? Math.min(50, t - lastT) : 16;
      const s = state.handedness === "left" ? -1 : 1;
      cam = mat.ortho(mat.mul(cam, mat.axisAngle(model.layout.pap, s * dt * 0.0022)));
    }
    lastT = t;
    draw3d();
    if (anim || spinOn) requestDraw();
  }

  function resize3d() {
    const r = canvas.getBoundingClientRect();
    const dpr = Math.max(1, window.devicePixelRatio || 1);
    W = r.width; H = r.height;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  function P(p) { // ball-frame point (in) → screen
    const v = mat.mulV(cam, p);
    return { x: CX + v[0] * K, y: CY - v[1] * K, z: v[2] };
  }
  const PS = u => P(scale(u, model.R)); // unit surface point → screen

  function strokeSurface(units, color, width, { dash = null, backAlpha = .22, alpha = 1 } = {}) {
    const pts = units.map(PS);
    const runs = [];
    let cur = null;
    for (let i = 0; i < pts.length; i++) {
      const front = pts[i].z >= 0;
      if (!cur || cur.front !== front) {
        if (cur && i > 0) cur.pts.push(pts[i]); // bridge
        cur = { front, pts: i > 0 ? [pts[i - 1], pts[i]] : [pts[i]] };
        runs.push(cur);
      } else cur.pts.push(pts[i]);
    }
    ctx.save();
    ctx.lineCap = "round"; ctx.lineJoin = "round";
    for (const r of runs) {
      if (!r.front && !layers.back) continue;
      ctx.globalAlpha = r.front ? alpha : alpha * backAlpha;
      ctx.strokeStyle = color;
      ctx.lineWidth = r.front ? width : Math.max(1, width * .6);
      ctx.setLineDash(r.front ? (dash || []) : [3, 4]);
      ctx.beginPath();
      r.pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
      ctx.stroke();
    }
    ctx.restore();
  }

  const labelQueue = [];
  function mark(u, color, label, shape = "dot", size = 10) {
    const p = PS(u);
    const front = p.z >= -0.01;
    if (!front && !layers.back) return;
    ctx.save();
    ctx.globalAlpha = front ? 1 : .35;
    if (shape === "pin") {
      // first version: red ring r10, white center r5
      ctx.fillStyle = color; ctx.beginPath(); ctx.arc(p.x, p.y, 10, 0, 7); ctx.fill();
      ctx.fillStyle = "#f8f9fb"; ctx.strokeStyle = "rgba(0,0,0,.65)"; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(p.x, p.y, 5, 0, 7); ctx.fill(); ctx.stroke();
    } else if (shape === "ring") {
      ctx.strokeStyle = color; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(p.x, p.y, size * .6, 0, 7); ctx.stroke();
      if (label && layers.labels && front) labelQueue.push({ p, label, color });
    } else {
      // first version: CG / MB / PAP / GC = filled circle, dark name inside
      ctx.fillStyle = color; ctx.strokeStyle = "rgba(0,0,0,.68)"; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(p.x, p.y, size, 0, 7); ctx.fill(); ctx.stroke();
      if (label) {
        ctx.fillStyle = "#0f1217";
        ctx.font = `bold ${label.length > 2 ? 8 : 9}px system-ui`;
        ctx.textAlign = "center"; ctx.textBaseline = "middle";
        ctx.fillText(label, p.x, p.y + .5);
      }
    }
    ctx.restore();
  }
  function flushLabels() {
    ctx.save();
    ctx.font = "600 11px system-ui";
    ctx.textBaseline = "middle";
    const placed = [];
    for (const l of labelQueue) {
      let dx = l.p.x - CX, dy = l.p.y - CY;
      const n = Math.hypot(dx, dy);
      if (n < 20) { dx = .7; dy = -.7; } else { dx /= n; dy /= n; }
      let x = l.p.x + dx * 18, y = l.p.y + dy * 18;
      const w = ctx.measureText(l.label).width;
      if (dx < 0) x -= w;
      const cw = ctx.canvas.clientWidth || ctx.canvas.width;
      x = Math.max(8, Math.min(cw - w - 8, x)); // keep the label on the canvas
      for (let k = 0; k < 6 && placed.some(r => Math.abs(r.y - y) < 14 && x < r.x + r.w && x + w > r.x); k++) y += 14;
      placed.push({ x, y, w });
      ctx.lineWidth = 4; ctx.strokeStyle = "rgba(8,11,15,.92)"; ctx.strokeText(l.label, x, y);
      ctx.fillStyle = l.color; ctx.fillText(l.label, x, y);
    }
    ctx.restore();
    labelQueue.length = 0;
  }

  // ---- core rendering (visual; oriented so its inertia axes match PIN / PSA)
  function coreBasis() {
    const axis = model.Fr.low, b = model.Fr.high, a = model.Fr.mid;
    return { axis, a, b };
  }
  const cpt = (B, z, x, y) => add(add(scale(B.axis, z), scale(B.a, x)), scale(B.b, y));
  function panelsLathe(panels, B, profile, colorFn, seg = 40) {
    for (let i = 0; i < profile.length - 1; i++) for (let j = 0; j < seg; j++) {
      const t0 = j / seg * 2 * Math.PI, t1 = (j + 1) / seg * 2 * Math.PI;
      const q = (k, t) => cpt(B, profile[k][0], Math.cos(t) * profile[k][1], Math.sin(t) * profile[k][1]);
      panels.push({ pts: [q(i, t0), q(i, t1), q(i + 1, t1), q(i + 1, t0)], color: colorFn });
    }
  }
  function panelsExtrude(panels, B, poly, half, color) {
    const f = poly.map(([z, x]) => cpt(B, z, x, half)), k = poly.map(([z, x]) => cpt(B, z, x, -half));
    panels.push({ pts: f, color }); panels.push({ pts: k.slice().reverse(), color });
    for (let i = 0; i < poly.length; i++) { const n = (i + 1) % poly.length; panels.push({ pts: [k[i], k[n], f[n], f[i]], color }); }
  }
  function panelsBox(panels, B, z0, z1, x0, x1, y0, y1, color) {
    const p = (z, x, y) => cpt(B, z, x, y);
    const c = [p(z0, x0, y0), p(z0, x1, y0), p(z1, x1, y0), p(z1, x0, y0), p(z0, x0, y1), p(z0, x1, y1), p(z1, x1, y1), p(z1, x0, y1)];
    [[0, 1, 2, 3], [4, 7, 6, 5], [0, 3, 7, 4], [1, 5, 6, 2], [3, 2, 6, 7], [0, 4, 5, 1]].forEach(f => panels.push({ pts: f.map(i => c[i]), color }));
  }
  function drawPanels(panels) {
    const proj = panels.map(pn => {
      const pts = pn.pts.map(P);
      return { pts, z: pts.reduce((s, p) => s + p.z, 0) / pts.length, color: pn.color };
    });
    proj.sort((a, b) => a.z - b.z);
    for (const pn of proj) {
      const front = Math.max(0, Math.min(1, (pn.z + 2.5) / 5));
      ctx.fillStyle = typeof pn.color === "function" ? pn.color(front) : pn.color;
      ctx.strokeStyle = "rgba(255,255,255,.15)"; ctx.lineWidth = .7;
      ctx.beginPath(); pn.pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y))); ctx.closePath();
      ctx.fill(); ctx.stroke();
    }
  }
  // Outer shape from the maker's core images (js/data/core-shapes.js):
  // slices from the PIN end down, each a radius per angle; angle 0 = the widest
  // direction, drawn along the intermediate axis. Visual only.
  let coreShapeKey = null;
  const CORE_HALF = 1.32, CORE_ZC = -0.12; // in, matches the size of the generic cores
  function panelsHull(panels, B, h) {
    const S = h.s, NS = S.length, NA = S[0].length, hh = (h.hh || 1) * CORE_HALF;
    const z = i => CORE_ZC + hh * (1 - 2 * (i + 0.5) / NS);
    const pt = (i, k) => { const t = 2 * Math.PI * k / NA, r = S[i][k] * CORE_HALF; return cpt(B, z(i), Math.cos(t) * r, Math.sin(t) * r); };
    const col = i => { const [r, g, b] = h.c[i]; return f => `rgba(${Math.round(r * (.55 + .5 * f))},${Math.round(g * (.55 + .5 * f))},${Math.round(b * (.55 + .5 * f))},.86)`; };
    const live = S.map(r => Math.max(...r) > 0.02);
    for (let i = 0; i < NS - 1; i++) {
      if (!live[i] || !live[i + 1]) continue;
      for (let k = 0; k < NA; k++) { const n = (k + 1) % NA; panels.push({ pts: [pt(i, k), pt(i, n), pt(i + 1, n), pt(i + 1, k)], color: col(i) }); }
    }
    const first = live.indexOf(true), last = live.lastIndexOf(true);
    if (first >= 0) {
      panels.push({ pts: Array.from({ length: NA }, (_, k) => pt(first, k)), color: col(first) });
      panels.push({ pts: Array.from({ length: NA }, (_, k) => pt(last, NA - 1 - k)), color: col(last) });
    }
    return { top: z(first) + hh / NS, bottom: z(last) - hh / NS };
  }
  // Shapes estimated from one view (AI cutaways, Hammer images) are a profile `p`
  // turned into slices here; a ball with no image at all gets the template profile
  // (mean of the traced cores), taller for a higher Diff. Asymmetric cores get an
  // elliptic section, wider along the intermediate axis by intDiff/Diff.
  function coreHull() {
    const CS = window.CORE_SHAPES;
    if (!CS) return null;
    const h = coreShapeKey && CS.cores[coreShapeKey];
    if (h && h.s) return h;
    const asym = state.coreType !== "symmetric" && state.diff > 0;
    const A = 1 + 1.5 * (asym ? Math.min(0.4, Math.max(0, (state.intDiff || 0) / state.diff)) : 0), sa = Math.sqrt(A);
    let p, hh, c;
    if (h) ({ p, hh, c } = h);
    else if (CS.template) {
      const f = 0.8 + 4 * Math.min(0.07, Math.max(0.01, state.diff || 0.04)), T = CS.template;
      hh = T.hh * f; p = T.p.map(v => v * T.hh / Math.sqrt(f));
      c = p.map(() => (asym ? [200, 146, 68] : [176, 182, 190]));
    } else return null;
    const NA = CS.angles || 32;
    const s = p.map(r => Array.from({ length: NA }, (_, k) => { const t = 2 * Math.PI * k / NA; return r / Math.hypot(Math.cos(t) / sa, Math.sin(t) * sa); }));
    return { hh, s, c };
  }
  function drawCore() {
    const B = coreBasis();
    const panels = [];
    const hull = coreHull();
    if (hull) {
      const ext = panelsHull(panels, B, hull);
      drawPanels(panels);
      const a0 = P(cpt(B, ext.bottom, 0, 0)), a1 = P(cpt(B, ext.top + .45, 0, 0));
      ctx.save(); ctx.strokeStyle = "rgba(255,255,255,.34)"; ctx.lineWidth = 1.3;
      ctx.beginPath(); ctx.moveTo(a0.x, a0.y); ctx.lineTo(a1.x, a1.y); ctx.stroke(); ctx.restore();
      const r0 = P(cpt(B, ext.top, 0, 0)), r1 = PS(model.layout.pin);
      ctx.save(); ctx.strokeStyle = "#f8e71c"; ctx.lineWidth = 5; ctx.lineCap = "round";
      ctx.beginPath(); ctx.moveTo(r0.x, r0.y); ctx.lineTo(r1.x, r1.y); ctx.stroke(); ctx.restore();
      return;
    }
    const tone = (r, g, b, a) => f => `rgba(${Math.round(r * (.7 + .45 * f))},${Math.round(g * (.7 + .45 * f))},${Math.round(b * (.7 + .45 * f))},${a})`;
    if (state.coreType === "symmetric") {
      panelsLathe(panels, B, [[-1.18, .50], [-1.08, .66], [-.80, .66], [-.68, .55]], tone(190, 40, 44, .9));
      panelsLathe(panels, B, [[-.76, .58], [-.65, .78], [-.53, .84], [-.43, .66], [-.36, .50]], tone(190, 196, 202, .8));
      panelsLathe(panels, B, [[-.55, .56], [-.40, .78], [-.12, .98], [.24, 1.04], [.58, .92], [.86, .58], [1.03, .20]], tone(205, 210, 216, .72));
      panelsLathe(panels, B, [[1.00, .11], [1.52, .11]], tone(248, 220, 40, .9), 16);
    } else {
      panelsLathe(panels, B, [[-1.50, .70], [-1.38, .86], [-1.15, .86], [-1.02, .70]], tone(150, 64, 210, .88));
      // Wings spread along `a` (intermediate axis); the high-RG axis `b` is ⟂ to the wing plane.
      panelsExtrude(panels, B, [[-1.16, -.56], [-1.16, .56], [-1.02, .70], [.20, .70], [.42, .50], [.42, -.50], [.20, -.70], [-1.02, -.70]], .42, tone(198, 143, 61, .9));
      panelsExtrude(panels, B, [[.02, .68], [.22, 1.16], [.44, 1.70], [.66, 2.05], [.48, 2.30], [.18, 2.02], [-.04, 1.28]], .22, tone(231, 185, 86, .88));
      panelsExtrude(panels, B, [[.02, -.68], [.22, -1.16], [.44, -1.70], [.66, -2.05], [.48, -2.30], [.18, -2.02], [-.04, -1.28]], .22, tone(231, 185, 86, .88));
      panelsBox(panels, B, .20, .55, -.88, .88, -.48, .48, tone(213, 158, 70, .9));
      // cylinder across the top of the core (first version: addCylinderPanels at .82)
      const seg = 40, rc = .36, hc = .55, rim = (t, x) => cpt(B, .82 + Math.cos(t) * rc, x, Math.sin(t) * rc);
      for (let j = 0; j < seg; j++) {
        const t0 = j / seg * 2 * Math.PI, t1 = (j + 1) / seg * 2 * Math.PI;
        panels.push({ pts: [rim(t0, -hc), rim(t1, -hc), rim(t1, hc), rim(t0, hc)], color: "rgba(225, 169, 77, .92)" });
      }
      panels.push({ pts: Array.from({ length: seg }, (_, j) => rim(j / seg * 2 * Math.PI, -hc)), color: "rgba(246, 197, 95, .94)" });
      panels.push({ pts: Array.from({ length: seg }, (_, j) => rim(j / seg * 2 * Math.PI, hc)), color: "rgba(176, 115, 56, .88)" });
      panelsLathe(panels, B, [[.98, .08], [1.16, .08], [1.16, .14], [1.60, .14]], tone(220, 60, 50, .92), 16);
    }
    drawPanels(panels);
    // core axis (first version: thin white line through the core toward the PIN)
    const z0 = state.coreType === "symmetric" ? -1.18 : -1.50, z1 = state.coreType === "symmetric" ? 1.52 : 1.60;
    const a0 = P(cpt(B, z0, 0, 0)), a1 = P(cpt(B, z1, 0, 0));
    ctx.save(); ctx.strokeStyle = "rgba(255,255,255,.34)"; ctx.lineWidth = 1.3;
    ctx.beginPath(); ctx.moveTo(a0.x, a0.y); ctx.lineTo(a1.x, a1.y); ctx.stroke(); ctx.restore();
    // first version: rod from the core to the surface PIN
    const r0 = P(cpt(B, z1 - .05, 0, 0)), r1 = PS(model.layout.pin);
    ctx.save(); ctx.strokeStyle = state.coreType === "symmetric" ? "#f8e71c" : "#e64636"; ctx.lineWidth = 5; ctx.lineCap = "round";
    ctx.beginPath(); ctx.moveTo(r0.x, r0.y); ctx.lineTo(r1.x, r1.y); ctx.stroke(); ctx.restore();
  }


  // ---- drilled holes as real cavities: each section of the hole (bits, oval,
  // steps) as walls from its top to its bottom along the pitched axis, the floor
  // of each step, and the insert (finger grip / thumb solid) as an orange sleeve.
  function slotOutline(s, n = 28) {
    const A = [s.cx + s.ax, s.cy + s.ay], B = [s.cx + s.bx, s.cy + s.by];
    const L = Math.hypot(B[0] - A[0], B[1] - A[1]);
    const ang = L > 1e-9 ? Math.atan2(B[1] - A[1], B[0] - A[0]) : 0, pts = [];
    const half = Math.max(4, n / 2);
    for (let i = 0; i <= half; i++) { const t = ang - Math.PI / 2 + Math.PI * i / half; pts.push([B[0] + s.r * Math.cos(t), B[1] + s.r * Math.sin(t)]); }
    for (let i = 0; i <= half; i++) { const t = ang + Math.PI / 2 + Math.PI * i / half; pts.push([A[0] + s.r * Math.cos(t), A[1] + s.r * Math.sin(t)]); }
    return pts;
  }
  function holePoint(hl, x, y, z, clipTop) {
    const R = model.R, a = normalize(hl.axis);
    const q = add(add(scale(hl.center, R), scale(hl.ex, x)), scale(hl.ey, y));
    if (clipTop) { const qa = dot(q, a), c = dot(q, q) - R * R, disc = qa * qa - c; if (disc >= 0) z = Math.max(z, -qa - Math.sqrt(disc)); }
    return add(q, scale(a, z));
  }
  /**
   * Inner shape of a finger grip in the hole's plane (MeasureSheet.gripProfile),
   * closed, or null for bare holes, thumb solids and shaped (double-drilled) holes.
   * Drawn with the shape's departure from a circle ×3, as on the measure sheet.
   */
  const GRIP_EX = 3;
  function gripOutline(hl) {
    if (!hl.gripType || hl.name === "thumb" || hl.gripType === "thumbSolid" || MS.isBare(hl.gripType) || hl.shaped || !(hl.insertLen > 0) || !(hl.innerDia < hl.dia - 1e-6)) return null;
    const pts = MS.gripProfile(hl.gripType, hl.innerDia, GRIP_EX);
    return [...pts, pts[0]];
  }
  function cavityPanels(hl) {
    const panels = [];
    if (!hl.ex || !hl.ey) return panels;
    const sections = hl.sections && hl.sections.length ? hl.sections : [{ from: 0, to: hl.depth, shapes: [{ cx: 0, cy: 0, r: (hl.innerDia || hl.dia) / 2, ax: 0, ay: 0, bx: 0, by: 0 }] }];
    const wall = f => `rgba(${Math.round(70 + 60 * f)},${Math.round(84 + 60 * f)},${Math.round(98 + 60 * f)},.55)`;
    const floor = "rgba(30,38,48,.8)";
    const ins = hl.insertLen > 0 && hl.innerDia < hl.dia - 1e-6;
    const insLen = ins ? Math.min(hl.insertLen, hl.depth) : 0;
    const inside = (shapes, x, y, skip) => shapes.some((s, k) => k !== skip && D.inShapes([s], x, y));
    const prof = gripOutline(hl), rIn = (hl.innerDia || hl.dia) / 2;
    for (const sc of sections) {
      sc.shapes.forEach((s, k) => {
        const o = prof && sections.length === 1 && sc.shapes.length === 1 ? prof : slotOutline(s);
        for (let i = 0; i < o.length - 1; i++) {
          const [x0, y0] = o[i], [x1, y1] = o[i + 1];
          if (inside(sc.shapes, (x0 + x1) / 2, (y0 + y1) / 2, k)) continue; // inner seam of the union
          const top = sc.from < 1e-9;
          // the grip's gripping feature (bump / ledge / nubs) in bright orange
          const feat = o === prof && Math.hypot((x0 + x1) / 2, (y0 + y1) / 2) < rIn * 0.985;
          panels.push({ pts: [holePoint(hl, x0, y0, sc.from, top), holePoint(hl, x1, y1, sc.from, top), holePoint(hl, x1, y1, sc.to), holePoint(hl, x0, y0, sc.to)], color: feat ? "rgba(255,170,60,.85)" : wall });
        }
        panels.push({ pts: o.map(([x, y]) => holePoint(hl, x, y, sc.to)), color: floor });
      });
    }
    if (ins) { // insert sleeve: outer = the drilled bore
      const rb = hl.dia / 2, n = 32, pt = (i, z, top) => holePoint(hl, rb * Math.cos(2 * Math.PI * i / n), rb * Math.sin(2 * Math.PI * i / n), z, top);
      for (let i = 0; i < n; i++) panels.push({ pts: [pt(i, 0, true), pt(i + 1, 0, true), pt(i + 1, insLen), pt(i, insLen)], color: "rgba(255,179,71,.28)" });
      if (hl.depth > insLen + 1e-6) for (let i = 0; i < n; i++) panels.push({ pts: [pt(i, insLen), pt(i + 1, insLen), pt(i + 1, hl.depth), pt(i, hl.depth)], color: wall });
    }
    return panels;
  }
  function drawCavities(front) {
    const holes = model.drill.holes.filter(h => (dot(mat.mulV(cam, h.center), [0, 0, 1]) >= 0) === front);
    const panels = holes.flatMap(cavityPanels);
    if (panels.length) drawPanels(panels);
  }

  // first version: dashed projection from inside the ball to the surface mark
  function drawProjection(inner, surfaceUnit, color, dash) {
    const a = P(inner), b = PS(surfaceUnit);
    ctx.save(); ctx.strokeStyle = color; ctx.lineWidth = 2; ctx.setLineDash(dash);
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle = color.replace(".55", ".82"); ctx.strokeStyle = "rgba(0,0,0,.45)"; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(a.x, a.y, 4, 0, 7); ctx.fill(); ctx.stroke(); ctx.restore();
  }

  let shellAlpha = 0.34;
  function drawShell() {
    // first version: sphereGradient(cx, cy, r, a) with a = transparency slider
    const r = model.R * K, a = shellAlpha;
    const g = ctx.createRadialGradient(CX - r * .35, CY - r * .38, r * .15, CX, CY, r);
    g.addColorStop(0, `rgba(190, 225, 245, ${a + .12})`);
    g.addColorStop(.42, `rgba(92, 151, 190, ${a})`);
    g.addColorStop(1, `rgba(23, 40, 53, ${Math.max(.16, a - .06)})`);
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(CX, CY, r, 0, 7); ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,.28)"; ctx.lineWidth = 1.5; ctx.stroke();
  }

  function drawGrid(front) {
    // Lat/long grid around the PIN (pin = pole) — faint
    const R = model.R, pin = model.layout.pin;
    const e1 = [1, 0, 0], e2 = cross(pin, e1);
    const col = "rgba(255,255,255,.08)";
    for (let lat = 30; lat < 180; lat += 30) {
      const pts = [];
      for (let i = 0; i <= 96; i++) { const t = i / 96 * 2 * Math.PI; pts.push(L.step(pin, add(scale(e1, Math.cos(t)), scale(e2, Math.sin(t))), lat * L.DEG * R, R)); }
      strokeOnly(pts, col, 1, front);
    }
    for (let lon = 0; lon < 180; lon += 30) {
      const t = add(scale(e1, Math.cos(lon * L.DEG)), scale(e2, Math.sin(lon * L.DEG)));
      strokeOnly(L.greatCirclePath(pin, t, 0, 2 * Math.PI * R, R, 128), col, 1, front);
    }
  }
  function strokeOnly(units, color, width, front) {
    ctx.save(); ctx.strokeStyle = color; ctx.lineWidth = width;
    ctx.beginPath();
    let pen = false;
    for (const u of units) {
      const p = PS(u);
      if ((p.z >= 0) === front) { pen ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y); pen = true; } else pen = false;
    }
    ctx.stroke(); ctx.restore();
  }

  function draw3d() {
    if (!model || !cam) return;
    resize3d();
    CX = W / 2; CY = H / 2;
    K = Math.min(W, H) / 10.2 * (4.25 / model.R) * zoom; // first version: scale = min(w, h) / 10.2
    ctx.clearRect(0, 0, W, H);
    const lay = model.layout, R = model.R, s = lay.handedness === "left" ? -1 : 1;
    const C = {
      pin: css("--c-pin"), cg: css("--c-cg"), psa: css("--c-psa"), pap: css("--c-pap"), gc: css("--c-gc"),
      base: css("--c-base"), drill: css("--c-drill"), val: css("--c-val"), arc: css("--c-arc"), pol: css("--c-pol")
    };

    if (layers.back) drawGrid(false);
    if (layers.holes) drawCavities(false);
    if (layers.core) {
      drawCore();
      const lay0 = model.layout;
      if (lay0.cg) drawProjection(scale(lay0.cg, .35), lay0.cg, "rgba(102,209,132,.55)", [5, 5]);
      if (lay0.mb && state.coreType === "asymmetric") drawProjection(scale(lay0.mb, 1.45), lay0.mb, "rgba(185,134,255,.55)", [4, 6]);
    }
    if (layers.holes) drawCavities(true);
    drawShell();
    drawGrid(true);

    const quarter = Math.PI * R / 2;
    if (layers.rings) {
      const e1 = lay.baseTangent, e2 = cross(lay.pin, e1);
      const ring = d => { const pts = []; for (let i = 0; i <= 120; i++) { const t = i / 120 * 2 * Math.PI; pts.push(L.step(lay.pin, add(scale(e1, Math.cos(t)), scale(e2, Math.sin(t))), d, R)); } return pts; };
      strokeSurface(ring(quarter / 2), "rgba(155,225,93,.55)", 1.2, { dash: [2, 5] });
      strokeSurface(ring(quarter), "rgba(185,140,255,.55)", 1.2, { dash: [2, 5] });
    }

    if (layers.construction) {
      // baseline PIN → PSA / CG
      strokeSurface(L.greatCirclePath(lay.pin, lay.baseTangent, 0, quarter, R), C.base, 2.2, { alpha: .9 });
      // PIN→PAP line (extension faint)
      strokeSurface(L.greatCirclePath(lay.pin, lay.papTangentAtPin, 0, quarter, R), C.drill, 1.4, { alpha: .45 });
      strokeSurface(L.greatCirclePath(lay.pin, lay.papTangentAtPin, 0, state.pinPap, R), C.drill, 3.2);
      // drilling-angle arc
      strokeSurface(L.angleArc(lay.pin, lay.baseTangent, s * state.drill, 1.1, R), C.arc, 2.4);
      // VAL through PAP
      strokeSurface(L.greatCirclePath(lay.pap, lay.valAxis.up, -6, 6, R, 96), C.val, 2.4);
      if (state.pinPap > 1e-6) {
        strokeSurface(L.angleArc(lay.pap, L.tangentToward(lay.pap, lay.pin), -s * state.val, .9, R), C.arc, 2.4);
      }
      // PAP → foot (down along VAL) → GC (along midline)
      strokeSurface(L.greatArc(lay.pap, lay.midlineFoot, 24), C.gc, 2.2, { dash: [6, 4] });
      strokeSurface(L.greatArc(lay.midlineFoot, lay.gripCenter, 48), C.gc, 2.2, { dash: [6, 4] });
      // midline & grip centerline through GC (faint)
      strokeSurface(L.greatCirclePath(lay.gripCenter, lay.gripFrame.right, -7.5, 7.5, R, 96), C.gc, 1, { alpha: .35 });
      strokeSurface(L.greatCirclePath(lay.gripCenter, lay.gripFrame.up, -3.5, 3.5, R, 48), C.gc, 1, { alpha: .35 });
    }

    if (layers.polhode) {
      if (!model.polhode) model.polhode = L.polhode(lay.pap, model.Fr, model.M, 90, 36);
      strokeSurface(model.polhode, C.pol, 1.6, { alpha: .9 });
    }

    if (layers.track && sim && sim.drilled.track.length > 2) {
      // Contact points over the whole shot = the track and flare rings. Real balls show
      // oil lines only where the ball picked up oil, so the part rolled on the oiled lane
      // is drawn strong and the dry back end faint.
      const T = sim.drilled.track, Sm = sim.drilled.samples;
      let i0 = 0;
      for (let i = 1; i <= T.length; i++) {
        if (i < T.length && (Sm[i].laneOil > 0) === (Sm[i0].laneOil > 0)) continue;
        const oiled = Sm[i0].laneOil > 0;
        strokeSurface(T.slice(Math.max(0, i0 - 1), i), css("--c-ring"), oiled ? 1.5 : 1, { alpha: oiled ? .85 : .25, backAlpha: .16, dash: oiled ? null : [3, 4] });
        i0 = i;
      }
    }
    if (layers.rings) {
      // USBC mark tolerance zones: true low-RG axis within 1" of the pin, high-RG within 1.5" of the PSA mark.
      strokeSurface(holeRing(lay.pin, L.USBC.pinToLowRgAxisMax, 48), "rgba(255,84,104,.7)", 1.2, { dash: [3, 3] });
      if (lay.psa && lay.mb) strokeSurface(holeRing(lay.mb, L.USBC.psaToMarkMax, 48), "rgba(185,140,255,.7)", 1.2, { dash: [3, 3] });
    }
    if (layers.holes) for (const hl of model.drill.holes) drawHole(hl);
    if (layers.spans) drawSpans();
    if (layers.drilled) {
      // principal axes after drilling (incl. mark error): PIN′ = low-RG axis, MB′ = high-RG axis direction
      const dr = model.drill;
      mark(dr.frame.low, C.pin, "PIN′", "ring", 6);
      if (lay.psa && dr.psaShift != null) mark(dr.frame.high, C.psa, "MB′", "ring", 6);
    }

    // marks (first version style)
    mark(lay.cg, C.cg, "CG", "dot", 10);
    if (lay.mb && state.coreType === "asymmetric") mark(lay.mb, C.psa, "MB", "dot", 10);
    mark(lay.gripCenter, C.gc, "GC", "dot", 10);
    mark(lay.pap, C.pap, "PAP", "dot", 11);
    mark(lay.pin, C.pin, null, "pin");
    flushLabels();

  }

  function holeRing(center, rad, n = 40) {
    const e1 = normalize(cross(center, Math.abs(center[2]) < .9 ? [0, 0, 1] : [1, 0, 0])), e2 = cross(center, e1);
    const pts = [];
    for (let i = 0; i <= n; i++) { const t = i / n * 2 * Math.PI; pts.push(L.step(center, add(scale(e1, Math.cos(t)), scale(e2, Math.sin(t))), rad, model.R)); }
    return pts;
  }
  /**
   * 作図: hole positions measured from the Dual Angle GC along / across the
   * centerline, divider settings (center to center) and the spans to check.
   */
  function renderMarking(lay, holes, s) {
    const el = $("#markPlan"); if (!el) return;
    let mp;
    try { mp = D.markingPlan(holes, lay); } catch (e) { console.error(e); el.textContent = ""; return; }
    const f32 = v => `<span class="nw">${L.formatInches(Math.abs(v), { den: 32, unit: false })}</span>`;
    const side = v => (Math.abs(v) < 1 / 128 ? "0（ライン上）" : `${(v > 0) === (s > 0) ? "右" : "左"} ${f32(v)}`);
    const along = v => (Math.abs(v) < 1 / 128 ? "0" : `${v > 0 ? "指側 ↑" : "サム側 ↓"} ${f32(v)}`);
    const T = holes.find(h => h.name === "thumb");
    const mode = T && holes.find(h => h.span) ? holes.find(h => h.span).span.mode : null;
    const rowH = mp.rows.map(r => {
      const sp = r.span ? `<br>実測スパン ${mode === "e2g" ? "E-G" : "E-E"} <b>${f32(r.span.actual)}</b>${Math.abs(r.span.actual - r.span.sheet) > 1 / 128 ? `（シート ${f32(r.span.sheet)}）` : ""}<small>・${mode === "e2g" ? "E-E" : "E-G"} ${f32(r.span[mode === "e2g" ? "e2e" : "e2g"].actual)}</small>` : "";
      return `<tr><th>${r.label}</th><td><span class="nw">縦 <b>${along(r.along)}</b></span>・<span class="nw">横 <b>${side(r.across)}</b></span>${r.fromThumb != null ? `<br>サムからの中心間 ${f32(r.fromThumb)}` : ""}${sp}</td></tr>`;
    }).join("");
    const pairs = mp.pairs.map(p => `<tr><th>${p.label.replace(/（.*）/, "").replace("薬指–小指ブリッジ", "小指ブリッジ")}</th><td>${p.label.includes("中指") ? "中指–薬指 " : ""}縁どうし <b>${f32(p.edges)}</b>・中心間 ${f32(p.centers)}</td></tr>`).join("");
    const off = T && mp.gcShift && mp.gcShift.dist > 1 / 128;
    el.innerHTML = `
      <ol class="steps">
        <li>GCとセンターラインを書く${T ? "" : "（サムなし：GC＝ブリッジの中心）"}</li>
        <li>縦（ライン沿い）・横（直角）を表面で測って穴の中心を打つ</li>
        <li>サムから中心間をディバイダーで確認、スパン定規で実測スパンを確認</li>
      </ol>
      ${off ? `<p class="note">サムオフセット：グリップライン ${Math.abs(mp.tilt).toFixed(1)}° 傾き・GC ${f32(mp.gcShift.dist)} 移動（反映済み）</p>` : ""}
      <table class="data mark"><tbody>${rowH}${pairs}</tbody></table>`;
  }
  // Spans on the ball: thumb inner edge → finger edge (edge to edge: the opening;
  // edge to grip: the grip's gripping edge), from the drilled thumb. With a thumb
  // offset the sheet value is shown as well.
  function drawSpans() {
    const H = model.drill.holes, t = H.find(h => h.name === "thumb");
    if (!t) return;
    const R = model.R, col = css("--c-dist") || "#5fd3ad";
    for (const f of H) {
      if (f.name === "thumb" || !f.span) continue;
      const a = L.step(t.center, L.tangentToward(t.center, f.center), t.innerDia / 2, R);
      const b = L.step(f.center, L.tangentToward(f.center, a), f.span.mode === "e2g" && f.gripEdge ? f.gripEdge : f.dia / 2, R);
      const arc = L.greatArc(a, b, 32);
      strokeSurface(arc, col, 2, { alpha: .9 });
      const m = PS(arc[24]); // toward the finger end, away from the GC where the spans meet
      if (!layers.labels || m.z < 0) continue;
      const v = L.formatInches(f.span.actual, { den: 32 });
      const sheet = Math.abs(f.span.actual - f.span.sheet) > 1 / 128 ? `（シート ${L.formatInches(f.span.sheet, { den: 32 })}）` : "";
      labelQueue.push({ p: m, label: `${f.label} ${f.span.mode === "e2g" ? "E-G " : ""}${v}${sheet}`, color: col });
    }
  }
  function drawHole(hl) {
    if (hl.ex && hl.sections && hl.shaped) { // the opening as drilled (bits, oval)
      for (const s of hl.sections[0].shapes) strokeSurface(slotOutline(s, 40).map(([x, y]) => normalize(holePoint(hl, x, y, 0, true))), "rgba(255,255,255,.6)", 1.2, { backAlpha: .25 });
    }
    const ring = holeRing(hl.center, hl.dia / 2);
    const pts = ring.map(PS);
    const front = pts.every(p => p.z >= 0);
    if (front) {
      ctx.save(); ctx.fillStyle = "rgba(11,14,18,.62)";
      ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y))); ctx.fill(); ctx.restore();
    }
    strokeSurface(ring, "rgba(255,255,255,.45)", 1.2, { backAlpha: .25 });
    // finger grip / thumb solid: the insert's inner diameter
    const prof = gripOutline(hl);
    if (prof) strokeSurface(prof.map(([x, y]) => normalize(holePoint(hl, x, y, 0, true))), "rgba(255,179,71,.9)", 1.4, { backAlpha: .2 });
    else if (hl.innerDia && hl.innerDia < hl.dia - 1e-6) strokeSurface(holeRing(hl.center, hl.innerDia / 2), "rgba(255,179,71,.75)", 1.1, { backAlpha: .2 });
  }

  // ================================================================= 2D map
  const map = $("#map2d");
  const mctx = map.getContext("2d");
  function drawMap() {
    const r = map.getBoundingClientRect();
    if (!r.width) return;
    const dpr = Math.max(1, window.devicePixelRatio || 1);
    map.width = Math.round(r.width * dpr); map.height = Math.round(r.height * dpr);
    mctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const w = r.width, h = r.height, cx = w / 2, cy = h / 2;
    const span = 8.2, k = Math.min(w, h) / 2 / span;
    const lay = model.layout, R = model.R, G = lay.gripFrame, s = lay.handedness === "left" ? -1 : 1;
    const toXY = u => {
      const c = Math.acos(Math.max(-1, Math.min(1, dot(u, G.center))));
      const x = dot(u, G.right), y = dot(u, G.up), n = Math.hypot(x, y);
      if (n < 1e-12) return { x: cx, y: cy };
      return { x: cx + (x / n) * R * c * k, y: cy - (y / n) * R * c * k };
    };
    mctx.clearRect(0, 0, w, h);
    // grid
    mctx.strokeStyle = "rgba(255,255,255,.05)"; mctx.lineWidth = 1;
    for (let i = -8; i <= 8; i++) {
      mctx.beginPath(); mctx.moveTo(cx + i * k, 0); mctx.lineTo(cx + i * k, h); mctx.stroke();
      mctx.beginPath(); mctx.moveTo(0, cy + i * k); mctx.lineTo(w, cy + i * k); mctx.stroke();
    }
    const line = (units, color, width, dash = []) => {
      mctx.save(); mctx.strokeStyle = color; mctx.lineWidth = width; mctx.setLineDash(dash); mctx.lineCap = "round";
      mctx.beginPath(); units.map(toXY).forEach((p, i) => (i ? mctx.lineTo(p.x, p.y) : mctx.moveTo(p.x, p.y))); mctx.stroke(); mctx.restore();
    };
    const C = { pin: css("--c-pin"), cg: css("--c-cg"), psa: css("--c-psa"), pap: css("--c-pap"), gc: css("--c-gc"), base: css("--c-base"), drill: css("--c-drill"), val: css("--c-val"), arc: css("--c-arc") };
    const quarter = Math.PI * R / 2;
    // midline and grip centerline (straight in this projection)
    line(L.greatCirclePath(G.center, G.right, -span, span, R, 4), "rgba(255,216,77,.45)", 1);
    line(L.greatCirclePath(G.center, G.up, -span, span, R, 4), "rgba(255,216,77,.45)", 1);
    line(L.greatCirclePath(lay.pap, lay.valAxis.up, -7, 7, R, 80), C.val, 2);
    line(L.greatArc(lay.pap, lay.midlineFoot, 12), C.gc, 1.6, [5, 4]);
    line(L.greatArc(lay.midlineFoot, lay.gripCenter, 24), C.gc, 1.6, [5, 4]);
    line(L.greatCirclePath(lay.pin, lay.baseTangent, 0, quarter, R, 60), C.base, 1.8);
    line(L.greatCirclePath(lay.pin, lay.papTangentAtPin, 0, quarter, R, 60), "rgba(63,213,230,.35)", 1);
    line(L.greatCirclePath(lay.pin, lay.papTangentAtPin, 0, state.pinPap, R, 40), C.drill, 2.6);
    line(L.angleArc(lay.pin, lay.baseTangent, s * state.drill, .9, R), C.arc, 2);
    if (state.pinPap > 1e-6) line(L.angleArc(lay.pap, L.tangentToward(lay.pap, lay.pin), -s * state.val, .75, R), C.arc, 2);
    // marks
    const dotAt = (u, color, label, rr = 5, dx = 8, dy = -8) => {
      const p = toXY(u);
      if (p.x < -20 || p.x > w + 20 || p.y < -20 || p.y > h + 20) return;
      mctx.fillStyle = color; mctx.strokeStyle = "rgba(0,0,0,.6)"; mctx.lineWidth = 1.5;
      mctx.beginPath(); mctx.arc(p.x, p.y, rr, 0, 7); mctx.fill(); mctx.stroke();
      if (label) {
        mctx.font = "600 11px " + css("--font"); mctx.lineWidth = 3; mctx.strokeStyle = "#0d1218";
        mctx.strokeText(label, p.x + dx, p.y + dy); mctx.fillStyle = color; mctx.fillText(label, p.x + dx, p.y + dy);
      }
    };
    // gripping holes
    for (const hl of model.drill.holes) {
      const pts = holeRing(hl.center, hl.dia / 2, 32).map(toXY);
      mctx.fillStyle = "rgba(5,8,12,.85)"; mctx.strokeStyle = "rgba(231,237,244,.7)"; mctx.lineWidth = 1.2;
      mctx.beginPath(); pts.forEach((p, i) => (i ? mctx.lineTo(p.x, p.y) : mctx.moveTo(p.x, p.y))); mctx.closePath(); mctx.fill(); mctx.stroke();
      if (hl.innerDia && hl.innerDia < hl.dia - 1e-6) {
        const ip = holeRing(hl.center, hl.innerDia / 2, 32).map(toXY);
        mctx.strokeStyle = "rgba(255,179,71,.8)"; mctx.lineWidth = 1;
        mctx.beginPath(); ip.forEach((p, i) => (i ? mctx.lineTo(p.x, p.y) : mctx.moveTo(p.x, p.y))); mctx.closePath(); mctx.stroke();
      }
      // pitch: where the hole axis heads (tangential part of the axis, drawn ×2 for visibility)
      const t = add(hl.axis, scale(hl.center, dot(hl.axis, scale(hl.center, -1)) ));
      const tl = Math.hypot(...t);
      if (tl > 1e-4) {
        const c0 = toXY(hl.center), c1 = toXY(L.step(hl.center, scale(t, 1 / tl), Math.min(1.2, 2 * hl.depth * tl), model.R));
        mctx.strokeStyle = "#ffb347"; mctx.lineWidth = 2;
        mctx.beginPath(); mctx.moveTo(c0.x, c0.y); mctx.lineTo(c1.x, c1.y); mctx.stroke();
      }
    }
    const ringAt = (u, color, label) => {
      const p = toXY(u);
      if (p.x < -20 || p.x > w + 20 || p.y < -20 || p.y > h + 20) return;
      mctx.strokeStyle = color; mctx.lineWidth = 1.5; mctx.beginPath(); mctx.arc(p.x, p.y, 4, 0, 7); mctx.stroke();
      mctx.font = "10px " + css("--font"); mctx.fillStyle = color; mctx.fillText(label, p.x + 6, p.y + 12);
    };
    if (layers.drilled) {
      ringAt(model.drill.frame.low, C.pin, "PIN′");
      if (lay.psa) ringAt(model.drill.frame.high, C.psa, "MB′");
    }
    dotAt(lay.cg, C.cg, "CG");
    if (lay.mb && state.coreType === "asymmetric") dotAt(lay.mb, C.psa, "MB");
    dotAt(lay.pap, C.pap, "PAP", 6);
    dotAt(lay.pin, C.pin, "PIN", 6);
    // GC crosshair
    mctx.strokeStyle = C.gc; mctx.lineWidth = 2;
    mctx.beginPath(); mctx.arc(cx, cy, 7, 0, 7); mctx.moveTo(cx - 12, cy); mctx.lineTo(cx + 12, cy); mctx.moveTo(cx, cy - 12); mctx.lineTo(cx, cy + 12); mctx.stroke();
    // orientation captions
    mctx.font = "11px " + css("--font"); mctx.fillStyle = "rgba(138,152,170,.9)";
    mctx.textAlign = "center"; mctx.fillText("↑ 指穴側", cx, 14); mctx.fillText("親指側 ↓", cx, h - 6);
    mctx.textAlign = s > 0 ? "right" : "left";
    mctx.fillText(s > 0 ? "利き手側 →" : "← 利き手側", s > 0 ? w - 6 : 6, h - 6);
    mctx.textAlign = "left";
    // scale bar
    mctx.strokeStyle = "rgba(231,237,244,.6)"; mctx.lineWidth = 2;
    mctx.beginPath(); mctx.moveTo(10, h - 14); mctx.lineTo(10 + k, h - 14); mctx.stroke();
    mctx.fillStyle = "rgba(231,237,244,.7)"; mctx.fillText("1″", 14 + k, h - 10);
  }

  // ================================================================= panels
  const fi = v => L.formatInches(v);
  const f64 = v => L.formatInches(v, { den: 64 });
  function gripText(g) {
    const s = state.handedness === "left" ? -1 : 1;
    const ax = g.over >= 0 ? (s > 0 ? "→" : "←") : (s > 0 ? "←" : "→");
    return `${fi(Math.abs(g.over))} ${ax} × ${fi(Math.abs(g.up))} ${g.up >= 0 ? "↑" : "↓"}`;
  }
  function updatePanels() {
    const lay = model.layout, d = lay.derived, asym = state.coreType === "asymmetric";
    const s = state.handedness === "left" ? -1 : 1;
    const fiu = v => `${L.formatInches(v, { unit: false })} in`;
    const dsym = (v, p, n) => `${L.formatInches(Math.abs(v), { unit: false })} ${v < 0 ? n : p}`;
    $("#handednessLabel").textContent = s > 0 ? "右利き" : "左利き";
    $("#papNotationLabel").textContent = `${dsym(state.papOver, s > 0 ? "→" : "←", s > 0 ? "←" : "→")} × ${dsym(state.papUp, "↑", "↓")}`;
    $("#sumLabel").textContent = `${d.angleSum}°`;
    $("#sumLabel").className = "r" + (d.angleSum < 30 || d.angleSum > 160 ? " warn" : "");
    $("#sumLabel").title = "MoRich推奨 30°–160°（小さいほど早く動く）";
    if ($("#cgInputLabel")) $("#cgInputLabel").textContent = state.cgInput === "measured" ? "実測値" : "角度";
    const tri = model.cgTriangle;
    $("#cgNote").innerHTML = !asym ? "" : state.cgInput === "measured"
      ? (tri.valid ? `3つの実測距離から、CGの向きは PIN→MB線から ${Math.abs(model.cgAngle).toFixed(1)}°（${model.cgAngle >= 0 ? "左" : "右"}側）。` : `<span class="warn">PIN-CG・PIN-MB・CG-MB の3つの距離が三角形になりません。実測値を確認してください（角度入力の値で計算中）。</span>`)
      : `この角度のとき CG-MB は ${fiu(tri.cgToMb)}。`;

    const P = lay.gripCenter.map(v => (v * model.R).toFixed(3));
    const dist = (a, b) => L.vec.angleBetween(a, b) * model.R;
    const holes = model.drill.holes, thumb = holes.find(h => h.name === "thumb");
    const pinEdge = Math.min(...holes.map(h => dist(lay.pin, h.center) - h.dia / 2));
    const rows = [
      ["PIN–GC", fi(d.pinToGc)],
      ["PAP–GC", fi(d.papToGc)],
      ["CG–GC", fi(dist(lay.cg, lay.gripCenter))],
      ...(asym && lay.mb ? [["MB–GC", fi(dist(lay.mb, lay.gripCenter))]] : []),
      ["ピンバッファ（PIN–VAL線）", fi(d.pinBuffer)],
      ...(thumb ? [["GC–サム穴中心 / PAP–サム穴中心", `${fi(dist(lay.gripCenter, thumb.center))} / ${fi(dist(lay.pap, thumb.center))}`]] : [["サム穴", "なし（サムレス／両手投げ）"]]),
      ...holes.map(h => [`${h.label}の穴`, `${h.gripLabel || ""} ${f64(h.dia)}${h.innerDia < h.dia - 1e-6 ? `（内径 ${f64(h.innerDia)}）` : ""} × 深さ ${f64(h.depth)}`]),
      ["PIN–いちばん近い穴の縁", `<span class="${pinEdge < 0 ? "warn" : pinEdge < 1 ? "warn" : ""}">${fi(pinEdge)}</span>`],
      ["PIN–PAP（検算）", fi(d.pinToPap)],
      ["PAP（GCから再計測）", gripText(d.papInGrip)],
      ["ドリリングアングル（再計測）", `${d.drillAngleMeasured.toFixed(2)}°`],
      ["VALアングル（再計測）", `${d.valAngleMeasured.toFixed(2)}°`],
      ["PIN–CG", fi(d.pinToCg)],
      ["CG位置（GC基準）", gripText(d.cgInGrip)],
      ...(asym && lay.mb ? [["PIN–MB", fi(dist(lay.pin, lay.mb))]] : []),
      ["GC 座標 [x, y, z] (in)", `[${P.join(", ")}]`]
    ];
    $("#resultTable").innerHTML = rows.map(([k, v]) => `<tr><td>${k}</td><td>${v}</td></tr>`).join("");
    renderMarking(lay, holes, s);

    // warnings
    const ws = [...lay.warnings, ...physicsWarnings(), ...model.drill.warnings];
    $("#warnings").innerHTML = ws.length
      ? ws.map(w => `<li class="${w.level}">${w.text}</li>`).join("")
      : `<li class="ok">MoRichの有効範囲・USBC規格の範囲内です</li>`;

    // physics
    const sp = model.spin, mx = model.maxMig;
    $("#physicsTable").innerHTML = [
      ["ω と L のなす角", `${sp.angleOmegaL.toFixed(3)}°`],
      ["PAP軸まわりのRG", `${sp.rgAboutPap.toFixed(4)}″`],
      ["1回転あたりの軸移動（慣性成分）", `${sp.migrationPerRev.toFixed(3)}″`],
      ["この方向での最大（PIN–PAP）", `${mx.migrationPerRev.toFixed(3)}″ @ ${fi(mx.pinPap)}`]
    ].map(([k, v]) => `<tr><td>${k}</td><td>${v}</td></tr>`).join("");
    drawFlare();
    updateDrillPanel();
  }

  // ----------------------------------------------------------------- drilled specs
  const sgn = (v, n = 3) => (v >= 0 ? "+" : "−") + Math.abs(v).toFixed(n);
  function updateDrillPanel() {
    const d = model.drill, b = d.before, a = d.after, asym = state.coreType === "asymmetric";
    const row = (k, x, y, n = 3, unit = "″") => {
      const dv = y - x, cls = Math.abs(dv) < 0.5 * 10 ** -n ? "" : dv > 0 ? "up" : "down";
      return `<tr><td>${k}</td><td>${x.toFixed(n)}${unit}</td><td>${y.toFixed(n)}${unit}</td><td class="${cls}">${sgn(dv, n)}</td></tr>`;
    };
    $("#drillTable").innerHTML = `<tr><th></th><th>ドリル前</th><th>ドリル後</th><th>変化</th></tr>` + [
      row("RG 低（PIN軸）", b.low, a.low),
      row("RG 高（MB方向の軸）", b.high, a.high),
      row("トータルDiff", b.diff, a.diff),
      asym ? row("中間Diff", b.intDiff, a.intDiff) : "",
      row("PAP軸まわりRG", b.rgPap, a.rgPap),
      row("重量", d.massBefore, d.massAfter, 2, " oz")
    ].join("") +
      `<tr><td>PINの移動 / MB（高RG軸）の移動</td><td colspan="3">${fi(d.pinShift)} / ${d.psaShift == null ? "—" : fi(d.psaShift)}</td></tr>`;
    const LIM = d.balanceLimits, span = 4.5;
    const pct = v => 50 + Math.max(-50, Math.min(50, v / span * 50));
    const names = { top: "トップ", side: "サイド（PAP側＋）", finger: "フィンガー（＋）" };
    $("#weights").innerHTML = ["top", "side", "finger"].map(k => {
      const lim = LIM[k], v = d.staticWeights[k], v0 = d.staticBefore[k], bad = Math.abs(v) > lim + 1e-9;
      const l = Math.min(pct(0), pct(v)), w = Math.abs(pct(v) - pct(0));
      return `<div class="wrow"><span class="k">${names[k]}</span>
        <div class="wbar" title="ドリル前 ${v0.toFixed(2)} oz → ドリル後 ${v.toFixed(2)} oz"><span class="lim" style="left:${pct(-lim)}%"></span><span class="lim" style="left:${pct(lim)}%"></span><span class="zero"></span>
          <span class="fill${bad ? " bad" : ""}" style="left:${l}%;width:${w}%"></span><span class="pre" style="left:calc(${pct(v0)}% - 1px)"></span></div>
        <span class="v" style="${bad ? "color:var(--bad)" : ""}" title="上限 ±${lim} oz">${sgn(v, 2)} oz</span></div>`;
    }).join("") + `<div class="wrow"><span class="k">穴で除去した質量</span><span></span><span class="v">${d.removed.toFixed(2)} oz</span></div>`;
  }

  // ----------------------------------------------------------------- mark tolerance
  function updateTolerancePanel() {
    const box = $("#tolTable");
    if (!tol) { box.innerHTML = ""; return; }
    const rows = [
      ["実際のPIN–PAP", "pinPap", v => fi(v)],
      ...(tol.psaPap ? [["実際の高RG軸（MB）–PAP", "psaPap", v => fi(v)]] : []),
      ["ピンバッファ（実PIN–VAL）", "pinBuffer", v => fi(v)],
      ["PAP軸まわりRG（ドリル後）", "rgPap", v => v.toFixed(4) + "″"],
      ["トータルDiff（ドリル後）", "diff", v => v.toFixed(4) + "″"],
      ...(tol.psaPap ? [["中間Diff（ドリル後）", "intDiff", v => v.toFixed(4) + "″"]] : []),
      ["1回転あたりの軸移動（フレア）", "migration", v => v.toFixed(3) + "″"]
    ];
    box.innerHTML = `<tr><th></th><th>公称</th><th>最小</th><th>最大</th></tr>` + rows.map(([label, k, f]) => {
      const t = tol[k];
      const span = t.nominal ? (t.max - t.min) / Math.abs(t.nominal) : 0;
      return `<tr><td>${label}</td><td>${f(t.nominal)}</td><td>${f(t.min)}</td><td>${f(t.max)}</td></tr>`;
    }).join("");
    const m = tol.migration, rel = m.nominal ? [(m.min / m.nominal - 1) * 100, (m.max / m.nominal - 1) * 100] : [0, 0];
    $("#tolNote").textContent = `PINは半径${fi(tol.pinRadius)}${tol.psaRadius ? `、MBは半径${fi(tol.psaRadius)}` : ""}の範囲で実際の軸を振った${tol.cases}通りの計算。フレア量は公称に対して ${rel[0].toFixed(0)}%〜+${rel[1].toFixed(0)}% 変わり得ます。` +
      (tol.worstFlare && tol.worstFlare.pinErr ? `最大フレアになるのは、実際の低RG軸がPINから基準線に対し ${tol.worstFlare.pinErrDeg}° 方向へ ${fi(tol.worstFlare.pinErr)} ずれている場合です。` : "");
  }

  // ----------------------------------------------------------------- lane
  const laneCanvas = $("#lane");
  const lctx = laneCanvas.getContext("2d");
  function drawLane() {
    const r = laneCanvas.getBoundingClientRect();
    if (!r.width) return;
    const dpr = Math.max(1, window.devicePixelRatio || 1);
    laneCanvas.width = Math.round(r.width * dpr); laneCanvas.height = Math.round(r.height * dpr);
    lctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const w = r.width, h = r.height;
    lctx.clearRect(0, 0, w, h);
    const padL = 30, padR = 10, laneTop = 16, laneH = h * 0.58, muTop = laneTop + laneH + 34, muH = h - muTop - 8;
    const X = ft => padL + ft / 60 * (w - padL - padR);
    const Yb = bd => laneTop + laneH - bd / 39 * laneH; // board from dominant gutter (bottom)
    const pat = sim ? sim.pattern : window.Evaluate.patternOf(state);
    const P = { ...LS.DEFAULT_PATTERN, ...pat };
    const hand = state.handedness;
    // lane & oil
    lctx.fillStyle = "#2a2116"; lctx.fillRect(X(0), laneTop, X(60) - X(0), laneH);
    const nx = 60, ny = 13;
    for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
      const ft = i + 0.5, bd = (j + 0.5) * 39 / ny;
      const yin = (hand === "left" ? 39 - bd : bd) * LS.BOARD;
      const u = LS.oilAt(ft, yin, P);
      if (u <= 0) continue;
      lctx.fillStyle = `rgba(76,194,255,${Math.min(0.55, u / 40)})`;
      lctx.fillRect(X(i), Yb((j + 1) * 39 / ny), X(i + 1) - X(i) + 0.5, laneH / ny + 0.5);
    }
    lctx.strokeStyle = "rgba(255,255,255,.08)"; lctx.lineWidth = 1;
    for (let bd = 5; bd < 39; bd += 5) { lctx.beginPath(); lctx.moveTo(X(0), Yb(bd)); lctx.lineTo(X(60), Yb(bd)); lctx.stroke(); }
    // arrows at 15 ft (boards 5, 10, …, 35)
    lctx.fillStyle = "rgba(231,237,244,.5)";
    for (let bd = 5; bd <= 35; bd += 5) { const x = X(15), y = Yb(bd); lctx.beginPath(); lctx.moveTo(x + 4, y); lctx.lineTo(x - 3, y - 3); lctx.lineTo(x - 3, y + 3); lctx.fill(); }
    lctx.strokeStyle = "rgba(231,237,244,.35)"; lctx.strokeRect(X(0), laneTop, X(60) - X(0), laneH);
    // axis labels
    lctx.font = "10px " + css("--font"); lctx.fillStyle = "#8a98aa"; lctx.textAlign = "center";
    for (let ft = 0; ft <= 60; ft += 10) lctx.fillText(`${ft}`, X(ft), laneTop + laneH + 12);
    lctx.textAlign = "right"; lctx.fillText("(ft)", w - 2, laneTop + laneH + 24);
    for (const bd of [5, 20, 35]) lctx.fillText(`${bd}`, padL - 4, Yb(bd) + 3);
    lctx.textAlign = "left"; lctx.fillText(`板目（利き手側ガター=0）・オイル長 ${P.length} ft`, padL, 11);
    if (!sim) return;
    // paths
    const path = (S, color, width, dash, from = 0, to = 60) => {
      lctx.save(); lctx.strokeStyle = color; lctx.lineWidth = width; lctx.setLineDash(dash || []); lctx.lineCap = "round";
      lctx.beginPath(); let started = false;
      for (const p of S) { if (p.x < from - 0.3 || p.x > to + 0.3) continue; const x = X(p.x), y = Yb(p.board); started ? lctx.lineTo(x, y) : (lctx.moveTo(x, y), started = true); }
      lctx.stroke(); lctx.restore();
    };
    path(sim.box.samples, css("--c-box"), 1.6, [5, 4]);
    const ev = sim.drilled.events, f = ev.fit;
    const t1 = f ? f.firstTransition : 60, t2 = f ? f.secondTransition : 60;
    path(sim.drilled.samples, css("--c-skid"), 2.6, null, 0, t1);
    path(sim.drilled.samples, css("--c-hook"), 2.6, null, t1, t2);
    path(sim.drilled.samples, css("--c-roll"), 2.6, null, t2, 60);
    const bp = ev.breakpoint;
    if (bp) {
      lctx.fillStyle = css("--c-hook"); lctx.beginPath(); lctx.arc(X(bp.x), Yb(bp.board), 4, 0, 7); lctx.fill();
      lctx.font = "600 10px " + css("--font"); lctx.textAlign = "center";
      lctx.fillText(`BP ${bp.x.toFixed(0)}ft・${bp.board.toFixed(1)}枚`, X(bp.x), Math.max(laneTop + 10, Yb(bp.board) + 14 > laneTop + laneH ? Yb(bp.board) - 8 : Yb(bp.board) + 14));
    }
    if (ev.gutter) { lctx.fillStyle = css("--bad"); lctx.textAlign = "left"; lctx.fillText(`ガター（${ev.gutter.x.toFixed(0)} ft）`, X(Math.min(50, ev.gutter.x)), laneTop + 12); }
    // μ actually acting along the path
    const muMax = 0.32;
    const Ym = mu => muTop + muH - mu / muMax * muH;
    lctx.strokeStyle = "rgba(255,255,255,.08)"; lctx.strokeRect(X(0), muTop, X(60) - X(0), muH);
    lctx.fillStyle = "#8a98aa"; lctx.textAlign = "right"; lctx.font = "10px " + css("--font");
    lctx.fillText("0.3", padL - 4, Ym(0.3) + 3); lctx.fillText("0", padL - 4, Ym(0) + 3);
    lctx.textAlign = "left"; lctx.fillText("作用した摩擦係数 μ", padL, muTop - 4);
    const muPath = (S, color, dash) => {
      lctx.save(); lctx.strokeStyle = color; lctx.lineWidth = 1.6; lctx.setLineDash(dash || []);
      lctx.beginPath(); S.forEach((p, i) => (i ? lctx.lineTo(X(p.x), Ym(p.mu)) : lctx.moveTo(X(p.x), Ym(p.mu)))); lctx.stroke(); lctx.restore();
    };
    muPath(sim.box.samples, css("--c-box"), [5, 4]);
    muPath(sim.drilled.samples, css("--c-hook"));
    for (const S of [sim.drilled.samples]) {
      const dry = S.find(p => p.laneOil <= 0);
      if (dry) { lctx.strokeStyle = "rgba(76,194,255,.4)"; lctx.setLineDash([2, 3]); lctx.beginPath(); lctx.moveTo(X(dry.x), muTop); lctx.lineTo(X(dry.x), muTop + muH); lctx.stroke(); lctx.setLineDash([]); }
    }
  }
  // Accuracy: the model against the one published measured path (USBC Harry test).
  let harry = null;
  function updateLaneTable() {
    const box = $("#laneAcc"); if (!box || !$("#cardLaneResult").open) return;
    if (!harry) harry = LS.harryCheck(model.R);
    const h = harry, W = 380, H = 150, pl = 26, pr = 8, pt = 8, pb = 18;
    const xs = h.pts.map(p => p.x), ys = h.pts.flatMap(p => [p.measured, p.model]);
    const x0 = 10, x1 = 60, y0 = Math.floor(Math.min(...ys) - 1), y1 = Math.ceil(Math.max(...ys) + 1);
    const X = x => pl + (x - x0) / (x1 - x0) * (W - pl - pr), Y = y => pt + (1 - (y - y0) / (y1 - y0)) * (H - pt - pb);
    const line = k => h.pts.map((p, i) => `${i ? "L" : "M"}${X(p.x).toFixed(1)} ${Y(p[k]).toFixed(1)}`).join("");
    const cm = v => (v * 2.54).toFixed(1);
    box.innerHTML = `<svg class="lane-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="USBC実測と計算の軌跡">
        <rect x="${pl}" y="${pt}" width="${W - pl - pr}" height="${H - pt - pb}" fill="#0d1218" stroke="rgba(231,237,244,.15)"/>
        <path d="${line("measured")}" fill="none" stroke="#e7edf4" stroke-width="2" stroke-dasharray="5 4"/>
        <path d="${line("model")}" fill="none" stroke="#5fd3ad" stroke-width="2"/>
        <g fill="#8a98aa" font-size="9">${[10, 20, 30, 40, 50, 60].map(x => `<text x="${X(x)}" y="${H - 5}" text-anchor="middle">${x}${x === 60 ? " ft" : ""}</text>`).join("")}
        <text x="${pl - 3}" y="${Y(y1) + 8}" text-anchor="end">${y1}″</text><text x="${pl - 3}" y="${Y(y0)}" text-anchor="end">${y0}″</text></g></svg>
      <div class="lane-legend"><span><i style="background:#e7edf4"></i>USBC実測（Harryテスト）</span><span><i style="background:#5fd3ad"></i>この計算</span></div>
      <div class="kv"><span>軌跡のずれ（平均）</span><b>${cm(h.rms)} cm</b>
        <span>減速 13–60 ft</span><b>実測 ${(h.loss60.measured * KMH).toFixed(1)} / 計算 ${(h.loss60.model * KMH).toFixed(1)} km/h</b></div>
      <p class="note">摩擦の係数はこの1本の実測に合わせています。オイルはKegel公開データ、狙いの目安は「パターン長 − 31」（経験則）です。曲がり始めの位置は実測より数 ft 遅く出ます。</p>`;
  }


  function drawFlare() {
    const svg = $("#flare");
    const W2 = 340, H2 = 150, pad = { l: 34, r: 10, t: 10, b: 26 };
    const c = model.curve, maxY = Math.max(1e-6, ...c.map(p => p.migrationPerRev)) * 1.15;
    const maxX = Math.PI * model.R / 2;
    const X = v => pad.l + v / maxX * (W2 - pad.l - pad.r);
    const Y = v => H2 - pad.b - v / maxY * (H2 - pad.t - pad.b);
    const path = c.map((p, i) => `${i ? "L" : "M"}${X(p.pinPap).toFixed(1)},${Y(p.migrationPerRev).toFixed(1)}`).join("");
    const cur = model.spin.migrationPerRev;
    const ticks = [0, 1, 2, 3, 4, 5, 6].filter(t => t <= maxX);
    svg.innerHTML = `
      <g stroke="#243042" stroke-width="1">${ticks.map(t => `<line x1="${X(t)}" x2="${X(t)}" y1="${pad.t}" y2="${H2 - pad.b}"/>`).join("")}</g>
      <line x1="${pad.l}" x2="${W2 - pad.r}" y1="${H2 - pad.b}" y2="${H2 - pad.b}" stroke="#5d6b7e"/>
      <line x1="${X(maxX / 2)}" x2="${X(maxX / 2)}" y1="${pad.t}" y2="${H2 - pad.b}" stroke="#9be15d" stroke-dasharray="3 4" opacity=".7"/>
      <text x="${X(maxX / 2) + 4}" y="${pad.t + 10}" fill="#9be15d" font-size="10">45°（${fi(maxX / 2)}）</text>
      <path d="${path}" fill="none" stroke="#4cc2ff" stroke-width="2"/>
      <line x1="${X(state.pinPap)}" x2="${X(state.pinPap)}" y1="${pad.t}" y2="${H2 - pad.b}" stroke="#4ea8ff" opacity=".5"/>
      <circle cx="${X(state.pinPap)}" cy="${Y(cur)}" r="4.5" fill="#4ea8ff" stroke="#0b0f14" stroke-width="1.5"/>
      <g fill="#8a98aa" font-size="10" text-anchor="middle">${ticks.map(t => `<text x="${X(t)}" y="${H2 - pad.b + 13}">${t}″</text>`).join("")}</g>
      <text x="${(W2 + pad.l) / 2}" y="${H2 - 2}" fill="#8a98aa" font-size="10" text-anchor="middle">PIN–PAP 距離</text>
      <text x="10" y="${(H2 - pad.b + pad.t) / 2}" fill="#8a98aa" font-size="10" text-anchor="middle" transform="rotate(-90 10 ${(H2 - pad.b + pad.t) / 2})">″/回転</text>
      <text x="${pad.l + 2}" y="${pad.t + 8}" fill="#5d6b7e" font-size="9">${maxY.toFixed(2)}</text>`;
  }

  // ================================================================= URL hash
  const HASH_KEYS = { coreType: "c", circumference: "C", pinToCg: "po", cgAngle: "ca", pinToMb: "mb", cgInput: "ci", cgToMb: "cm", cgSide: "cs",
    thumbPitchFwd: "tpf", thumbPitchLat: "tpl", middlePitchFwd: "mpf", middlePitchLat: "mpl", ringPitchFwd: "rpf", ringPitchLat: "rpl", handedness: "h", papOver: "x", papUp: "y", drill: "d", pinPap: "p", val: "v", rgLow: "rg", diff: "df", intDiff: "id", thumbOffset: "to", thumbOval: "tov", thumbOvalMm: "tom", thumbOvalAngle: "toa", thumbOvalSide: "tos", thumbOvalDepth: "tod", spanMode: "sm", middleGripLift: "mgl", ringGripLift: "rgl",
    thumbDd: "tdd", thumbDdCount: "tdn", thumbDdAlign: "tdal", thumbDd1Depth: "td1z", thumbDd2Depth: "td2z", thumbDd3Depth: "td3z", thumbDd2Delta: "td2d", thumbDd3Delta: "td3d", thumbDd4Delta: "td4d",
    middleDd: "mdd", middleDdCount: "mdn", middleDdAlign: "mdal", middleDd1Depth: "md1z", middleDd2Depth: "md2z", middleDd3Depth: "md3z", middleDd2Delta: "md2d", middleDd3Delta: "md3d", middleDd4Delta: "md4d",
    ringDd: "rdd", ringDdCount: "rdn", ringDdAlign: "rdal", ringDd1Depth: "rd1z", ringDd2Depth: "rd2z", ringDd3Depth: "rd3z", ringDd2Delta: "rd2d", ringDd3Delta: "rd3d", ringDd4Delta: "rd4d",
    pinkyDd: "kdd", pinkyDdCount: "kdn", pinkyDdAlign: "kdal", pinkyDd1Depth: "kd1z", pinkyDd2Depth: "kd2z", pinkyDd3Depth: "kd3z", pinkyDd2Delta: "kd2d", pinkyDd3Delta: "kd3d", pinkyDd4Delta: "kd4d",
    pinErr: "pe", pinErrDir: "pd", psaErr: "se", psaErrDir: "sd",
    weightLb: "w", topWeight: "tw", density: "rho", bowlingStyle: "bs", twoHandThumbUse: "tu",
    middleSpan: "sm", ringSpanOffset: "so", bridge: "br", middleNoThumbOffset: "mo", ringNoThumbOffset: "ro",
    middleGripType: "mgt", middleGripOuter: "mgo", middleGripInner: "mgi", middleBareDia: "mbd", middleDepth: "mh",
    ringGripType: "rgt", ringGripOuter: "rgo", ringGripInner: "rgi", ringBareDia: "rbd", ringDepth: "rh",
    thumbInner: "ti", thumbSolid: "ts", thumbSolidOuter: "tso", thumbDepth: "th",
    speed: "sp", rpm: "rpm", axisRot: "ar", axisTilt: "at", launch: "la", release: "rb", patLen: "pl", patVol: "pv", house: "hs", oilPattern: "op", muDry: "mu", cover: "cv" };
  function toHash() {
    const p = new URLSearchParams();
    for (const [k, h] of Object.entries(HASH_KEYS)) if (state[k] !== DEFAULTS[k]) p.set(h, state[k]);
    return p.toString();
  }
  function fromHash() {
    const p = new URLSearchParams(location.hash.slice(1));
    for (const [k, h] of Object.entries(HASH_KEYS)) {
      if (!p.has(h)) continue;
      const raw = p.get(h);
      if (typeof DEFAULTS[k] === "number") { const v = parseFloat(raw); if (Number.isFinite(v)) state[k] = v; }
      else if (k === "coreType" && ["symmetric", "asymmetric"].includes(raw)) state[k] = raw;
      else if (k === "handedness" && ["right", "left"].includes(raw)) state[k] = raw;
      else if (k === "house" && ["flat", "house"].includes(raw)) state[k] = raw;
      else if (k === "oilPattern" && /^[a-z0-9-]{0,80}$/.test(raw)) state[k] = raw;
      else if (k === "cgInput" && ["angle", "measured"].includes(raw)) state[k] = raw;
      else if (k === "cover") state[k] = raw !== "false";
      else if (/GripType$/.test(k) && (MS.GRIP_TYPES.some(t => t.value === raw) || MS.GRIP_ALIASES[raw])) state[k] = MS.gripType(raw).value;
      else if ((k === "thumbOval" || /Dd$/.test(k)) && ["yes", "no"].includes(raw)) state[k] = raw;
      else if (k === "thumbOvalSide" && ["both", "back", "front"].includes(raw)) state[k] = raw;
      else if (/DdAlign$/.test(k) && ["bottom", "center", "top"].includes(raw)) state[k] = raw;
      else if (k === "spanMode" && MS.SPAN_MODES.some(t => t.value === raw)) state[k] = raw;
      else if (k === "bowlingStyle" && MS.BOWLING_STYLES.some(t => t.value === raw)) state[k] = raw;
      else if ((k === "thumbSolid" || k === "twoHandThumbUse") && ["yes", "no"].includes(raw)) state[k] = raw;
    }
  }


  // ================================================================= oil pattern picker
  const OP = window.OilPattern;
  const oilSel = $("#selOilPattern"), oilQ = $("#oilQ");
  const normQ = v => String(v || "").toLowerCase().replace(/[\s'’\-_.()#]+/g, "");
  function fillOil() {
    const q = normQ(oilQ.value), lib = OP ? OP.library() : [];
    const groups = new Map();
    for (const p of lib) {
      if (q && !normQ(p.name + p.group).includes(q)) continue;
      const g = p.group || "その他";
      if (!groups.has(g)) groups.set(g, []);
      groups.get(g).push(p);
    }
    const esc = t => String(t).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
    const opt = p => `<option value="${p.id}">${esc(p.name)}（${p.length}ft）</option>`;
    const cur = state.oilPattern && OP && OP.find(state.oilPattern);
    const def = OP.find(OP.DEFAULT_ID);
    oilSel.innerHTML = (lib.length ? "" : opt(def))
      + [...groups].sort((a, b) => a[0].localeCompare(b[0], "en")).map(([g, ps]) => `<optgroup label="${esc(g)}（${ps.length}）">${ps.map(opt).join("")}</optgroup>`).join("")
      + (cur && q && !normQ(cur.name + cur.group).includes(q) ? opt(cur) : "");
    oilSel.value = state.oilPattern || OP.DEFAULT_ID;
  }
  function syncOil() {
    if (!oilSel) return;
    if (state.oilPattern && OP && !OP.library().length) loadOilLibrary();
    if (oilSel.value !== (state.oilPattern || OP.DEFAULT_ID) && document.activeElement !== oilSel) fillOil();
    const p = OP ? OP.find(state.oilPattern || OP.DEFAULT_ID) : null;
    $("#oilInfo").innerHTML = p ? `<div class="kv">
        <span>距離</span><b>${p.length} ft</b><span>オイル量</span><b>${p.volume} mL（前 ${p.forward_ml}・後 ${p.reverse_ml}）</b>
        <span>比</span><b>${p.ratio || "—"}</b><span>出典</span><b><a href="${p.url}" target="_blank" rel="noopener">Kegel Pattern Library</a></b></div>` : "";
  }
  // The Kegel library (≈1.2 MB) loads when the simulation tab is first opened, or at
  // start when the saved state names a library pattern.
  let oilLoading = null;
  function loadOilLibrary() {
    if (!OP || OP.library().length || oilLoading) return oilLoading;
    oilLoading = new Promise(resolve => {
      const sc = document.createElement("script");
      sc.src = "js/data/oil-patterns.js";
      sc.onload = () => { fillOil(); if (state.oilPattern) update(); else syncOil(); resolve(); };
      sc.onerror = () => { oilLoading = null; resolve(); };
      document.body.appendChild(sc);
    });
    return oilLoading;
  }
  document.addEventListener("click", e => { if (e.target.closest('[data-tab="sim"], [data-go="sim"]')) loadOilLibrary(); });
  if (oilSel) {
    oilSel.addEventListener("focus", loadOilLibrary);
    fillOil();
    oilQ.addEventListener("input", fillOil);
    oilSel.addEventListener("change", () => {
      const v = oilSel.value;
      state.oilPattern = v; update();
    });
  }

  // ================================================================= 3D lane view
  const laneView = window.LaneView ? window.LaneView.create($("#laneView"), {
    colors: { skid: css("--c-skid"), hook: css("--c-hook"), roll: css("--c-roll"), box: css("--c-box") }
  }) : null;
  function updateLaneView() {
    if (!laneView) return;
    if (!sim) { laneView.setData(null); return; }
    const P = { ...LS.DEFAULT_PATTERN, ...sim.pattern };
    const lay = model.layout, R = model.R;
    const marks = [
      ...model.drill.holes.map(h => ({ dir: normalize(h.center), ang: h.dia / 2 / R, fill: "rgba(8,10,14,.92)", stroke: "rgba(255,255,255,.35)" })),
      { dir: lay.pin, ang: 0.28 / R, fill: "#ffd84d" },
      { dir: lay.pap, ang: 0.3 / R, fill: "#4cc2ff" }
    ];
    laneView.setData({
      sim: sim.drilled, box: sim.box, hand: state.handedness, radius: R, marks, spat: { ft: SPAT_FT, board: window.Evaluate.boardAtFt(sim.drilled.samples, SPAT_FT) },
      oil: { length: P.length, at: (ft, y) => LS.oilAt(ft, y, P) },
      key: [P.id || "", P.length, P.volume, P.house].join(",")
    });
  }
  if (laneView) {
    const playBtn = $("#btnPlay"), slider = $("#laneT");
    laneView.onTick((t, end, playing) => {
      playBtn.textContent = playing ? "❚❚ 止める" : "▶ 投げる";
      if (document.activeElement !== slider) slider.value = end ? Math.round(t / end * 1000) : 1000;
    });
    playBtn.addEventListener("click", () => laneView.toggle());
    slider.addEventListener("input", () => { laneView.pause(); laneView.seek(+slider.value / 1000 * laneView.duration()); });
    $("#selLaneSpeed").addEventListener("change", e => laneView.setSpeed(+e.target.value));
    $("#selLaneView").addEventListener("change", e => {
      const top = e.target.value === "top";
      $("#laneView").hidden = top; $("#lane").hidden = !top;
      if (top) drawLane(); else laneView.setView(e.target.value);
    });
    new ResizeObserver(() => laneView.draw()).observe($("#laneView"));
  }

  // ================================================================= update loop
  let hashTimer = 0;
  function update() {
    model = compute();
    syncFields();
    updatePanels();
    drawMap();
    syncOil();
    scheduleSim();
    scheduleStrike();
    if (currentView !== "free" && !anim) setView(currentView, false);
    else requestDraw();
    clearTimeout(hashTimer);
    hashTimer = setTimeout(() => history.replaceState(null, "", "#" + toHash()), 250);
    emit("model");
  }

  // ================================================================= API for the management screens
  const apiListeners = new Set();
  function emit(kind) { apiListeners.forEach(f => { try { f(kind); } catch (e) { console.error(e); } }); }
  window.DesignerAPI = {
    DEFAULTS,
    // cgAngle is the angle actually used (also when the CG is entered as a measured CG–MB distance)
    getState: () => ({ ...state, cgAngle: model ? +model.cgAngle.toFixed(2) : state.cgAngle }),
    /** Merge values into the designer (unknown keys are ignored) and recompute. */
    apply(partial) {
      for (const [k, v] of Object.entries(partial || {})) if (k in DEFAULTS && v != null && (v !== "" || k === "oilPattern")) state[k] = v;
      update();
    },
    getModel: () => model,
    getSim: () => sim,
    getTolerance: () => tol,
    warnings: () => (model ? [...model.layout.warnings, ...physicsWarnings(), ...model.drill.warnings] : []),
    onUpdate(f) { apiListeners.add(f); return () => apiListeners.delete(f); },
    redraw() { requestDraw(); drawMap(); drawLane(); },
    /** Core outer shape of the selected ball (key of window.CORE_SHAPES.cores), or null for the generic shape. */
    setCoreShape(key) { const k = key && window.CORE_SHAPES && window.CORE_SHAPES.cores[key] ? key : null; if (k !== coreShapeKey) { coreShapeKey = k; requestDraw(); } },
    getCoreShape: () => coreShapeKey
  };

  function toast(msg) {
    const t = $("#toast"); t.textContent = msg; t.classList.add("show");
    clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove("show"), 1600);
  }
  async function copy(text, msg) {
    try { await navigator.clipboard.writeText(text); toast(msg); }
    catch { toast("コピーできませんでした"); }
  }

  // ================================================================= init & events
  buildFields($("#layoutFields"), FIELDS.layout);
  buildFields($("#gripMoreFields"), FIELDS.gripMore);
  buildFields($("#deliveryFields"), FIELDS.delivery);
  // canvases inside folded sections have no size until opened
  document.querySelectorAll("details").forEach(d => d.addEventListener("toggle", () => { if (d.open) { drawMap(); drawLane(); } }));
  $("#cardLaneResult").addEventListener("toggle", updateLaneTable);
  buildFields($("#weightFields"), FIELDS.weight);
  buildFields($("#ballFields"), FIELDS.ball);
  buildFields($("#cgFields"), FIELDS.cg);
  buildFields($("#markFields"), FIELDS.marks);
  buildFields($("#physicsFields"), FIELDS.physics);
  document.querySelectorAll("select[data-bind]").forEach(sel => sel.addEventListener("change", () => set(sel.dataset.bind, sel.dataset.num ? +sel.value : sel.value)));
  // Shell transparency (view only, as in the first version of the app).
  const alphaEl = $("#alpha");
  alphaEl.addEventListener("input", () => { shellAlpha = +alphaEl.value / 100; $("#alphaLabel").textContent = `${alphaEl.value}%`; requestDraw(); });
  document.querySelectorAll("input[data-layer]").forEach(b => {
    b.checked = !!layers[b.dataset.layer];
    b.addEventListener("change", () => { layers[b.dataset.layer] = b.checked; requestDraw(); });
  });
  $("#btnReset").addEventListener("click", () => { Object.assign(state, DEFAULTS); zoom = 1; currentView = "home"; update(); });
  $("#btnShare").addEventListener("click", () => copy(location.href.split("#")[0] + "#" + toHash(), "共有URLをコピーしました"));
  $("#btnJson").addEventListener("click", () => {
    const lay = model.layout, R = model.R, d = lay.derived;
    const v = u => u ? u.map(x => +(x * R).toFixed(5)) : null;
    const out = {
      inputs: { ...state },
      radius: +R.toFixed(5),
      frame: "ball frame, inches; PIN = +Z",
      pin: v(lay.pin), cg: v(lay.cg), psa: v(lay.psa), mb: v(lay.mb),
      pap: v(lay.pap), gripCenter: v(lay.gripCenter),
      gripFrame: { up: lay.gripFrame.up, right: lay.gripFrame.right },
      pinInGrip: d.pinInGrip, pinToGc: d.pinToGc, pinBuffer: d.pinBuffer,
      psaToPap: d.psaToPap, cgToPap: d.cgToPap,
      drilled: {
        before: model.drill.before, after: model.drill.after,
        staticWeightsOz: model.drill.staticWeights, removedOz: +model.drill.removed.toFixed(3),
        pinAfter: v(model.drill.frame.low), highAxisAfter: v(model.drill.frame.high),
        holes: model.drill.holes.map(h => ({ name: h.name, center: v(h.center), dia: h.dia, depth: h.depth, massOz: +h.mass.toFixed(3) })),
      },
      lane: sim ? { box: sim.box.events, drilled: sim.drilled.events } : null,
      warnings: [...lay.warnings, ...physicsWarnings(), ...model.drill.warnings].map(w => w.text)
    };
    copy(JSON.stringify(out, null, 2), "結果JSONをコピーしました（C = gripCenter）");
  });

  // pointer: trackball
  let drag = null;
  canvas.addEventListener("pointerdown", e => {
    drag = { x: e.clientX, y: e.clientY }; canvas.setPointerCapture(e.pointerId); canvas.classList.add("dragging");
    anim = null;
  });
  canvas.addEventListener("pointermove", e => {
    if (!drag) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    drag = { x: e.clientX, y: e.clientY };
    const a = Math.hypot(dx, dy) * 0.008;
    if (a < 1e-6) return;
    currentView = "free";
    document.querySelectorAll("[data-view]").forEach(b => b.setAttribute("aria-pressed", "false"));
    cam = mat.ortho(mat.mul(mat.axisAngle(normalize([dy, dx, 0]), a), cam));
    requestDraw();
  });
  const endDrag = () => { drag = null; canvas.classList.remove("dragging"); };
  canvas.addEventListener("pointerup", endDrag);
  canvas.addEventListener("pointercancel", endDrag);
  canvas.addEventListener("wheel", e => {
    e.preventDefault();
    zoom = Math.min(2.6, Math.max(.6, zoom * Math.exp(-e.deltaY * 0.0015)));
    requestDraw();
  }, { passive: false });
  canvas.addEventListener("dblclick", () => { zoom = 1; setView("home"); });
  const vg = $("#btnViewGrip");
  if (vg) vg.addEventListener("click", () => { const g = currentView !== "grip"; setView(g ? "grip" : "home"); vg.textContent = g ? "全体を見る" : "グリップ側から"; });
  window.addEventListener("keydown", e => {
    if (e.target.matches("input, textarea, select")) return;
    const map = { g: "grip", p: "pin", a: "pap", s: "side" };
    if (map[e.key]) setView(map[e.key]);
  });
  new ResizeObserver(() => { requestDraw(); drawMap(); }).observe(canvas);
  new ResizeObserver(() => drawMap()).observe(map);
  new ResizeObserver(() => drawLane()).observe($("#lane"));
  window.addEventListener("hashchange", () => { fromHash(); update(); });

  fromHash();
  update();
  setView("home", false);
})();
