# DrillLayout 3D Model Specification

## Purpose

A pro-shop tool with two jobs:

1. **Integrated customer records.** Personal information, measurement sheets (with history) and each customer's ball arsenal live in one app, alongside a ball catalog. Drill sheets print from the same data.
2. **Quantitative layout decisions.** Visualize bowling-ball layout geometry with the MoRich **DUAL ANGLE LAYOUT TECHNIQUE™**, compute the drilled ball's specs, and simulate the shot. Layout candidates and arsenal balls can then be compared by number (flare, breakpoint, total hook, entry angle) before any hole is drilled.

The app also computes the grip center (`GC`) for a downstream drilling-hole model.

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
| `js/drill-physics.js` | Drilled mass properties: gripping holes → RG / differential / PIN′ / PSA′ / static weights, USBC hole and balance checks (`DrillPhysics`) |
| `js/lane-sim.js` | Rigid-body lane simulation with oil-dependent friction and the coverstock oil-ring (flare) model (`LaneSim`) |
| `js/evaluate.js` | One-call pipeline (layout → true axes → drilled specs → rev-rate adjustment → lane simulation → optional mark tolerance) and the shared designer defaults (`Evaluate`) |
| `js/store.js` | Pro-shop data store: customers, measurement sheets, ball catalog (with per-weight specs), arsenal. Browser localStorage only, plus JSON export/import (`ProStore`) |
| `js/app.js` | Layout designer: UI, 3D view (canvas, orthographic, trackball), 2D layout map, physics, drilled-spec and lane panels. Exposes `window.DesignerAPI` |
| `js/manager.js` | Customer / measurement-sheet card, ball-catalog picker, arsenal and layout-candidate result cards, drill sheet printing (inside the designer's layout) |
| `tests/*.test.js` | `node --test tests/*.test.js` |
| `docs/VERIFICATION.md` | Verification report (Japanese) |
| `docs/BALL-SPECS.md` | USBC ball, drilling and balance specifications and how each is handled (Japanese) |
| `docs/PROSHOP-GUIDE.md` | Management workflow, data model, privacy, and the information still needed (Japanese) |
| `docs/FIELD-IMPROVEMENTS.md` | Field problems, new primary sources, drilled-RG and friction models, calibration and validation (Japanese) |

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
| MB mark | Marker on the pin–PSA great circle. Its distance is configurable; default = PSA. The true high-RG axis may lie anywhere within 1.5 in of it | USBC ESM |
| CG | Static-imbalance mark. Entered as pin-out distance plus (asymmetric only) its angle from the pin→PSA line | USBC (CG must be marked) |

Symmetric cores have **no PSA before drilling** (MoRich). Their baseline is pin→CG. MoRich assumes a pin-out of at least 1½ in, and the app warns below that.

**Mark tolerance.** The layout is constructed from the marks, as a driller does. Inertia, drilled specs, flare and the lane simulation use the *true* axes, `L.trueAxes({pin, psaMark, baseRef, radius, pinErr, pinErrDeg, psaErr, psaErrDeg})`. Measured offsets can be entered; the default is 0. `DrillPhysics.markTolerance()` sweeps the true axes over the USBC discs (625 cases) and reports min/max of the true PIN–PAP, PSA–PAP, pin buffer, RG about the PAP, drilled differentials and flare per revolution. All specifications and how the app uses them are listed in [`docs/BALL-SPECS.md`](docs/BALL-SPECS.md).

The 3D core is a visual model. It is oriented from the principal-axis frame: core axis = PIN (low), and the wing plane is perpendicular to the PSA (high).

Bench measurements can be entered as three distances: `L.cgAngleFromDistances(pinToCg, pinToMb, cgToMb, R)` gives the CG angle at the PIN from the PIN→MB line (spherical law of cosines; NaN if the three distances do not form a triangle), and `L.cgToMbDistance` is the inverse. The side (left/right of the PIN→MB line with MB up) gives the sign.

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
- This is the inertial component only. Drilled holes and lane friction are handled by the modules below.

## Drilled Ball (`js/drill-physics.js`)

```js
const D = require("./js/drill-physics.js");
const d = D.drilledProperties({
  layout: out, frame: L.principalFrame(out.pin, out.psa),
  rgLow: 2.49, differential: 0.05, intermediateDifferential: 0.016,
  weightLb: 15, topWeightOz: 2.5, densityGcc: 1.0,
  grip: { spanMiddle: 4.375, spanRing: 4.5, bridge: 0.25, fingerDia: 0.844, fingerDepth: 1.625, thumbDia: 1, thumbDepth: 2.5 }
});
// d.before / d.after {low, mid, high, diff, intDiff, rgPap}, d.frame {low=PIN′, high=PSA′},
// d.staticWeights {top, side (+ = PAP side), finger (+ = fingers)} oz, d.inertia (oz·in², about CG),
// d.cgOffset (in), d.holes, d.warnings
D.revRateForRg(rpm, d.before.rgPap, d.after.rgPap); // USBC: equal rotational energy
```

Holes are placed from GC with the USBC span convention. Pitch is optional (`grip.thumbPitchFwd`, `thumbPitchLat`, `middlePitchFwd`, … in inches): the axis is tilted by asin(pitch / R), forward (+) toward the palm (thumb: toward GC, fingers: toward the thumb), lateral (+) toward the handed side. Without pitch the axes are radial. They are cut out of the undrilled inertia tensor and static moment. The default density of 1.0 g/cm³ reproduces the USBC balance-hole data.

## Lane Simulation (`js/lane-sim.js`)

```js
const S = require("./js/lane-sim.js");
const r = S.simulateShot({
  ball: { radiusIn: R, massOz: d.massAfter, inertia: d.inertia, cgOffsetIn: d.cgOffset, pap: out.pap, gc: out.gripCenter },
  shot: { speedMph: 17, rpm: 350, axisRotation: 45, axisTilt: 10, launchAngle: 1.5, releaseBoard: 15 },
  pattern: { length: 53, volume: 1, house: false, muDry: 0.28 },
  handedness: "right", cover: { enabled: true }
});
// r.samples[] {x ft, board, speedMph, rpm, mu, laneOil, ballOil, …}, r.track (body-frame contact points = oil rings),
// r.events {fit (skid/hook/roll transitions), breakpoint, atPins {board, entryAngle}, speedLoss13to60, …}
```

The friction is μ(u) = μ_lub + (μ_dry − μ_lub)·exp(−u/u0), where u = lane oil + κ·(coverstock film). The model is calibrated to the USBC Harry test; see `docs/FIELD-IMPROVEMENTS.md` for validation and known gaps.

## Inch Display

Mixed fractions rounded to 1/16 in (`4 1/2″`, `2 13/16″`). Inputs accept `4 1/2`, `4-1/2`, `4.5`, `4½` and `-3/8`.

## UI Summary

The UI follows the version handed over at the start of the project (branch `claude/project-thread-iwxm3u`: numeric inputs, results strip, hole layout with pitch).

- **Left `aside`**: input groups as `fieldset` + `legend`. Each control is a label with a numeric box and unit on the right and a slider below (fractions accepted, ↑↓ steps, Shift ×10). Explanations are in the label tooltip and the hint under each group. The groups are:
  - お客様 / メジャーシート
  - レイアウト (Dual Angle): handedness, drill angle, PIN–PAP, VAL angle, angle-sum meter, presets
  - PAP位置: left/right (handed side +), up/down
  - ホール設計: spans, bridge, hole diameters, pitch (thumb / middle / ring, forward and lateral), depths and density
  - ボールとコア: ball catalog, core shape, shell transparency, weight, top weight, circumference, PIN–CG, PIN–MB, CG direction (angle, or measured CG–MB distance + side, from the `rck6h6` branch), mark tolerances, 3D layers
  - 重心モデル: RG, differential, intermediate differential (maker values, undrilled)
  - 投球・レーンと摩擦
- **`main`**: a full-height stage, as in the first version: header (title, layout notation, share/JSON/reset), the 3D viewport (view buttons bottom right: spin, layout / PIN / PAP / grip front), the results strip (distances PIN→PAP … PIN→hole edge, pin buffer, pitches, drilled RG/diff, flare, static weights, breakpoint, hook, entry angle) and the legend bar.
- **Below the stage** (scroll): the same `fieldset` panels for arsenal, layout candidates, drilled specs, lane simulation, 2D layout map (with pitch direction), grip center table, checks, mark tolerance and flare physics.
- State is kept in the URL hash (share link). The result can be copied as JSON.

## Customer and Arsenal Management (`js/manager.js`, `js/store.js`)

Management is added inside the same layout and components. The existing input fields remain the only place where numbers are edited.

- **Fieldset "お客様 / メジャーシート"**: search, select or create a customer.
  - Personal fields: name, kana, member number, phone, email, style, average and notes.
  - Bowler profile: load into or save from the Dual Angle and lane fieldsets (handedness, PAP, speed, rev rate, axis rotation and tilt, launch angle, release board).
  - Measurement sheets: a dated history. Load a sheet into the grip fieldset, update it from there, or add a re-measure. Fit, inserts, pitches and cut notes are stored with the sheet. Pitches are recorded only; the mass model drills at zero pitch.
  - Backup: JSON export and import (merge, or replace).
  - Selecting a customer applies the profile and the current sheet. A note appears when the designer differs from the saved values.
- **Fieldset "固定された基準"**: catalog picker. It loads the core type, RG, differentials (per-weight values when stored) and μ_dry, and can register or overwrite a catalog entry from the current specs.
- **Result "アーセナル"**:
  - Lists the customer's balls by status. Clicking a row loads ball, item and layout into the inputs.
  - 設計の値を保存 writes the designer values and a result summary back. An item also records status, drill date, serial, surface and notes.
  - Drill sheet printing.
  - Arsenal comparison: every planned or drilled ball is simulated on the lane set in the inputs and ordered by total hook. A gap under 1.5 boards with under 3 ft of breakpoint difference is an overlap; a gap over 4 boards is a hole. The midpoint of the largest hole becomes the candidate target.
- **Result "レイアウト候補の比較"**: the current layout, six Dual Angle presets and any added rows, each evaluated with the current design (`js/evaluate.js`).
  - With a target, the score is |hook − target| + |breakpoint − target| / 4 ft. Each warning adds 10 and a gutter adds 20.
  - 適用 writes the layout into the Dual Angle inputs.
- **Privacy**: data is stored under the localStorage key `drilllayout.prostore.v1` and is never sent anywhere. Deletions use a two-step button instead of browser dialogs.

## Limitations

- Arsenal and candidate comparisons hold the bowler and the line fixed. They compare balls and layouts, not the target or the standing position a bowler would choose. The overlap and gap thresholds are starting values for each shop to tune.
- The core geometry is a visual approximation. Marks are entered, not derived from a manufacturer database.
- Drilled-spec holes have zero pitch and a uniform density. Absolute drilled RG is about ±0.01 in (it does not model the manufacturer's core geometry).
- The lane simulation does not model oil depletion (transition). Its board sensitivities agree with USBC data to about 1.5×, and it does not reproduce the effect of differential on entry angle.
