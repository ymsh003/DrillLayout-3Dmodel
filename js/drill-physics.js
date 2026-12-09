/*
 * Drilled-ball mass properties.
 *
 * Starting from the undrilled principal moments (published RG / differentials)
 * and the undrilled static imbalance (top weight toward the CG mark), subtract
 * the material removed by the gripping holes and return the drilled inertia
 * tensor, RGs, principal-axis (PIN / PSA) migration and USBC static weights.
 *
 * Units: inches, ounces (mass), oz·in (first moment), oz·in² (inertia).
 * Depends on layout-core.js (window.DrillLayout or require).
 *
 * Primary references (see docs/FIELD-IMPROVEMENTS.md):
 *  - USBC Bowling Technology Study, Sec. III "The Impact of Balance Holes"
 *    (1¼" × 3" hole: RG +0.009–0.011, differential +0.005–0.021; gripping holes ≤ 0.003)
 *  - USBC Drilling Specification Changes (2018/2020): holes ≤ 1-9/16" dia, ≤ 4-1/2" deep, ≤ 5 gripping holes
 *  - USBC Equipment Specifications Manual, "Balance": ≤ 3 oz top / side / thumb-finger (> 10 lb)
 *  - USBC Equipment Specifications Manual, "Determining the Grip Center": span measured
 *    from the front edge of each finger hole to the front edge of the thumb hole
 *  - USBC Bowling Technology Study, Sec. II: rev rate follows "the same rotation energy"
 */
