/* DrillLayout 3D — UI, 3D view and 2D layout map. Geometry lives in layout-core.js. */
(function () {
  "use strict";
  const L = window.DrillLayout;
  const D = window.DrillPhysics;
  const MS = window.MeasureSheet;
  const { add, sub, scale, dot, cross, normalize, rotate } = L.vec;
  const $ = sel => document.querySelector(sel);
  // read from the 3D viewport: on the light theme it keeps the dark-backdrop colours (css/themes.css)
  const css = name => getComputedStyle(document.querySelector("#wsDrill .viewport") || document.documentElement).getPropertyValue(name).trim();

  // ================================================================= state
  // Shared with the management screens (js/evaluate.js), so both use one definition.
  const DEFAULTS = { ...window.Evaluate.DEFAULTS };
  const state = { ...DEFAULTS };
  const layers = { core: true, construction: true, holes: true, spans: true, back: true, labels: true };
  let model = null; // computed result

  // ================================================================= field definitions
  const F = (o) => o;
  const FIELDS = {
    layout: [
      F({ key: "drill", label: "ドリルアングル", kind: "deg", min: 0, max: 120, step: 1, band: [10, 90], bandLabel: "Dual Angle 法の範囲",
          sub: () => state.coreType === "asymmetric" ? "PIN点で PIN→MB線 と PIN→PAP線 のなす角" : "PIN点で PIN→CG線 と PIN→PAP線 のなす角" }),
      F({ key: "pinPap", label: "PIN-PAP距離", kind: "in", min: 0, max: 6.75, step: 1 / 16,
          sub: () => "フレア量を決める。3 3/8″で慣性的な軸移動が最大" }),
      F({ key: "val", label: "VAL角", kind: "deg", min: 0, max: 120, step: 1, band: [20, 70], bandLabel: "Dual Angle 法の範囲",
          sub: () => "PAP点で PIN–PAP線 と VAL（上向き）のなす角" })
    ],
    bowler: [
      F({ key: "papOver", label: "PAP左右", kind: "in", min: -7, max: 7, step: 1 / 16, dir: "hand" }),
      F({ key: "papUp", label: "PAP上下", kind: "in", min: -3, max: 3, step: 1 / 16, signed: true, dir: ["↑", "↓"] })
    ],
    weight: [
      F({ key: "weightLb", label: "重量", kind: "num", min: 10, max: 16, step: 1, digits: 0, unitLabel: "lb" })
    ],
    ball: [
      F({ key: "topWeight", label: "トップウェイト", kind: "num", min: 0, max: 6, step: 0.125, digits: 2, unitLabel: "oz", band: [0, 5], bandLabel: "USBC上限",
          sub: () => "箱表示の値（ドリル前）。CGマーク方向の静的重量" }),
      F({ key: "circumference", label: "円周", kind: "num", min: 26.70, max: 27.00, step: 0.01, digits: 2, unit: "in", band: [26.704, 27.002], bandLabel: "USBC",
          note: () => `直径 ${(state.circumference / Math.PI).toFixed(3)}″（USBC 8.500″–8.595″）` }),
      F({ key: "pinToCg", label: "ピンアウト", kind: "in", min: 0, max: 6.75, step: 1 / 16, band: [1.5, 6.75], bandLabel: "Dual Angle 法の前提",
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
    physics: [
      F({ key: "rgLow", label: "RG", sub: () => "低RG軸（PIN軸）まわりのRG。メーカー公表値（ドリル前）", kind: "num", min: 2.40, max: 2.85, step: 0.001, digits: 3, unit: "in", band: [2.46, 2.80] }),
      F({ key: "diff", label: "トータルDiff", sub: () => "トータルディファレンシャル（高RG − 低RG）", kind: "num", min: 0, max: 0.08, step: 0.001, digits: 3, unit: "in", band: [0, 0.06], bandLabel: "USBC上限" }),
      F({ key: "intDiff", label: "中間Diff", sub: () => "中間ディファレンシャル（非対称コア）", kind: "num", min: 0, max: 0.03, step: 0.001, digits: 3, unit: "in", asym: true })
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
  let locked = new Set();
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
      sel.disabled = locked.has(f.key); wrap.classList.toggle("locked", sel.disabled);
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
    document.querySelectorAll("select[data-bind]").forEach(sel => { sel.value = String(state[sel.dataset.bind]); sel.disabled = locked.has(sel.dataset.bind); const w = sel.closest(".ctl"); if (w) w.classList.toggle("locked", sel.disabled); });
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
    return c;
  }

  // USBC ball specifications a driller must check (diameter, weight, RG, differential).
  function physicsWarnings() {
    const out = [], U = L.USBC, dia = state.circumference / Math.PI;
    if (dia < U.diameterMin - 1e-6 || dia > U.diameterMax + 1e-6) out.push({ level: "warn", text: `直径 ${dia.toFixed(3)}″ がUSBC規格 8.500″–8.595″ の外です` });
    if (state.weightLb > U.weightMaxLb) out.push({ level: "warn", text: `重量 ${state.weightLb} lb がUSBC上限 16 lb を超えています` });
    if (state.weightLb >= U.physicalSpecMinWeightLb) {
      const rgHigh = state.rgLow + state.diff;
      if (state.rgLow < U.rgMin || rgHigh > U.rgMax) out.push({ level: "warn", text: `RG（${state.rgLow.toFixed(3)}″–${rgHigh.toFixed(3)}″）がUSBC規格 2.447″–2.813″ の外です` });
      if (state.diff > U.differentialMax + 1e-9) out.push({ level: "warn", text: `ディファレンシャル ${state.diff.toFixed(3)}″ がUSBC上限 0.060″ を超えています` });
    }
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
  // Outer shape from the maker's core images (js/data/core-shapes.js, format 2): each core is a few
  // parts (block, flip-block cap, inner core) in inches along the PIN axis (+ toward the PIN). A part is
  // a lathe profile `p` (radius per slice) or slices × angles `s`; angle 0 = the widest direction,
  // drawn along the intermediate axis. A ball with no core image gets a parametric shape chosen from
  // the core type and RG / Diff (CORE_SHAPES.parametric). Visual only.
  let coreShapeKey = null;
  const CORE_LIGHT = normalize([-0.42, 0.62, 0.66]);   // camera space: from upper left, toward the viewer
  const CORE_NA = 48;                                    // angles for lathe parts
  const CORE_TONES = { body: [196, 201, 208], cap: [196, 58, 52], inner: [120, 96, 70], asym: [214, 164, 92] };
  // radii around the angle, doubled by periodic Catmull–Rom interpolation (finer facets; never < 0)
  function coreUpsample(r) {
    const n = r.length, out = [];
    if (n >= CORE_NA) return r;
    for (let k = 0; k < n; k++) {
      const a = r[(k - 1 + n) % n], b = r[k], c = r[(k + 1) % n], d = r[(k + 2) % n];
      out.push(b, Math.max(0, Math.min(Math.max(b, c), (-a + 9 * b + 9 * c - d) / 16)));
    }
    return out;
  }
  // rings of a part: [z, radii[]] from the PIN end down, with the end rings at the part's exact ends
  function coreRings(part) {
    const [z0, z1] = part.z, rows = part.s ? part.s.map(coreUpsample) : part.p.map(r => Array(CORE_NA).fill(r)), n = rows.length;
    const rings = rows.map((r, i) => [z0 - (i + 0.5) / n * (z0 - z1), r]);
    rings.unshift([z0, rows[0]]); rings.push([z1, rows[n - 1]]);
    return rings;
  }
  function panelsHull(panels, B, part, base) {
    const rings = coreRings(part), NA = rings[0][1].length, a = part.a == null ? 1 : part.a;
    const pt = (i, k) => { const t = 2 * Math.PI * k / NA, r = rings[i][1][k]; return cpt(B, rings[i][0], Math.cos(t) * r, Math.sin(t) * r); };
    const V = rings.map((_, i) => Array.from({ length: NA }, (_, k) => pt(i, k)));
    // vertex normals (ball frame) from the neighbouring vertices, pointing away from the axis
    const NR = rings.length, N = V.map((row, i) => row.map((v, k) => {
      const tz = sub(V[Math.max(0, i - 1)][k], V[Math.min(NR - 1, i + 1)][k]), tt = sub(row[(k + 1) % NA], row[(k - 1 + NA) % NA]);
      let n = normalize(cross(tt, tz));
      const out = sub(v, scale(B.axis, rings[i][0]));
      if (!Number.isFinite(n[0])) n = normalize(out);
      return dot(n, out) < 0 ? scale(n, -1) : n;
    }));
    const grid = [];
    for (let i = 0; i < NR - 1; i++) {
      const row = [];
      for (let k = 0; k < NA; k++) {
        const n = (k + 1) % NA, q = [V[i][k], V[i][n], V[i + 1][n], V[i + 1][k]];
        const pn = { pts: q, base, a, row: i, col: k, grid, axisPt: scale(B.axis, (rings[i][0] + rings[i + 1][0]) / 2),
          vn: [normalize(add(N[i][k], N[i][n])), normalize(add(N[i + 1][k], N[i + 1][n]))] }; // upper / lower edge normals
        panels.push(pn); row.push(pn);
      }
      grid.push(row);
    }
    // flat ends (normal along the axis)
    panels.push({ pts: V[0].slice().reverse(), base, a, end: B.axis });
    panels.push({ pts: V[V.length - 1].slice(), base, a, end: scale(B.axis, -1) });
    return { top: part.z[0], bottom: part.z[1] };
  }
  // shade: Lambert + a little ambient and a soft highlight; normals in camera space
  function coreShade(base, n, a) {
    const d = Math.max(0, dot(n, CORE_LIGHT)), h = Math.pow(Math.max(0, dot(normalize(add(CORE_LIGHT, [0, 0, 1])), n)), 16);
    const k = 0.34 + 0.72 * d;
    const c = base.map(v => Math.round(Math.min(255, v * k + 255 * 0.22 * h)));
    return `rgba(${c[0]},${c[1]},${c[2]},${a})`;
  }
  function drawCorePanels(panels) {
    const proj = [];
    for (const pn of panels) {
      const pts = pn.pts.map(P);
      // normal from the screen-space polygon area sign and the 3D cross product
      const w = pn.pts.map(p => mat.mulV(cam, p));
      let n = pn.end ? mat.mulV(cam, pn.end) : normalize(cross(sub(w[2], w[0]), sub(w[3] || w[1], w[1])));
      if (!pn.end && !Number.isFinite(n[0])) continue;
      if (!pn.end) { // outward: away from the part's axis
        const c = w.reduce((s, p) => add(s, p), [0, 0, 0]).map(v => v / w.length);
        if (dot(n, sub(c, mat.mulV(cam, pn.axisPt))) < 0) n = scale(n, -1);
      }
      pn.n = n; pn.front = n[2] > 0;
      if (!pn.front && pn.a >= 1) continue;   // back faces of opaque parts are hidden
      proj.push({ pn, pts, z: pts.reduce((s, p) => s + p.z, 0) / pts.length });
    }
    proj.sort((a, b) => a.z - b.z);
    ctx.save();
    ctx.lineJoin = "round";
    for (const { pn, pts } of proj) {
      const back = !pn.front, a = back ? pn.a * 0.6 : pn.a;
      let fill;
      if (pn.vn && !back && Number.isFinite(pn.vn[0][0]) && Number.isFinite(pn.vn[1][0])) {
        // Gouraud-like: a gradient from the upper edge's shade to the lower edge's
        const p0 = { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 }, p1 = { x: (pts[2].x + pts[3].x) / 2, y: (pts[2].y + pts[3].y) / 2 };
        const c0 = coreShade(pn.base, mat.mulV(cam, pn.vn[0]), a), c1 = coreShade(pn.base, mat.mulV(cam, pn.vn[1]), a);
        if (Math.hypot(p1.x - p0.x, p1.y - p0.y) > 1.5 && c0 !== c1) { fill = ctx.createLinearGradient(p0.x, p0.y, p1.x, p1.y); fill.addColorStop(0, c0); fill.addColorStop(1, c1); }
        else fill = c0;
      } else fill = coreShade(pn.base, back ? scale(pn.n, -1) : pn.n, a);
      ctx.fillStyle = fill; ctx.strokeStyle = fill; ctx.lineWidth = 0.8;   // the stroke closes hairline seams (not on see-through parts)
      ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y))); ctx.closePath();
      ctx.fill(); if (pn.a >= 1) ctx.stroke();
    }
    // subtle outline: silhouette edges (front panel next to a back panel) and the rims of each part
    ctx.strokeStyle = "rgba(12,16,22,.55)"; ctx.lineWidth = 1;
    ctx.beginPath();
    for (const { pn } of proj) {
      if (!pn.grid || !pn.front || pn.a < 1) continue;
      const g = pn.grid, NA = g[0].length, i = pn.row, k = pn.col, q = pn.pts.map(P);
      const nb = [[g[i][(k + 1) % NA], 1, 2], [g[i][(k - 1 + NA) % NA], 3, 0], [i > 0 ? g[i - 1][k] : null, 0, 1], [i < g.length - 1 ? g[i + 1][k] : null, 2, 3]];
      for (const [o, e0, e1] of nb) if (!o || o.front === false) { ctx.moveTo(q[e0].x, q[e0].y); ctx.lineTo(q[e1].x, q[e1].y); }
    }
    ctx.stroke();
    ctx.restore();
  }
  // The data of the selected ball's core, or a parametric estimate from the current values.
  function coreHull() {
    const CS = window.CORE_SHAPES;
    if (!CS || CS.version !== 2) return null;
    const h = coreShapeKey && CS.cores[coreShapeKey];
    if (h) return h;
    if (typeof CS.parametric !== "function") return null;
    const asym = state.coreType !== "symmetric" && state.intDiff > 0;
    const est = CS.parametric({ coreType: state.coreType, rg: state.rgLow, diff: state.diff, intDiff: state.intDiff || 0 }, 30, 32);
    est.parts.forEach(p => { p.c = p.name === "cap" ? CORE_TONES.cap : asym ? CORE_TONES.asym : CORE_TONES.body; p.n = p.name; });
    return { parts: est.parts, m: "estimate", family: est.family };
  }
  function drawCore() {
    const B = coreBasis();
    const panels = [];
    const hull = coreHull();
    if (hull) {
      let top = -1e9, bottom = 1e9;
      for (const part of hull.parts) {
        const base = part.c || CORE_TONES[part.n] || CORE_TONES.body;
        const ext = panelsHull(panels, B, part, base);
        top = Math.max(top, ext.top); bottom = Math.min(bottom, ext.bottom);
      }
      drawCorePanels(panels);
      const a0 = P(cpt(B, bottom - .15, 0, 0)), a1 = P(cpt(B, top + .45, 0, 0));
      ctx.save(); ctx.strokeStyle = "rgba(255,255,255,.34)"; ctx.lineWidth = 1.3;
      ctx.beginPath(); ctx.moveTo(a0.x, a0.y); ctx.lineTo(a1.x, a1.y); ctx.stroke(); ctx.restore();
      const r0 = P(cpt(B, top, 0, 0)), r1 = PS(model.layout.pin);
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

    if (layers.holes) for (const hl of model.drill.holes) drawHole(hl);
    if (layers.spans) drawSpans();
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
  const map = $("#map2d");   // the flat layout map was removed from the page; kept drawable if a page has one
  const mctx = map ? map.getContext("2d") : null;
  function drawMap() {
    if (!map) return;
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
    $("#papNotationLabel").textContent = `${dsym(state.papOver, s > 0 ? "→" : "←", s > 0 ? "←" : "→")} × ${dsym(state.papUp, "↑", "↓")}`;
    const tri = model.cgTriangle;
    $("#cgNote").innerHTML = !asym ? "" : state.cgInput === "measured"
      ? (tri.valid ? `3つの実測距離から、CGの向きは PIN→MB線から ${Math.abs(model.cgAngle).toFixed(1)}°（${model.cgAngle >= 0 ? "左" : "右"}側）。` : `<span class="warn">PIN-CG・PIN-MB・CG-MB の3つの距離が三角形になりません。実測値を確認してください（角度入力の値で計算中）。</span>`)
      : `この角度のとき CG-MB は ${fiu(tri.cgToMb)}。`;

    const P = lay.gripCenter.map(v => (v * model.R).toFixed(3));
    const dist = (a, b) => L.vec.angleBetween(a, b) * model.R;
    const holes = model.drill.holes, thumb = holes.find(h => h.name === "thumb");
    const pinEdge = Math.min(...holes.map(h => dist(lay.pin, h.center) - h.dia / 2));
    const rows = [
      ...holes.map(h => [`${h.label}の穴`, `${h.gripLabel || ""} ${f64(h.dia)}${h.innerDia < h.dia - 1e-6 ? `（内径 ${f64(h.innerDia)}）` : ""} × 深さ ${f64(h.depth)}`]),
      ["PINからいちばん近い穴の縁まで", `<span class="${pinEdge < 1 ? "warn" : ""}">${fi(pinEdge)}</span>`],
      ["ピンバッファ（PIN–VAL線）", fi(d.pinBuffer)],
      ["CGの位置（GCから）", gripText(d.cgInGrip)],
      ["PIN–GC", fi(d.pinToGc)],
      ...Object.entries(window.DrillPhysics.gripAngles(holes) || {}).map(([n, a]) => [`握り角（サム–${n === "middle" ? "中指" : "薬指"}）`, `${a.deg.toFixed(1)}°${Math.abs(a.deg - a.flat) >= 0.05 ? `（ピッチなし ${a.flat.toFixed(1)}°）` : ""}`])
    ];
    if ($("#resultTable")) $("#resultTable").innerHTML = rows.map(([k, v]) => `<tr><td>${k}</td><td>${v}</td></tr>`).join("");
    renderMarking(lay, holes, s);

    // warnings
    const ws = [...lay.warnings, ...physicsWarnings(), ...model.drill.warnings];
    $("#warnings").innerHTML = ws.length
      ? ws.map(w => `<li class="${w.level}">${w.text}</li>`).join("")
      : `<li class="ok">レイアウト・USBC規格とも範囲内です</li>`;

  }

  // ================================================================= update loop
  function update() {
    model = compute();
    syncFields();
    updatePanels();
    drawMap();
    if (currentView !== "free" && !anim) setView(currentView, false);
    else requestDraw();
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
      for (const [k, v] of Object.entries(partial || {})) if (k in DEFAULTS && v != null && v !== "") state[k] = v;
      update();
    },
    getModel: () => model,
    warnings: () => (model ? [...model.layout.warnings, ...physicsWarnings(), ...model.drill.warnings] : []),
    onUpdate(f) { apiListeners.add(f); return () => apiListeners.delete(f); },
    redraw() { requestDraw(); drawMap(); },
    /** Core outer shape of the selected ball (key of window.CORE_SHAPES.cores), or null for the generic shape. */
    setCoreShape(key) { const k = key && window.CORE_SHAPES && window.CORE_SHAPES.cores[key] ? key : null; if (k !== coreShapeKey) { coreShapeKey = k; requestDraw(); } },
    getCoreShape: () => coreShapeKey,
    /** Fields that hold a maker's published value: shown, not editable. */
    setLocked(keys) { locked = new Set(keys || []); syncFields(); },
    isLocked: (k) => locked.has(k)
  };

  function toast(msg) {
    const t = $("#toast"); t.textContent = msg; t.classList.add("show");
    clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove("show"), 1600);
  }

  // ================================================================= init & events
  buildFields($("#layoutFields"), FIELDS.layout);
  // canvases inside folded sections have no size until opened
  document.querySelectorAll("details").forEach(d => d.addEventListener("toggle", () => { if (d.open) drawMap(); }));
  buildFields($("#weightFields"), FIELDS.weight);
  buildFields($("#ballFields"), FIELDS.ball);
  buildFields($("#cgFields"), FIELDS.cg);
  buildFields($("#physicsFields"), FIELDS.physics);
  document.querySelectorAll("select[data-bind]").forEach(sel => sel.addEventListener("change", () => set(sel.dataset.bind, sel.dataset.num ? +sel.value : sel.value)));

  // touch and mouse (js/gestures.js): one finger turns the ball like a trackball, the surface under the finger
  // following it; two fingers pinch to zoom; a double tap goes back to the whole ball
  window.Gestures.attach(canvas, {
    onStart: () => { anim = null; canvas.classList.add("dragging"); },
    onEnd: () => canvas.classList.remove("dragging"),
    onDrag: (dx, dy) => {
      const rPx = Math.min(canvas.clientWidth, canvas.clientHeight) / 10.2 * 4.25 * zoom;   // the ball's radius on screen
      const a = Math.hypot(dx, dy) / Math.max(40, rPx);
      if (a < 1e-6) return;
      currentView = "free";
      document.querySelectorAll("[data-view]").forEach(b => b.setAttribute("aria-pressed", "false"));
      cam = mat.ortho(mat.mul(mat.axisAngle(normalize([dy, dx, 0]), a), cam));
      requestDraw();
    },
    onPinch: (k) => { zoom = Math.min(2.6, Math.max(.6, zoom * k)); requestDraw(); },
    onDoubleTap: () => { zoom = 1; setView("home"); const g = $("#btnViewGrip"); if (g) g.textContent = "グリップ側から"; }
  });
  window.Gestures.bar(canvas, { touch: "なぞる：回転　2 本指：拡大", mouse: "ドラッグ：回転　ホイール：拡大",
    zoom: (k) => { zoom = Math.min(2.6, Math.max(.6, zoom * k)); requestDraw(); },
    reset: () => { zoom = 1; setView("home"); const g = $("#btnViewGrip"); if (g) g.textContent = "グリップ側から"; } });
  const vg = $("#btnViewGrip");
  if (vg) vg.addEventListener("click", () => { const g = currentView !== "grip"; setView(g ? "grip" : "home"); vg.textContent = g ? "全体を見る" : "グリップ側から"; });
  window.addEventListener("keydown", e => {
    if (e.target.matches("input, textarea, select")) return;
    const ws = document.getElementById("wsDrill"); if (ws && ws.hidden) return;   // another workspace of the lab app is open
    const map = { g: "grip", p: "pin", a: "pap", s: "side" };
    if (map[e.key]) setView(map[e.key]);
  });
  new ResizeObserver(() => { requestDraw(); drawMap(); }).observe(canvas);
  if (map) new ResizeObserver(() => drawMap()).observe(map);
  update();
  setView("home", false);
})();
