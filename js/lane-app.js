/*
 * Oil pattern workspace of the lab app: pattern library (visual gallery), manual entry, import (CSV / JSON / PDF),
 * saving, the 3D lane, zones and the lengthwise profile. Moved here from kegel-pattern-3d.html.
 * Exposes window.LaneApp for the trajectory workspace (js/ball-app.js) and the app shell (js/shell.js).
 */
(() => {
"use strict";
const NB = 39, NF = 60;
const UL_PER_UNIT = 0.419;          // µL per board-ft per unit (Brunswick sheets: zone mL = units × boards × ft × 0.419 µL)
const OIL_START = 0.5;              // the injectors start about 6 in past the foul line
const CENTER = [18, 19, 20, 21, 22], OUT_L = [3, 4, 5, 6, 7], OUT_R = [33, 34, 35, 36, 37];
const $ = (id) => document.getElementById(id);
const state = { pattern: null, grid: null, laneSurf: null };
const zeros = () => Array.from({ length: NB }, () => new Float64Array(NF));
const fmt = (v, d = 1) => (Number.isFinite(v) ? v.toFixed(d) : "–");
const boardLabel = (b) => (b === 20 ? "20" : b < 20 ? `${b}L` : `${40 - b}R`);
const ratioText = (r) => (!Number.isFinite(r) ? "–" : r >= 100 ? "> 99 : 1" : `${r.toFixed(1)} : 1`);

// ---------- patterns ----------
function fromLibrary(p) {
  return { name: p.name, source: p.source, url: p.url, distance: p.distance, reverseBrushDrop: p.reverseBrushDrop,
    loads: p.loads.map(([dir, b0, b1, loads, ul, d0, d1, speed]) => ({ dir, b0, b1, loads, ul, d0, d1, speed })),
    ...(p.screens ? { screens: p.screens.map(([dir, d0, d1, speed]) => ({ dir, d0, d1, speed })) } : {}) };
}
function parseKegelJson(obj) {
  const d = obj.Pattern || obj;
  const all = Array.isArray(d.LoadScreens) ? d.LoadScreens
    : Array.isArray(d.ForwardLoadscreens) ? [...d.ForwardLoadscreens, ...(d.ReverseLoadscreens || [])] : null;   // file export / API
  if (!all) throw new Error("LoadScreens が見つかりません");
  const loads = [], screens = [];
  for (const l of all) {
    if (l.SpeedIps > 0 && Math.abs(l.EndDistance - l.StartDistance) > 1e-6)
      screens.push({ dir: l.Type === "Forward" ? "F" : "R", d0: Math.min(l.StartDistance, l.EndDistance), d1: Math.max(l.StartDistance, l.EndDistance), speed: l.SpeedIps });
  }
  for (const l of all) {
    if (!(l.Loads > 0) || !l.Start) continue;
    const tanks = Math.max(1, (l.TankA ? 1 : 0) + (l.TankB ? 1 : 0));
    loads.push({
      dir: l.Type === "Forward" ? "F" : "R",
      b0: Math.min(l.Start, l.Stop), b1: Math.max(l.Start, l.Stop),
      loads: l.Loads, ul: l.Microliter * tanks,
      d0: Math.min(l.StartDistance, l.EndDistance), d1: Math.max(l.StartDistance, l.EndDistance),
      speed: l.SpeedIps
    });
  }
  return {
    name: d.Name || "貼り付けたパターン", source: "貼り付け（Kegel Pattern Library JSON）", url: "",
    distance: d.Distance, reverseBrushDrop: d.ReverseDropBrushDistance,
    sheet: { forwardMl: d.ForwardVolume, reverseMl: d.ReverseVolume, ratio: d.Ratio }, loads, screens
  };
}


function brunswickZonesToLoads(zones) {
  const loads = [];
  let start = 0;
  for (const z of zones) {
    const len = z.end - start;
    if (len > 0) for (let i = 0; i < z.units.length; ) {          // one load per run of boards with the same units
      let j = i; while (j + 1 < z.units.length && z.units[j + 1] === z.units[i]) j++;
      if (z.units[i] > 0) loads.push({ dir: "F", b0: i + 1, b1: j + 1, loads: 1, ul: z.units[i] * UL_PER_UNIT * len, d0: start, d1: z.end, speed: null });
      i = j + 1;
    }
    start = z.end;
  }
  return loads;
}

function parseBrunswick(text, name) {
  const zones = [];
  text.split(/\r?\n/).forEach((line, i) => {
    const t = line.trim();
    if (!t || t.startsWith("#")) return;
    const n = t.split(/[,\t\s]+/).map(Number);
    if (n.some((v) => !Number.isFinite(v)) || (n.length !== 21 && n.length !== 40)) throw new Error(`${i + 1} 行目: 終端 ft と 20 枚（L1〜C20）または 39 枚（L1〜R1）の units が必要です`);
    const u = n.slice(1);
    zones.push({ end: n[0], units: u.length === 20 ? [...u, ...u.slice(0, 19).reverse()] : u });
  });
  if (!zones.length) throw new Error("ゾーンがありません");
  zones.sort((a, b) => a.end - b.end);
  const distance = zones[zones.length - 1].end;
  // Authority22 manual (Section 7): the last zone is a buff zone. 1–3 units on a board there mean "buff both ways
  // without injecting conditioner"; all 0 means the brush buffs it on the forward pass only (it lowers again at
  // the next-to-last zone on the way back). So no oil is laid in such a last zone.
  let reverseBrushDrop = distance;
  if (zones.length > 1) {
    const last = zones[zones.length - 1], mx = Math.max(...last.units);
    if (mx <= 3) {
      if (mx === 0) reverseBrushDrop = zones[zones.length - 2].end;
      // a zone of ≤ 3 units just before an empty last zone is buffing too: Brunswick's sheets give it 0 mL
      for (let i = zones.length - 1; i > 0 && Math.max(...zones[i].units) <= 3; i--) { zones[i].buff = true; zones[i].units = zones[i].units.map(() => 0); }
    }
  }
  return { name: name || "貼り付けたパターン（Brunswick ゾーン）", source: "貼り付け（Brunswick ゾーン形式）", url: "",
    distance, reverseBrushDrop, machine: "brunswick", sheet: { brunswick: zones }, loads: brunswickZonesToLoads(zones) };
}

// ---------- import (pattern table as a data frame: CSV / TSV / pandas JSON) ----------
// board: 1–39 (1 = left gutter), or "2L", "L2", "10R", "R10", "20", "C20"
/** The library's source notes (English, from the build tools) in plain Japanese for the screen. */
const SOURCE_JA = [
  [/^Kegel Pattern Library API/, "Kegel 公式パターンライブラリ（距離は原本どおり）"],
  [/^JPBA Kegel FLEX sheet PDF/, "JPBA 公開のパターンシート PDF（文字認識して、合計量と距離のつながりを照合済み）"],
  [/^PBA official .*zip/, "PBA 公式のパターンファイル（Kegel 形式。PDF で照合）"],
  [/^USBC-hosted Kegel sheet/, "USBC 掲載のパターンシート（画像の表を手で書き写し、合計量を照合済み）"],
  [/^(scores\.)?bowl\.com Kegel sheet/, "USBC（bowl.com）掲載のパターンシート（画像の表を文字認識し、合計量を照合済み）"]
];
const sourceJa = (t) => { for (const [re, ja] of SOURCE_JA) if (re.test(t || "")) return ja; return t; };
const clampTo = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
function parseBoard(v) {
  const t = String(v ?? "").normalize("NFKC").trim().toUpperCase();
  let m;
  if ((m = t.match(/^(\d{1,2})L$|^L(\d{1,2})$/))) { const n = +(m[1] || m[2]); return n >= 1 && n <= 20 ? n : null; }
  if ((m = t.match(/^(\d{1,2})R$|^R(\d{1,2})$/))) { const n = +(m[1] || m[2]); return n >= 1 && n <= 20 ? 40 - n : null; }
  if ((m = t.match(/^C?(\d{1,2})C?$/))) { const n = +m[1]; return n >= 1 && n <= 39 ? n : null; }
  return null;
}
function parseDir(v) {
  const t = String(v ?? "").normalize("NFKC").trim().toLowerCase();
  if (/^(f|fw|fwd|forward|前|往|フォワード)/.test(t)) return "F";
  if (/^(r|rev|reverse|後|復|リバース)/.test(t)) return "R";
  return null;
}
const num = (v) => { const x = Number(String(v ?? "").normalize("NFKC").replace(/,/g, "").trim()); return String(v ?? "").trim() === "" ? NaN : x; };
const normHead = (h) => String(h ?? "").normalize("NFKC").toLowerCase().replace(/μ/g, "µ").replace(/[\s_\-()\[\].・/:#]/g, "");

function splitDelimited(text) {
  const lines = text.split(/\r?\n/).filter((l) => l.trim() && !l.trim().startsWith("#"));
  const delim = lines.some((l) => l.includes("\t")) ? "\t" : lines.some((l) => l.includes(",")) ? "," : lines.some((l) => l.includes(";")) ? ";" : null;
  return lines.map((l) => {
    if (!delim) return l.trim().split(/\s+/);
    const out = []; let cur = "", q = false;
    for (let i = 0; i < l.length; i++) {
      const ch = l[i];
      if (q) { if (ch === '"' && l[i + 1] === '"') { cur += '"'; i++; } else if (ch === '"') q = false; else cur += ch; }
      else if (ch === '"') q = true; else if (ch === delim) { out.push(cur); cur = ""; } else cur += ch;
    }
    out.push(cur);
    return out.map((c) => c.trim());
  });
}
// JSON → [header, rows]: list of records, pandas orient "split" / "columns" / "records", or a list of lists
function jsonTable(obj) {
  if (Array.isArray(obj)) {
    if (obj.length && Array.isArray(obj[0])) return [obj[0].map(String), obj.slice(1)];
    const head = [...new Set(obj.flatMap((r) => Object.keys(r)))];
    return [head, obj.map((r) => head.map((h) => r[h]))];
  }
  if (Array.isArray(obj.columns) && Array.isArray(obj.data)) return [obj.columns.map(String), obj.data];
  const head = Object.keys(obj);
  if (head.length && head.every((h) => obj[h] && typeof obj[h] === "object")) {
    const idx = [...new Set(head.flatMap((h) => Object.keys(obj[h])))];
    return [head, idx.map((i) => head.map((h) => obj[h][i]))];
  }
  throw new Error("JSON の形式を判別できません");
}

function importPattern(text, opts) {
  text = text.replace(/^\uFEFF/, "").trim();
  let head, rows;
  if (/^[\[{]/.test(text)) {
    const obj = JSON.parse(text);
    if (obj && (obj.Pattern || obj.LoadScreens)) { const p = parseKegelJson(obj); return { pattern: p, kind: "Kegel Pattern Library の JSON", note: "" }; }
    [head, rows] = jsonTable(obj);
  } else {
    const t = splitDelimited(text);
    if (!t.length) throw new Error("データがありません");
    if (t[0].every((c) => Number.isFinite(num(c)))) {     // no header: zone lines "end ft, units…"
      const p = parseBrunswick(t.map((r) => r.join(",")).join("\n"), opts.name || "インポートしたパターン（ゾーン）");
      return { pattern: p, kind: "ゾーン表（見出しなし）", note: "" };
    }
    [head, rows] = [t[0], t.slice(1)];
  }
  const H = head.map(normHead);
  const skip = (h) => h === "" || h.startsWith("unnamed") || h === "index" || h === "no" || h === "番号";
  // a zone table has a column per board
  const boardCols = H.map((h, i) => [i, skip(h) ? null : parseBoard(h.replace(/^board|^b(?=\d)|^板/, ""))]).filter(([, b]) => b);
  const pick = (re, not) => H.findIndex((h, i) => !skip(h) && re.test(h) && !(not && not.test(h)) && !boardCols.some(([j]) => j === i));
  const nameCol = pick(/^(name|pattern|patternname|名前|パターン名?)$/);
  const name = (nameCol >= 0 && rows[0] && rows[0][nameCol]) || opts.name || "インポートしたパターン";
  const distCol = pick(/(patternlength|patterndistance|パターン長|oilpatterndistance|^distance$|^length$)/);
  const rbdCol = pick(/(reversebrushdrop|brushdrop|ブラシ下降)/);
  const firstNum = (c) => { if (c < 0) return null; for (const r of rows) { const x = num(r[c]); if (Number.isFinite(x)) return x; } return null; };
  const notes = [];

  if (boardCols.length >= 20) {
    const endCol = pick(/(zoneend|終端|end|ft|distance|距離)/) >= 0 ? pick(/(zoneend|終端|end|ft|distance|距離)/) : H.findIndex((h, i) => !boardCols.some(([j]) => j === i) && !skip(h) && i !== nameCol);
    if (endCol < 0) throw new Error("ゾーン終端の列が見つかりません");
    const mirror = boardCols.length < 39;
    const lines = rows.filter((r) => Number.isFinite(num(r[endCol]))).map((r) => {
      const u = new Array(39).fill(0);
      for (const [i, b] of boardCols) { const v = num(r[i]) || 0; u[b - 1] = v; if (mirror) u[39 - b] = Math.max(u[39 - b], v); }
      return [num(r[endCol]), ...u].join(",");
    });
    if (!lines.length) throw new Error("ゾーンの行がありません");
    const p = parseBrunswick(lines.join("\n"), name);
    if (opts.machine === "kegel") p.machine = "kegel";
    return { pattern: p, kind: `ゾーン表（${lines.length} ゾーン × ${boardCols.length} 列${mirror ? "、左右対称として補完" : ""}）`, note: "" };
  }

  // load table
  const col = {
    dir: pick(/(direction|^dir|type|方向|種類|向き)/),
    d0: pick(/(start|開始|from|begin).*(ft|feet|distance|距離)|(ft|feet|distance|距離).*(start|開始|from)/),
    d1: pick(/(end|stop|終了|to).*(ft|feet|distance|距離)|(ft|feet|distance|距離).*(end|stop|終了|to)/),
    speed: pick(/(speed|ips|速度)/),
    loads: pick(/(^loads?$|^loadcount|ロード数?$|^count$|^passes$|回数)/),
    ul: pick(/(µl|^ul|microliter|^mic|吐出|^volume$|^量$)/, /ml$/),
    b0: pick(/^(start|開始|from|begin)(board|板|ボード)?$|^(startboard|開始板|開始ボード)$/),
    b1: pick(/^(stop|end|終了|to)(board|板|ボード)?$|^(stopboard|endboard|終了板|終了ボード)$/)
  };
  if (col.b0 < 0 || col.b1 < 0) throw new Error("開始板・終了板の列が見つかりません（列名の例：start, stop / 開始板, 終了板）");
  if (col.dir < 0) notes.push("方向の列が無いため、すべてフォワードとしました。");
  if (col.loads < 0) notes.push("ロード数の列が無いため 1 としました。");
  if (col.ul < 0) notes.push("µL の列が無いため 50 µL としました。");
  const loads = [];
  let fpos = 0, firstF = true;
  rows.forEach((r, i) => {
    const b0 = parseBoard(r[col.b0]), b1 = parseBoard(r[col.b1]);
    if (!b0 || !b1) { if (r.some((c) => String(c ?? "").trim())) notes.push(`${i + 2} 行目は板番号を読めないため無視しました。`); return; }
    const dir = col.dir >= 0 ? parseDir(r[col.dir]) || "F" : "F";
    const n = col.loads >= 0 ? num(r[col.loads]) : 1, ul = col.ul >= 0 ? num(r[col.ul]) : 50;
    if (!(n >= 0) || !(ul >= 0)) throw new Error(`${i + 2} 行目のロード数または µL が数値ではありません`);
    let d0 = col.d0 >= 0 ? num(r[col.d0]) : NaN, d1 = col.d1 >= 0 ? num(r[col.d1]) : NaN;
    const sp = col.speed >= 0 ? num(r[col.speed]) : NaN;
    if (!Number.isFinite(d0) || !Number.isFinite(d1)) {
      if (!Number.isFinite(sp)) throw new Error(`${i + 2} 行目：開始／終了 ft も速度もありません`);
      const span = (k) => (k * 1.68 * sp) / 12;                 // one pass ≈ 1.68 s (Kegel)
      if (dir === "F") { d0 = fpos; d1 = fpos + span(firstF ? Math.max(0, n - 1) : n); fpos = d1; firstF = false; }
      else if (Number.isFinite(d0)) d1 = Math.max(0, d0 - span(n));
      else throw new Error(`${i + 2} 行目：リバースのロードには開始 ft が必要です`);
    } else if (dir === "F") firstF = false;
    loads.push({ dir, b0: Math.min(b0, b1), b1: Math.max(b0, b1), loads: n, ul, d0: Math.min(d0, d1), d1: Math.max(d0, d1), speed: Number.isFinite(sp) ? sp : null });
  });
  if (!loads.length) throw new Error("ロードの行がありません");
  if (col.d0 < 0 || col.d1 < 0) notes.push("開始／終了 ft の列が無いため、速度から距離を計算しました（1 パス 1.68 秒）。");
  const distance = Math.min(NF, opts.distance || firstNum(distCol) || Math.ceil(Math.max(...loads.map((l) => l.d1))));
  if (!opts.distance && distCol < 0) notes.push(`パターン長の列が無いため、最後の塗布終端（${distance} ft）としました。上の欄で指定できます。`);
  const rbd = Math.min(distance, firstNum(rbdCol) || distance);
  const used = Object.entries(col).filter(([, i]) => i >= 0).map(([k, i]) => `${{ dir: "方向", d0: "開始ft", d1: "終了ft", speed: "速度", loads: "ロード", ul: "µL", b0: "開始板", b1: "終了板" }[k]}←${head[i]}`);
  return { pattern: { name, source: "インポート（表）", url: "", distance, reverseBrushDrop: rbd, machine: opts.machine === "brunswick" ? "brunswick" : "kegel", loads },
    kind: "ロード表", note: ` 列の対応：${used.join("、")}。${notes.join("")}` };
}

const BRUNSWICK_SAMPLE = {
  name: "Brunswick 2026-27 NCAA3（Authority22）", distance: 40,
  source: "NCAA 2026-27 Brunswick Pattern 3（Brunswick 公式パターンシート）",
  url: "https://ncaaorg.s3.amazonaws.com/championships/sports/bowling/rules/patterns/PRWBO_BrunswickPattern3.pdf",
  text: "8, 22,22,22,22,47,47,47,47,58,58,58,58,80,80,80,80,80,80,80,80\n21, 17,17,17,17,38,38,38,38,57,57,57,57,76,76,76,76,76,76,76,76\n33, 9,9,9,9,14,14,14,14,36,36,36,36,50,50,50,50,50,50,50,50\n40, 1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1"
};

// ---------- oil on the lane ----------
// Each load is laid evenly over its distance range (a zone: constant along the lane), starting no closer than 6 in.
function uniformDeposit(loads) {
  const g = zeros();
  for (const l of loads) {
    if (!l.loads) continue;
    const b0 = Math.max(1, l.b0), b1 = Math.min(NB, l.b1), amt = l.loads * l.ul;
    if (l.d1 - l.d0 < 1e-6) { for (let b = b0; b <= b1; b++) g[b - 1][Math.min(NF - 1, Math.floor(l.d0))] += amt; continue; }
    const a = Math.max(l.d0, OIL_START), b = Math.max(l.d1, a + 0.01), dens = amt / (b - a);
    for (let f = Math.floor(a); f < Math.min(Math.ceil(b), NF); f++) {
      const ov = Math.min(b, f + 1) - Math.max(a, f);
      if (ov > 0) for (let b = b0; b <= b1; b++) g[b - 1][f] += dens * ov;
    }
  }
  return g;
}

// Kegel (Sanction Technology: oil sprayed onto the transfer brush, laid down by the buffer brush):
//  C. G. Hooper, "Mathematical modelling of the application of lane conditioner to a Tenpin bowling lane",
//  Proc IMechE Part P (2023), doi:10.1177/17543371231217021, eqs (1)-(12), per board:
//    forward  dV1/dx = P(x) − k1 (V1 − V2),  dV2/dx = k1 (V1 − V2) − k2 V2,          lane += k3 V2
//    reverse  dV1/dx = P(x) − k1 (V1 − V2),  dV2/dx = k1 (V1 − V2) − k2 (V2 − V_F),  lane += k3 V2
//  V1 / V2 = oil on the transfer / buffer brush, P = the oil head's spray, x in m; k0 = 0.060, k1 = 12.796 /m,
//  k2 = 0.312 /m, k3 = 0.091 (fitted by Hooper to Highway to Hell, checked on Boardwalk against Kegel's tapes).
//  The brushes start each lane with what was left on them by the lane before; three lanes are run (the burn pair
//  of Kegel's manual, after which the paper finds the output steady). On the reverse pass the buffer brush is on the
//  lane only below the reverse brush drop. Per board the total is scaled to the load table (unscaled, lane 3 is
//  within 2 % of it: Highway to Hell 407 / 400 µL on board 2, 906 / 900 on board 20).
// Brunswick (39 injectors straight onto the lane): its manual's check is that a tape 1 ft before a zone's end reads
//  the programmed units, so only a light buffer-brush blend is applied.
const HOOPER = { k0: 0.060, k1: 12.796, k2: 0.312, k3: 0.091, lanes: 3, dxFt: 0.02, sRef: 12, speed: true };
const BRUSH = { kegel: { sigma: 1.5 }, brunswick: { c: 0.3, k: 0.2, kr: 0.08, sigma: 0.5 } };
function blendBoards(g, sigma) {
  if (!(sigma > 0)) return g;
  const R = Math.ceil(3 * sigma), w = [];
  for (let k = -R; k <= R; k++) w.push(Math.exp(-(k * k) / (2 * sigma * sigma)));
  const sw = w.reduce((a, c) => a + c, 0);
  const out = zeros();
  for (let b = 0; b < NB; b++) for (let f = 0; f < NF; f++) {
    const v = g[b][f]; if (!v) continue;
    for (let k = -R; k <= R; k++) {                      // reflect at the gutter edges: tapes show no drop on boards 1–2
      let t = b + k; if (t < 0) t = -t - 1; if (t >= NB) t = 2 * NB - t - 1;
      out[t][f] += v * w[k + R] / sw;
    }
  }
  return out;
}
/** Spray density (µL per ft) of one pass on one board, sampled every dxFt. */
function sprayLine(loads, b, n, dxFt) {
  const s = new Float64Array(n);
  for (const l of loads) {
    if (!l.loads || b < l.b0 || b > l.b1) continue;
    const amt = l.loads * l.ul;
    if (l.d1 - l.d0 < 1e-6) { const j = Math.min(n - 1, Math.max(0, Math.round(Math.max(l.d0, OIL_START) / dxFt))); s[j] += amt / dxFt; continue; }
    const a = Math.max(l.d0, OIL_START), e = Math.max(l.d1, a + 0.01), dens = amt / (e - a);
    for (let j = Math.floor(a / dxFt); j < Math.min(n, Math.ceil(e / dxFt)); j++) {
      const ov = Math.min(e, (j + 1) * dxFt) - Math.max(a, j * dxFt);
      if (ov > 0) s[j] += dens * ov / dxFt;
    }
  }
  return s;
}
// The buffer brush turns at a set speed, so the faster the machine travels the less oil it passes per foot:
// brush-to-brush and brush-to-lane rates per metre scale with sRef / speed. sRef 12 ips: with it the 22 ft ratios of
// Hooper's two patterns come out 2.47 (Highway to Hell, fit 2.3) and 2.30 (Boardwalk, tape 2.4); without speed 2.67 and 2.43.
function hooperBoard(sF, sR, D, rbd, vF, vR) {
  const P = HOOPER, dxFt = P.dxFt, dx = dxFt * 0.3048, nD = Math.round(D / dxFt), M = 1 / 0.3048;
  const rF = (j) => (vF ? P.sRef / vF[j] : 1), rR = (j) => (vR ? P.sRef / vR[j] : 1);
  let v1 = 0, v2 = 0, F = new Float64Array(nD), R = new Float64Array(nD);
  for (let lane = 0; lane < P.lanes; lane++) {
    F = new Float64Array(nD); R = new Float64Array(nD);
    let V1 = v1, V2 = v2;
    let first = true;
    for (let j = 0; j < nD; j++) {
      const p = sF[j] * M, r = rF(j);                                    // µL per m
      if (first && p > 0) { V2 += P.k0 * p * dx; first = false; }       // eq (7): part of the first load reaches the buffer brush at once
      const q = P.k1 * r * (V1 - V2);
      V1 += (p - q) * dx; V2 += (q - P.k2 * r * V2) * dx;
      F[j] = P.k3 * r * V2;
    }
    for (let j = nD - 1; j >= 0; j--) {
      const p = sR[j] * M, down = j * dxFt < rbd, r = rR(j), q = P.k1 * r * (V1 - V2);
      V1 += (p - q) * dx; V2 += (q - (down ? P.k2 * r * (V2 - F[j]) : 0)) * dx;
      R[j] = down ? P.k3 * r * V2 : 0;
    }
    v1 = V1; v2 = V2;
  }
  const out = new Float64Array(NF), per = Math.round(1 / dxFt);
  for (let j = 0; j < nD; j++) out[Math.min(NF - 1, Math.floor(j / per))] += (F[j] + R[j]) / per;
  return out;
}
/** Machine speed (ips) every dxFt on one pass, from the load screens (buff-only screens included when known). */
function speedLine(screens, n, dxFt) {
  const known = screens.filter((s) => s.speed > 0 && s.d1 > s.d0);
  if (!known.length) return null;
  const v = new Float64Array(n);
  for (let j = 0; j < n; j++) {
    const x = (j + 0.5) * dxFt;
    let best = null, gap = Infinity;
    for (const s of known) { const g = x < s.d0 ? s.d0 - x : x > s.d1 ? x - s.d1 : 0; if (g < gap) { gap = g; best = s; } }
    v[j] = best.speed;
  }
  return v;
}
function oilGrid(p) {
  const D = Math.min(p.distance, NF), rbd = Math.min(p.reverseBrushDrop || D, D);
  if (p.machine !== "brunswick") {
    const n = Math.round(NF / HOOPER.dxFt), LF = p.loads.filter((l) => l.dir === "F"), LR = p.loads.filter((l) => l.dir === "R");
    const out = zeros(), scr = p.screens || p.loads, SP = HOOPER.speed;
    const vF = SP ? speedLine(scr.filter((l) => l.dir === "F"), n, HOOPER.dxFt) : null, vR = SP ? speedLine(scr.filter((l) => l.dir === "R"), n, HOOPER.dxFt) : null;
    for (let b = 1; b <= NB; b++) {
      const want = p.loads.reduce((a, l) => a + (l.loads && b >= l.b0 && b <= l.b1 ? l.loads * l.ul : 0), 0);
      if (!(want > 0)) continue;
      const o = hooperBoard(sprayLine(LF, b, n, HOOPER.dxFt), sprayLine(LR, b, n, HOOPER.dxFt), D, rbd, vF, vR);
      const got = o.reduce((a, x) => a + x, 0);
      if (got > 0) for (let f = 0; f < NF; f++) out[b - 1][f] = o[f] * want / got / UL_PER_UNIT;   // µL per board-ft → units
    }
    return blendBoards(out, BRUSH.kegel.sigma);
  }
  const Z = BRUSH.brunswick;
  const sF = uniformDeposit(p.loads.filter((l) => l.dir === "F")), sR = uniformDeposit(p.loads.filter((l) => l.dir === "R"));
  const out = zeros();
  for (let b = 0; b < NB; b++) {
    let f0 = 0; while (f0 < D - 1 && sF[b][f0] <= 0) f0++;
    let V = Z.c * sF[b][Math.min(f0 + 1, D - 1)] / Z.k;       // wet brush (steady state)
    const want = sF[b].reduce((a, x) => a + x, 0) + sR[b].reduce((a, x) => a + x, 0);
    const o = out[b];
    for (let f = 0; f < D; f++) { const s = sF[b][f]; V += Z.c * s; const d = Z.k * V; V -= d; o[f] += (1 - Z.c) * s + d; }
    for (let f = D - 1; f >= 0; f--) {
      const s = sR[b][f];
      if (f >= rbd) { V += s; continue; }
      V += Z.c * s; const d = Z.kr * V; V -= d; o[f] += (1 - Z.c) * s + d;
    }
    const got = o.reduce((a, x) => a + x, 0);
    if (got > 0) for (let f = 0; f < NF; f++) o[f] *= want / got / UL_PER_UNIT;
  }
  return blendBoards(out, Z.sigma);
}

// ---------- zones ----------
function programZoneEnds(p) {
  const D = p.distance, cuts = new Set([D]);
  for (const l of p.loads) for (const d of [l.d0, l.d1]) if (d > 0.05 && d < D - 0.05) cuts.add(Math.round(d * 100) / 100);
  let ends = [...cuts].sort((a, b) => a - b);
  // merge slivers (< 1 ft, e.g. 7.84 vs 7.96 where a forward and a reverse load meet) into the nearer-shaped neighbour
  for (;;) {
    let i = -1, start = 0;
    for (let k = 0; k < ends.length; k++) { if (ends[k] - start < 1 && ends.length > 1) { i = k; break; } start = ends[k]; }
    if (i < 0) break;
    if (i === ends.length - 1) ends.splice(i - 1, 1); else ends.splice(i, 1);
  }
  return ends;
}



function unitColor(u) {
  if (u < 3) return u > 0.2 ? `rgb(${LEVELS.bufferColor})` : "#6b5a3e";
  let i = 0; while (i < LEVELS.th.length - 1 && u >= LEVELS.th[i + 1]) i++;
  return `rgb(${LEVELS.colors[i]})`;
}
function renderZones() {
  if (!$("zones")) return;   // the oil-only view was removed: the lane and its oil are shown in 軌道予測
  const p = state.pattern, ends = programZoneEnds(p);
  let start = 0, sC = 0, sL = 0, sR = 0, prevC = null, prevO = null;
  const pct = (a, b) => (b > 0 ? `${a >= b ? "+" : "−"}${Math.abs((a / b - 1) * 100).toFixed(0)}%` : "–");
  const Z = [];
  const rows = ends.map((end, i) => {
    const prof = gridProfile(state.grid, start, end);   // the oil as laid down (same as the 3D lane), units
    const avg = (bs) => bs.reduce((a, b) => a + prof[b - 1], 0) / bs.length;
    const c = avg(CENTER), l = avg(OUT_L), r = avg(OUT_R), len = end - start;
    const ml = prof.reduce((a, v) => a + v, 0) * UL_PER_UNIT * len / 1000;
    sC += c * len; sL += l * len; sR += r * len;
    const o = (l + r) / 2;
    const decay = prevC == null ? "–" : `${pct(c, prevC)} / ${pct(o, prevO)}`;
    prevC = c; prevO = o;
    Z.push({ a: start, b: end, prof, c, o, ml });
    const row = `<tr><td>${i + 1}</td><td>${fmt(start, 2)}–${fmt(end, 2)}</td><td>${fmt(l)}</td><td>${fmt(c)}</td><td>${fmt(r)}</td><td>${ratioText(l > 0 ? c / l : Infinity)} / ${ratioText(r > 0 ? c / r : Infinity)}</td><td>${decay}</td><td>${ml > 0 ? fmt(ml, 2) : "0（塗布なし）"}</td></tr>`;
    start = end;
    return row;
  });
  $("zones").innerHTML = `<tr><th>ゾーン</th><th>区間<br>ft</th><th>左の<br>外側</th><th>セン<br>ター</th><th>右の<br>外側</th><th>レシオ<br>左 / 右</th><th>前ゾーン比<br>センター / 外側</th><th>量<br>mL</th></tr>` + rows.join("")
    + `<tr><td colspan="5">全体（長さで重み付け）</td><td>${ratioText(sL > 0 ? sC / sL : Infinity)} / ${ratioText(sR > 0 ? sC / sR : Infinity)}</td><td></td><td>${fmt(p.loads.reduce((a, l) => a + l.loads * l.ul * (l.b1 - l.b0 + 1), 0) / 1000, 2)}</td></tr>`;
  // one small cross-section per zone (board 1 = left gutter on the left), all on one scale
  const max = Math.max(10, ...Z.flatMap((z) => z.prof)), W = 156, H = 70, bw = W / NB;
  const tot = Math.max(1, p.distance);
  $("zoneStrip").innerHTML = Z.map((z, i) => {
    const bars = z.prof.map((u, k) => { const h = u > 0.05 ? Math.max(1, u / max * (H - 6)) : 0; return h ? `<rect x="${(k * bw).toFixed(2)}" y="${(H - h).toFixed(2)}" width="${(bw + 0.3).toFixed(2)}" height="${h.toFixed(2)}" fill="${unitColor(u)}"/>` : ""; }).join("");
    const ratio = z.o > 0.05 ? ratioText(z.c / z.o) : z.c > 0.05 ? "外側 0" : "塗布なし";
    return `<figure class="zcell" style="--w:${Math.max(4, (z.b - z.a) / tot * 100).toFixed(1)}"><svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true"><rect width="${W}" height="${H}" fill="#1d232c"/>${bars}<line x1="${W / 2}" x2="${W / 2}" y1="0" y2="${H}" stroke="rgba(255,255,255,.18)" stroke-dasharray="2 2"/></svg>`
      + `<figcaption><b>${i + 1}. ${fmt(z.a, 1)}–${fmt(z.b, 1)} ft</b><span>センター ${fmt(z.c, 0)} / 外側 ${fmt(z.o, 0)} u</span><span>レシオ ${ratio}・${fmt(z.ml, 2)} mL</span></figcaption></figure>`;
  }).join("");
}

// ---------- lengthwise ----------
/** Mean units per board over [a, b) ft of the laid-down oil grid (cells weighted by overlap). */
function gridProfile(g, a, b) {
  const prof = new Float64Array(NB); let w = 0;
  for (let f = Math.floor(a); f < Math.min(NF, Math.ceil(b)); f++) {
    const ov = Math.min(b, f + 1) - Math.max(a, f); if (ov <= 0) continue;
    for (let k = 0; k < NB; k++) prof[k] += g[k][f] * ov;
    w += ov;
  }
  if (w > 0) for (let k = 0; k < NB; k++) prof[k] /= w;
  return Array.from(prof);
}
/** Lengthwise profile of the laid-down oil (what the 3D lane shows), 1 ft steps up to the pattern end. */
function lengthProfile(p, g = state.grid) {
  const D = p.distance, out = [];
  for (let f = 0; f < D; f++) {
    const b = Math.min(D, f + 1), prof = gridProfile(g, f, b);
    const u = (bs) => bs.reduce((a, k) => a + prof[k - 1], 0) / bs.length;
    out.push({ a: f, b, c: u(CENTER), o: (u(OUT_L) + u(OUT_R)) / 2, ml: prof.reduce((x, v) => x + v, 0) * UL_PER_UNIT * (b - f) / 1000 });
  }
  return out;
}
function lengthStats(p) {
  const D = p.distance, prof = lengthProfile(p);
  const vol = (a, b) => { let s = 0; for (const x of prof) { const ov = Math.min(b, x.b) - Math.max(a, x.a); if (ov > 0) s += x.ml * ov / (x.b - x.a); } return s; };
  const thirds = [0, 1, 2].map((i) => ({ a: (D * i) / 3, b: (D * (i + 1)) / 3 })).map((t) => ({ ...t, ml: vol(t.a, t.b) }));
  const total = thirds.reduce((s, t) => s + t.ml, 0);
  const avg = (a, b, k) => { let s = 0, w = 0; for (const x of prof) { const ov = Math.min(b, x.b) - Math.max(a, x.a); if (ov > 0) { s += x[k] * ov; w += ov; } } return w ? s / w : 0; };
  thirds.forEach((t) => { t.c = avg(t.a, t.b, "c"); t.o = avg(t.a, t.b, "o"); });
  const centroid = total ? prof.reduce((s, x) => s + x.ml * (x.a + x.b) / 2, 0) / total : 0;
  const midC = avg(0.3 * D, 0.6 * D, "c"), midO = avg(0.3 * D, 0.6 * D, "o");
  return { prof, thirds, total, centroid, frontBack: thirds[2].ml > 0 ? thirds[0].ml / thirds[2].ml : Infinity, midRatio: midO > 0 ? midC / midO : Infinity, midC, midO };
}
function renderLength() {
  if (!$("lenChart")) return;
  const p = state.pattern, st = lengthStats(p), D = p.distance;
  const fig = (v, l) => `<div class="fig"><b>${v}</b><span>${l}</span></div>`;
  $("lenFigs").innerHTML = fig(ratioText(st.frontBack), "前と後ろの量の比<br>前 1/3 ÷ 後 1/3") + fig(ratioText(st.midRatio), `中盤のレシオ<br>${fmt(0.3 * D, 0)}〜${fmt(0.6 * D, 0)} ft`);
  $("thirds").innerHTML = `<tr><th>区間</th><th>ft</th><th>量 mL</th><th>割合</th><th>センター units</th><th>外側 units</th><th>幅方向レシオ</th></tr>`
    + st.thirds.map((t, i) => `<tr><td>${["前", "中", "後"][i]}</td><td>${fmt(t.a, 1)}–${fmt(t.b, 1)}</td><td>${fmt(t.ml, 2)}</td><td>${st.total ? fmt(t.ml / st.total * 100, 0) : "–"}%</td><td>${fmt(t.c)}</td><td>${fmt(t.o)}</td><td>${ratioText(t.o > 0 ? t.c / t.o : Infinity)}</td></tr>`).join("");
  drawLengthChart(st, D);
}
function drawLengthChart(st, D) {
  const svg = $("lenChart"), W = svg.clientWidth || 600, H = svg.clientHeight || 220, m = { l: 34, r: 34, t: 10, b: 26 };
  const X = Math.max(D, 1), maxU = Math.max(10, ...st.prof.map((x) => x.c)) * 1.1;
  const ratios = st.prof.map((x) => (x.o > 0.05 ? Math.min(x.c / x.o, 10) : null)), maxR = Math.max(2, ...ratios.filter((r) => r != null)) * 1.1;
  const sx = (f) => m.l + (f / X) * (W - m.l - m.r), sy = (u) => H - m.b - (u / maxU) * (H - m.t - m.b), sr = (r) => H - m.b - (r / maxR) * (H - m.t - m.b);
  const step = (k) => st.prof.map((x, i) => `${i ? "L" : "M"}${sx(x.a).toFixed(1)},${sy(x[k]).toFixed(1)}H${sx(x.b).toFixed(1)}`).join("");
  let rPath = "", pen = false;
  st.prof.forEach((x, i) => { const r = ratios[i]; if (r == null) { pen = false; return; } rPath += `${pen ? "L" : "M"}${sx(x.a).toFixed(1)},${sr(r).toFixed(1)}H${sx(x.b).toFixed(1)}`; pen = true; });
  const tick = (n, f) => Array.from({ length: n + 1 }, (_, i) => f(i)).join("");
  const xt = tick(Math.floor(X / 10), (i) => `<text x="${sx(i * 10)}" y="${H - 8}" text-anchor="middle">${i * 10}${sx(i * 10) > W - m.r - 14 ? " ft" : ""}</text><line x1="${sx(i * 10)}" x2="${sx(i * 10)}" y1="${m.t}" y2="${H - m.b}" stroke="#303846"/>`);
  const yt = tick(4, (i) => `<text x="${m.l - 6}" y="${sy((maxU * i) / 4) + 4}" text-anchor="end">${Math.round((maxU * i) / 4)}</text>`);
  const rt = tick(4, (i) => `<text x="${W - m.r + 6}" y="${sr((maxR * i) / 4) + 4}">${((maxR * i) / 4).toFixed(1)}</text>`);
  const mid = `<rect x="${sx(0.3 * D)}" y="${m.t}" width="${sx(0.6 * D) - sx(0.3 * D)}" height="${H - m.t - m.b}" fill="#58d7e6" opacity="0.07"/>`;
  svg.innerHTML = mid + xt + yt + rt
    + `<path d="${step("c")}" fill="none" stroke="#3d7bff" stroke-width="2"/><path d="${step("o")}" fill="none" stroke="#7fe0c4" stroke-width="2"/><path d="${rPath}" fill="none" stroke="#ffd479" stroke-width="1.5" stroke-dasharray="4 3"/>`
    + (sx(Math.floor(X / 10) * 10) > W - m.r - 14 ? "" : `<text x="${W - m.r}" y="${H - 8}" text-anchor="end">ft</text>`);
}

function renderLoads() {
  if (!$("loads")) return;
  const p = state.pattern;
  $("loads").innerHTML = `<tr><th>#</th><th>方向</th><th>板</th><th>ロード</th><th>µL</th><th>開始 ft</th><th>終了 ft</th><th>量 mL</th></tr>`
    + p.loads.map((l, i) => `<tr><td>${i + 1}</td><td>${l.dir === "F" ? "フォワード" : "リバース"}</td><td>${boardLabel(l.b0)} – ${boardLabel(l.b1)}</td><td>${l.loads}</td><td>${fmt(l.ul, 1)}</td><td>${fmt(l.d0, 2)}</td><td>${fmt(l.d1, 2)}</td><td>${fmt(l.loads * l.ul * (l.b1 - l.b0 + 1) / 1000, 2)}</td></tr>`).join("");
  $("source").innerHTML = `出典：${esc(sourceJa(p.source) || "–")}${p.url ? ` — <a href="${p.url}" target="_blank" rel="noopener" style="color:var(--accent)">${p.url}</a>` : ""}`;
}

// ---------- lane view ----------
function setupCanvas(c) {
  const dpr = window.devicePixelRatio || 1;
  const w = c.clientWidth, h = c.clientHeight;
  if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) {
    c.width = Math.round(w * dpr); c.height = Math.round(h * dpr);
  }
  const ctx = c.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  return { ctx, w, h };
}


const LANE = { bw: 41.5 / 39 / 12, half: 41.5 / 24, gutter: 9.25 / 12, cap: 0.55, deck: 63, pit: 65 };
const VIEWS = { bowler: { yaw: 0, pitch: 0.19, dist: 37, ty: 26 }, low: { yaw: 0.06, pitch: 0.06, dist: 30, ty: 22 },
  over: { yaw: 0.3, pitch: 0.5, dist: 46, ty: 30 }, top: { yaw: 0, pitch: 1.5, dist: 74, ty: 31 } };
state.lane = { ...VIEWS.bowler };
const boardX = (b) => (b - 20) * LANE.bw;
// colour scale (units): buffer (brushed, no oil) → 3, 20, 40, 60, 80
const LEVELS = (() => {
  const th = [3, 20, 40, 60, 80], n = th.length;
  const mix = (c0, c1, k) => c0.map((c, j) => Math.round(c + (c1[j] - c) * k));
  const pal = Array.from({ length: n + 1 }, (_, i) => { const t = i / n; return t < 0.2 ? mix([178, 240, 246], [96, 226, 238], t / 0.2) : t < 0.6 ? mix([96, 226, 238], [40, 150, 226], (t - 0.2) / 0.4) : mix([40, 150, 226], [22, 38, 176], (t - 0.6) / 0.4); });
  return { n, th, colors: pal.slice(1), bufferColor: pal[0] };
})();
function laneCamera(w, h, L = state.lane) {
  const T = [0, L.ty, 0];
  const E = [T[0] + L.dist * Math.cos(L.pitch) * Math.sin(L.yaw), T[1] - L.dist * Math.cos(L.pitch) * Math.cos(L.yaw), T[2] + L.dist * Math.sin(L.pitch)];
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const norm = (a) => { const l = Math.hypot(...a); return a.map((v) => v / l); };
  const crs = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const f = norm(sub(T, E));
  let r = crs(f, [0, 0, 1]);
  if (Math.hypot(...r) < 1e-6) r = [1, 0, 0];
  r = norm(r);
  const u = crs(r, f);
  const F = h * 0.95;
  const near = 0.4;
  const cam = (P) => { const d = sub(P, E); return [dot(d, r), dot(d, u), dot(d, f)]; };
  const scr = ([x, y, z]) => [w / 2 + (x / z) * F, h * 0.5 - (y / z) * F, z];
  // clip a 3D polygon against the near plane, return screen points (or null)
  const poly = (pts) => {
    const c = pts.map(cam);
    const out = [];
    for (let i = 0; i < c.length; i++) {
      const a = c[i], b = c[(i + 1) % c.length];
      const ain = a[2] >= near, bin = b[2] >= near;
      if (ain) out.push(a);
      if (ain !== bin) {
        const t = (near - a[2]) / (b[2] - a[2]);
        out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, near]);
      }
    }
    return out.length >= 3 ? out.map(scr) : null;
  };
  const pt = (P) => { const c = cam(P); return c[2] >= near ? scr(c) : null; };
  return { poly, pt, cam, F, E };
}

function fillPoly(ctx, pts, fill, stroke, lw = 1) {
  if (!pts) return;
  ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath();
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw; ctx.stroke(); }
}

function drawPin(ctx, C, x, y) {
  const prof = [[0, 0.085], [0.12, 0.15], [0.375, 0.199], [0.62, 0.14], [0.83, 0.075], [0.98, 0.095], [1.12, 0.106], [1.22, 0.07], [1.25, 0]];
  const base = C.pt([x, y, 0]);
  if (!base) return;
  const pts = prof.map(([z]) => C.pt([x, y, z]));
  if (pts.some((q) => !q)) return;
  const s = C.F / C.cam([x, y, 0])[2];
  ctx.beginPath();
  prof.forEach(([, r], i) => { const [px, py] = pts[i]; i ? ctx.lineTo(px - r * s, py) : ctx.moveTo(px - r * s, py); });
  for (let i = prof.length - 1; i >= 0; i--) { const [px, py] = pts[i]; ctx.lineTo(px + prof[i][1] * s, py); }
  ctx.closePath();
  const g = ctx.createLinearGradient(base[0] - 0.2 * s, 0, base[0] + 0.2 * s, 0);
  g.addColorStop(0, "#c9ccd2"); g.addColorStop(0.45, "#ffffff"); g.addColorStop(1, "#b5b9c0");
  ctx.fillStyle = g; ctx.fill();
  // neck stripes
  ctx.fillStyle = "#d3263a";
  for (const z of [0.86, 0.93]) {
    const q = C.pt([x, y, z]);
    if (q) ctx.fillRect(q[0] - 0.08 * s, q[1] - 0.012 * s, 0.16 * s, 0.024 * s);
  }
}

const laneOffs = new WeakMap();
function laneOffscreen(c) {
  let off = laneOffs.get(c);
  if (!off) { off = document.createElement("canvas"); laneOffs.set(c, off); }
  if (off.width !== c.width || off.height !== c.height) { off.width = c.width; off.height = c.height; }
  return off;
}

function oilFieldSmooth(up, g = state.grid) {
  const nx = NB + 2, ny = NF + 1;
  const at = (i, j) => { i = Math.max(0, Math.min(nx - 1, i)); j = Math.max(0, Math.min(ny - 1, j)); return i < 1 || i > NB ? 0 : g[i - 1][Math.max(0, Math.min(NF - 1, j - 1))]; };
  const cr = (p0, p1, p2, p3, t) => 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (-p0 + 3 * p1 - 3 * p2 + p3) * t * t * t);
  const X = (nx - 1) * up + 1, Y = (ny - 1) * up + 1;
  const v = new Float32Array(X * Y);
  for (let i = 0; i < X; i++) for (let j = 0; j < Y; j++) {
    const fi = i / up, fj = j / up, i0 = Math.min(Math.floor(fi), nx - 2), j0 = Math.min(Math.floor(fj), ny - 2), tx = fi - i0, ty = fj - j0;
    const col = (ii) => cr(at(ii, j0 - 1), at(ii, j0), at(ii, j0 + 1), at(ii, j0 + 2), ty);
    let x = cr(col(i0 - 1), col(i0), col(i0 + 1), col(i0 + 2), tx);
    const a = at(i0, j0), b = at(i0 + 1, j0), c = at(i0, j0 + 1), d = at(i0 + 1, j0 + 1);
    x = Math.max(Math.min(a, b, c, d), Math.min(Math.max(a, b, c, d), x));
    v[i * Y + j] = x;
  }
  const wx = (i) => boardX(i / up);
  const wy = (j) => { const t = j / up; return t <= 1 ? t * 0.5 : t - 0.5; };
  return { v, X, Y, wx, wy };
}

const SURF = new WeakMap();   // oil grid → surface geometry (does not depend on the camera)
function surfaceGeometry(L, grid = state.grid) {
  const thKey = L.th.join(",");
  const G = SURF.get(grid);
  if (G && G.thKey === thKey) return G;
  const { v, X, Y, wx, wy } = oilFieldSmooth(3, grid);
  const n = L.n, th = L.th;
  const top = th[n - 1] + (n > 1 ? th[n - 1] - th[n - 2] : th[0]);     // value drawn at full height
  const frac = (x) => {                                                  // fractional band index, 0 at th[0], −1 at 0
    if (x < th[0]) return -1 + Math.max(0, x) / th[0];                 // −1…0: buffer colour → first band
    for (let k = 0; k < n - 1; k++) if (x < th[k + 1]) return k + (x - th[k]) / (th[k + 1] - th[k]);
    return Math.min(n - 1 + (x - th[n - 1]) / (top - th[n - 1]), n);
  };
  const colAt = (t) => {                                                 // interpolate the band colours
    const c = L.colors;
    if (t < 0) { const u = t + 1; return L.bufferColor.map((a, m) => a + (c[0][m] - a) * u); }
    const i = Math.max(0, Math.min(c.length - 1, Math.floor(t))), j = Math.min(c.length - 1, i + 1), u = Math.max(0, Math.min(1, t - i));
    return c[i].map((a, m) => a + (c[j][m] - a) * u);
  };
  const quads = [];
  for (let i = 0; i < X - 1; i++) for (let j = 0; j < Y - 1; j++) {
    const c = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]];
    const val = c.map(([a, b]) => v[a * Y + b]);
    if (Math.max(...val) <= 0.01 * th[0]) continue;                     // no oil at all: the buffer layer shows
    const h = val.map((x) => Math.min(x, top) / top);                    // 0..1 of full height
    const H2 = (a, b) => Math.min(v[Math.max(0, Math.min(X - 1, a)) * Y + Math.max(0, Math.min(Y - 1, b))], top) / top;
    // slope over ±1 board / ±1 ft (box-averaged) so the shading is smooth, not speckled
    let gx = 0, gy = 0;
    for (let d = -1; d <= 2; d++) { gx += H2(i + 4, j + d) - H2(i - 3, j + d); gy += H2(i + d, j + 4) - H2(i + d, j - 3); }
    gx /= 4; gy /= 4;
    const lit = 0.88 + 0.12 * Math.max(-1, Math.min(1, (-gx * 0.5 - gy * 1.2) * 2.5));   // lit from the bowler's front-left
    quads.push({ pts: c.map(([a, b]) => [wx(a), wy(b)]), h, t: frac(val.reduce((x, y) => x + y, 0) / 4), tn: frac((val[0] + val[1]) / 2), tf: frac((val[2] + val[3]) / 2), lit });
  }
  // front wall at the foul line: the surface starts at full height there (the brush arrives wet)
  const front = []; for (let i = 0; i < X; i++) { const x = v[i * Y]; front.push([wx(i), Math.min(x, top) / top, frac(x)]); }
  const S = { thKey, quads, colAt, front };
  SURF.set(grid, S);
  return S;
}

