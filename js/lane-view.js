/*
 * 3D lane view: the lane (USBC dimensions), the oil pattern, arrows and dots,
 * the pin deck, and the simulated ball rolling down it with its real
 * orientation (holes, PIN and PAP turn with the ball).
 *
 * Lane frame = LaneSim world frame, in inches: x from the foul line toward the
 * pins, y from the RIGHT gutter edge (lane width 41.5″), z up.
 *
 * Dimensions (USBC Equipment Specifications): lane 60 ft foul line → head pin
 * center, 41½″ wide (39 boards), gutters 9¼″, pins 12″ apart in a triangle
 * (rows 10.39″ apart), pin height 15″. Targeting arrows ≈ 12–16 ft (outer
 * arrow nearest), dots at 7 ft.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.LaneView = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  const FT = 12, W = 41.5, BOARD = W / 39, GUTTER = 9.25, LEN = 60 * FT, DECK = 62.85 * FT;
  const PIN_SPOTS = [];
  for (let r = 0; r < 4; r++) for (let j = 0; j <= r; j++) PIN_SPOTS.push([LEN + r * 10.392, W / 2 + (j - r / 2) * 12]);
  // pin profile (height in, radius in), simplified from the USBC pin drawing
  const PIN_PROFILE = [[0, 1.0], [0.75, 1.6], [2.25, 2.1], [4.5, 2.383], [6.5, 2.2], [8.2, 1.45], [9.4, 0.9], [10.6, 0.95], [12.2, 1.2], [13.5, 1.25], [14.5, 1.0], [15, 0.4]];

  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
  const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const nrm = a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  const qToM = ([w, x, y, z]) => [[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
    [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
    [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]];
  const mv = (M, v) => [dot(M[0], v), dot(M[1], v), dot(M[2], v)];
  function nlerp(a, b, t) {
    const s = dot4(a, b) < 0 ? -1 : 1;
    const q = a.map((v, i) => v * (1 - t) + s * b[i] * t);
    const l = Math.hypot(...q) || 1;
    return q.map(v => v / l);
  }
  const dot4 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];

  function create(canvas, opts = {}) {
    const mainCtx = canvas.getContext("2d");
    let ctx = mainCtx; // swapped to the offscreen context while the static layer is drawn
    const colors = { skid: "#4cc2ff", hook: "#ffb454", roll: "#7ee787", box: "#8a98aa", ball: "#6b5bd6", ...(opts.colors || {}) };
    let data = null; // { sim, box, pattern sampler, hand, marks, radius }
    let view = "back", speed = 0.5, t = 0, playing = false, raf = 0, last = 0;
    let size = { w: 0, h: 0, dpr: 1 }, cam = null, staticLayer = null, staticKey = "";
    const listeners = new Set();

    // ------------------------------------------------------------ camera
    function camera(ballPos) {
      const { w, h } = size;
      const aspect = w / Math.max(1, h);
      let c, tg;
      if (view === "follow" && ballPos) {
        c = [ballPos[0] - 7 * FT, W / 2 + (ballPos[1] - W / 2) * 0.6, 3.2 * FT];
        tg = [ballPos[0] + 14 * FT, W / 2 + (ballPos[1] - W / 2) * 0.8, 0];
      } else {
        c = [-5 * FT, W / 2, 6.5 * FT];
        tg = [26 * FT, W / 2, 0];
      }
      const f = nrm(sub(tg, c));
      const r = nrm(cross(f, [0, 0, 1]));
      const u = cross(r, f);
      // focal length: the lane at the foul line fills ~70 % of the width (back view)
      // back view: the foul line spans ~75 % of the width
      const fl = view === "follow" ? w * 1.25 : w * 0.75 * Math.hypot(5 * FT, 6.5 * FT) / (W + 2 * GUTTER);
      return { c, f, r, u, fl, cx: w / 2, cy: h * (view === "follow" ? 0.42 : 0.24), near: 6 };
    }
    function proj(p, C = cam) {
      const d = sub(p, C.c), zc = dot(d, C.f);
      if (zc < C.near) return null;
      return { x: C.cx + C.fl * dot(d, C.r) / zc, y: C.cy - C.fl * dot(d, C.u) / zc, z: zc, s: C.fl / zc };
    }
    function poly(pts, fill, stroke, lw) {
      const P = pts.map(p => proj(p));
      if (P.some(p => !p)) return false;
      ctx.beginPath(); P.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y))); ctx.closePath();
      if (fill) { ctx.fillStyle = fill; ctx.fill(); }
      if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw || 1; ctx.stroke(); }
      return true;
    }
    function line(a, b, stroke, lw) {
      // clip to the near plane
      let A = a, B = b;
      const za = dot(sub(A, cam.c), cam.f) - cam.near, zb = dot(sub(B, cam.c), cam.f) - cam.near;
      if (za < 0 && zb < 0) return;
      if (za < 0) A = add(A, mul(sub(B, A), za / (za - zb)));
      if (zb < 0) B = add(B, mul(sub(A, B), zb / (zb - za)));
      const p = proj(A), q = proj(B);
      if (!p || !q) return;
      ctx.strokeStyle = stroke; ctx.lineWidth = lw || 1;
      ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y); ctx.stroke();
    }
    // lane boards counted from the dominant-side gutter (as the sim reports), y from the right gutter
    const yOfBoardRH = b => b * BOARD;

    // ------------------------------------------------------------ static scene
    function drawScene() {
      const { w, h } = size;
      const sky = ctx.createLinearGradient(0, 0, 0, h);
      sky.addColorStop(0, "#0b0e12"); sky.addColorStop(1, "#151a21");
      ctx.fillStyle = sky; ctx.fillRect(0, 0, w, h);
      const x0 = view === "follow" ? Math.max(-15 * FT, cam.c[0] + 1) : -15 * FT;
      // approach, gutters, lane, deck — strips of 2 ft so the near plane clips cleanly
      const strip = (xa, xb, ya, yb, fill) => {
        for (let x = Math.max(xa, x0); x < xb; x += 2 * FT) poly([[x, ya, 0], [Math.min(xb, x + 2 * FT), ya, 0], [Math.min(xb, x + 2 * FT), yb, 0], [x, yb, 0]], fill);
      };
      strip(-15 * FT, 0, -GUTTER - 4, W + GUTTER + 4, "#3a2c1c");
      strip(0, DECK, -GUTTER, 0, "#1b2027");
      strip(0, DECK, W, W + GUTTER, "#1b2027");
      strip(0, LEN - 3 * FT, 0, W, "#c99a5e");
      strip(LEN - 3 * FT, DECK, 0, W, "#d7ae72");
      strip(DECK, DECK + 3 * FT, -GUTTER, W + GUTTER, "#07090c");
      // oil: units per cell → blue film
      const S = data && data.oil;
      if (S) {
        const len = Math.min(LEN, S.length * FT);
        for (let xf = Math.floor(Math.max(0, x0 / FT)); xf < len / FT; xf++) {
          for (let b = 0; b < 39; b++) {
            const u = S.at(xf + 0.5, (b + 0.5) * BOARD);
            if (u <= 0.2) continue;
            const a = Math.min(0.6, 0.08 + u / 60);
            poly([[xf * FT, b * BOARD, 0.01], [(xf + 1) * FT, b * BOARD, 0.01], [(xf + 1) * FT, (b + 1) * BOARD, 0.01], [xf * FT, (b + 1) * BOARD, 0.01]], `rgba(30,140,255,${a.toFixed(3)})`);
          }
        }
      }
      // boards
      for (let b = 1; b < 39; b++) line([Math.max(0, x0), b * BOARD, 0.02], [LEN, b * BOARD, 0.02], b % 5 === 0 ? "rgba(70,45,20,.35)" : "rgba(70,45,20,.14)", 1);
      line([0, -GUTTER, 0.02], [0, W + GUTTER, 0.02], "#9b1c1c", 2); // foul line
      // dots at 7 ft and arrows (outer arrow 12 ft … center 16 ft)
      for (const b of [3, 5, 8, 11, 14]) for (const bb of [b, 40 - b]) {
        const p = proj([7 * FT, (bb - 0.5) * BOARD, 0.03]);
        if (p) { ctx.fillStyle = "rgba(25,18,10,.75)"; ctx.beginPath(); ctx.ellipse(p.x, p.y, Math.max(1, p.s * 0.45), Math.max(0.6, p.s * 0.2), 0, 0, 7); ctx.fill(); }
      }
      for (let k = 1; k <= 7; k++) {
        const b = 5 * k, x = (12 + (4 - Math.abs(4 - k)) * 1) * FT, y = (b - 0.5) * BOARD;
        poly([[x + 6, y, 0.03], [x - 4, y - 0.55, 0.03], [x - 4, y + 0.55, 0.03]], "rgba(25,18,10,.8)");
      }
      // range finders (boards 10, 30 at 34–43 ft)
      for (const b of [10, 30]) line([34 * FT, (b - 0.5) * BOARD, 0.03], [43 * FT, (b - 0.5) * BOARD, 0.03], "rgba(25,18,10,.45)", 1.2);
      // distance ticks on the right edge
      ctx.font = "10px system-ui, sans-serif"; ctx.textAlign = "left";
      for (const ft of [15, 30, 45, 60]) {
        const p = proj([ft * FT, W + GUTTER + 2, 0]);
        if (p && p.x < w - 8) { ctx.fillStyle = "rgba(138,152,170,.85)"; ctx.fillText(`${ft}ft`, p.x + 3, p.y + 3); }
      }
    }
    function drawPins() {
      const order = PIN_SPOTS.map(p => ({ p, z: dot(sub([p[0], p[1], 0], cam.c), cam.f) })).sort((a, b) => b.z - a.z);
      for (const { p } of order) {
        const base = proj([p[0], p[1], 0]); if (!base) continue;
        const pts = PIN_PROFILE.map(([hh, rr]) => {
          const c = proj([p[0], p[1], hh]); return c ? { x: c.x, y: c.y, r: rr * c.s } : null;
        });
        if (pts.some(q => !q)) continue;
        ctx.beginPath();
        pts.forEach((q, i) => (i ? ctx.lineTo(q.x + q.r, q.y) : ctx.moveTo(q.x + q.r, q.y)));
        for (let i = pts.length - 1; i >= 0; i--) ctx.lineTo(pts[i].x - pts[i].r, pts[i].y);
        ctx.closePath();
        const g = ctx.createLinearGradient(base.x - 2.4 * base.s, 0, base.x + 2.4 * base.s, 0);
        g.addColorStop(0, "#c9ccd2"); g.addColorStop(0.45, "#ffffff"); g.addColorStop(1, "#9aa0a8");
        ctx.fillStyle = g; ctx.fill();
        const n1 = proj([p[0], p[1], 9.6]), n2 = proj([p[0], p[1], 10.4]);
        if (n1 && n2) { ctx.strokeStyle = "#d2232a"; ctx.lineWidth = Math.max(0.6, (n1.y - n2.y) * 0.5); for (const q of [n1, n2]) { ctx.beginPath(); ctx.moveTo(q.x - 0.95 * q.s, q.y); ctx.lineTo(q.x + 0.95 * q.s, q.y); ctx.stroke(); } }
      }
    }
    function staticCanvas() {
      const key = [view, size.w, size.h, size.dpr, data ? data.key : ""].join("|");
      if (view === "follow") return null;
      if (staticLayer && staticKey === key) return staticLayer;
      const off = document.createElement("canvas");
      off.width = canvas.width; off.height = canvas.height;
      const octx = off.getContext("2d");
      octx.setTransform(size.dpr, 0, 0, size.dpr, 0, 0);
      ctx = octx;
      try { drawScene(); drawPins(); } finally { ctx = mainCtx; }
      staticLayer = off; staticKey = key;
      return off;
    }

    // ------------------------------------------------------------ ball state at time t
    function stateAt(S, tt) {
      if (!S || !S.length) return null;
      if (tt <= S[0].t) return { i: 0, s: S[0], q: S[0].q };
      let lo = 0, hi = S.length - 1;
      if (tt >= S[hi].t) return { i: hi, s: S[hi], q: S[hi].q };
      while (hi - lo > 1) { const m = (lo + hi) >> 1; if (S[m].t <= tt) lo = m; else hi = m; }
      const a = S[lo], b = S[hi], k = (tt - a.t) / Math.max(1e-9, b.t - a.t);
      const s = { ...a, x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, board: a.board + (b.board - a.board) * k, speedMph: a.speedMph + (b.speedMph - a.speedMph) * k, rpm: a.rpm + (b.rpm - a.rpm) * k };
      return { i: lo, s, q: a.q && b.q ? nlerp(a.q, b.q, k) : null };
    }
    function phaseOf(x) {
      const f = data && data.fit;
      if (!f) { // no three-phase fit (gutter): breakpoint and roll start from the events
        const ev = data && data.events;
        if (ev && ev.rollStart != null && x >= ev.rollStart) return "roll";
        return ev && ev.breakpoint && x >= ev.breakpoint.x ? "hook" : "skid";
      }
      return x < f.firstTransition ? "skid" : x < f.secondTransition ? "hook" : "roll";
    }
    function drawTrace(S, upto, dashed) {
      const pts = [];
      for (let i = 0; i < S.length && S[i].t <= upto; i += 2) {
        const p = proj([S[i].x * FT, S[i].y, 0.05]);
        pts.push(p ? { ...p, ph: dashed ? "box" : phaseOf(S[i].x) } : null);
      }
      ctx.save(); ctx.lineCap = "round"; ctx.lineJoin = "round";
      if (dashed) ctx.setLineDash([6, 5]);
      const pass = (style, extra, alpha) => {
        for (let i = 1; i < pts.length; i++) {
          const a = pts[i - 1], b = pts[i];
          if (!a || !b) continue;
          ctx.strokeStyle = style || colors[b.ph]; ctx.globalAlpha = alpha;
          ctx.lineWidth = Math.max(1.2, (dashed ? 0.6 : 1.1) * b.s) + extra;
          ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
        }
      };
      if (!dashed) pass("rgba(8,10,14,.6)", 2.4, 1);
      pass(null, 0, dashed ? 0.55 : 0.95);
      ctx.restore();
    }
    function drawBall(st) {
      const R = data.radius, s = st.s;
      const C = [s.x * FT, s.y, R];
      const pc = proj(C); if (!pc) return;
      const rr = R * pc.s;
      // shadow
      const sh = proj([C[0], C[1] - 1, 0.05]);
      if (sh) { ctx.fillStyle = "rgba(0,0,0,.35)"; ctx.beginPath(); ctx.ellipse(sh.x, sh.y, rr * 1.05, rr * 0.35, 0, 0, 7); ctx.fill(); }
      const g = ctx.createRadialGradient(pc.x - rr * 0.35, pc.y - rr * 0.4, rr * 0.1, pc.x, pc.y, rr);
      g.addColorStop(0, "#b3a8ff"); g.addColorStop(0.55, colors.ball); g.addColorStop(1, "#1d1640");
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(pc.x, pc.y, rr, 0, 7); ctx.fill();
      if (!st.q) return;
      const Q = qToM(st.q);
      const toCam = nrm(sub(cam.c, C));
      const cap = (b, ang, fill, stroke) => {
        const wv = nrm(mv(Q, b));
        if (dot(wv, toCam) < -Math.sin(ang)) return;
        const t1 = nrm(cross(wv, Math.abs(wv[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0])), t2 = cross(wv, t1);
        const pts = [];
        for (let k = 0; k < 18; k++) {
          const th = k / 18 * 2 * Math.PI;
          const d = add(mul(wv, Math.cos(ang)), add(mul(t1, Math.sin(ang) * Math.cos(th)), mul(t2, Math.sin(ang) * Math.sin(th))));
          if (dot(d, toCam) < 0) continue;
          const p = proj(add(C, mul(d, R)));
          if (p) pts.push(p);
        }
        if (pts.length < 3) return;
        ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y))); ctx.closePath();
        if (fill) { ctx.fillStyle = fill; ctx.fill(); }
        if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 1; ctx.stroke(); }
      };
      for (const m of data.marks) cap(m.dir, m.ang, m.fill, m.stroke);
      // rim light
      ctx.strokeStyle = "rgba(255,255,255,.18)"; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(pc.x, pc.y, rr, 0, 7); ctx.stroke();
    }
    function hud(st) {
      const { w } = size;
      ctx.font = "600 12px system-ui, sans-serif"; ctx.textAlign = "left";
      const s = st.s, ph = phaseOf(s.x);
      const label = { skid: "スキッド", hook: "フック", roll: "ロール" }[ph];
      const txt = `${s.x.toFixed(1)} ft　${s.board.toFixed(1)} 枚　${(s.speedMph * 1.609344).toFixed(1)} km/h　${Math.round(s.rpm)} rpm`;
      ctx.fillStyle = "rgba(11,14,18,.72)"; ctx.fillRect(6, 6, Math.min(w - 12, ctx.measureText(txt).width + 70), 22);
      ctx.fillStyle = colors[ph]; ctx.fillText(label, 12, 21);
      ctx.fillStyle = "#e7edf4"; ctx.fillText(txt, 64, 21);
      const ev = data.events;
      if (ev && ev.breakpoint && s.x >= ev.breakpoint.x) {
        const bp = proj([ev.breakpoint.x * FT, yOfBoardRH(data.hand === "left" ? 39 - ev.breakpoint.board : ev.breakpoint.board), 0.1]);
        if (bp) { ctx.fillStyle = colors.hook; ctx.beginPath(); ctx.arc(bp.x, bp.y, 4, 0, 7); ctx.fill(); ctx.font = "600 11px system-ui, sans-serif"; ctx.fillText(`BP ${ev.breakpoint.x.toFixed(0)}ft・${ev.breakpoint.board.toFixed(1)}枚`, bp.x + 7, bp.y + 4); }
      }
      if (ev && ev.atPins && st.i >= data.S.length - 1) {
        ctx.font = "600 12px system-ui, sans-serif"; ctx.fillStyle = "#e7edf4";
        const t2 = `ピン到達 ${ev.atPins.board.toFixed(1)}枚・進入角 ${ev.atPins.entryAngle.toFixed(1)}°`;
        ctx.fillStyle = "rgba(11,14,18,.72)"; ctx.fillRect(6, 32, ctx.measureText(t2).width + 12, 22);
        ctx.fillStyle = "#e7edf4"; ctx.fillText(t2, 12, 47);
      }
      if (ev && ev.gutter && st.i >= data.S.length - 1) { ctx.fillStyle = "#ff7b72"; ctx.fillText(`ガター（${ev.gutter.x.toFixed(0)} ft）`, 12, 47); }
    }

    // ------------------------------------------------------------ frame
    function resize() {
      const r = canvas.getBoundingClientRect();
      const dpr = Math.max(1, Math.min(2, window.devicePixelRatio || 1));
      if (!r.width) return false;
      if (r.width !== size.w || r.height !== size.h || dpr !== size.dpr) {
        size = { w: r.width, h: r.height, dpr };
        canvas.width = Math.round(r.width * dpr); canvas.height = Math.round(r.height * dpr);
      }
      return true;
    }
    function draw() {
      if (!resize()) return;
      ctx.setTransform(size.dpr, 0, 0, size.dpr, 0, 0);
      const S = data && data.S;
      const st = S ? stateAt(S, t) : null;
      cam = camera(st ? [st.s.x * FT, st.s.y, 0] : null);
      const layer = staticCanvas();
      if (layer) { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(layer, 0, 0); ctx.setTransform(size.dpr, 0, 0, size.dpr, 0, 0); }
      else { drawScene(); drawPins(); }
      if (!S) return;
      if (data.box) drawTrace(data.box, Infinity, true);
      if (data.spat) { // aim point at the arrows
        const yb = data.hand === "left" ? 39 - data.spat.board : data.spat.board;
        const p = proj([data.spat.ft * FT, (yb - 0.5) * BOARD + BOARD / 2, 0.06]);
        if (p) { ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.ellipse(p.x, p.y, Math.max(3, 1.6 * p.s), Math.max(1.5, 0.7 * p.s), 0, 0, 7); ctx.stroke(); }
      }
      drawTrace(S, t, false);
      drawBall(st);
      hud(st);
    }
    function tick(now) {
      if (!playing) return;
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      t += dt * speed;
      const end = data && data.S.length ? data.S[data.S.length - 1].t : 0;
      if (t >= end) { t = end; playing = false; }
      draw(); listeners.forEach(f => f(t, end, playing));
      if (playing) raf = requestAnimationFrame(tick);
    }

    return {
      setData(d) {
        // d: { sim (drilled result), box (box result, optional), hand, radius, marks:[{dir, ang, fill, stroke}], oil: {length, at(ft, yIn)}, key }
        const S = d && d.sim ? d.sim.samples : null;
        data = S ? { ...d, S, box: d.box ? d.box.samples : null, events: d.sim.events, fit: d.sim.events && d.sim.events.fit } : null;
        staticLayer = null;
        const end = S && S.length ? S[S.length - 1].t : 0;
        if (t > end || !playing) t = playing ? t : end;
        draw(); listeners.forEach(f => f(t, end, playing));
      },
      play() {
        if (!data) return;
        const end = data.S[data.S.length - 1].t;
        if (t >= end - 1e-6) t = 0;
        playing = true; last = performance.now(); cancelAnimationFrame(raf); raf = requestAnimationFrame(tick);
      },
      pause() { playing = false; cancelAnimationFrame(raf); listeners.forEach(f => f(t, data ? data.S[data.S.length - 1].t : 0, false)); },
      toggle() { playing ? this.pause() : this.play(); },
      seek(tt) { t = Math.max(0, tt); draw(); },
      setView(v) { view = v; staticLayer = null; draw(); },
      setSpeed(s) { speed = s; },
      isPlaying: () => playing,
      duration: () => (data && data.S.length ? data.S[data.S.length - 1].t : 0),
      time: () => t,
      onTick(f) { listeners.add(f); return () => listeners.delete(f); },
      draw
    };
  }

  return { create, PIN_SPOTS, LANE: { FT, W, BOARD, GUTTER, LEN, DECK } };
});
