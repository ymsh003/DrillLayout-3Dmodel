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
  const TABS = ["customer", "measure", "layout", "arsenal", "sim"];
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
  const r64 = v => Math.round(v * 64) / 64;
  const th3 = v => `.${String(Math.round(v * 1000)).padStart(3, "0")}″`;
  const ovalTxt = st => {
    const z = MS.holeSizing(st, "thumb");
    if (!z.oval) return "なし";
    const o = z.oval, side = MS.OVAL_SIDES.find(x => x.value === o.side).label.replace(/（.*$/, "");
    return `下穴 ${FR(r64(o.short))} → ${FR(r64(o.long))}（+${o.mm}mm＝${th3(o.extra)}）・角度 ${o.angle}°・${side}・深さ ${o.full ? "穴の底まで" : FR(o.depth)}`;
  };
  const ddTxt = (st, h) => {
    const z = MS.holeSizing(st, h);
    if (!z.dd) return "なし";
    const d = z.dd, al = MS.DD_ALIGN.find(x => x.value === d.align).label.replace(/（.*$/, "");
    return `${d.n}本・${d.concentric ? "同じ径" : al}：` + d.bits.map(b => `${b.i}本目 ${FR(r64(b.dia))}×深さ ${FR(r64(b.to))}`).join("、");
  };
  /** Mill-table moves of the oval cut (Ebonite chart / Jayhawk): each end, passes of at most .030″. */
  const ovalMoves = st => {
    const z = MS.holeSizing(st, "thumb"); if (!z.oval) return "";
    const o = z.oval;
    return `テーブル移動：${o.ends === 2 ? "両端それぞれ" : "片側"} X ${th3(o.moveX)}・Y ${th3(o.moveY)}（${o.passes}回に分けて 1回 X ${th3(o.passX)}・Y ${th3(o.passY)}）`;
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
    if (key === "thumbOval") return [["no", "しない（真円）"], ["yes", "オーバルにする"]];
    if (key === "thumbOvalSide") return MS.OVAL_SIDES.map(x => [x.value, x.label]);
    if (/DdAlign$/.test(key)) return MS.DD_ALIGN.map(x => [x.value, x.label]);
    if (key === "thumbOvalDepth") { const d = numDef(key), out = [["-1", "穴の底まで（テーパーなし）"]]; for (let v = d.min; v <= st.thumbDepth + 1e-9; v += d.step) out.push([String(+v.toFixed(6)), FR(v)]); return out; }
    if (/Dd$/.test(key)) return [["no", "しない"], ["yes", "する（上穴＋下穴）"]];
    if (key === "spanMode") return MS.SPAN_MODES.map(t => [t.value, t.label]);
    if ((m = key.match(/^(middle|ring)GripLift$/))) {
      const est = MS.gripType(st[m[1] + "GripType"]).lift || 0;
      return [["-1", `形状から（推定 ${est ? fr(est) + "″" : "0"}）`], ...[0, 1, 2, 3, 4, 6, 8].map(n => [String(n / 128), n ? `${fr(n / 128)}″` : "0（張り出しなし）"])];
    }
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
      else if (key === "thumbOvalMm") label = `+${v} mm（${th3(v / 25.4)}）`;
      else if (key === "thumbOvalAngle") label = `${v}°${v === 0 ? "（横）" : v === 45 ? "（標準）" : v === 90 ? "（縦）" : ""}`;
      else if (/DdCount$/.test(key)) label = `${v}本${v === 2 ? "（上穴＋下穴）" : "（階段状）"}`;
      else if ((m = key.match(/^(\w+)Dd\dDelta$/))) { const base = MS.holeSizing(st, m[1]).innerDia; label = v === 0 ? `1本目と同じ（${FR(r64(base))}）` : `${FR(r64(base + v))}（${v > 0 ? "+" : "−"}${fr(Math.abs(v))}″）`; }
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
    const spanY = rowY + PH + 22, BH = 44;          // span pill + "実測" badge under it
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

  /**
   * SVG of a hole: circle; an oval thumb as the slot the second cut makes
   * (exaggerated ×3); double-drill lower holes as dashed circles.
   * Screen: fingers up, + x = right. Angles: 0° = toward the handed side, 90° = toward the fingers.
   */
  /** Outline path of a slot (circle when its segment is a point), px. */
  function slotPath(s, cx, cy, k) {
    const sx = hand(); // x toward the handed side → screen right for a right-hander
    const A = [cx + sx * (s.cx + s.ax) * k, cy - (s.cy + s.ay) * k], B = [cx + sx * (s.cx + s.bx) * k, cy - (s.cy + s.by) * k], r = s.r * k;
    const L = Math.hypot(B[0] - A[0], B[1] - A[1]);
    if (L < 0.2) return `M${(A[0] - r).toFixed(1)} ${A[1].toFixed(1)}a${r.toFixed(1)} ${r.toFixed(1)} 0 1 0 ${(2 * r).toFixed(1)} 0a${r.toFixed(1)} ${r.toFixed(1)} 0 1 0 ${(-2 * r).toFixed(1)} 0z`;
    const nx = -(B[1] - A[1]) / L * r, ny = (B[0] - A[0]) / L * r, f = v => v.toFixed(1);
    return `M${f(A[0] + nx)} ${f(A[1] + ny)}L${f(B[0] + nx)} ${f(B[1] + ny)}A${f(r)} ${f(r)} 0 0 0 ${f(B[0] - nx)} ${f(B[1] - ny)}L${f(A[0] - nx)} ${f(A[1] - ny)}A${f(r)} ${f(r)} 0 0 0 ${f(A[0] + nx)} ${f(A[1] + ny)}z`;
  }
  /** Closed path of a grip profile (MeasureSheet.gripProfile points, in), px; fingers up. */
  function profilePath(pts, cx, cy, k) {
    const sx = hand();
    return pts.map(([x, y], i) => `${i ? "L" : "M"}${(cx + sx * x * k).toFixed(1)} ${(cy - y * k).toFixed(1)}`).join("") + "z";
  }
  /**
   * Picture of a grip type, seen from the finger opening: the insert (orange)
   * and its inner shape, exaggerated so the shapes can be told apart; the thumb
   * is below. "なし" is the bare drilled hole.
   */
  function gripTileSvg(type) {
    const t = MS.gripType(type), c = 32;
    const thumb = `<path d="M${c - 5} 60 L${c + 5} 60 L${c} 55 z" class="gt-thumb"/>`;
    if (t.bare) return `<svg viewBox="0 0 64 64" aria-hidden="true"><circle cx="${c}" cy="${c}" r="27" class="gt-ball"/><circle cx="${c}" cy="${c}" r="20" class="gt-hole"/>${thumb}</svg>`;
    const k = 40 / 0.75;
    return `<svg viewBox="0 0 64 64" aria-hidden="true"><circle cx="${c}" cy="${c}" r="27" class="gt-ins"/><path d="${profilePath(MS.gripProfile(t.value, 0.75, 7, 180), c, c, k)}" class="gt-hole"/>${thumb}</svg>`;
  }
  /**
   * SVG of a hole on the sheet, to scale: the opening (top section: bits, oval);
   * deeper bits dashed. Screen: fingers up.
   */
  function holeSvg(st, h, cx, cy, d, color, dashed) {
    const z = MS.holeSizing(st, h);
    const ring = z.insertLen > 0 && z.innerDia < z.drillDia;
    const r = d / 2 - (ring ? 7 : 2), k = 2 * r / z.innerDia; // px per inch
    let shape;
    if (ring && !dashed && !z.shaped && h !== "thumb") shape = `<path d="${profilePath(MS.gripProfile(st[h + "GripType"], z.innerDia, 3), cx, cy, k)}" class="h-in" style="stroke:var(--c)"/>`;
    else if (dashed || !z.shaped) shape = `<circle cx="${cx}" cy="${cy}" r="${r}" class="h-in${dashed ? " ghost" : ""}" style="stroke:var(--c)"/>`;
    else {
      const top = z.sections[0].shapes;
      shape = top.map(s => `<path d="${slotPath(s, cx, cy, k)}" class="h-in" style="stroke:var(--c)"/>`).join("");
      if (top.length > 1) shape += top.slice(1).map(s => `<path d="${slotPath(s, cx, cy, k)}" class="h-dd" style="stroke:var(--c)"/>`).join("");
      if (z.oval) { const [a, b] = z.oval.seg, sx = hand(); shape += `<line class="h-oax" x1="${(cx + sx * a[0] * k * 8).toFixed(1)}" y1="${(cy - a[1] * k * 8).toFixed(1)}" x2="${(cx + sx * b[0] * k * 8).toFixed(1)}" y2="${(cy - b[1] * k * 8).toFixed(1)}"/>`; }
    }
    const outer = ring && !dashed ? `<circle cx="${cx}" cy="${cy}" r="${d / 2 - 1}" class="h-out"/>` : "";
    return `<g class="${color}">${outer}${shape}</g>`;
  }
  /**
   * Section drawing of a hole, to scale: from above (the opening and the deeper
   * bits) and cut along the grip line (up the sheet = right), the insert hatched.
   */
  function sectionSvg(st, h) {
    const z = MS.holeSizing(st, h), sc = z.sections, ins = z.insertLen > 0 && z.innerDia < z.drillDia;
    const W = 300, ext = Math.max(z.drillDia / 2, ...sc.flatMap(q => q.shapes.map(s => Math.max(Math.hypot(s.cx + s.ax, s.cy + s.ay), Math.hypot(s.cx + s.bx, s.cy + s.by)) + s.r))) + 0.06;
    const k = Math.min(110 / (2 * ext), 190 / Math.max(z.depth, 0.5)), Hs = z.depth * k + 30;
    const topCx = 8 + ext * k, topCy = 14 + ext * k;
    let top = ins ? `<circle cx="${topCx}" cy="${topCy}" r="${(z.drillDia / 2 * k).toFixed(1)}" class="sx-ins"/>` : "";
    const gp = ins && h !== "thumb" && !z.shaped ? MS.gripProfile(st[h + "GripType"], z.innerDia, 3) : null; // grip inner shape (×3)
    if (gp) top += `<path d="${profilePath(gp, topCx, topCy, k)}" class="sx-open"/>`;
    else sc.forEach((q, i) => q.shapes.forEach(s => { top += `<path d="${slotPath(s, topCx, topCy, k)}" class="${i === 0 ? "sx-open" : "sx-deep"}"/>`; }));
    top += `<text x="${topCx}" y="${topCy + ext * k + 12}" text-anchor="middle" class="sx-t">上から（↑指側）</text>`;
    // side cut along y (x = 0 line): per section the y-range of the union at x = 0
    const x0 = 8 + 2 * ext * k + 34, cyS = x0 + ext * k, ySurf = 16;
    const sup = (shapes, dir) => { let m = -Infinity; for (const s of shapes) { const pts = [[s.cx + s.ax, s.cy + s.ay], [s.cx + s.bx, s.cy + s.by]]; for (const [px, py] of pts) if (Math.abs(px) <= s.r) m = Math.max(m, dir * py + Math.sqrt(s.r * s.r - px * px)); } return m; };
    let side = `<line x1="${x0 - 10}" y1="${ySurf}" x2="${x0 + 2 * ext * k + 10}" y2="${ySurf}" class="sx-surf"/>`;
    if (ins) { const L = Math.min(z.insertLen, z.depth) * k, rb = z.drillDia / 2 * k; side += `<rect x="${(cyS - rb).toFixed(1)}" y="${ySurf}" width="${(2 * rb).toFixed(1)}" height="${L.toFixed(1)}" class="sx-ins"/>`; }
    for (const q of sc) {
      const lo = -sup(q.shapes, -1), hi = sup(q.shapes, 1);
      side += `<rect x="${(cyS + lo * k).toFixed(1)}" y="${(ySurf + q.from * k).toFixed(1)}" width="${((hi - lo) * k).toFixed(1)}" height="${((q.to - q.from) * k).toFixed(1)}" class="sx-hole"/>`;
      if (sc.length > 1) side += `<text x="${(cyS + hi * k + 4).toFixed(1)}" y="${(ySurf + q.to * k).toFixed(1)}" class="sx-t">${FR(r64(q.to))}</text>`;
    }
    side += `<text x="${cyS}" y="${ySurf - 5}" text-anchor="middle" class="sx-t">断面（右＝指側）</text>`;
    const H = Math.max(Hs + 6, 2 * ext * k + 34);
    return `<svg class="sxs ${COLOR[h]}" viewBox="0 0 ${W} ${H.toFixed(0)}" width="100%" style="max-width:${W}px">${top}${side}</svg>`;
  }
  function arrowLine(x1, y1, x2, y2, cls) {
    return `<line class="${cls}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" marker-start="url(#ah)" marker-end="url(#ah)"/>`;
  }

  const box = $("#measureSheet");
  let signature = "";
  function render() {
    const st = ST(), thumb = MS.hasThumbHole(st);
    const top = k => `<div class="ctl"><label class="frow"><span class="n">${{ handedness: "利き手", bowlingStyle: "投球スタイル", twoHandThumbUse: "両手投げのサム", spanMode: "スパンの測り方" }[k]}</span><select class="fsel" data-k="${k}"></select></label></div>`;
    box.innerHTML = `
      <div class="ms-top">${top("handedness")}${top("bowlingStyle")}<div data-show="two-hand">${top("twoHandThumbUse")}</div>${thumb ? `<div class="ms-span">${top("spanMode")}</div>` : ""}</div>
      <div class="ms-key"><span><i style="background:var(--c-fmid)"></i>中指</span><span><i style="background:var(--c-fring)"></i>薬指</span>${thumb ? `<span><i style="background:var(--c-fthumb)"></i>サム</span>` : ""}<span><i style="background:var(--c-dist)"></i>スパン・ブリッジ</span></div>
      <div class="paper${thumb ? "" : " nothumb"}" id="msPaper"></div>
      <div class="ms-cards" id="msCards"></div>
      <table class="ms-sum" id="msSum"></table>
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
    const ddRows = h => `${row(h + "Dd", "ダブルドリル（段掘り）")}<div data-dd="${h}">${row(h + "DdCount", "ビットの数")}${row(h + "DdAlign", "揃え方")}
      ${row(h + "Dd1Depth", "1本目（シートのサイズ）の深さ")}
      ${[2, 3, 4].map(i => `<div data-ddbit="${h}:${i}">${row(h + "Dd" + i + "Delta", i + "本目の径")}<div data-dddepth="${h}:${i}">${row(h + "Dd" + i + "Depth", i + "本目の深さ")}</div></div>`).join("")}</div>`;
    const ovalRows = () => `${row("thumbOval", "オーバル")}<div data-oval>${row("thumbOvalMm", "幅（下穴に足す分）")}${row("thumbOvalAngle", "オーバル角度（横線から）")}${row("thumbOvalSide", "広げる向き")}${row("thumbOvalDepth", "削る深さ")}<p class="note" data-ovalmoves></p></div>`;
    const card = h => `<details class="acc hcard ${COLOR[h]}" data-card="${h}"><summary><b>${NAME[h]}</b><span class="hc-sum"></span></summary><div class="acc-b">
      ${h === "thumb" ? row("thumbSolidPick", "サムソリッド") + row("thumbInner", "サム内径") + row("thumbOffset", "サムオフセット")
        : h === "pinky" ? row("pinky", "小指穴") : `<div class="gt-head">グリップ</div><div class="gtiles" role="radiogroup" aria-label="${NAME[h]}のグリップ">${MS.GRIP_TYPES.map(t => `<button type="button" class="gtile" role="radio" data-gt="${h}:${t.value}" title="${esc(t.maker)}">${gripTileSvg(t.value)}<span>${t.label}</span></button>`).join("")}</div>
          <p class="gt-desc" data-gtdesc="${h}"></p>
          <div data-grip="${h}">${row(h + "GripInner", "グリップ内径（指のサイズ）")}${row(h + "GripOuter", "グリップ外径（ドリル径）")}<div data-lift>${row(h + "GripLift", "内径形状の張り出し（エッジtoグリップ用）")}</div></div>
          <div data-bare="${h}">${row(h + "BareDia", "穴径（指のサイズ）")}</div>`}
      ${h === "pinky" ? `<div data-pinky>${row("pinkyBareDia", "穴径")}${row("pinkyDepth", "深さ")}${thumb ? row("pinkySpan", "小指スパン（サム内径の端 → 開口の端）") : row("pinkyNoThumbOffset", "基準線から")}${row("pinkyGap", "薬指–小指ブリッジ（開口どうし）")}` : ""}
      ${row(h + "PitchFwd", "ピッチ 前後（↑↓）")}${row(h + "PitchLat", "ピッチ 左右（←→）")}
      ${h === "thumb" ? ovalRows() : ""}${h !== "pinky" ? ddRows(h) : `<div data-pinky-dd>${ddRows(h)}</div>`}
      <div class="sx" data-sx="${h}"></div>
      ${h === "pinky" ? `${row("gcFingers", "グリップセンターの指側の基準")}</div>` : ""}
    </div></details>`;
    $("#msCards").innerHTML = ["middle", "ring", "pinky", ...(thumb ? ["thumb"] : [])].map(card).join("");
  }
  const sig = () => { const st = ST(); return [st.handedness, MS.hasThumbHole(st)].join("|"); };
  const paperSig = () => { const st = ST(); return [st.thumbOffset, st.pinky, st.gcFingers, st.pinkyBareDia, st.spanMode, st.thumbOval, st.thumbOvalMm, st.thumbOvalAngle, st.thumbOvalSide, st.thumbSolid, st.thumbInner,
    st.thumbOvalDepth, st.thumbDepth, ...["thumb", "middle", "ring", "pinky"].map(h => [st[h + "GripType"], st[h + "GripInner"], st[h + "BareDia"], st[h + "Dd"], st[h + "DdCount"], st[h + "DdAlign"], st[h + "Dd2Delta"], st[h + "Dd3Delta"], st[h + "Dd4Delta"]].join(","))].join("|"); };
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
        el.classList.toggle("oval", !!z.oval || !!z.dd);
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
        h === "pinky" ? (st.pinky === "yes" ? `あける ${FR(st.pinkyBareDia)}` : "なし") : h !== "thumb" ? MS.gripType(st[h + "GripType"]).label.replace(/（.*$/, "") : "", MS.holeSizing(st, h).oval ? "オーバル" : "", MS.holeSizing(st, h).dd ? "ダブルドリル" : "",
        h === "thumb" && +st.thumbOffset ? `オフセット ${offsetTxt(st.thumbOffset)}` : ""].filter(Boolean);
      el.querySelector(".hc-sum").textContent = parts.join("・");
    });
    const sp = drilledSpans(st);
    box.querySelectorAll("[data-badge]").forEach(el => {
      const v = sp && sp[el.dataset.badge]; if (!v) { el.textContent = ""; return; }
      const a = r64(v.actual), d = r64(v.actual - v.sheet);
      const other = v.mode === "e2g" ? v.e2e : v.e2g, ot = other ? `${v.mode === "e2g" ? "E-E" : "E-G"} ${FR(r64(other.actual))}` : "";
      el.innerHTML = `実測 ${FR(a)}${d ? `<br>シートより${d > 0 ? "+" : "−"}${fr(Math.abs(d))}″` : ""}${ot ? `<br>${ot}` : ""}`;
      el.classList.toggle("diff", !!d);
    });
    box.querySelectorAll("[data-pinky]").forEach(el => { el.style.display = st.pinky === "yes" ? "" : "none"; });
    box.querySelectorAll("[data-grip]").forEach(el => { el.style.display = MS.isBare(st[el.dataset.grip + "GripType"]) ? "none" : ""; });
    box.querySelectorAll("[data-bare]").forEach(el => { el.style.display = MS.isBare(st[el.dataset.bare + "GripType"]) ? "" : "none"; });
    box.querySelectorAll("[data-gt]").forEach(el => { const [h, v] = el.dataset.gt.split(":"), on = MS.gripType(st[h + "GripType"]).value === v; el.classList.toggle("on", on); el.setAttribute("aria-checked", String(on)); });
    box.querySelectorAll("[data-gtdesc]").forEach(el => { const t = MS.gripType(st[el.dataset.gtdesc + "GripType"]); el.textContent = `${t.label}（${t.maker}）：${t.desc}`; });
    box.querySelectorAll("[data-oval]").forEach(el => { el.style.display = st.thumbOval === "yes" ? "" : "none"; });
    box.querySelectorAll("[data-ovalmoves]").forEach(el => { el.textContent = ovalMoves(st); });
    box.querySelectorAll("[data-dd]").forEach(el => { el.style.display = st[el.dataset.dd + "Dd"] === "yes" ? "" : "none"; });
    box.querySelectorAll("[data-ddbit]").forEach(el => { const [h, i] = el.dataset.ddbit.split(":"); el.style.display = +i <= +st[h + "DdCount"] ? "" : "none"; });
    box.querySelectorAll("[data-dddepth]").forEach(el => { const [h, i] = el.dataset.dddepth.split(":"); el.style.display = +i < +st[h + "DdCount"] ? "" : "none"; });
    box.querySelectorAll("[data-sx]").forEach(el => { const h = el.dataset.sx; if (h === "pinky" && st.pinky !== "yes") { el.innerHTML = ""; return; } if (h === "thumb" && !MS.hasThumbHole(st)) return; const k = JSON.stringify(MS.holeSizing(st, h).sections) + st.handedness + st[h + "GripType"]; if (el.dataset.k !== k) { el.dataset.k = k; el.innerHTML = sectionSvg(st, h); } });
    box.querySelectorAll("[data-lift]").forEach(el => { el.style.display = st.spanMode === "e2g" ? "" : "none"; });
    box.querySelectorAll('[data-show="two-hand"]').forEach(el => { el.style.display = st.bowlingStyle === "twoHand" ? "" : "none"; });
    // summary in words
    const thumb = MS.hasThumbHole(st);
    const pitchTxt = h => `${signedPitch(h, "Fwd", st[h + "PitchFwd"])}・${signedPitch(h, "Lat", st[h + "PitchLat"])}`.replace(/（まっすぐ）/g, "");
    const fingerTxt = f => {
      const z = MS.holeSizing(st, f), bare = MS.isBare(st[f + "GripType"]);
      return `${esc(z.label)}　${bare ? `穴径 ${FR(z.drillDia)}` : `外径 ${FR(z.drillDia)} / 内径 ${FR(z.innerDia)}（肉厚 ${fr(z.wall)}″${z.lift ? `・張り出し ${fr(z.lift)}″` : ""}）`}　深さ ${FR(st[f + "Depth"])}<br>ピッチ ${pitchTxt(f)}<br>ダブルドリル ${ddTxt(st, f)}`;
    };
    const tz = thumb ? MS.holeSizing(st, "thumb") : null;
    $("#msSum").innerHTML = `
      <tr><th class="c-mid" style="color:var(--c)">中指</th><td>${fingerTxt("middle")}</td></tr>
      <tr><th class="c-ring" style="color:var(--c)">薬指</th><td>${fingerTxt("ring")}</td></tr>
      ${st.pinky === "yes" ? `<tr><th class="c-pinky" style="color:var(--c)">小指</th><td>素掘り 穴径 ${FR(st.pinkyBareDia)}　深さ ${FR(st.pinkyDepth)}　${thumb ? `スパン ${FR(st.pinkySpan)}` : `基準線から ${FR(st.pinkyNoThumbOffset)}`}・薬指–小指ブリッジ ${FR(st.pinkyGap)}<br>ピッチ ${pitchTxt("pinky")}<br>ダブルドリル ${ddTxt(st, "pinky")}</td></tr>` : ""}
      ${thumb ? `<tr><th class="c-thumb" style="color:var(--c)">サム</th><td>${st.thumbSolid !== "no" ? `ソリッド 外径 ${FR(tz.drillDia)} / ` : "素掘り / "}内径 ${FR(st.thumbInner)}　深さ ${FR(st.thumbDepth)}<br>ピッチ ${pitchTxt("thumb")}<br>オフセット ${offsetTxt(st.thumbOffset)}<br>オーバル ${ovalTxt(st)}${st.thumbOval === "yes" ? `<br><small>${ovalMoves(st)}</small>` : ""}<br>ダブルドリル ${ddTxt(st, "thumb")}</td></tr>
      <tr><th class="c-dist" style="color:var(--c)">距離</th><td>${st.spanMode === "e2g" ? "エッジtoグリップ" : "エッジtoエッジ"}：中指スパン ${FR(st.middleSpan)}・薬指スパン ${FR(st.middleSpan + st.ringSpanOffset)}・ブリッジ ${FR(st.bridge)}${sp ? `<br>実測（ドリル後）：中指 E-E ${FR(r64(sp.middle.e2e.actual))} / E-G ${FR(r64(sp.middle.e2g.actual))}・薬指 E-E ${FR(r64(sp.ring.e2e.actual))} / E-G ${FR(r64(sp.ring.e2g.actual))}` : ""}</td></tr>`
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
    put({ [key]: Number.isFinite(+v) && !/GripType$|Oval$|OvalSide$|Dd$|DdAlign$|^pinky$|gcFingers|spanMode|handedness|bowlingStyle|twoHandThumbUse/.test(key) ? +v : v });
  });
  box.addEventListener("click", e => {
    const g = e.target.closest("[data-gt]");
    if (g) { const [h, v] = g.dataset.gt.split(":"); put({ [h + "GripType"]: v }); return; }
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
    ;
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