function drawOilSurface(o, C, L, z0, zTop, shade, grid) {
  const S = surfaceGeometry(L, grid), quads = S.quads, colAt = S.colAt;
  const H = zTop - z0;
  const list = [];
  for (const q of quads) {
    const cx = (q.pts[0][0] + q.pts[2][0]) / 2, cy = (q.pts[0][1] + q.pts[2][1]) / 2;
    const d = C.cam([cx, cy, z0])[2];
    if (d >= 0.4) list.push([q, d]);
  }
  list.sort((a, b) => b[1] - a[1]);
  o.lineWidth = 1; o.lineJoin = "round";
  for (const [q, ] of list) {
    const pr = C.poly(q.pts.map(([x, y], m) => [x, y, z0 + q.h[m] * H]));
    if (!pr) continue;
    // fill + stroke in the same colour (0.5 px all round along each edge's normal) so neighbours overlap: no anti-aliasing seams
    o.beginPath();
    pr.forEach(([x, y], m) => (m ? o.lineTo(x, y) : o.moveTo(x, y)));
    o.closePath();
    // a quad that covers several pixels gets a gradient foul-line edge → pin edge, so colour has no steps
    const nx = (pr[0][0] + pr[1][0]) / 2, ny = (pr[0][1] + pr[1][1]) / 2, fx = (pr[2][0] + pr[3][0]) / 2, fy = (pr[2][1] + pr[3][1]) / 2;
    if (Math.abs(q.tn - q.tf) > 0.02 && Math.hypot(fx - nx, fy - ny) > 1.5) {
      const gr = o.createLinearGradient(nx, ny, fx, fy);
      gr.addColorStop(0, shade(colAt(q.tn), q.lit)); gr.addColorStop(1, shade(colAt(q.tf), q.lit));
      o.fillStyle = gr;
    } else o.fillStyle = shade(colAt(q.t), q.lit);
    o.strokeStyle = o.fillStyle; o.fill(); o.stroke();
  }
  const fr = S.front;
  for (let i = 0; i < fr.length - 1; i++) {
    const [x0, h0, t0] = fr[i], [x1, h1, t1] = fr[i + 1];
    if (h0 <= 0 && h1 <= 0) continue;
    const pr = C.poly([[x0, 0, z0], [x1, 0, z0], [x1, 0, z0 + h1 * H], [x0, 0, z0 + h0 * H]]);
    if (!pr) continue;
    o.beginPath(); pr.forEach(([x, y], m) => (m ? o.lineTo(x, y) : o.moveTo(x, y))); o.closePath();
    o.fillStyle = o.strokeStyle = shade(colAt((t0 + t1) / 2), 0.72); o.fill(); o.stroke();
  }
}

