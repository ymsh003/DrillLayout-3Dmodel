/*
 * Hole layout (thumb / middle / ring) built on the grip center (GC)
 * calculated by layout.js. Pure functions, no DOM.
 *
 * Works as a classic <script> after layout.js (exposes window.DrillHoles)
 * and as a CommonJS module for Node tests.
 *
 * Assumptions (marked as guesses in SPECIFICATION.md, to be confirmed):
 *   - GC is the center of the bridge (midpoint between the finger hole centers).
 *   - Span = surface arc from the thumb hole's inside edge to the finger hole's
 *     inside edge (edge nearest the other hole).
 *   - Bridge = surface arc between the two finger hole edges.
 *   - The thumb hole sits on the grip's vertical axis (through GC, parallel to VAL).
 *   - The ring finger is on the bowler's handed side (the PAP side).
 *   - Pitch in inches = how far the hole axis misses the ball center;
 *     angle = asin(pitch / R). Forward (+) tilts toward the palm, reverse (-) away.
 *     Lateral (+) tilts toward the bowler's handed side.
 */
(function (root, factory) {
  const L = typeof module === "object" && module.exports ? require("./layout.js") : root.DrillLayout;
  const api = factory(L);
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.DrillHoles = api;
})(typeof self !== "undefined" ? self : this, function (L) {
  "use strict";

  const { R, surfaceDistance, angularDistance, rotateAroundAxis, stepOnSphere, forwardTangentAfterStep, tangentToward } = L;
  const { normalize, multiply, subtract, add, cross, dot, clamp, length } = L.vec;

  const PIN_CLEARANCE_INCHES = 1; // Storm drilling instructions: shift GC if PIN is within 1" of a hole.
  const MIN_THUMB_FINGER_GAP = 0.5; // guess: warn if thumb and finger hole edges are closer than this.

  function projectToTangent(v, at) {
    const n = normalize(at);
    return normalize(subtract(v, multiply(n, dot(v, n))));
  }

  /** Parallel-transport tangent v from `from` to `to` along the great circle. */
  function transportTangent(v, from, to) {
    const angle = angularDistance(from, to);
    if (angle < 1e-9) return v;
    const axis = cross(normalize(from), normalize(to));
    if (length(axis) < 1e-12) return v;
    return rotateAroundAxis(v, axis, angle);
  }

  /**
   * Grip frame at GC from a layout.js result.
   *   up:   toward the finger holes (parallel to the VAL "up" direction)
   *   hand: toward the bowler's handed side (the PAP side, where the ring finger is)
   */
  function gripFrame(layout) {
    const { pap, gcDown, gripCenter: gc, valTangent, lateralDirection } = layout;
    // Signed walks used by layout.js: PAP --(-valTangent, papUp)--> gcDown --(lateralDirection, papRight)--> GC
    const signedArc = (from, to, dir) => surfaceDistance(from, to) * (dot(subtract(to, from), dir) >= 0 ? 1 : -1);
    const papUp = signedArc(pap, gcDown, multiply(valTangent, -1));
    const papRight = signedArc(gcDown, gc, lateralDirection);
    const up = multiply(forwardTangentAfterStep(pap, multiply(valTangent, -1), papUp), -1);
    // Walking sideways (perpendicular to up) along a great circle leaves `up` unchanged in 3D.
    const nonHand = forwardTangentAfterStep(gcDown, lateralDirection, papRight);
    return { gc, up: projectToTangent(up, gc), hand: projectToTangent(multiply(nonHand, -1), gc) };
  }

  /** Point at grip coordinates: x inches toward the handed side, then y inches up (surface arcs). */
  function gripPoint(frame, x, y) {
    const p = Math.abs(x) < 1e-12 ? frame.gc : stepOnSphere(frame.gc, frame.hand, x);
    const upAtP = projectToTangent(transportTangent(frame.up, frame.gc, p), p);
    return Math.abs(y) < 1e-12 ? p : stepOnSphere(p, upAtP, y);
  }

  function bisect(f, lo, hi, iterations = 60) {
    let flo = f(lo);
    for (let i = 0; i < iterations; i += 1) {
      const mid = (lo + hi) / 2;
      const fmid = f(mid);
      if ((fmid > 0) === (flo > 0)) { lo = mid; flo = fmid; } else { hi = mid; }
    }
    return (lo + hi) / 2;
  }

  function pitchDegrees(inches) {
    return Math.asin(clamp(Number(inches) / R, -1, 1)) * 180 / Math.PI;
  }

  /** Unit drilling direction (into the ball) for a hole at `center`. */
  function holeAxis(center, palmTangent, handTangent, forwardInches, lateralInches) {
    const f = pitchDegrees(forwardInches) * Math.PI / 180;
    const l = pitchDegrees(lateralInches) * Math.PI / 180;
    return normalize(add(
      multiply(normalize(center), -1),
      add(multiply(palmTangent, Math.tan(f)), multiply(handTangent, Math.tan(l)))
    ));
  }

  function edgeDistance(point, hole) {
    return surfaceDistance(point, hole.center) - hole.diameter / 2;
  }

  /**
   * calculateHoleLayout(layout, grip)
   *   layout: result of DrillLayout.calculateFullLayout (needs pap, valTangent, gcDown,
   *           lateralDirection, gripCenter, pin, cg) 
   *   grip: { spanMiddle, spanRing, bridge, thumbDiameter, fingerDiameter,
   *           pitch: { thumbForward, thumbLateral, middleForward, middleLateral, ringForward, ringLateral } }
   *   All lengths in inches.
   */
  function calculateHoleLayout(layout, grip) {
    const frame = gripFrame(layout);
    const rT = grip.thumbDiameter / 2;
    const rF = grip.fingerDiameter / 2;
    const pitch = grip.pitch || {};
    let half = grip.bridge / 2 + rF;
    let thumbDrop = 0;
    let thumb;
    let middle;
    let ring;

    const fingerHeight = (thumbPoint, x, span) =>
      bisect(y => surfaceDistance(thumbPoint, gripPoint(frame, x, y)) - rT - rF - span, -2, 4);

    for (let pass = 0; pass < 8; pass += 1) {
      // Thumb depth below GC so that GC stays at the bridge center height.
      thumbDrop = bisect(d => {
        const t = gripPoint(frame, 0, -d);
        return (fingerHeight(t, -half, grip.spanMiddle) + fingerHeight(t, half, grip.spanRing)) / 2;
      }, 0.5, 8);
      thumb = gripPoint(frame, 0, -thumbDrop);
      middle = gripPoint(frame, -half, fingerHeight(thumb, -half, grip.spanMiddle));
      ring = gripPoint(frame, half, fingerHeight(thumb, half, grip.spanRing));
      const correction = grip.bridge - (surfaceDistance(middle, ring) - 2 * rF);
      if (Math.abs(correction) < 1e-6) break;
      half += correction / 2;
    }

    const handAt = p => projectToTangent(transportTangent(frame.hand, frame.gc, p), p);
    const bridgeCenter = multiply(normalize(add(normalize(middle), normalize(ring))), R);
    const holes = {
      thumb: {
        center: thumb,
        diameter: grip.thumbDiameter,
        axis: holeAxis(thumb, tangentToward(thumb, bridgeCenter), handAt(thumb), pitch.thumbForward || 0, pitch.thumbLateral || 0)
      },
      middle: {
        center: middle,
        diameter: grip.fingerDiameter,
        axis: holeAxis(middle, tangentToward(middle, thumb), handAt(middle), pitch.middleForward || 0, pitch.middleLateral || 0)
      },
      ring: {
        center: ring,
        diameter: grip.fingerDiameter,
        axis: holeAxis(ring, tangentToward(ring, thumb), handAt(ring), pitch.ringForward || 0, pitch.ringLateral || 0)
      }
    };

    const list = Object.values(holes);
    const pinToNearestHoleEdge = Math.min(...list.map(h => edgeDistance(layout.pin, h)));
    const thumbFingerGap = Math.min(
      surfaceDistance(thumb, middle) - rT - rF,
      surfaceDistance(thumb, ring) - rT - rF
    );
    const warnings = [];
    if (pinToNearestHoleEdge < 0) warnings.push("pinInsideHole");
    else if (pinToNearestHoleEdge < PIN_CLEARANCE_INCHES) warnings.push("pinNearHole");
    if (thumbFingerGap < MIN_THUMB_FINGER_GAP) warnings.push("thumbTooClose");

    return {
      frame,
      holes,
      bridgeCenter,
      thumbDrop,
      spanMiddle: surfaceDistance(thumb, middle) - rT - rF,
      spanRing: surfaceDistance(thumb, ring) - rT - rF,
      bridge: surfaceDistance(middle, ring) - 2 * rF,
      gcToBridgeCenter: surfaceDistance(frame.gc, bridgeCenter),
      papTo: {
        thumb: surfaceDistance(layout.pap, thumb),
        middle: surfaceDistance(layout.pap, middle),
        ring: surfaceDistance(layout.pap, ring)
      },
      pinToNearestHoleEdge,
      cgToGc: layout.cg ? surfaceDistance(layout.cg, frame.gc) : null,
      warnings
    };
  }

  return {
    PIN_CLEARANCE_INCHES,
    MIN_THUMB_FINGER_GAP,
    gripFrame,
    gripPoint,
    transportTangent,
    pitchDegrees,
    holeAxis,
    calculateHoleLayout
  };
});
