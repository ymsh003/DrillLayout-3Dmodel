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
| `js/oil-pattern.js` | Kegel load tables → board × distance oil grid (µL/board/ft → model units), totals, ratio; library registry (`OilPattern`) |
| `js/data/oil-patterns.js` | Kegel Pattern Library load tables (1,347 patterns, each with its page URL), loaded on first use of the simulation tab |
| `js/lane-view.js` | 3D lane view (USBC lane, oil, arrows, dots, pins) with the simulated ball animated in its real orientation (`LaneView`) |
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
  grip: MeasureSheet.gripSpec(sheet, { bowlingStyle: "oneHand" })   // js/measure.js
});
// d.before / d.after {low, mid, high, diff, intDiff, rgPap}, d.frame {low=PIN′, high=PSA′},
// d.staticWeights {top, side (+ = PAP side), finger (+ = fingers)} oz, d.inertia (oz·in², about CG),
// d.cgOffset (in), d.holes, d.warnings
D.revRateForRg(rpm, d.before.rgPap, d.after.rgPap); // equal rotational energy (helper only; the app uses the entered rpm unchanged)
```

Holes come from a measure sheet (`js/measure.js`, `MeasureSheet.gripSpec`), with the definitions of the original measure sheet:

- span = straight distance from the thumb's inner-diameter edge to the finger opening's edge (grip outer diameter, or the bare diameter without a grip), the two edges facing each other; ring span = main span + ring offset;
- bridge = shortest distance between the two finger openings;
- the grip center lies midway along the main span; without a thumb hole (thumbless, or two-handed without the thumb) the finger centers sit at their reference-line offsets.

Finger positions are solved on the sphere (bisection) so these distances hold exactly for either hand. Each hole is drilled at its outer diameter (grip outer / thumb-solid outer / bare diameter) and depth; a finger grip (1 5/8″) or thumb solid (2 5/8″) puts back the annulus between its inner and outer diameter at 1.15 g/cm³ (cut at the hole depth). Pitch (in) tilts the axis by asin(pitch / R): forward (+) toward the palm (thumb: toward GC, fingers: toward the thumb), lateral (+) toward the handed side. The default density of 1.0 g/cm³ reproduces the USBC balance-hole data. The old `{spanMiddle, fingerDia, …}` grip object is still accepted.

## Lane Simulation (`js/lane-sim.js`)

```js
const S = require("./js/lane-sim.js");
const r = S.simulateShot({
  ball: { radiusIn: R, massOz: d.massAfter, inertia: d.inertia, cgOffsetIn: d.cgOffset, pap: out.pap, gc: out.gripCenter },
  shot: { speedMph: 17, rpm: 350, axisRotation: 45, axisTilt: 10, launchAngle: 1.5, releaseBoard: 15 },
  pattern: { length: 53, volume: 1, house: false, muDry: 0.20 }, // or { grid: OilPattern.gridFor(id), length }
  handedness: "right", cover: { enabled: true }
});
// r.samples[] {x ft, board, speedMph, rpm, mu, laneOil, ballOil, …}, r.track (body-frame contact points = oil rings),
// r.events {fit (skid/hook/roll transitions), breakpoint, atPins {board, entryAngle}, speedLoss13to60, …}
```

The friction is μ(u) = μ_lub + (μ_dry − μ_lub)·exp(−u/u0), where u = lane oil + κ·(coverstock film). Lane oil comes from the length/volume profile, or from a board × distance grid (`pattern.grid`, `OilPattern.gridOf`) when a library pattern is chosen (`oilPattern` id; `Evaluate.patternOf`). Grid: each load row puts T.OIL / boards µL on every board from start to stop, spread evenly over its distance window, 0.5 ft cells, smoothed [¼ ½ ¼] across boards and ±1 ft along; forward loads keep 60 % in their window and carry 40 % evenly to the pattern distance on the same boards (`BRUSH_CARRY`); 1 µL/board/ft = 1.0 unit (fitted with BRUSH_CARRY against the Rule of 31). Calibration: μ_dry 0.20, μ_lub 0.005, u0 10, transfer 0.05, κ 0.5 (Harry RMS 1.04″). `LaneSim.harryCheck(R)` returns the measured vs modelled Harry path, RMS and speed loss (shown in the 計算の精度 card). The app always uses a library pattern: `Evaluate.DEFAULTS.oilPattern` = `2022-starting-house-pattern`, built into `oil-pattern.js` (`OilPattern.DEFAULT_ID`); an empty id resolves to it. The length/volume profile remains for the Harry calibration only. Samples carry the orientation quaternion `q` (body → world) for the lane view. `stopAtFt` ends a run early.

**Strike line** (`evaluate.js` `strikePlanner` / `strikeLine`): targets pocket board 17.5 at 60 ft and, at the pattern distance, the Rule of 31 exit board (pattern length − 31); the entry angle is a result, judged against `ENTRY_BAND` [4, 6]°. For release boards 8, 12 … 36 the launch angle that puts the simulated path on the pocket is solved (regula falsi / Illinois, range −8°…14°, coarse dt 1 ms); rows that gutter, never break, or break outside board 3 are dropped. The release giving the target exit board is interpolated between bracketing rows (else the nearest row), rounded to 0.5 board, and re-solved at dt 0.5 ms. Spat = board at 15 ft on that path, breakpoint from the path events. The UI (`app.js` `runStrike`, `manager.js` `strikeLines`) steps through the rows between frames. The UI draws the line as a top-view lane SVG (oil, path, release, spat, exit and its target ring, breakpoint, pocket) plus an entry gauge with the 4–6° band; the arsenal comparison shows hook bars and a per-ball release/breakpoint board chart. "このラインで投げる" writes release and launch into the delivery. The bowler's rpm is used as entered for the drilled ball (no RG-based adjustment). The lane HUD rpm is the instantaneous spin; in roll it equals v / (2πR), so it rises above the release rev rate in the dry backend. The model is calibrated to the USBC Harry test; see `docs/FIELD-IMPROVEMENTS.md` for validation and known gaps.

## Inch Display

Mixed fractions rounded to 1/16 in (`4 1/2″`, `2 13/16″`); `formatInches(v, {den: 64})` gives 1/64 for measure-sheet## UI Summary

Mobile first. The palette and component CSS come from the first version (`534f65e`); the layout is a single column (max 760 px).

- **Tabs** (`js/sheet-ui.js`, `UIShell.go(tab)`): sticky tab bar with 1 お客様, 2 メジャー・PAP, 3 ボール, 4 レイアウト・3D, 5 アーセナル.
  - Each tab is one vertical scroll ending in a "次へ" button.
  - The last tab is kept in `sessionStorage`.
- **Measure sheet** (`#measureSheet`): laid out like the shop's paper form (P1).
  - Positions are computed from the paper width (`geometry(W)` in `js/sheet-ui.js`) so no two boxes overlap from W = 260 px up. The Playwright check tests this.
  - Per hole: a pitch cross with four arrows. The arrow points where the hole bottom points, and the value sits in that arrow's arm. A tap steps 1/16″ that way (through zero).
  - Finger forward = ↓ (toward the thumb); thumb forward = ↑; lateral + = toward the bowler's hand (→ for a right-hander).
  - On the form: hole size in each circle, depth, bridge (arrow between the openings), spans (arrows to the thumb), thumb solid, thumb depth, thumb offset.
  - Cards per hole: exact pitch, grip type (picture tiles), grip inner and outer (bare diameter for "none"), grip inner-shape lift (edge to grip), thumb solid, thumb inner, thumb offset, oval (thumb), double drill.
  - Grip types (`MeasureSheet.GRIP_TYPES`): oval (Perfect Oval, lift 0), semi (Semi-Super Bump, 1/32″), tip (Power Lift, 1/32″), powerNub (Power Nub, 1/64″), none (bare). `GRIP_ALIASES` maps older values (powerOval → oval, rubberSheet → none). `gripProfile(type, innerDia, ex, n)` gives the inner opening in the hole plane (x toward the handed side, y toward the fingertips; gripping side −y): oval = ellipse of equal area, x semi-axis ×(1 + 0.06·ex); semi = cos² bump of height lift·ex over ±0.9 rad; tip = chord at y = −(r − lift·ex); nub = three cos² bumps at 0, ±0.42 rad. The sheet diagram, the card section and the 3D insert (inner wall and rim, feature panels highlighted) draw it with ex = 3; mass properties keep the round inner diameter.
  - Top row: span measuring mode (`spanMode`).
  - Left-handed mirrors the finger columns and the lateral directions. A thumbless sheet shows the no-thumb offsets instead of the spans and thumb.