function drawBufferSlab(o, C, col, z0, z1, dist, shade) {
  const h = LANE.half;
  const faces = [
    [[[-h, 0], [h, 0]], 0.9], [[[h, dist], [-h, dist]], 0.6],
    [[[-h, dist], [-h, 0]], 0.75], [[[h, 0], [h, dist]], 0.7]
  ].map(([[A, B], m]) => [A, B, m, C.cam([(A[0] + B[0]) / 2, (A[1] + B[1]) / 2, z0])[2]])
    .sort((a, b) => b[3] - a[3]);
  for (const [A, B, m] of faces) fillPoly(o, C.poly([[A[0], A[1], z0], [B[0], B[1], z0], [B[0], B[1], z1], [A[0], A[1], z1]]), shade(col, m), shade(col, m), 0.6);
  fillPoly(o, C.poly([[-h, 0, z1], [h, 0, z1], [h, dist, z1], [-h, dist, z1]]), shade(col, 1), shade(col, 1), 0.5);
}


function drawLaneView(c = $("laneView"), view = state.lane, grid = state.grid, overlays = []) {
  if (!c) return;
  if (!c.clientWidth || !c.clientHeight) return;            // hidden workspace
  const { ctx, w, h } = setupCanvas(c);
  const p = state.pattern;
  if (!p || !grid) return;
  const C = laneCamera(w, h, view);
  const { half, gutter, cap, deck, pit } = LANE;
  const xL = -half, xR = half;

  // background / masking unit
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, "#1b2130"); bg.addColorStop(1, "#0d1016");
  ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);
  const outer = half + gutter + cap + 2.5;
  fillPoly(ctx, C.poly([[-outer - 4, pit, 0], [outer + 4, pit, 0], [outer + 4, pit, 7], [-outer - 4, pit, 7]]), "#141822");
  fillPoly(ctx, C.poly([[-outer - 4, pit, 4.2], [outer + 4, pit, 4.2], [outer + 4, pit, 7], [-outer - 4, pit, 7]]), "#222a3a");
  // pit
  fillPoly(ctx, C.poly([[xL - gutter, deck, 0], [xR + gutter, deck, 0], [xR + gutter, pit, 0], [xL - gutter, pit, 0]]), "#07080b");

  // neighbouring approach / floor
  fillPoly(ctx, C.poly([[-outer - 6, -16, -0.02], [outer + 6, -16, -0.02], [outer + 6, 0, -0.02], [-outer - 6, 0, -0.02]]), "#d9c7a1");

  // gutters (two slopes each) and cappings
  const gutterSide = (x0, x1) => {
    const mid = (x0 + x1) / 2;
    fillPoly(ctx, C.poly([[x0, 0, 0], [mid, 0, -0.16], [mid, deck, -0.16], [x0, deck, 0]]), "#8d96a1");
    fillPoly(ctx, C.poly([[mid, 0, -0.16], [x1, 0, 0], [x1, deck, 0], [mid, deck, -0.16]]), "#a9b1bb");
  };
  gutterSide(xL - gutter, xL);
  gutterSide(xR, xR + gutter);
  for (const [x0, x1] of [[xL - gutter - cap, xL - gutter], [xR + gutter, xR + gutter + cap]]) {
    fillPoly(ctx, C.poly([[x0, 0, 0.1], [x1, 0, 0.1], [x1, deck, 0.1], [x0, deck, 0.1]]), "#c8ced6");
    const inner = x0 < 0 ? x1 : x0;
    fillPoly(ctx, C.poly([[inner, 0, 0], [inner, 0, 0.1], [inner, deck, 0.1], [inner, deck, 0]]), "#98a0aa");
  }
  // next lanes (dimmed)
  for (const side of [-1, 1]) {
    const o = side * (2 * half + 2 * gutter + cap);
    fillPoly(ctx, C.poly([[o - half, 0, 0], [o + half, 0, 0], [o + half, deck, 0], [o - half, deck, 0]]), "#b9a47c");
  }

  // lane boards (wood)
  for (let b = 1; b <= NB; b++) {
    const x0 = boardX(b) - LANE.bw / 2, x1 = x0 + LANE.bw;
    const j = ((b * 37) % 7) / 7;
    const col = `rgb(${232 - j * 14},${210 - j * 14},${163 - j * 12})`;
    fillPoly(ctx, C.poly([[x0, 0, 0], [x1, 0, 0], [x1, 60, 0], [x0, 60, 0]]), col);
    fillPoly(ctx, C.poly([[x0, 60, 0], [x1, 60, 0], [x1, deck, 0], [x0, deck, 0]]), `rgb(${214 - j * 10},${190 - j * 10},${146 - j * 10})`);
    fillPoly(ctx, C.poly([[x0, -15, 0], [x1, -15, 0], [x1, 0, 0], [x0, 0, 0]]), `rgb(${238 - j * 8},${222 - j * 8},${184 - j * 8})`);
  }
  // board seams
  ctx.strokeStyle = "rgba(120,90,50,.18)"; ctx.lineWidth = 0.6;
  for (let b = 1; b < NB; b++) {
    const x = boardX(b) + LANE.bw / 2;
    const a = C.poly([[x, 0, 0.001], [x + 0.001, 0, 0.001], [x + 0.001, deck, 0.001], [x, deck, 0.001]]);
    if (a) { ctx.beginPath(); ctx.moveTo(a[0][0], a[0][1]); ctx.lineTo(a[3][0], a[3][1]); ctx.stroke(); }
  }
  // foul line
  fillPoly(ctx, C.poly([[xL - gutter, -0.03, 0.002], [xR + gutter, -0.03, 0.002], [xR + gutter, 0.03, 0.002], [xL - gutter, 0.03, 0.002]]), "#1a1a1a");
  // dots at 7 ft and approach dots
  const dot = (b, y, r, col) => {
    const pts = [];
    for (let k = 0; k < 10; k++) { const a = (k / 10) * Math.PI * 2; pts.push([boardX(b) + Math.cos(a) * r, y + Math.sin(a) * r * 1.4, 0.003]); }
    fillPoly(ctx, C.poly(pts), col);
  };
  for (const b of [3, 5, 8, 11, 14, 26, 29, 32, 35, 37]) dot(b, 7, 0.045, "#3b2a1a");
  for (const b of [3, 5, 8, 11, 14, 20, 26, 29, 32, 35, 37]) { dot(b, -2, 0.05, "#3b2a1a"); dot(b, -12, 0.05, "#3b2a1a"); }
  // arrows (V shape, centre farthest)
  for (const b of [5, 10, 15, 20, 25, 30, 35]) {
    const y = 16 - 0.25 * Math.abs(20 - b);
    const x = boardX(b);
    fillPoly(ctx, C.poly([[x, y + 0.55, 0.003], [x - 0.05, y, 0.003], [x + 0.05, y, 0.003]]), "#2b1d12");
  }
  // range finders
  for (const b of [10, 30]) {
    const x = boardX(b);
    fillPoly(ctx, C.poly([[x - 0.012, 34, 0.003], [x + 0.012, 34, 0.003], [x + 0.012, 40, 0.003], [x - 0.012, 40, 0.003]]), "rgba(43,29,18,.85)");
  }

  // distance marks and pattern length on cappings
  {
    ctx.font = "600 12px system-ui"; ctx.fillStyle = "#f4f7fb";
    // the labels sit on the wood and the oil: a dark outline keeps them readable on either
    ctx.lineJoin = "round"; ctx.lineWidth = 3.5; ctx.strokeStyle = "rgba(8,12,18,.9)";
    const label = (t, x, y) => { ctx.strokeText(t, x, y); ctx.fillText(t, x, y); };
    let lastY = Infinity, lastX = Infinity;                               // far marks crowd together near the pins: skip a label that would touch the last one
    for (let ft = 10; ft <= 60; ft += 10) {
      const q = C.pt([xL - gutter - cap - 0.25, ft, 0.12]);
      const a = C.poly([[xL - gutter - cap, ft - 0.04, 0.101], [xL - gutter, ft - 0.04, 0.101], [xL - gutter, ft + 0.04, 0.101], [xL - gutter - cap, ft + 0.04, 0.101]]);
      fillPoly(ctx, a, "#5d6672");
      if (q && Math.hypot(q[0] - lastX, q[1] - lastY) >= 14) { ctx.textAlign = "right"; label(`${ft} ft`, q[0], q[1] + 4); lastX = q[0]; lastY = q[1]; }
    }
    for (const [x0, x1] of [[xL - gutter - cap, xL - gutter], [xR + gutter, xR + gutter + cap]]) {
      fillPoly(ctx, C.poly([[x0, p.distance - 0.12, 0.102], [x1, p.distance - 0.12, 0.102], [x1, p.distance + 0.12, 0.102], [x0, p.distance + 0.12, 0.102]]), "#ff4d5e");
    }
    const q = C.pt([xR + gutter + cap + 0.2, p.distance, 0.12]);
    if (q) { ctx.textAlign = "left"; ctx.fillStyle = "#ff9aa3"; label(`パターン長 ${p.distance} ft`, q[0], q[1] + 4); }
    ctx.textAlign = "left";
  }

  // pins (behind the oil)
  {
    const spots = [[0, 0], [-0.5, 1], [0.5, 1], [-1, 2], [0, 2], [1, 2], [-1.5, 3], [-0.5, 3], [0.5, 3], [1.5, 3]];
    const list = spots.map(([x, row]) => [x, 60 + row * 0.866]);
    list.sort((a, b) => C.cam([b[0], b[1], 0])[2] - C.cam([a[0], a[1], 0])[2]);
    for (const [x, y] of list) drawPin(ctx, C, x, y);
  }

  // oil: one continuous surface (height and colour ∝ amount), drawn opaque off-screen, laid on the lane at 80 %
  const L = LEVELS, lowZ = 0.004, bufTop = 0.054, zTop = bufTop + 5 * 0.1;
  const off = laneOffscreen(c), o = off.getContext("2d"), dpr = c.width / w;
  o.setTransform(1, 0, 0, 1, 0, 0); o.clearRect(0, 0, off.width, off.height);
  o.setTransform(dpr, 0, 0, dpr, 0, 0);
  const shade = (col, m) => `rgb(${col.map((v) => Math.min(255, Math.round(v * m))).join(",")})`;
  drawBufferSlab(o, C, L.bufferColor, lowZ, bufTop, Math.min(p.distance, NF), shade);
  drawOilSurface(o, C, L, bufTop, zTop, shade, grid);
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 0.8; ctx.drawImage(off, 0, 0); ctx.restore();
  for (const f of overlays) f(ctx, C);
}

