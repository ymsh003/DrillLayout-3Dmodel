# DrillLayout 3D Model Specification

## Purpose

Visualize bowling-ball layout geometry with the MoRich **DUAL ANGLE LAYOUT TECHNIQUE™** and compute the grip center (`GC`) for a downstream drilling-hole model.

```text
Drilling Angle × PIN–PAP distance × VAL Angle
```

The downstream drilling model's center point `C` is set to the calculated `GC`.

Verification against primary sources (MoRich, USBC) and against rigid-body physics is in [`docs/VERIFICATION.md`](docs/VERIFICATION.md).

## Deliverables

| File | Role |
|---|---|
| `index.html` | Standalone app (no build step; open the file directly) |
| `js/layout-core.js` | Pure geometry and physics (no DOM). Works as a browser global `DrillLayout` or as a CommonJS module |
| `js/app.js` | UI, 3D view (canvas, orthographic, trackball), 2D layout map, physics panel |
| `tests/layout-core.test.js` | `node --test tests/*.test.js` |
| `docs/VERIFICATION.md` | Verification report (Japanese) |

## Coordinate Model

- The ball is a sphere. Radius `R = C / 2π`, where the circumference `C` defaults to **27.00 in** (diameter 8.594 in). Layout scales such as the Pro Sect and the MoRich tables assume this. USBC allows a diameter of 8.500–8.595 in.
- All distances are surface arc lengths in inches. Points are unit vectors from the ball center.
- **Ball frame:** PIN = `+Z`. The pin→PSA baseline (asymmetric) or pin→CG baseline (symmetric) leaves the pin toward `+X`.
- Angles on the surface are measured in the tangent plane, **viewed from outside the ball**.

## Ball References

| Mark | Definition | Source |
|---|---|---|
| PIN | One end of the low-RG axis (within 1 in of the pin) | USBC, MoRich |
| PSA | High-RG axis. Orthogonal to the low-RG axis, so it lies **90° = ¼ circumference (6¾ in) from the PIN** | USBC; MoRich table 90° row |
| MB mark | Marker on the pin–PSA great circle. Its distance is configurable; default = PSA | USBC (PSA within 1.5 in of its marker) |
| CG | Static-imbalance mark. Entered as pin-out distance plus (asymmetric only) its angle from the pin→PSA line | USBC (CG must be marked) |

Symmetric cores have **no PSA before drilling** (MoRich). Their baseline is pin→CG. MoRich assumes a pin-out of at least 1½ in, and the app warns below that.

The 3D core is a visual model. It is oriented from the principal-axis frame: core axis = PIN (low), and the wing plane is perpendicular to the PSA (high).

## Dual Angle Construction (reverse, as performed by a driller)

`s = +1` for right-handed bowlers, `−1` for left-handed. The left-handed construction is the exact mirror image.

1. **Baseline:** tangent at PIN toward the PSA (asymmetric) or the CG (symmetric).
2. **Drilling angle** (vertex PIN): pin→PAP tangent = baseline rotated by `s × drill` (counter-clockwise from outside for RH). MoRich effective range: 10°–90°.
3. **PAP:** walk `pinPap` inches along the pin→PAP great circle.
4. **VAL angle** (vertex PAP): VAL up-ray = PAP→PIN tangent rotated by `−s × val`. MoRich effective range: 20°–~70°.
5. **GC:** from PAP, walk `papVertical` *down* the VAL to the midline foot. Then walk `papHorizontal` along the midline (the great circle ⟂ VAL) toward the grip: direction `s · n`, where `n = PAP × VALup`.
6. **Grip frame at GC:** `up` = pole of the midline (the VAL and the grip centerline both pass through it). `right = up × outward`.

The angle sum (drill + VAL) should be 30°–160° (MoRich).

### PAP notation

`5 → × ½ ↑` means: from GC, 5 in along the midline toward the bowler's dominant side, then ½ in up along the perpendicular great circle (toward the fingers). In inputs, horizontal > 0 means toward the dominant side and vertical > 0 means up. Any point's grip coordinates are measured the same way (`measureInGrip`).

## Integration Contract

```js
const L = require("./js/layout-core.js");      // or window.DrillLayout
const R = L.radiusFromCircumference(27);
const marks = L.createBallMarks({ coreType: "asymmetric", radius: R, pinToCg: 3, cgAngleDeg: 30 });
const out = L.calculateDualAngleLayout({
  handedness: "right",            // "right" | "left"
  drillAngleDeg: 50,
  pinPapInches: 4.5,
  valAngleDeg: 45,
  papHorizontalInches: 5,
  papVerticalInches: 0.5,
  coreType: "asymmetric",         // "symmetric" | "asymmetric"
  radius: R,
  pin: marks.pin, cg: marks.cg, psa: marks.psa, mb: marks.mb
});
// out.pin, out.cg, out.mb, out.psa, out.virtualMb (always null), out.pap,
// out.valAxis {up, normal}, out.midlineFoot, out.gripCenter, out.gripFrame,
// out.derived {pinToPap, pinToGc, psaToPap, cgToPap, pinBuffer, pinInGrip, …,
//              drillAngleMeasured, valAngleMeasured}, out.warnings[]
const C = L.vec.scale(out.gripCenter, R);      // drilling model: C = GC (inches, ball frame)
```

## Physics Module

- `principalMoments({rgLow, differential, intermediateDifferential})`. USBC definitions: total diff = high − low; intermediate diff = high − intermediate.
- `spinDynamics(pap, frame, moments, R)`: angle between ω and L, RG about the PAP axis, and torque-free spin-axis drift per revolution. For a symmetric core the drift is `π R sin2θ ΔI/I⊥`, which peaks at θ = 45° (PIN–PAP 3⅜ in).
- `polhode(...)`: RK4 integration of the torque-free Euler equations (body-frame path of the spin axis).
- This is the inertial component only. Lane friction and the effect of drilled holes on RG are out of scope.

## Inch Display

Mixed fractions rounded to 1/16 in (`4 1/2″`, `2 13/16″`). Inputs accept `4 1/2`, `4-1/2`, `4.5`, `4½` and `-3/8`.

## UI Summary

- Inputs in 4 steps: Ball → Bowler/PAP → Dual Angle → Inertia. Each field has a slider and a text input (fractions accepted, ↑↓ keys step, Shift for ×10). The recommended range is shaded on the slider track.
- 3D view: trackball drag, wheel zoom, view presets (Grip / PIN / PAP / Core side), spin about the PAP axis. Layers: core, construction, pin-distance rings (3⅜ in, 6¾ in), inertial path, back side, labels. Back-side items are drawn faint and dashed.
- Results: PIN position in grip coordinates, PIN–GC, PSA/CG–PAP, pin buffer, self-check values, warnings, a 2D azimuthal-equidistant layout map centered on GC (fingers up), and the flare-physics chart.
- State is kept in the URL hash (share link). The result can be copied as JSON.

## Limitations

- The core geometry is a visual approximation. Marks are entered, not derived from a manufacturer database.
- Hole geometry (span, pitch, bridge, hole sizes) and mass removal belong to the downstream drilling model.
