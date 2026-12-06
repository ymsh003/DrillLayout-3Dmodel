# DrillLayout 3D Model Specification

## Purpose

This program visualizes bowling ball layout geometry and prepares the grip center point for downstream drilling-hole modeling.

The main target is Dual Angle Layout:

```text
Drill Angle x PIN-PAP x VAL Angle
```

The layout result is the grip center, abbreviated as `GC`. When this program is connected to a drilling model that already uses a point named `C`, `C` should be supplied from the calculated `GC`.

## Current Deliverables

- `index.html`
  - Standalone browser application.
  - No build step required.
  - Uses a canvas-based 3D-style projection.
- `layout.js`
  - All layout geometry as pure functions (no DOM access). Loaded by `index.html` as a classic script (`window.DrillLayout`) and by Node tests via `require`.
- `tests/layout.test.js`
  - Geometry tests. Run with `npm test` (Node 18+ built-in test runner, no dependencies).
- `holes.js`
  - Hole layout (thumb / middle / ring) built on the calculated `GC`. Pure functions, loaded after `layout.js` (`window.DrillHoles`).
- `tests/holes.test.js`
  - Hole layout tests (run by `npm test`).
- `SPECIFICATION.md`
  - This document.

## Coordinate Model

The ball is modeled as a sphere.

- Radius: `4.25 in`
- Diameter: `8.5 in`
- Surface distances are treated as arc distances on the sphere.
- All displayed layout points are projected to the ball surface.

The following vector utilities are used internally:

- normalize
- add / subtract
- dot / cross
- rotate around an axis
- spherical interpolation
- stepping along the sphere by an inch value

## Fixed Ball References

### PIN

`PIN` is a fixed surface mark. It is not moved by the layout.

The ball, core, PIN, CG, MB, PAP, and layout lines rotate together when the user drags the model. This is a view change, not a change in the manufactured relationship between PIN and core.

### Core Models

Two example core types are provided:

- Symmetric: Centripetal core
- Asymmetric: Morph-Wing core

The core model is visual only, but its orientation defines the relationship between PIN, MB, and the surface layout references.

### CG

`CG` is drawn as a surface mark derived from the ball geometric center toward the estimated total center-of-gravity direction.

The model intentionally avoids projecting CG from an internal point parallel to the PIN axis, because practical `PIN-CG` distances can commonly be around `2-4 in`. This is better represented as an angular difference between the PIN direction and the CG direction.

### MB / vMB

For asymmetric cores:

- `MB` is drawn as a surface mark representing the mass-bias direction.

For symmetric cores:

- A virtual mass bias, `vMB`, is used.
- `vMB` is placed on the surface extension from `PIN` toward `CG`.
- The current rule places `vMB` `6 1/2 in` from `PIN` along the sphere.

## Handedness And Signed Angles

The program supports right-handed and left-handed layouts.

Every rotation below is described **as seen from outside the ball, looking at the surface point the rotation is centred on**, for a **right-handed** bowler. A left-handed layout is the exact mirror image: every rotation direction and the GC side are reversed, so the same numbers give the same distances (PIN-PAP, PIN-GC, MB-GC) for both hands.

| Parameter | Centre | Rotated from | Positive value (right-handed) |
| --- | --- | --- | --- |
| Drill Angle | PIN | PIN -> MB line | counter-clockwise, giving PIN -> PAP |
| VAL Angle | PAP | PAP -> PIN line | clockwise, giving the VAL "up" axis |

Note that the drill angle and the VAL angle therefore rotate in **opposite** directions for the same sign. This matches the usual Dual Angle construction, where both angles are reported as positive numbers for a standard layout (e.g. `45 x 4 1/2 x 45`).

A negative value rotates the other way.

Supported range:

```text
-120 degrees to +120 degrees
```

This applies to:

- Drill Angle
- VAL Angle

## Dual Angle Step 1: PIN-MB Reference Line

The first construction line is the `PIN-MB` line.

For asymmetric cores:

```text
PIN -> MB
```

For symmetric cores:

```text
PIN -> vMB
```

This line is drawn on the ball surface.

## Dual Angle Step 2: Drill Angle Line

The drill angle line starts at `PIN`.

It is created by rotating the tangent direction of the `PIN-MB` line around the surface normal at `PIN` by the drill angle (counter-clockwise for a positive right-handed value; clockwise for left-handed).

Input:

```text
Drill Angle: -120 degrees to +120 degrees
```

Output:

```text
PIN -> Drill Angle Line
```

## Dual Angle Step 3: PAP

`PAP` is placed on the drill angle line.

Input:

```text
PIN-PAP: 0 in to 6 1/2 in
```

The distance is measured as a surface arc from `PIN`.

Output:

```text
PAP = point on Drill Angle Line at PIN-PAP distance
```

## Dual Angle Step 4: VAL Angle Line

The VAL angle line starts at `PAP`.

The base direction is the line from `PAP` back toward `PIN`. The final VAL direction ("up") is made by rotating that base direction around the surface normal at `PAP` by the VAL angle (clockwise for a positive right-handed value; counter-clockwise for left-handed).

