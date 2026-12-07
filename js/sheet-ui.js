/*
 * Mobile-first shell: step tabs, and the measure sheet drawn like the paper
 * measure sheet (finger holes on top, bridge between them, spans down to the
 * thumb hole, thumb solid). Each value is a labelled pill at its place on the
 * form; tapping it opens a picker for that value. It follows the measure diagram of the original prototype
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

  // ===================================================================== measure sheet
  // The paper form: finger holes on top, bridge between them, spans down to the
  // thumb. Every value sits where it belongs on the form as a "pill" (what it is
  // + its value); tapping a pill opens the picker for that value in place.
  // Middle = blue, ring = purple, thumb = orange, distances = green.
  const COLOR = { middle: "c-mid", ring: "c-ring", thumb: "c-thumb" };
  const signedPitch = (h, kind, v) => {
    if (!v) return "0（まっすぐ）";
    if (kind === "Fwd") return `${v > 0 ? "前" : "後"} ${FR(v)}`;
    const right = (v > 0) === (hand() > 0);
    return `${right ? "右" : "左"} ${FR(v)}`;
  };
  /** Options of a value as [value, label]. */
  function optionsFor(key) {
    const st = ST();
    let m;
    if (key === "thumbSolidPick") return [...MS.THUMB_SOLID_OUTERS.map(v => [String(v), `${FR(v)} Solid`]), ["no", "なし（素掘り）"]];
    if (key === "handedness") return [["right", "右投げ"], ["left", "左投げ"]];
    if (key === "bowlingStyle") return MS.BOWLING_STYLES.map(t => [t.value, t.label]);
    if (key === "twoHandThumbUse") return [["yes", "使用する"], ["no", "使用しない"]];
    if ((m = key.match(/^(middle|ring)GripType$/))) return MS.GRIP_TYPES.map(t => [t.value, t.label]);
    const list = listFor(key);
    if (list) return list.map(v => [String(v), FR(v)]);
    const d = numDef(key); if (!d) return [];
    const out = [], n = Math.round((d.max - d.min) / d.step);
    for (let i = 0; i <= n; i++) {
      const v = +(d.min + i * d.step).toFixed(6);
      let label;
      if ((m = key.match(/^(middle|ring|thumb)Pitch(Fwd|Lat)$/))) label = signedPitch(m[1], m[2], v);
      else if (key === "ringSpanOffset") label = `${FR(st.middleSpan + v)}（中指${v === 0 ? "と同じ" : (v > 0 ? "+" : "−") + FR(v)}）`;
      else label = fmt(key, v);
      out.push([String(v), label]);
    }
    return out;
  }
  const valueOf = key => {
    const st = ST();
    if (key === "thumbSolidPick") return st.thumbSolid === "no" ? "no" : String(st.thumbSolidOuter);
    const v = st[key];
    return typeof v === "number" ? String(+v.toFixed(6)) : String(v);
  };
  const holeKey = h => (h === "thumb" ? "thumbInner" : MS.isBare(ST()[h + "GripType"]) ? h + "BareDia" : h + "GripInner");

  // Pill placement on a 600 px tall form (x in %, y in px).
  function layout(thumb) {
    const s = hand(), LF = s > 0 ? "middle" : "ring", RF = s > 0 ? "ring" : "middle";
    const X = { [LF]: 25, [RF]: 75 };
    const P = [];
    const pill = (key, label, x, y, w, c, extra = "") => P.push({ key, label, x, y, w, c, extra });
    for (const f of ["middle", "ring"]) {
      const x = X[f], c = COLOR[f], n = NAME[f];
      pill(f + "PitchFwd", `${n}ピッチ 前後`, x, 24, 44, c);
      pill(f + "PitchLat", `${n}ピッチ 左右`, x, 66, 44, c);
      pill("@hole:" + f, "", x, 168, 25, c, "in-hole");
      pill(f + "GripType", `${n}グリップ`, x, 236, 44, c);
      pill(f + "GripOuter", `${n}グリップ外径`, x, 278, 44, c);
      pill(f + "Depth", `${n}の深さ`, x, 320, 44, c);
    }
    pill("bridge", "ブリッジ", 50, 160, 22, "c-dist");
    if (thumb) {
      pill("middleSpan", "中指スパン", X.middle, 382, 44, "c-dist");
      pill("ringSpanOffset", "薬指スパン", X.ring, 382, 44, "c-dist");
      pill("@hole:thumb", "", 50, 498, 25, COLOR.thumb, "in-hole");
      pill("thumbPitchFwd", "サムピッチ 前後", 84, 466, 30, COLOR.thumb);
      pill("thumbPitchLat", "サムピッチ 左右", 84, 514, 30, COLOR.thumb);
      pill("thumbDepth", "サムの深さ", 16, 490, 30, COLOR.thumb);
      pill("thumbSolidPick", "サムソリッド", 50, 568, 56, COLOR.thumb);
    } else {
      pill(LF + "NoThumbOffset", `${NAME[LF]} 基準線から`, X[LF], 382, 44, COLOR[LF]);
      pill(RF + "NoThumbOffset", `${NAME[RF]} 基準線から`, X[RF], 382, 44, COLOR[RF]);
    }
    return { P, X };
  }
  const box = $("#measureSheet");
  let signature = "";
  function render() {
    const st = ST(), thumb = MS.hasThumbHole(st);
    const { P, X } = layout(thumb);
    const hole = (h, x, y) => `<div class="p-hole ${COLOR[h]}" data-hole="${h}" style="left:${x}%;top:${y}px"><span class="p-name">${NAME[h]}</span></div>`;
    const top = k => `<div class="ctl"><label class="frow"><span class="n">${{ handedness: "利き手", bowlingStyle: "投球スタイル", twoHandThumbUse: "両手投げのサム" }[k]}</span><select class="fsel" data-k="${k}"></select></label></div>`;
    box.innerHTML = `
      <div class="ms-top">${top("handedness")}${top("bowlingStyle")}<div data-show="two-hand">${top("twoHandThumbUse")}</div></div>
      <div class="ms-key"><span><i style="background:var(--c-fmid)"></i>中指</span><span><i style="background:var(--c-fring)"></i>薬指</span>${thumb ? `<span><i style="background:var(--c-fthumb)"></i>サム</span>` : ""}<span><i style="background:var(--c-dist)"></i>距離（スパン・ブリッジ）</span><span>値をタップして選ぶ</span></div>
      <div class="paper${thumb ? "" : " nothumb"}">
        <svg aria-hidden="true"></svg>
        ${hole("middle", X.middle, 160)}${hole("ring", X.ring, 160)}${thumb ? hole("thumb", 50, 490) : ""}
        ${P.map(p => `<div class="pill ${p.c} ${p.extra}" data-pill="${p.key}" style="left:${p.x}%;top:${p.y}px;width:${p.w}%">${p.label ? `<span class="pl">${esc(p.label)}</span>` : ""}<span class="pv"></span><select aria-label="${esc(p.label || "穴のサイズ")}"></select></div>`).join("")}
      </div>
      <table class="ms-sum" id="msSum"></table>
      <p class="note ms-def">
        <b>スパン</b>：サム内径の端 → 指穴の開口（グリップ外径）の端。<b>ブリッジ</b>：2つの指穴の開口どうしの最短距離。<br>
        <b>ピッチ</b>：指穴は「前」がサム側、サムは「前」が指穴側。左右は投げる人から見た向き。<br>
        <b>指穴の丸の中</b>：グリップを入れるときはフィンガーサイズ（グリップ内径）、使用なしのときは素掘りの穴径。<b>サムの丸の中</b>：サムの内径。
      </p>
      <div class="ms-warn" id="sheetWarn"></div>`;
    signature = sig();
    refresh();
  }
  const sig = () => { const st = ST(); return [st.handedness, MS.hasThumbHole(st)].join("|"); };
  const optCache = new WeakMap();
  function fillSelect(sel, key) {
    const opts = optionsFor(key), k = JSON.stringify(opts);
    if (optCache.get(sel) !== k) { sel.innerHTML = opts.map(([v, l]) => `<option value="${esc(v)}">${esc(l)}</option>`).join(""); optCache.set(sel, k); }
    const v = valueOf(key);
    if (![...sel.options].some(o => o.value === v)) { const o = document.createElement("option"); o.value = v; o.textContent = fmt(key, +v); sel.prepend(o); }
    if (document.activeElement !== sel) sel.value = v;
    const o = sel.options[sel.selectedIndex];
    return o ? o.textContent : v;
  }
  function refresh() {
    if (!box.innerHTML || sig() !== signature) { render(); return; }
    const st = ST();
    box.querySelectorAll("select[data-k]").forEach(sel => fillSelect(sel, sel.dataset.k));
    box.querySelectorAll("[data-pill]").forEach(el => {
      let key = el.dataset.pill;
      const h = key.startsWith("@hole:") ? key.slice(6) : null;
      if (h) key = holeKey(h);
      const sel = el.querySelector("select");
      sel.dataset.key = key;
      const txt = fillSelect(sel, key);
      el.querySelector(".pv").textContent = h ? FR(st[key]) : txt.replace(/（.*$/, "");
      if (h) sel.setAttribute("aria-label", h === "thumb" ? "サム内径" : MS.isBare(st[h + "GripType"]) ? `${NAME[h]} 素掘り径` : `${NAME[h]} フィンガーサイズ`);
      el.classList.toggle("zero", /Pitch/.test(key) && !+st[key]);
      // grip outer only with a grip
      const f = key.match(/^(middle|ring)GripOuter$/);
      if (f) el.style.display = MS.isBare(st[f[1] + "GripType"]) ? "none" : "";
    });
    box.querySelectorAll("[data-hole]").forEach(el => {
      const h = el.dataset.hole, z = MS.holeSizing(st, h);
      el.classList.toggle("insert", z.insertLen > 0 && z.innerDia < z.drillDia);
      const nm = el.querySelector(".p-name");
      nm.textContent = h === "thumb" ? "サム 内径" : MS.isBare(st[h + "GripType"]) ? `${NAME[h]} 素掘り径` : `${NAME[h]} サイズ`;
    });
    box.querySelectorAll('[data-show="two-hand"]').forEach(el => { el.style.display = st.bowlingStyle === "twoHand" ? "" : "none"; });
    // summary in words
    const thumb = MS.hasThumbHole(st);
    const pitchTxt = h => `${signedPitch(h, "Fwd", st[h + "PitchFwd"])}・${signedPitch(h, "Lat", st[h + "PitchLat"])}`.replace(/（まっすぐ）/g, "");
    const fingerTxt = f => {
      const z = MS.holeSizing(st, f), bare = MS.isBare(st[f + "GripType"]);
      return `${esc(z.label)}　${bare ? `穴径 ${FR(z.drillDia)}` : `外径 ${FR(z.drillDia)} / 内径 ${FR(z.innerDia)}`}　深さ ${FR(st[f + "Depth"])}<br>ピッチ ${pitchTxt(f)}`;
    };
    const tz = thumb ? MS.holeSizing(st, "thumb") : null;
    $("#msSum").innerHTML = `
      <tr><th class="c-mid" style="color:var(--c)">中指</th><td>${fingerTxt("middle")}</td></tr>
      <tr><th class="c-ring" style="color:var(--c)">薬指</th><td>${fingerTxt("ring")}</td></tr>
      ${thumb ? `<tr><th class="c-thumb" style="color:var(--c)">サム</th><td>${st.thumbSolid !== "no" ? `ソリッド 外径 ${FR(tz.drillDia)} / ` : "素掘り / "}内径 ${FR(st.thumbInner)}　深さ ${FR(st.thumbDepth)}<br>ピッチ ${pitchTxt("thumb")}</td></tr>
      <tr><th class="c-dist" style="color:var(--c)">距離</th><td>中指スパン ${FR(st.middleSpan)}・薬指スパン ${FR(st.middleSpan + st.ringSpanOffset)}・ブリッジ ${FR(st.bridge)}</td></tr>`
      : `<tr><th class="c-dist" style="color:var(--c)">距離</th><td>ブリッジ ${FR(st.bridge)}・基準線から 中指 ${FR(st.middleNoThumbOffset)} / 薬指 ${FR(st.ringNoThumbOffset)}</td></tr>`}`;
    const w = MS.validate(st, st).filter(x => x.level === "warn");
    $("#sheetWarn").innerHTML = w.map(x => `<span class="warn">${esc(x.text)}</span>`).join("<br>");
    refreshPap();
    drawConnectors();
  }

  /** Lines of the form: bridge between the finger holes, spans down to the thumb. */
  function drawConnectors() {
    const paper = box.querySelector(".paper"); if (!paper || !paper.offsetParent) return;
    const svg = paper.querySelector("svg"), B = paper.getBoundingClientRect();
    const c = h => { const el = paper.querySelector(`.p-hole[data-hole="${h}"]`); if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2 - B.left, y: r.top + r.height / 2 - B.top }; };
    const m = c("middle"), r = c("ring"), t = c("thumb");
    svg.setAttribute("viewBox", `0 0 ${B.width} ${B.height}`);
    const ln = (a, b, cls) => (a && b ? `<line class="${cls}" x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}"/>` : "");
    svg.innerHTML = ln(m, r, "l-bridge") + (t ? ln(m, t, "l-span") + ln(r, t, "l-span")
      : `<line class="l-base" x1="0" y1="${B.height - 20}" x2="${B.width}" y2="${B.height - 20}"/>`);
  }

  // ---------------------------------------------------------------- events
  box.addEventListener("change", e => {
    const sel = e.target; if (sel.tagName !== "SELECT") return;
    const key = sel.dataset.k || sel.dataset.key, v = sel.value;
    if (key === "thumbSolidPick") { put(v === "no" ? { thumbSolid: "no" } : { thumbSolid: "yes", thumbSolidOuter: +v }); return; }
    put({ [key]: Number.isFinite(+v) && !/GripType$|handedness|bowlingStyle|twoHandThumbUse/.test(key) ? +v : v });
  });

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