- **Thumb offset** (`thumbOffset`, ±1″, 1/16″): the spans are laid out from the centerline thumb, then the thumb alone moves sideways (+ = toward the handed side). The fingers stay.
- **Span mode** (`spanMode` e2e / e2g). Finger edge radius: e2e = opening (drillDia/2); e2g = `gripEdge` = innerDia/2 − lift (the inner shape stands in on the gripping side, moving the pad away from the thumb). `MeasureSheet.GRIP_TYPES[].lift` holds estimates; `<finger>GripLift` overrides (−1 = from the shape). The layout uses the selected mode; `span` carries both (`span.e2e`, `span.e2g`).
- **Hole shapes** (`holeSizing().sections`): `[{from, to, shapes:[{cx, cy, r, ax, ay, bx, by}]}]` in hole-plane inches (x = handed side, y = up the sheet). A shape is a slot: points within r of the segment (cx+ax, cy+ay)–(cx+bx, cy+by). The same description drives mass (`DrillPhysics.gridMassProps`, 40×40 grid × 24 z-steps clipped to the sphere; within 3% of exact for round holes), span edges (`supportOf`), the 3D cavities (`app.js` `cavityPanels`) and the card section SVG. `sectionsIn` = "insert" (inside the insert bore; bore by `holeMassProps`, put-back = bore − sections) or "ball".
- **Double drill / 段掘り** (`<hole>Dd` yes/no, `DdCount` 2–4, `DdAlign` bottom/center/top, `Dd{1..3}Depth`, `Dd{2..4}Delta`). Every bit goes from the surface to its own depth; the last to the hole depth. Bit i = d + Δ_i. bottom: cy = r_i − r_1 (lower edge fixed, stepped), top: cy = r_1 − r_i, center: 0. The section at each depth is the union of the bits reaching it. The opening (span) is bit 1.
- **Oval thumb** (`thumbOval`, `thumbOvalMm` W, `thumbOvalAngle` α from the horizontal, `thumbOvalSide` both/back/front, `thumbOvalDepth` −1 = full). Pilot = thumb inner; the bit is moved as an end mill from the pilot center: both = ±W/2 along α, back/front = W to one end. Table move per end Z = W/2 or W, X = Z cos α, Y = Z sin α, passes ≤ .030″ (Jayhawk Oval Maker II; Ebonite chart 20°/.120″ → X .113, Y .041). Shape = slot of radius d/2 along the cut.
- **Grip center** (`DrillPhysics.gripCenterOf`): grip line = thumb-hole center → midpoint of the middle and ring holes (`gcFingers: "all"` adds the pinky); GC = its midpoint. Without a thumb hole, GC = bridge center. `gripHolesFromSheet` lays the holes out, then rotates them rigidly (`frameMap`) so the defined GC and grip line land on the layout's GC and centerline. An offset thumb therefore tilts the grip line and moves the GC.
- **Spans as drilled** (`DrillPhysics.gripSpans`): per finger `{mode, sheet, actual, e2e, e2g}`. Sheet = from the centerline thumb, actual = from the moved thumb. Shown under each span on the sheet and drawn on the 3D ball (layer `spans`, view button "グリップ側から").
- **Pinky hole** (`pinky` yes/no, `pinkyBareDia`, `pinkyDepth`, `pinkySpan`, `pinkyGap` = ring–pinky bridge, pitches, `pinkyNoThumbOffset`, double drill). Solved on the sphere like the ring finger (span + bridge by bisection).
- **Marking plan** (`DrillPhysics.markingPlan(holes, layout)`): each hole center as surface distances from the layout GC along the centerline (+ fingers) and across (+ handed side); thumb-to-hole center chords (divider); bridges (edges and centers); with an offset thumb, the tilt between the sheet grip line (centerline thumb) and the drilled one, and the GC shift. Shown in the layout tab card "作図".
- **Customer search**: only matches are listed (no browsing list); with an empty search the screen shows the number of customers.
- **3D view**: sticky at the top of the layout tab (`3Dを小さく` toggles its height).
  - Markers: PIN, CG, PAP, GC, MB. PSA is not drawn; MB is the mark used in shops.
  - The post-drill principal axes (PIN′/MB′) are drawn only with the `drilled` layer, which is off by default.