The base direction is taken as the tangent of the drill angle line at `PAP`, pointing back toward `PIN`. This stays defined when `PIN-PAP = 0` (PAP on the PIN): the VAL base is then the reverse of the drill angle line direction, so GC moves continuously as PIN-PAP approaches zero.

Input:

```text
VAL Angle: -120 degrees to +120 degrees
```

The VAL line is extended in both directions through `PAP`, because it becomes the basis for reverse-calculating the grip center.

## PAP Notation And Grip Center Reverse Calculation

The bowler's PAP is commonly specified relative to the grip center.

Example:

```text
5 -> x 1 up
```

Meaning:

```text
From GC, PAP is 5 in toward the bowler's handed side and 1 in up.
(Right-handed: 5 in to the right. Left-handed: 5 in to the left.)
```

To reverse-calculate `GC` from the already constructed `PAP`:

```text
From PAP, move 1 in down along the VAL axis.
From that intermediate point, move 5 in toward the non-handed side
(left for right-handers, right for left-handers) along the great circle
perpendicular to the VAL axis.
The resulting point is GC.
```

"Right" here is the viewer's right when looking at the surface from outside with the VAL "up" axis pointing up. The UI shows the horizontal arrow toward the bowler's handed side (`→` for right-handers, `←` for left-handers).

Inputs:

```text
PAP horizontal: -7 in to +7 in
PAP vertical: -3 in to +3 in
```

Both values use `1/16 in` increments.

Output:

```text
GC
```

When connecting this program to a drilling-hole model, the drilling model's center point `C` should be set equal to this calculated `GC`.

## Inch Display

All practical inch values are displayed as mixed fractions rounded to `1/16 in`.

Examples:

```text
4.5 -> 4 1/2 in
6.5 -> 6 1/2 in
2.8125 -> 2 13/16 in
```

## Suggested Integration Contract

`layout.js` exports `DrillLayout.calculateDualAngleLayout` (layout only) and `DrillLayout.calculateFullLayout` (ball model + layout from flat UI inputs). The layout function is equivalent to:

```js
calculateDualAngleLayout({
  handedness,
  drillAngleDeg,
  pinPapInches,
  valAngleDeg,
  papHorizontalInches,
  papVerticalInches,
  pin,
  mb,          // asymmetric: MB surface point
  virtualMb    // symmetric: vMB surface point (or pass layoutMb directly)
})
```

Expected output:

```js
{
  pin,
  layoutMb,
  drillTangent,
  pap,
  valAxis,        // { origin, tangent, normal, start, end }
  gcDown,
  gripCenter,
  pinPapDistance,
  pinGcDistance,
  papGcDistance
}
```

The downstream drilling model should use:

```js
C = gripCenter
```

## Hole Layout From GC (first version)

`holes.js` places the thumb, middle and ring finger holes from the `GC` calculated above:

```js
DrillHoles.calculateHoleLayout(DrillLayout.calculateFullLayout(inputs), {
  spanMiddle, spanRing, bridge, thumbDiameter, fingerDiameter,
  pitch: { thumbForward, thumbLateral, middleForward, middleLateral, ringForward, ringLateral }
})
```

### Grip frame at GC

- `up`: parallel to the VAL "up" direction, toward the finger holes.
- `hand`: perpendicular to `up`, toward the bowler's handed side (the PAP side).
- Grip coordinates `(x, y)` mean: walk `x` in along `hand` from GC, then `y` in along `up`. All distances are surface arcs.

### Construction

1. The thumb hole center is on the vertical axis through GC, below GC.
2. Each finger hole is placed so that its span (thumb inside edge to finger inside edge, surface arc) equals the input.
3. The finger holes sit left and right of the vertical axis so that the bridge (edge to edge, surface arc) equals the input.
4. The thumb depth is solved so that GC stays at the bridge center (the midpoint of the two finger hole centers). When the middle and ring spans differ, the finger holes sit at different heights and GC is their midpoint.

### Pitch

- Pitch is entered in inches: how far the hole axis misses the ball center. Angle = `asin(pitch / 4.25)`, so 1/4 in is about 3.4 degrees.
- Forward (+) tilts the hole toward the palm (fingers toward the thumb, thumb toward the fingers). Reverse (-) tilts away.
- Lateral (+) tilts toward the bowler's handed side.

### Checks

- `pinNearHole`: PIN within 1 in of a hole edge (Storm drilling instructions suggest shifting the grip center).
- `pinInsideHole`: PIN inside a hole.
- `thumbTooClose`: thumb and finger hole edges closer than 1/2 in.

### Assumptions to confirm

These are working definitions, not confirmed by the project owner yet:

- GC is the center of the bridge.
- Span is measured inside edge to inside edge for both fingertip and conventional grips (no grip style option yet).
- The ring finger is on the PAP side for both hands.
- Lateral pitch sign uses the handed side, not "toward / away from the palm".
- One finger hole diameter for both fingers; no thumb offset ("cut and placement"), oval thumb, inserts or slugs.
- The `thumbTooClose` threshold of 1/2 in is a placeholder.

## Current Limitations

- The core geometry is a visual approximation.
- CG and MB are educational approximations, not manufacturer-certified values.
- The model currently focuses on surface layout construction.
- Hole positions and pitch directions are modeled; hole depth, material removal and their effect on static weights are not.