let raf = 0;
const redraw = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; drawLaneView(); }); };

// ---------- page ----------
const listeners = [];
let currentKey = null;
function patternStats(p, g) {
  const ml = p.loads.reduce((a, l) => a + l.loads * l.ul * (l.b1 - l.b0 + 1), 0) / 1000;
  let sc = 0, so = 0;
  const D = Math.min(NF, Math.ceil(p.distance));
  for (let f = 0; f < D; f++) { for (const b of CENTER) sc += g[b - 1][f]; for (const b of [...OUT_L, ...OUT_R]) so += g[b - 1][f] / 2; }
  return { ml, ratio: so > 0 ? sc / so : Infinity };
}
function evaluate(left) {
  const g = state.grid;
  const pat = { name: state.pattern.name, stepFt: 1, lengthFt: state.pattern.distance,
    grid: Array.from({ length: NF }, (_, f) => Array.from({ length: NB }, (_, k) => g[NB - 1 - k][f] * UL_PER_UNIT / 1000)) };
  return window.OilPatternDifficulty.evaluateDifficulty(pat, { handedness: left ? "left" : "right" });
}
function setPattern(p, key = null) {
  if (!/^PDF/.test(p.source || "")) $("pdfReview").hidden = true;
  state.pattern = p; state.grid = oilGrid(p); currentKey = key;
  const st = patternStats(p, state.grid), ev = evaluate(false);
  $("title").textContent = p.name;
  const chip = (v, l) => `<span class="stat"><b>${v}</b><small>${l}</small></span>`;
  // no oil (an empty load table): no length, ratio or difficulty to show — a dry lane has none of them
  const dry = !(st.ml > 0);
  $("pStats").innerHTML = dry ? chip("–", "長さ<br>オイルなし") + chip("–", "レシオ<br>センター ÷ 外側") + chip("–", "難しさ<br>ロード表を入れると出ます")
    : chip(`${p.distance} ft`, `長さ<br>${fmt(st.ml, 1)} mL`) + chip(ratioText(st.ratio), "レシオ<br>センター ÷ 外側")
    + chip(`${fmt(ev.score, 0)}`, `難しさ<br>${esc(ev.category.label.replace(/（(.+)）$/, "・$1"))}`);
  $("pMeta").textContent = `${p.machine === "brunswick" ? "Brunswick" : "Kegel"} のマシン`;
  $("pDel").hidden = !(key && key.startsWith("sv:"));
  const L = LEVELS;
  if ($("legend")) $("legend").innerHTML = `<span><span class="sw" style="background:rgb(${L.bufferColor})"></span>ブラシで薄く伸びたオイル（3 units 未満）</span>`
    + L.colors.map((c, i) => `<span><span class="sw" style="background:rgb(${c})"></span>${L.th[i]}${L.th[i + 1] ? `–${L.th[i + 1]}` : " 以上"} units</span>`).join("");
  drawLaneView(); renderZones(); renderLength(); renderLoads();
  markGallery();
  try { if (key) localStorage.setItem("lab.pattern.key", key); } catch (e) { /* private mode */ }
  for (const f of listeners) { try { f(p); } catch (e) { console.error(e); } }
}
const LIB = (window.KEGEL_PATTERNS || []).slice();
LIB.push({ name: BRUNSWICK_SAMPLE.name, distance: BRUNSWICK_SAMPLE.distance, brunswick: BRUNSWICK_SAMPLE });
const libPattern = (e) => { if (!e.brunswick) return fromLibrary(e); const q = parseBrunswick(e.brunswick.text, e.brunswick.name); q.source = e.brunswick.source; q.url = e.brunswick.url; return q; };

