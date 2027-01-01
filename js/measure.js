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
 *  - Double drill (ダブルドリル / 段掘り) per hole: the main bit is the hole size (for
 *    the thumb, the thumb inner) and goes to the bottom, the deepest; over it 1–3
 *    larger bits are drilled from the surface, each shallower than the one before.
 *    Concentric, or lined up on one edge of the sheet (下端: the palm side of the
 *    thumb, the thumb side of a finger hole; or 上端). Recorded per added bit: how
 *    much larger than the main bit, and its depth.
 *  - Oval thumb (オーバル): a round pilot hole (下穴, the short size of the oval),
 *    then the hole is widened along the oval angle by moving the mill table and
 *    cutting with the bit like an end mill (Jayhawk Oval Maker II / Tri-Oval:
 *    "drills taper free ovals", their own bits instead of end mills). The table
 *    moves for a width Z at angle α are X = Z·cos α, Y = Z·sin α (Ebonite mill-drill
 *    manual "Oval drilling guide", Jayhawk Oval Fitting System), in passes of at
 *    most .030″ (Jayhawk). Cut to both ends (±Z/2, the default), or to one end:
 *    the back (palm) end keeps the span, the front (finger) end shortens it.
 *    α is measured from the horizontal line through the thumb center (Maverick
 *    wiki "Degree of oval"); 45° is the standard starting point. Mirrored for
 *    left-handers. The cut depth can be the whole hole or less.
 *  - Every hole is described as sections by depth, each a union of slots (a
 *    circle is a slot of zero length) in the hole's own plane: x toward the
 *    bowler's handed side, y up the sheet (toward the fingers). Mass, spans, the
 *    3D cavity and the section drawing all use this one description.
 *  - Span measuring (spanMode, default "e2g" = as a measuring ball reads it): "e2e" edge to edge = thumb inner edge → finger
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
    { value: "oval", label: "オーバル", maker: "Perfect Oval", desc: "楕円の穴・張り出しなし", lift: 0 },
    { value: "semi", label: "セミ", maker: "Semi-Super Bump", desc: "サム側になめらかな山", lift: 1 / 32 },
    { value: "tip", label: "チップ", maker: "Power Lift", desc: "サム側が平らな段", lift: 1 / 32 },
    { value: "powerNub", label: "ナブ", maker: "Power Nub", desc: "サム側に小さな粒", lift: 1 / 64 },
    { value: "none", label: "なし", maker: "素掘り", desc: "グリップを入れない", bare: true, lift: 0 }
  ];
  /** Earlier sheets used more names; they map onto the five above. */
  const GRIP_ALIASES = { powerOval: "oval", rubberSheet: "none" };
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
  // "e2g" is what a measuring ball gives: to the grip's gripping edge for a gripped
  // finger, and to the hole edge for a bare one (there the two are the same edge).
  const SPAN_MODES = [
    { value: "e2g", label: "測った値（E-G）" },
    { value: "e2e", label: "穴の縁どうし（E-E）" }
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
    thumbDdCount: ["サム ダブルドリルのビット本数", 2, 4, 1],
    thumbDd2Depth: ["サム 2本目の深さ", 1 / 32, 5, 1 / 32],
    thumbDd3Depth: ["サム 3本目の深さ", 1 / 32, 5, 1 / 32],
    thumbDd4Depth: ["サム 4本目の深さ", 1 / 32, 5, 1 / 32],
    thumbDd2Delta: ["サム 2本目の径（メインより大きい分）", 1 / 64, 1 / 2, 1 / 64],
    thumbDd3Delta: ["サム 3本目の径（メインより大きい分）", 1 / 64, 1 / 2, 1 / 64],
    thumbDd4Delta: ["サム 4本目の径（メインより大きい分）", 1 / 64, 1 / 2, 1 / 64],
    middleDdCount: ["中指 ダブルドリルのビット本数", 2, 4, 1],
    middleDd2Depth: ["中指 2本目の深さ", 1 / 32, 5, 1 / 32],
    middleDd3Depth: ["中指 3本目の深さ", 1 / 32, 5, 1 / 32],
    middleDd4Depth: ["中指 4本目の深さ", 1 / 32, 5, 1 / 32],
    middleDd2Delta: ["中指 2本目の径（メインより大きい分）", 1 / 64, 1 / 2, 1 / 64],
    middleDd3Delta: ["中指 3本目の径（メインより大きい分）", 1 / 64, 1 / 2, 1 / 64],
    middleDd4Delta: ["中指 4本目の径（メインより大きい分）", 1 / 64, 1 / 2, 1 / 64],
    ringDdCount: ["薬指 ダブルドリルのビット本数", 2, 4, 1],
    ringDd2Depth: ["薬指 2本目の深さ", 1 / 32, 5, 1 / 32],
    ringDd3Depth: ["薬指 3本目の深さ", 1 / 32, 5, 1 / 32],
    ringDd4Depth: ["薬指 4本目の深さ", 1 / 32, 5, 1 / 32],
    ringDd2Delta: ["薬指 2本目の径（メインより大きい分）", 1 / 64, 1 / 2, 1 / 64],
    ringDd3Delta: ["薬指 3本目の径（メインより大きい分）", 1 / 64, 1 / 2, 1 / 64],
    ringDd4Delta: ["薬指 4本目の径（メインより大きい分）", 1 / 64, 1 / 2, 1 / 64],
    pinkyDdCount: ["小指 ダブルドリルのビット本数", 2, 4, 1],
    pinkyDd2Depth: ["小指 2本目の深さ", 1 / 32, 5, 1 / 32],
    pinkyDd3Depth: ["小指 3本目の深さ", 1 / 32, 5, 1 / 32],
    pinkyDd4Depth: ["小指 4本目の深さ", 1 / 32, 5, 1 / 32],
    pinkyDd2Delta: ["小指 2本目の径（メインより大きい分）", 1 / 64, 1 / 2, 1 / 64],
    pinkyDd3Delta: ["小指 3本目の径（メインより大きい分）", 1 / 64, 1 / 2, 1 / 64],
    pinkyDd4Delta: ["小指 4本目の径（メインより大きい分）", 1 / 64, 1 / 2, 1 / 64],
    thumbOvalDepth: ["サム オーバルの深さ", 1 / 4, 4.5, 1 / 16],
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
    // オーバル (thumb): width added to the pilot (mm), angle from the horizontal line,
    // cut to both ends / back / front, cut depth (-1 = the whole hole)
    thumbOval: "no", thumbOvalMm: 1.5, thumbOvalAngle: 45, thumbOvalSide: "both", thumbOvalDepth: -1,
    // ダブルドリル: the main bit (hole size) to the bottom; larger bits over it, each shallower;
    // concentric / lined up on the lower edge (下端) / upper edge
    thumbDd: "no", thumbDdCount: 2, thumbDdAlign: "center", thumbDd2Depth: 1, thumbDd3Depth: 0.5, thumbDd4Depth: 0.25, thumbDd2Delta: 1 / 64, thumbDd3Delta: 1 / 32, thumbDd4Delta: 3 / 64,
    middleDd: "no", middleDdCount: 2, middleDdAlign: "center", middleDd2Depth: 0.75, middleDd3Depth: 0.5, middleDd4Depth: 0.25, middleDd2Delta: 1 / 64, middleDd3Delta: 1 / 32, middleDd4Delta: 3 / 64,
    ringDd: "no", ringDdCount: 2, ringDdAlign: "center", ringDd2Depth: 0.75, ringDd3Depth: 0.5, ringDd4Depth: 0.25, ringDd2Delta: 1 / 64, ringDd3Delta: 1 / 32, ringDd4Delta: 3 / 64,
    pinkyDd: "no", pinkyDdCount: 2, pinkyDdAlign: "center", pinkyDd2Depth: 0.5, pinkyDd3Depth: 0.25, pinkyDd4Depth: 0.125, pinkyDd2Delta: 1 / 64, pinkyDd3Delta: 1 / 32, pinkyDd4Delta: 3 / 64,
    // span measuring: edge to edge / edge to grip; grip inner-shape lift (-1 = from the shape)
    spanMode: "e2g", middleGripLift: -1, ringGripLift: -1,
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
  const gripType = v => GRIP_TYPES.find(t => t.value === (GRIP_ALIASES[v] || v)) || GRIP_TYPES[0];
  /**
   * Inner opening of a finger grip as seen from the opening, in the hole's plane:
   * x toward the bowler's handed side, y up the sheet (toward the fingertips), so
   * the gripping side (toward the thumb) is −y. Inches; `ex` scales the shape's
   * departure from a circle (drawings exaggerate it, the physics uses 1).
   * Oval: wider across the finger (x) than along it, same area as the circle.
   * Semi: a rounded bump on the gripping side. Tip: a flat ledge there.
   * Nub: three small bumps there. The heights are the estimated lifts.
   */
  function gripProfile(type, innerDia, ex = 1, n = 96) {
    const t = gripType(type), r = innerDia / 2, h = (t.lift || 0) * ex, pts = [];
    const da = a => { let d = a + Math.PI / 2; d = Math.atan2(Math.sin(d), Math.cos(d)); return d; }; // angle from −y
    for (let i = 0; i < n; i++) {
      const a = 2 * Math.PI * i / n, d = da(a);
      let rr = r;
      if (t.value === "oval") { const e = Math.min(0.2, 0.06 * ex), ax = r * (1 + e), ay = r * r / ax; rr = 1 / Math.hypot(Math.cos(a) / ax, Math.sin(a) / ay); }
      else if (t.value === "semi") { const w = 0.9; if (Math.abs(d) < w) rr = r - h * Math.cos(d / w * Math.PI / 2) ** 2; }
      else if (t.value === "tip") { const yc = r - h; if (-Math.sin(a) * r > yc) rr = yc / -Math.sin(a); } // chord y = −(r − h)
      else if (t.value === "powerNub") { for (const c of [-0.42, 0, 0.42]) { const q = (d - c) / 0.11; if (Math.abs(q) < 1) rr = Math.min(rr, r - h * Math.cos(q * Math.PI / 2) ** 2); } }
      pts.push([rr * Math.cos(a), rr * Math.sin(a)]);
    }
    return pts;
  }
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

  const DD_ALIGN = [
    { value: "center", label: "同心" },
    { value: "bottom", label: "下端を揃える" },
    { value: "top", label: "上端を揃える" }
  ];
  const OVAL_SIDES = [
    { value: "both", label: "両端に広げる" },
    { value: "back", label: "手のひら側だけ（スパンそのまま）" },
    { value: "front", label: "指側だけ（スパンが短くなる）" }
  ];

  /**
   * Oval thumb. W = width added to the pilot (in), α = angle (deg) from the
   * horizontal line, side, cut depth; long / short size; the mill-table moves
   * (Ebonite chart / Jayhawk): X = Z·cos α, Y = Z·sin α for each end cut Z, in
   * passes of at most .030″. `seg` = the cut as a segment in the hole plane
   * (x toward the handed side, y toward the fingers), from the pilot center.
   */
  function ovalOf(s, hole, d, depth) {
    if (hole !== "thumb" || !isOn(s.thumbOval)) return null;
    const mm = +s.thumbOvalMm || 0, W = mm * MM, angle = +s.thumbOvalAngle || 0;
    const side = ["both", "back", "front"].includes(s.thumbOvalSide) ? s.thumbOvalSide : "both";
    const rad = angle * Math.PI / 180, u = [Math.cos(rad), Math.sin(rad)];
    // the "back" end of the long axis: the end with y < 0 (for 0°, the handed side)
    const back = Math.sin(rad) > 1e-9 ? [-u[0], -u[1]] : u;
    const seg = side === "both" ? [[-u[0] * W / 2, -u[1] * W / 2], [u[0] * W / 2, u[1] * W / 2]]
      : side === "back" ? [[0, 0], [back[0] * W, back[1] * W]] : [[0, 0], [-back[0] * W, -back[1] * W]];
    const Z = side === "both" ? W / 2 : W, passes = Math.max(1, Math.ceil(Z / OVAL_PASS_MAX - 1e-9));
    const dRaw = +s.thumbOvalDepth;
    const cutDepth = dRaw > 0 ? Math.min(dRaw, depth) : depth;
    return { mm, extra: W, angle, side, long: d + W, short: d, depth: cutDepth, full: !(dRaw > 0 && dRaw < depth), seg,
      ends: side === "both" ? 2 : 1, cut: Z, moveX: Z * Math.cos(rad), moveY: Z * Math.sin(rad), passes, passX: Z * Math.cos(rad) / passes, passY: Z * Math.sin(rad) / passes };
  }

  /**
   * Double drill: bit 1 is the main bit, size d (the hole size), drilled to the hole
   * depth; bits i = 2 … n are larger (d + Δ_i, Δ_i > 0) and drilled from the surface
   * to z_i (shallower than the hole). Center moved along y so the chosen edge lines
   * up: bottom (下端) y_i = r_i − r_1, top y_i = r_1 − r_i, center 0.
   */
  function doubleDrillOf(s, hole, d, depth) {
    if (!isOn(s[hole + "Dd"])) return null;
    const n = Math.max(2, Math.min(4, Math.round(+s[hole + "DdCount"] || 2)));
    const align = ["bottom", "center", "top"].includes(s[hole + "DdAlign"]) ? s[hole + "DdAlign"] : "center";
    const bits = [];
    for (let i = 1; i <= n; i++) {
      const dia = i === 1 ? d : d + Math.max(1 / 64, +s[hole + "Dd" + i + "Delta"] || 0);   // the added bits are larger
      const to = i === 1 ? depth : Math.min(Math.max(+s[hole + "Dd" + i + "Depth"] || 0, 1 / 64), depth);
      const dr = (dia - d) / 2;
      bits.push({ i, dia, to, cy: align === "bottom" ? dr : align === "top" ? -dr : 0 });
    }
    const concentric = bits.every(b => Math.abs(b.dia - d) < 1e-9);
    return { n, align, bits, concentric };
  }

  /**
   * Sections of the finger hole by depth: [{from, to, shapes: [{cx, cy, r, ax, ay, bx, by}]}],
   * each shape = the points within r of the segment (cx+ax, cy+ay)–(cx+bx, cy+by).
   * At a depth the hole is the union of the bits that reach it; above the oval's
   * cut depth each bit is stretched along the oval cut.
   */
  function sectionsOf(d, depth, dd, oval) {
    const bits = dd ? dd.bits : [{ i: 1, dia: d, to: depth, cy: 0 }];
    const cuts = [...new Set([...bits.map(b => b.to), ...(oval && oval.depth < depth - 1e-9 ? [oval.depth] : [])])].filter(z => z > 1e-9).sort((a, b) => a - b);
    const out = [];
    let from = 0;
    for (const to of cuts) {
      if (to <= from + 1e-9) continue;
      const ov = oval && to <= oval.depth + 1e-9 ? oval.seg : null;
      const shapes = bits.filter(b => b.to >= to - 1e-9).map(b => ({ cx: 0, cy: b.cy, r: b.dia / 2,
        ax: ov ? ov[0][0] : 0, ay: ov ? ov[0][1] : 0, bx: ov ? ov[1][0] : 0, by: ov ? ov[1][1] : 0 }));
      out.push({ from, to, shapes });
      from = to;
    }
    return out;
  }
  /** Is (x, y) in a section's union of slots? */
  function inShapes(shapes, x, y) {
    for (const s of shapes) {
      const px = x - s.cx - s.ax, py = y - s.cy - s.ay, vx = s.bx - s.ax, vy = s.by - s.ay, L2 = vx * vx + vy * vy;
      const t = L2 > 0 ? Math.max(0, Math.min(1, (px * vx + py * vy) / L2)) : 0;
      const dx = px - t * vx, dy = py - t * vy;
      if (dx * dx + dy * dy <= s.r * s.r) return true;
    }
    return false;
  }
  /** Farthest reach of shapes from the hole center in direction (ux, uy) (unit). */
  function supportOf(shapes, ux, uy) {
    let m = -Infinity;
    for (const s of shapes) m = Math.max(m, (s.cx + s.ax) * ux + (s.cy + s.ay) * uy + s.r, (s.cx + s.bx) * ux + (s.cy + s.by) * uy + s.r);
    return m;
  }
  /** Area of a section's union (grid; for checks and summaries). */
  function areaOf(shapes, n = 200) {
    let ext = 0;
    for (const s of shapes) ext = Math.max(ext, Math.hypot(s.cx + s.ax, s.cy + s.ay) + s.r, Math.hypot(s.cx + s.bx, s.cy + s.by) + s.r);
    const h = 2 * ext / n;
    let c = 0;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (inShapes(shapes, -ext + (i + .5) * h, -ext + (j + .5) * h)) c++;
    return c * h * h;
  }

  /**
   * Size of one hole from the sheet.
   *  drillDia   diameter of the drilled hole (= opening on the surface; the insert's outer)
   *  innerDia   diameter the finger / thumb goes into (first bit / pilot)
   *  insertLen  insert length (0 = no insert)
   *  gripEdge   radius from the center to the grip's gripping edge (edge-to-grip spans)
   *  sections   the finger hole by depth (see sectionsOf); in the insert when there is one
   */
  function holeSizing(m, hole) {
    const s = { ...DEFAULTS, ...m }, r = holeSizingRound(s, hole);
    const lift = gripLift(s, hole);
    const inIns = r.insertLen > 0 && r.innerDia < r.drillDia;
    const out = { ...r, lift, gripEdge: inIns ? r.innerDia / 2 - lift : r.drillDia / 2 };
    const oval = ovalOf(s, hole, r.innerDia, r.depth), dd = doubleDrillOf(s, hole, r.innerDia, r.depth);
    if (oval) out.oval = oval;
    if (dd) out.dd = dd;
    out.sections = sectionsOf(r.innerDia, r.depth, dd, oval);
    out.shaped = !!(oval || dd);
    out.sectionsIn = inIns ? "insert" : "ball";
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
    return { spec: 2, hasThumb: thumb, spanMode: s.spanMode === "e2e" ? "e2e" : "e2g", gcFingers: s.gcFingers === "all" ? "all" : "mr", middleSpan: s.middleSpan, ringSpan: s.middleSpan + s.ringSpanOffset, bridge: s.bridge,
      insertDensity: INSERT_DENSITY, holes };
  }

  /** Checks a sheet; returns [{level, text}]. */
  function validate(m, profile) {
    const s = { ...DEFAULTS, ...m }, out = [];
    for (const [k, [label, min, max]] of Object.entries(NUMERIC)) {
      const v = s[k];
      if ((/GripLift$/.test(k) || k === "thumbOvalDepth") && v === -1) continue; // from the shape / the whole hole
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
      if (z.oval && z.sectionsIn === "insert" && z.oval.long > z.drillDia - 1 / 32) out.push({ level: "warn", text: `${name}：オーバルの長さ（${z.oval.long.toFixed(3)}″）がソリッドの外径に近すぎます` });
      if (z.oval && z.oval.extra > 0.12 + 1e-9) out.push({ level: "info", text: `${name}：オーバル幅 ${z.oval.mm}mm は早見表（Ebonite・Jayhawk）の範囲 .120″（≒ 3mm）を超えます` });
      if (z.dd) {
        const b = z.dd.bits;
        for (let i = 1; i < b.length - 1; i++) if (b[i].to < b[i - 1].to - 1e-9) out.push({ level: "warn", text: `${name}：${i + 1}本目の深さが${i}本目より浅くなっています` });
        if (b[0].to >= z.depth - 1e-9) out.push({ level: "warn", text: `${name}：1本目の深さが穴の深さ以上です（2本目以降が残りません）` });
        if (b.some(x => Math.abs(x.cy) + x.dia / 2 > b[0].dia / 2 + 1e-9)) out.push({ level: "info", text: `${name}：2本目以降が1本目からはみ出すので、表面の開口が1本目より大きくなります（スパンはその縁から測ります）` });
        if (z.sectionsIn === "insert" && b.some(x => Math.abs(x.cy) + x.dia / 2 > z.drillDia / 2 - 1 / 32)) out.push({ level: "warn", text: `${name}：ビットがインサートの外径に近すぎます` });
      }
      if (z.drillDia > 1.5625 + 1e-9) out.push({ level: "warn", text: `${name}の穴径がUSBC上限 1-9/16″ を超えます` });
      if (z.depth > 4.5 + 1e-9) out.push({ level: "warn", text: `${name}の深さがUSBC上限 4-1/2″ を超えます` });
    }
    return out;
  }

  /** Keep only the keys of the sheet (for copying a designer state into a sheet). */
  function pick(obj) { return Object.fromEntries(KEYS.filter(k => obj[k] !== undefined).map(k => [k, obj[k]])); }
  /** A sheet nobody has filled in yet (every value still the default, no notes): not a measurement to show or keep. */
  function isBlank(m) {
    if (!m) return true;
    if (["notes", "gripStyle", "thumbFlex", "fit"].some(k => String(m[k] ?? "").trim()) || (m.handLengthMm != null && m.handLengthMm !== "")) return false;
    return KEYS.every(k => m[k] === undefined || m[k] === DEFAULTS[k] || (typeof DEFAULTS[k] === "number" && +m[k] === DEFAULTS[k]));
  }

  return {
    FINGER_GRIP_LENGTH, THUMB_SOLID_LENGTH, INSERT_DENSITY,
    OVAL_PASS_MAX, SPAN_MODES, DD_ALIGN, OVAL_SIDES, HOLES, GRIP_TYPES, GRIP_OUTERS, GRIP_INNER_BY_OUTER, BARE_FINGER_SIZES, THUMB_SOLID_OUTERS, BOWLING_STYLES,
    NUMERIC, DEFAULTS, KEYS, FINGERS,
    GRIP_ALIASES, gripType, gripProfile, isBare, innerOptions, hasThumbHole, holeSizing, ovalOf, doubleDrillOf, sectionsOf, inShapes, supportOf, areaOf, gripLift, gripSpec, validate, pick, isBlank
  };
});
