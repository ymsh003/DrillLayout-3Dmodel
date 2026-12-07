/*
 * DrillLayout core — pure geometry & physics for the Dual Angle Layout Technique.
 *
 * No DOM access. Works as a classic <script> (exposes window.DrillLayout)
 * and as a CommonJS module (require('./js/layout-core.js')) for tests.
 *
 * Conventions (verified against MoRich "DUAL ANGLE LAYOUT TECHNIQUE" figures,
 * see docs/VERIFICATION.md):
 *   - All angles on the surface are measured in the tangent plane, viewed from
 *     OUTSIDE the ball. "ccw" = counter-clockwise as seen from outside.
 *   - Right-handed bowler (s = +1):
 *       pin->PAP line   = pin->PSA (or pin->CG) baseline rotated ccw by the drilling angle
 *       VAL "up" ray    = PAP->pin line rotated cw by the VAL angle
 *       grip center     = from PAP go "down" along the VAL, then toward the grip
 *                         (left for RH) along the midline (great circle ⟂ VAL)
 *   - Left-handed bowler (s = -1): the exact mirror image.
 *   - PAP horizontal  > 0 : toward the bowler's dominant side (right for RH, left for LH)
 *     PAP vertical    > 0 : "up" (toward the finger holes)
 *   - All distances are arc lengths on the sphere in inches.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.DrillLayout = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  // ---------------------------------------------------------------- constants
  /** Industry layout scales (Pro Sect etc.) assume a 27 in circumference. */
  const DEFAULT_CIRCUMFERENCE = 27.0;
  /** USBC Equipment Specifications Manual: diameter 8.500"–8.595" at manufacture. */
  /**
   * USBC Equipment Specifications and Certifications Manual (ball sections).
   * Physical specs apply at manufacture; RG, differential, COF and Ra apply to
   * balls of 13.00 lb or more.
   */
  const USBC = {
    weightMaxLb: 16.0,             // no minimum
    diameterMin: 8.5,
    diameterMax: 8.595,
    roundnessMaxTIR: 0.010,        // total indicator runout
    physicalSpecMinWeightLb: 13.0, // RG / differential / COF / Ra apply from 13.00 lb
    rgMin: 2.447,                  // any single ball, any axis
    rgMax: 2.813,
    rgAvgMin: 2.46,                // average within a weight class
    rgAvgMax: 2.8,
    differentialMax: 0.06,
    cofMax: 0.32,
    raMaxMicroIn: 65,
    topWeightMaxOz: 5,             // undrilled, balls of 10.00 lb and more
    densityMaxGcc: 3.80,           // any component
    psaMarkRequiredIntDiff: 0.010, // PSA mark required at ≥ 0.010"
    psaMarkOptionalIntDiff: 0.004, // optional 0.004"–0.009"
    psaMarkForbiddenIntDiff: 0.003,// must not be marked 0.000"–0.003"
    pinToLowRgAxisMax: 1.0,        // low-RG axis within a 1" radius of the pin centre (pancake cores excepted)
    psaToMarkMax: 1.5,             // high-RG axis within a 1.5" radius of the PSA mark
    gripExemptMaxLb: 12            // balls of 12 lb or less are exempt from the gripping-hole rule
  };
  /**
   * USBC balance limits (difference between halves of the drilled ball), by weight.
   * > 10 lb: top/bottom 3 oz, side 3 oz, thumb/finger 3 oz.
   * 8–10 lb: 2 oz, ¾ oz, ¾ oz.  < 8 lb: ¾ oz each.
   */
  function balanceLimits(weightLb) {
    if (weightLb > 10) return { top: 3, side: 3, finger: 3 };
    if (weightLb >= 8) return { top: 2, side: 0.75, finger: 0.75 };
    return { top: 0.75, side: 0.75, finger: 0.75 };
  }
  /** MoRich effective ranges. */
  const MORICH = {
    drillMin: 10, drillMax: 90,
    valMin: 20, valMax: 70,
    sumMin: 30, sumMax: 160,
    minPinOut: 1.5          // "works accurately for ALL bowling balls with the pin out at least 1½""
  };

  const DEG = Math.PI / 180;

  // ------------------------------------------------------------------ vectors
  const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const scale = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0]
  ];
  const norm = a => Math.hypot(a[0], a[1], a[2]);
  const normalize = a => {
    const n = norm(a);
    if (n < 1e-12) throw new Error("normalize: zero-length vector");
    return [a[0] / n, a[1] / n, a[2] / n];
  };
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

  /** Rodrigues rotation of v about unit axis u by angle (rad, right-hand rule). */
  function rotate(v, u, angle) {
    const c = Math.cos(angle), s = Math.sin(angle);
    return add(add(scale(v, c), scale(cross(u, v), s)), scale(u, dot(u, v) * (1 - c)));
  }

  function angleBetween(a, b) {
    return Math.atan2(norm(cross(a, b)), dot(a, b));
  }

  /** Spherical linear interpolation between unit vectors. */
  function slerp(a, b, t) {
    const w = angleBetween(a, b);
    if (w < 1e-9) return a.slice();
    const s = Math.sin(w);
    return normalize(add(scale(a, Math.sin((1 - t) * w) / s), scale(b, Math.sin(t * w) / s)));
  }

  // ------------------------------------------------------- sphere primitives
  function radiusFromCircumference(c) { return c / (2 * Math.PI); }

  /**
   * Angle at the PIN between PIN→MB and PIN→CG (degrees, 0–180) from the three
   * measured surface distances (spherical law of cosines). Lets a driller enter
   * a ball the way it is measured on the bench: PIN–CG, PIN–MB and CG–MB.
   * Returns NaN when the three distances cannot form a triangle.
   */
  function cgAngleFromDistances(pinToCg, pinToMb, cgToMb, R) {
    const a = pinToCg / R, b = pinToMb / R, c = cgToMb / R;
    if (Math.sin(a) < 1e-9 || Math.sin(b) < 1e-9) return NaN;
    const cosC = (Math.cos(c) - Math.cos(a) * Math.cos(b)) / (Math.sin(a) * Math.sin(b));
    if (cosC > 1 + 1e-6 || cosC < -1 - 1e-6) return NaN;
    return Math.acos(Math.max(-1, Math.min(1, cosC))) * 180 / Math.PI;
  }
  /** Inverse: CG–MB surface distance for a CG angle. */
  function cgToMbDistance(pinToCg, pinToMb, cgAngleDeg, R) {
    const a = pinToCg / R, b = pinToMb / R, C = cgAngleDeg * Math.PI / 180;
    const cosc = Math.cos(a) * Math.cos(b) + Math.sin(a) * Math.sin(b) * Math.cos(C);
    return Math.acos(Math.max(-1, Math.min(1, cosc))) * R;
  }

  /** Unit tangent at `from` pointing along the great circle toward `to`. */
  function tangentToward(from, to) {
    const t = sub(to, scale(from, dot(from, to)));
    if (norm(t) < 1e-10) throw new Error("tangentToward: points coincide or are antipodal");
    return normalize(t);
  }

  /** Walk `inches` of arc from unit point `from` along unit tangent `t`. */
  function step(from, t, inches, R) {
    const a = inches / R;
    return normalize(add(scale(from, Math.cos(a)), scale(t, Math.sin(a))));
  }

  /** Arc distance (in) between unit vectors. */
  function arc(a, b, R) { return angleBetween(a, b) * R; }

  /** Signed angle (deg) from tangent t1 to tangent t2 at surface point p, ccw from outside positive. */
  function signedAngle(p, t1, t2) {
    return Math.atan2(dot(p, cross(t1, t2)), dot(t1, t2)) / DEG;
  }

  /** Great-circle polyline from a to b (unit vectors). */
  function greatArc(a, b, n = 48) {
    const out = [];
    for (let i = 0; i <= n; i++) out.push(slerp(a, b, i / n));
    return out;
  }

  /** Polyline along a great circle from p, direction t, from arc s0 to s1 (inches). */
  function greatCirclePath(p, t, s0, s1, R, n = 64) {
    const out = [];
    for (let i = 0; i <= n; i++) out.push(step(p, t, s0 + (s1 - s0) * i / n, R));
    return out;
  }

  /** Small arc of radius r (in) around p from tangent t0 sweeping `deg` (ccw from outside). */
  function angleArc(p, t0, deg, r, R, n = 32) {
    const out = [];
    for (let i = 0; i <= n; i++) out.push(step(p, rotate(t0, p, deg * DEG * i / n), r, R));
    return out;
  }

  // ------------------------------------------------------------- ball marks
  /**
   * Build the undrilled ball's reference marks in the ball frame.
   * Ball frame: PIN = +Z. The PSA (asymmetric) / CG (symmetric) baseline leaves
   * the pin toward +X.
   *
   * @param {object} o
   * @param {"symmetric"|"asymmetric"} o.coreType
   * @param {number} o.radius                ball radius (in)
   * @param {number} o.pinToCg               PIN–CG distance, a.k.a. pin-out (in)
   * @param {number} [o.cgAngleDeg=0]        asymmetric only: angle at the pin from the
   *                                         pin→PSA line to the pin→CG line (ccw from outside)
   * @param {number} [o.pinToMb]             asymmetric only: PIN–MB (PSA marker) distance (in).
   *                                         Default = quarter circumference (= PSA itself).
   */
  function createBallMarks(o) {
    const R = o.radius;
    const pin = [0, 0, 1];
    const base = [1, 0, 0];
    const quarter = Math.PI * R / 2;
    const asym = o.coreType === "asymmetric";
    const cgDir = asym ? rotate(base, pin, (o.cgAngleDeg || 0) * DEG) : base;
    const cg = step(pin, cgDir, Math.max(0, o.pinToCg), R);
    // High-RG axis is orthogonal to the low-RG (pin) axis → 90° = ¼ circumference.
    const psa = asym ? step(pin, base, quarter, R) : null;
    const mb = asym ? step(pin, base, o.pinToMb == null ? quarter : o.pinToMb, R) : null;
    return { pin, cg, psa, mb };
  }

  // ------------------------------------------------------ Dual Angle layout
  /**
   * Reverse construction used by a ball driller: from the marks on the ball
   * (PIN, PSA or CG) build PAP, VAL, midline and the grip center (GC).
   *
   * Integration contract from SPECIFICATION.md. Vectors are unit directions
   * from the ball center; multiply by `radius` for positions in inches.
   */
  function calculateDualAngleLayout(p) {
    const R = p.radius || radiusFromCircumference(DEFAULT_CIRCUMFERENCE);
    const s = p.handedness === "left" ? -1 : 1;
    const pin = normalize(p.pin);
    const cg = p.cg ? normalize(p.cg) : null;
    const psa = p.psa ? normalize(p.psa) : (p.mb ? normalize(p.mb) : null);
    const asym = p.coreType === "asymmetric";
    const warnings = [];

    // Step 1 — baseline: pin→PSA (asymmetric) or pin→CG (symmetric).
    const baseRef = asym ? psa : cg;
    if (!baseRef) throw new Error(asym ? "asymmetric core needs psa or mb" : "symmetric core needs cg");
    const baseArc = arc(pin, baseRef, R);
    if (baseArc < 0.05) throw new Error("baseline reference coincides with the pin");
    const baseTangent = tangentToward(pin, baseRef);

    // Step 2 — drilling angle at the pin.
    const papTangentAtPin = rotate(baseTangent, pin, s * p.drillAngleDeg * DEG);

    // Step 3 — PAP on the pin→PAP line.
    const pap = step(pin, papTangentAtPin, p.pinPapInches, R);

    // Step 4 — VAL through PAP: PAP→pin line rotated toward the "up" ray.
    const toPin = p.pinPapInches > 1e-6 ? tangentToward(pap, pin) : scale(papTangentAtPin, -1);
    const valUp = rotate(toPin, pap, -s * p.valAngleDeg * DEG);
    const valNormal = normalize(cross(pap, valUp)); // normal of the VAL great circle (points "left")

    // Step 5 — grip center: down along VAL, then toward the grip along the midline.
    const midlineFoot = step(pap, scale(valUp, -1), p.papVerticalInches, R);
    const towardGrip = scale(valNormal, s); // left for RH, right for LH
    const gripCenter = step(midlineFoot, towardGrip, p.papHorizontalInches, R);

    // Grip frame at GC (as seen from outside, fingers up).
    const gripUp = normalize(cross(valNormal, midlineFoot)); // pole of the midline great circle
    const gripRight = normalize(cross(gripUp, gripCenter));
    const gripFrame = { center: gripCenter, up: gripUp, right: gripRight, outward: gripCenter };

    const measure = q => measureInGrip(q, gripFrame, R, s);

    // ---- derived quantities
    const d = {
      pinToPap: arc(pin, pap, R),
      pinToGc: arc(pin, gripCenter, R),
      papToGc: arc(pap, gripCenter, R),
      pinToCg: cg ? arc(pin, cg, R) : null,
      cgToPap: cg ? arc(cg, pap, R) : null,
      psaToPap: psa ? arc(psa, pap, R) : null,
      pinToPsa: psa ? arc(pin, psa, R) : null,
      // Storm "pin buffer": perpendicular distance from pin to the VAL great circle.
      pinBuffer: R * Math.asin(clamp(Math.abs(dot(pin, valNormal)), 0, 1)),
      angleSum: p.drillAngleDeg + p.valAngleDeg,
      pinInGrip: measure(pin),
      papInGrip: measure(pap),
      cgInGrip: cg ? measure(cg) : null,
      psaInGrip: psa ? measure(psa) : null,
      // Signed angles re-measured from the constructed geometry (self-check).
      drillAngleMeasured: s * signedAngle(pin, baseTangent, papTangentAtPin),
      valAngleMeasured: p.pinPapInches > 1e-6 ? -s * signedAngle(pap, tangentToward(pap, pin), valUp) : p.valAngleDeg
    };

    // ---- warnings against MoRich / USBC / geometric validity
    if (p.drillAngleDeg < MORICH.drillMin || p.drillAngleDeg > MORICH.drillMax)
      warnings.push({ level: "warn", code: "drillRange", text: `ドリリングアングルがMoRichの有効範囲 ${MORICH.drillMin}°–${MORICH.drillMax}° の外です` });
    if (p.valAngleDeg < MORICH.valMin || p.valAngleDeg > MORICH.valMax)
      warnings.push({ level: "warn", code: "valRange", text: `VALアングルがMoRichの有効範囲 ${MORICH.valMin}°–約${MORICH.valMax}° の外です` });
    if (d.angleSum < MORICH.sumMin || d.angleSum > MORICH.sumMax)
      warnings.push({ level: "warn", code: "sumRange", text: `2角の和 ${d.angleSum}° が推奨範囲 ${MORICH.sumMin}°–${MORICH.sumMax}° の外です` });
    if (!asym && cg && d.pinToCg < MORICH.minPinOut)
      warnings.push({ level: "warn", code: "pinOut", text: `PIN–CGが1½″未満です。MoRichはピンアウト1½″以上を前提としており、PIN→CG基準線の向きが不安定になります` });
    if (p.pinPapInches > Math.PI * R / 2 + 1e-9)
      warnings.push({ level: "info", code: "pinPapFar", text: "PIN–PAPが円周の1/4（90°）を超えています" });
    const pinOverGrip = d.pinInGrip;
    if (Math.abs(pinOverGrip.up) > 6 || Math.abs(pinOverGrip.over) > 7)
      warnings.push({ level: "info", code: "pinFar", text: "PINがグリップから大きく離れています（レイアウト入力を確認してください）" });

    return {
      radius: R, handedness: s > 0 ? "right" : "left", coreType: asym ? "asymmetric" : "symmetric",
      pin, cg, mb: p.mb ? normalize(p.mb) : null, psa,
      virtualMb: null, // kept for contract compatibility; MoRich defines no PSA for undrilled symmetric balls
      baseRef, baseTangent, papTangentAtPin,
      pap, valAxis: { up: valUp, normal: valNormal },
      midlineFoot, gripCenter, gripFrame,
      derived: d, warnings, measure
    };
  }

  /**
   * Grip coordinates of unit point q, measured the way a driller measures a PAP:
   *   up   = arc from the midline along a great circle ⟂ midline (through its pole)
   *   over = arc along the midline from GC to the foot of that perpendicular,
   *          positive toward the bowler's dominant side.
   */
  function measureInGrip(q, frame, R, s) {
    const u = clamp(dot(q, frame.up), -1, 1);
    const up = R * Math.asin(u);
    let foot = sub(q, scale(frame.up, u));
    const fn = norm(foot);
    if (fn < 1e-10) return { over: 0, up, right: 0 };
    foot = scale(foot, 1 / fn);
    const right = R * Math.atan2(dot(foot, frame.right), dot(foot, frame.center));
    return { over: s * right, up, right };
  }

  /**
   * Forward construction exactly as written in the MoRich procedure
   * (grip → PAP → VAL → pin → drilling angle → PSA/CG baseline). Used to
   * cross-check the reverse construction. Returns unit vectors in a grip
   * frame where GC = +Z, up = +Y, right = +X (seen from outside).
   */
  function constructFromGrip(o) {
    const R = o.radius;
    const s = o.handedness === "left" ? -1 : 1;
    const gc = [0, 0, 1], up = [0, 1, 0], right = [1, 0, 0];
    const foot = step(gc, scale(right, s), o.papHorizontalInches, R);
    const pap = step(foot, up, o.papVerticalInches, R);
    const valUp = tangentToward(pap, up); // the VAL runs through the midline pole
    const toPin = rotate(valUp, pap, s * o.valAngleDeg * DEG);
    const pin = step(pap, toPin, o.pinPapInches, R);
    const tPap = tangentToward(pin, pap);
    const base = rotate(tPap, pin, -s * o.drillAngleDeg * DEG);
    const ref = step(pin, base, o.refDistance, R);
    return { gc, pap, pin, ref };
  }

  // ------------------------------------------------------------------ physics
  /**
   * Principal moments from published RG specs (per unit mass, in²).
   * USBC: total differential = high − low; intermediate differential = high − intermediate.
   */
  function principalMoments({ rgLow, differential, intermediateDifferential = 0 }) {
    const high = rgLow + differential;
    const mid = high - intermediateDifferential;
    return { low: rgLow * rgLow, mid: mid * mid, high: high * high, rg: { low: rgLow, mid, high } };
  }

  /** Principal frame: low axis = pin, high axis = PSA (orthogonalised), mid = low × high. */
  function principalFrame(pin, psaHint) {
    const low = normalize(pin);
    let hint = psaHint;
    if (!hint || norm(cross(low, hint)) < 1e-6) hint = Math.abs(low[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
    const high = tangentToward(low, normalize(hint));
    const mid = normalize(cross(low, high));
    return { low, mid, high };
  }

  /**
   * True principal axes when the marks are off (USBC allows the low-RG axis up to
   * 1" from the pin centre and the high-RG axis up to 1.5" from the PSA mark).
   *  pinErr / pinErrDeg: distance (in) and direction of the true low-RG axis from
   *    the pin mark, the angle measured at the pin from the baseline (pin→PSA
   *    mark, or pin→CG for symmetric balls), counter-clockwise seen from outside.
   *  psaErr / psaErrDeg: the same for the true high-RG axis from the PSA mark,
   *    measured at the mark from the mark→pin line. The high axis is then
   *    orthogonalised to the true low axis (it is 90° from it by definition).
   * Returns a principal frame {low, mid, high}.
   */
  function trueAxes({ pin, psaMark, baseRef, radius: R, pinErr = 0, pinErrDeg = 0, psaErr = 0, psaErrDeg = 0 }) {
    let low = normalize(pin);
    if (pinErr > 0 && baseRef) low = step(low, rotate(tangentToward(low, baseRef), low, pinErrDeg * DEG), pinErr, R);
    let hint = null;
    if (psaMark) {
      hint = normalize(psaMark);
      if (psaErr > 0) hint = step(hint, rotate(tangentToward(hint, pin), hint, psaErrDeg * DEG), psaErr, R);
    } else if (baseRef) hint = baseRef;
    return principalFrame(low, hint);
  }

  function applyInertia(v, F, M) {
    return add(add(scale(F.low, M.low * dot(F.low, v)), scale(F.mid, M.mid * dot(F.mid, v))), scale(F.high, M.high * dot(F.high, v)));
  }

  /** Body-frame Euler equations, torque free: I ω' = (I ω) × ω. */
  function eulerRate(w, F, M) {
    const Iw = applyInertia(w, F, M);
    const t = cross(Iw, w);
    return add(add(scale(F.low, dot(F.low, t) / M.low), scale(F.mid, dot(F.mid, t) / M.mid)), scale(F.high, dot(F.high, t) / M.high));
  }

  /**
   * Instantaneous rigid-body quantities for spin about the PAP axis.
   *   angleOmegaL   : angle between ω and angular momentum L (deg)
   *   rgAboutPap    : radius of gyration about the PAP axis (in)
   *   migrationPerRev : torque-free drift of the spin axis over the ball surface
   *                     during one revolution (in). For an axially symmetric core
   *                     this equals π R sin(2θ) ΔI / I⊥ — maximal at θ = 45°
   *                     (pin–PAP = ⅛ circumference = 3⅜″ on a 27″ ball).
   */
  function spinDynamics(papDir, F, M, R) {
    const w = normalize(papDir);
    const L = applyInertia(w, F, M);
    const wd = eulerRate(w, F, M);
    const tangential = sub(wd, scale(w, dot(w, wd)));
    return {
      angleOmegaL: angleBetween(w, L) / DEG,
      rgAboutPap: Math.sqrt(dot(w, L)),
      migrationPerRev: 2 * Math.PI * R * norm(tangential)
    };
  }

  /** Torque-free polhode (body-frame path of the spin axis) from the PAP, RK4. */
  function polhode(papDir, F, M, revolutions = 40, stepsPerRev = 48) {
    let w = normalize(papDir);
    const h = 2 * Math.PI / stepsPerRev;
    const out = [w];
    const f = x => eulerRate(x, F, M);
    for (let i = 0; i < revolutions * stepsPerRev; i++) {
      const k1 = f(w);
      const k2 = f(add(w, scale(k1, h / 2)));
      const k3 = f(add(w, scale(k2, h / 2)));
      const k4 = f(add(w, scale(k3, h)));
      w = add(w, scale(add(add(k1, scale(k2, 2)), add(scale(k3, 2), k4)), h / 6));
      out.push(normalize(w));
    }
    return out;
  }

  /** Drift-per-revolution as a function of pin–PAP distance along the given pin tangent. */
  function flareCurve(pin, tangent, F, M, R, samples = 60) {
    const maxD = Math.PI * R / 2;
    const out = [];
    for (let i = 0; i <= samples; i++) {
      const dIn = maxD * i / samples;
      const pap = step(pin, tangent, dIn, R);
      out.push({ pinPap: dIn, ...spinDynamics(pap, F, M, R) });
    }
    return out;
  }

  // ------------------------------------------------------------ formatting
  function gcd(a, b) { return b ? gcd(b, a % b) : a; }

  /** 2.8125 → "2 13/16". Rounded to 1/16 in. */
  function formatInches(v, { unit = true, plus = false, den: D = 16 } = {}) {
    const neg = v < 0 && Math.round(Math.abs(v) * D) !== 0;
    const r = Math.round(Math.abs(v) * D);
    const whole = Math.floor(r / D);
    let num = r % D, den = D;
    let txt;
    if (num === 0) txt = `${whole}`;
    else {
      const g = gcd(num, den); num /= g; den /= g;
      txt = whole ? `${whole} ${num}/${den}` : `${num}/${den}`;
    }
    const sign = neg ? "−" : (plus && r !== 0 ? "+" : "");
    return sign + txt + (unit ? "″" : "");
  }

  /** Accepts "4 1/2", "4-1/2", "4.5", "4½", "-1/2", "4 1/2in", "4 1/2\"". Returns NaN if invalid. */
  function parseInches(text) {
    if (typeof text === "number") return text;
    let t = String(text).trim()
      .replace(/[″"”]|in(ch(es)?)?$/gi, "")
      .replace(/[−–—]/g, "-")
      .replace(/¼/g, " 1/4").replace(/½/g, " 1/2").replace(/¾/g, " 3/4")
      .replace(/⅛/g, " 1/8").replace(/⅜/g, " 3/8").replace(/⅝/g, " 5/8").replace(/⅞/g, " 7/8")
      .trim();
    let sign = 1;
    if (t.startsWith("-")) { sign = -1; t = t.slice(1).trim(); }
    else if (t.startsWith("+")) t = t.slice(1).trim();
    let m;
    if ((m = t.match(/^(\d+)(?:\s+|-)(\d+)\s*\/\s*(\d+)$/))) return sign * (+m[1] + +m[2] / +m[3]);
    if ((m = t.match(/^(\d+)\s*\/\s*(\d+)$/))) return sign * (+m[1] / +m[2]);
    if ((m = t.match(/^\d*\.?\d+$/))) return sign * parseFloat(t);
    return NaN;
  }

  return {
    // constants
    DEFAULT_CIRCUMFERENCE, USBC, MORICH, DEG, balanceLimits, trueAxes,
    // vectors & sphere
    vec: { add, sub, scale, dot, cross, norm, normalize, rotate, angleBetween, slerp, clamp },
    radiusFromCircumference, cgAngleFromDistances, cgToMbDistance, tangentToward, step, arc, signedAngle, greatArc, greatCirclePath, angleArc,
    // layout
    createBallMarks, calculateDualAngleLayout, measureInGrip, constructFromGrip,
    // physics
    principalMoments, principalFrame, applyInertia, eulerRate, spinDynamics, polhode, flareCurve,
    // formatting
    formatInches, parseInches
  };
});
