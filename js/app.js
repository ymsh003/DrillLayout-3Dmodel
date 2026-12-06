/* DrillLayout 3D — UI, 3D view and 2D layout map. Geometry lives in layout-core.js. */
(function () {
  "use strict";
  const L = window.DrillLayout;
  const { add, sub, scale, dot, cross, normalize, rotate } = L.vec;
  const $ = sel => document.querySelector(sel);
  const css = name => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

  // ================================================================= state
  const DEFAULTS = {
    coreType: "asymmetric",
    circumference: 27,
    pinToCg: 3,
    cgAngle: 30,
    pinToMb: 6.75,
    handedness: "right",
    papOver: 5,
    papUp: 0.5,
    drill: 50,
    pinPap: 4.5,
    val: 45,
    rgLow: 2.49,
    diff: 0.05,
    intDiff: 0.016
  };
  const state = { ...DEFAULTS };
  const layers = { core: true, construction: true, rings: true, polhode: false, back: true, labels: true };
  let model = null; // computed result

  // ================================================================= field definitions
  const F = (o) => o;
  const FIELDS = {
    ball: [
      F({ key: "circumference", label: "円周", kind: "num", min: 26.70, max: 27.00, step: 0.01, digits: 2, unit: "in",
          sub: () => `直径 ${(state.circumference / Math.PI).toFixed(3)}″（USBC 8.500″–8.595″）`, band: [26.704, 27.002] }),
      F({ key: "pinToCg", label: "PIN–CG（ピンアウト）", kind: "in", min: 0, max: 6.75, step: 1 / 16, band: [1.5, 6.75],
          sub: () => state.coreType === "symmetric" && state.pinToCg < 1.5 ? `<span class="warn">MoRichは1½″以上を前提</span>` : "PINからCGマークまでの球面距離" }),
      F({ key: "cgAngle", label: "CGの向き（PSA線から）", kind: "deg", min: -180, max: 180, step: 1, asym: true,
          sub: () => "PIN点でPIN→PSA線から測った角度（外側から見て反時計回り＋）" }),
      F({ key: "pinToMb", label: "PIN–MBマーク距離", kind: "in", min: 1, max: 6.75, step: 1 / 16, asym: true,
          sub: () => "MBマークはPIN–PSA線上。PSAは物理的にPINから90°（¼周）" })
    ],
    bowler: [
      F({ key: "papOver", label: "PAP 横（利き手側）", kind: "in", min: 0, max: 7, step: 1 / 16, band: [3.5, 6.5] }),
      F({ key: "papUp", label: "PAP 縦（↑指穴側 / ↓親指側）", kind: "in", min: -3, max: 3, step: 1 / 16, signed: true })
    ],
    layout: [
      F({ key: "drill", label: "ドリリングアングル", kind: "deg", min: 0, max: 120, step: 1, band: [10, 90],
          sub: () => state.coreType === "asymmetric" ? "PIN点で PIN→PSA線 と PIN→PAP線 のなす角" : "PIN点で PIN→CG線 と PIN→PAP線 のなす角" }),
      F({ key: "pinPap", label: "PIN–PAP 距離", kind: "in", min: 0, max: 6.75, step: 1 / 16,
          sub: () => "フレア量を決める。3 3/8″で慣性的な軸移動が最大" }),
      F({ key: "val", label: "VALアングル", kind: "deg", min: 0, max: 120, step: 1, band: [20, 70],
          sub: () => "PAP点で PIN–PAP線 と VAL（上向き）のなす角" })
    ],
    physics: [
      F({ key: "rgLow", label: "RG（低RG軸 = PIN軸）", kind: "num", min: 2.40, max: 2.85, step: 0.001, digits: 3, unit: "in", band: [2.46, 2.80] }),
      F({ key: "diff", label: "トータルディファレンシャル", kind: "num", min: 0, max: 0.08, step: 0.001, digits: 3, unit: "in", band: [0, 0.06] }),
      F({ key: "intDiff", label: "中間ディファレンシャル", kind: "num", min: 0, max: 0.03, step: 0.001, digits: 3, unit: "in", asym: true })
    ]
  };
  const PRESETS = [
    { drill: 10, pinPap: 4, val: 20, label: "10° × 4″ × 20°" },
    { drill: 50, pinPap: 5, val: 45, label: "50° × 5″ × 45°" },
    { drill: 90, pinPap: 5, val: 70, label: "90° × 5″ × 70°" }
  ];

  // ================================================================= field builder
  const fieldEls = {};
  function fmtField(f, v) {
    if (f.kind === "in") return L.formatInches(v, { unit: false, plus: f.signed });
    if (f.kind === "deg") return `${Math.round(v)}`;
    return v.toFixed(f.digits ?? 2);
  }
  function parseField(f, text) {
    if (f.kind === "in") return L.parseInches(text);
    const v = parseFloat(String(text).replace(/[°″"]/g, "").replace(/[−–]/g, "-"));
    return Number.isFinite(v) ? v : NaN;
  }
  function buildFields(container, list) {
    for (const f of list) {
      const wrap = document.createElement("div");
      wrap.className = "field";
      if (f.asym) wrap.dataset.asym = "1";
      const id = "f_" + f.key;
      const unit = f.kind === "in" ? "″" : f.kind === "deg" ? "°" : (f.unit === "in" ? "″" : "");
      wrap.innerHTML = `
        <div class="row"><label for="${id}">${f.label}</label>
          <input class="val" id="${id}" inputmode="decimal" autocomplete="off" spellcheck="false" aria-label="${f.label}">
          <span class="unit">${unit}</span></div>
        <input type="range" min="${f.min}" max="${f.max}" step="${f.step}" aria-label="${f.label} スライダー" tabindex="-1">
        <div class="sub"><span class="s"></span><span class="r">${f.band ? `推奨 ${fmtField(f, f.band[0])}–${fmtField(f, f.band[1])}${unit}` : ""}</span></div>`;
      container.appendChild(wrap);
      const text = wrap.querySelector(".val");
      const range = wrap.querySelector("input[type=range]");
      if (f.band) {
        const pct = v => `${((v - f.min) / (f.max - f.min)) * 100}%`;
        range.style.setProperty("--band-lo", pct(Math.max(f.min, f.band[0])));
        range.style.setProperty("--band-hi", pct(Math.min(f.max, f.band[1])));
      }
      range.addEventListener("input", () => { set(f.key, +range.value); });
      const commit = () => {
        const v = parseField(f, text.value);
        if (Number.isNaN(v)) { text.classList.add("invalid"); return; }
        text.classList.remove("invalid");
        set(f.key, Math.min(f.max, Math.max(f.min, v)));
        text.value = fmtField(f, state[f.key]); // show the clamped value even while focused
      };
      text.addEventListener("change", commit);
      text.addEventListener("keydown", e => {
        if (e.key === "Enter") { commit(); text.select(); }
        if (e.key === "ArrowUp" || e.key === "ArrowDown") {
          e.preventDefault();
          const k = (e.shiftKey ? 10 : 1) * f.step * (e.key === "ArrowUp" ? 1 : -1);
          set(f.key, Math.min(f.max, Math.max(f.min, +(state[f.key] + k).toFixed(6))));
        }
      });
      fieldEls[f.key] = { f, wrap, text, range, sub: wrap.querySelector(".s") };
    }
  }
  function syncFields() {
    for (const { f, wrap, text, range, sub } of Object.values(fieldEls)) {
      const v = state[f.key];
      if (document.activeElement !== text) { text.value = fmtField(f, v); text.classList.remove("invalid"); }
      range.value = v;
      sub.innerHTML = f.sub ? f.sub() : "";
      const outside = f.band && (v < f.band[0] - 1e-9 || v > f.band[1] + 1e-9);
      wrap.querySelector(".r").classList.toggle("warn", !!outside);
      wrap.style.display = f.asym && state.coreType !== "asymmetric" ? "none" : "";
    }
    document.querySelectorAll(".seg[data-bind]").forEach(seg => {
      seg.querySelectorAll("button").forEach(b => b.setAttribute("aria-pressed", String(state[seg.dataset.bind] === b.dataset.value)));
    });
  }

  function set(key, value) {
    if (state[key] === value) return;
    state[key] = value;
    update();
  }

  // ================================================================= compute
  function compute() {
    const R = L.radiusFromCircumference(state.circumference);
    const asym = state.coreType === "asymmetric";
    const marks = L.createBallMarks({
      coreType: state.coreType, radius: R,
      pinToCg: state.pinToCg, cgAngleDeg: state.cgAngle, pinToMb: state.pinToMb
    });
    // Symmetric ball with zero pin-out has no baseline: keep a tiny pin-out so the
    // geometry stays defined, and warn.
    let cg = marks.cg;
    if (!asym && state.pinToCg < 0.05) cg = L.step(marks.pin, [1, 0, 0], 0.05, R);
    const layout = L.calculateDualAngleLayout({
      handedness: state.handedness,
      drillAngleDeg: state.drill,
      pinPapInches: state.pinPap,
      valAngleDeg: state.val,
      papHorizontalInches: state.papOver,
      papVerticalInches: state.papUp,
      coreType: state.coreType,
      radius: R,
      pin: marks.pin, cg, psa: marks.psa, mb: marks.mb
    });
    const M = L.principalMoments({ rgLow: state.rgLow, differential: state.diff, intermediateDifferential: asym ? state.intDiff : 0 });
    const Fr = L.principalFrame(marks.pin, asym ? marks.psa : [1, 0, 0]);
    const spin = L.spinDynamics(layout.pap, Fr, M, R);
    const curve = L.flareCurve(marks.pin, layout.papTangentAtPin, Fr, M, R, 90);
    const maxMig = curve.reduce((a, b) => (b.migrationPerRev > a.migrationPerRev ? b : a));
    return { R, marks, layout, M, Fr, spin, curve, maxMig, polhode: null };
  }

  function physicsWarnings() {
    const out = [];
    const U = L.USBC;
    const dia = state.circumference / Math.PI;
    if (dia < U.diameterMin - 1e-6 || dia > U.diameterMax + 1e-6) out.push({ level: "warn", text: `直径 ${dia.toFixed(3)}″ がUSBC規格 8.500″–8.595″ の外です` });
    const rgHigh = state.rgLow + state.diff;
    if (state.rgLow < U.rgMin || rgHigh > U.rgMax) out.push({ level: "warn", text: `RG（${state.rgLow.toFixed(3)}″–${rgHigh.toFixed(3)}″）がUSBC規格 2.447″–2.813″ の外です` });
    if (state.diff > U.differentialMax + 1e-9) out.push({ level: "warn", text: `ディファレンシャル ${state.diff.toFixed(3)}″ がUSBC上限 0.060″ を超えています` });
    if (state.coreType === "asymmetric") {
      if (state.intDiff <= U.psaMarkForbiddenIntDiff) out.push({ level: "info", text: "中間ディファレンシャル ≤ 0.003″ はUSBC上PSAマークを付けられません（実質対称コア）。対称コアとして扱うのが妥当です" });
      if (state.intDiff > state.diff) out.push({ level: "warn", text: "中間ディファレンシャルがトータルディファレンシャルを超えています" });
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
    return cam;
  }
  let currentView = "grip";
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
  function mark(u, color, label, shape = "dot", size = 8) {
    const p = PS(u);
    const front = p.z >= -0.01;
    if (!front && !layers.back) return;
    ctx.save();
    ctx.globalAlpha = front ? 1 : .35;
    ctx.lineWidth = 2;
    if (shape === "pin") {
      ctx.fillStyle = color; ctx.beginPath(); ctx.arc(p.x, p.y, size + 2, 0, 7); ctx.fill();
      ctx.fillStyle = "#fff"; ctx.strokeStyle = "rgba(0,0,0,.6)"; ctx.beginPath(); ctx.arc(p.x, p.y, size * .5, 0, 7); ctx.fill(); ctx.stroke();
    } else if (shape === "star") {
      ctx.fillStyle = color; ctx.strokeStyle = "rgba(0,0,0,.6)";
      ctx.beginPath();
      for (let i = 0; i < 8; i++) { const r = i % 2 ? size * .45 : size * 1.25, a = i * Math.PI / 4 - Math.PI / 2; ctx.lineTo(p.x + r * Math.cos(a), p.y + r * Math.sin(a)); }
      ctx.closePath(); ctx.fill(); ctx.stroke();
    } else if (shape === "gc") {
      ctx.strokeStyle = color; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(p.x, p.y, size, 0, 7); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(p.x - size - 5, p.y); ctx.lineTo(p.x + size + 5, p.y); ctx.moveTo(p.x, p.y - size - 5); ctx.lineTo(p.x, p.y + size + 5); ctx.stroke();
    } else if (shape === "ring") {
      ctx.strokeStyle = color; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(p.x, p.y, size * .6, 0, 7); ctx.stroke();
    } else {
      ctx.fillStyle = front ? color : "transparent"; ctx.strokeStyle = front ? "rgba(0,0,0,.65)" : color;
      ctx.beginPath(); ctx.arc(p.x, p.y, size, 0, 7); ctx.fill(); ctx.stroke();
    }
    ctx.restore();
    if (label && layers.labels && front) labelQueue.push({ p, label, color });
  }
  function flushLabels() {
    ctx.save();
    ctx.font = "600 12px " + css("--font");
    ctx.textBaseline = "middle";
    const placed = [];
    for (const l of labelQueue) {
      let dx = l.p.x - CX, dy = l.p.y - CY;
      const n = Math.hypot(dx, dy);
      if (n < 20) { dx = .7; dy = -.7; } else { dx /= n; dy /= n; }
      let x = l.p.x + dx * 18, y = l.p.y + dy * 18;
      const w = ctx.measureText(l.label).width;
      if (dx < 0) x -= w;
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
      ctx.strokeStyle = "rgba(255,255,255,.10)"; ctx.lineWidth = .6;
      ctx.beginPath(); pn.pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y))); ctx.closePath();
      ctx.fill(); ctx.stroke();
    }
  }
  function drawCore() {
    const B = coreBasis();
    const panels = [];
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
      panelsLathe(panels, B, [[.98, .08], [1.16, .08], [1.16, .14], [1.60, .14]], tone(220, 60, 50, .92), 16);
    }
    drawPanels(panels);
    // principal axes
    const R = model.R;
    const axisLine = (u, color, dash) => {
      const a = P(scale(u, -R)), b = P(scale(u, R));
      ctx.save(); ctx.strokeStyle = color; ctx.globalAlpha = .55; ctx.lineWidth = 1.4; ctx.setLineDash(dash);
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); ctx.restore();
    };
    axisLine(model.Fr.low, css("--c-pin"), [6, 4]);
    if (state.coreType === "asymmetric") axisLine(model.Fr.high, css("--c-psa"), [2, 4]);
  }

  function drawShell() {
    const r = model.R * K;
    const g = ctx.createRadialGradient(CX - r * .35, CY - r * .4, r * .1, CX, CY, r);
    g.addColorStop(0, "rgba(170,210,240,.30)");
    g.addColorStop(.5, "rgba(70,120,165,.20)");
    g.addColorStop(1, "rgba(20,35,52,.42)");
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(CX, CY, r, 0, 7); ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,.25)"; ctx.lineWidth = 1.2; ctx.stroke();
  }

  function drawGrid(front) {
    // Lat/long grid around the PIN (pin = pole) — faint
    const R = model.R, pin = model.layout.pin;
    const e1 = [1, 0, 0], e2 = cross(pin, e1);
    const col = "rgba(255,255,255,.07)";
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
    CX = W / 2; CY = H / 2 + 6;
    K = Math.min(W, H) * 0.40 / model.R * zoom;
    ctx.clearRect(0, 0, W, H);
    const lay = model.layout, R = model.R, s = lay.handedness === "left" ? -1 : 1;
    const C = {
      pin: css("--c-pin"), cg: css("--c-cg"), psa: css("--c-psa"), pap: css("--c-pap"), gc: css("--c-gc"),
      base: css("--c-base"), drill: css("--c-drill"), val: css("--c-val"), arc: css("--c-arc"), pol: css("--c-pol")
    };

    if (layers.back) drawGrid(false);
    if (layers.core) drawCore();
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

    // CG direction from center (static imbalance direction)
    // marks — back to front ordering is handled by alpha
    mark(lay.midlineFoot, C.gc, null, "ring", 6);
    mark(lay.cg, C.cg, "CG", "dot", 7);
    if (lay.psa) mark(lay.psa, C.psa, "PSA", "star", 8);
    if (lay.mb && L.arc(lay.mb, lay.psa, R) > 0.1) mark(lay.mb, C.psa, "MB", "dot", 6);
    mark(lay.gripCenter, C.gc, "GC", "gc", 9);
    mark(lay.pap, C.pap, "PAP", "dot", 8);
    mark(lay.pin, C.pin, "PIN", "pin", 7);
    flushLabels();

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
    dotAt(lay.cg, C.cg, "CG");
    if (lay.psa) dotAt(lay.psa, C.psa, "PSA");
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
  function gripText(g) {
    const s = state.handedness === "left" ? -1 : 1;
    const ax = g.over >= 0 ? (s > 0 ? "→" : "←") : (s > 0 ? "←" : "→");
    return `${fi(Math.abs(g.over))} ${ax} × ${fi(Math.abs(g.up))} ${g.up >= 0 ? "↑" : "↓"}`;
  }
  function updatePanels() {
    const lay = model.layout, d = lay.derived, asym = state.coreType === "asymmetric";
    const s = state.handedness === "left" ? -1 : 1;
    $("#chipHand").textContent = s > 0 ? "右投げ" : "左投げ";
    $("#chipLayout").textContent = `${state.drill}° × ${fi(state.pinPap)} × ${state.val}°`;
    $("#chipPap").textContent = `PAP ${fi(state.papOver)} ${s > 0 ? "→" : "←"} ${fi(Math.abs(state.papUp))} ${state.papUp >= 0 ? "↑" : "↓"}`;
    $("#hintBall").textContent = `${asym ? "非対称" : "対称"} / ピンアウト ${fi(state.pinToCg)}`;
    $("#hintBowler").textContent = `${s > 0 ? "右" : "左"} / ${fi(state.papOver)} × ${L.formatInches(state.papUp, { plus: true })}`;
    $("#hintLayout").textContent = `${state.drill}° × ${fi(state.pinPap)} × ${state.val}°`;
    $("#coreNote").textContent = asym
      ? "基準線は PIN→PSA（MoRich）。PSA = 高RG軸、PINから90°。"
      : "基準線は PIN→CG（MoRich）。ドリル前の対称コアにPSAは存在しません。";

    // sum meter
    const sum = d.angleSum;
    $("#sumValue").textContent = `${sum}°`;
    const meter = $("#sumMeter");
    meter.querySelector(".band").style.cssText = `left:${30 / 240 * 100}%;width:${130 / 240 * 100}%`;
    meter.querySelector(".tick").style.left = `calc(${Math.min(240, sum) / 240 * 100}% - 1px)`;
    meter.querySelector(".sub").lastElementChild.textContent = "遅い 240°";
    $("#sumValue").style.color = sum < 30 || sum > 160 ? css("--warn") : "";

    // KPI
    const refLabel = asym ? "PSA–PAP" : "CG–PAP";
    const refVal = asym ? d.psaToPap : d.cgToPap;
    $("#kpi").innerHTML = `
      <div class="wide"><dt><span class="dot" style="background:var(--c-pin)"></span>PIN位置（GC基準）</dt><dd>${gripText(d.pinInGrip)}</dd></div>
      <div><dt>PIN–GC</dt><dd>${fi(d.pinToGc)}</dd></div>
      <div><dt>${refLabel}</dt><dd>${fi(refVal)}</dd></div>
      <div><dt>ピンバッファ（PIN–VAL）</dt><dd>${fi(d.pinBuffer)}</dd></div>
      <div><dt>2角の和</dt><dd>${sum}°</dd></div>`;
    const P = lay.gripCenter.map(v => (v * model.R).toFixed(3));
    const rows = [
      ["PIN–PAP（検算）", fi(d.pinToPap)],
      ["PAP（GCから再計測）", gripText(d.papInGrip)],
      ["ドリリングアングル（再計測）", `${d.drillAngleMeasured.toFixed(2)}°`],
      ["VALアングル（再計測）", `${d.valAngleMeasured.toFixed(2)}°`],
      ["PIN–CG", fi(d.pinToCg)],
      ["CG位置（GC基準）", gripText(d.cgInGrip)],
      ...(asym ? [["PIN–PSA", fi(d.pinToPsa)], ["PSA位置（GC基準）", gripText(d.psaInGrip)]] : []),
      ["GC 座標 [x, y, z] (in)", `[${P.join(", ")}]`]
    ];
    $("#resultTable").innerHTML = rows.map(([k, v]) => `<tr><td>${k}</td><td>${v}</td></tr>`).join("");

    // warnings
    const ws = [...lay.warnings, ...physicsWarnings()];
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
  const HASH_KEYS = { coreType: "c", circumference: "C", pinToCg: "po", cgAngle: "ca", pinToMb: "mb", handedness: "h", papOver: "x", papUp: "y", drill: "d", pinPap: "p", val: "v", rgLow: "rg", diff: "df", intDiff: "id" };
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
    }
  }

  // ================================================================= update loop
  let hashTimer = 0;
  function update() {
    model = compute();
    syncFields();
    updatePanels();
    drawMap();
    if (currentView !== "free" && !anim) setView(currentView, false);
    else requestDraw();
    clearTimeout(hashTimer);
    hashTimer = setTimeout(() => history.replaceState(null, "", "#" + toHash()), 250);
  }

  function toast(msg) {
    const t = $("#toast"); t.textContent = msg; t.classList.add("show");
    clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove("show"), 1600);
  }
  async function copy(text, msg) {
    try { await navigator.clipboard.writeText(text); toast(msg); }
    catch { toast("コピーできませんでした"); }
  }

  // ================================================================= init & events
  buildFields($("#ballFields"), FIELDS.ball);
  buildFields($("#bowlerFields"), FIELDS.bowler);
  buildFields($("#layoutFields"), FIELDS.layout);
  buildFields($("#physicsFields"), FIELDS.physics);
  const presetBox = $("#presets");
  for (const p of PRESETS) {
    const b = document.createElement("button");
    b.type = "button"; b.textContent = p.label;
    b.addEventListener("click", () => { Object.assign(state, { drill: p.drill, pinPap: p.pinPap, val: p.val }); update(); });
    presetBox.appendChild(b);
  }
  document.querySelectorAll(".seg[data-bind]").forEach(seg => seg.addEventListener("click", e => {
    const b = e.target.closest("button"); if (b) set(seg.dataset.bind, b.dataset.value);
  }));
  document.querySelectorAll(".card > header").forEach(h => h.addEventListener("click", () => {
    const card = h.parentElement;
    if (!card.querySelector(".body")) return;
    card.classList.toggle("collapsed");
  }));
  document.querySelectorAll("[data-view]").forEach(b => b.addEventListener("click", () => setView(b.dataset.view)));
  document.querySelectorAll("[data-layer]").forEach(b => b.addEventListener("click", () => {
    const k = b.dataset.layer; layers[k] = !layers[k]; b.setAttribute("aria-pressed", String(layers[k])); requestDraw();
  }));
  $("#btnSpin").addEventListener("click", e => {
    spinOn = !spinOn; lastT = 0;
    e.currentTarget.setAttribute("aria-pressed", String(spinOn));
    e.currentTarget.textContent = spinOn ? "■ 停止" : "▶ PAP軸回転";
    if (spinOn) { currentView = "free"; document.querySelectorAll("[data-view]").forEach(x => x.setAttribute("aria-pressed", "false")); }
    requestDraw();
  });
  $("#btnReset").addEventListener("click", () => { Object.assign(state, DEFAULTS); zoom = 1; currentView = "grip"; update(); });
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
      warnings: [...lay.warnings, ...physicsWarnings()].map(w => w.text)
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
  canvas.addEventListener("dblclick", () => setView("grip"));
  window.addEventListener("keydown", e => {
    if (e.target.matches("input")) return;
    const map = { g: "grip", p: "pin", a: "pap", s: "side" };
    if (map[e.key]) setView(map[e.key]);
  });
  new ResizeObserver(() => { requestDraw(); drawMap(); }).observe(canvas);
  new ResizeObserver(() => drawMap()).observe(map);
  window.addEventListener("hashchange", () => { fromHash(); update(); });

  fromHash();
  update();
  setView("grip", false);
})();
