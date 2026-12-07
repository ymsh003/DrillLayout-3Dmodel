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

  const GRIP_TYPES = [
    { value: "none", label: "使用なし（素掘り）", bare: true },
    { value: "semi", label: "Semi-Super Bump" },
    { value: "tip", label: "チップグリップ / Power Lift" },
    { value: "oval", label: "Perfect Oval" },
    { value: "powerOval", label: "Power Oval" },
    { value: "powerNub", label: "Power Nub" },
    { value: "rubberSheet", label: "板ゴム", bare: true }
  ];
  const GRIP_OUTERS = [7 / 8, 31 / 32, 63 / 64, 1 + 1 / 32];
  const GRIP_INNER_BY_OUTER = {
    "0.875": range64(34, 49),
    "0.96875": range64(36, 52),
    "0.984375": range64(36, 52),
    "1.03125": [53, 54, 55, 56, 58].map(s => s / 64)
  };
  const BARE_FINGER_SIZES = range64(32, 80);
  const THUMB_SOLID_OUTERS = [1 + 1 / 8, 1 + 1 / 4, 1 + 3 / 8];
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
    thumbInner: 1, thumbSolid: "yes", thumbSolidOuter: 1.25, thumbDepth: 2.5, thumbPitchFwd: 0, thumbPitchLat: 0,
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

  /**
   * Size of one hole from the sheet.
   *  drillDia   diameter of the drilled hole (= opening on the surface)
   *  innerDia   diameter the finger / thumb goes into
   *  insertLen  insert length (0 = no insert)
   */
  function holeSizing(m, hole) {
    const s = { ...DEFAULTS, ...m };
    if (hole === "thumb") {
      const solid = s.thumbSolid !== "no";
      const inner = solid ? Math.min(s.thumbInner, s.thumbSolidOuter) : s.thumbInner;
      const drill = solid ? s.thumbSolidOuter : inner;
      return { hole, type: solid ? "thumbSolid" : "bare", label: solid ? "サムソリッド" : "サム素掘り",
        drillDia: drill, innerDia: inner, insertLen: solid ? Math.min(THUMB_SOLID_LENGTH, s.thumbDepth) : 0,
        wall: (drill - inner) / 2, depth: s.thumbDepth };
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
    for (const h of thumb ? ["thumb", ...FINGERS] : FINGERS) {
      holes[h] = { ...holeSizing(s, h), pitchFwd: +s[h + "PitchFwd"] || 0, pitchLat: +s[h + "PitchLat"] || 0 };
      if (!thumb && h !== "thumb") holes[h].noThumbOffset = +s[h + "NoThumbOffset"] || 0;
    }
    return { spec: 2, hasThumb: thumb, middleSpan: s.middleSpan, ringSpan: s.middleSpan + s.ringSpanOffset, bridge: s.bridge,
      insertDensity: INSERT_DENSITY, holes };
  }

  /** Checks a sheet; returns [{level, text}]. */
  function validate(m, profile) {
    const s = { ...DEFAULTS, ...m }, out = [];
    for (const [k, [label, min, max]] of Object.entries(NUMERIC)) {
      const v = s[k];
      if (!Number.isFinite(v)) out.push({ level: "warn", text: `${label} が数値ではありません` });
      else if (v < min - 1e-9 || v > max + 1e-9) out.push({ level: "warn", text: `${label} が入力範囲 ${min}–${max} の外です` });
    }
    const holes = hasThumbHole(profile || s) ? ["thumb", ...FINGERS] : FINGERS;
    for (const h of holes) {
      const z = holeSizing(s, h);
      const name = { thumb: "サム", middle: "中指", ring: "薬指" }[h];
      if (h !== "thumb" && !isBare(z.type) && s[h + "GripInner"] > s[h + "GripOuter"]) out.push({ level: "warn", text: `${name}グリップの内径が外径を超えています` });
      if (h === "thumb" && s.thumbSolid !== "no" && s.thumbInner > s.thumbSolidOuter) out.push({ level: "warn", text: "サム内径がサムソリッド外径を超えています" });
      if (z.insertLen > 0 && z.wall < 1 / 32 - 1e-9) out.push({ level: "warn", text: `${name}：インサートの肉厚が 1/32″ 未満です` });
      if (z.insertLen > 0 && z.depth < (h === "thumb" ? THUMB_SOLID_LENGTH : FINGER_GRIP_LENGTH) - 1e-9)
        out.push({ level: "info", text: `${name}：深さ（${z.depth.toFixed(3)}″）がインサート長より浅いため、インサートは深さで切って計算します` });
      if (z.drillDia > 1.5625 + 1e-9) out.push({ level: "warn", text: `${name}の穴径がUSBC上限 1-9/16″ を超えます` });
      if (z.depth > 4.5 + 1e-9) out.push({ level: "warn", text: `${name}の深さがUSBC上限 4-1/2″ を超えます` });
    }
    return out;
  }

  /** Keep only the keys of the sheet (for copying a designer state into a sheet). */
  function pick(obj) { return Object.fromEntries(KEYS.filter(k => obj[k] !== undefined).map(k => [k, obj[k]])); }

  return {
    FINGER_GRIP_LENGTH, THUMB_SOLID_LENGTH, INSERT_DENSITY,
    GRIP_TYPES, GRIP_OUTERS, GRIP_INNER_BY_OUTER, BARE_FINGER_SIZES, THUMB_SOLID_OUTERS, BOWLING_STYLES,
    NUMERIC, DEFAULTS, KEYS, FINGERS,
    gripType, isBare, innerOptions, hasThumbHole, holeSizing, gripSpec, validate, pick
  };
});