// ---------- pattern gallery ----------
const GROUPS = [["all", "すべて"], ["saved", "保存した"], ["PBA", "PBA"], ["PWBA", "PWBA"], ["USBC", "USBC"], ["USOPEN", "U.S. Open"], ["JG", "Junior Gold"], ["JPBA", "JPBA"], ["other", "その他"]];
const LENS = [["all", "すべての長さ", 0, 99], ["short", "短い（〜37 ft）", 0, 37.99], ["mid", "中間（38〜42 ft）", 38, 42.99], ["long", "長い（43 ft〜）", 43, 99]];
const SORTS = [["name", "名前順"], ["len", "短い順"], ["lenD", "長い順"], ["ml", "オイルの多い順"], ["ratio", "レシオの高い順"]];
function groupOf(e) {
  const n = e.name, id = e.id || "";
  if (id.startsWith("jpba:") || /JPBA/.test(n)) return "JPBA";
  if (/PWBA/.test(n)) return "PWBA";
  if (/U\.S\. Open/i.test(n)) return "USOPEN";
  if (/Junior Gold/i.test(n)) return "JG";
  if (/USBC/.test(n)) return "USBC";
  if (id.startsWith("pba") || /PBA|CHAMELEON|CHEETAH|SCORPION|SHARK|VIPER/i.test(n)) return "PBA";
  return "other";
}
const JPBA_EVENT = [[/^(AllJapanMen|AllJapanM|AJM)$/i, "全日本選手権 男子"], [/^(AllJapanWomen|AllJapanW|AJW)$/i, "全日本選手権 女子"], [/^the ?open$/i, "ジャパンオープン"],
  [/^W_?RankingTournament$|^WomenRanking/i, "女子ランキング"], [/^glico$/i, "グリコ"], [/^chiba$/i, "千葉"], [/^tokai$/i, "東海"]];
