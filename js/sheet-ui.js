/*
 * Mobile-first shell: step tabs, and the measure sheet drawn like the paper
 * measure sheet (finger holes on top with a pitch cross above each, bridge
 * between them, spans down to the thumb hole, thumb pitch cross and the thumb
 * solid choice), with values chosen in place: − / ＋ steppers (typing also
 * works: "4 1/8", "4.125"), chips for the fixed sizes, and a select for the
 * grip type. It follows the measure diagram of the original prototype
 * (Drill-3D-Model, "メジャーシート"), with the same ranges and steps.
 *
 * Edits go to the designer (DesignerAPI.apply); js/manager.js saves them to the
 * selected customer's sheet.
 */
(function () {
  "use strict";
  const API = window.DesignerAPI, MS = window.MeasureSheet, L = window.DrillLayout;
  const $ = s => document.querySelector(s);
  const fr = v => L.formatInches(Math.abs(v), { unit: false, den: 64 }); // sheet values sit on a 1/64 grid
  const FR = v => `${fr(v)}″`;
  const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const NAME = { thumb: "サム", middle: "中指", ring: "薬指" };

  // ===================================================================== tabs
  const TABS = ["customer", "measure", "ball", "layout", "arsenal"];
  function go(tab, { scroll = true } = {}) {
    if (!TABS.includes(tab)) tab = "customer";
    document.querySelectorAll(".tab-btn").forEach(b => b.setAttribute("aria-selected", String(b.dataset.tab === tab)));
    document.querySelectorAll("section.tab").forEach(s => s.classList.toggle("active", s.dataset.tab === tab));
    document.body.dataset.tab = tab;
    try { sessionStorage.setItem("drilllayout.tab", tab); } catch { /* ignore */ }
    if (scroll) window.scrollTo({ top: 0, behavior: "auto" });
    requestAnimationFrame(() => { API.redraw(); if (tab === "measure") drawConnectors(); });
  }
  document.querySelectorAll(".tab-btn").forEach(b => b.addEventListener("click", () => go(b.dataset.tab)));
  document.addEventListener("click", e => { const g = e.target.closest("[data-go]"); if (g) go(g.dataset.go); });
  const vbtn = $("#btnViewSize");
  if (vbtn) vbtn.addEventListener("click", () => {
    const small = document.body.classList.toggle("view-small");
    vbtn.textContent = small ? "3Dを大きく" : "3Dを小さく";
    requestAnimationFrame(() => API.redraw());
  });

  // ===================================================================== value model
  const ST = () => API.getState();
  const hand = () => (ST().handedness === "left" ? -1 : 1);
  const LISTS = {
    GripOuter: () => MS.GRIP_OUTERS,
    GripInner: f => MS.innerOptions(ST()[f + "GripOuter"]),
    BareDia: () => MS.BARE_FINGER_SIZES,
    thumbSolidOuter: () => MS.THUMB_SOLID_OUTERS
  };
  function listFor(key) {
    if (key === "thumbSolidOuter") return LISTS.thumbSolidOuter();
    const m = key.match(/^(middle|ring)(GripOuter|GripInner|BareDia)$/);
    return m ? LISTS[m[2]](m[1]) : null;
  }
  function numDef(key) { const d = MS.NUMERIC[key]; return d ? { min: d[1], max: d[2], step: d[3] } : null; }
  const nearestIn = (list, v) => list.reduce((a, b) => (Math.abs(b - v) < Math.abs(a - v) ? b : a));
  /** Snap a typed / stepped value to what the field allows. */
  function clampValue(key, v) {
    const list = listFor(key);
    if (list) return nearestIn(list, v);
    const d = numDef(key); if (!d) return v;
    const snapped = Math.round(v / d.step) * d.step;
    return +Math.min(d.max, Math.max(d.min, snapped)).toFixed(6);
  }
  function stepValue(key, dir) {
    const v = ST()[key], list = listFor(key);
    if (list) {
      const i = list.indexOf(nearestIn(list, v));
      return list[Math.max(0, Math.min(list.length - 1, i + dir))];
    }
    const d = numDef(key);
    return clampValue(key, v + dir * d.step);
  }
  /** Apply with the dependent fixes (inner diameter follows a new outer diameter). */
  function put(patch) {
    const st = { ...ST(), ...patch };
    for (const f of MS.FINGERS) {
      if (patch[f + "GripOuter"] != null) {
        const inner = MS.innerOptions(st[f + "GripOuter"]);
        patch[f + "GripInner"] = nearestIn(inner, st[f + "GripInner"]);
      }
    }
    if (patch.thumbSolidOuter != null && st.thumbInner > patch.thumbSolidOuter) patch.thumbInner = patch.thumbSolidOuter;
    API.apply(patch);
  }

  // ---------------------------------------------------------------- formatting
  function fmt(key, v) {
    const s = hand();
    if (key === "papOver") return v === 0 ? "0″" : `${(v > 0) === (s > 0) ? "右" : "左"} ${FR(v)}`;
    if (key === "papUp") return v === 0 ? "0″" : `${v > 0 ? "上" : "下"} ${FR(v)}`;
    if (key === "ringSpanOffset" || /NoThumbOffset$/.test(key)) return v === 0 ? "0″" : `${v > 0 ? "+" : "−"}${FR(v)}`;
    return FR(v);
  }
  function parse(key, text) {
    let t = String(text).trim().replace(/[″"]/g, "");
    let sign = 1;
    if (key === "papOver") { if (/左/.test(t)) sign = hand() > 0 ? -1 : 1; else if (/右/.test(t)) sign = hand() > 0 ? 1 : -1; t = t.replace(/[左右]/g, ""); }
    if (key === "papUp") { if (/下/.test(t)) sign = -1; t = t.replace(/[上下]/g, ""); }
    const v = L.parseInches(t.replace(/[−–]/g, "-").replace(/^\+/, "").trim());
    return Number.isFinite(v) ? sign * v : NaN;
  }

  // ===================================================================== components
  const stepper = (key, label, cls = "") => `
    <div class="stp ${cls}" data-stp="${key}">
      ${label ? `<span class="stp-l">${esc(label)}</span>` : ""}
      <div class="stp-row"><button type="button" class="stp-b" data-key="${key}" data-d="-1" aria-label="${esc(label)}を減らす">−</button>
        <input class="stp-v" data-key="${key}" inputmode="text" autocomplete="off" spellcheck="false" aria-label="${esc(label)}">
        <button type="button" class="stp-b" data-key="${key}" data-d="1" aria-label="${esc(label)}を増やす">＋</button></div>
    </div>`;
  /** Pitch cross. up/down = forward/reverse along the grip centerline, left/right = lateral. */
  function pitchCross(h) {
    const b = (pos) => `<button type="button" class="pc-b ${pos}" data-hole="${h}" data-pd="${pos}"></button>`;
    return `<div class="pc" data-pc="${h}"><span class="pc-t">${NAME[h]}ピッチ</span>
      <div class="pc-g">${b("up")}${b("left")}<button type="button" class="pc-c" data-hole="${h}" title="ピッチを0に戻す" aria-label="${NAME[h]}ピッチを0に戻す">┼</button>${b("right")}${b("down")}</div></div>`;
  }
  /** Which pitch key and sign a direction button changes. */
  function pitchMap(h, pos) {
    const s = hand();
    if (pos === "up" || pos === "down") {
      // fingers: toward the thumb (down) = forward; thumb: toward the fingers (up) = forward
      const fwd = h === "thumb" ? pos === "up" : pos === "down";
      return { key: h + "PitchFwd", sign: fwd ? 1 : -1, label: fwd ? "前" : "後" };
    }
    // lateral + = toward the bowler's handed side (right for a right-hander)
    const right = pos === "right";
    return { key: h + "PitchLat", sign: (right ? 1 : -1) * s, label: right ? "右" : "左" };
  }
  function hole(h) {
    return `<div class="holebox" data-holebox="${h}"><span class="stp-l hole-l"></span>
      <div class="hole" data-hole="${h}"><button type="button" class="hole-b up" data-hk="${h}" data-d="1" aria-label="${NAME[h]}を大きく">＋</button>
        <input class="stp-v hole-v" data-hk="${h}" inputmode="text" autocomplete="off" aria-label="${NAME[h]}の径">
        <button type="button" class="hole-b down" data-hk="${h}" data-d="-1" aria-label="${NAME[h]}を小さく">−</button></div></div>`;
  }
  /** Key the big circle edits: the finger size (grip inner) or the bare diameter; thumb inner. */
  function holeKey(h) {
    if (h === "thumb") return "thumbInner";
    return MS.isBare(ST()[h + "GripType"]) ? h + "BareDia" : h + "GripInner";
  }
  const chips = (key, opts) => `<div class="chips" data-chips="${key}">${opts.map(([v, l]) => `<button type="button" class="chip" data-ck="${key}" data-cv="${v}">${esc(l)}</button>`).join("")}</div>`;

  // ===================================================================== measure sheet
  const box = $("#measureSheet");
  let signature = "";
  function render() {
    const st = ST(), s = hand(), thumb = MS.hasThumbHole(st);
    const cols = s > 0 ? ["middle", "ring"] : ["ring", "middle"]; // seen from the bowler, fingers up: middle on the non-dominant side
    const fingerCol = (f, side) => `
      <div class="fcol ${side}" data-f="${f}">
        ${pitchCross(f)}
        <label class="sel"><span class="stp-l">${NAME[f]}グリップ</span><select data-sk="${f}GripType">${MS.GRIP_TYPES.map(t => `<option value="${t.value}">${esc(t.label)}</option>`).join("")}</select></label>
        <div data-show="${f}-grip"><span class="stp-l">${NAME[f]}グリップ外径</span>${chips(f + "GripOuter", MS.GRIP_OUTERS.map(v => [v, FR(v)]))}</div>
      </div>`;
    box.innerHTML = `
      <svg class="ms-lines" aria-hidden="true"></svg>
      <div class="ms-head">
        <div><span class="stp-l">利き手</span>${chips("handedness", [["left", "左投げ"], ["right", "右投げ"]])}</div>
        <label class="sel"><span class="stp-l">投球スタイル</span><select data-sk="bowlingStyle">${MS.BOWLING_STYLES.map(t => `<option value="${t.value}">${esc(t.label)}</option>`).join("")}</select></label>
        <label class="sel" data-show="two-hand"><span class="stp-l">両手投げのサム</span><select data-sk="twoHandThumbUse"><option value="yes">使用する</option><option value="no">使用しない（サム穴なし）</option></select></label>
      </div>
      <div class="ms-fingers">${fingerCol(cols[0], "l")}${fingerCol(cols[1], "r")}</div>
      <div class="ms-holes">${hole(cols[0])}<div class="ms-bridge">${stepper("bridge", "ブリッジ", "small")}</div>${hole(cols[1])}</div>
      <div class="ms-fingers">
        <div class="fcol l">${stepper(cols[0] + "Depth", NAME[cols[0]] + " 深さ", "small")}<p class="ms-read" data-read="${cols[0]}"></p></div>
        <div class="fcol r">${stepper(cols[1] + "Depth", NAME[cols[1]] + " 深さ", "small")}<p class="ms-read" data-read="${cols[1]}"></p></div>
      </div>
      ${thumb ? `
      <div class="ms-fingers ms-spans">
        <div class="fcol ${cols[0] === "middle" ? "l" : "r"}" style="order:${cols[0] === "middle" ? 0 : 1}">${stepper("middleSpan", "中指スパン（メイン）")}</div>
        <div class="fcol ${cols[0] === "middle" ? "r" : "l"}" style="order:${cols[0] === "middle" ? 1 : 0}">${stepper("ringSpanOffset", "薬指スパン差分")}<p class="ms-read" data-read="ringSpan"></p></div>
      </div>
      <div class="ms-thumb">
        ${hole("thumb")}
        <div class="tcol">${pitchCross("thumb")}</div>
      </div>
      <div class="ms-tdepth">${stepper("thumbDepth", "サム深さ", "small")}</div>
      <p class="ms-read center" data-read="thumb"></p>
      <div class="ms-solid"><span class="stp-l">Thumb Solid（サムソリッド）</span>${chips("thumbSolidPick", [...MS.THUMB_SOLID_OUTERS.map(v => [v, `${FR(v)} Solid`]), ["no", "なし"]])}</div>`
      : `
      <div class="ms-fingers ms-spans">
        <div class="fcol l">${stepper(cols[0] + "NoThumbOffset", NAME[cols[0]] + " 基準線オフセット")}</div>
        <div class="fcol r">${stepper(cols[1] + "NoThumbOffset", NAME[cols[1]] + " 基準線オフセット")}</div>
      </div>
      <p class="note center">サム穴なし（${st.bowlingStyle === "thumbless" ? "サムレス" : "両手投げ・サムを使わない"}）：指穴の位置は基準線からの距離で決めます。</p>`}
      <p class="note ms-def">スパン：サム内径の端 → 指穴の開口（グリップ外径）の端。ブリッジ：指穴の開口どうしの最短距離。ピッチ：十字の矢印方向を押すと 1/16″ ずつ、中央で 0。</p>
      <div class="ms-warn" id="sheetWarn"></div>`;
    signature = sig();
    refresh();
  }
  const sig = () => { const st = ST(); return [st.handedness, MS.hasThumbHole(st)].join("|"); };

  function refresh() {
    if (!box.innerHTML || sig() !== signature) { render(); return; }
    const st = ST(), act = document.activeElement;
    box.querySelectorAll(".stp-v[data-key]").forEach(el => { if (el !== act) { el.value = fmt(el.dataset.key, st[el.dataset.key]); el.classList.remove("invalid"); } });
    box.querySelectorAll(".hole-v").forEach(el => { const k = holeKey(el.dataset.hk); if (el !== act) { el.value = FR(st[k]); el.classList.remove("invalid"); } });
    box.querySelectorAll("[data-holebox]").forEach(el => {
      const h = el.dataset.holebox, z = MS.holeSizing(st, h), bare = h !== "thumb" && MS.isBare(st[h + "GripType"]);
      el.querySelector(".hole-l").textContent = h === "thumb" ? "サム内径" : bare ? `${NAME[h]} 素掘り径` : `${NAME[h]} サイズ`;
      el.querySelector(".hole").classList.toggle("insert", z.insertLen > 0 && z.innerDia < z.drillDia);
    });
    box.querySelectorAll("select[data-sk]").forEach(el => { if (el !== act) el.value = String(st[el.dataset.sk]); });
    box.querySelectorAll(".chip").forEach(el => {
      const k = el.dataset.ck, v = el.dataset.cv;
      let on;
      if (k === "thumbSolidPick") on = v === "no" ? st.thumbSolid === "no" : st.thumbSolid !== "no" && Math.abs(+v - st.thumbSolidOuter) < 1e-9;
      else on = typeof st[k] === "number" ? Math.abs(+v - st[k]) < 1e-9 : String(st[k]) === v;
      el.classList.toggle("on", on);
      el.setAttribute("aria-pressed", String(on));
    });
    box.querySelectorAll(".pc-b").forEach(el => {
      const m = pitchMap(el.dataset.hole, el.dataset.pd), v = +st[m.key] || 0;
      const active = v !== 0 && Math.sign(v) === m.sign;
      el.innerHTML = `<span>${m.label}</span>${active ? `<b>${fr(v)}</b>` : "<i>＋</i>"}`;
      el.classList.toggle("on", active);
    });
    for (const f of MS.FINGERS) {
      const bare = MS.isBare(st[f + "GripType"]);
      box.querySelectorAll(`[data-show="${f}-grip"]`).forEach(el => { el.style.display = bare ? "none" : ""; });
      const z = MS.holeSizing(st, f), r = box.querySelector(`[data-read="${f}"]`);
      if (r) r.textContent = bare ? `穴径 ${FR(z.drillDia)}（${z.label}）` : `穴径 ${FR(z.drillDia)}・内径 ${FR(z.innerDia)}・肉厚 ${FR(z.wall)}`;
    }
    box.querySelectorAll('[data-show="two-hand"]').forEach(el => { el.style.display = st.bowlingStyle === "twoHand" ? "" : "none"; });
    const rs = box.querySelector('[data-read="ringSpan"]'); if (rs) rs.textContent = `薬指スパン ${FR(st.middleSpan + st.ringSpanOffset)}`;
    const rt = box.querySelector('[data-read="thumb"]');
    if (rt) { const z = MS.holeSizing(st, "thumb"); rt.textContent = st.thumbSolid !== "no" ? `サムソリッド外径 ${FR(z.drillDia)}・内径 ${FR(z.innerDia)}・肉厚 ${FR(z.wall)}` : `サム素掘り ${FR(z.drillDia)}`; }
    const w = MS.validate(st, st).filter(x => x.level === "warn");
    $("#sheetWarn").innerHTML = w.map(x => `<span class="warn">${esc(x.text)}</span>`).join("<br>");
    refreshPap();
    drawConnectors();
  }

  /** Lines between the hole circles (finger–finger, fingers–thumb), like the paper sheet. */
  function drawConnectors() {
    const svg = box.querySelector(".ms-lines"); if (!svg || !box.offsetParent) return;
    const B = box.getBoundingClientRect();
    const c = h => { const el = box.querySelector(`.hole[data-hole="${h}"]`); if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2 - B.left, y: r.top + r.height / 2 - B.top }; };
    const m = c("middle"), r = c("ring"), t = c("thumb");
    svg.setAttribute("viewBox", `0 0 ${B.width} ${B.height}`);
    const ln = (a, b) => (a && b ? `<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}"/>` : "");
    svg.innerHTML = ln(m, r) + ln(m, t) + ln(r, t);
  }

  // ---------------------------------------------------------------- events
  function commitInput(el) {
    const key = el.dataset.key || holeKey(el.dataset.hk);
    const v = parse(key, el.value);
    if (!Number.isFinite(v)) { el.classList.add("invalid"); return; }
    el.classList.remove("invalid");
    put({ [key]: clampValue(key, v) });
    el.value = fmt(key, ST()[key]);
  }
  function onClick(e) {
    const b = e.target.closest("button"); if (!b) return;
    if (b.classList.contains("stp-b")) { put({ [b.dataset.key]: stepValue(b.dataset.key, +b.dataset.d) }); return; }
    if (b.classList.contains("hole-b")) { const k = holeKey(b.dataset.hk); put({ [k]: stepValue(k, +b.dataset.d) }); return; }
    if (b.classList.contains("pc-b")) {
      const m = pitchMap(b.dataset.hole, b.dataset.pd);
      const v = Math.max(-1, Math.min(1, +((+ST()[m.key] || 0) + m.sign / 16).toFixed(6)));
      put({ [m.key]: v }); return;
    }
    if (b.classList.contains("pc-c")) { put({ [b.dataset.hole + "PitchFwd"]: 0, [b.dataset.hole + "PitchLat"]: 0 }); return; }
    if (b.classList.contains("chip")) {
      const k = b.dataset.ck, v = b.dataset.cv;
      if (k === "thumbSolidPick") put(v === "no" ? { thumbSolid: "no" } : { thumbSolid: "yes", thumbSolidOuter: +v });
      else put({ [k]: Number.isFinite(+v) && k !== "handedness" ? +v : v });
    }
  }
  function onKey(e) {
    const el = e.target; if (!el.classList.contains("stp-v")) return;
    const key = el.dataset.key || holeKey(el.dataset.hk);
    if (e.key === "Enter") { commitInput(el); el.blur(); }
    if (e.key === "ArrowUp" || e.key === "ArrowDown") { e.preventDefault(); put({ [key]: stepValue(key, e.key === "ArrowUp" ? 1 : -1) }); }
  }
  for (const root of [box]) {
    root.addEventListener("click", onClick);
    root.addEventListener("keydown", onKey);
    root.addEventListener("change", e => {
      const el = e.target;
      if (el.matches(".stp-v")) commitInput(el);
      else if (el.matches("select[data-sk]")) put({ [el.dataset.sk]: el.value });
    });
    root.addEventListener("focusin", e => { if (e.target.matches(".stp-v")) setTimeout(() => e.target.select(), 0); });
  }

  // ===================================================================== PAP (個人PAP・回転軸)
  const papBox = $("#papBox");
  papBox.innerHTML = ["papOver", "papUp"].map(k => `<div class="ctl"><label class="frow" for="pap_${k}"><span class="n">${k === "papOver" ? "左右（GCから）" : "上下（GCから）"}</span><select class="fsel" id="pap_${k}" data-pap="${k}"></select></label></div>`).join("")
    + `<p class="note">GCからPAPまでの距離（1/16″刻み）。</p>`;
  let papSig = "";
  function refreshPap() {
    const st = ST(), sig = String(hand());
    papBox.querySelectorAll("select[data-pap]").forEach(sel => {
      const k = sel.dataset.pap, [, , min, max, step] = [0, ...MS.NUMERIC[k]];
      if (papSig !== sig || !sel.options.length) {
        const n = Math.round((max - min) / step), opts = [];
        for (let i = 0; i <= n; i++) { const v = +(min + i * step).toFixed(6); opts.push(`<option value="${v}">${fmt(k, v)}</option>`); }
        sel.innerHTML = opts.join("");
      }
      if (document.activeElement !== sel) sel.value = String(+(+st[k]).toFixed(6));
    });
    papSig = sig;
  }
  papBox.addEventListener("change", e => { const el = e.target; if (el.matches("select[data-pap]")) put({ [el.dataset.pap]: +el.value }); });

  API.onUpdate(kind => { if (kind === "model") refresh(); });
  window.addEventListener("resize", () => drawConnectors());
  render();
  let start = "customer";
  try { start = sessionStorage.getItem("drilllayout.tab") || "customer"; } catch { /* ignore */ }
  go(start, { scroll: false });
  window.UIShell = { go, refresh };
})();
