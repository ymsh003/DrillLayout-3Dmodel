/*
 * DrillLayout geometry core.
 *
 * Pure functions only: nothing in this file reads the DOM or draws.
 * Works both as a classic <script> (exposes window.DrillLayout) and as a
 * CommonJS module for Node tests (module.exports).
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.DrillLayout = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const R = 4.25;
  const EPS = 1e-9;
  const FIXED_PIN_DIRECTION = normalize([1.15, .82, 3.2]);
  const VIRTUAL_MB_DISTANCE = 6.5;

  // ---------- vector utilities ----------

  function length(p) {
    return Math.hypot(p[0], p[1], p[2]);
  }

  function normalize(p) {
    const len = length(p) || 1;
    return [p[0] / len, p[1] / len, p[2] / len];
  }

  function multiply(p, amount) {
    return [p[0] * amount, p[1] * amount, p[2] * amount];
  }

  function subtract(a, b) {
    return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  }

  function add(a, b) {
    return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
  }

  function cross(a, b) {
    return [
      a[1] * b[2] - a[2] * b[1],
      a[2] * b[0] - a[0] * b[2],
      a[0] * b[1] - a[1] * b[0]
    ];
  }

  function dot(a, b) {
    return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  }

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  function angularDistance(a, b) {
    return Math.acos(clamp(dot(normalize(a), normalize(b)), -1, 1));
  }

  function surfaceDistance(a, b) {
    return R * angularDistance(a, b);
  }

  /** Any unit vector perpendicular to `dir`. */
  function perpendicularBasis(dir) {
    const d = normalize(dir);
    const helper = Math.abs(d[1]) < .9 ? [0, 1, 0] : [1, 0, 0];
    const a = normalize(cross(d, helper));
    const b = normalize(cross(d, a));
    return [a, b];
  }

  /**
   * Unit tangent at `from` pointing along the great circle toward `to`.
   * When the two points coincide (or are antipodal) the direction is
   * undefined; `fallback` is returned instead (or an arbitrary tangent).
   */
  function tangentToward(from, to, fallback) {
    const f = normalize(from);
    const t = normalize(to);
    const tangent = subtract(t, multiply(f, dot(f, t)));
    if (length(tangent) < 1e-7) return fallback ? normalize(fallback) : perpendicularBasis(f)[0];
    return normalize(tangent);
  }

  function slerpDirection(from, to, fraction) {
    const a = normalize(from);
    const b = normalize(to);
    const angle = angularDistance(a, b);
    if (angle < .0001) return a;
    const s = Math.sin(angle);
    return normalize(add(
      multiply(a, Math.sin((1 - fraction) * angle) / s),
      multiply(b, Math.sin(fraction * angle) / s)
    ));
  }

  /** Rodrigues rotation. Positive angle = counter-clockwise looking down -axis (from outside the ball). */
  function rotateAroundAxis(point, axis, angle) {
    const u = normalize(axis);
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    return add(add(multiply(point, c), multiply(cross(u, point), s)), multiply(u, dot(u, point) * (1 - c)));
  }

  /** Walk `inches` of surface arc from `from` in the direction `tangent`. */
  function stepOnSphere(from, tangent, inches) {
    const angle = inches / R;
    return multiply(normalize(add(
      multiply(normalize(from), Math.cos(angle)),
      multiply(normalize(tangent), Math.sin(angle))
    )), R);
  }

  /** Tangent (unit) at the end of a stepOnSphere walk, continuing forward. */
  function forwardTangentAfterStep(from, tangent, inches) {
    const angle = inches / R;
    return normalize(add(
      multiply(normalize(from), -Math.sin(angle)),
      multiply(normalize(tangent), Math.cos(angle))
    ));
  }

  function handSign(handedness) {
    return handedness === "left" ? -1 : 1;
  }

  // ---------- ball / core model ----------

  /**
   * Builds the fixed (pre-drilling) reference geometry of the ball.
   * inputs: { coreType: "round" | "morph", eccX, eccY, coreMass }
   *
   * Measured mode (specMode: "measured") places CG/MB from actual ball specs
   * instead of the eccentricity estimate:
   *   measuredPinCg  PIN-CG surface distance, 0-6.5 in (0-1 in = pin-in)
   *   measuredPinMb  PIN-MB surface distance (asymmetric only)
   *   measuredCgMb   CG-MB surface distance (asymmetric only); together with
   *                  the other two it fixes the angle at PIN
   *   measuredCgSide "right" | "left" of PIN->MB as seen from PIN (provisional)
   * eccX/eccY still shape the drawn core and set the reference directions.
   */
  function buildBallModel(inputs) {
    const coreType = inputs.coreType === "round" ? "round" : "morph";
    const eccX = Number(inputs.eccX) || 0;
    const eccY = Number(inputs.eccY) || 0;
    const coreMass = Number(inputs.coreMass) || 0;

    const pinDirection = FIXED_PIN_DIRECTION;
    const pin = multiply(pinDirection, R);
    const pinBasis = perpendicularBasis(pinDirection);
    const coreOrigin = add(multiply(pinBasis[0], eccX), multiply(pinBasis[1], eccY));
    const coreAxis = normalize(subtract(pin, coreOrigin));
    const [cylA, cylB] = perpendicularBasis(coreAxis);
    const coreBasis = [coreAxis, cylA, cylB];

    let massBias = null;
    let mb = null;
    if (coreType === "morph") {
      massBias = add(coreOrigin, add(multiply(coreAxis, .16), add(multiply(cylA, 1.34), multiply(cylB, -.42))));
      mb = multiply(normalize(massBias), R);
    }

    // Reference directions at PIN, defined even when PIN-CG is 0.
    let coreOffsetTangent = subtract(coreOrigin, multiply(pinDirection, dot(coreOrigin, pinDirection)));
    if (length(coreOffsetTangent) < .001) coreOffsetTangent = pinBasis[0];
    coreOffsetTangent = normalize(coreOffsetTangent);
    const measured = inputs.specMode === "measured" ? measuredSpecs(inputs) : null;
    let measuredCgMbAngle = null;
    if (measured && coreType === "morph") {
      const mbTangent = tangentToward(pin, mb, pinBasis[0]);
      mb = stepOnSphere(pin, mbTangent, measured.pinMb);
      measuredCgMbAngle = pinAngleFromDistances(measured.pinCg, measured.pinMb, measured.cgMb);
      // Rotation about the outward PIN normal by +angle is counter-clockwise
      // seen from outside, i.e. to the left of PIN->MB.
      const sideSign = measured.cgSide === "left" ? 1 : -1;
      measured.cgTangent = normalize(rotateAroundAxis(mbTangent, pinDirection, sideSign * measuredCgMbAngle.angle));
    } else if (measured) {
      measured.cgTangent = coreOffsetTangent;
    }

    const eccentricity = Math.hypot(eccX, eccY);
    const massTerm = (coreMass - 24) * .035;
    const eccTerm = (eccentricity - .45) * .85;
    const targetPinCg = clamp(2.8 + massTerm + eccTerm, 2.0, 4.0);

    let cgDirection;
    if (measured) {
      cgDirection = normalize(stepOnSphere(pin, measured.cgTangent, measured.pinCg));
    } else if (coreType === "morph") {
      const pinMbDistance = Math.max(.01, surfaceDistance(pinDirection, mb));
      const alongFraction = clamp(targetPinCg / pinMbDistance, .12, .82);
      const along = slerpDirection(pinDirection, mb, alongFraction);
      const lineNormal = normalize(cross(pinDirection, normalize(mb)));
      const sideAngle = clamp(eccY * .16, -.14, .14);
      cgDirection = normalize(add(multiply(along, Math.cos(sideAngle)), multiply(lineNormal, Math.sin(sideAngle))));
    } else {
      const targetAngle = targetPinCg / R;
      cgDirection = normalize(add(multiply(pinDirection, Math.cos(targetAngle)), multiply(coreOffsetTangent, Math.sin(targetAngle))));
    }
    const cg = multiply(cgDirection, R);
    const ballCg = multiply(cgDirection, .08 + coreMass * .008 + eccentricity * .05);

    const virtualMb = coreType === "round"
      ? stepOnSphere(pin, tangentToward(pin, cg, coreOffsetTangent), VIRTUAL_MB_DISTANCE)
      : null;

    return {
      coreType,
      pin,
      pinBasis,
      coreOrigin,
      coreAxis,
      coreBasis,
      massBias,
      mb,
      virtualMb,
      layoutMb: coreType === "morph" ? mb : virtualMb,
      cg,
      ballCg,
      pinCgDistance: surfaceDistance(pin, cg),
      pinMbDistance: mb ? surfaceDistance(pin, mb) : null,
      specMode: measured ? "measured" : "estimate",
      measuredCgMbAngle
    };
  }

  function measuredSpecs(inputs) {
    const read = (value, min, max, fallback) => {
      const n = Number(value);
      return value === "" || value === null || value === undefined || !Number.isFinite(n) ? fallback : clamp(n, min, max);
    };
    return {
      pinCg: read(inputs.measuredPinCg, 0, 6.5, 2.5),
      pinMb: read(inputs.measuredPinMb, .5, 8, 5.5),
      cgMb: read(inputs.measuredCgMb, 0, 12, 3.5),
      cgSide: inputs.measuredCgSide === "left" ? "left" : "right"
    };
  }

  /**
   * Angle at PIN between PIN->MB and PIN->CG from three surface distances
   * (spherical law of cosines). ok=false when they cannot form a triangle;
   * the angle is then clamped to the nearest valid value.
   */
  function pinAngleFromDistances(pinCg, pinMb, cgMb) {
    const a = pinCg / R;
    const b = pinMb / R;
    const c = cgMb / R;
    if (Math.sin(a) < 1e-4 || Math.sin(b) < 1e-4) return { angle: 0, ok: true, degenerate: true };
    const cosC = (Math.cos(c) - Math.cos(a) * Math.cos(b)) / (Math.sin(a) * Math.sin(b));
    return { angle: Math.acos(clamp(cosC, -1, 1)), ok: cosC >= -1.0001 && cosC <= 1.0001, degenerate: false };
  }

  /** Pin buffer: shortest surface distance from PIN to the VAL great circle. */
  function pinBufferDistance(pin, valNormal) {
    return R * Math.asin(Math.min(1, Math.abs(dot(normalize(pin), normalize(valNormal)))));
  }

  // ---------- dual angle layout ----------

  /**
   * Dual Angle construction: Drill Angle x PIN-PAP x VAL Angle, then
   * reverse-calculate the grip center (GC) from the PAP notation.
   *
   * Required: handedness, drillAngleDeg, pinPapInches, valAngleDeg,
   *           papHorizontalInches, papVerticalInches, pin, and the layout MB
   *           reference (`mb` for asymmetric, `virtualMb` for symmetric; or pass
   *           `layoutMb` directly).
   *
   * Sign conventions (viewed from outside the ball, right-handed bowler):
   *   - Drill angle rotates PIN->MB counter-clockwise by +angle to get PIN->PAP.
   *   - VAL angle rotates PAP->PIN clockwise by +angle to get the VAL "up" axis.
   *   - GC lies on the bowler's non-handed side of PAP (left for right-handers).
   * Left-handed layouts are the exact mirror image of all three.
   */
  function calculateDualAngleLayout(inputs) {
    const sign = handSign(inputs.handedness);
    const pin = inputs.pin;
    const pinUnit = normalize(pin);
    const layoutMb = inputs.layoutMb || inputs.mb || inputs.virtualMb;
    const drillAngleRad = sign * (Number(inputs.drillAngleDeg) || 0) * Math.PI / 180;
    const valAngleRad = -sign * (Number(inputs.valAngleDeg) || 0) * Math.PI / 180;
    const pinPap = Number(inputs.pinPapInches) || 0;
    const papUp = Number(inputs.papVerticalInches) || 0;
    const papRight = Number(inputs.papHorizontalInches) || 0;

    // Step 1-2: drill angle line from PIN.
    const drillBase = tangentToward(pin, layoutMb, inputs.pinBasis ? inputs.pinBasis[0] : undefined);
    const drillTangent = normalize(rotateAroundAxis(drillBase, pinUnit, drillAngleRad));

    // Step 3: PAP on the drill angle line.
    const pap = stepOnSphere(pin, drillTangent, pinPap);
    const papUnit = normalize(pap);

    // Step 4: VAL base = direction at PAP back toward PIN along the drill line.
    // Computed analytically so it stays defined (and continuous) at PIN-PAP = 0.
    const valBase = multiply(forwardTangentAfterStep(pin, drillTangent, pinPap), -1);
    const valTangent = normalize(rotateAroundAxis(valBase, papUnit, valAngleRad));

    // GC reverse calculation.
    const gcDown = stepOnSphere(pap, multiply(valTangent, -1), papUp);
    // Unit vector toward the bowler's non-handed side, perpendicular to VAL.
    const valNormal = normalize(cross(papUnit, valTangent));
    const lateralDirection = multiply(valNormal, sign);
    const gripCenter = stepOnSphere(gcDown, lateralDirection, papRight);

    return {
      handedness: sign === 1 ? "right" : "left",
      pin,
      layoutMb,
      drillBase,
      drillTangent,
      drillAngleRad,
      pap,
      valBase,
      valTangent,
      valAngleRad,
      valAxis: {
        origin: pap,
        tangent: valTangent,
        normal: valNormal,
        start: stepOnSphere(pap, multiply(valTangent, -1), 5.5),
        end: stepOnSphere(pap, valTangent, 5.5)
      },
      gcDown,
      lateralDirection,
      gripCenter,
      pinPapDistance: surfaceDistance(pin, pap),
      pinGcDistance: surfaceDistance(pin, gripCenter),
      papGcDistance: surfaceDistance(pap, gripCenter)
    };
  }

  /** Ball model + dual angle layout from the flat UI inputs. */
  function calculateFullLayout(inputs) {
    const ball = buildBallModel(inputs);
    const layout = calculateDualAngleLayout({
      handedness: inputs.handedness,
      drillAngleDeg: inputs.drillAngleDeg,
      pinPapInches: inputs.pinPapInches,
      valAngleDeg: inputs.valAngleDeg,
      papHorizontalInches: inputs.papHorizontalInches,
      papVerticalInches: inputs.papVerticalInches,
      pin: ball.pin,
      pinBasis: ball.pinBasis,
      layoutMb: ball.layoutMb
    });
    return {
      ...ball,
      ...layout,
      pinBufferDistance: pinBufferDistance(ball.pin, layout.valAxis.normal),
      drillEnd: stepOnSphere(ball.pin, layout.drillTangent, 6.5)
    };
  }

  // ---------- formatting ----------

  function formatInches(value) {
    const sign = Number(value) < 0 ? "-" : "";
    const rounded = Math.round(Math.abs(Number(value)) * 16);
    if (rounded === 0) return "0 in";
    const whole = Math.floor(rounded / 16);
    let numerator = rounded % 16;
    if (numerator === 0) return `${sign}${whole} in`;
    let denominator = 16;
    const gcd = (a, b) => b ? gcd(b, a % b) : a;
    const divisor = gcd(numerator, denominator);
    numerator /= divisor;
    denominator /= divisor;
    return whole ? `${sign}${whole} ${numerator}/${denominator} in` : `${sign}${numerator}/${denominator} in`;
  }

  function formatDegrees(value) {
    const number = Number(value);
    return `${number > 0 ? "+" : ""}${number}°`;
  }

  function formatDirectionalInches(value, positiveSymbol, negativeSymbol) {
    const number = Number(value);
    if (Math.abs(number) < 1 / 32) return `0 ${positiveSymbol}`;
    return `${formatInches(Math.abs(number)).replace(" in", "")} ${number > 0 ? positiveSymbol : negativeSymbol}`;
  }

  return {
    R,
    EPS,
    FIXED_PIN_DIRECTION,
    VIRTUAL_MB_DISTANCE,
    vec: { length, normalize, multiply, subtract, add, cross, dot, clamp },
    angularDistance,
    surfaceDistance,
    perpendicularBasis,
    tangentToward,
    slerpDirection,
    rotateAroundAxis,
    stepOnSphere,
    forwardTangentAfterStep,
    handSign,
    buildBallModel,
    pinAngleFromDistances,
    pinBufferDistance,
    calculateDualAngleLayout,
    calculateFullLayout,
    formatInches,
    formatDegrees,
    formatDirectionalInches
  };
});
