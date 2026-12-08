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
  const NAME = { thumb: "サム", middle: "中指", ring: "薬指", pinky: "小指" };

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
  // Drawn like the shop's paper measure sheet: finger holes on top with a pitch
  // cross (four arrows) beside each, the bridge between them, depth beside each
  // hole, spans along the lines down to the thumb, the thumb with its pitch cross,
  // thumb solid and thumb offset. Everything sits at computed positions so no two
  // labels overlap at any phone width. Grip, double drill and exact pitch values
  // are in a card per hole under the sheet.
  // Middle = blue, ring = purple, thumb = orange, distances = green.
  const COLOR = { middle: "c-mid", ring: "c-ring", thumb: "c-thumb", pinky: "c-pinky" };
  const STEP = 1 / 16;
  /** Screen direction of a pitch value on the sheet (fingers on top, thumb below). */
  const pitchDir = (h, kind, v) => {
    if (!v) return null;
    if (kind === "Fwd") return (h === "thumb") === (v > 0) ? "up" : "down"; // forward = toward the palm
    return (v > 0) === (hand() > 0) ? "right" : "left";                     // + = toward the handed side
  };
  const ARROW = { up: "↑", down: "↓", left: "←", right: "→" };
  const signedPitch = (h, kind, v) => {
    if (!v) return "0（まっすぐ）";
    const d = pitchDir(h, kind, v);
    if (kind === "Fwd") return `${ARROW[d]} ${FR(v)}（${v > 0 ? "フォワード" : "リバース"}）`;
    return `${ARROW[d]} ${FR(v)}（${d === "right" ? "右" : "左"}）`;
  };
  const offsetTxt = v => (v ? `${(v > 0) === (hand() > 0) ? "→ 右" : "← 左"} ${FR(v)}` : "0（センター）");
  const ovalTxt = (st, h) => {
    const z = MS.holeSizing(st, h);
    if (!z.oval) return "なし";
    return `${z.oval.mode === "both" ? "両側" : "片側"} ${z.oval.shiftMm}mm・${z.oval.angle}°（長さ ${FR(Math.round(z.oval.long * 64) / 64)}）`;
  };
  /** Options of a value as [value, label]. */
  function optionsFor(key) {
    const st = ST();
    let m;
    if (key === "thumbSolidPick") return [...MS.THUMB_SOLID_OUTERS.map(v => [String(v), `${FR(v)} Solid`]), ["no", "なし（素掘り）"]];
    if (key === "handedness") return [["right", "右投げ"], ["left", "左投げ"]];
    if (key === "bowlingStyle") return MS.BOWLING_STYLES.map(t => [t.value, t.label]);
    if (key === "twoHandThumbUse") return [["yes", "使用する"], ["no", "使用しない"]];
    if (/GripType$/.test(key)) return MS.GRIP_TYPES.map(t => [t.value, t.label]);
    if (/Oval$/.test(key)) return MS.OVAL_MODES.map(t => [t.value, t.label]);
    if (key === "pinky") return [["no", "あけない"], ["yes", "あける"]];
    if (key === "gcFingers") return [["mr", "中指・薬指の中点（定義どおり）"], ["all", "小指も含めた指穴の中心"]];
    const list = listFor(key);
    if (list) return list.map(v => [String(v), FR(v)]);
    const d = numDef(key); if (!d) return [];
    const out = [], n = Math.round((d.max - d.min) / d.step);
    for (let i = 0; i <= n; i++) {
      const v = +(d.min + i * d.step).toFixed(6);
      let label;
      if ((m = key.match(/^(middle|ring|thumb)Pitch(Fwd|Lat)$/))) label = signedPitch(m[1], m[2], v);
      else if (key === "ringSpanOffset") label = `${FR(st.middleSpan + v)}（中指${v === 0 ? "と同じ" : (v > 0 ? "+" : "−") + FR(v)}）`;
      else if (key === "thumbOffset") label = offsetTxt(v);
      else if (/OvalMm$/.test(key)) label = `${v} mm（${FR(Math.round(v / 25.4 * 64) / 64)}）`;
      else if (/OvalAngle$/.test(key)) label = `${v}°${v === 0 ? "（横）" : v === 90 ? "（縦）" : ""}`;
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
  const holeKey = h => (h === "thumb" ? "thumbInner" : h === "pinky" ? "pinkyBareDia" : MS.isBare(ST()[h + "GripType"]) ? h + "BareDia" : h + "GripInner");

  // ---------------------------------------------------------------- geometry
  // Positions in px for a paper W px wide. Widths and heights are fixed so the
  // checks in tests (no overlapping boxes) hold from W = 300 up.
  const CW = 124, CH = 112, PW = 92, PH = 44;
  function geometry(W, thumb) {
    const st = ST(), s = hand(), LF = s > 0 ? "middle" : "ring", RF = s > 0 ? "ring" : "middle";
    const pinky = st.pinky === "yes";
    const fd = Math.min(92, Math.round(W * (pinky ? 0.23 : 0.25))), fy = 18 + CH + 14 + fd / 2;
    // with a pinky hole the two fingers move away from the pinky's side
    const shiftX = pinky ? -s * Math.round(W * 0.06) : 0;
    const fx = { [LF]: Math.round(W * 0.3) + shiftX, [RF]: Math.round(W * 0.7) + shiftX };
    const g = { W, LF, RF, fd, fy, fx, box: [], pinky };
    const add = (o) => { g.box.push(o); return o; };
    // pinky: beside the ring finger, outside and a little lower (it is shorter)
    let bottom = fd / 2;
    if (pinky) {
      const pd = Math.round(fd * 0.72), side = s > 0 ? 1 : -1;
      g.px = fx.ring + side * (fd / 2 + 6 + pd / 2); g.py = fy + Math.round(fd * 0.3); g.pd = pd;
      bottom = Math.max(bottom, g.py - fy + pd / 2);
      add({ kind: "hole", hole: "pinky", x: g.px - pd / 2, y: g.py - pd / 2, w: pd, h: pd });
    }
    const rowY = fy + bottom + 12;
    // finger pitch crosses (name above), depth below-outside, bridge between
    for (const f of [LF, RF]) {
      const left = f === LF, cx = pinky ? (left ? CW / 2 + 4 : W - CW / 2 - 4) : left ? Math.max(CW / 2 + 4, fx[f] - 8) : Math.min(W - CW / 2 - 4, fx[f] + 8);
      add({ kind: "cross", hole: f, x: cx - CW / 2, y: 18, w: CW, h: CH });
      add({ kind: "pill", key: f + "Depth", label: `${NAME[f]} 深さ`, c: COLOR[f], x: left ? 4 : W - 4 - PW + 8, y: rowY, w: PW - 8, h: PH });
      add({ kind: "hole", hole: f, x: fx[f] - fd / 2, y: fy - fd / 2, w: fd, h: fd });
    }
    g.bx = (fx[LF] + fx[RF]) / 2;
    add({ kind: "pill", key: "bridge", label: "ブリッジ", c: "c-dist", x: Math.min(W - PW - 4 - 76, Math.max(PW + 4, g.bx - 38)), y: rowY, w: 76, h: PH });
    if (!thumb) {
      const y = rowY + PH + 40;
      add({ kind: "pill", key: LF + "NoThumbOffset", label: `${NAME[LF]} 基準線から`, c: COLOR[LF], x: 4, y, w: W / 2 - 10, h: PH });
      add({ kind: "pill", key: RF + "NoThumbOffset", label: `${NAME[RF]} 基準線から`, c: COLOR[RF], x: W / 2 + 6, y, w: W / 2 - 10, h: PH });
      g.gcY = rowY - 4; // GC = center of the bridge
      g.H = y + PH + 40;
      return g;
    }
    const td = Math.min(96, Math.round(W * 0.27));
    const spanY = rowY + PH + 22, BH = 30;          // span pill + "実測" badge under it
    const crossY = spanY + PH + BH + 34;           // the cross's name sits 16 px above it
    const ty = crossY + CH + 10 + td / 2;          // thumb fully below the cross and the right column
    const crossBox = { kind: "cross", hole: "thumb", x: 4, y: crossY, w: CW, h: CH };
    const off = +st.thumbOffset || 0, shift = Math.round(Math.sign(off * s) * Math.min(Math.abs(off) * 72, 40));
    g.tx = g.bx + shift; g.ty = ty; g.td = td; g.tx0 = g.bx;
    // spans: beside the lines, outside; the drilled ("実測") value under each
    const lineX = (f, y) => fx[f] + (g.tx0 - fx[f]) * (y - fy) / (ty - fy);
    const sy = spanY + PH / 2;
    for (const [key, label, f] of [["middleSpan", "中指スパン", "middle"], ["ringSpanOffset", "薬指スパン", "ring"]]) {
      const w = PW + 8, x = f === LF ? Math.max(4, lineX(LF, sy) - 8 - w) : Math.min(W - 4 - w, lineX(RF, sy) + 8);
      add({ kind: "pill", key, label, c: "c-dist", x, y: spanY, w, h: PH });
      add({ kind: "badge", span: f, x, y: spanY + PH + 2, w, h: BH });
    }
    add(crossBox);
    add({ kind: "hole", hole: "thumb", x: g.tx - td / 2, y: ty - td / 2, w: td, h: td });
    // right column: thumb solid, thumb depth (above the thumb's top)
    const rx = W - 4 - (PW + 18), ry = crossY + 6;
    add({ kind: "pill", key: "thumbSolidPick", label: "サムソリッド", c: COLOR.thumb, x: rx, y: ry, w: PW + 18, h: PH });
    add({ kind: "pill", key: "thumbDepth", label: "サム 深さ", c: COLOR.thumb, x: rx, y: ry + PH + 8, w: PW + 18, h: PH });
    add({ kind: "pill", key: "thumbOffset", label: "サムオフセット", c: COLOR.thumb, x: W / 2 - 66, y: ty + td / 2 + 14, w: 132, h: PH });
    g.H = ty + td / 2 + 14 + PH + 14;
    return g;
  }

  /** Spans as drilled (from the moved thumb) and as on the sheet, on a model ball. */
  function drilledSpans(st) {
    const P = window.DrillPhysics;
    if (!P || !MS.hasThumbHole(st)) return null;
    const lay = { radius: 27 / (2 * Math.PI), handedness: st.handedness, gripFrame: { center: [0, 0, 1], up: [0, 1, 0], right: [1, 0, 0], outward: [0, 0, 1] } };
    try { return P.gripSpans(P.gripHoles(lay, MS.gripSpec(st, st))); } catch (e) { console.error(e); return null; }
  }

  /** SVG of a hole: circle, or the oval of a double drill (exaggerated ×2 to be visible). */
  function holeSvg(st, h, cx, cy, d, color, dashed) {
    const z = MS.holeSizing(st, h);
    const ring = z.insertLen > 0 && z.innerDia < z.drillDia;
    let shape = "", r = d / 2 - (ring ? 7 : 2);
    if (z.oval && !dashed) {
      const ex = Math.max(6, r * 2 * z.oval.extra / z.innerDia * 2), ang = -z.oval.angle * hand();
      const off = z.oval.mode === "one" ? ex / 2 : 0;
      shape = `<g transform="translate(${cx} ${cy}) rotate(${ang}) translate(${off} 0)"><rect x="${-r - ex / 2}" y="${-r}" width="${2 * r + ex}" height="${2 * r}" rx="${r}" class="h-in" style="stroke:var(--c)"/></g>`;
    } else shape = `<circle cx="${cx}" cy="${cy}" r="${r}" class="h-in${dashed ? " ghost" : ""}" style="stroke:var(--c)"/>`;
    const outer = ring && !dashed ? `<circle cx="${cx}" cy="${cy}" r="${d / 2 - 1}" class="h-out"/>` : "";
    return `<g class="${color}">${outer}${shape}</g>`;
  }
  function arrowLine(x1, y1, x2, y2, cls) {
    return `<line class="${cls}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" marker-start="url(#ah)" marker-end="url(#ah)"/>`;
  }

  const box = $("#measureSheet");
  let signature = "";
  function render() {
    const st = ST(), thumb = MS.hasThumbHole(st);
    const top = k => `<div class="ctl"><label class="frow"><span class="n">${{ handedness: "利き手", bowlingStyle: "投球スタイル", twoHandThumbUse: "両手投げのサム" }[k]}</span><select class="fsel" data-k="${k}"></select></label></div>`;
    box.innerHTML = `
      <div class="ms-top">${top("handedness")}${top("bowlingStyle")}<div data-show="two-hand">${top("twoHandThumbUse")}</div></div>
      <div class="ms-key"><span><i style="background:var(--c-fmid)"></i>中指</span><span><i style="background:var(--c-fring)"></i>薬指</span>${thumb ? `<span><i style="background:var(--c-fthumb)"></i>サム</span>` : ""}<span><i style="background:var(--c-dist)"></i>スパン・ブリッジ</span></div>
      <div class="paper${thumb ? "" : " nothumb"}" id="msPaper"></div>
      <p class="note ms-how">値の枠をタップして選びます。ピッチは十字の矢印をタップすると 1/16″ ずつ、その向きに傾きます（反対の矢印で戻ります）。正確な値・グリップ・ダブルドリルは下のカードで選べます。</p>
      <div class="ms-cards" id="msCards"></div>
      <table class="ms-sum" id="msSum"></table>
      <p class="note ms-def">
        <b>スパン</b>：サム内径の端 → 指穴の開口（グリップ外径）の端。サムオフセットがあるときは、センターライン上のサム位置から測った値です。<b>ブリッジ</b>：2つの指穴の開口どうしの最短距離。<br>
        <b>ピッチ</b>：矢印は穴の底が向く方向です。指穴は ↓（サム側）がフォワード、サムは ↑（指穴側）がフォワード。左右は投げる人から見た向き。<br>
        <b>グリップセンター（GC）</b>：サム穴の中心と、中指穴・薬指穴の中点を結ぶ線（グリップライン）の中間。サムオフセットではこの線が傾き、GCも動きます。サムを使わないときはブリッジの中心。<br><b>サムオフセット</b>：スパンを決めたあと、サムだけを左右にずらす量。スパン欄の下の「実測」は、ずらした後のサムから測った値です。<b>ダブルドリル</b>：真円にあけたあと、ドリルをずらしてもう一度あけ、穴をオーバルにすること。ずらし量（mm）と、穴の横線からの角度（0° = 横、90° = 縦）で書きます。
      </p>
      <div class="ms-warn" id="sheetWarn"></div>`;
    signature = sig();
    drawPaper();
    drawCards();
    refresh();
  }
  let paperW = 0;
  function drawPaper() {
    const paper = $("#msPaper"); if (!paper) return;
    const st = ST(), thumb = MS.hasThumbHole(st);
    const W = Math.max(260, paper.clientWidth || 360);
    paperW = paper.clientWidth;
    const g = geometry(W, thumb);
    paper.style.height = g.H + "px";
    let svg = `<svg viewBox="0 0 ${W} ${g.H}" aria-hidden="true"><defs><marker id="ah" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="var(--c-dist)"/></marker></defs>`;
    const { fx, fy, fd, LF, RF } = g;
    // bridge arrow between the openings and the leader down to its value
    svg += arrowLine(fx[LF] + fd / 2 + 3, fy, fx[RF] - fd / 2 - 3, fy, "l-bridge");
    svg += `<line class="l-lead" x1="${g.bx}" y1="${fy + 3}" x2="${g.bx}" y2="${fy + fd / 2 + 12}"/>`;
    const spanLine = (x0, y0, r0, x1, y1, r1, cls) => {
      const dx = x1 - x0, dy = y1 - y0, n = Math.hypot(dx, dy), ux = dx / n, uy = dy / n;
      return arrowLine(x0 + ux * (r0 + 3), y0 + uy * (r0 + 3), x1 - ux * (r1 + 3), y1 - uy * (r1 + 3), cls);
    };
    // GC label: right of the dot, else left, else below — wherever no box is
    const gcDot = (x, y, text) => {
      const hit = (x0, y0, w, h) => g.box.some(b => x0 < b.x + b.w && b.x < x0 + w && y0 < b.y + b.h && b.y < y0 + h);
      const tries = [[x + 8, y - 7, "start", x + 9], [x - 30, y - 7, "end", x - 9], [x - 11, y + 7, "middle", x], [x - 11, y - 21, "middle", x]];
      const [tx0, ty0, anchor, ax] = tries.find(([a, b]) => !hit(a, b, 22, 14)) || tries[0];
      return `<g class="gc"><circle cx="${x}" cy="${y}" r="5"/><text x="${ax}" y="${ty0 + 11}" text-anchor="${anchor}">${text}</text></g>`;
    };
    if (thumb) {
      const moved = g.tx !== g.tx0;
      for (const f of [LF, RF]) {
        // as drilled: from the (moved) thumb; with an offset the sheet's line from the centerline thumb stays dashed
        if (moved) svg += spanLine(g.tx0, g.ty, g.td / 2, fx[f], fy, fd / 2, "l-span sheet");
        svg += spanLine(g.tx, g.ty, g.td / 2, fx[f], fy, fd / 2, "l-span");
      }
      if (g.pinky) svg += spanLine(g.tx, g.ty, g.td / 2, g.px, g.py, g.pd / 2, "l-span thin");
      if (moved) {
        svg += holeSvg(st, "thumb", g.tx0, g.ty, g.td, COLOR.thumb, true);
        svg += `<line class="l-off" x1="${g.tx0}" y1="${g.ty + g.td / 2 + 6}" x2="${g.tx}" y2="${g.ty + g.td / 2 + 6}" marker-end="url(#ah)"/>`;
      }
      // grip line: thumb-hole center → midpoint of the finger holes; GC at its middle
      const fmx = st.gcFingers === "all" && g.pinky ? (fx.middle + fx.ring + g.px) / 3 : g.bx, fmy = st.gcFingers === "all" && g.pinky ? (2 * fy + g.py) / 3 : fy;
      svg += `<line class="l-grip" x1="${g.tx}" y1="${g.ty}" x2="${fmx}" y2="${fmy}"/>`;
      if (moved) svg += `<line class="l-grip sheet" x1="${g.tx0}" y1="${g.ty}" x2="${fmx}" y2="${fmy}"/>`;
      svg += gcDot((g.tx + fmx) / 2, (g.ty + fmy) / 2, "GC");
    } else {
      svg += `<line class="l-base" x1="0" y1="${g.H - 20}" x2="${W}" y2="${g.H - 20}"/>`;
      svg += gcDot(g.bx, fy, "GC");
    }
    let html = "";
    for (const b of g.box) {
      const pos = `left:${b.x}px;top:${b.y}px;width:${b.w}px;height:${b.h}px`;
      if (b.kind === "hole") {
        svg += holeSvg(st, b.hole, b.x + b.w / 2, b.y + b.h / 2, b.w, COLOR[b.hole]);
        html += `<div class="pill in-hole ${COLOR[b.hole]}" data-pill="@hole:${b.hole}" data-box style="${pos}"><span class="pl"></span><span class="pv"></span><select></select></div>`;
      } else if (b.kind === "cross") {
        html += crossHtml(b.hole, pos);
      } else if (b.kind === "badge") {
        html += `<div class="sbadge" data-badge="${b.span}" data-box style="${pos}"></div>`;
      } else {
        html += `<div class="pill ${b.c}" data-pill="${b.key}" data-box style="${pos}"><span class="pl">${esc(b.label)}</span><span class="pv"></span><select aria-label="${esc(b.label)}"></select></div>`;
      }
    }
    paper.innerHTML = svg + "</svg>" + html;
  }
  /** Pitch cross: four arrows; the active one carries the value. */
  function crossHtml(h, pos) {
    const arm = d => `<button type="button" class="pc-arm ${d}" data-pc="${h}" data-dir="${d}" aria-label="${NAME[h]}ピッチ ${ARROW[d]}"><span class="pc-v"></span><i>${ARROW[d]}</i></button>`;
    return `<div class="pcross ${COLOR[h]}" data-cross="${h}" data-box style="${pos}">
      <span class="pc-name">${NAME[h]}ピッチ</span>
      <svg viewBox="0 0 ${CW} ${CH}" aria-hidden="true"><line x1="${CW / 2}" y1="${CH / 2 - 16}" x2="${CW / 2}" y2="${CH / 2 + 16}"/><line x1="${CW / 2 - 16}" y1="${CH / 2}" x2="${CW / 2 + 16}" y2="${CH / 2}"/></svg>
      <span class="pc-0">0</span>${["up", "down", "left", "right"].map(arm).join("")}</div>`;
  }
  /** Per-hole cards: exact pitch, grip, double drill (and thumb solid / offset). */
  function drawCards() {
    const st = ST(), thumb = MS.hasThumbHole(st);
    const row = (key, label) => `<div class="ctl"><label class="frow"><span class="n">${label}</span><select class="fsel" data-key="${key}"></select></label></div>`;
    const ovalRows = h => `${row(h + "Oval", "ダブルドリル")}<div data-oval="${h}">${row(h + "OvalMm", "ずらし量（表面で）")}${row(h + "OvalAngle", "オーバルの角度（横線から）")}<p class="note">2回目も同じ中心に向けて上からあけるので、オーバルは表面がいちばん広く、深くなるほど細くなります。</p></div>`;
    const card = h => `<details class="acc hcard ${COLOR[h]}" data-card="${h}"><summary><b>${NAME[h]}</b><span class="hc-sum"></span></summary><div class="acc-b">
      ${h === "thumb" ? row("thumbSolidPick", "サムソリッド") + row("thumbInner", "サム内径") + row("thumbOffset", "サムオフセット")
        : h === "pinky" ? row("pinky", "小指穴") : row(h + "GripType", "グリップ") + `<div data-grip="${h}">${row(h + "GripOuter", "グリップ外径（ドリル径）")}</div>`}
      ${h === "pinky" ? `<div data-pinky>${row("pinkyBareDia", "穴径")}${row("pinkyDepth", "深さ")}${thumb ? row("pinkySpan", "小指スパン（サム内径の端 → 開口の端）") : row("pinkyNoThumbOffset", "基準線から")}${row("pinkyGap", "薬指の開口との間隔")}` : ""}
      ${row(h + "PitchFwd", "ピッチ 前後（↑↓）")}${row(h + "PitchLat", "ピッチ 左右（←→）")}
      ${ovalRows(h)}
      ${h === "pinky" ? `${row("gcFingers", "グリップセンターの指側の基準")}<p class="note">グリップセンターは「中指穴と薬指穴の中点」と「サム穴の中心」を結ぶ線の中間です。小指穴を含める定義は資料では確認できませんでした。お店の決め方に合わせて選んでください。</p></div>` : ""}
    </div></details>`;
    $("#msCards").innerHTML = ["middle", "ring", "pinky", ...(thumb ? ["thumb"] : [])].map(card).join("");
  }
  const sig = () => { const st = ST(); return [st.handedness, MS.hasThumbHole(st)].join("|"); };
  const paperSig = () => { const st = ST(); return [st.thumbOffset, st.pinky, st.gcFingers, st.pinkyBareDia, ...["thumb", "middle", "ring", "pinky"].map(h => [st[h + "Oval"], st[h + "OvalMm"], st[h + "OvalAngle"], st[h + "GripType"], st.thumbSolid].join(","))].join("|"); };
  let lastPaper = "";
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
    if (paperSig() !== lastPaper) { lastPaper = paperSig(); drawPaper(); }
    box.querySelectorAll("select[data-k], select.fsel[data-key]").forEach(sel => fillSelect(sel, sel.dataset.k || sel.dataset.key));
    box.querySelectorAll("[data-pill]").forEach(el => {
      let key = el.dataset.pill;
      const h = key.startsWith("@hole:") ? key.slice(6) : null;
      if (h) key = holeKey(h);
      const sel = el.querySelector("select");
      sel.dataset.key = key;
      const txt = fillSelect(sel, key);
      el.querySelector(".pv").textContent = h ? FR(st[key]) : txt.replace(/（.*$/, "");
      if (h) {
        const z = MS.holeSizing(st, h);
        el.querySelector(".pl").textContent = h === "thumb" ? "サム内径" : h === "pinky" ? "小指" : MS.isBare(st[h + "GripType"]) ? `${NAME[h]} 穴径` : `${NAME[h]} サイズ`;
        sel.setAttribute("aria-label", el.querySelector(".pl").textContent);
        el.classList.toggle("oval", !!z.oval);
      }
      el.classList.toggle("zero", key === "thumbOffset" && !+st[key]);
    });
    box.querySelectorAll("[data-cross]").forEach(el => {
      const h = el.dataset.cross, act = {};
      for (const k of ["Fwd", "Lat"]) { const v = +st[h + "Pitch" + k] || 0, d = pitchDir(h, k, v); if (d) act[d] = FR(v); }
      el.querySelectorAll(".pc-arm").forEach(b => { const d = b.dataset.dir; b.classList.toggle("on", !!act[d]); b.querySelector(".pc-v").textContent = act[d] || ""; });
      el.querySelector(".pc-0").style.visibility = Object.keys(act).length ? "hidden" : "";
    });
    box.querySelectorAll("[data-card]").forEach(el => {
      const h = el.dataset.card, p = [st[h + "PitchFwd"], st[h + "PitchLat"]];
      const parts = [p.some(v => +v) ? `ピッチ ${["Fwd", "Lat"].map((k, i) => (+p[i] ? `${ARROW[pitchDir(h, k, +p[i])]}${fr(p[i])}` : "")).filter(Boolean).join(" ")}` : "",
        h === "pinky" ? (st.pinky === "yes" ? `あける ${FR(st.pinkyBareDia)}` : "なし") : h !== "thumb" ? MS.gripType(st[h + "GripType"]).label.replace(/（.*$/, "") : "", MS.holeSizing(st, h).oval ? "ダブルドリル" : "",
        h === "thumb" && +st.thumbOffset ? `オフセット ${offsetTxt(st.thumbOffset)}` : ""].filter(Boolean);
      el.querySelector(".hc-sum").textContent = parts.join("・");
    });
    const sp = drilledSpans(st);
    box.querySelectorAll("[data-badge]").forEach(el => {
      const v = sp && sp[el.dataset.badge]; if (!v) { el.textContent = ""; return; }
      const a = Math.round(v.actual * 64) / 64, d = Math.round((v.actual - v.sheet) * 64) / 64;
      el.innerHTML = `実測 ${FR(a)}${d ? `<br>シートより${d > 0 ? "+" : "−"}${fr(d)}″` : ""}`;
      el.classList.toggle("diff", !!d);
    });
    box.querySelectorAll("[data-pinky]").forEach(el => { el.style.display = st.pinky === "yes" ? "" : "none"; });
    box.querySelectorAll("[data-grip]").forEach(el => { el.style.display = MS.isBare(st[el.dataset.grip + "GripType"]) ? "none" : ""; });
    box.querySelectorAll("[data-oval]").forEach(el => { el.style.display = st[el.dataset.oval + "Oval"] === "none" ? "none" : ""; });
    box.querySelectorAll('[data-show="two-hand"]').forEach(el => { el.style.display = st.bowlingStyle === "twoHand" ? "" : "none"; });
    // summary in words
    const thumb = MS.hasThumbHole(st);
    const pitchTxt = h => `${signedPitch(h, "Fwd", st[h + "PitchFwd"])}・${signedPitch(h, "Lat", st[h + "PitchLat"])}`.replace(/（まっすぐ）/g, "");
    const fingerTxt = f => {
      const z = MS.holeSizing(st, f), bare = MS.isBare(st[f + "GripType"]);
      return `${esc(z.label)}　${bare ? `穴径 ${FR(z.drillDia)}` : `外径 ${FR(z.drillDia)} / 内径 ${FR(z.innerDia)}`}　深さ ${FR(st[f + "Depth"])}<br>ピッチ ${pitchTxt(f)}<br>ダブルドリル ${ovalTxt(st, f)}`;
    };
    const tz = thumb ? MS.holeSizing(st, "thumb") : null;
    $("#msSum").innerHTML = `
      <tr><th class="c-mid" style="color:var(--c)">中指</th><td>${fingerTxt("middle")}</td></tr>
      <tr><th class="c-ring" style="color:var(--c)">薬指</th><td>${fingerTxt("ring")}</td></tr>
      ${st.pinky === "yes" ? `<tr><th class="c-pinky" style="color:var(--c)">小指</th><td>素掘り 穴径 ${FR(st.pinkyBareDia)}　深さ ${FR(st.pinkyDepth)}　${thumb ? `スパン ${FR(st.pinkySpan)}` : `基準線から ${FR(st.pinkyNoThumbOffset)}`}・薬指との間隔 ${FR(st.pinkyGap)}<br>ピッチ ${pitchTxt("pinky")}<br>ダブルドリル ${ovalTxt(st, "pinky")}</td></tr>` : ""}
      ${thumb ? `<tr><th class="c-thumb" style="color:var(--c)">サム</th><td>${st.thumbSolid !== "no" ? `ソリッド 外径 ${FR(tz.drillDia)} / ` : "素掘り / "}内径 ${FR(st.thumbInner)}　深さ ${FR(st.thumbDepth)}<br>ピッチ ${pitchTxt("thumb")}<br>オフセット ${offsetTxt(st.thumbOffset)}・ダブルドリル ${ovalTxt(st, "thumb")}</td></tr>
      <tr><th class="c-dist" style="color:var(--c)">距離</th><td>中指スパン ${FR(st.middleSpan)}・薬指スパン ${FR(st.middleSpan + st.ringSpanOffset)}・ブリッジ ${FR(st.bridge)}${sp && +st.thumbOffset ? `<br>オフセット後の実測：中指 ${FR(Math.round(sp.middle.actual * 64) / 64)}・薬指 ${FR(Math.round(sp.ring.actual * 64) / 64)}` : ""}</td></tr>`
      : `<tr><th class="c-dist" style="color:var(--c)">距離</th><td>ブリッジ ${FR(st.bridge)}・基準線から 中指 ${FR(st.middleNoThumbOffset)} / 薬指 ${FR(st.ringNoThumbOffset)}</td></tr>`}`;
    const w = MS.validate(st, st).filter(x => x.level === "warn");
    $("#sheetWarn").innerHTML = w.map(x => `<span class="warn">${esc(x.text)}</span>`).join("<br>");
    refreshPap();
  }
  function drawConnectors() { // re-layout when the paper width changed (tab shown, rotation)
    const paper = $("#msPaper"); if (paper && paper.offsetParent && paper.clientWidth !== paperW) { drawPaper(); lastPaper = ""; refresh(); }
  }

  // ---------------------------------------------------------------- events
  box.addEventListener("change", e => {
    const sel = e.target; if (sel.tagName !== "SELECT") return;
    const key = sel.dataset.k || sel.dataset.key, v = sel.value;
    if (key === "thumbSolidPick") { put(v === "no" ? { thumbSolid: "no" } : { thumbSolid: "yes", thumbSolidOuter: +v }); return; }
    put({ [key]: Number.isFinite(+v) && !/GripType$|Oval$|^pinky$|gcFingers|handedness|bowlingStyle|twoHandThumbUse/.test(key) ? +v : v });
  });
  box.addEventListener("click", e => {
    const b = e.target.closest(".pc-arm"); if (!b) return;
    const h = b.dataset.pc, d = b.dataset.dir, st = ST();
    const kind = d === "up" || d === "down" ? "Fwd" : "Lat", key = h + "Pitch" + kind;
    // +1 step in the arrow's direction: which sign that is depends on the hole and the hand
    const plusDir = pitchDir(h, kind, 1);
    put({ [key]: clampValue(key, (+st[key] || 0) + (d === plusDir ? STEP : -STEP)) });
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
