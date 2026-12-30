/*
 * Trajectory workspace of the lab app.
 * Inputs: the bowler (from the customer chosen in the drill workspace, or typed in), the ball (one of the customer's
 * arsenal balls with its drilled inertia from js/evaluate.js, the ball open in the drill model, or a standard ball),
 * the oil pattern (js/lane-app.js) and the lane state (carry-down). Physics: ball-motion.js on lane-sim.js.
 * Outputs are drawn: the line on the lane (laydown and target can be dragged), skid / hook / roll, the pocket,
 * the entry angle against the 4–6° band, the expected strike rate, and the strike rate of every laydown.
 */
(() => {
  "use strict";
  const BM = window.BallMotion, LA = window.LaneApp;
  const $ = (id) => document.getElementById(id);
  const fmt = (v, d = 1) => (Number.isFinite(v) ? v.toFixed(d) : "–");
  const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const NB = 39, NF = 60, BW_FT = BM.BW / BM.FT, BW_IN = BM.BW / BM.IN;
  const targetToAngle = (lay, tgt) => Math.atan(((tgt - lay) * BW_FT) / BM.ARROWS_FT) * 180 / Math.PI;
  const angleToTarget = (lay, a) => lay + Math.tan(a * Math.PI / 180) * BM.ARROWS_FT / BW_FT;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  const TYPES = {
    stroker: { ...BM.BOWLERS.stroker, note: "回転少なめ・直線的" },
    tweener: { ...BM.BOWLERS.tweener, note: "回転と球速のバランス型" },
    cranker: { ...BM.BOWLERS.cranker, note: "高回転で大きく曲げる" }
  };
  const SKILLS = [["0.2,0.2", "プロ", "±0.2°"], ["0.3,0.3", "上級", "±0.3°"], ["0.6,0.5", "中級", "±0.6°"], ["1,0.8", "初級", "±1.0°"]];
  const SURFS = [[0.24, "強い", "ダルのソリッド"], [0.2, "標準", "リアクティブ"], [0.16, "弱い", "ポリッシュ・ウレタン"], [0.1, "とても弱い", "プラスチック"]];
  // who bowled on this lane before (carry-down); "spare" = plastic ball at the 10 and 7 pins
  const OTHER_TYPES = [["stroker", "ストローカー"], ["tweener", "トゥイナー"], ["cranker", "クランカー"], ["spare", "スペア（プラスチック）"]];
  const OTHER_LAY = { stroker: 12, tweener: 18, cranker: 25 };       // usual laydown (boards from the bowler's gutter) to start the aim from
  const PRESETS = [
    ["fresh", "メンテ直後", { wear: 0, others: [] }],
    ["me", "自分だけ 30 投", { wear: 30, others: [] }],
    ["r3", "右投げ 3 人", { wear: 30, others: [{ hand: "right", type: "stroker", shots: 30 }, { hand: "right", type: "cranker", shots: 30 }] }],
    ["mix", "右 2 人＋左 1 人", { wear: 30, others: [{ hand: "right", type: "tweener", shots: 30 }, { hand: "left", type: "tweener", shots: 30 }] }],
    ["league", "4 人 × 3 ゲーム（スペア込み）", { wear: 30, others: [{ hand: "right", type: "stroker", shots: 30 }, { hand: "right", type: "cranker", shots: 30 }, { hand: "left", type: "tweener", shots: 30 }, { hand: "right", type: "spare", shots: 48 }] }]
  ];
  const OTHER_COLORS = ["#c79bff", "#73b7ff", "#ff86c8", "#ffe66d", "#9be15d", "#ffb86b"];
  const SURF_OF_COVER = { solid: 0.24, hybrid: 0.2, pearl: 0.2, urethane: 0.16, plastic: 0.1 };

  // ---------- state ----------
  const DEF = { hand: "right", type: "tweener", speed: 17, rpm: 350, rot: 45, tilt: 15, skill: "0.3,0.3", ball: "std", rg: 2.5, diff: 0.04, pinPap: 4.5, surf: 0.2, wear: 0, others: [], topMode: "oil", lay: 19, tgt: 16.4 };
  const S = { ...DEF };
  const run = { lines: null, shot: null, fan: [], exp: null, token: 0, simToken: 0, searching: false, grid: null, worn: 0, wornLine: null, calib: { sd: 1, su: 1 }, throws: [], cid: null, body: null, ballInfo: null, dirty: true, others: [], freshShot: null };
  const THROWS_KEY = "oilpattern3d.throws.v1", CALIB_KEY = "oilpattern3d.calib.v2";
  try { run.throws = JSON.parse(localStorage.getItem(THROWS_KEY) || "[]"); run.calib = JSON.parse(localStorage.getItem(CALIB_KEY) || "null") || run.calib; } catch (e) { /* private mode */ }
  const prefKey = () => `lab.bowler.${run.cid || "none"}`;
  function savePrefs() { try { localStorage.setItem(prefKey(), JSON.stringify(S)); } catch (e) { /* ignore */ } }
  function loadPrefs() {
    let p = null; try { p = JSON.parse(localStorage.getItem(prefKey()) || "null"); } catch (e) { /* ignore */ }
    Object.assign(S, DEF, p || {});
    S.others = (Array.isArray(S.others) ? S.others : []).map((o) => ({ ...o }));
    if (p && p.wear == null) S.wear = 0;
    const c = customer(); if (c && !p) S.hand = c.handedness === "left" ? "left" : "right";
  }

  // ---------- drill-workspace link ----------
  const PS = () => window.ProShop;
  function customer() { const ps = PS(); return ps && ps.ui.customerId ? ps.store.customer(ps.ui.customerId) : null; }
  function arsenal() {
    const ps = PS(), c = customer(); if (!ps || !c) return [];
    return ps.store.db.arsenal.filter((a) => a.customerId === c.id && a.status !== "retired");
  }
  const ballName = (b) => (b ? `${b.brand ? b.brand + " " : ""}${b.name || "（名称未設定）"}` : "（ボール未設定）");
  function drilledFrom(model) {
    const d = model.drill;
    return { body: { radiusIn: model.R, massOz: d.massAfter, inertia: d.inertia, cgOffsetIn: d.cgOffset, pap: model.layout.pap, gc: model.layout.gripCenter },
      rg: d.after.low, diff: d.after.diff, pinPap: model.st.pinPap, layout: `${Math.round(model.st.drill)}° × ${window.DrillLayout.formatInches(model.st.pinPap)} × ${Math.round(model.st.val)}°`,
      hand: model.st.handedness, weight: model.st.weightLb, removed: d.removed };
  }
  /** The ball the shot uses: { body | rg/diff/pinPap, info } */
  function resolveBall() {
    run.body = null; run.ballInfo = null;
    const ps = PS();
    if (S.ball.startsWith("item:") && ps) {
      const it = ps.store.item(S.ball.slice(5));
      if (it) {
        try {
          const ctx = ps.store.itemContext(it), b = ctx.ball;
          const st = { ...window.DesignerAPI.getState(), ...window.ProStore.toDesignerState(ctx) };
          const dr = drilledFrom(window.Evaluate.core(st));
          run.body = dr.body;
          run.ballInfo = { name: ballName(b), status: window.ProStore.ITEM_STATUS[it.status] || "", cover: b && b.coverType, ...dr };
        } catch (e) { console.error(e); }
      }
    } else if (S.ball === "model" && window.DesignerAPI && window.DesignerAPI.getModel()) {
      try { const dr = drilledFrom(window.DesignerAPI.getModel()); run.body = dr.body; run.ballInfo = { name: "モデル画面で表示中のボール", status: "", ...dr }; } catch (e) { console.error(e); }
    }
    if (!run.body && S.ball !== "std") S.ball = "std";
  }
  function ballForShot() { return run.body ? { body: run.body } : { rg: S.rg, diff: S.diff, pinPap: S.pinPap }; }
  function handNow() { return run.ballInfo && run.ballInfo.hand ? run.ballInfo.hand : S.hand; }

  // ---------- model inputs ----------
  const bowler = () => ({ speed: S.speed, rpm: S.rpm, rotation: S.rot, tilt: S.tilt, left: handNow() === "left", ball: ballForShot() });
  const frictionOf = (sd, su) => ({ muDry: S.surf * sd, muLub: BM.FRICTION.muLub, u0: BM.FRICTION.u0 * su });
  const friction = () => frictionOf(run.calib.sd, run.calib.su);
  const err = () => { const [a, v] = S.skill.split(",").map(Number); return { angle: a, speed: v }; };
  const lane = () => run.grid || LA.state.grid;

  // ---------- rendering of the input panel ----------
  const pressed = (el, on) => el.setAttribute("aria-pressed", String(!!on));
  function renderWho() {
    const c = customer(), ps = PS();
    $("bWho").innerHTML = c
      ? `<b>${esc(window.ProStore.displayName(c) || "（氏名未入力）")} 様</b><span>${c.handedness === "left" ? "左投げ" : "右投げ"}</span>`
      : `<b>お客様を選んでいません</b><span>このまま値を入れて試せます。お客様を選ぶと、そのお客様のボールで計算します。</span>`;
  }
  function renderInputs() {
    renderWho();
    document.querySelectorAll("#bHandSeg [data-hand]").forEach((b) => { pressed(b, b.dataset.hand === handNow()); b.disabled = !!(run.ballInfo && run.ballInfo.hand); });
    $("bHandNote").textContent = run.ballInfo && run.ballInfo.hand ? `このボールは${run.ballInfo.hand === "left" ? "左" : "右"}投げ用にドリルされています。` : "";
    document.querySelectorAll("#bTypes [data-type]").forEach((b) => pressed(b, b.dataset.type === S.type));
    for (const [id, k, d] of [["bSpeed", "speed", 1], ["bRpm", "rpm", 0], ["bRot", "rot", 0], ["bTilt", "tilt", 0], ["bRg", "rg", 3], ["bDiff", "diff", 3], ["bPinPap", "pinPap", 2]]) {
      if (document.activeElement !== $(id)) $(id).value = S[k];
      $(id + "O").textContent = fmt(S[k], d);
    }
    drawSrMap(); drawAxisFig();
    $("bSkills").innerHTML = SKILLS.map(([v, l, s]) => `<button type="button" class="chip" data-skill="${v}" aria-pressed="${S.skill === v}">${l}<small>${s}</small></button>`).join("");
    $("bSurfs").innerHTML = SURFS.map(([v, l, s]) => `<button type="button" class="chip" data-surf="${v}" aria-pressed="${Math.abs(S.surf - v) < 1e-9}">${l}<small>${s}</small></button>`).join("");
    renderBowlers();
    // ball source
    const items = arsenal(), ps = PS();
    const opts = [["std", "RG・ディファレンシャルを入力"]];
    if (window.DesignerAPI && window.DesignerAPI.getModel()) opts.push(["model", "モデル画面で表示中のボール（ドリル後）"]);
    for (const it of items) { const b = ps.store.resolveBall(it); opts.push([`item:${it.id}`, `${ballName(b)}（${window.ProStore.ITEM_STATUS[it.status] || ""}・ドリル後）`]); }
    $("bBall").innerHTML = opts.map(([v, l]) => `<option value="${esc(v)}">${esc(l)}</option>`).join("");
    $("bBall").value = S.ball;
    const bi = run.ballInfo;
    $("bManual").hidden = !!bi;
    $("bBallCard").hidden = !bi;
    if (bi) {
      $("bBallCard").innerHTML = `<b>${esc(bi.name)}</b>${bi.status ? `<small>${esc(bi.status)}</small>` : ""}
        <dl><dt>レイアウト</dt><dd>${esc(bi.layout)}</dd><dt>RG（ドリル後）</dt><dd>${fmt(bi.rg, 3)}</dd><dt>ディファレンシャル</dt><dd>${fmt(bi.diff, 3)}</dd><dt>穴で減った重さ</dt><dd>${fmt(bi.removed, 2)} oz</dd></dl>`;
    }
    drawScale("bRgS", S.rg, 2.46, 2.70, "早く転がり出す", "長く滑る");
    drawScale("bDiffS", S.diff, 0, 0.06, "フレア小・曲がり小", "フレア大・曲がり大");
    drawScale("bPinPapS", S.pinPap, 1, 6.75, "PIN が PAP に近い", "遠い");
    renderPatternMini();
  }
  function drawScale(id, v, lo, hi, l, r) {
    const t = clamp((v - lo) / (hi - lo), 0, 1);
    $(id).innerHTML = `<span>${l}</span><i style="--t:${(t * 100).toFixed(1)}%"></i><span>${r}</span>`;
  }
  function renderPatternMini() {
    const p = LA.current(); if (!p) return;
    $("bPatName").textContent = p.name;
    $("bPatMeta").textContent = `${p.distance} ft`;
    LA.drawThumb($("bPatThumb"), lane(), p.distance);
  }
  // speed × rev-rate map: the three styles as bands, the bowler as a dot you can drag
  const SR = { r0: 150, r1: 600, s0: 13, s1: 22 };
  function drawSrMap() {
    const svg = $("srMap"), W = svg.clientWidth || 300, H = svg.clientHeight || 150, m = { l: 34, r: 8, t: 8, b: 24 };
    const sx = (r) => m.l + (r - SR.r0) / (SR.r1 - SR.r0) * (W - m.l - m.r), sy = (s) => H - m.b - (s - SR.s0) / (SR.s1 - SR.s0) * (H - m.t - m.b);
    const band = (a, b, col, label) => `<rect x="${sx(a)}" y="${m.t}" width="${sx(b) - sx(a)}" height="${H - m.t - m.b}" fill="${col}"/><text x="${(sx(a) + sx(b)) / 2}" y="${m.t + 14}" text-anchor="middle" class="bandl">${label}</text>`;
    const pts = Object.entries(TYPES).map(([k, t]) => `<circle cx="${sx(t.rpm)}" cy="${sy(t.speed)}" r="4" fill="none" stroke="#9ca8b6"/>`).join("");
    svg.innerHTML = band(150, 300, "rgba(115,183,255,.10)", "ストローカー") + band(300, 400, "rgba(95,211,173,.10)", "トゥイナー") + band(400, 600, "rgba(255,179,71,.10)", "クランカー")
      + [200, 300, 400, 500].map((r) => `<text x="${sx(r)}" y="${H - 8}" text-anchor="middle">${r}</text>`).join("")
      + [14, 17, 20].map((s) => `<text x="${m.l - 6}" y="${sy(s) + 4}" text-anchor="end">${s}</text><line x1="${m.l}" x2="${W - m.r}" y1="${sy(s)}" y2="${sy(s)}" stroke="#303846"/>`).join("")
      + `<text x="${W - m.r}" y="${H - 8}" text-anchor="end">rpm</text><text x="4" y="${m.t + 4}" dominant-baseline="hanging">mph</text>` + pts
      + `<circle cx="${sx(clamp(S.rpm, SR.r0, SR.r1))}" cy="${sy(clamp(S.speed, SR.s0, SR.s1))}" r="8" fill="#5fd3ad" stroke="#0f1217" stroke-width="2" style="cursor:grab"/>`;
    svg.dataset.geom = JSON.stringify({ W, H, m });
  }
  // axis rotation (seen from above) and tilt (seen from behind): a ball with its axis drawn
  function drawAxisFig() {
    const svg = $("axisFig"), W = svg.clientWidth || 300, H = 120, r = 38, s = handNow() === "left" ? -1 : 1;
    const ball = (cx, cy, ang, label, sub) => {
      const dx = Math.cos(ang) * (r + 12), dy = Math.sin(ang) * (r + 12);
      return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="#22364a" stroke="#4d6f8f"/><line x1="${cx - dx}" y1="${cy - dy}" x2="${cx + dx}" y2="${cy + dy}" stroke="#ffd166" stroke-width="2.5"/>`
        + `<text x="${cx}" y="${H - 4}" text-anchor="middle">${label}</text><text x="${cx}" y="12" text-anchor="middle" class="dim">${sub}</text>`;
    };
    // from above: 0° = axis across the lane (pure forward roll), 90° = axis along the lane (spinner)
    const rot = S.rot * Math.PI / 180, tilt = S.tilt * Math.PI / 180;
    const c1 = W * 0.27, c2 = W * 0.73;
    svg.innerHTML = ball(c1, 62, s > 0 ? Math.PI - rot : rot, `ローテーション ${fmt(S.rot, 0)}°`, "上から（上がピン側）")
      + ball(c2, 62, s > 0 ? Math.PI - tilt : tilt, `ティルト ${fmt(S.tilt, 0)}°`, "後ろから")
      + `<line x1="${c2 - r - 14}" x2="${c2 + r + 14}" y1="${62 + r}" y2="${62 + r}" stroke="#6b7889"/>`;
  }

  // ---------- simulation ----------
  const tick = () => new Promise((r) => setTimeout(r, 0));
  /**
   * Heavy work runs in Web Workers (js/sim-worker.js, same physics files), up to 4 at once, so the page keeps
   * answering taps. Where workers cannot start (file:// in some browsers, a strict sandbox) the same calls run here,
   * one at a time between paints, as before.
   */
  const POOL = (() => {
    const N = Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 2) - 1));
    let ws = null, broken = typeof Worker === "undefined", seq = 0;
    const pend = new Map();
    const fail = () => { broken = true; if (ws) ws.forEach((w) => w.terminate()); ws = null; for (const [, p] of pend) p.reject(new Error("worker")); pend.clear(); };
    const make = () => {
      const w = new Worker("js/sim-worker.js"); w.jobs = 0;
      w.onmessage = (e) => {
        const m = e.data, p = pend.get(m.id); if (!p) return;
        if (m.progress) { if (p.onProgress) p.onProgress(m.progress); return; }
        pend.delete(m.id); w.jobs--;
        if (m.ok) p.resolve(m.value); else p.reject(new Error(m.error));
      };
      w.onerror = (e) => { e.preventDefault(); fail(); };
      return w;
    };
    return {
      get ok() { return !broken; },
      call(fn, args, onProgress) {
        if (broken) return Promise.reject(new Error("worker"));
        try { if (!ws) ws = Array.from({ length: N }, make); } catch (e) { fail(); return Promise.reject(e); }
        const w = ws.reduce((a, b) => (b.jobs < a.jobs ? b : a)), id = ++seq;
        w.jobs++;
        return new Promise((resolve, reject) => { pend.set(id, { resolve, reject, onProgress }); w.postMessage({ id, fn, args }); });
      },
      /** Drop queued work that nobody waits for any more (a new search started). */
      reset() { if (!ws) return; ws.forEach((w) => w.terminate()); ws = null; for (const [, p] of pend) p.reject(new Error("cancelled")); pend.clear(); }
    };
  })();
  const LOCAL = {
    bestLines: (grid, b, opt) => BM.bestLines(grid, b, opt),
    aimAt: (grid, shot, opt) => BM.aimAt(grid, shot, opt),
    simulate: (grid, shot, opt) => BM.simulate(grid, shot, opt),
    shotSet: (grid, shot, opt, e, fresh) => ({
      fan: [-2, -1, 1, 2].map((k) => BM.simulate(grid, { ...shot, angle: shot.angle + k * e.angle }, opt)),
      exp: BM.expectedStrike(grid, shot, e, { friction: opt.friction }),
      freshShot: fresh ? BM.simulate(fresh, shot, opt) : null
    })
  };
  /** One job: in a worker when possible, else here after a paint. Rejects with "cancelled" when a new search dropped it. */
  async function calc(fn, args, onProgress) {
    if (POOL.ok) {
      try { return await POOL.call(fn, args, onProgress); } catch (e) { if (e.message === "cancelled") throw e; if (POOL.ok) throw e; }
    }
    if (fn === "wearAll") {
      const [grid, list, order, opt, seed] = args, g = grid.map((r) => Float64Array.from(r)), rng = BM.makeRng(seed);
      for (let n = 0; n < order.length; n++) { if (n % 3 === 0) { if (onProgress) onProgress([n, order.length]); await tick(); } BM.wearShot(g, list[order[n]].shot, opt, rng); }
      return g;
    }
    await tick();
    return LOCAL[fn](...args);
  }
  const LAYDOWNS = Array.from({ length: 18 }, (_, i) => 3 + 2 * i);
  async function linesOn(grid, b, opt, my, label) {
    let done = 0;
    const show = () => { if (my === run.token) $("bBusy").textContent = `${label}（${done} / ${LAYDOWNS.length}）`; };
    show();
    let parts;
    try { parts = await Promise.all(LAYDOWNS.map((L) => calc("bestLines", [grid, b, { ...opt, laydowns: [L] }]).then((r) => { done++; show(); return r; }))); }
    catch (e) { if (my !== run.token || e.message === "cancelled") return null; throw e; }
    if (my !== run.token) return null;
    const rows = parts.flatMap((x) => x.rows);
    const best = rows.reduce((m, r) => (r.p > m.p ? r : m), { p: 0 });
    return { rows, best, width: rows.filter((r) => best.p > 0 && r.p >= 0.8 * best.p).length };
  }
  async function searchLines() {
    if (!LA.state.grid) return;
    if (run.searching) POOL.reset();                                    // the previous search's queued work is no longer wanted
    run.searching = true;
    const my = ++run.token, b = bowler(), opt = { friction: friction(), err: err(), angleMax: 6 };
    run.grid = null; run.worn = 0; run.lines = null; drawLineBars();
    $("bSearch").disabled = true;
    let L = await linesOn(LA.state.grid, b, opt, my, "メンテ直後のレーンでラインを探しています");
    if (!L) return;
    run.others = [];
    if (shotsTotal() > 0) {
      const g = await wearSession(L, b, opt, my);
      if (!g) return;
      run.grid = g; run.worn = shotsTotal();
      renderPatternMini();
      L = await linesOn(run.grid, b, opt, my, `${run.worn} 投後のレーンでラインを探しています`);
      if (!L) return;
    }
    run.lines = L; run.searching = false;
    $("bBusy").textContent = ""; $("bSearch").disabled = false;
    if (run.keepLine) run.keepLine = false;
    else if (L.best.angle != null) { S.lay = L.best.laydown; S.tgt = +angleToTarget(L.best.laydown, L.best.angle).toFixed(1); savePrefs(); }
    simulate(true);
  }
  const shotsTotal = () => (S.wear || 0) + (S.others || []).reduce((a, o) => a + (o.shots || 0), 0);
  /** Everyone's line on the fresh lane, then the shots in turn; returns the worn grid (null if cancelled). */
  async function wearSession(L, b, opt, my) {
    const fresh = LA.state.grid, list = [], drawn = [];
    $("bBusy").textContent = "ほかのボウラーのラインを計算しています"; await tick();
    if (S.wear > 0 && L.best.angle != null) list.push({ shot: { ...b, laydown: L.best.laydown, angle: L.best.angle, friction: opt.friction, err: opt.err }, shots: S.wear });
    for (const [i, o] of (S.others || []).entries()) {
      if (!(o.shots > 0)) continue;
      const left = o.hand === "left", color = OTHER_COLORS[i % OTHER_COLORS.length];
      if (o.type === "spare") {
        for (const x of BM.spareShots(left, o.shots)) { list.push(x); drawn.push({ left, color, path: BM.simulate(fresh, x.shot, { path: true, friction: { ...x.shot.friction } }).path, label: "スペア" }); }
        continue;
      }
      const t = TYPES[o.type] || TYPES.tweener, fr = frictionOf(run.calib.sd, run.calib.su);
      const ob = { speed: t.speed, rpm: t.rpm, rotation: t.rotation, tilt: t.tilt, left, ball: { rg: 2.5, diff: 0.04, pinPap: 4.5 } };
      let aim = null, lay = OTHER_LAY[o.type] || 18;
      try { for (const d of [0, 4, -4, 8, -8]) { aim = await calc("aimAt", [fresh, { ...ob, laydown: lay + d }, { friction: fr, angleMax: 6 }]); if (my !== run.token) return null; if (aim) { lay += d; break; } } }
      catch (e) { if (my !== run.token || e.message === "cancelled") return null; throw e; }
      if (!aim) continue;
      const shot = { ...ob, laydown: lay, angle: aim.a, friction: fr };
      list.push({ shot, shots: o.shots });
      drawn.push({ left, color, path: BM.simulate(fresh, shot, { path: true, friction: fr }).path, label: `${left ? "左" : "右"}・${(OTHER_TYPES.find((x) => x[0] === o.type) || [])[1] || ""}` });
    }
    run.others = drawn;
    const order = BM.wearOrder(list);
    let g;
    try { g = await calc("wearAll", [fresh, list, order, { err: opt.err }, 20240611], ([n, all]) => { if (my === run.token) $("bBusy").textContent = `キャリーダウンを計算しています（${n} / ${all} 投）`; }); }
    catch (e) { if (my !== run.token || e.message === "cancelled") return null; throw e; }
    return my === run.token ? g : null;
  }
  function simulate(full) {
    if (!LA.state.grid) return;
    const angle = targetToAngle(S.lay, S.tgt), opt = { friction: friction(), path: true }, e = err(), shot = { ...bowler(), laydown: S.lay, angle }, g = lane();
    run.shot = BM.simulate(g, shot, opt);                                // one shot: quick enough to follow a drag
    if (!full) { renderOutputs(false); return; }
    // the spread and the expected strike rate take longer: shown as "updating" until they arrive
    const my = ++run.simToken;
    $("kStrike").classList.add("updating"); renderOutputs(false);
    calc("shotSet", [g, shot, opt, e, run.grid ? LA.state.grid : null]).then((x) => {
      if (my !== run.simToken) return;
      run.fan = x.fan; run.exp = x.exp; run.freshShot = x.freshShot;
      saveLast();
      $("kStrike").classList.remove("updating"); renderOutputs(true);
    }).catch(() => { if (my === run.simToken) $("kStrike").classList.remove("updating"); });
  }
  let simTimer = 0;
  const simulateSoon = () => { clearTimeout(simTimer); simTimer = setTimeout(() => simulate(true), 120); };
  let searchTimer = 0;
  const researchSoon = () => { savePrefs(); clearTimeout(searchTimer); searchTimer = setTimeout(searchLines, 350); };

  // ---------- outputs ----------
  function phases(r) {
    const P = r.path || [];
    const maxA = Math.max(1e-6, ...P.map((q) => q.acc || 0));
    // the hook starts where the side force stays above a quarter of its peak for the next 3 ft
    // (a short grip on a dry spot in the heads is not the hook)
    const thr = 0.25 * maxA, ok = P.map((q) => (q.acc || 0) > thr);
    const hi = P.findIndex((q, i) => { if (!ok[i]) return false; for (let j = i; j < P.length && P[j].ft < q.ft + 3; j++) if (!ok[j]) return false; return true; });
    const hookFt = hi >= 0 ? P[hi].ft : null, rollFt = r.rollFt != null ? r.rollFt : null;
    const end = P.length ? P[P.length - 1].ft : 60;
    return { hookFt, rollFt, end };
  }
  function renderOutputs(full) {
    const r = run.shot; if (!r) return;
    $("kpis").classList.remove("waiting");
    const left = handNow() === "left";
    // strike ring
    const p = r.gutter ? 0 : (full || run.exp != null ? run.exp : r.strike), R = 40, C = 2 * Math.PI * R;
    const col = p >= 0.6 ? "#5fd3ad" : p >= 0.4 ? "#ffd166" : "#ff7a6b";
    $("kStrike").innerHTML = `<svg viewBox="0 0 110 110" aria-hidden="true"><circle cx="55" cy="55" r="${R}" fill="none" stroke="#2a323d" stroke-width="12"/>`
      + `<circle cx="55" cy="55" r="${R}" fill="none" stroke="${col}" stroke-width="12" stroke-linecap="round" stroke-dasharray="${(C * p).toFixed(1)} ${C.toFixed(1)}" transform="rotate(-90 55 55)"/>`
      + `<text x="55" y="62" text-anchor="middle" class="big">${r.gutter ? "–" : fmt(p * 100, 0) + "%"}</text></svg>`
      + `<div><b>期待ストライク率</b><span>${r.gutter ? "ガター" : `ばらつき込み<br>なしなら ${fmt(r.strike * 100, 0)}%`}</span></div>`;
    drawPocket(r, left);
    drawEntryGauge(r);
    const ph = phases(r);
    const fact = (v, l) => `<div class="fact"><b>${v}</b><span>${l}</span></div>`;
    $("kFacts").innerHTML = fact(`${fmt(r.breakpoint.board, 1)} 枚目`, `ブレイクポイント（${fmt(r.breakpoint.ft, 0)} ft）`)
      + fact(r.gutter || r.hookBoards == null ? "–" : `${fmt(r.hookBoards, 1)} 枚`, "フック量（戻る枚数）")
      + fact(r.speedAtPins ? `${fmt(r.speedAtPins, 1)} mph` : "–", "ピン到達時の球速")
      + fact(run.lines ? `${fmt(run.lines.best.p * 100, 0)}%` : "…", `最適ライン（リリース ${run.lines ? run.lines.best.laydown : "–"}）`);
    $("phaseBar").innerHTML = phaseBar(ph);
    drawBallTop(ph); drawMu();
    drawLineBars();
    drawLane3DLazy();
    $("bLay").value = S.lay; $("bTarget").value = S.tgt;
    renderStrip();
  }
  function phaseBar(ph) {
    const end = Math.max(1, ph.end), seg = (a, b, cls, label, mean) => (b > a ? `<div class="ph ${cls}${(b - a) / end < 0.12 ? "" : " lab"}" style="flex:${(b - a).toFixed(2)}" title="${label}（${mean}）${fmt(a, 0)}–${fmt(b, 0)} ft">${(b - a) / end < 0.12 ? "" : `<b>${label}</b><span>${mean} ${cls === "roll" ? `${fmt(a, 0)} ft〜` : `${fmt(a, 0)}–${fmt(b, 0)} ft`}</span>`}</div>` : "");
    const h = ph.hookFt != null ? Math.min(ph.hookFt, end) : end, ro = ph.rollFt != null ? Math.min(ph.rollFt, end) : end;
    return seg(0, h, "skid", "スキッド", "滑る") + seg(h, ro, "hook", "フック", "曲がる") + seg(ro, end, "roll", "ロール", "転がる");
  }
  function drawPocket(r, left) {
    const svg = $("kPocket"), W = 150, H = 150, s = 3.6;                   // px per inch
    const cx = W / 2, cy = 64, flip = left ? -1 : 1;
    const pin = (x, y, lab) => `<circle cx="${cx + x * s}" cy="${cy - y * s}" r="${2.4 * s}" fill="#f4f6f8" stroke="#ff4d5e" stroke-width="1.5"/><text x="${cx + x * s}" y="${cy - y * s + 4}" text-anchor="middle" class="pin">${lab}</text>`;
    const pocket = `<rect x="${Math.min(cx + flip * 1.5 * s, cx + flip * 3.5 * s)}" y="${cy - 3}" width="${2 * s}" height="${H - cy}" fill="rgba(95,211,173,.16)"/>`;
    let ball = "";
    if (!r.gutter && r.reached) {
      const off = clamp(r.offsetIn, -12, 14), a = (r.entryAngle || 0) * Math.PI / 180;
      // the ball just as it touches the pins: centre one ball radius + one pin radius back along its path
      const back = (4.3 + 2.4) * s, bx = cx + flip * (off * s + Math.sin(a) * back), by = cy + Math.cos(a) * back;
      const tx = bx + flip * Math.sin(a) * 60, ty = by + Math.cos(a) * 60;
      const ok = r.strike >= 0.6 ? "#5fd3ad" : r.strike >= 0.3 ? "#ffd166" : "#ff7a6b";
      ball = `<line x1="${tx}" y1="${ty}" x2="${bx}" y2="${by}" stroke="${ok}" stroke-width="2" stroke-dasharray="4 3"/><circle cx="${bx}" cy="${by}" r="${4.3 * s}" fill="${ok}" fill-opacity=".35" stroke="${ok}" stroke-width="2"/>`;
    }
    svg.innerHTML = `<rect width="${W}" height="${H}" fill="#1d232c" rx="8"/>${pocket}` + pin(0, 0, 1) + pin(-6, 10.4, 2) + pin(6, 10.4, 3) + ball
      + `<text x="${left ? W - 8 : 8}" y="${H - 6}" text-anchor="${left ? "end" : "start"}" class="dim">ポケット ${left ? "←" : "→"}</text>`;
    $("kPocketT").innerHTML = r.gutter ? "ガター" : r.offsetIn >= 0 ? `ヘッドピンから <b>${fmt(r.offsetIn, 1)} in</b><br>目安 2〜3 in` : `ヘッドピンを <b>${fmt(-r.offsetIn, 1)} in</b> 越える<br>ブルックリン`;
  }
  function drawEntryGauge(r) {
    const svg = $("kEntry"), cx = 75, cy = 74, R = 50, v = r.gutter ? 0 : clamp(r.entryAngle || 0, 0, 8);
    const pt = (deg, rr) => { const t = Math.PI - deg / 8 * Math.PI; return [cx + Math.cos(t) * rr, cy - Math.sin(t) * rr]; };
    const arc = (a, b, col, w) => { const [x0, y0] = pt(a, R), [x1, y1] = pt(b, R); return `<path d="M${x0},${y0} A${R},${R} 0 0 1 ${x1},${y1}" fill="none" stroke="${col}" stroke-width="${w}"/>`; };
    const [nx, ny] = pt(v, R - 8);
    svg.innerHTML = arc(0, 8, "#2a323d", 12) + arc(4, 6, "#5fd3ad", 12)
      + [0, 2, 4, 6, 8].map((d) => { const [x, y] = pt(d, R + 14); return `<text x="${x}" y="${y + 4}" text-anchor="${d === 0 ? "start" : d === 8 ? "end" : "middle"}" class="dim">${d}°</text>`; }).join("")
      + `<line x1="${cx}" y1="${cy}" x2="${nx}" y2="${ny}" stroke="#fff" stroke-width="3" stroke-linecap="round"/><circle cx="${cx}" cy="${cy}" r="5" fill="#fff"/>`
      + `<text x="${cx}" y="${cy + 22}" text-anchor="middle" class="big">${r.gutter ? "–" : fmt(r.entryAngle, 1) + "°"}</text>`;
  }
  // top view: foul line on the left, pins on the right; the laydown and the target are handles you can drag
  function geomTop() {
    const svg = $("ballTop"), W = svg.clientWidth || 700, H = svg.clientHeight || 280, m = { l: 40, r: 14, t: 30, b: 24 };
    const sx = (ft) => m.l + (ft / 60) * (W - m.l - m.r), sy = (bd) => m.t + ((bd - 0.5) / NB) * (H - m.t - m.b);
    const inv = (y) => (y - m.t) / (H - m.t - m.b) * NB + 0.5;
    return { svg, W, H, m, sx, sy, inv };
  }
  function drawBallTop(ph) {
    const { svg, W, H, m, sx, sy } = geomTop(), narrow = W < 560;
    const left = handNow() === "left", g = lane(), g0 = LA.state.grid, p = LA.current(), cells = [];
    const diff = S.topMode === "diff" && run.grid;
    for (let n = 1; n <= NB; n++) {
      const b = left ? n : NB + 1 - n;
      for (let f = 0; f < NF; f++) {
        let col;
        if (diff) { const d = g[b - 1][f] - g0[b - 1][f]; if (Math.abs(d) < 0.3) continue; col = diffColor(d); }
        else { const u = g[b - 1][f]; if (u < 0.2) continue; col = LA.unitColor(u); }
        cells.push(`<rect x="${sx(f).toFixed(1)}" y="${sy(n - 0.5).toFixed(1)}" width="${(sx(1) - sx(0) + 0.6).toFixed(1)}" height="${(sy(1.5) - sy(0.5) + 0.6).toFixed(1)}" fill="${col}"/>`);
      }
    }
    // the others' lines (as drawn on the fresh lane), in the bowler's own board numbering of this view
    const others = (run.grid ? run.others : []).map((o) => o.path ? `<polyline points="${o.path.map((x) => `${sx(x.ft).toFixed(1)},${sy(o.left === left ? x.board : NB + 1 - x.board).toFixed(1)}`).join(" ")}" fill="none" stroke="${o.color}" stroke-opacity=".8" stroke-width="1.6"/>` : "").join("");
    const legend = diff ? `<g class="dlegend">${[-40, -20, -5, 5, 20].map((d, i) => `<rect x="${W - m.r - 250 + i * 36}" y="4" width="34" height="10" fill="${diffColor(d)}"/><text x="${W - m.r - 250 + i * 36 + 17}" y="26" text-anchor="middle">${d > 0 ? "+" : ""}${d}</text>`).join("")}<text x="${W - m.r - 256}" y="13" text-anchor="end">units</text></g>` : "";
    const r = run.shot, P = r && r.path ? r.path : [];
    const seg = (a, b, col) => { const q = P.filter((x) => x.ft >= a - 0.3 && x.ft <= b + 0.3); return q.length > 1 ? `<polyline points="${q.map((x) => `${sx(x.ft).toFixed(1)},${sy(x.board).toFixed(1)}`).join(" ")}" fill="none" stroke="${col}" stroke-width="3" stroke-linecap="round"/>` : ""; };
    const fan = run.fan.map((f) => (f.path ? `<polyline points="${f.path.map((x) => `${sx(x.ft).toFixed(1)},${sy(x.board).toFixed(1)}`).join(" ")}" fill="none" stroke="rgba(255,255,255,.4)" stroke-width="1" stroke-dasharray="2 3"/>` : "")).join("");
    const h = ph.hookFt ?? 60, ro = ph.rollFt ?? 60;
    const arrows = [5, 10, 15, 20, 25, 30, 35].map((b) => `<path d="M${sx(15) - 5},${sy(b) - 3.5}L${sx(15) + 5},${sy(b)}L${sx(15) - 5},${sy(b) + 3.5}Z" fill="#6b5236"/>`).join("");
    const xt = [0, 10, 20, 30, 40, 50, 60].map((f) => `<text x="${sx(f)}" y="${H - 6}" text-anchor="${f === 60 ? "end" : f === 0 ? "start" : "middle"}">${f} ft</text>`).join("");
    const yt = [1, 5, 10, 15, 20, 25, 30, 35, 39].map((b) => `<text x="${m.l - 6}" y="${sy(b) + 4}" text-anchor="end">${b}</text>`).join("");
    const aimEnd = 22, aimB = S.lay + (S.tgt - S.lay) * aimEnd / 15;
    const handle = (x, y, shape, label, id) => { const v = id === "lay" ? S.lay : S.tgt, name = id === "lay" ? "リリース" : "スパット";
      return `<g class="handle" data-h="${id}" tabindex="0" role="slider" aria-orientation="vertical" aria-label="${name}（上下の矢印キーで 0.5 枚ずつ）" aria-valuemin="1" aria-valuemax="39" aria-valuenow="${fmt(v, 1)}" aria-valuetext="${fmt(v, 1)} 枚目">`
      + `<circle class="hit" cx="${x}" cy="${y}" r="22" fill="transparent" stroke="none"/>`   // 44 px touch area around the 20 px mark
      + (shape === "c" ? `<circle cx="${x}" cy="${y}" r="10"/>` : `<path d="M${x},${y - 11}L${x + 11},${y}L${x},${y + 11}L${x - 11},${y}Z"/>`)
      + `<text x="${x + (shape === "c" ? 12 : 15)}" y="${shape === "c" && y + 26 < H - m.b - 4 ? y + 26 : y - 14}" aria-hidden="true">${label}</text></g>`; };   // release label below, spot label above: the two never collide
    svg.innerHTML = `<rect x="${m.l}" y="${m.t}" width="${W - m.l - m.r}" height="${H - m.t - m.b}" fill="#b9a47c" opacity=".35"/>` + cells.join("") + arrows
      + (p ? `<line x1="${sx(p.distance)}" x2="${sx(p.distance)}" y1="${m.t}" y2="${H - m.b}" stroke="#ff4d5e" stroke-dasharray="4 3"/><text x="${sx(p.distance) - 4}" y="${H - m.b - 6}" text-anchor="end" class="warnT">パターン長 ${p.distance} ft</text>` : "")
      + `<circle cx="${sx(60)}" cy="${sy(20)}" r="4" fill="#fff"/>` + (narrow ? "" : `<text x="${sx(60) - 6}" y="${sy(20) + 18}" text-anchor="end">ヘッドピン</text>`)
      + `<line x1="${sx(0)}" y1="${sy(S.lay)}" x2="${sx(aimEnd)}" y2="${sy(aimB)}" stroke="#fff" stroke-opacity=".55" stroke-dasharray="6 4"/>`
      + others + fan + seg(0, h, "#ffb347") + seg(h, ro, "#ff7a3d") + seg(ro, 60, "#ff3355")
      + (r ? `<circle cx="${sx(r.breakpoint.ft)}" cy="${sy(r.breakpoint.board)}" r="6" fill="none" stroke="#fff" stroke-width="2"/>` + (narrow ? "" : `<text x="${sx(r.breakpoint.ft)}" y="${sy(r.breakpoint.board) - 10}" text-anchor="middle">ブレイクポイント</text>`) : "")
      + handle(sx(15), sy(S.tgt), "d", narrow ? `${fmt(S.tgt, 1)}` : `スパット ${fmt(S.tgt, 1)}`, "tgt") + handle(sx(0) + 2, sy(S.lay), "c", narrow ? `リリース ${fmt(S.lay, 1)}` : `リリース ${fmt(S.lay, 1)} 枚目`, "lay")
      + xt + yt + legend + `<text x="${m.l}" y="14">${diff ? (narrow ? `${run.worn} 投で増えた（青）・減った（赤）オイル` : `${run.worn} 投で増えたオイル（青）・減ったオイル（赤）。細線＝ほかのボウラーのライン`) : narrow ? `真上から（上＝${left ? "左" : "右"}ガター）・${run.worn ? `${run.worn} 投後` : "メンテ直後"}` : `真上から見たレーン（上が${left ? "左" : "右"}ガター＝1 枚目）。${run.worn ? `${run.worn} 投後のオイル` : "メンテ直後のオイル"}`}</text>`;
    $("bTopMode").hidden = !run.grid;
  }
  /** Blue = oil laid down by the balls, red = oil taken away (units). */
  function diffColor(d) {
    const t = Math.min(1, Math.abs(d) / 40), a = (0.35 + 0.65 * t).toFixed(2);
    return d > 0 ? `rgba(70,160,255,${a})` : `rgba(255,80,90,${a})`;
  }
  /** Friction coefficient along the shot (lane-sim μ at the contact), fresh lane vs worn lane. */
  function drawMu() {
    if (!$("bMuBox") || !$("bMuBox").open) return;                         // the chart was taken off the page
    const svg = $("bMu"), W = svg.clientWidth || 700, H = svg.clientHeight || 150, m = { l: 40, r: 10, t: 22, b: 22 };
    const r = run.shot, P = r && r.path ? r.path.filter((q) => q.ft <= 60 && q.mu != null) : [];
    if (!P.length) { svg.innerHTML = ""; return; }
    const F = run.freshShot && run.freshShot.path ? run.freshShot.path.filter((q) => q.ft <= 60 && q.mu != null) : [];
    const top = 0.22, sx = (f) => m.l + f / 60 * (W - m.l - m.r), sy = (u) => H - m.b - Math.min(u, top) / top * (H - m.t - m.b);
    const poly = (Q, col, w, dash) => `<polyline points="${Q.map((q) => `${sx(q.ft).toFixed(1)},${sy(q.mu).toFixed(1)}`).join(" ")}" fill="none" stroke="${col}" stroke-width="${w}"${dash ? ` stroke-dasharray="${dash}"` : ""}/>`;
    const p = LA.current();
    const yt = [0, 0.05, 0.1, 0.15, 0.2].map((u) => `<line x1="${m.l}" x2="${W - m.r}" y1="${sy(u)}" y2="${sy(u)}" stroke="#303846"/><text x="${m.l - 6}" y="${sy(u) + 4}" text-anchor="end">${u.toFixed(2)}</text>`).join("");
    const xt = [0, 10, 20, 30, 40, 50, 60].map((f) => `<text x="${sx(f)}" y="${H - 6}" text-anchor="${f === 60 ? "end" : f === 0 ? "start" : "middle"}">${f} ft</text>`).join("");
    const end = p ? `<line x1="${sx(p.distance)}" x2="${sx(p.distance)}" y1="${m.t}" y2="${H - m.b}" stroke="#ff4d5e" stroke-dasharray="4 3"/>` : "";
    const ph = phases(r), hk = ph.hookFt != null ? `<line x1="${sx(ph.hookFt)}" x2="${sx(ph.hookFt)}" y1="${m.t}" y2="${H - m.b}" stroke="#ff7a3d" stroke-opacity=".7"/>` : "";
    const lg = F.length ? `<line x1="${W - m.r - 230}" x2="${W - m.r - 210}" y1="10" y2="10" stroke="#9aa5b4" stroke-width="1.5" stroke-dasharray="4 3"/><text x="${W - m.r - 206}" y="14">メンテ直後</text><line x1="${W - m.r - 140}" x2="${W - m.r - 120}" y1="10" y2="10" stroke="#ffb347" stroke-width="2.5"/><text x="${W - m.r - 116}" y="14">${run.worn} 投後</text>` : "";
    const narrow = W < 560;
    svg.innerHTML = yt + xt + end + hk + (F.length ? poly(F, "#9aa5b4", 1.5, "4 3") : "") + poly(P, "#ffb347", 2.5) + lg + (narrow && F.length ? "" : `<text x="${m.l}" y="14">μ（0.20＝乾いた所、0.04 前後＝オイルの上）</text>`);
  }
  {
    // dragging the laydown / target handles (only the main shot while dragging; the rest on release)
    const svg = $("ballTop");
    let drag = null, raf = 0;
    const toBoard = (e) => { const { inv } = geomTop(), rc = svg.getBoundingClientRect(); return Math.round(clamp(inv(e.clientY - rc.top), 1, 39) * 2) / 2; };
    svg.addEventListener("pointerdown", (e) => { const h = e.target.closest(".handle"); if (!h) return; drag = h.dataset.h; svg.setPointerCapture(e.pointerId); e.preventDefault(); });
    svg.addEventListener("pointermove", (e) => {
      if (!drag) return;
      const b = toBoard(e);
      if (drag === "lay") { const d = b - S.lay; S.lay = b; S.tgt = clamp(S.tgt + d, 1, 39); } else S.tgt = b;
      if (!raf) raf = requestAnimationFrame(() => { raf = 0; simulate(false); });
    });
    const end = () => { if (!drag) return; drag = null; savePrefs(); simulate(true); };
    svg.addEventListener("pointerup", end); svg.addEventListener("pointercancel", end);
    svg.addEventListener("keydown", (e) => {
      const h = e.target.closest(".handle"); if (!h) return;
      const d = e.key === "ArrowUp" ? -0.5 : e.key === "ArrowDown" ? 0.5 : 0; if (!d) return;
      e.preventDefault();
      if (h.dataset.h === "lay") { S.lay = clamp(S.lay + d, 1, 39); S.tgt = clamp(S.tgt + d, 1, 39); } else S.tgt = clamp(S.tgt + d, 1, 39);
      savePrefs(); simulate(true);
      const again = $("ballTop").querySelector(`[data-h="${h.dataset.h}"]`); if (again) again.focus();
    });
  }
  function drawLineBars() {
    const svg = $("ballLines"), W = svg.clientWidth || 700, H = svg.clientHeight || 170, m = { l: 40, r: 10, t: 12, b: 24 };
    const L = run.lines;
    if (!L) { svg.innerHTML = `<text x="${m.l}" y="${m.t + 16}">リリース位置ごとに計算しています…</text>`; return; }
    const sx = (b) => m.l + ((b - 2) / 37) * (W - m.l - m.r), sy = (p) => H - m.b - p * (H - m.t - m.b), bw = (W - m.l - m.r) / 37 * 1.6;
    const cur = LAYDOWNS.reduce((a, b) => (Math.abs(b - S.lay) < Math.abs(a - S.lay) ? b : a), LAYDOWNS[0]);
    const bars = L.rows.map((r) => `<g class="bar" data-lay="${r.laydown}"><rect x="${(sx(r.laydown) - bw / 2).toFixed(1)}" y="${sy(r.p).toFixed(1)}" width="${bw.toFixed(1)}" height="${(sy(0) - sy(r.p)).toFixed(1)}" fill="${r.laydown === cur ? "#ff7a3d" : r.p >= 0.8 * L.best.p ? "#5fd3ad" : "#3a5166"}"/>`
      + (r.angle == null ? `<text x="${sx(r.laydown)}" y="${sy(0) - 4}" text-anchor="middle" class="dim">×</text>` : "") + `</g>`).join("");
    const yt = [0, 0.5, 1].map((p) => `<text x="${m.l - 6}" y="${sy(p) + 4}" text-anchor="end">${p * 100}%</text><line x1="${m.l}" x2="${W - m.r}" y1="${sy(p)}" y2="${sy(p)}" stroke="#303846"/>`).join("");
    const xt = [5, 10, 15, 20, 25, 30, 35].map((b) => `<text x="${sx(b)}" y="${H - 6}" text-anchor="middle">${b}</text>`).join("");
    svg.innerHTML = yt + bars + xt + `<text x="${W - m.r}" y="${m.t + 2}" text-anchor="end">横軸＝リリース位置（枚目）</text>`;
    svg.querySelectorAll(".bar").forEach((el) => { const r = L.rows.find((x) => x.laydown === +el.dataset.lay); if (!r || r.angle == null) return; el.style.cursor = "pointer";
      el.addEventListener("click", () => { S.lay = r.laydown; S.tgt = +angleToTarget(r.laydown, r.angle).toFixed(1); savePrefs(); simulate(true); }); });
    const good = L.rows.filter((r) => L.best.p > 0 && r.p >= 0.8 * L.best.p).map((r) => r.laydown);
  }
  // 3D lane from the bowler's view, with the shot on it
  const BALL_VIEWS = { behind: { yaw: 0, pitch: 0.3, dist: 44, ty: 30 }, low: LA.VIEWS.low, over: LA.VIEWS.over };
  const view3d = { ...BALL_VIEWS.behind };
  function overlay(ctx, C) {
    const r = run.shot; if (!r || !r.path) return;
    const left = handNow() === "left";
    const P = (q) => C.pt([LA.boardX(left ? q.board : NB + 1 - q.board), q.ft, 0.6]);
    const line = (pts, col, w, dash) => {
      ctx.save(); ctx.strokeStyle = col; ctx.lineWidth = w; ctx.setLineDash(dash || []); ctx.beginPath(); let pen = false;
      for (const q of pts) { const s = P(q); if (!s) { pen = false; continue; } if (pen) ctx.lineTo(s[0], s[1]); else ctx.moveTo(s[0], s[1]); pen = true; }
      ctx.stroke(); ctx.restore();
    };
    for (const f of run.fan) if (f.path) line(f.path, "rgba(255,255,255,.55)", 1, [3, 3]);
    const ph = phases(r), h = ph.hookFt ?? 60, ro = ph.rollFt ?? 60;
    line(r.path.filter((q) => q.ft <= h + 0.3), "#ffb347", 3.5);
    line(r.path.filter((q) => q.ft >= h - 0.3 && q.ft <= ro + 0.3), "#ff7a3d", 3.5);
    line(r.path.filter((q) => q.ft >= ro - 0.3), "#ff3355", 3.5);
    const s = P({ board: r.breakpoint.board, ft: r.breakpoint.ft });
    if (s) { ctx.beginPath(); ctx.arc(s[0], s[1], 6, 0, Math.PI * 2); ctx.strokeStyle = "#fff"; ctx.lineWidth = 2; ctx.stroke(); }
  }
  function drawLane3D() { lane3dDirty = false; LA.drawLane($("ballLane"), view3d, lane(), [overlay]); }
  // the 3D lane is the slowest drawing (≈0.2 s on a phone): only when it is on screen, else once it scrolls into view
  let lane3dDirty = true, lane3dSeen = false;
  if ("IntersectionObserver" in window) new IntersectionObserver((es) => { lane3dSeen = es.some((x) => x.isIntersecting); if (lane3dSeen && lane3dDirty) drawLane3D(); }, { rootMargin: "200px" }).observe($("ballLane"));
  else lane3dSeen = true;
  const drawLane3DLazy = () => { if (lane3dSeen) drawLane3D(); else lane3dDirty = true; };
  if ($("bMuBox")) $("bMuBox").addEventListener("toggle", drawMu);
  LA.laneControls($("ballLane"), () => view3d, () => requestAnimationFrame(drawLane3D), () => {
    const b = document.querySelector('#wsBall [data-bview][aria-pressed="true"]');
    Object.assign(view3d, BALL_VIEWS[b ? b.dataset.bview : Object.keys(BALL_VIEWS)[0]]);
  });
  document.querySelectorAll("#wsBall [data-bview]").forEach((b, i, all) => {
  if (!i) b.setAttribute("aria-pressed", "true");
  b.addEventListener("click", () => { all.forEach((x) => x.setAttribute("aria-pressed", String(x === b))); Object.assign(view3d, BALL_VIEWS[b.dataset.bview]); drawLane3D(); });
});

  // ---------- calibration with real shots ----------
  function renderThrows() {
    const H = `<tr><th>リリース</th><th>スパット</th><th>ブレイク 板</th><th>ブレイク ft</th><th>ピン到達 板</th><th></th></tr>`;
    const cell = (i, k, ph) => `<td><input data-i="${i}" data-k="${k}" type="number" step="0.5" inputmode="decimal" value="${run.throws[i][k] == null ? "" : +(+run.throws[i][k]).toFixed(1)}" placeholder="${ph}" aria-label="${k}"></td>`;
    $("throws").innerHTML = H + run.throws.map((t, i) => `<tr>${cell(i, "lay", "例 25")}${cell(i, "tgt", "例 12")}${cell(i, "bp", "例 8")}${cell(i, "bpft", "例 40")}${cell(i, "entry", "例 17.5")}<td><button type="button" class="btn small" data-del="${i}" aria-label="この行を削除">×</button></td></tr>`).join("");
    $("tMsg").textContent = run.calib.sd !== 1 || run.calib.su !== 1 ? "補正しています" : "補正なし";
  }
  function saveThrows() { try { localStorage.setItem(THROWS_KEY, JSON.stringify(run.throws)); localStorage.setItem(CALIB_KEY, JSON.stringify(run.calib)); } catch (e) { /* ignore */ } }
  function throwError(t, fr) {
    const r = BM.simulate(lane(), { ...bowler(), laydown: t.lay, angle: targetToAngle(t.lay, t.tgt) }, { friction: fr });
    let e = 0, n = 0;
    if (Number.isFinite(t.bp)) { e += (r.breakpoint.board - t.bp) ** 2; n++; }
    if (Number.isFinite(t.bpft)) { e += ((r.breakpoint.ft - t.bpft) / 3) ** 2; n++; }
    if (Number.isFinite(t.entry)) { e += ((r.gutter ? 40 : r.entryBoard) - t.entry) ** 2; n++; }
    return { e, n };
  }
  function fitThrows() {
    const ok = run.throws.filter((t) => Number.isFinite(t.lay) && Number.isFinite(t.tgt) && (Number.isFinite(t.bp) || Number.isFinite(t.entry)));
    if (!ok.length) { $("tMsg").textContent = "リリース・スパットと、ブレイクポイントかピンでの板が入った行がありません"; return; }
    const tot = (sd, su) => ok.reduce((s, t) => s + throwError(t, frictionOf(sd, su)).e, 0);
    const before = tot(1, 1);
    let best = { e: Infinity, sd: 1, su: 1 };
    for (let i = 0; i <= 11; i++) for (let j = 0; j <= 11; j++) {
      const sd = 0.5 * Math.pow(3.2, i / 11), su = 0.25 * Math.pow(16, j / 11);
      const e = tot(sd, su); if (e < best.e) best = { e, sd, su };
    }
    run.calib = { sd: best.sd, su: best.su }; saveThrows(); renderThrows();
    const nObs = ok.reduce((s, t) => s + throwError(t, friction()).n, 0);
    $("tMsg").textContent += `。ずれ（RMS、枚）：補正前 ${Math.sqrt(before / nObs).toFixed(1)} → 補正後 ${Math.sqrt(best.e / nObs).toFixed(1)}（${ok.length} 投）`;
    searchLines();
  }
  $("throws").addEventListener("input", (e) => {
    const t = e.target; if (!t.dataset.k) return;
    const v = t.value === "" ? null : Number(t.value);
    run.throws[+t.dataset.i][t.dataset.k] = Number.isFinite(v) ? v : null; saveThrows();
  });
  $("throws").addEventListener("click", (e) => { const b = e.target.closest("[data-del]"); if (!b) return; run.throws.splice(+b.dataset.del, 1); saveThrows(); renderThrows(); });
  $("tAdd").addEventListener("click", () => { run.throws.push({ lay: S.lay, tgt: S.tgt, bp: null, bpft: null, entry: null }); saveThrows(); renderThrows(); });
  $("tFit").addEventListener("click", fitThrows);
  $("tReset").addEventListener("click", () => { run.calib = { sd: 1, su: 1 }; saveThrows(); renderThrows(); searchLines(); });

  // ---------- controls ----------
  $("bHandSeg").addEventListener("click", (e) => { const b = e.target.closest("[data-hand]"); if (!b || b.disabled) return; S.hand = b.dataset.hand; renderInputs(); researchSoon(); });
  $("bTypes").addEventListener("click", (e) => {
    const b = e.target.closest("[data-type]"); if (!b) return;
    S.type = b.dataset.type; const t = TYPES[S.type];
    if (t) Object.assign(S, { speed: t.speed, rpm: t.rpm, rot: t.rotation, tilt: t.tilt });
    renderInputs(); researchSoon();
  });
  const sliders = [["bSpeed", "speed", true], ["bRpm", "rpm", true], ["bRot", "rot", true], ["bTilt", "tilt", true], ["bRg", "rg", false], ["bDiff", "diff", false], ["bPinPap", "pinPap", false]];
  for (const [id, k, bowlerKey] of sliders) $(id).addEventListener("input", () => {
    const v = Number($(id).value); if (!Number.isFinite(v)) return;
    S[k] = v; if (bowlerKey) S.type = "custom";
    renderInputs(); researchSoon();
  });
  {
    const svg = $("srMap"); let drag = false;
    const set = (e) => {
      const { W, H, m } = JSON.parse(svg.dataset.geom || "{}"); if (!W) return;
      const rc = svg.getBoundingClientRect(), x = (e.clientX - rc.left) * W / rc.width, y = (e.clientY - rc.top) * H / rc.height;
      S.rpm = Math.round(clamp(SR.r0 + (x - m.l) / (W - m.l - m.r) * (SR.r1 - SR.r0), SR.r0, SR.r1) / 10) * 10;
      S.speed = Math.round(clamp(SR.s0 + (H - m.b - y) / (H - m.t - m.b) * (SR.s1 - SR.s0), SR.s0, SR.s1) * 2) / 2;
      S.type = "custom"; renderInputs();
    };
    svg.addEventListener("pointerdown", (e) => { drag = true; svg.setPointerCapture(e.pointerId); set(e); });
    svg.addEventListener("pointermove", (e) => { if (drag) set(e); });
    const end = () => { if (drag) { drag = false; researchSoon(); } };
    svg.addEventListener("pointerup", end); svg.addEventListener("pointercancel", end);
  }
  $("bSkills").addEventListener("click", (e) => { const b = e.target.closest("[data-skill]"); if (!b) return; S.skill = b.dataset.skill; renderInputs(); researchSoon(); });
  $("bSurfs").addEventListener("click", (e) => { const b = e.target.closest("[data-surf]"); if (!b) return; S.surf = Number(b.dataset.surf); renderInputs(); researchSoon(); });
  // ---------- bowlers on this lane ----------
  function renderBowlers() {
    const sameAs = (p) => p.wear === S.wear && JSON.stringify(p.others) === JSON.stringify((S.others || []).map(({ hand, type, shots }) => ({ hand, type, shots })));
    $("bPresets").innerHTML = PRESETS.map(([k, l, p]) => `<button type="button" class="chip" data-preset="${k}" aria-pressed="${sameAs(p)}">${l}</button>`).join("");
    const me = `<div class="brow me"><span class="bdot" style="background:#ff7a3d"></span><b>自分</b><span class="bmeta">${handNow() === "left" ? "左" : "右"}・A と B の設定</span>`
      + `<label class="shots">投数<input type="number" inputmode="numeric" min="0" max="200" step="5" data-k="wear" value="${S.wear || 0}"></label></div>`;
    const rows = (S.others || []).map((o, i) => `<div class="brow" data-i="${i}"><span class="bdot" style="background:${OTHER_COLORS[i % OTHER_COLORS.length]}"></span>`
      + `<div class="seg mini" role="group" aria-label="利き手"><button type="button" data-oh="right" aria-pressed="${o.hand !== "left"}">右</button><button type="button" data-oh="left" aria-pressed="${o.hand === "left"}">左</button></div>`
      + `<select data-ot aria-label="タイプ">${OTHER_TYPES.map(([k, l]) => `<option value="${k}"${o.type === k ? " selected" : ""}>${l}</option>`).join("")}</select>`
      + `<label class="shots">投数<input type="number" inputmode="numeric" min="0" max="200" step="5" data-os value="${o.shots || 0}"></label>`
      + `<button type="button" class="btn small" data-odel aria-label="削除">×</button></div>`).join("");
    $("bBowlers").innerHTML = me + rows;
    const n = shotsTotal();
    $("bShotsTotal").textContent = `合計 ${n} 投`;
  }
  $("bPresets").addEventListener("click", (e) => {
    const b = e.target.closest("[data-preset]"); if (!b) return;
    const p = PRESETS.find((x) => x[0] === b.dataset.preset)[2];
    S.wear = p.wear; S.others = p.others.map((o) => ({ ...o }));
    renderBowlers(); researchSoon();
  });
  $("bAddBowler").addEventListener("click", () => { S.others = [...(S.others || []), { hand: "right", type: "tweener", shots: 30 }]; renderBowlers(); researchSoon(); });
  $("bBowlers").addEventListener("click", (e) => {
    const row = e.target.closest(".brow[data-i]"); if (!row) return;
    const o = S.others[+row.dataset.i];
    const h = e.target.closest("[data-oh]");
    if (h) { o.hand = h.dataset.oh; renderBowlers(); researchSoon(); }
    if (e.target.closest("[data-odel]")) { S.others.splice(+row.dataset.i, 1); renderBowlers(); researchSoon(); }
  });
  $("bBowlers").addEventListener("change", (e) => {
    const t = e.target;
    if (t.dataset.k === "wear") S.wear = Math.max(0, Math.min(200, Math.round(+t.value || 0)));
    const row = t.closest(".brow[data-i]");
    if (row) { const o = S.others[+row.dataset.i]; if (t.matches("[data-ot]")) o.type = t.value; if (t.matches("[data-os]")) o.shots = Math.max(0, Math.min(200, Math.round(+t.value || 0))); }
    renderBowlers(); researchSoon();
  });
  $("bTopMode").addEventListener("click", (e) => {
    const b = e.target.closest("[data-topmode]"); if (!b) return;
    S.topMode = b.dataset.topmode; savePrefs();
    document.querySelectorAll("#bTopMode [data-topmode]").forEach((x) => x.setAttribute("aria-pressed", String(x.dataset.topmode === S.topMode)));
    if (run.shot) drawBallTop(phases(run.shot));
  });
  $("bBall").addEventListener("change", () => {
    S.ball = $("bBall").value; resolveBall();
    if (run.ballInfo && run.ballInfo.cover && SURF_OF_COVER[run.ballInfo.cover]) S.surf = SURF_OF_COVER[run.ballInfo.cover];
    renderInputs(); researchSoon();
  });
  for (const id of ["bLay", "bTarget"]) $(id).addEventListener("input", () => {
    const v = Number($(id).value); if (!(v >= 1 && v <= 39)) return;
    if (id === "bLay") S.lay = v; else S.tgt = v;
    savePrefs(); simulateSoon();
  });
  $("bSearch").addEventListener("click", searchLines);
  $("bPatChange").addEventListener("click", () => window.LabShell && window.LabShell.go("lane"));

  // ---------- おすすめ: the ball and line, worked backwards from the pattern (js/recommend.js) ----------
  const RC = window.Recommend;
  run.rec = null; run.recToken = 0; run.keepLine = false;
  /** The customer's drilled balls (up to 6) and the four typical strengths. */
  /** How strong a cover the pattern asks for (0–1), from its oil volume and length. */
  const recTarget = () => { const p = LA.current(), st = LA.stats ? LA.stats() : null; return RC.targetStrength({ ml: st && st.ml, distance: p && p.distance }); };
  const jaOf = (b) => { const cat = PS() && PS().store.catalog, j = cat && cat.jaNames ? cat.jaNames(b.brand, b.name) : []; return j.length ? j[0].ja : ""; };
  const csLabel = (cs) => cs.src === "storm" ? `カバー ${cs.name}（Storm の表で ${cs.of} 種中 ${cs.rank} 番目）${cs.core ? `・コア ${cs.core.name}（${cs.core.of} 種中 ${cs.core.rank} 番目）` : ""}`
    : cs.src === "roto" ? `カバー ${cs.name}（Roto Grip の表で ${cs.of} 種中 ${cs.rank} 番目）` : `カバー ${cs.name}（900 Global の RB 番号）`;
  /**
   * The balls to compare: the customer's drilled balls, then current catalog balls whose cover strength (maker chart)
   * suits the pattern; the typical strengths only when no catalog ball qualifies.
   */
  function recCandidates() {
    const ps = PS(), out = [], CS = window.COVER_STRENGTH, target = recTarget();
    const cat = ps && ps.store.catalog, BC = window.BallCatalog;
    const items = cat && BC && CS ? cat.list().map((b) => ({ b, sp: BC.specAt(b, 15), ja: jaOf(b) })).filter((x) => x.sp) : [];
    const scale = CS ? RC.brandScale(items, CS) : () => null;
    for (const it of arsenal().slice(0, 6)) {
      try {
        const ctx = ps.store.itemContext(it), b = ctx.ball;
        const st = { ...window.DesignerAPI.getState(), ...window.ProStore.toDesignerState(ctx) };
        const dr = drilledFrom(window.Evaluate.core(st));
        const cs0 = RC.coverStrength(b, CS), cs = cs0 && { ...cs0, lineup: scale(b, cs0) };
        out.push({ id: `item:${it.id}`, label: ballName(b), sub: `${dr.layout}・RG ${fmt(dr.rg, 3)}・Diff ${fmt(dr.diff, 3)}`, mine: true,
          ball: { body: dr.body }, surf: RC.surfFor(b, cs, SURF_OF_COVER[b && b.coverType] || S.surf), cs, fit: RC.fitOf(cs, target), left: dr.hand === "left" });
      } catch (e) { console.error(e); }
    }
    const picks = items.length ? RC.pickCatalog(items, CS, target) : [];
    for (const x of picks) {
      const pinPap = x.b.coreType === "asymmetric" ? 4 : 4.5;
      out.push({ id: `cat:${x.b.key}`, label: x.ja, sub: `${x.b.brand} ${x.b.name}・${x.b.cover}・${x.b.surface || ""}・RG ${fmt(x.sp.rgLow, 2)}・Diff ${fmt(x.sp.diff, 3)}`, catalog: true,
        rg: x.sp.rgLow, diff: x.sp.diff, pinPap, ball: { rg: x.sp.rgLow, diff: x.sp.diff, pinPap },
        surf: RC.surfFor(x.b, x.cs, SURF_OF_COVER[x.b.coverType] || 0.2), cs: x.cs, fit: x.fit, date: x.date, src: x.b.sourceUrl, left: handNow() === "left" });
    }
    if (!picks.length) for (const t of RC.TYPICAL) out.push({ ...t, ball: { rg: t.rg, diff: t.diff, pinPap: t.pinPap }, left: handNow() === "left" });
    return out;
  }
  /** Maker-catalog balls of the Japanese distributors closest to a typical strength (RG / differential at 15 lb). */
  function nearCatalog(t, n = 2) {
    const ps = PS(), cat = ps && ps.store.catalog, BC = window.BallCatalog; if (!cat || !BC) return [];
    const jp = new Set(BC.DISTRIBUTORS.filter((d) => !d.past).flatMap((d) => d.brands.map(([b]) => b)));
    return cat.list().filter((b) => jp.has(b.brand)).map((b) => ({ b, sp: BC.specAt(b, 15) })).filter((x) => x.sp)
      .map((x) => ({ ...x, d: Math.hypot((x.sp.rgLow - t.rg) / 0.03, (x.sp.diff - t.diff) / 0.01) + (t.id === "t:urethane" && x.b.coverType !== "urethane" ? 3 : 0) }))
      .sort((a, b) => a.d - b.d || (b.b.releaseDate || "").localeCompare(a.b.releaseDate || "")).slice(0, n)
      .map((x) => { const j = cat.jaNames ? cat.jaNames(x.b.brand, x.b.name) : []; return j.length ? j[0].ja : `${x.b.brand} ${x.b.name}`; });
  }
  const recKey = () => { const p = LA.current(), c = customer(); return JSON.stringify([p && p.name, p && p.distance, c && c.id, S.speed, S.rpm, S.rot, S.tilt, S.skill, handNow(), run.worn, arsenal().map((a) => a.id)]); };
  async function recommend() {
    if (!LA.state.grid || !RC) return;
    const my = ++run.recToken;
    const g = lane(), base = bowler(), e = err(), cands = recCandidates();
    run.rec = { key: recKey(), busy: true, list: [] }; renderRec();
    const jobs = cands.length * RC.COARSE.length; let done = 0;
    const prog = () => { if (my === run.recToken) $("recBusy").textContent = `${cands.length} 個のボールで、リリース位置ごとに計算しています（${Math.round(done / jobs * 100)}%）`; };
    // each ball with its own surface: friction on the dry lane from the ball's cover
    const runRows = (c, lays) => Promise.all(lays.map((L) => calc("bestLines", [g, { ...base, left: c.left, ball: c.ball },
      { friction: { ...frictionOf(run.calib.sd, run.calib.su), muDry: c.surf * run.calib.sd }, err: e, angleMax: 6, laydowns: [L] }])
      .then((r) => { done++; prog(); return r.rows[0]; })));
    try {
      prog();
      const rows = await Promise.all(cands.map((c) => runRows(c, RC.COARSE)));
      if (my !== run.recToken) return;
      const more = await Promise.all(cands.map((c, i) => { const s0 = RC.summarize(rows[i]); return s0.best ? runRows(c, RC.refineAround(s0.best.laydown)) : []; }));
      if (my !== run.recToken) return;
      // the simulation's score, weighted by how well the cover's strength (maker chart) suits the pattern
      run.rec.target = recTarget();
      run.rec.list = RC.rank(cands.map((c, i) => { const sm = RC.summarize([...rows[i], ...more[i]]); return { ...c, ...sm, sim: sm.score, score: RC.weigh(sm.score, c.fit) }; }));
    } catch (err2) {
      if (my !== run.recToken) return;
      if (err2.message !== "cancelled") console.error(err2);
      run.rec = null; $("recBusy").textContent = err2.message === "cancelled" ? "ほかの計算が始まったため中断しました。" : "計算できませんでした。"; renderRec(); return;
    }
    run.rec.busy = false; $("recBusy").textContent = ""; renderRec();
  }
  function renderRec() {
    const box = $("recBody"); if (!box) return;
    const p = LA.current(), st = LA.stats ? LA.stats() : null, R = run.rec, N = window.PATTERN_NOTES;
    const stale = R && !R.busy && R.key !== recKey();
    $("recGo").textContent = R && !stale ? "計算し直す" : "おすすめを計算する";
    $("recGo").disabled = !!(R && R.busy);
    $("recCond").innerHTML = p ? `<b>${esc(p.name)}</b>・${p.distance} ft${st ? `・${fmt(st.ml, 1)} mL・レシオ ${Number.isFinite(st.ratio) ? fmt(Math.min(st.ratio, 99), 1) + "：1" : "–"}` : ""}<br>${handNow() === "left" ? "左" : "右"}投げ・${fmt(S.speed, 1)} mph・${S.rpm} rpm${run.worn ? `・${run.worn} 投後のレーン` : "・メンテ直後のレーン"}` : "パターンを選んでください";
    const note = p ? RC.noteFor(p.name, N) : null;
    const vs = R && !R.busy && R.list[0] ? RC.versusNote(R.list[0], note) : null;
    const noteHtml = note ? `<div class="recnote"><h3>資料：${esc(note.name)}の攻め方</h3><p>${esc(note.say)}</p>${note.pro ? `<p>${esc(note.pro)}</p>` : ""}${vs ? `<p class="vs">${esc(vs)}</p>` : ""}
      <p class="src"><a href="${esc(note.source.url)}" target="_blank" rel="noopener">${esc(note.source.label)}</a>・<a href="${esc(note.video)}" target="_blank" rel="noopener">解説動画（USBC）</a>　当時の長さ ${note.ft} ft</p></div>` : "";
    if (!R || (!R.busy && !R.list.length)) {
      box.innerHTML = (R && !R.busy ? `<p class="note">このパターンでポケットに届くラインが見つかりませんでした。球速や回転数を見直してください。</p>` : `<p class="note">お客様のボール${arsenal().length ? `（${arsenal().length} 個）` : ""}と、現行カタログからこのパターンに合うカバーの強さのボール（最大 6 個）について、どこに立ってどこを狙うとストライク率が最も高いかを計算します。</p>`) + noteHtml;
      return;
    }
    if (R.busy) { box.innerHTML = noteHtml; return; }
    const top = R.list[0], ctx = { distance: p ? p.distance : 40, ml: st && st.ml, ratio: st && st.ratio };
    const left = handNow() === "left", side = left ? "左" : "右";
    const row = (c, i) => {
      const b = c.best, tgt = angleToTarget(b.laydown, b.angle);
      const near = c.mine || c.catalog ? [] : nearCatalog(c);
      const cover = c.cs ? `<p class="rr-cov">強さ：${esc(csLabel(c.cs))}・パターンとの合い方 <b>${fmt(c.fit * 100, 0)}%</b></p>` : (c.mine || c.catalog ? `<p class="rr-cov">強さ：メーカーの強さ表がないため重み付けなし</p>` : "");
      return `<li class="recrow${i === 0 ? " top" : ""}">
        <div class="rr-h"><span class="rr-n">${i + 1}</span><span class="rr-name"><b>${esc(c.label)}</b><small>${esc(c.sub || "")}${c.mine ? "" : near.length ? `<br>近い市販品：${esc(near.join("、"))}` : ""}</small></span><span class="rr-p"><b>${fmt(b.p * 100, 0)}%</b><small>ストライク</small></span></div>
        <dl class="rr-line"><dt>スライド足</dt><dd>${RC.footBoard(b.laydown)} 枚目</dd><dt>リリース</dt><dd>${b.laydown} 枚目</dd><dt>スパット</dt><dd>${fmt(tgt, 1)} 枚目</dd><dt>ブレイク</dt><dd>${fmt(b.breakpoint.board, 1)} 枚目・${fmt(b.breakpoint.ft, 0)} ft</dd><dt>入射角</dt><dd>${fmt(b.entryAngle, 1)}°</dd><dt>許容範囲</dt><dd>リリース ${c.range[0]}〜${c.range[1]} 枚目</dd></dl>
        ${cover}<button type="button" class="btn" data-recuse="${i}">このボールとラインで見る</button></li>`;
    };
    const why = RC.reasons(top, ctx, N);
    box.innerHTML = (stale ? `<p class="note warn">条件が変わりました。計算し直してください。</p>` : "")
      + `<p class="note small">${R.list.some((c) => c.catalog) ? `現行カタログ（2024 年以降発売・国内代理店の取扱い・メーカーの強さ表に載っているもの）から、このパターンに合う強さ（各メーカーの現行品のうち、いちばん弱いものを 0%・いちばん強いものを 100% として ${fmt(R.target * 100, 0)}% あたり）のボールを選んで計算しました。` : ""}ストライク率と、ずれても崩れにくいか（許容範囲）を計算し、メーカーの表での強さがパターンに合うほど高く（±10% まで）評価して並べています。</p><ol class="reclist">${R.list.slice(0, 4).map(row).join("")}</ol>`
      + `<div class="recwhy"><h3>1 位の理由</h3><ul>${why.map((w) => `<li>${esc(w.text)}${w.src ? ` <a href="${esc(w.src.url)}" target="_blank" rel="noopener">出典</a>` : ""}</li>`).join("")}</ul></div>`
      + noteHtml
      + (R.list.some((c) => c.cs) ? `<p class="note small">カバーの強さの出典：<a href="${esc(window.COVER_STRENGTH.sources.storm.url)}" target="_blank" rel="noopener">Storm・Roto Grip のコア・カバー強さ表（ハイスポーツ掲載）</a>・<a href="${esc(window.COVER_STRENGTH.sources.g900.url)}" target="_blank" rel="noopener">900 Global の RB 番号</a>。Storm はカバーとコアの順位の平均、Roto Grip はカバーの順位（同じ種類の中）、900 Global は RB 番号で強さとします。各メーカーの中での順位で、メーカーをまたいだ比較ではありません。Hammer などは表が手に入らないため重み付けしていません。</p>` : "")
      + `<p class="note small">板の番号は${side}の溝から数えます。スライド足はリリースの約 5 枚内側の目安です（多くのボウラーはスライド足の 4〜8 枚外でボールを離します：Kegel）。ストライク率は物理シミュレーションの計算値で、学習した AI の予測ではありません。</p>`;
  }
  $("recGo").addEventListener("click", recommend);
  $("recBody").addEventListener("click", (e) => {
    const b = e.target.closest("[data-recuse]"); if (!b || !run.rec) return;
    const c = run.rec.list[+b.dataset.recuse]; if (!c) return;
    if (c.mine) { S.ball = c.id; resolveBall(); } else { S.ball = "std"; resolveBall(); S.rg = c.rg; S.diff = c.diff; S.pinPap = c.pinPap; }
    S.surf = c.surf; S.lay = c.best.laydown; S.tgt = +angleToTarget(c.best.laydown, c.best.angle).toFixed(1);
    savePrefs(); renderInputs(); run.dirty = false; run.keepLine = true;
    if (window.LabShell) window.LabShell.sub("ball", "result");
    searchLines();
  });

  // ---------- result strip (phone: stays on top while the inputs are changed) ----------
  function renderStrip() {
    const r = run.shot, busy = $("bBusy").textContent;
    if (!r) { $("bStrip").innerHTML = `<span class="rs-busy">${busy || "計算しています…"}</span>`; return; }
    const p = r.gutter ? 0 : (run.exp != null ? run.exp : r.strike), col = p >= 0.6 ? "#5fd3ad" : p >= 0.4 ? "#ffd166" : "#ff7a6b";
    const ok = r.entryAngle >= 4 && r.entryAngle <= 6;
    $("bStrip").innerHTML = `<span class="rs-p" style="--c:${col}"><b>${r.gutter ? "–" : fmt(p * 100, 0) + "%"}</b><small>ストライク</small></span>`
      + `<span><b class="${ok ? "good" : ""}">${r.gutter || r.entryAngle == null ? "–" : fmt(r.entryAngle, 1) + "°"}</b><small>入射角</small></span>`
      + `<span><b>${fmt(r.breakpoint.board, 1)}</b><small>ブレイク</small></span>`
      + `<span class="rs-go">${busy ? `<i class="rs-busy">計算中…</i>` : "結果 ›"}</span>`;
  }
  new MutationObserver(renderStrip).observe($("bBusy"), { childList: true, characterData: true, subtree: true });

  // ---------- life cycle ----------
  LA.onPattern(() => { run.dirty = true; if (visible()) refresh(); });
  const visible = () => !$("wsBall").hidden;
  /** Called when the workspace is shown: picks up the customer / ball chosen in the drill workspace. */
  function refresh() {
    const c = customer(), cid = c ? c.id : null;
    if (cid !== run.cid) { run.cid = cid; loadPrefs(); run.dirty = true; }
    const prevBody = run.body;
    resolveBall();
    if (run.body !== prevBody && (run.body || prevBody)) run.dirty = true;
    renderInputs(); renderThrows(); renderRec();
    if (run.dirty) { run.dirty = false; searchLines(); } else if (run.shot) renderOutputs(true);
  }
  let rs = 0;
  window.addEventListener("resize", () => { clearTimeout(rs); rs = setTimeout(() => { if (visible() && run.shot) { drawSrMap(); drawAxisFig(); renderOutputs(true); } }, 150); });
  loadPrefs();
  /** The latest expected strike rate, for the home page; kept with the pattern and customer it was computed for. */
  const LAST_KEY = "lab.ball.last";
  function saveLast() {
    const p = LA.current(), c = customer();
    if (!p || !run.shot || run.exp == null) return;
    const v = { p: run.shot.gutter ? 0 : run.exp, lay: +S.lay.toFixed(1), tgt: +S.tgt.toFixed(1), pattern: p.name, cid: c ? c.id : null };
    try { localStorage.setItem(LAST_KEY, JSON.stringify(v)); } catch (e) { /* private mode */ }
  }
  function last() { try { return JSON.parse(localStorage.getItem(LAST_KEY) || "null"); } catch (e) { return null; } }
  /** The latest recommendation, for the home page: { pattern, label, p } or null. */
  const lastRec = () => (run.rec && !run.rec.busy && run.rec.list[0] ? { key: run.rec.key, fresh: run.rec.key === recKey(), label: run.rec.list[0].label, p: run.rec.list[0].best.p } : null);
  window.BallApp = { refresh, state: S, last, lastRec, recommend };
})();