function libName(e) {
  const m = /tournament(\d{4})\/(?:\d+_?)?([A-Za-z_]+?)(?:_\d{4})?\//.exec(e.url || "");
  if (!m || !(e.id || "").startsWith("jpba:")) return e.name;
  const raw = m[2].replace(/_+$/, ""), ev = (JPBA_EVENT.find(([re]) => re.test(raw)) || [null, raw.replace(/_/g, " ")])[1];
  return /^大会パターン/.test(e.name) ? `JPBA ${m[1]} ${ev}` : `${e.name}（${m[1]} ${ev}）`;
}
const gal = { q: "", grp: "all", len: "all", sort: "name" };
try { Object.assign(gal, JSON.parse(localStorage.getItem("lab.gallery") || "{}"), { q: "" }); } catch (e) { /* ignore */ }
const entryCache = new Map();
function entries() {
  const lib = LIB.map((e, i) => ({ key: `lib:${i}`, name: libName(e), group: groupOf(e), distance: e.distance, make: () => libPattern(e) }));
  const sv = store.items.map((x) => ({ key: `sv:${x.name}`, name: x.name, group: "saved", distance: x.distance, make: () => savedPattern(x), saved: x.saved }));
  return [...sv, ...lib];
}
function entryInfo(en) {
  const ck = en.key + "|" + (en.saved || "");
  let c = entryCache.get(ck);
  if (!c) { const p = en.make(), g = oilGrid(p); c = { p, g, ...patternStats(p, g) }; entryCache.set(ck, c); }
  return c;
}
function drawThumb(cv, g, dist) {
  const dpr = Math.min(2, window.devicePixelRatio || 1), W = cv.clientWidth || 200, H = cv.clientHeight || 40;
  cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
  const ctx = cv.getContext("2d"); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = "#b9a47c"; ctx.fillRect(0, 0, W, H);
  const cw = W / NF, ch = H / NB;
  for (let k = 0; k < NB; k++) for (let f = 0; f < NF; f++) {
    const u = g[k][f]; if (u < 0.2) continue;
    ctx.fillStyle = unitColor(u); ctx.fillRect(f * cw, k * ch, cw + 0.4, ch + 0.4);
  }
  ctx.fillStyle = "#ff4d5e"; ctx.fillRect(Math.min(W - 1.5, dist / NF * W), 0, 1.5, H);
  ctx.fillStyle = "rgba(0,0,0,.35)"; for (const b of [5, 10, 15, 20, 25, 30, 35]) ctx.fillRect(15 / NF * W - 1, (b - 0.5) * ch - 0.5, 2, 1);
}
let thumbObs = null;
function renderGallery() {
  const q = gal.q.trim().toLowerCase(), [, , lo, hi] = LENS.find((x) => x[0] === gal.len) || LENS[0];
  const all = entries();
  let list = all.filter((en) => (gal.grp === "all" || en.group === gal.grp) && en.distance >= lo && en.distance <= hi && (!q || en.name.toLowerCase().includes(q)));
  const by = { name: (a, b) => a.name.localeCompare(b.name, "ja"), len: (a, b) => a.distance - b.distance || a.name.localeCompare(b.name, "ja"), lenD: (a, b) => b.distance - a.distance,
    ml: (a, b) => entryInfo(b).ml - entryInfo(a).ml, ratio: (a, b) => Math.min(99, entryInfo(b).ratio) - Math.min(99, entryInfo(a).ratio) };
  list.sort(by[gal.sort] || by.name);
  if (gal.sort === "name") list.sort((a, b) => (a.group === "saved" ? 0 : 1) - (b.group === "saved" ? 0 : 1));
  const counts = Object.fromEntries(GROUPS.map(([k]) => [k, k === "all" ? all.length : all.filter((e) => e.group === k).length]));
  $("grpChips").innerHTML = GROUPS.filter(([k]) => counts[k]).map(([k, l]) => `<button type="button" class="chip" data-grp="${k}" aria-pressed="${gal.grp === k}">${l}<small>${counts[k]}</small></button>`).join("");
  $("lenChips").innerHTML = LENS.map(([k, l]) => `<button type="button" class="chip" data-len="${k}" aria-pressed="${gal.len === k}">${l}</button>`).join("");
  $("count").textContent = `${list.length} 件`;
  const grpLabel = Object.fromEntries(GROUPS);
  $("gallery").innerHTML = list.length ? list.map((en) => `<button type="button" class="pcard" data-key="${esc(en.key)}" aria-pressed="${en.key === currentKey}">
      <canvas class="thumb" aria-hidden="true"></canvas>
      <span class="pc-name">${esc(en.name)}</span>
      <span class="pc-meta"><b>${en.distance} ft</b><span data-m="${esc(en.key)}"></span><i>${grpLabel[en.group] || ""}</i></span></button>`).join("")
    : `<p class="empty">条件に合うパターンがありません。絞り込みを外してください。</p>`;
  if (thumbObs) thumbObs.disconnect();
  thumbObs = new IntersectionObserver((items) => {
    for (const it of items) {
      if (!it.isIntersecting) continue;
      const card = it.target, en = list.find((x) => x.key === card.dataset.key); if (!en) continue;
      const info = entryInfo(en);
      drawThumb(card.querySelector("canvas"), info.g, info.p.distance);
      card.querySelector("[data-m]").textContent = `${fmt(info.ml, 1)} mL・${ratioText(info.ratio)}`;
      thumbObs.unobserve(card);
    }
  }, { root: null, rootMargin: "200px" });
  $("gallery").querySelectorAll(".pcard").forEach((c) => thumbObs.observe(c));
  try { localStorage.setItem("lab.gallery", JSON.stringify({ grp: gal.grp, len: gal.len, sort: gal.sort })); } catch (e) { /* ignore */ }
}
function markGallery() { $("gallery").querySelectorAll(".pcard").forEach((c) => c.setAttribute("aria-pressed", String(c.dataset.key === currentKey))); }
function selectKey(key) {
  const en = entries().find((x) => x.key === key); if (!en) return false;
  setPattern(entryInfo(en).p, key); return true;
}
$("search").addEventListener("input", () => { gal.q = $("search").value; renderGallery(); });
$("sortBy").innerHTML = SORTS.map(([k, l]) => `<option value="${k}">${l}</option>`).join("");
$("sortBy").value = gal.sort;
$("sortBy").addEventListener("change", () => { gal.sort = $("sortBy").value; renderGallery(); });
$("grpChips").addEventListener("click", (e) => { const b = e.target.closest("[data-grp]"); if (b) { gal.grp = b.dataset.grp; renderGallery(); } });
$("lenChips").addEventListener("click", (e) => { const b = e.target.closest("[data-len]"); if (b) { gal.len = b.dataset.len; renderGallery(); } });
$("gallery").addEventListener("click", (e) => { const b = e.target.closest(".pcard"); if (b) selectKey(b.dataset.key); });