- Every numeric item is a one-line "label … `<select>`" row. Its options run from min to max in the item's step; an off-grid value (for example a catalog RG) is shown as an extra option.
- Ball picker: maker → model (→ weight).
  - Makers come from `Catalog.allBrands()`, which merges the USBC Approved Ball List with the maker spec catalog.
  - Models come from `Catalog.products(brand)`, newest USBC approval first, grouped by year; ★ marks models with maker RG/Diff.
  - A USBC-only model is referenced as `{ballKey, ball}`. Its box RG/Diff are stored in the arsenal item's ball snapshot.
- 3D core: `CORE_SHAPES.balls[ballKey]` names a core in `js/data/core-shapes.js` (`DesignerAPI.setCoreShape(key)`). Each core has a method `m`:
  - `traced`: slices `s` from Storm 360° images.
  - `cutaway`: a lathe profile `p` from the AI cutaway images.
  - `image`: a lathe profile `p` from one Hammer core image.
  - A ball with no core uses `CORE_SHAPES.template`, scaled by Diff (height × (0.8 + 4·Diff)).
  - Lathe and template shapes get an elliptic section when asymmetric: aspect 1 + 1.5·min(0.4, intDiff/Diff), long axis along the intermediate axis.
  - The shape is visual only. See `docs/CORE-SHAPES.md`.
