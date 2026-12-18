/*
 * Oil Pattern Difficulty Evaluator
 *
 * ボウリングのオイルパターン（板目 × 距離 のオイル量グリッド）から
 * 難易度スコア (0-100) を算出する。ブラウザ / Node.js 両対応、依存なし。
 *
 * 仕様は OIL_PATTERN_DIFFICULTY.md を参照。
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  } else {
    root.OilPatternDifficulty = api;
  }
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const BOARD_COUNT = 39;

  // 板番号は 1 始まり。右投げ基準で 1 = 右ガター側、39 = 左ガター側。
  const CENTER_BOARDS = [18, 19, 20, 21, 22];
  const OUTSIDE_BOARDS = [3, 4, 5, 6, 7, 33, 34, 35, 36, 37];
  const UNIFORMITY_BOARDS = range(3, 37);
  // 投球側のプレーゾーン（右投げ 5-15 枚目付近を通るライン）
  const PLAY_BOARDS = range(5, 15);

  const DEFAULT_WEIGHTS = Object.freeze({
    ratio: 0.35,
    forgiveness: 0.25,
    uniformity: 0.15,
    length: 0.15,
    volume: 0.1
  });

  const DEFAULT_PARAMS = Object.freeze({
    ratioEasy: 10, // この比率以上は「易しい」(スコア 0)
    forgivenessRef: 2.0, // 10 枚あたりオイルが平均の 200% 増える勾配でスコア 0
    uniformityRef: 0.8, // 変動係数 0.8 以上でスコア 0（フラットなら 1）
    lengthSweetMin: 38,
    lengthSweetMax: 43,
    lengthShortSpan: 6,
    lengthLongSpan: 7,
    volumeLowRef: 24,
    volumeLowSpan: 10,
    volumeHighRef: 32,
    volumeHighSpan: 16,
    volumeHighFactor: 0.5,
    lengthThreshold: 0.05, // 行合計が最大の 5% 未満になった距離をパターン終端とする
    ratioCap: 20
  });

  const CATEGORIES = [
    { max: 25, key: "recreation", label: "レクリエーション（ハウス）相当" },
    { max: 50, key: "sport-easy", label: "スポーツ（易〜中）" },
    { max: 70, key: "sport-hard", label: "スポーツ（難）/ チャレンジ" },
    { max: Infinity, key: "extreme", label: "極めて難しい" }
  ];

  function range(a, b) {
    const out = [];
    for (let i = a; i <= b; i += 1) out.push(i);
    return out;
  }

  function clamp01(v) {
    if (!Number.isFinite(v)) return v > 0 ? 1 : 0;
    return Math.min(1, Math.max(0, v));
  }

  function mean(values) {
    if (!values.length) return 0;
    let s = 0;
    for (const v of values) s += v;
    return s / values.length;
  }

  function boardValue(row, board) {
    return row[board - 1];
  }

  function mirrorRow(row) {
    return row.slice().reverse();
  }

  /**
   * パラメータから合成パターンを作る（デモ・テスト・感度分析用）。
   * grid[i][b] は距離 distances[i] から stepFt 区間・板 b+1 上のオイル量 (mL)。
   */
  function buildPattern(options = {}) {
    const {
      name = "Custom",
      lengthFt = 40,
      volumeMl = 24,
      ratio = 3,
      crownWidthBoards = 6,
      taperFt = 8,
      maxDistanceFt = 60,
      stepFt = 1,
      offsetBoards = 0 // 正で左（右投げから見て内側の高い板番号）へクラウン中心をずらす
    } = options;

    if (!(ratio >= 1)) throw new RangeError("ratio must be >= 1");
    if (!(lengthFt > 0)) throw new RangeError("lengthFt must be > 0");

    const center = 20 + offsetBoards;
    // ガウス型クラウン。クラウン中心から 13 枚以上外側（＝外側 3-7 枚目付近）は
    // フラットな「床」になるよう裾を差し引く。これで任意の比率に到達できる。
    const gauss = (x) => Math.exp(-0.5 * (x / crownWidthBoards) ** 2);
    const floor = gauss(13);
    const g = (b) => Math.max(0, gauss(b - center) - floor);
    const gc = mean(CENTER_BOARDS.map(g));
    const go = mean(OUTSIDE_BOARDS.map(g));
    // (1 + A*gc) / (1 + A*go) = ratio を A について解く
    const denom = gc - ratio * go;
    if (denom <= 0) {
      throw new RangeError("crownWidthBoards / offsetBoards cannot reach the requested ratio");
    }
    const amp = (ratio - 1) / denom;
    const lateral = range(1, BOARD_COUNT).map((b) => 1 + amp * g(b));

    const taper = Math.min(Math.max(taperFt, 0), lengthFt);
    const longitudinal = (d) => {
      const mid = d + stepFt / 2;
      if (mid >= lengthFt) return 0;
      if (mid <= lengthFt - taper || taper === 0) return 1;
      return (lengthFt - mid) / taper;
    };

    const distances = [];
    const grid = [];
    for (let d = 0; d < maxDistanceFt; d += stepFt) {
      distances.push(d);
      const f = longitudinal(d);
      grid.push(lateral.map((l) => l * f));
    }

    let total = 0;
    for (const row of grid) for (const v of row) total += v;
    const scale = total > 0 ? volumeMl / total : 0;
    for (const row of grid) for (let b = 0; b < row.length; b += 1) row[b] *= scale;

    return { name, stepFt, distances, grid, lengthFt, volumeMl };
  }

  function validatePattern(pattern) {
    if (!pattern || !Array.isArray(pattern.grid) || !pattern.grid.length) {
      throw new TypeError("pattern.grid must be a non-empty 2D array");
    }
    for (const row of pattern.grid) {
      if (!Array.isArray(row) || row.length !== BOARD_COUNT) {
        throw new TypeError(`each grid row must have ${BOARD_COUNT} boards`);
      }
    }
    const stepFt = pattern.stepFt || 1;
    const distances =
      pattern.distances && pattern.distances.length === pattern.grid.length
        ? pattern.distances
        : pattern.grid.map((_, i) => i * stepFt);
    return { stepFt, distances };
  }

  /**
   * グリッドから物理的な指標を計測する。
   */
  function measure(pattern, options = {}) {
    const params = { ...DEFAULT_PARAMS, ...(options.params || {}) };
    const handedness = options.handedness === "left" ? "left" : "right";
    const { stepFt, distances } = validatePattern(pattern);

    // 左投げは板を反転して右投げと同じ計算に揃える
    const grid =
      handedness === "left" ? pattern.grid.map(mirrorRow) : pattern.grid;

    const rowSums = grid.map((row) => row.reduce((a, b) => a + b, 0));
    const volumeMl = rowSums.reduce((a, b) => a + b, 0);
    const maxRow = Math.max(...rowSums);

    let lastIdx = -1;
    rowSums.forEach((s, i) => {
      if (s > maxRow * params.lengthThreshold) lastIdx = i;
    });
    const measuredLength = lastIdx >= 0 ? distances[lastIdx] + stepFt : 0;
    const lengthFt =
      Number.isFinite(pattern.lengthFt) && pattern.lengthFt > 0
        ? pattern.lengthFt
        : measuredLength;

    // 比率：オイル区間の各距離で center/outside を求め、オイル量で重み付けした幾何平均
    const ratioProfile = [];
    let logSum = 0;
    let weightSum = 0;
    grid.forEach((row, i) => {
      if (rowSums[i] <= maxRow * params.lengthThreshold) return;
      const c = mean(CENTER_BOARDS.map((b) => boardValue(row, b)));
      const o = mean(OUTSIDE_BOARDS.map((b) => boardValue(row, b)));
      const r = o > 0 ? Math.min(c / o, params.ratioCap) : params.ratioCap;
      const rr = Math.max(r, 1e-6);
      ratioProfile.push({ distanceFt: distances[i], ratio: r });
      logSum += Math.log(rr) * rowSums[i];
      weightSum += rowSums[i];
    });
    const ratio = weightSum > 0 ? Math.exp(logSum / weightSum) : params.ratioCap;

    // プレーゾーン（パターン長の 30%〜80%）の行
    const zoneRows = grid.filter((_, i) => {
      const d = distances[i] + stepFt / 2;
      return d >= lengthFt * 0.3 && d <= lengthFt * 0.8;
    });

    // 許容度（ミスルーム）：プレーゾーン板での「内側へ向かう相対勾配」×10 枚
    // 内ミス→オイル多くて伸びる、外ミス→ドライで戻る＝勾配が大きいほど寛容
    let forgiveness = 0;
    let uniformityCv = 0;
    if (zoneRows.length) {
      const grads = zoneRows.map((row) => {
        const vals = PLAY_BOARDS.map((b) => boardValue(row, b));
        const m = mean(vals);
        if (m <= 0) return 0;
        const n = PLAY_BOARDS.length;
        // 最小二乗の傾き（1 枚あたり）
        const xm = (n - 1) / 2;
        let num = 0;
        let den = 0;
        vals.forEach((v, k) => {
          num += (k - xm) * (v - m);
          den += (k - xm) ** 2;
        });
        return ((num / den) / m) * 10;
      });
      forgiveness = mean(grads);

      const cvs = zoneRows.map((row) => {
        const vals = UNIFORMITY_BOARDS.map((b) => boardValue(row, b));
        const m = mean(vals);
        if (m <= 0) return 0;
        const sd = Math.sqrt(mean(vals.map((v) => (v - m) ** 2)));
        return sd / m;
      });
      uniformityCv = mean(cvs);
    }

    return {
      handedness,
      lengthFt,
      measuredLengthFt: measuredLength,
      volumeMl,
      ratio,
      ratioProfile,
      forgiveness,
      uniformityCv
    };
  }

  /**
   * 指標を 0（易）〜 1（難）の部分スコアへ変換する。
   */
  function componentScores(metrics, paramsIn = {}) {
    const p = { ...DEFAULT_PARAMS, ...paramsIn };
    const L = metrics.lengthFt;
    const V = metrics.volumeMl;

    const ratio = clamp01(Math.log(p.ratioEasy / Math.max(metrics.ratio, 1)) / Math.log(p.ratioEasy));
    const forgiveness = 1 - clamp01(metrics.forgiveness / p.forgivenessRef);
    const uniformity = 1 - clamp01(metrics.uniformityCv / p.uniformityRef);

    let length = 0;
    if (L < p.lengthSweetMin) length = clamp01((p.lengthSweetMin - L) / p.lengthShortSpan);
    else if (L > p.lengthSweetMax) length = clamp01((L - p.lengthSweetMax) / p.lengthLongSpan);

    const volumeLow = clamp01((p.volumeLowRef - V) / p.volumeLowSpan);
    const volumeHigh = p.volumeHighFactor * clamp01((V - p.volumeHighRef) / p.volumeHighSpan);
    const volume = Math.max(volumeLow, volumeHigh);

    return { ratio, forgiveness, uniformity, length, volume };
  }

  function normalizeWeights(weights) {
    const w = { ...DEFAULT_WEIGHTS, ...(weights || {}) };
    const total = Object.values(w).reduce((a, b) => a + Math.max(0, b), 0);
    if (total <= 0) throw new RangeError("weights must have a positive sum");
    const out = {};
    for (const k of Object.keys(DEFAULT_WEIGHTS)) out[k] = Math.max(0, w[k]) / total;
    return out;
  }

  function categorize(score) {
    return CATEGORIES.find((c) => score < c.max) || CATEGORIES[CATEGORIES.length - 1];
  }

  /**
   * メインの評価関数。
   * @returns {{score:number, category:object, components:object, metrics:object}}
   */
  function evaluateDifficulty(pattern, options = {}) {
    const metrics = measure(pattern, options);
    const scores = componentScores(metrics, options.params);
    const weights = normalizeWeights(options.weights);

    let total = 0;
    const components = {};
    for (const key of Object.keys(DEFAULT_WEIGHTS)) {
      const contribution = scores[key] * weights[key] * 100;
      total += contribution;
      components[key] = {
        score: scores[key],
        weight: weights[key],
        contribution
      };
    }
    const score = Math.round(total * 10) / 10;

    return {
      name: pattern.name,
      score,
      category: categorize(score),
      components,
      metrics,
      flags: {
        // USBC スポーツ規定の「比率 3:1 以下」を目安として表示（正式判定ではない）
        sportRatioGuide: metrics.ratio <= 3
      }
    };
  }

  /** 左右投げ両方を評価 */
  function evaluateBothHands(pattern, options = {}) {
    return {
      right: evaluateDifficulty(pattern, { ...options, handedness: "right" }),
      left: evaluateDifficulty(pattern, { ...options, handedness: "left" })
    };
  }

  // ---- 重みのキャリブレーション ---------------------------------------------

  function projectToSimplex(v) {
    // Duchi et al. (2008) の単体射影
    const u = v.slice().sort((a, b) => b - a);
    let css = 0;
    let rho = -1;
    let theta = 0;
    for (let i = 0; i < u.length; i += 1) {
      css += u[i];
      const t = (css - 1) / (i + 1);
      if (u[i] - t > 0) {
        rho = i;
        theta = t;
      }
    }
    if (rho < 0) return v.map(() => 1 / v.length);
    return v.map((x) => Math.max(x - theta, 0));
  }

  /**
   * 実データ（主観難易度・平均スコア低下量など 0-100 に換算した target）から
   * 重みを推定する。重みは非負・合計 1 の制約付き最小二乗（射影勾配法）。
   * samples: [{ pattern, target, handedness? }] または [{ components:{...}, target }]
   */
  function fitWeights(samples, options = {}) {
    const keys = Object.keys(DEFAULT_WEIGHTS);
    const iterations = options.iterations || 5000;
    const rows = samples.map((s) => {
      const comp = s.components
        ? s.components
        : componentScores(measure(s.pattern, { handedness: s.handedness }), options.params);
      return { x: keys.map((k) => comp[k] * 100), y: s.target };
    });
    if (!rows.length) throw new RangeError("samples must not be empty");

    // リプシッツ定数の上界からステップ幅を決める
    let lip = 0;
    for (const r of rows) lip += r.x.reduce((a, b) => a + b * b, 0);
    const lr = rows.length / Math.max(lip, 1e-9);

    let w = projectToSimplex(keys.map((k) => DEFAULT_WEIGHTS[k]));
    for (let it = 0; it < iterations; it += 1) {
      const grad = keys.map(() => 0);
      for (const r of rows) {
        const pred = r.x.reduce((a, xi, j) => a + xi * w[j], 0);
        const err = pred - r.y;
        r.x.forEach((xi, j) => {
          grad[j] += (err * xi) / rows.length;
        });
      }
      w = projectToSimplex(w.map((wj, j) => wj - lr * grad[j]));
    }

    const weights = {};
    keys.forEach((k, j) => {
      weights[k] = w[j];
    });
    const rmse = Math.sqrt(
      mean(rows.map((r) => (r.x.reduce((a, xi, j) => a + xi * w[j], 0) - r.y) ** 2))
    );
    return { weights, rmse };
  }

  // ---- サンプル（合成パターン。実在パターンの再現ではない） ---------------------

  const SAMPLE_PATTERN_OPTIONS = Object.freeze([
    { name: "ハウス（典型的なクラウン型）", lengthFt: 40, volumeMl: 24, ratio: 10, crownWidthBoards: 5, taperFt: 6 },
    { name: "スポーツ・ミディアム", lengthFt: 41, volumeMl: 25, ratio: 2.5, crownWidthBoards: 7, taperFt: 8 },
    { name: "スポーツ・ショート", lengthFt: 35, volumeMl: 21, ratio: 2.2, crownWidthBoards: 7, taperFt: 6 },
    { name: "スポーツ・ロング", lengthFt: 46, volumeMl: 29, ratio: 2.0, crownWidthBoards: 8, taperFt: 10 },
    { name: "フラット 1:1", lengthFt: 42, volumeMl: 26, ratio: 1.0, crownWidthBoards: 7, taperFt: 4 }
  ]);

  return {
    BOARD_COUNT,
    CENTER_BOARDS,
    OUTSIDE_BOARDS,
    PLAY_BOARDS,
    DEFAULT_WEIGHTS,
    DEFAULT_PARAMS,
    CATEGORIES,
    SAMPLE_PATTERN_OPTIONS,
    buildPattern,
    measure,
    componentScores,
    evaluateDifficulty,
    evaluateBothHands,
    fitWeights,
    normalizeWeights
  };
});