// ---------- mode tabs ----------
function setMode(m) {
  document.querySelectorAll("#wsLane [data-mode]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.mode === m)));
  for (const k of ["template", "manual", "import"]) $(`pane-${k}`).hidden = k !== m;
  if (m === "manual") applyEditor();
  if (m === "template" && currentKey) selectKey(currentKey);
}
document.querySelectorAll("#wsLane [data-mode]").forEach((b) => b.addEventListener("click", () => setMode(b.dataset.mode)));
// ---------- manual input ----------
const editor = { rows: [] };
const DIR_OPTS = (d) => `<option value="F"${d === "F" ? " selected" : ""}>フォワード</option><option value="R"${d === "R" ? " selected" : ""}>リバース</option>`;
function renderEditor() {
  const cols = [["b0", "開始板", 3], ["b1", "終了板", 3], ["loads", "ロード", 3], ["ul", "µL", 4], ["d0", "開始 ft", 5], ["d1", "終了 ft", 5]];
  $("editor").innerHTML = `<tr><th>方向</th>${cols.map((c) => `<th>${c[1]}</th>`).join("")}<th></th></tr>`
    + editor.rows.map((r, i) => `<tr data-i="${i}"><td><select data-k="dir">${DIR_OPTS(r.dir)}</select></td>`
      + cols.map(([k, , w]) => `<td><input data-k="${k}" value="${r[k] ?? ""}" size="${w}"></td>`).join("")
      + `<td><button class="del" data-del="${i}" title="削除" aria-label="${i + 1} 行目を削除">×</button></td></tr>`).join("")
    + (editor.rows.length ? "" : `<tr><td colspan="${cols.length + 2}" class="empty">まだ行がありません。「行を追加」で 1 行ずつ入れるか、ライブラリで近いパターンを開いて「手入力で編集」から直します。</td></tr>`);
}
function loadEditor(p) {
  $("mName").value = p.name; $("mDist").value = p.distance;
  $("mRbd").value = p.reverseBrushDrop && p.reverseBrushDrop !== p.distance ? p.reverseBrushDrop : "";
  $("mMachine").value = p.machine === "brunswick" ? "brunswick" : "kegel";
  editor.rows = p.loads.map((l) => ({ dir: l.dir, b0: boardLabel(l.b0), b1: boardLabel(l.b1), loads: l.loads, ul: +(+l.ul).toFixed(3), d0: +(+l.d0).toFixed(2), d1: +(+l.d1).toFixed(2) }));
  renderEditor();
}
function applyEditor() {
  $("mErr").textContent = "";
  const errs = [], loads = [];
  editor.rows.forEach((r, i) => {
    const b0 = parseBoard(r.b0), b1 = parseBoard(r.b1), n = num(r.loads), ul = num(r.ul), d0 = num(r.d0), d1 = num(r.d1);
    if ([r.b0, r.b1, r.loads, r.ul, r.d0, r.d1].every((v) => v === "" || v == null)) return;
    if (!b0 || !b1 || !(n >= 0) || !(ul >= 0) || !Number.isFinite(d0) || !Number.isFinite(d1)) { errs.push(`${i + 1} 行目`); return; }
    loads.push({ dir: r.dir, b0: Math.min(b0, b1), b1: Math.max(b0, b1), loads: n, ul, d0: Math.min(d0, d1), d1: Math.max(d0, d1), speed: null });
  });
  // distances outside the lane are cut to it (0–60 ft) and said, so a typo never draws a pattern that cannot exist
  let cut = false;
  for (const l of loads) { const a = clampTo(l.d0, 0, NF), b = clampTo(l.d1, 0, NF); if (a !== l.d0 || b !== l.d1) cut = true; l.d0 = a; l.d1 = b; }
  const msgs = [];
  if (errs.length) msgs.push(`読み取れず無視した行：${errs.join("、")}`);
  if (cut) msgs.push("0〜60 ft の外の距離はレーンの範囲に収めました");
  const dIn = Number($("mDist").value), rIn = Number($("mRbd").value);
  if ($("mDist").value !== "" && !(dIn >= 1 && dIn <= NF)) msgs.push("パターン長は 1〜60 ft で入れてください（ロード表から決めています）");
  if ($("mRbd").value !== "" && !(rIn > 0 && rIn <= NF)) msgs.push("リバースブラシドロップは 1〜60 ft で入れてください（パターン長にしています）");
  $("mErr").textContent = msgs.join("。");
  const dist = dIn >= 1 && dIn <= NF ? dIn : Math.ceil(Math.max(1, ...loads.map((l) => l.d1)));
  const rbd = rIn > 0 && rIn <= NF ? rIn : dist;
  setPattern({ name: $("mName").value || "自作パターン", source: "手入力", url: "", distance: Math.min(dist, NF), reverseBrushDrop: Math.min(rbd, dist), machine: $("mMachine").value, loads });
}
let editTimer = 0;
const applySoon = () => { clearTimeout(editTimer); editTimer = setTimeout(applyEditor, 250); };
$("editor").addEventListener("input", (e) => {
  const tr = e.target.closest("tr[data-i]"); if (!tr) return;
  editor.rows[Number(tr.dataset.i)][e.target.dataset.k] = e.target.value; applySoon();
});
$("editor").addEventListener("click", (e) => {
  const i = e.target.dataset.del; if (i === undefined) return;
  editor.rows.splice(Number(i), 1); renderEditor(); applyEditor();
});
$("mAdd").addEventListener("click", () => {
  const last = editor.rows[editor.rows.length - 1];
  editor.rows.push(last ? { ...last, d0: last.d1, d1: "" } : { dir: "F", b0: "2L", b1: "2R", loads: 1, ul: 50, d0: 0, d1: "" });
  renderEditor();
});
$("mClear").addEventListener("click", () => { editor.rows = []; renderEditor(); applyEditor(); });
["mName", "mDist", "mRbd", "mMachine"].forEach((id) => $(id).addEventListener("input", applySoon));
$("pEdit").addEventListener("click", () => { if (state.pattern) { loadEditor(state.pattern); setMode("manual"); } });

// ---------- import ----------
let imported = null;
function showImport(ok, text) { $("iMsg").className = ok ? "ok" : "err"; $("iMsg").textContent = text; }
function doImport(text, fileName) {
  imported = null; $("iEdit").disabled = true;
  try {
    const r = importPattern(text, { distance: Number($("iDist").value) || null, machine: $("iMachine").value, name: fileName });
    imported = r.pattern;
    setPattern(r.pattern);
    $("iEdit").disabled = false;
    showImport(true, `読み込みました：${r.kind}、${r.pattern.loads.length} ロード、パターン長 ${r.pattern.distance} ft。${r.note}`);
  } catch (err) { showImport(false, `読み込めませんでした：${err.message}`); }
}
$("iLoad").addEventListener("click", () => { const t = $("paste").value.trim(); if (t) doImport(t, ""); });
$("iEdit").addEventListener("click", () => { if (imported) { loadEditor(imported); setMode("manual"); } });
const readFile = (f) => {
  if (!f) return;
  const base = f.name.replace(/\.[^.]+$/, "");
  if (/\.pdf$/i.test(f.name) || f.type === "application/pdf") return f.arrayBuffer().then((b) => importPdf(b, base));
  return f.text().then((t) => { $("paste").value = t; doImport(t, base); });
};
const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
let pdfBusy = false;
async function importPdf(buf, name) {
  if (pdfBusy) return;
  pdfBusy = true; imported = null; $("iEdit").disabled = true; $("pdfReview").hidden = true;
  showImport(true, "PDF を読み込んでいます…");
  try {
    const r = await PdfImport.readPdf(buf, name, (m) => showImport(true, m));
    const sum = [];
    let p;
    if (r.kind === "brunswick") {
      p = parseBrunswick(r.text, r.name);
      p.source = `PDF（Brunswick のゾーン表、${r.method === "ocr" ? "文字認識" : "テキスト"}）`;
      const calc = p.loads.reduce((a, l) => a + l.loads * l.ul * (l.b1 - l.b0 + 1), 0) / 1000;
      sum.push(`ゾーン ${r.text.split("\n").length} 個、合計 ${calc.toFixed(2)} mL` + (r.totalMl != null ? `（シート ${r.totalMl} mL：${Math.abs(calc - r.totalMl) <= 0.02 + 0.002 * r.totalMl ? "一致" : "不一致"}）` : ""));
      $("review").innerHTML = "";
    } else {
      const D = Math.min(NF, r.distance || 40);
      p = { name: r.name, source: `PDF（Kegel のロード表、${r.method === "ocr" ? "文字認識" : "テキスト"}）`, url: "", distance: D, reverseBrushDrop: Math.min(D, r.drop || D), machine: "kegel", loads: r.loads, screens: r.screens };
      const chk = (t, label) => t.sheet == null ? `${label} ${t.calc.toFixed(3)} mL（シートに記載なし）` : `${label} ${t.calc.toFixed(3)} mL／シート ${t.sheet} mL：${Math.abs(t.calc - t.sheet) < 0.006 ? "一致" : "不一致"}`;
      sum.push(chk(r.totals.F, "前進"), chk(r.totals.R, "後退"));
      const bad = r.rows.filter((x) => x.issues.length);
      sum.push(bad.length ? `確認が必要な行：${bad.length} 行（黄色）` : "全行が検算と一致");
      $("review").innerHTML = `<tr><th>方向</th><th>#</th><th>板</th><th>ロード</th><th>µL</th><th>速度</th><th>開始–終了 ft</th><th>確認</th></tr>`
        + r.rows.map((x) => `<tr class="${x.issues.length ? "warn" : ""}"><td>${x.dir === "F" ? "前進" : "後退"}</td><td>${x.idx}</td><td>${x.b0 ? `${boardLabel(x.b0)}–${boardLabel(x.b1)}` : "?"}</td><td>${x.loads ?? "?"}</td><td>${x.ul ?? "?"}</td><td>${x.speed ?? "?"}</td><td>${x.d1 != null ? `${fmt(x.d0, 2)}–${fmt(x.d1, 2)}` : x.loads === 0 ? "（塗布なし）" : "?"}</td><td>${x.issues.map(esc).join("<br>") || "✓"}${x.note ? `<br>${esc(x.note)}` : ""}</td></tr>`).join("");
    }
    if (!p.loads.length) throw new Error("ロードを読み取れませんでした");
    imported = p; setPattern(p); $("iEdit").disabled = false;
    $("pdfSum").textContent = sum.join("　");
    const c = await PdfImport.pagePreview(r.doc, r.page || 1, 900);
    $("pdfPrev").src = c.toDataURL("image/png");
    $("pdfReview").hidden = false;
    showImport(true, `読み込みました：${p.name}（${p.loads.length} ロード、パターン長 ${p.distance} ft）。右の「PDF の読み取り結果」でシート画像と見比べられます。`);
  } catch (err) { showImport(false, `PDF を読み込めませんでした：${err.message}`); }
  pdfBusy = false;
}

// ---------- save / export ----------
function editorPattern() { applyEditor(); return state.pattern; }
function patternCsv(p) {
  const q = (v) => (/[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
  return ["name,pattern_length,reverse_brush_drop,direction,start,stop,loads,ul,start_ft,end_ft"].concat(
    p.loads.map((l) => [q(p.name), p.distance, p.reverseBrushDrop ?? p.distance, l.dir, boardLabel(l.b0), boardLabel(l.b1), l.loads, +(+l.ul).toFixed(3), +(+l.d0).toFixed(3), +(+l.d1).toFixed(3)].join(","))).join("\n") + "\n";
}
const store = {
  kind: "local", db: null, base: null, items: [],
  key: "oilpattern3d.saved.v1",
  async init() {
    if (window.LabSync && window.LabSync.on) {   // service mode: the shop's saved patterns, on the server (js/service.js)
      this.kind = "service";
      const sync = () => { this.items = window.LabSync.patterns.list().sort((a, b) => String(b.saved).localeCompare(String(a.saved))); this.render(); };
      window.LabSync.patterns.onChange(sync); sync();
      return;
    }
    this.items = this.readLocal(); this.render();
    if (!window.claude || !window.claude.use) return;
    try {
      const [db, user] = await Promise.all([window.claude.use("db"), window.claude.use("user")]);
      const id = db && user && (await user.id());
      if (!id) return;
      this.db = db; this.base = `data/users/${id}`; this.kind = "db";   // a person's private collection: one document per pattern
      await this.reload();
    } catch (e) { this.kind = "local"; this.items = this.readLocal(); this.render(); }
  },
  readLocal() { try { return JSON.parse(localStorage.getItem(this.key) || "[]"); } catch (e) { return []; } },
  writeLocal() { try { localStorage.setItem(this.key, JSON.stringify(this.items)); return true; } catch (e) { return false; } },
  docId: (name) => encodeURIComponent(name).replace(/[%.]/g, "_").slice(0, 120) || "pattern",
  /** Record id on the service: the name, kept to the characters ids may have. */
  serviceId(name) {
    const bytes = new TextEncoder().encode(String(name));
    let h = 0x811c9dc5; for (const b of bytes) h = Math.imul(h ^ b, 0x01000193) >>> 0;   // FNV-1a, so long names that share a beginning differ
    return `p_${Array.from(bytes.slice(0, 28), (b) => b.toString(16).padStart(2, "0")).join("")}_${h.toString(16)}`;
  },
  async reload() {
    if (this.kind !== "db") return;
    const snap = await Promise.race([this.db.collection(this.base).get(),
      new Promise((_, no) => setTimeout(() => no(new Error("保存したパターンの読み込みが時間切れです")), 10000))]);
    this.items = snap.docs.map((d) => d.data()).sort((a, b) => String(b.saved).localeCompare(String(a.saved)));
    this.render();
  },
  async save(p) {
    const rec = { name: p.name, distance: p.distance, reverseBrushDrop: p.reverseBrushDrop ?? p.distance, machine: p.machine || "kegel",
      loads: p.loads.map((l) => ({ dir: l.dir, b0: l.b0, b1: l.b1, loads: l.loads, ul: l.ul, d0: l.d0, d1: l.d1 })), saved: new Date().toISOString() };
    if (this.kind === "db") { await this.db.doc(`${this.base}/${this.docId(p.name)}`).set(rec); await this.reload(); return; }
    if (this.kind === "service") { window.LabSync.patterns.put({ id: this.serviceId(p.name), ...rec }); return; }
    this.items = [rec, ...this.items.filter((x) => x.name !== p.name)];
    if (!this.writeLocal()) throw new Error("このブラウザでは保存できません");
    this.render();
  },
  async remove(name) {
    if (this.kind === "db") { await this.db.doc(`${this.base}/${this.docId(name)}`).delete(); await this.reload(); return; }
    if (this.kind === "service") { const it = this.items.find((x) => x.name === name); if (it) window.LabSync.patterns.remove(it.id); return; }
    this.items = this.items.filter((x) => x.name !== name); this.writeLocal(); this.render();
  },
  render() {
    entryCache.clear();
    if (document.readyState !== "loading" && $("gallery")) renderGallery();
    $("saveWhere").textContent = this.kind === "db" ? "保存先：あなたのアカウント" : "保存先：この端末";
  }
};
const savedPattern = (x) => ({ ...x, source: "保存したパターン", url: "", loads: x.loads.map((l) => ({ ...l, speed: null })) });
const flash = (id, t, ok = true) => { $(id).textContent = t; $(id).className = ok ? "ok" : "err"; };
$("mSave").addEventListener("click", async () => {
  const p = editorPattern();
  if (!p.loads.length) return flash("mMsg", "ロードが 1 行もないため保存できません", false);
  try { const had = store.items.some((x) => x.name === p.name); await store.save(p); flash("mMsg", had ? `「${p.name}」を上書き保存しました` : `「${p.name}」を保存しました（ライブラリの「保存した」に表示されます）`); currentKey = `sv:${p.name}`; markGallery(); }
  catch (e) { flash("mMsg", `保存できませんでした：${e.message}`, false); }
});
$("mCopy").addEventListener("click", async () => {
  try { await navigator.clipboard.writeText(patternCsv(editorPattern())); flash("mMsg", "CSV をコピーしました。インポートタブに貼り付けると読み戻せます"); }
  catch (e) { flash("mMsg", "コピーできませんでした", false); }
});
$("mCsv").addEventListener("click", async () => {
  const p = editorPattern(), csv = patternCsv(p), filename = `${p.name.replace(/[\\/:*?"<>|]/g, "_") || "pattern"}.csv`;
  try {
    const dl = window.claude && window.claude.use ? await window.claude.use("downloads") : null;
    if (dl) { await dl.save({ filename, data: new Blob([csv], { type: "text/csv" }) }); flash("mMsg", `${filename} を書き出しました`); return; }
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" })); a.download = filename; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000); flash("mMsg", `${filename} を書き出しました`);
  } catch (e) { flash("mMsg", "書き出せませんでした。「CSV をコピー」をお使いください", false); }
});
$("pDel").addEventListener("click", async () => {
  if (!currentKey || !currentKey.startsWith("sv:")) return;
  const name = currentKey.slice(3), btn = $("pDel");
  if (btn.dataset.confirm !== name) { btn.dataset.confirm = name; btn.textContent = "もう一度押すと削除"; setTimeout(() => { delete btn.dataset.confirm; btn.textContent = "削除"; }, 4000); return; }
  delete btn.dataset.confirm; btn.textContent = "削除";
  try { await store.remove(name); currentKey = null; selectKey("lib:" + Math.max(0, LIB.findIndex((e) => /2024 PBA Shark/.test(e.name)))); } catch (e) { /* keep */ }
});
$("file").addEventListener("change", (e) => readFile(e.target.files[0]));
{
  const d = $("drop");
  d.addEventListener("dragover", (e) => { e.preventDefault(); d.classList.add("over"); });
  d.addEventListener("dragleave", () => d.classList.remove("over"));
  d.addEventListener("drop", (e) => { e.preventDefault(); d.classList.remove("over"); readFile(e.dataTransfer.files[0]); });
}
// touch: a sideways swipe turns the lane and an up-down swipe still scrolls the page (touch-action: pan-y);
// two fingers tilt (move together) and zoom (pinch). Mouse: drag turns and tilts, the wheel zooms. Double tap: back to the start view.
function laneControls(cv, getView, draw, reset) {
  const clampV = (v) => { v.yaw = Math.max(-1.3, Math.min(1.3, v.yaw)); v.pitch = Math.max(0.04, Math.min(1.54, v.pitch)); v.dist = Math.max(8, Math.min(120, v.dist)); };
  window.Gestures.attach(cv, {
    onStart: () => cv.classList.add("dragging"),
    onEnd: () => cv.classList.remove("dragging"),
    onDrag: (dx, dy, e) => { const v = getView(); v.yaw += dx * 0.005; if (e.pointerType !== "touch") v.pitch += dy * 0.004; clampV(v); draw(); },
    onTwoDrag: (dx, dy) => { const v = getView(); v.pitch += dy * 0.006; clampV(v); draw(); },
    onPinch: (k) => { const v = getView(); v.dist /= k; clampV(v); draw(); },
    onDoubleTap: () => { if (reset) { reset(); draw(); } }
  });
  window.Gestures.bar(cv, { touch: "左右になぞる：回転　2 本指：傾き・拡大", mouse: "ドラッグ：回転　ホイール：拡大",
    zoom: (k) => { const v = getView(); v.dist /= k; clampV(v); draw(); }, reset: reset ? () => { reset(); draw(); } : null });
}
document.querySelectorAll("#wsLane [data-lview]").forEach((b, i, all) => {
  if (!i) b.setAttribute("aria-pressed", "true");
  b.addEventListener("click", () => { all.forEach((x) => x.setAttribute("aria-pressed", String(x === b))); state.lane = { ...VIEWS[b.dataset.lview] }; drawLaneView(); });
});
if ($("laneView")) laneControls($("laneView"), () => state.lane, redraw, () => {
  const b = document.querySelector('#wsLane [data-lview][aria-pressed="true"]');
  state.lane = { ...VIEWS[b ? b.dataset.lview : "bowler"] };
});
let resizeTimer = 0;
window.addEventListener("resize", () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(() => { if (state.pattern) { drawLaneView(); renderLength(); } }, 120); });
store.init();
renderGallery();
{
  let key = null; try { key = localStorage.getItem("lab.pattern.key"); } catch (e) { /* ignore */ }
  if (!key || !selectKey(key)) selectKey("lib:" + Math.max(0, LIB.findIndex((e) => /2024 PBA Shark/.test(e.name))));
}
$("pToBall").addEventListener("click", () => window.LabShell && window.LabShell.go("ball"));
window.LaneApp = {
  state, NB, NF, LEVELS, VIEWS, UL_PER_UNIT, oilGrid, boardX, unitColor, drawThumb, evaluate, laneControls,
  drawLane: (cv, view, grid, overlays) => drawLaneView(cv, view, grid, overlays),
  redraw: () => { if (state.pattern) { drawLaneView(); renderLength(); } },
  onPattern: (f) => listeners.push(f),
  current: () => state.pattern, currentKey: () => currentKey,
  /** Oil volume (mL) and side-to-side ratio of the pattern open now. */
  stats: () => (state.pattern && state.grid ? patternStats(state.pattern, state.grid) : null)
};
})();
