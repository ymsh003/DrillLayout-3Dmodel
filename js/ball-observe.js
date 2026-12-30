/*
 * ボールの動きを観察: one shot replayed on the ball itself.
 * The simulation (lane-sim.js) keeps, every 5 ms, the ball's orientation (body → world quaternion), the contact point
 * and the rotation axis in the ball's own frame, its velocity, spin, slip at the contact and the friction there.
 * This draws the ball as a shaded sphere from that orientation (PIN, PAP, CG, finger holes, lines round the PIN so the
 * spin can be seen), paints the oil track where the contact point has been (the flare rings build up as the axis
 * migrates), draws the rotation axis, the direction of travel and the friction at the contact, and gives the numbers
 * and their curves along the lane.
 */
/* global LaneSim */
(function () {
  "use strict";
  const KMH = 1.609344, RIN = 4.25;
  const $ = (id) => document.getElementById(id);
  const fmt = (v, d = 1) => (v == null || !Number.isFinite(v) ? "–" : (+v).toFixed(d));
  const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const mv = (M, v) => [M[0][0] * v[0] + M[0][1] * v[1] + M[0][2] * v[2], M[1][0] * v[0] + M[1][1] * v[1] + M[1][2] * v[2], M[2][0] * v[0] + M[2][1] * v[1] + M[2][2] * v[2]];
  const mtv = (M, v) => [M[0][0] * v[0] + M[1][0] * v[1] + M[2][0] * v[2], M[0][1] * v[0] + M[1][1] * v[1] + M[2][1] * v[2], M[0][2] * v[0] + M[1][2] * v[1] + M[2][2] * v[2]];
  const qToM = (q) => LaneSim.qToM(q);

  /** Smallest-inertia principal axis (the PIN of a symmetric core) by Jacobi rotations. */
  function minAxis(I) {
    const a = I.map((r) => r.slice()), V = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
    for (let it = 0; it < 30; it++) {
      let p = 0, q = 1; for (const [i, j] of [[0, 1], [0, 2], [1, 2]]) if (Math.abs(a[i][j]) > Math.abs(a[p][q])) { p = i; q = j; }
      if (Math.abs(a[p][q]) < 1e-12) break;
      const th = 0.5 * Math.atan2(2 * a[p][q], a[q][q] - a[p][p]), c = Math.cos(th), s = Math.sin(th);
      for (let k = 0; k < 3; k++) { const x = a[k][p], y = a[k][q]; a[k][p] = c * x - s * y; a[k][q] = s * x + c * y; }
      for (let k = 0; k < 3; k++) { const x = a[p][k], y = a[q][k]; a[p][k] = c * x - s * y; a[q][k] = s * x + c * y; }
      for (let k = 0; k < 3; k++) { const x = V[k][p], y = V[k][q]; V[k][p] = c * x - s * y; V[k][q] = s * x + c * y; }
    }
    const k = [0, 1, 2].reduce((m, i) => (a[i][i] < a[m][m] ? i : m), 0);
    return norm([V[0][k], V[1][k], V[2][k]]);
  }

  /** Marks on the ball in its own frame: PIN, PAP, CG, holes (real ones for a drilled ball, a typical grip otherwise). */
  function marksOf(body, left) {
    const pin = minAxis(body.inertia), pap = norm(body.pap), gc = norm(body.gc || [1, 0, 0]);
    const cg = body.cgOffsetIn && Math.hypot(...body.cgOffsetIn) > 1e-4 ? norm(body.cgOffsetIn) : null;
    let holes = (body.holes || []).map((h) => ({ c: norm(h.c), r: h.dia / 2 / RIN }));
    let typical = false;
    if (!holes.length) {
      // A typical grip for a ball without drilled holes: the PAP 5 3/8″ over and 1/2″ up from the grip centre (the usual
      // measurement), toward the direction the model's grip lies in; the PAP on the bowler's hand side of the grip line;
      // a right-hander's middle finger on the left; finger centres 1.6″ above and the thumb 2.6″ below the grip centre.
      typical = true;
      const w = norm(cross(cross(pap, gc), pap));                          // tangent at the PAP toward the model's grip
      const a = 5.375 / RIN;
      let G0 = norm([pap[0] * Math.cos(a) + w[0] * Math.sin(a), pap[1] * Math.cos(a) + w[1] * Math.sin(a), pap[2] * Math.cos(a) + w[2] * Math.sin(a)]);
      let up = norm(cross(pap, G0));
      const right = (u) => cross(u, G0);                                   // seen from outside with the fingers up
      const sd = left ? -1 : 1;
      if (dot(right(up), pap) * sd < 0) up = up.map((v) => -v);             // the PAP on the hand side
      const at = (c, u, s2) => { const r = right(up); return norm([c[0] + (up[0] * u + r[0] * s2) / RIN, c[1] + (up[1] * u + r[1] * s2) / RIN, c[2] + (up[2] * u + r[2] * s2) / RIN]); };
      G0 = at(G0, -0.5, 0);                                                 // the PAP sits 1/2″ above the grip centre
      holes = [{ c: at(G0, 1.6, -0.61 * sd), r: 0.485 / RIN }, { c: at(G0, 1.6, 0.61 * sd), r: 0.485 / RIN }, { c: at(G0, -2.6, 0), r: 0.5 / RIN }];
    }
    return { pin, pap, cg, holes, typical };
  }

  // ---------- the oil-track texture in the ball's frame (equirectangular about body z) ----------
  const TW = 720, TH = 360;
  function texIndex(v) {
    const th = Math.acos(Math.max(-1, Math.min(1, v[2]))), ph = Math.atan2(v[1], v[0]);
    return [Math.min(TW - 1, Math.floor((ph + Math.PI) / (2 * Math.PI) * TW)), Math.min(TH - 1, Math.floor(th / Math.PI * TH))];
  }
  /**
   * Paint the contact point's path between two samples into the track texture (≈ 1/4″ wide line, interpolated so the
   * ring is continuous); darker where the lane under it is oily. Each revolution lays one ring; as the axis migrates
   * the rings move apart (flare).
   */
  function paintSeg(tex, a, b, oil) {
    const ang = Math.acos(Math.max(-1, Math.min(1, dot(a, b)))), n = Math.max(1, Math.ceil(ang / (0.05 / RIN)));
    const w = 0.13 / RIN, cosw = Math.cos(w), al = 0.10 + 0.55 * Math.min(1, (oil || 0) / 20);
    for (let s = 1; s <= n; s++) {
      const f = s / n, c = norm([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f]);
      const th0 = Math.acos(Math.max(-1, Math.min(1, c[2]))), ph0 = Math.atan2(c[1], c[0]);
      const j0 = Math.max(0, Math.floor((th0 - w) / Math.PI * TH)), j1 = Math.min(TH - 1, Math.ceil((th0 + w) / Math.PI * TH));
      for (let j = j0; j <= j1; j++) {
        const th = (j + 0.5) / TH * Math.PI, st = Math.sin(th), ct = Math.cos(th);
        const dph = st > 1e-3 ? Math.min(Math.PI, w / st * 1.5) : Math.PI;
        const i0 = Math.floor((ph0 - dph + Math.PI) / (2 * Math.PI) * TW), i1 = Math.ceil((ph0 + dph + Math.PI) / (2 * Math.PI) * TW);
        for (let ii = i0; ii <= i1; ii++) {
          const i = ((ii % TW) + TW) % TW, ph = (i + 0.5) / TW * 2 * Math.PI - Math.PI;
          if (st * Math.cos(ph) * c[0] + st * Math.sin(ph) * c[1] + ct * c[2] < cosw) continue;
          const k = j * TW + i; if (tex[k] < al) tex[k] = Math.min(1, tex[k] + al * 0.5);
        }
      }
    }
  }

  // ---------- views ----------
  const VIEWS = {
    behind: { f: norm([1, 0, -0.42]), label: "後ろから" },
    top: { f: [0, 0, -1], u: [1, 0, 0], label: "上から" },
    side: { f: norm([0, 1, -0.18]), label: "横から" }
  };
  function basis(v) {
    const f = v.f;
    let r, u;
    if (v.u) { u = v.u; r = norm(cross(f, u)); } else { r = norm(cross(f, [0, 0, 1])); u = norm(cross(r, f)); }
    return { f, r, u };
  }

  // ---------- state ----------
  const O = { scene: null, standB: null, P: null, body: null, left: false, marks: null, k: 0, playing: false, rate: 0.25, view: "stand", tex: null, painted: -1, phases: null, raf: 0, t0: 0, tStart: 0 };

  function setData(path, body, left, phases) {
    O.P = path.filter((p) => p.ft <= 60.05 && p.q); O.body = body; O.left = left; O.phases = phases || {};
    O.marks = marksOf(body, left);
    O.tex = new Float32Array(TW * TH); O.painted = -1; O.k = O.P.length - 1; stop();   // opens on the whole shot, ball at the pins
    const sl = $("obT"); sl.max = String(O.P.length - 1); sl.value = String(O.k);
    drawCharts(); render();
  }
  function clear(msg) { O.P = null; stop(); $("obNums").innerHTML = ""; $("obCharts").innerHTML = ""; $("obMsg").textContent = msg || ""; }

  function paintTo(k) {
    if (k < O.painted) { O.tex.fill(0); O.painted = -1; }
    for (let i = Math.max(1, O.painted + 1); i <= k; i++) if (O.P[i].track && O.P[i - 1].track) paintSeg(O.tex, O.P[i - 1].track, O.P[i].track, O.P[i].oil);
    O.painted = k;
  }

  /** The sphere, pixel by pixel: camera ray → point on the ball (world) → the same point in the ball's frame. */
  function drawBall(cv, p, B, opt) {
    const N = cv.width, ctx = cv.getContext("2d");
    const img = ctx.createImageData(N, N), D = img.data;
    const Q = qToM(p.q), M = O.marks, U = opt.u || N / 300;
    // the orientations within one frame's exposure (sim time = frame time × playback rate), samples 5 ms apart, at most 8
    const Qs = [];
    for (let j = O.k; j >= 0 && Qs.length < 6 && p.t - O.P[j].t <= (O.expo || 0) + 1e-9; j--) Qs.push(qToM(O.P[j].q));
    if (!Qs.length) Qs.push(Q);   // U: canvas pixels per CSS pixel of the label sizes
    const R = N * opt.rf, cx = N / 2, cy = N * opt.cy;
    const L = norm([-0.45, 0.6, 0.66]);                                 // light in camera coordinates (upper left, front)
    const pinR = Math.cos(0.09), papR0 = Math.cos(0.07), papR1 = Math.cos(0.12), cgR = Math.cos(0.06);
    const holes = M.holes.map((h) => ({ c: h.c, cr: Math.cos(h.r), cr2: Math.cos(h.r * 1.18) }));
    // lines round the PIN (every 30° of longitude and the PIN's equator) make the spin visible
    const e1 = norm(Math.abs(M.pin[2]) < 0.9 ? cross(M.pin, [0, 0, 1]) : cross(M.pin, [1, 0, 0])), e2 = cross(M.pin, e1);
    // lane under the ball: tinted by the oil at the contact
    const oil = Math.min(1, (p.oil || 0) / 25), LW = 41.5, BW = LW / 39, hr = !O.left;
    const y0 = hr ? (p.board - 0.5) * BW : LW - (p.board - 0.5) * BW;        // the ball's centre across the lane (inches, sim frame)
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const o = (y * N + x) * 4, sx = (x + 0.5 - cx) / R, sy = -(y + 0.5 - cy) / R, rr = sx * sx + sy * sy;
      if (rr > 1 && !opt.ground) { D[o + 3] = 0; continue; }
      if (rr > 1) {
        // the lane under the ball: the camera ray meets the lane surface (z = −1 ball radius); boards, arrows, foul line, gutters
        const O3 = [B.r[0] * sx + B.u[0] * sy, B.r[1] * sx + B.u[1] * sy, B.r[2] * sx + B.u[2] * sy];
        let c = [24, 28, 36];
        if (B.f[2] < -0.02) {
          const tt = (-1 - O3[2]) / B.f[2], wx = O3[0] + tt * B.f[0], wy = O3[1] + tt * B.f[1];
          const xIn = p.ft * 12 + wx * RIN, yIn = y0 + wy * RIN, far = Math.hypot(wx, wy);
          if (yIn < 0 || yIn > LW) c = [58, 60, 66];                                         // gutter
          else {
            const bd = yIn / BW, fr = bd - Math.floor(bd), bn = Math.floor(bd);
            c = (bn % 2 ? [214, 186, 140] : [205, 176, 130]).slice();
            if (fr < 0.05 || fr > 0.95) c = c.map((v) => v * (((bn + (fr > 0.5 ? 1 : 0)) % 5 === 0) ? 0.72 : 0.86));
            const bowlerBd = hr ? bd : LW / BW - bd;                                          // board counted from the bowler's side
            for (let k = 5; k <= 35; k += 5) {                                                // arrows: boards 5–35, 12–16 ft
              const ax0 = (12 + 4 * (1 - Math.abs(k - 20) / 15)) * 12, dx = xIn - ax0, db = Math.abs(bowlerBd - (k - 0.5));
              if (dx > 0 && dx < 6 && db < 0.5 * (1 - dx / 6)) c = [60, 52, 44];
            }
            if (Math.abs(xIn) < 0.5) c = [40, 40, 44];                                       // foul line
            c = c.map((v, i) => v * (1 - 0.28 * oil) + [150, 170, 190][i] * 0.10 * oil);  // oily: darker, cooler, glossier
          }
          const dx = wx - 0.35, dy = wy + 0.35, sh = Math.exp(-(dx * dx + dy * dy) * 1.6) * 0.55;
          const fog = Math.min(1, Math.max(0, (far - 7) / 10));
          c = c.map((v, i) => v * (1 - sh) * (1 - fog) + [24, 28, 36][i] * fog);
        }
        D[o] = c[0]; D[o + 1] = c[1]; D[o + 2] = c[2]; D[o + 3] = 255; continue;
      }
      const sz = Math.sqrt(1 - rr);
      const w = [B.r[0] * sx + B.u[0] * sy - B.f[0] * sz, B.r[1] * sx + B.u[1] * sy - B.f[1] * sz, B.r[2] * sx + B.u[2] * sy - B.f[2] * sz];
      // motion blur: the colour of this point of the screen averaged over the orientations the ball passes through
      // during one frame's exposure, as the eye or a camera sees a spinning ball (a sharp frame strobes)
      let cr = 0, cg = 0, cb = 0;
      for (const Qj of Qs) {
        const b = mtv(Qj, w);                                            // the same point in the ball's own frame
        let col = [38, 74, 170];                                         // a deep blue cover
        const [ti, tj] = texIndex(b), tv = O.tex[tj * TW + ti];
        if (tv > 0) col = col.map((v, i) => v * (1 - tv) + [150, 125, 70][i] * tv);   // oil picked up: an amber line on the cover
        const lat = dot(b, M.pin), lon = Math.atan2(dot(b, e2), dot(b, e1));    // lines round the PIN
        const near = Math.abs(((lon / (Math.PI / 6)) % 1 + 1) % 1 - 0.5) > 0.47 && Math.abs(lat) < 0.97;
        if (near || Math.abs(lat) < 0.012) col = col.map((v) => v * 0.55 + 255 * 0.45 * 0.35);
        for (const h of holes) { const d = dot(b, h.c); if (d > h.cr) { col = [8, 8, 10]; break; } if (d > h.cr2) { col = col.map((v) => v * 0.45); break; } }
        if (dot(b, M.pin) > pinR) col = [235, 40, 40];                  // PIN (red), PAP (white ring), CG (yellow)
        const dp = dot(b, M.pap); if (dp > papR1 && dp < papR0) col = [250, 250, 250];
        if (M.cg && dot(b, M.cg) > cgR) col = [255, 210, 60];
        cr += col[0]; cg += col[1]; cb += col[2];
      }
      const col = [cr / Qs.length, cg / Qs.length, cb / Qs.length];
      // light
      const nd = Math.max(0, sx * L[0] + sy * L[1] + sz * L[2]);
      const rz = 2 * nd * sz - L[2], spec = Math.pow(Math.max(0, rz), 40) * 0.8;
      const sh = 0.28 + 0.78 * nd;
      D[o] = Math.min(255, col[0] * sh + 255 * spec); D[o + 1] = Math.min(255, col[1] * sh + 255 * spec); D[o + 2] = Math.min(255, col[2] * sh + 255 * spec); D[o + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    if (!opt.arrows) return;
    // arrows: rotation axis (through the ball, PAP end solid), travel, friction at the contact
    const toS = (v, len) => [cx + dot(v, B.r) * R * len, cy - dot(v, B.u) * R * len];
    const depth = (v) => -dot(v, B.f);
    const ax = norm(mv(Q, p.axis || M.pap));
    const arrow = (a, b2, col, wd, dash) => {
      ctx.save(); ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineWidth = wd; ctx.setLineDash(dash || []);
      ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b2[0], b2[1]); ctx.stroke(); ctx.setLineDash([]);
      const an = Math.atan2(b2[1] - a[1], b2[0] - a[0]), hl = 9 * U;
      ctx.beginPath(); ctx.moveTo(b2[0], b2[1]); ctx.lineTo(b2[0] - hl * Math.cos(an - 0.45), b2[1] - hl * Math.sin(an - 0.45)); ctx.lineTo(b2[0] - hl * Math.cos(an + 0.45), b2[1] - hl * Math.sin(an + 0.45)); ctx.closePath(); ctx.fill(); ctx.restore();
    };
    const fs = Math.round(12 * U);
    ctx.font = `700 ${fs}px system-ui, sans-serif`;
    // axis: behind half dashed
    const a1 = toS(ax, 1.42), a0 = toS([-ax[0], -ax[1], -ax[2]], 1.42);
    arrow(a0, [cx, cy], "rgba(255,214,80,.9)", 2.2 * U, depth(ax) < 0 ? [] : [5, 4]);
    arrow([cx, cy], a1, "#ffd650", 2.6 * U, depth(ax) >= 0 ? [] : [5, 4]);
    ctx.fillStyle = "#ffd650"; ctx.fillText("回転軸", a1[0] + 6, a1[1]);
    // travel (on the lane plane, from the centre)
    const v = norm([p.vx || 1, p.vy || 0, 0]), topish = Math.abs(dot(v, B.f)) < 0.5 && Math.abs(B.f[2]) > 0.8, vl = topish ? 1.2 : 1.55, vs = toS(v, vl);
    arrow(toS(v, topish ? 0.55 : 1.02), vs, "#5fd3ad", 3 * U);
    ctx.fillStyle = "#5fd3ad"; ctx.fillText("進む向き", vs[0] + 6, vs[1] + 4);
    // friction at the contact: against the slip, length by the slip ratio
    const slip = Math.hypot(p.ux || 0, p.uy || 0);
    if (slip > 0.02) {
      const fdir = norm([-(p.ux || 0), -(p.uy || 0), 0]), c0 = toS([0, 0, -1], 1), len = 0.25 + Math.min(0.6, (p.sr || 0) * 1.2);
      const c1 = [c0[0] + dot(fdir, B.r) * R * len, c0[1] - dot(fdir, B.u) * R * len];
      arrow(c0, c1, "#ff5d6c", 3 * U);
      ctx.fillStyle = "#ff5d6c"; ctx.fillText("摩擦", c1[0] + 4, c1[1] + fs + 2);
    }
  }

  /**
   * On the lane view (立って見た軌道): the ball itself at its place and size, seen from the lane camera (B from the
   * camera at the ball), and a magnified view in a corner from the chosen direction (立った位置から = the same camera).
   */
  const sprite = document.createElement("canvas"), inset = document.createElement("canvas");
  function drawOnLane(ctx, s, rad, B, box, dpr) {
    if (!O.P) return;
    const p = O.P[O.k];
    O.standB = B;
    const n = Math.max(8, Math.ceil(rad * 2 * dpr));
    if (sprite.width !== n) { sprite.width = n; sprite.height = n; }
    drawBall(sprite, p, B, { rf: 0.5, cy: 0.5, ground: false, arrows: false });
    ctx.drawImage(sprite, s[0] - rad, s[1] - rad, rad * 2, rad * 2);
    if (!box) return;
    const N = Math.round(box.w * (O.playing ? 0.85 : Math.min(dpr, 2)));   // while playing at 1× (smooth), sharp when stopped   // drawn at most 1.5× and scaled: the per-pixel ball stays fast enough to play smoothly
    if (inset.width !== N) { inset.width = N; inset.height = N; }
    drawBall(inset, p, O.view === "stand" ? B : basis(VIEWS[O.view]), { rf: 0.33, cy: 0.5, ground: true, arrows: true, u: dpr });
    ctx.save();
    ctx.beginPath(); ctx.roundRect(box.x, box.y, box.w, box.w, 10); ctx.clip();
    ctx.drawImage(inset, box.x, box.y, box.w, box.w);
    ctx.restore();
    ctx.save(); ctx.strokeStyle = "rgba(255,255,255,.85)"; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.roundRect(box.x, box.y, box.w, box.w, 10); ctx.stroke();
    ctx.fillStyle = "rgba(12,14,18,.75)"; ctx.fillRect(box.x + 6, box.y + 6, 62, 18);
    ctx.fillStyle = "#fff"; ctx.font = "700 11px system-ui, sans-serif"; ctx.textAlign = "left"; ctx.fillText("ボール拡大", box.x + 10, box.y + 19);
    // a thin line from the inset to the ball on the lane
    ctx.strokeStyle = "rgba(255,255,255,.55)"; ctx.setLineDash([3, 3]); ctx.beginPath(); ctx.moveTo(box.x + box.w / 2, box.y + box.w); ctx.lineTo(s[0], s[1] - rad); ctx.stroke();
    ctx.restore();
  }
  function phaseOf(ft) { const h = O.phases.hookFt ?? 99, ro = O.phases.rollFt ?? 99; return ft < h ? "スキッド（滑る）" : ft < ro ? "フック（曲がる）" : "ロール（転がる）"; }
  function angleDeg(a, b) { return Math.acos(Math.max(-1, Math.min(1, dot(norm(a), norm(b))))) * 180 / Math.PI; }

  function renderNums(p) {
    const P0 = O.P[0], mig = p.axis && P0.axis ? angleDeg(P0.axis, p.axis) / 180 * Math.PI * RIN : null;
    const item = (l, v, u, hint) => `<div><dt>${l}</dt><dd><b>${v}</b>${u ? `<small>${u}</small>` : ""}</dd>${hint ? `<dd class="ob-h">${hint}</dd>` : ""}</div>`;
    $("obNums").innerHTML = `<dl class="ob-grid">`
      + item("時間", fmt(p.t, 2), "秒") + item("距離", fmt(p.ft, 1), "ft") + item("板", fmt(p.board, 1), "枚目")
      + item("区間", phaseOf(p.ft), "")
      + item("球速", fmt((p.mph || 0) * KMH, 1), "km/h") + item("いまの回転", fmt(p.rpm, 0), "rpm", `投げた時 ${fmt(P0.rpm, 0)} rpm。転がりに近づくほど速くなる`)
      + item("軸回転", fmt(Math.abs(p.rot), 0), "°", "0° でまっすぐ転がる") + item("軸の傾き", fmt(p.tilt, 0), "°")
      + item("接点の滑り", fmt(Math.hypot(p.ux || 0, p.uy || 0) * 3.6, 1), "km/h", "0 になるとロール") + item("滑り率", fmt((p.sr || 0) * 100, 0), "%")
      + item("摩擦係数 μ", fmt(p.mu, 3), "") + item("レーンのオイル", fmt(p.oil, 1), "units")
      + item("軸の移動（フレア）", fmt(mig, 2), "in", "トラックが何本にも分かれる幅") + `</dl>`;
  }

  // ---------- charts along the lane ----------
  const CH = [
    { k: "kmh", l: "球速", u: "km/h", v: (p) => (p.mph || 0) * KMH, c: "#5fd3ad" },
    { k: "rpm", l: "いまの回転", u: "rpm", v: (p) => p.rpm, c: "#73b7ff" },
    { k: "rot", l: "軸回転", u: "°", v: (p) => Math.abs(p.rot), c: "#ffd650" },
    { k: "sr", l: "滑り率", u: "%", v: (p) => (p.sr || 0) * 100, c: "#ff5d6c" }
  ];
  function drawCharts() {
    const W = 300, H = 96, m = { l: 34, r: 6, t: 16, b: 16 }, X = (ft) => m.l + ft / 60 * (W - m.l - m.r);
    const h = O.phases.hookFt, ro = O.phases.rollFt;
    const bands = (h != null ? `<rect x="${X(0)}" y="${m.t}" width="${X(Math.min(60, h)) - X(0)}" height="${H - m.t - m.b}" fill="rgba(255,179,71,.16)"/>` : "")
      + (h != null && h < 60 ? `<rect x="${X(h)}" y="${m.t}" width="${X(Math.min(60, ro ?? 60)) - X(h)}" height="${H - m.t - m.b}" fill="rgba(255,122,61,.18)"/>` : "")
      + (ro != null && ro < 60 ? `<rect x="${X(ro)}" y="${m.t}" width="${X(60) - X(ro)}" height="${H - m.t - m.b}" fill="rgba(255,51,85,.16)"/>` : "");
    $("obCharts").innerHTML = CH.map((c) => {
      const vals = O.P.map(c.v), lo0 = Math.min(...vals), hi0 = Math.max(...vals), pad = (hi0 - lo0) * 0.1 || 1, lo = lo0 - pad, hi = hi0 + pad;
      const Y = (v) => H - m.b - (v - lo) / (hi - lo) * (H - m.t - m.b);
      const pts = O.P.map((p, i) => `${X(p.ft).toFixed(1)},${Y(vals[i]).toFixed(1)}`).join(" ");
      return `<svg class="ob-ch" viewBox="0 0 ${W} ${H}" data-ch="${c.k}" role="img" aria-label="${c.l}の変化（距離ごと）">${bands}
        <text x="4" y="11" class="ob-l" fill="${c.c}">${c.l}（${c.u}）</text>
        <text x="${m.l - 4}" y="${Y(hi0) + 4}" text-anchor="end">${fmt(hi0, c.k === "rpm" || c.k === "rot" || c.k === "sr" ? 0 : 1)}</text><text x="${m.l - 4}" y="${Y(lo0) + 4}" text-anchor="end">${fmt(lo0, c.k === "rpm" || c.k === "rot" || c.k === "sr" ? 0 : 1)}</text>
        ${[0, 20, 40, 60].map((f) => `<text x="${X(f)}" y="${H - 3}" text-anchor="middle">${f}</text>`).join("")}
        <polyline points="${pts}" fill="none" stroke="${c.c}" stroke-width="2"/>
        <line class="ob-cur" x1="0" x2="0" y1="${m.t}" y2="${H - m.b}" stroke="#fff" stroke-width="1.2"/><circle class="ob-dot" r="3.5" fill="${c.c}" stroke="#111"/></svg>`;
    }).join("");
    O.chartGeom = { W, H, m, X };
  }
  function moveCursor(p) {
    const G = O.chartGeom; if (!G) return;
    if (!G.els) {   // each chart's scale and nodes, found once per shot
      G.els = [...document.querySelectorAll("#obCharts .ob-ch")].map((svg) => {
        const c = CH.find((x) => x.k === svg.dataset.ch), vals = O.P.map(c.v), lo0 = Math.min(...vals), hi0 = Math.max(...vals), pad = (hi0 - lo0) * 0.1 || 1;
        return { c, lo: lo0 - pad, hi: hi0 + pad, cur: svg.querySelector(".ob-cur"), dot: svg.querySelector(".ob-dot") };
      });
    }
    const x = G.X(p.ft);
    for (const e of G.els) {
      const y = G.H - G.m.b - (e.c.v(p) - e.lo) / (e.hi - e.lo) * (G.H - G.m.t - G.m.b);
      e.cur.setAttribute("x1", x); e.cur.setAttribute("x2", x); e.dot.setAttribute("cx", x); e.dot.setAttribute("cy", y);
    }
  }

  function render() {
    if (!O.P) return;
    const p = O.P[O.k];
    paintTo(O.k); if (O.scene) O.scene(O.k); renderNums(p); moveCursor(p);
    $("obT").value = String(O.k);
    $("obPlay").textContent = O.playing ? "❚❚ 一時停止" : O.k >= O.P.length - 1 ? "↻ 最初から" : "▶ 再生";
  }
  function stop() { O.playing = false; O.expo = 0; O.last = 0; if (O.raf) cancelAnimationFrame(O.raf); O.raf = 0; if ($("obPlay")) $("obPlay").textContent = "▶ 再生"; }
  function play() {
    if (!O.P) return;
    if (O.k >= O.P.length - 1) O.k = 0;
    O.playing = true; O.t0 = performance.now(); O.tStart = O.P[O.k].t;
    const step = (now) => {
      if (!O.playing) return;
      const t = O.tStart + (now - O.t0) / 1000 * O.rate;
      O.expo = Math.min(0.04, Math.max(0, (now - (O.last || now)) / 1000 * O.rate)); O.last = now;
      while (O.k < O.P.length - 1 && O.P[O.k + 1].t <= t) O.k++;
      render();
      if (O.k >= O.P.length - 1) { stop(); render(); return; }
      O.raf = requestAnimationFrame(step);
    };
    O.raf = requestAnimationFrame(step);
    render();
  }

  function mount() {
    $("obPlay").addEventListener("click", () => (O.playing ? (stop(), render()) : play()));
    $("obBack").addEventListener("click", () => { stop(); O.k = Math.max(0, O.k - 4); render(); });
    $("obFwd").addEventListener("click", () => { stop(); if (O.P) O.k = Math.min(O.P.length - 1, O.k + 4); render(); });
    $("obT").addEventListener("input", () => { stop(); O.k = +$("obT").value; render(); });
    document.querySelectorAll("#obRates [data-rate]").forEach((b, i, all) => b.addEventListener("click", () => {
      O.rate = +b.dataset.rate; all.forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
      if (O.playing) { O.t0 = performance.now(); O.tStart = O.P[O.k].t; }
    }));
    document.querySelectorAll("#obViews [data-oview]").forEach((b, i, all) => b.addEventListener("click", () => {
      O.view = b.dataset.oview; all.forEach((x) => x.setAttribute("aria-pressed", String(x === b))); render();
    }));
    $("obCharts").addEventListener("pointerdown", (e) => {
      const svg = e.target.closest(".ob-ch"); if (!svg || !O.P) return;
      const seek = (ev) => { const rc = svg.getBoundingClientRect(), G = O.chartGeom, x = (ev.clientX - rc.left) * G.W / rc.width, ft = (x - G.m.l) / (G.W - G.m.l - G.m.r) * 60;
        let k = 0; while (k < O.P.length - 1 && O.P[k + 1].ft <= ft) k++; stop(); O.k = k; render(); };
      seek(e); svg.setPointerCapture(e.pointerId);
      const mvH = (ev) => seek(ev), up = () => { svg.removeEventListener("pointermove", mvH); svg.removeEventListener("pointerup", up); };
      svg.addEventListener("pointermove", mvH); svg.addEventListener("pointerup", up);
    });
  }
  window.BallObserve = { mount, setData, clear, marksOf, minAxis, drawOnLane, setScene: (f) => { O.scene = f; }, render, get state() { return O; } };
})();