- Measure sheet: the paper form with every value as a labelled, colour-coded pill at its place (tap = native picker), plus a summary in words.
- Coverstock: `Catalog.coverTypeOf(cover)` → solid / pearl / hybrid / reactive / urethane / polyester / unknown; cover name, type, box finish and hardness are kept in the arsenal snapshot.
- Tabs: お客様 → メジャー → モデル → アーセナル → シミュレーション. The model tab picks the ball shown (標準 = designer defaults for the ball keys, or one of the customer's arsenal balls). The arsenal tab holds the ball picker (maker → ball → weight), RG・Diff, marks and the item record; tapping a card loads it for editing. The simulation tab shows the 3D lane (後ろから / 追いかける / 上から = the 2D board chart), playback, results, the oil pattern and the delivery inputs.
- State is kept in the URL hash (share link). The result can be copied as JSON.

port.
- State is kept in the URL hash (share link). The result can be copied as JSON.

## Workflow and Data Model (`js/store.js`, `js/measure.js`, `js/catalog.js`, `js/manager.js`)

The operational workflow is: customer (personal info) → measure sheet → layout model and flare → maker-catalog ball → arsenal.

| Record | Fields |
|---|---|
| Customer | familyName, givenName, kana, code (registration no.), handedness, bowlingStyle (oneHand / twoHand / thumbless), twoHandThumbUse, phone, email, notes, history [{at, summary, reason, fields}] — personal information only |
| Measure sheet (per customer, dated; newest = current) | middleSpan, ringSpanOffset, bridge; per finger: GripType, GripOuter, GripInner, BareDia, Depth, PitchFwd, PitchLat, NoThumbOffset; thumbInner, thumbSolid (yes/no), thumbSolidOuter, thumbDepth, thumbPitchFwd/Lat, thumbOffset; thumbOval, thumbOvalMm, thumbOvalAngle, thumbOvalSide, thumbOvalDepth; per hole: Dd, DdCount, DdAlign, Dd{i}Depth, Dd{i}Delta; papOver, papUp; speed (stored in mph; entered and shown in km/h, factor 1.609344), rpm, axisRot, axisTilt, launch, release; notes |
| Ball | maker catalog entry (read-only; `js/data/ball-spec-catalog.js`: brand, name, core, coverstock, box finish, specsByWeight {lb: rg, diff, intDiff}, source URL) or a ball registered in the shop (same shape) |
| Arsenal item | ballKey (maker) or ballId (registered) + snapshot of the ball's catalog values, status (owned / planned / retired), measureId (the sheet it is / will be drilled with), weightLb, marks (pinToCg, cgAngle, pinToMb, topWeight, axis errors), layout (drill, pinPap, val, layoutKnown), serial, surface, muDry override, drilledAt, acquiredAt, notes, last results |

- Ranges and steps follow the original measure sheet (span and depth 1/32″, bridge and thumb inner 1/64″, pitch 1/16″; grip outers 7/8, 31/32, 63/64, 1 1/32″ with their inner-diameter lists; bare sizes 32/64–80/64″; thumb-solid outers 1 1/8, 1 1/4, 1 3/8″).
- `toDesignerState({customer, measure, ball, item})` builds the model input: handedness and bowling style from the customer, all sheet fields, the ball's RG/differentials at the item's weight (nearest published weight when that weight is not published, flagged), μ_dry (registered value if any; `estimateMuDry` returns null because no grit→friction data exist, so the calibrated 0.20 is used), and the item's marks and layout. An item is always modelled with its own sheet.
- UI: the "メジャーシート" fieldset is the sheet editor; with a customer selected, every edit (and PAP / delivery edits) is saved to the selected sheet. Personal info is saved explicitly with a change summary and reason. The ball fieldset searches the maker catalog by brand and name and shows the per-weight specs, source and USBC Approved Ball List status; changing the weight switches to that weight's catalog values. The arsenal lists owned, planned and retired balls, adds the selected ball as planned or owned, marks a planned ball as drilled, prints drill and measure sheets, and compares the arsenal (overlap under 1.5 boards and 3 ft breakpoint; gap over 4 boards).
- Version-1 data (customer profile with PAP / speed, drilled-hole diameters) is migrated: profile values move to each sheet, drilled diameters become bare holes, "drilled" becomes "owned".
- **Privacy**: data is stored under the localStorage key `drilllayout.prostore.v1` and is never sent anywhere. Deletions use a two-step button instead of browser dialogs.

## Limitations

- Arsenal and candidate comparisons hold the bowler and the line fixed. They compare balls and layouts, not the target or the standing position a bowler would choose. The overlap and gap thresholds are starting values for each shop to tune.
- The core geometry is a visual approximation. Marks (pin-out, PIN–MB, CG) are entered per ball; RG and differentials come from the maker catalog.
- Grip shapes (tip, semi bump, nub) are modelled as plain cylinders of their inner diameter. Removed material has a uniform density. Absolute drilled RG is about ±0.01 in (it does not model the manufacturer's core geometry).
- The lane simulation does not model oil depletion (transition). Its board sensitivities agree with USBC data to about 1.5×, and it does not reproduce the effect of differential on entry angle.
