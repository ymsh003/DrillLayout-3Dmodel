/*
 * Measure sheet (メジャーシート): field definitions, option lists and the
 * conversion from a measure sheet to the hole geometry used by the physics.
 *
 * Follows the original measure-sheet prototype (bowling-drill-3d-prototype.html):
 *  - Main span (中指) and the ring finger as an offset from it (薬指 +/-), 1/32″ steps.
 *  - Span = from the thumb hole's inner-diameter edge (thumb solid inner edge when
 *    a thumb solid is used) to the finger hole's opening edge: the grip OUTER
 *    diameter when a finger grip is used, the bare (drilled) diameter otherwise.
 *  - Bridge = shortest distance between the two finger openings (grip outer diameters).
 *  - Finger grips: type, outer diameter (= drilled hole) and inner diameter (finger size).
 *    Without a grip (素掘り / 板ゴム) the hole is drilled at the bare diameter.
 *  - Thumb: inner diameter, thumb solid used / not used, thumb solid outer diameter.
 *  - Pitches per hole: forward/reverse along the grip centerline and lateral
 *    (side) perpendicular to it, ±1″ in 1/16″ steps. Depth in 1/32″ steps.
 *  - Thumbless / two-handed without the thumb: no thumb hole; finger positions are
 *    then given as offsets from the reference line (基準線オフセット).
 *  - Thumb offset (サムオフセット): the thumb hole is moved sideways from the grip
 *    centerline after the spans are laid out from the centerline position, so the
 *    fingers stay and the actual thumb-to-finger distances change (the sheet span
 *    and the actual span differ). ±1″ in 1/16″ steps; + = toward the bowler's
 *    handed side, like lateral pitch.
 *  - Double drill (ダブルドリル) per hole: the hole is drilled as an upper hole and a
 *    lower hole (2–5 holes in steps). In principle they are the same round hole on
 *    the same center; the lower hole(s) can be a different size (Δ diameter) and be
 *    shifted on purpose, each step by the same amount in one direction (stepped /
 *    階段状). Recorded as: number of holes, depth of the upper hole, Δ diameter of
 *    the lowest hole, shift per step (mm) and its direction. The opening on the
 *    surface is the upper hole, so spans are not changed by the lower holes.
 *  - Oval thumb (オーバル): after the round hole the table is moved along the oval
 *    angle and the hole cut again, in passes of at most .030″ (Jayhawk Oval Fitting
 *    System): table moves X = W·cos θ, Y = W·sin θ for an added width W; the round
 *    hole + W is the oval's long size, the full depth (parallel cut). θ is measured
 *    from the hole's horizontal line (BallReviews: "the horizontal line vs the
 *    direction of the widest part of your thumb"); 45° is the standard starting
 *    point. Mirrored for left-handers. The cut is made to the back (palm) side so
 *    the span stays, or to the front (fingers) side, which shortens the span.
 *  - Span measuring (spanMode): "e2e" edge to edge = thumb inner edge → finger
 *    hole opening edge (the drilled hole / grip outer diameter); "e2g" edge to
 *    grip = thumb inner edge → the grip's inner (gripping) edge, i.e. the opening
 *    edge + the grip wall (outer − inner)/2 + the height of the inner shape on the
 *    gripping side (Power Lift / Semi bump / Nub; estimated, editable).
 *  - Pinky hole (小指): optional, bare, placed by its span from the thumb and the
 *    ring–pinky bridge (薬指–小指ブリッジ: shortest distance between the ring and
 *    pinky openings, like the bridge).
 *  - Grip center (GC): midpoint of the grip line, which joins the thumb-hole
 *    center and the midpoint between the middle and ring holes (so an offset thumb
 *    tilts the grip line and moves the GC). Without a thumb hole the GC is the
 *    center of the bridge. With a pinky hole the finger midpoint can include it
 *    (gcFingers: "mr" = middle + ring, the definition; "all" = all finger holes).
 *
 * Units: inches. Works in the browser (window.MeasureSheet) and in Node.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MeasureSheet = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const range64 = (a, b) => { const o = []; for (let i = a; i <= b; i++) o.push(i / 64); return o; };

  // Insert lengths (original prototype constants)
  const FINGER_GRIP_LENGTH = 1 + 5 / 8;
  const THUMB_SOLID_LENGTH = 2 + 5 / 8;
  /** Insert material (urethane / rubber), g/cm³ — added back over the insert's annulus. */
  const INSERT_DENSITY = 1.15;

  /**
   * Finger grips. `lift` = how far the inner shape stands in from the inner
   * diameter on the gripping side (toward the thumb), used for edge-to-grip spans.
   * Makers give the shapes (Turbo 2019 catalog: Milled/Perfect Oval "flat through
   * the center", Power Lift 1/4″, Semi-Tip "smooth rounded bump close to the front
   * edge", Power Nubs "rows of small raised bumps") but not their heights: the
   * values are estimates, editable per hole.
   */
  const GRIP_TYPES = [
    { value: "none", label: "使用なし（素掘り）", bare: true, lift: 0 },
    { value: "semi", label: "Semi-Super Bump", lift: 1 / 32 },
    { value: "tip", label: "チップグリップ / Power Lift", lift: 1 / 32 },
    { value: "oval", label: "Perfect Oval", lift: 0 },
    { value: "powerOval", label: "Power Oval", lift: 1 / 64 },
    { value: "powerNub", label: "Power Nub", lift: 1 / 64 },
    { value: "rubberSheet", label: "板ゴム", bare: true, lift: 0 }
  ];
  const GRIP_OUTERS = [7 / 8, 31 / 32, 63 / 64, 1 + 1 / 32];
  const GRIP_INNER_BY_OUTER = {
    "0.875": range64(34, 49),
    "0.96875": range64(36, 52),
    "0.984375": range64(36, 52),
    "1.03125": [53, 54, 55, 56, 58].map(s => s / 64)
  };
  const BARE_FINGER_SIZES = range64(32, 80);
  // Turbo urethane thumb solids 1-1/8, 1-1/4, 1-3/8 (2-5/8″ drill depth) and 1-1/2 (3″)
  const THUMB_SOLID_OUTERS = [1 + 1 / 8, 1 + 1 / 4, 1 + 3 / 8, 1 + 1 / 2];
  const SPAN_MODES = [
    { value: "e2e", label: "エッジ to エッジ（サムの端 → 指穴の端）" },
    { value: "e2g", label: "エッジ to グリップ（サムの端 → グリップ内径の端）" }
  ];
  const MM = 1 / 25.4;
  /** Jayhawk: never move more than .030″ per pass. */
  const OVAL_PASS_MAX = 0.03;
  const HOLES = ["thumb", "middle", "ring", "pinky"];
  const BOWLING_STYLES = [
    { value: "oneHand", label: "片手投げ" },
    { value: "twoHand", label: "両手投げ" },
    { value: "thumbless", label: "サムレス" }
  ];

  /**
   * Numeric fields of the sheet: [key, label, min, max, step]. Ranges and steps
   * are those of the original measure sheet.
   */
  const NUMERIC = {
    middleSpan: ["メインスパン（中指）", 2.5, 5.5, 1 / 32],
    ringSpanOffset: ["薬指 +/-", -0.5, 0.5, 1 / 32],
    bridge: ["ブリッジ", 3 / 16, 1 / 2, 1 / 64],
    thumbInner: ["サム内径", 0.5, 1.25, 1 / 64],
    thumbDepth: ["サム深さ", 0, 4.5, 1 / 32],
    middleDepth: ["中指 深さ", 0, 3.5, 1 / 32],
    ringDepth: ["薬指 深さ", 0, 3.5, 1 / 32],
    thumbPitchFwd: ["サム 前後ピッチ", -1, 1, 1 / 16],
    thumbPitchLat: ["サム 左右ピッチ", -1, 1, 1 / 16],
    middlePitchFwd: ["中指 前後ピッチ", -1, 1, 1 / 16],
    middlePitchLat: ["中指 左右ピッチ", -1, 1, 1 / 16],
    ringPitchFwd: ["薬指 前後ピッチ", -1, 1, 1 / 16],
    ringPitchLat: ["薬指 左右ピッチ", -1, 1, 1 / 16],
    middleNoThumbOffset: ["中指 基準線オフセット", -2, 3, 1 / 32],
    ringNoThumbOffset: ["薬指 基準線オフセット", -2, 3, 1 / 32],
    thumbOffset: ["サムオフセット", -1, 1, 1 / 16],
    pinkySpan: ["小指スパン", 2, 5.5, 1 / 32],
    pinkyGap: ["薬指–小指ブリッジ", 1 / 8, 1, 1 / 64],
    pinkyBareDia: ["小指 穴径", 0.5, 1, 1 / 64],
    pinkyDepth: ["小指 深さ", 0, 2.5, 1 / 32],
    pinkyPitchFwd: ["小指 前後ピッチ", -1, 1, 1 / 16],
    pinkyPitchLat: ["小指 左右ピッチ", -1, 1, 1 / 16],
    pinkyNoThumbOffset: ["小指 基準線オフセット", -2, 3, 1 / 32],
    thumbOvalMm: ["サム オーバル幅（追加分, mm）", 0.25, 3, 0.25],
    thumbOvalAngle: ["サム オーバル角度", 0, 175, 5],
    middleGripLift: ["中指 内径形状の張り出し", 0, 1 / 16, 1 / 128],
    ringGripLift: ["薬指 内径形状の張り出し", 0, 1 / 16, 1 / 128],
    thumbDdCount: ["サム ダブルドリル 穴数", 2, 5, 1],
    thumbDdUpperDepth: ["サム 上穴の深さ", 1 / 4, 3, 1 / 16],
    thumbDdLowerDelta: ["サム 下穴径の差", -1 / 8, 1 / 8, 1 / 64],
    thumbDdShiftMm: ["サム 下穴のずらし量 (mm/段)", 0, 3, 0.25],
    thumbDdShiftAngle: ["サム ずらす向き", 0, 345, 15],
    middleDdCount: ["中指 ダブルドリル 穴数", 2, 5, 1],
    middleDdUpperDepth: ["中指 上穴の深さ", 1 / 4, 3, 1 / 16],
    middleDdLowerDelta: ["中指 下穴径の差", -1 / 8, 1 / 8, 1 / 64],
    middleDdShiftMm: ["中指 下穴のずらし量 (mm/段)", 0, 3, 0.25],
    middleDdShiftAngle: ["中指 ずらす向き", 0, 345, 15],
    ringDdCount: ["薬指 ダブルドリル 穴数", 2, 5, 1],
    ringDdUpperDepth: ["薬指 上穴の深さ", 1 / 4, 3, 1 / 16],
    ringDdLowerDelta: ["薬指 下穴径の差", -1 / 8, 1 / 8, 1 / 64],
    ringDdShiftMm: ["薬指 下穴のずらし量 (mm/段)", 0, 3, 0.25],
    ringDdShiftAngle: ["薬指 ずらす向き", 0, 345, 15],
    pinkyDdCount: ["小指 ダブルドリル 穴数", 2, 5, 1],
    pinkyDdUpperDepth: ["小指 上穴の深さ", 1 / 4, 3, 1 / 16],
    pinkyDdLowerDelta: ["小指 下穴径の差", -1 / 8, 1 / 8, 1 / 64],
    pinkyDdShiftMm: ["小指 下穴のずらし量 (mm/段)", 0, 3, 0.25],
    pinkyDdShiftAngle: ["小指 ずらす向き", 0, 345, 15],
    papOver: ["PAP 左右", -7, 7, 1 / 16],
    papUp: ["PAP 上下", -3, 3, 1 / 16]
  };

  /** Defaults of a new sheet (original prototype defaults where it has them). */
  const DEFAULTS = {
    middleSpan: 4, ringSpanOffset: 0, bridge: 1 / 4,
    middleGripType: "oval", middleGripOuter: 31 / 32, middleGripInner: 25 / 32, middleBareDia: 25 / 32,
    middleDepth: 1.5, middlePitchFwd: 0, middlePitchLat: 0, middleNoThumbOffset: 0,
    ringGripType: "oval", ringGripOuter: 31 / 32, ringGripInner: 3 / 4, ringBareDia: 3 / 4,
    ringDepth: 1.5, ringPitchFwd: 0, ringPitchLat: 0, ringNoThumbOffset: 0,
    thumbInner: 1, thumbSolid: "yes", thumbSolidOuter: 1.25, thumbDepth: 2.5, thumbPitchFwd: 0, thumbPitchLat: 0, thumbOffset: 0,
    // オーバル (thumb): added width (mm), angle from the horizontal line, cut side
    thumbOval: "no", thumbOvalMm: 1.5, thumbOvalAngle: 45, thumbOvalSide: "back",
    // ダブルドリル: upper + lower hole(s); same circle on the same center by default
    thumbDd: "no", thumbDdCount: 2, thumbDdUpperDepth: 1, thumbDdLowerDelta: 0, thumbDdShiftMm: 0, thumbDdShiftAngle: 270,
    middleDd: "no", middleDdCount: 2, middleDdUpperDepth: 3 / 4, middleDdLowerDelta: 0, middleDdShiftMm: 0, middleDdShiftAngle: 90,
    ringDd: "no", ringDdCount: 2, ringDdUpperDepth: 3 / 4, ringDdLowerDelta: 0, ringDdShiftMm: 0, ringDdShiftAngle: 90,
    pinkyDd: "no", pinkyDdCount: 2, pinkyDdUpperDepth: 1 / 2, pinkyDdLowerDelta: 0, pinkyDdShiftMm: 0, pinkyDdShiftAngle: 90,
    // span measuring: edge to edge / edge to grip; grip inner-shape lift (-1 = from the shape)
    spanMode: "e2e", middleGripLift: -1, ringGripLift: -1,
    // 小指 (pinky) hole, off by default
    pinky: "no", pinkySpan: 3.5, pinkyGap: 1 / 4, pinkyBareDia: 5 / 8, pinkyDepth: 1, pinkyPitchFwd: 0, pinkyPitchLat: 0,
    pinkyNoThumbOffset: -0.5,
    // which finger holes set the finger midpoint of the grip line
    gcFingers: "mr",
    // 個人PAP・回転軸 (measured with the sheet)
    papOver: 5, papUp: 0.5
  };
  const KEYS = Object.keys(DEFAULTS);
  const FINGERS = ["middle", "ring"];

  const near = (a, b) => Math.abs(a - b) < 1e-6;
  const gripType = v => GRIP_TYPES.find(t => t.value === v) || GRIP_TYPES[3];
  const isBare = type => !!gripType(type).bare;
  function innerOptions(outer) {
    const k = Object.keys(GRIP_INNER_BY_OUTER).find(x => near(+x, outer));
    return k ? GRIP_INNER_BY_OUTER[k] : range64(32, Math.floor(outer * 64) - 2);
  }

  /** Does this bowler use a thumb hole? (customer.bowlingStyle / twoHandThumbUse) */
  function hasThumbHole(p = {}) {
    const style = p.bowlingStyle || "oneHand";
    if (style === "thumbless") return false;
    if (style === "twoHand") return p.twoHandThumbUse !== "no";
    return true;
  }

  const isOn = v => v === "yes" || v === "one" || v === "both"; // older sheets: "one" / "both"
  /** Grip inner-shape lift (in) of a finger hole: the per-hole value, or the shape's estimate. */
  function gripLift(s, hole) {
    if (hole !== "middle" && hole !== "ring") return 0;
    const t = gripType(s[hole + "GripType"]);
    if (t.bare) return 0;
    const v = +s[hole + "GripLift"];
    return Number.isFinite(v) && v >= 0 ? v : t.lift || 0;
  }

  /**
   * Oval thumb: added width W (in), angle θ (deg, from the horizontal line), cut
   * side ("back" = palm side, keeps the span; "front" = finger side), the
   * oval's long size and the table moves (Jayhawk): X = W·cos θ, Y = W·sin θ, in
   * passes of at most .030″.
   */
  function ovalOf(s, hole, d) {
    if (hole !== "thumb" || !isOn(s.thumbOval)) return null;
    const mm = +s.thumbOvalMm || 0, W = mm * MM, angle = +s.thumbOvalAngle || 0;
    const rad = angle * Math.PI / 180, passes = Math.max(1, Math.ceil(W / OVAL_PASS_MAX - 1e-9));
    return { mm, extra: W, angle, side: s.thumbOvalSide === "front" ? "front" : "back", long: d + W, short: d,
      moveX: W * Math.cos(rad), moveY: W * Math.sin(rad), passes, passX: W * Math.cos(rad) / passes, passY: W * Math.sin(rad) / passes };
  }

  /**
   * Double drill: holes i = 0 (upper) … n−1 (lowest). Hole i reaches depth z_i
   * (upper: the upper depth, the lowest: the full depth, evenly between), has the
   * diameter d + Δ·i/(n−1) and is shifted i·step along the direction (deg,
   * 0 = toward the handed side, 90 = toward the fingers).
   */
  function doubleDrillOf(s, hole, d, depth) {
    if (!isOn(s[hole + "Dd"])) return null;
    const n = Math.max(2, Math.min(5, Math.round(+s[hole + "DdCount"] || 2)));
    const up = Math.min(Math.max(+s[hole + "DdUpperDepth"] || 0, 1 / 64), depth);
    const delta = +s[hole + "DdLowerDelta"] || 0, stepMm = +s[hole + "DdShiftMm"] || 0, angle = +s[hole + "DdShiftAngle"] || 0;
    const holes = [];
    for (let i = 0; i < n; i++) holes.push({ i, to: i === n - 1 ? depth : up + (depth - up) * i / (n - 1), dia: d + delta * i / (n - 1), shift: stepMm * MM * i });
    return { n, upperDepth: up, delta, stepMm, angle, concentric: stepMm === 0 && delta === 0, holes };
  }

  /**
   * Profile of the hole the finger goes into, from the surface: [{from, to, dia}],
   * dia = round hole of the same area. At a depth the hole is the union of the
   * double-drill holes that reach it (estimated as the largest one stretched over
   * the shifts), plus the oval's added width W over the full depth (area d·W).
   */
  function profileOf(d, depth, dd, oval) {
    const W = oval ? oval.extra : 0;
    const area = (dia, len) => Math.PI * dia * dia / 4 + dia * (len + W);
    const eq = A => Math.sqrt(4 * A / Math.PI);
    if (!dd) return [{ from: 0, to: depth, dia: eq(area(d, 0)) }];
    const out = [];
    let from = 0;
    for (let k = 0; k < dd.holes.length; k++) {
      const to = dd.holes[k].to;
      if (to <= from + 1e-9) continue;
      const live = dd.holes.slice(k);
      const dia = Math.max(...live.map(h => h.dia)), len = live[live.length - 1].shift - live[0].shift;
      out.push({ from, to, dia: eq(area(dia, len)) });
      from = to;
    }
    return out;
  }

  /**
   * Size of one hole from the sheet.
   *  drillDia   diameter of the drilled hole (= opening on the surface)
   *  innerDia   diameter the finger / thumb goes into (upper hole when double drilled)
   *  insertLen  insert length (0 = no insert)
   *  gripEdge   radius from the center to the grip's gripping edge (edge-to-grip spans)
   *  profile    same-area diameters of the finger hole by depth (double drill / oval)
   */
  function holeSizing(m, hole) {
    const s = { ...DEFAULTS, ...m }, r = holeSizingRound(s, hole);
    const lift = gripLift(s, hole);
    const out = { ...r, lift, gripEdge: r.insertLen > 0 && r.innerDia < r.drillDia ? r.innerDia / 2 - lift : r.drillDia / 2 };
    const oval = ovalOf(s, hole, r.innerDia), dd = doubleDrillOf(s, hole, r.innerDia, r.depth);
    if (oval) out.oval = oval;
    if (dd) out.dd = dd;
    if (oval || dd) {
      // bare hole: cut in the ball; with an insert: cut in the insert (its length)
      const inIns = r.insertLen > 0 && r.innerDia < r.drillDia;
      out.profile = profileOf(r.innerDia, inIns ? r.insertLen : r.depth, dd && inIns ? { ...dd, holes: dd.holes.map(h => ({ ...h, to: Math.min(h.to, r.insertLen) })) } : dd, oval);
      out.profileIn = inIns ? "insert" : "ball";
    }
    return out;
  }
  function holeSizingRound(m, hole) {
    const s = { ...DEFAULTS, ...m };
    if (hole === "thumb") {
      const solid = s.thumbSolid !== "no";
      const inner = solid ? Math.min(s.thumbInner, s.thumbSolidOuter) : s.thumbInner;
      const drill = solid ? s.thumbSolidOuter : inner;
      return { hole, type: solid ? "thumbSolid" : "bare", label: solid ? "サムソリッド" : "サム素掘り",
        drillDia: drill, innerDia: inner, insertLen: solid ? Math.min(THUMB_SOLID_LENGTH, s.thumbDepth) : 0,
        wall: (drill - inner) / 2, depth: s.thumbDepth };
    }
    if (hole === "pinky") {
      const d = s.pinkyBareDia;
      return { hole, type: "none", label: "素掘り", drillDia: d, innerDia: d, insertLen: 0, wall: 0, depth: s.pinkyDepth };
    }
    const type = s[hole + "GripType"];
    const depth = s[hole + "Depth"];
    if (isBare(type)) {
      const d = s[hole + "BareDia"];
      return { hole, type, label: gripType(type).label, drillDia: d, innerDia: d, insertLen: 0, wall: 0, depth };
    }
    const outer = s[hole + "GripOuter"];
    const inner = Math.min(s[hole + "GripInner"], outer);
    return { hole, type, label: gripType(type).label, drillDia: outer, innerDia: inner,
      insertLen: Math.min(FINGER_GRIP_LENGTH, depth), wall: (outer - inner) / 2, depth };
  }

  /**
   * Hole geometry for the physics (DrillPhysics.gripHoles) from a sheet and the
   * customer's bowling style. Positions are solved on the sphere there, so the
   * spans and the bridge hold exactly as defined above.
   */
  function gripSpec(m, profile) {
    const s = { ...DEFAULTS, ...m };
    const thumb = hasThumbHole(profile || s);
    const holes = {};
    const pinky = s.pinky === "yes";
    for (const h of [...(thumb ? ["thumb"] : []), ...FINGERS, ...(pinky ? ["pinky"] : [])]) {
      holes[h] = { ...holeSizing(s, h), pitchFwd: +s[h + "PitchFwd"] || 0, pitchLat: +s[h + "PitchLat"] || 0 };
      if (!thumb && h !== "thumb") holes[h].noThumbOffset = +s[h + "NoThumbOffset"] || 0;
    }
    if (thumb) holes.thumb.offset = +s.thumbOffset || 0;
    if (pinky) Object.assign(holes.pinky, { span: s.pinkySpan, gap: s.pinkyGap });
    return { spec: 2, hasThumb: thumb, spanMode: s.spanMode === "e2g" ? "e2g" : "e2e", gcFingers: s.gcFingers === "all" ? "all" : "mr", middleSpan: s.middleSpan, ringSpan: s.middleSpan + s.ringSpanOffset, bridge: s.bridge,
      insertDensity: INSERT_DENSITY, holes };
  }

  /** Checks a sheet; returns [{level, text}]. */
  function validate(m, profile) {
    const s = { ...DEFAULTS, ...m }, out = [];
    for (const [k, [label, min, max]] of Object.entries(NUMERIC)) {
      const v = s[k];
      if (/GripLift$/.test(k) && v === -1) continue; // from the shape
      if (!Number.isFinite(v)) out.push({ level: "warn", text: `${label} が数値ではありません` });
      else if (v < min - 1e-9 || v > max + 1e-9) out.push({ level: "warn", text: `${label} が入力範囲 ${min}–${max} の外です` });
    }
    const holes = [...(hasThumbHole(profile || s) ? ["thumb"] : []), ...FINGERS, ...(s.pinky === "yes" ? ["pinky"] : [])];
    for (const h of holes) {
      const z = holeSizing(s, h);
      const name = { thumb: "サム", middle: "中指", ring: "薬指", pinky: "小指" }[h];
      if (h !== "thumb" && !isBare(z.type) && s[h + "GripInner"] > s[h + "GripOuter"]) out.push({ level: "warn", text: `${name}グリップの内径が外径を超えています` });
      if (h === "thumb" && s.thumbSolid !== "no" && s.thumbInner > s.thumbSolidOuter) out.push({ level: "warn", text: "サム内径がサムソリッド外径を超えています" });
      if (z.insertLen > 0 && z.wall < 1 / 32 - 1e-9) out.push({ level: "warn", text: `${name}：インサートの肉厚が 1/32″ 未満です` });
      if (z.insertLen > 0 && z.depth < (h === "thumb" ? THUMB_SOLID_LENGTH : FINGER_GRIP_LENGTH) - 1e-9)
        out.push({ level: "info", text: `${name}：深さ（${z.depth.toFixed(3)}″）がインサート長より浅いため、インサートは深さで切って計算します` });
      if (z.oval && z.profileIn === "insert" && z.oval.long > z.drillDia - 1 / 32) out.push({ level: "warn", text: `${name}：オーバルの長さ（${z.oval.long.toFixed(3)}″）がソリッドの外径に近すぎます` });
      if (z.oval && z.oval.extra > 0.12 + 1e-9) out.push({ level: "info", text: `${name}：オーバル幅 ${z.oval.mm}mm は Jayhawk の早見表の範囲（.120″ ≒ 3mm）を超えます` });
      if (z.dd) {
        if (z.dd.upperDepth >= z.depth - 1e-9) out.push({ level: "warn", text: `${name}：上穴の深さが穴の深さ以上です（下穴がありません）` });
        const big = Math.max(...z.dd.holes.map(x => x.dia)), shift = z.dd.holes[z.dd.n - 1].shift;
        if (z.profileIn === "insert" && big / 2 + shift > z.drillDia / 2 - 1 / 32) out.push({ level: "warn", text: `${name}：下穴がインサートの外径に近すぎます` });
        if (z.dd.holes.some(x => x.i > 0 && x.dia > z.innerDia + 1e-9)) out.push({ level: "info", text: `${name}：下穴が上穴より大きいため、表面からは見えない段（アンダーカット）になります` });
      }
      if (z.drillDia > 1.5625 + 1e-9) out.push({ level: "warn", text: `${name}の穴径がUSBC上限 1-9/16″ を超えます` });
      if (z.depth > 4.5 + 1e-9) out.push({ level: "warn", text: `${name}の深さがUSBC上限 4-1/2″ を超えます` });
    }
    return out;
  }

  /** Keep only the keys of the sheet (for copying a designer state into a sheet). */
  function pick(obj) { return Object.fromEntries(KEYS.filter(k => obj[k] !== undefined).map(k => [k, obj[k]])); }

  return {
    FINGER_GRIP_LENGTH, THUMB_SOLID_LENGTH, INSERT_DENSITY,
    OVAL_PASS_MAX, SPAN_MODES, HOLES, GRIP_TYPES, GRIP_OUTERS, GRIP_INNER_BY_OUTER, BARE_FINGER_SIZES, THUMB_SOLID_OUTERS, BOWLING_STYLES,
    NUMERIC, DEFAULTS, KEYS, FINGERS,
    gripType, isBare, innerOptions, hasThumbHole, holeSizing, ovalOf, doubleDrillOf, gripLift, gripSpec, validate, pick
  };
});