(function (root, factory) {
  const core = (typeof module === "object" && module.exports) ? require("./layout-core.js") : root.DrillLayout;
  const api = factory(core);
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.DrillPhysics = api;
})(typeof self !== "undefined" ? self : this, function (L) {
  "use strict";
  const { add, sub, scale, dot, cross, norm, normalize } = L.vec;

  const OZ_PER_LB = 16;
  const G_PER_OZ = 28.349523125;
  const CC_PER_IN3 = 16.387064;

  const USBC_DRILL = {
    holeDiaMax: 1.5625,      // 1-9/16"
    holeDepthMax: 4.5,       // 4-1/2"
    gripHolesMax: 5,
    ventDiaMax: 0.25,
    balanceMaxOz: 3,         // balls > 10.00 lb
    undrilledTopWeightMaxOz: 5
  };

  const DEFAULT_GRIP = {
    spanMiddle: 4.375,   // fingertip span, front edge to front edge (in)
    spanRing: 4.5,
    fingerDia: 27 / 32,
    fingerDepth: 1.625,
    thumbDia: 1.0,
    thumbDepth: 2.5,
    bridge: 0.25
  };

  // ------------------------------------------------------------- 3x3 helpers
  const zero3 = () => [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  const madd = (A, B, k = 1) => A.map((r, i) => r.map((v, j) => v + k * B[i][j]));
  const mvec = (A, v) => [dot(A[0], v), dot(A[1], v), dot(A[2], v)];
  const outer = (a, b) => a.map(x => b.map(y => x * y));
  const eye = k => [[k, 0, 0], [0, k, 0], [0, 0, k]];
  /** Inertia contribution of point mass m at p about the origin. */
  const pointInertia = (p, m) => madd(eye(m * dot(p, p)), outer(p, p), -m);

  /** Jacobi eigen-decomposition of a symmetric 3x3. Returns ascending {values, vectors}. */
  function eigSym3(Ain) {
    const A = Ain.map(r => r.slice());
    let V = eye(1);
    for (let sweep = 0; sweep < 60; sweep++) {
      const off = A[0][1] ** 2 + A[0][2] ** 2 + A[1][2] ** 2;
      if (off < 1e-22 * (A[0][0] ** 2 + A[1][1] ** 2 + A[2][2] ** 2 + 1e-300)) break;
      for (const [p, q] of [[0, 1], [0, 2], [1, 2]]) {
        if (Math.abs(A[p][q]) < 1e-300) continue;
        const theta = (A[q][q] - A[p][p]) / (2 * A[p][q]);
        const t = Math.sign(theta || 1) / (Math.abs(theta) + Math.sqrt(theta * theta + 1));
        const c = 1 / Math.sqrt(t * t + 1), s = t * c;
        for (let k = 0; k < 3; k++) { // A = Jᵀ A J
          const akp = A[k][p], akq = A[k][q];
          A[k][p] = c * akp - s * akq; A[k][q] = s * akp + c * akq;
        }
        for (let k = 0; k < 3; k++) {
          const apk = A[p][k], aqk = A[q][k];
          A[p][k] = c * apk - s * aqk; A[q][k] = s * apk + c * aqk;
        }
        for (let k = 0; k < 3; k++) {
          const vkp = V[k][p], vkq = V[k][q];
          V[k][p] = c * vkp - s * vkq; V[k][q] = s * vkp + c * vkq;
        }
      }
    }
    const pairs = [0, 1, 2].map(i => ({ value: A[i][i], vector: normalize([V[0][i], V[1][i], V[2][i]]) }));
    pairs.sort((a, b) => a.value - b.value);
    return { values: pairs.map(p => p.value), vectors: pairs.map(p => p.vector) };
  }

  // ------------------------------------------------------------- hole layout
  /** Point on the sphere at grip coordinates (right, up) — inverse of measureInGrip. */
  /**
   * Point of the grip layout: walk `up` along the grip centerline (GC → fingers),
   * then `right` along the great circle perpendicular to the centerline at that
   * point. Holes in one row are then exactly `bridge` apart where they sit
   * (walking sideways first and then "up" toward the pole would narrow the bridge).
   */
  function gripPoint(frame, right, up, R) {
    const row = L.step(frame.center, frame.up, up, R);
    if (Math.abs(right) < 1e-12) return row;
    const along = normalize(sub(frame.up, scale(row, dot(frame.up, row)))); // centerline direction at the row
    let lateral = normalize(cross(along, row));
    if (dot(lateral, frame.right) < 0) lateral = scale(lateral, -1);
    return L.step(row, lateral, right, R);
  }

  /**
   * Gripping holes for a conventional/fingertip grip. Pitches are optional
   * (g.thumbPitchFwd, g.middlePitchLat, ...); without them the axes are radial.
   * Finger holes: middle finger on the non-dominant side, ring finger on the
   * dominant side (seen from outside, fingers up). GC is midway between the
   * front edges, using the average of the two spans (USBC).
   */
  function gripHoles(layout, g = DEFAULT_GRIP) {
    if (g && g.spec === 2) return gripHolesFromSheet(layout, g);
    const R = layout.radius, F = layout.gripFrame;
    const s = layout.handedness === "left" ? -1 : 1;
    const spanAvg = (g.spanMiddle + g.spanRing) / 2;
    const thumbEdge = -spanAvg / 2;
    const ringDia = g.ringDia || g.fingerDia, ringDepth = g.ringDepth || g.fingerDepth;
    const dx1 = g.bridge / 2 + g.fingerDia / 2, dx2 = g.bridge / 2 + ringDia / 2;
    const defs = [
      { name: "thumb", label: "親指", right: 0, up: thumbEdge - g.thumbDia / 2, dia: g.thumbDia, depth: g.thumbDepth },
      { name: "middle", label: "中指", right: -s * dx1, up: thumbEdge + g.spanMiddle + g.fingerDia / 2, dia: g.fingerDia, depth: g.fingerDepth },
      { name: "ring", label: "薬指", right: s * dx2, up: thumbEdge + g.spanRing + ringDia / 2, dia: ringDia, depth: ringDepth }
    ];
    const pts = defs.map(d => gripPoint(F, d.right, d.up, R));
    const tangent = (at, v) => { const t = sub(v, scale(at, dot(v, at))); const n = Math.hypot(...t); return n > 1e-12 ? scale(t, 1 / n) : [0, 0, 0]; };
    const pitchRad = inch => Math.asin(Math.max(-1, Math.min(1, (+inch || 0) / R)));
    return defs.map((d, i) => {
      const center = pts[i];
      // Pitch (in) = how far the hole axis misses the ball center; angle = asin(pitch / R).
      // Forward (+) tilts toward the palm (thumb: toward GC, fingers: toward the thumb);
      // lateral (+) tilts toward the bowler's handed side.
      const fwd = pitchRad(g[d.name + "PitchFwd"]), lat = pitchRad(g[d.name + "PitchLat"]);
      let axis = scale(center, -1);
      if (fwd || lat) {
        const palm = tangent(center, sub(i === 0 ? F.center : pts[0], center));
        const hand = tangent(center, scale(F.right, s));
        axis = normalize(add(axis, add(scale(palm, Math.tan(fwd)), scale(hand, Math.tan(lat)))));
      }
      return { ...d, center, axis, pitchFwd: +g[d.name + "PitchFwd"] || 0, pitchLat: +g[d.name + "PitchLat"] || 0 };
    });
  }

  /**
   * Gripping holes from a measure sheet (MeasureSheet.gripSpec). Definitions:
   *  - span: straight distance from the thumb's inner-diameter edge to the finger
   *    hole's edge, both on the side facing each other. g.spanMode "e2e" (edge to
   *    edge): the finger opening (grip outer diameter, or the bare diameter);
   *    "e2g" (edge to grip): the grip's gripping edge (inner diameter + inner-shape
   *    lift). An oval thumb cut toward the fingers moves the thumb edge forward;
   *  - bridge: shortest distance between the two finger openings;
   *  - the grip center lies midway along the main (middle-finger) span;
   *  - without a thumb hole the finger centers sit at their reference-line offsets.
   * Finger positions are solved on the sphere so these distances hold exactly.
   */
  function gripHolesFromSheet(layout, g) {
    const R = layout.radius, F = layout.gripFrame;
    const s = layout.handedness === "left" ? -1 : 1;
    const H = g.holes, M = H.middle, Q = H.ring, T = g.hasThumb ? H.thumb : null;
    const P = (right, up) => gripPoint(F, right, up, R);
    const tangent = (at, v) => { const t = sub(v, scale(at, dot(v, at))); const n = Math.hypot(...t); return n > 1e-12 ? scale(t, 1 / n) : [0, 0, 0]; };
    const edgeToward = (c, target, r) => L.step(c, tangent(c, target), r, R);
    const chord = (a, b) => norm(sub(a, b)) * R;
    const e2g = g.spanMode === "e2g";
    // Edges are the reach of the opening (the top section of the hole: bits, oval)
    // toward the other hole, in the hole plane (x = handed side, y = up the sheet).
    const local = (c, target) => { const v = tangent(c, target); return [dot(v, tangent(c, scale(F.right, s))), dot(v, tangent(c, F.up))]; };
    const reach = (h, c, target, round) => {
      const top = h.sections && h.sections[0];
      if (!top) return round;
      const [ux, uy] = local(c, target), n = Math.hypot(ux, uy) || 1;
      return supportOf(top.shapes, ux / n, uy / n);
    };
    const gripped = h => h.insertLen > 0 && h.innerDia < h.drillDia;
    const fEdgeAt = (h, c, target, mode = e2g) => {
      if (gripped(h)) return mode ? reach(h, c, target, h.innerDia / 2) - (h.lift || 0) : h.drillDia / 2;
      return reach(h, c, target, h.drillDia / 2);
    };
    const tEdge = (tc, target) => (T ? reach(T, tc, target, T.innerDia / 2) : 0);
    const pos = {
      middle: { right: -s * (g.bridge / 2 + M.drillDia / 2), up: T ? g.middleSpan / 2 + M.drillDia / 2 : M.noThumbOffset || 0 },
      ring: { right: s * (g.bridge / 2 + Q.drillDia / 2), up: T ? g.middleSpan / 2 + Q.drillDia / 2 : Q.noThumbOffset || 0 }
    };
    const thumbC = T ? P(0, -g.middleSpan / 2 - T.innerDia / 2) : null; // on the centerline (before any offset)
    const bisect = (f, lo, hi, target) => { // f increasing
      if (f(lo) > target) return lo;
      if (f(hi) < target) return hi;
      for (let i = 0; i < 40; i++) { const mid = (lo + hi) / 2; if (f(mid) < target) lo = mid; else hi = mid; }
      return (lo + hi) / 2;
    };
    const spanOf = (name, up) => {
      const h = H[name], c = P(pos[name].right, up);
      const a = edgeToward(thumbC, c, tEdge(thumbC, c));
      return chord(a, edgeToward(c, a, fEdgeAt(h, c, a)));
    };
    const bridgeOf = k => {
      const cm = P(-s * (k + M.drillDia / 2), pos.middle.up), cr = P(s * (k + Q.drillDia / 2), pos.ring.up);
      return chord(edgeToward(cm, cr, M.drillDia / 2), edgeToward(cr, cm, Q.drillDia / 2));
    };
    for (let it = 0; it < 3; it++) {
      if (T) {
        pos.middle.up = bisect(u => spanOf("middle", u), -g.middleSpan / 2 + 0.1, R * 1.4, g.middleSpan);
        pos.ring.up = bisect(u => spanOf("ring", u), -g.middleSpan / 2 + 0.1, R * 1.4, g.ringSpan);
      }
      const k = bisect(bridgeOf, 0, 2, g.bridge);
      pos.middle.right = -s * (k + M.drillDia / 2);
      pos.ring.right = s * (k + Q.drillDia / 2);
    }
    // Pinky hole: outside the ring finger, `gap` from the ring opening, `span` from the thumb.
    const K = H.pinky;
    if (K) {
      const rc = () => P(pos.ring.right, pos.ring.up);
      pos.pinky = { right: pos.ring.right + s * (Q.drillDia / 2 + K.gap + K.drillDia / 2), up: T ? pos.ring.up - 0.5 : K.noThumbOffset || 0 };
      const gapOf = r => { const c = P(r, pos.pinky.up), q = rc(); return chord(edgeToward(q, c, Q.drillDia / 2), edgeToward(c, q, K.drillDia / 2)); };
      const spanP = up => { const c = P(pos.pinky.right, up), a = edgeToward(thumbC, c, tEdge(thumbC, c)); return chord(a, edgeToward(c, a, fEdgeAt(K, c, a))); };
      for (let it = 0; it < 24; it++) {
        const r0 = pos.ring.right;
        pos.pinky.right = s > 0 ? bisect(gapOf, r0, r0 + 3, K.gap) : -bisect(r => gapOf(-r), -r0, -r0 + 3, K.gap);
        if (T) pos.pinky.up = bisect(spanP, -g.middleSpan / 2 + 0.1, R * 1.4, K.span);
      }
    }
    // Thumb offset: the spans above are laid out from the centerline thumb; the
    // thumb is then moved sideways (+ = toward the bowler's handed side).
    const thumbAt = T && T.offset ? P(s * T.offset, -g.middleSpan / 2 - T.innerDia / 2) : thumbC;
    const defs = [];
    if (T) defs.push({ name: "thumb", label: "親指", h: T, center: thumbAt });
    defs.push({ name: "middle", label: "中指", h: M, center: P(pos.middle.right, pos.middle.up) });
    defs.push({ name: "ring", label: "薬指", h: Q, center: P(pos.ring.right, pos.ring.up) });
    if (K) defs.push({ name: "pinky", label: "小指", h: K, center: P(pos.pinky.right, pos.pinky.up) });
    const pitchRad = inch => Math.asin(Math.max(-1, Math.min(1, (+inch || 0) / R)));
    let out = defs.map(d => {
      const { center, h } = d;
      const fwd = pitchRad(h.pitchFwd), lat = pitchRad(h.pitchLat);
      let axis = scale(center, -1);
      if (fwd || lat) {
        const palm = tangent(center, sub(d.name === "thumb" || !thumbAt ? F.center : thumbAt, center));
        const hand = tangent(center, scale(F.right, s));
        axis = normalize(add(axis, add(scale(palm, Math.tan(fwd)), scale(hand, Math.tan(lat)))));
      }
      return { name: d.name, label: d.label, center, axis, dia: h.drillDia, innerDia: h.innerDia, insertLen: h.insertLen,
        insertDensity: g.insertDensity, depth: h.depth, gripType: h.type, gripLabel: h.label, pitchFwd: h.pitchFwd, pitchLat: h.pitchLat,
        sections: h.sections, sectionsIn: h.sectionsIn, shaped: !!h.shaped, oval: h.oval, dd: h.dd, gripEdge: h.gripEdge, lift: h.lift || 0, offset: h.offset || 0,
        ...(d.name === "thumb" ? { sheetCenter: thumbC } : {}) };
    });
    // Grip center by definition: midpoint of the grip line (thumb-hole center → midpoint
    // of the middle and ring holes); without a thumb hole, the center of the bridge.
    // The holes were laid out around F.center; move them rigidly so that the defined
    // GC lands on the layout's GC and the grip line on its centerline.
    // Spans: as on the sheet (from the centerline thumb) and as drilled (from the moved thumb).
    if (T) {
      const spanFrom = (tc, h, mode) => { const a = edgeToward(tc, h.center, tEdge(tc, h.center)); return chord(a, edgeToward(h.center, a, fEdgeAt({ ...h, drillDia: h.dia }, h.center, a, mode))); };
      out = out.map(h => (h.name === "thumb" ? h : { ...h, span: {
        mode: e2g ? "e2g" : "e2e", sheet: spanFrom(thumbC, h, e2g), actual: spanFrom(thumbAt, h, e2g),
        e2e: { sheet: spanFrom(thumbC, h, false), actual: spanFrom(thumbAt, h, false) },
        e2g: { sheet: spanFrom(thumbC, h, true), actual: spanFrom(thumbAt, h, true) } } }));
    }
    const gc = gripCenterOf(out, g.gcFingers);
    const up0 = gc.up || tangent(gc.center, F.up);
    const Mrot = frameMap([gc.center, up0], [F.center, F.up]);
    out = out.map(h => ({ ...h, center: normalize(mvec(Mrot, h.center)), axis: normalize(mvec(Mrot, h.axis)),
      ...(h.sheetCenter ? { sheetCenter: normalize(mvec(Mrot, h.sheetCenter)) } : {}) }));
    return out.map(h => ({ ...h, ...holePlane(h.axis, F, s) }));
  }


  /**
   * Marking plan (作図) from the Dual Angle layout: the GC and the centerline the
   * layout gives are taken as the defined grip center and grip line, and every
   * hole center is given as distances measured on the surface from the GC:
   * along the centerline (+ toward the fingers) and across it (+ toward the
   * bowler's handed side). Also the center-to-center distances to set on a
   * divider, and the spans to check afterwards. With an offset thumb the grip line
   * of the sheet layout (centerline thumb) and the drilled one differ: `tilt` is the
   * angle between them and `gcShift` how far the GC moved.
   */
  function markingPlan(holes, layout) {
    const R = layout.radius, F = layout.gripFrame, s = layout.handedness === "left" ? -1 : 1;
    let n = normalize(cross(F.center, F.up));
    if (dot(n, F.right) < 0) n = scale(n, -1);
    const coords = p => {
      const k = dot(p, n), foot = normalize(sub(p, scale(n, k)));
      return { along: Math.atan2(dot(foot, F.up), dot(foot, F.center)) * R, across: s * Math.asin(Math.max(-1, Math.min(1, k))) * R };
    };
    const chord = (a, b) => norm(sub(a, b)) * R;
    const by = Object.fromEntries(holes.map(h => [h.name, h]));
    const T = by.thumb;
    const rows = holes.map(h => ({ name: h.name, label: h.label, ...coords(h.center), dia: h.dia,
      fromThumb: T && h !== T ? chord(T.center, h.center) : null, span: h.span || null }));
    const pairs = [];
    const pair = (a, b, label) => { if (by[a] && by[b]) { const c = chord(by[a].center, by[b].center); pairs.push({ a, b, label, centers: c, edges: c - (by[a].dia + by[b].dia) / 2 }); } };
    pair("middle", "ring", "ブリッジ（中指–薬指）");
    pair("ring", "pinky", "薬指–小指ブリッジ");
    let tilt = 0, gcShift = null;
    if (T && T.sheetCenter) {
      const fm = coords(fingerMid(holes)), st = coords(T.sheetCenter);
      tilt = Math.atan2(fm.across - st.across, fm.along - st.along) * 180 / Math.PI;
      const sheetGc = normalize(add(T.sheetCenter, fingerMid(holes)));
      gcShift = { ...coords(sheetGc), dist: L.arc(sheetGc, F.center, R) };
    }
    return { rows, pairs, tilt, gcShift, gc: coords(F.center) };
  }

  /** Midpoint of the finger holes that define the grip line ("mr" = middle + ring). */
  function fingerMid(holes, which = "mr") {
    const f = holes.filter(h => h.name === "middle" || h.name === "ring" || (which === "all" && h.name === "pinky"));
    return normalize(f.reduce((a, h) => add(a, h.center), [0, 0, 0]));
  }
  /**
   * Grip center of a set of holes: {center, up (unit tangent along the grip line
   * toward the fingers, null without a thumb), fingerMid, thumb}.
   */
  function gripCenterOf(holes, which = "mr") {
    const B = fingerMid(holes, which), t = holes.find(h => h.name === "thumb");
    if (!t) return { center: B, up: null, fingerMid: B, thumb: null };
    const c = normalize(add(t.center, B));
    const u = sub(B, scale(c, dot(B, c)));
    return { center: c, up: normalize(u), fingerMid: B, thumb: t.center };
  }
  /** Rotation taking the tangent frame (point a, tangent ua) to (point b, tangent ub). */
  function frameMap([a, ua], [b, ub]) {
    const A = [a, ua, cross(a, ua)], B = [b, ub, cross(b, ub)];
    const M = zero3();
    for (let k = 0; k < 3; k++) for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) M[i][j] += B[k][i] * A[k][j];
    return M;
  }
  /** Spans of sheet holes: {middle: {sheet, actual}, ...} (null without a thumb hole). */
  function gripSpans(holes) {
    const out = {};
    for (const h of holes) if (h.span) out[h.name] = h.span;
    return Object.keys(out).length ? out : null;
  }

  /**
   * Mass properties of a cylindrical hole (diameter, depth measured along the
   * axis from the surface at the hole center), clipped to the sphere.
   * Midpoint quadrature in cylindrical coordinates.
   */
  function holeMassProps(hole, R, densityGcc, n = { r: 8, t: 32, z: 32 }, rMin = 0) {
    const rho = densityGcc * CC_PER_IN3 / G_PER_OZ; // oz / in³
    const c = scale(hole.center, R);
    const a = normalize(hole.axis);
    const helper = Math.abs(a[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
    const e1 = normalize(cross(a, helper)), e2 = cross(a, e1);
    const rad = hole.dia / 2, z0 = hole.from || 0;
    const dr = (rad - rMin) / n.r, dt = 2 * Math.PI / n.t, dz = (hole.depth - z0) / n.z;
    let m = 0, S = [0, 0, 0], J = zero3(), V = 0;
    for (let i = 0; i < n.r; i++) {
      const r = rMin + (i + 0.5) * dr;
      for (let j = 0; j < n.t; j++) {
        const th = (j + 0.5) * dt;
        const radial = add(scale(e1, r * Math.cos(th)), scale(e2, r * Math.sin(th)));
        for (let k = 0; k < n.z; k++) {
          const p = add(add(c, scale(a, z0 + (k + 0.5) * dz)), radial);
          if (norm(p) > R) continue; // outside the ball: nothing to remove
          const dV = r * dr * dt * dz;
          const dm = rho * dV;
          V += dV; m += dm;
          S = add(S, scale(p, dm));
          J = madd(J, pointInertia(p, dm));
        }
      }
    }
    return { volume: V, mass: m, first: S, inertia: J };
  }


  // Hole sections (MeasureSheet.sectionsOf): union of slots in the hole plane.
  function inShapes(shapes, x, y) {
    for (const s of shapes) {
      const px = x - s.cx - s.ax, py = y - s.cy - s.ay, vx = s.bx - s.ax, vy = s.by - s.ay, L2 = vx * vx + vy * vy;
      const t = L2 > 0 ? Math.max(0, Math.min(1, (px * vx + py * vy) / L2)) : 0;
      const dx = px - t * vx, dy = py - t * vy;
      if (dx * dx + dy * dy <= s.r * s.r) return true;
    }
    return false;
  }
  function supportOf(shapes, ux, uy) {
    let m = -Infinity;
    for (const s of shapes) m = Math.max(m, (s.cx + s.ax) * ux + (s.cy + s.ay) * uy + s.r, (s.cx + s.bx) * ux + (s.cy + s.by) * uy + s.r);
    return m;
  }

  /**
   * The hole's own plane, perpendicular to its axis: ex toward the bowler's handed
   * side, ey up the sheet (toward the fingers), as the measure sheet draws it.
   */
  function holePlane(axis, F, s) {
    const a = normalize(axis);
    let ex = sub(scale(F.right, s), scale(a, dot(scale(F.right, s), a)));
    ex = normalize(ex);
    let ey = cross(a, ex);
    if (dot(ey, F.up) < 0) ey = scale(ey, -1);
    return { ex, ey };
  }
  /** Section of a shaped hole at depth z (null past the bottom). */
  function sectionAt(sections, z) {
    for (const sc of sections) if (z > sc.from - 1e-12 && z <= sc.to + 1e-12) return sc;
    return null;
  }
  /**
   * Mass properties of a region of a hole by a grid in its plane: points
   * c + ex·x + ey·y + a·z with inside(x, y, z), clipped to the sphere.
   */
  function gridMassProps(h, R, densityGcc, inside, ext, z0, z1, n = 40, nz = 24) {
    const rho = densityGcc * CC_PER_IN3 / G_PER_OZ;
    const c = scale(h.center, R), a = normalize(h.axis), ex = h.ex, ey = h.ey;
    const dx = 2 * ext / n, dz = (z1 - z0) / nz, dV = dx * dx * dz, dm = rho * dV;
    let m = 0, V = 0, S = [0, 0, 0], J = zero3();
    for (let k = 0; k < nz; k++) {
      const z = z0 + (k + 0.5) * dz;
      for (let i = 0; i < n; i++) {
        const x = -ext + (i + 0.5) * dx;
        for (let j = 0; j < n; j++) {
          const y = -ext + (j + 0.5) * dx;
          if (!inside(x, y, z)) continue;
          const p = add(add(add(c, scale(a, z)), scale(ex, x)), scale(ey, y));
          if (norm(p) > R) continue;
          V += dV; m += dm; S = add(S, scale(p, dm)); J = madd(J, pointInertia(p, dm));
        }
      }
    }
    return { volume: V, mass: m, first: S, inertia: J };
  }
  const extentOf = sections => {
    let e = 0;
    for (const sc of sections) for (const s of sc.shapes) e = Math.max(e, Math.hypot(s.cx + s.ax, s.cy + s.ay) + s.r, Math.hypot(s.cx + s.bx, s.cy + s.by) + s.r);
    return e;
  };

  // ------------------------------------------------------------- drilled ball
  /**
   * @param {object} o
   *  layout        result of calculateDualAngleLayout
   *  frame         principal frame {low, mid, high} (ball frame) of the undrilled ball
   *  rgLow, differential, intermediateDifferential   (in) undrilled specs
   *  weightLb      undrilled weight
   *  topWeightOz   undrilled static weight, acting toward the CG mark
   *  densityGcc    density of the material removed by the holes (g/cm³)
   *  grip          hole geometry (DEFAULT_GRIP)
   *  extraHoles    optional additional holes [{name, center, axis, dia, depth}]
   */
  function computeHoles(o) {
    const R = o.layout.radius;
    return [...gripHoles(o.layout, o.grip || DEFAULT_GRIP), ...(o.extraHoles || [])].map(h => {
      // Shaped holes (double drill / oval) are integrated over their real section
      // (grid in the hole plane). Bare: cut in the ball. With an insert: the ball is
      // bored at the insert's outer diameter and the insert puts back everything
      // in its length that is not the finger hole.
      const add3 = (A, B, k = 1) => { A.mass += k * B.mass; A.volume += k * B.volume; A.first = add(A.first, scale(B.first, k)); A.inertia = madd(A.inertia, B.inertia, k); return A; };
      const shaped = h.shaped && h.sections && h.ex;
      const ins = h.insertLen > 0 && h.innerDia < h.dia;
      let props;
      if (shaped && !ins) {
        const sc = h.sections, ext = extentOf(sc);
        props = gridMassProps(h, R, o.densityGcc, (x, y, z) => { const q = sectionAt(sc, z); return !!q && inShapes(q.shapes, x, y); }, ext, 0, h.depth);
      } else props = holeMassProps(h, R, o.densityGcc);
      if (ins) {
        let back;
        if (shaped) {
          const sc = h.sections, rb = h.dia / 2, L = Math.min(h.insertLen, h.depth);
          back = gridMassProps(h, R, h.insertDensity || 1.15, (x, y, z) => { if (x * x + y * y > rb * rb) return false; const q = sectionAt(sc, z); return !(q && inShapes(q.shapes, x, y)); }, rb, 0, L);
        } else back = holeMassProps({ ...h, depth: h.insertLen }, R, h.insertDensity || 1.15, { r: 4, t: 32, z: 16 }, h.innerDia / 2);
        props.insert = back;
        add3(props, back, -1);
      }
      return { ...h, props };
    });
  }
  function drilledProperties(o) {
    const lay = o.layout, R = lay.radius, F = o.frame;
    const M0 = o.weightLb * OZ_PER_LB;
    const mom = L.principalMoments({ rgLow: o.rgLow, differential: o.differential, intermediateDifferential: o.intermediateDifferential || 0 });
    let I = zero3();
    for (const [axis, k2] of [[F.low, mom.low], [F.mid, mom.mid], [F.high, mom.high]]) I = madd(I, outer(axis, axis), M0 * k2);
    const I0 = I.map(r => r.slice());

    // Undrilled static moment: a scale reading of W oz ↔ torque W·R (oz·in).
    let S = lay.cg ? scale(lay.cg, (o.topWeightOz || 0) * R) : [0, 0, 0];
    const S0 = S.slice();

    const holes = o.holesPrecomputed || computeHoles(o);
    let M = M0;
    for (const h of holes) {
      M -= h.props.mass;
      S = sub(S, h.props.first);
      I = madd(I, h.props.inertia, -1);
    }
    const c = scale(S, 1 / M); // CG offset from the geometric center (in)
    // Parallel-axis shift to the drilled CG (the swing measures about the CG).
    const Icg = madd(I, pointInertia(c, M), -1);
    const eig = eigSym3(Icg);
    const rg = eig.values.map(v => Math.sqrt(v / M));
    // Orient eigenvectors to the nearest undrilled marks.
    const orient = (v, ref) => (dot(v, ref) >= 0 ? v : scale(v, -1));
    const low = orient(eig.vectors[0], lay.pin);
    const highRef = lay.psa || lay.pap;
    const high = orient(eig.vectors[2], highRef);
    const mid = eig.vectors[1];

    const rgAbout = u => Math.sqrt(dot(u, mvec(Icg, u)) / M);
    const rgAbout0 = u => Math.sqrt(dot(u, mvec(I0, u)) / M0);

    // Static weights (USBC "Balance"), positive toward: grip side / PAP side / fingers.
    const s = lay.handedness === "left" ? -1 : 1;
    const GF = lay.gripFrame;
    const w = u => dot(S, u) / R;
    const w0 = u => dot(S0, u) / R;
    const axes = { top: GF.outward, side: scale(GF.right, s), finger: GF.up };
    const staticWeights = { top: w(axes.top), side: w(axes.side), finger: w(axes.finger) };
    const staticBefore = { top: w0(axes.top), side: w0(axes.side), finger: w0(axes.finger) };

    const warnings = [];
    const limits = L.balanceLimits(o.weightLb);
    const names = { top: "トップウェイト", side: "サイドウェイト", finger: "フィンガー/サムウェイト" };
    for (const k of Object.keys(staticWeights)) {
      if (Math.abs(staticWeights[k]) > limits[k] + 1e-9)
        warnings.push({ level: "warn", code: "balance-" + k, text: `ドリル後の${names[k]} ${staticWeights[k].toFixed(2)} oz がUSBC上限 ±${limits[k]} oz（${o.weightLb} lb）を超えます（バランスホールは禁止）` });
    }
    if (o.weightLb >= 10 && (o.topWeightOz || 0) > USBC_DRILL.undrilledTopWeightMaxOz)
      warnings.push({ level: "warn", code: "topweight", text: `ドリル前トップウェイト ${o.topWeightOz} oz がUSBC上限 5 oz を超えています` });
    if (holes.length > USBC_DRILL.gripHolesMax)
      warnings.push({ level: "warn", code: "holeCount", text: "グリップ穴はUSBCで5個までです" });
    for (const h of holes) {
      if (h.dia > USBC_DRILL.holeDiaMax + 1e-9) warnings.push({ level: "warn", code: "holeDia", text: `${h.label || h.name}の径 ${L.formatInches(h.dia)} がUSBC上限 1-9/16″ を超えます` });
      if (h.depth > USBC_DRILL.holeDepthMax + 1e-9) warnings.push({ level: "warn", code: "holeDepth", text: `${h.label || h.name}の深さ ${L.formatInches(h.depth)} がUSBC上限 4-1/2″ を超えます` });
    }
    // Overlapping holes (surface distance between centers < sum of radii + 1/8" wall)
    for (let i = 0; i < holes.length; i++) for (let j = i + 1; j < holes.length; j++) {
      const d = L.arc(holes[i].center, holes[j].center, R);
      if (d < (holes[i].dia + holes[j].dia) / 2 + 0.125)
        warnings.push({ level: "warn", code: "holeOverlap", text: `${holes[i].label}と${holes[j].label}の穴の間隔が1/8″未満です` });
    }

    const before = { low: mom.rg.low, mid: mom.rg.mid, high: mom.rg.high, diff: o.differential, intDiff: o.intermediateDifferential || 0, rgPap: rgAbout0(lay.pap) };
    const after = { low: rg[0], mid: rg[1], high: rg[2], diff: rg[2] - rg[0], intDiff: rg[2] - rg[1], rgPap: rgAbout(lay.pap) };

    return {
      massBefore: M0, massAfter: M, removed: M0 - M,
      holes: holes.map(h => ({ name: h.name, label: h.label, center: h.center, axis: h.axis, dia: h.dia, span: h.span, offset: h.offset || 0, oval: h.oval, dd: h.dd, gripEdge: h.gripEdge, sheetCenter: h.sheetCenter, sections: h.sections, sectionsIn: h.sectionsIn, shaped: !!h.shaped, ex: h.ex, ey: h.ey, innerDia: h.innerDia ?? h.dia, insertLen: h.insertLen || 0,
        gripType: h.gripType, gripLabel: h.gripLabel, depth: h.depth, volume: h.props.volume, mass: h.props.mass, pitchFwd: h.pitchFwd, pitchLat: h.pitchLat })),
      inertia: Icg, inertiaBefore: I0, cgOffset: c, balanceLimits: limits, holesPrecomputed: holes,
      frame: { low, mid, high },
      before, after,
      pinShift: L.arc(low, lay.pin, R),
      psaShift: lay.psa ? L.arc(high, lay.psa, R) : null,
      staticWeights, staticBefore,
      warnings
    };
  }

  /**
   * USBC Bowling Technology Study: rev rate follows constant rotational energy,
   * E = ½ I ω² → ω ∝ 1 / RG (same ball weight).
   */
  function revRateForRg(rpmRef, rgRef, rg) { return rpmRef * rgRef / rg; }

  /**
   * Effect of USBC mark tolerances. The driller lays out from the marks, but the
   * true low-RG axis may lie anywhere within `pinRadius` (USBC 1") of the pin and
   * the true high-RG axis within `psaRadius` (USBC 1.5") of the PSA mark. This
   * sweeps the true axes over those discs (rings at full and half radius, `n`
   * directions each) and returns min / max of the quantities that set ball motion.
   *  o: drilledProperties inputs + { pin, psaMark, baseRef } marks (ball frame).
   */
  function markTolerance(o, { pinRadius = L.USBC.pinToLowRgAxisMax, psaRadius = L.USBC.psaToMarkMax, n = 12 } = {}) {
    const lay = o.layout, R = lay.radius;
    const holes = o.holesPrecomputed || computeHoles(o);
    const asym = !!o.psaMark;
    const pinCases = [[0, 0]], psaCases = [[0, 0]];
    for (const f of [0.5, 1]) for (let i = 0; i < n; i++) {
      pinCases.push([pinRadius * f, i * 360 / n]);
      if (asym) psaCases.push([psaRadius * f, i * 360 / n]);
    }
    const keys = ["pinPap", "psaPap", "rgPap", "diff", "intDiff", "migration", "pinBuffer"];
    const acc = Object.fromEntries(keys.map(k => [k, { min: Infinity, max: -Infinity, nominal: null }]));
    let worstPin = null;
    for (const [pe, pd] of pinCases) for (const [se, sd] of psaCases) {
      const frame = L.trueAxes({ pin: o.pin, psaMark: o.psaMark, baseRef: o.baseRef, radius: R, pinErr: pe, pinErrDeg: pd, psaErr: se, psaErrDeg: sd });
      const d = drilledProperties({ ...o, frame, holesPrecomputed: holes });
      const mom = L.principalMoments({ rgLow: d.after.low, differential: d.after.diff, intermediateDifferential: d.after.intDiff });
      const sp = L.spinDynamics(lay.pap, d.frame, mom, R);
      // Pin buffer against the true axis: distance of the true pin from the VAL great circle.
      const buf = Math.abs(Math.asin(Math.max(-1, Math.min(1, dot(d.frame.low, lay.valAxis.normal))))) * R;
      const v = {
        pinPap: L.arc(d.frame.low, lay.pap, R), psaPap: asym ? L.arc(d.frame.high, lay.pap, R) : null,
        rgPap: d.after.rgPap, diff: d.after.diff, intDiff: d.after.intDiff, migration: sp.migrationPerRev, pinBuffer: buf
      };
      for (const k of keys) {
        if (v[k] == null) continue;
        const a = acc[k];
        if (pe === 0 && se === 0) a.nominal = v[k];
        if (v[k] < a.min) a.min = v[k];
        if (v[k] > a.max) { a.max = v[k]; if (k === "migration") worstPin = { pinErr: pe, pinErrDeg: pd, psaErr: se, psaErrDeg: sd }; }
      }
    }
    for (const k of keys) if (acc[k].nominal == null) delete acc[k];
    return { ...acc, cases: pinCases.length * psaCases.length, pinRadius, psaRadius: asym ? psaRadius : null, worstFlare: worstPin };
  }

  return { USBC_DRILL, DEFAULT_GRIP, computeHoles, gripHolesFromSheet, holePlane, sectionAt, inShapes, supportOf, gripCenterOf, gripSpans, frameMap, markingPlan, markTolerance, OZ_PER_LB, G_PER_OZ, CC_PER_IN3, eigSym3, gripPoint, gripHoles, holeMassProps, drilledProperties, revRateForRg, pointInertia };
});
