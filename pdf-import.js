// Read an oil pattern sheet (PDF) into a load table.
// Text PDFs are read with pdf.js; sheets whose table is a picture are read with OCR (Tesseract.js).
// Every row is checked against the sheet's own arithmetic (crossed boards = loads × boards, T.OIL = crossed × µL,
// each row starts where the previous one ended) and the totals are compared with the sheet's header.
(function () {
  "use strict";
  const VENDOR = "vendor/";
  let pdfjsReady = null;
  function loadScript(src) {
    return new Promise((ok, ng) => { const s = document.createElement("script"); s.src = src; s.onload = ok; s.onerror = () => ng(new Error(`${src} を読み込めません`)); document.head.appendChild(s); });
  }
  function pdfjs() {
    if (!pdfjsReady) pdfjsReady = (window.pdfjsLib ? Promise.resolve() : loadScript(VENDOR + "pdf.min.js")).then(() => {
      window.pdfjsLib.GlobalWorkerOptions.workerSrc = VENDOR + "pdf.worker.min.js";
      return window.pdfjsLib;
    });
    return pdfjsReady;
  }

  // ---------- text lines from pdf.js ----------
  // items → lines of tokens {s, x0, x1, y, h}, top to bottom, left to right
  async function pageLines(page) {
    const vp = page.getViewport({ scale: 1 });
    const tc = await page.getTextContent();
    const items = [];
    for (const it of tc.items) {
      const s = it.str.replace(/\s+/g, " ").trim();
      if (!s) continue;
      const [a, b, , d, e, f] = it.transform;
      const h = Math.hypot(b, d) || Math.abs(d) || 10;
      const [x, y] = vp.convertToViewportPoint(e, f);
      items.push({ s, x0: x, x1: x + it.width * vp.scale, y, h });
    }
    return groupLines(items);
  }
  function groupLines(items) {
    items.sort((p, q) => p.y - q.y || p.x0 - q.x0);
    const lines = [];
    for (const it of items) {
      const L = lines.find((l) => Math.abs(l.y - it.y) < Math.max(2, Math.min(l.h, it.h) * 0.45));
      if (L) { L.items.push(it); L.h = Math.max(L.h, it.h); } else lines.push({ y: it.y, h: it.h, items: [it] });
    }
    lines.sort((p, q) => p.y - q.y);
    for (const l of lines) {
      l.items.sort((p, q) => p.x0 - q.x0);
      // split items into whitespace tokens, keeping approximate x; glue pieces that touch (sheets that place each character separately)
      l.tokens = [];
      for (const it of l.items) {
        const parts = it.s.split(" "), w = (it.x1 - it.x0) / Math.max(1, it.s.length);
        let off = 0;
        parts.forEach((p, k) => {
          if (p) {
            const t = { s: p, x0: it.x0 + off * w, x1: it.x0 + (off + p.length) * w, h: it.h }, last = l.tokens[l.tokens.length - 1];
            if (k === 0 && last && t.x0 - last.x1 < l.h * 0.12 && last.x1 - last.x0 < l.h * 8) { last.s += p; last.x1 = t.x1; } else l.tokens.push(t);
          }
          off += p.length + 1;
        });
      }
      l.text = l.tokens.map((t) => t.s).join(" ");
    }
    return lines;
  }

  // ---------- OCR ----------
  let ocrWorker = null;
  async function ocr() {
    if (!ocrWorker) ocrWorker = (async () => {
      if (!window.Tesseract) await loadScript(VENDOR + "tesseract.min.js");
      const base = new URL(VENDOR, location.href).href;
      return window.Tesseract.createWorker("eng", 1, {
        workerPath: base + "worker.min.js", corePath: base, langPath: base.replace(/\/$/, ""),
        gzip: true, cacheMethod: "none", workerBlobURL: false
      });
    })();
    return ocrWorker;
  }
  // render a page large enough for OCR, greyscale and threshold it
  async function renderPage(page, targetWidth) {
    const vp0 = page.getViewport({ scale: 1 });
    const scale = Math.min(6, targetWidth / vp0.width);
    const vp = page.getViewport({ scale });
    const c = document.createElement("canvas");
    c.width = Math.round(vp.width); c.height = Math.round(vp.height);
    const g = c.getContext("2d", { willReadFrequently: true });
    g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
    await page.render({ canvasContext: g, viewport: vp }).promise;
    return c;
  }
  // render part of a page; rect in page units (viewport at scale 1)
  async function renderRegion(page, rect, scale) {
    const vp = page.getViewport({ scale, offsetX: -rect.x * scale, offsetY: -rect.y * scale });
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(rect.w * scale)); c.height = Math.max(1, Math.round(rect.h * scale));
    const g = c.getContext("2d", { willReadFrequently: true });
    g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
    await page.render({ canvasContext: g, viewport: vp }).promise;
    return c;
  }
  // greyscale (darkest channel weighted in, so text on coloured cells stays dark) and threshold; Otsu when no threshold is given
  function binarize(src, threshold) {
    const c = document.createElement("canvas"); c.width = src.width; c.height = src.height;
    const g = c.getContext("2d", { willReadFrequently: true }); g.drawImage(src, 0, 0);
    const im = g.getImageData(0, 0, c.width, c.height), d = im.data, n = d.length / 4;
    const v = new Uint8Array(n), hist = new Float64Array(256);
    for (let i = 0, j = 0; j < n; i += 4, j++) {
      v[j] = Math.round(Math.min(d[i], d[i + 1], d[i + 2]) * 0.6 + (0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]) * 0.4);
      hist[v[j]]++;
    }
    let t = threshold;
    if (t == null) {
      let sum = 0; for (let k = 0; k < 256; k++) sum += k * hist[k];
      let wB = 0, sumB = 0, best = -1; t = 128;
      for (let k = 0; k < 256; k++) {
        wB += hist[k]; if (!wB) continue; const wF = n - wB; if (!wF) break;
        sumB += k * hist[k]; const mB = sumB / wB, mF = (sum - sumB) / wF, between = wB * wF * (mB - mF) ** 2;
        if (between > best) { best = between; t = k; }
      }
      t = Math.min(200, Math.max(90, t + 10));
    }
    for (let i = 0, j = 0; j < n; i += 4, j++) { const o = v[j] < t ? 0 : 255; d[i] = d[i + 1] = d[i + 2] = o; d[i + 3] = 255; }
    g.putImageData(im, 0, 0);
    return c;
  }
  // OCR → lines of tokens with positions (same shape as pageLines)
  async function ocrLines(canvas, params) {
    const w = await ocr();
    await w.setParameters(params);
    const { data } = await w.recognize(canvas);
    const items = [];
    for (const wd of data.words || []) {
      const s = wd.text.trim(); if (!s) continue;
      items.push({ s, x0: wd.bbox.x0, x1: wd.bbox.x1, y: (wd.bbox.y0 + wd.bbox.y1) / 2, h: wd.bbox.y1 - wd.bbox.y0, conf: wd.confidence });
    }
    return groupLines(items);
  }


  // ---------- header fields (pattern length, drop brush, oil per board, totals) ----------
  function headerFields(text) {
    const t = text.replace(/[Qq0](?=il\b)/g, "O");
    const f = (re) => { const m = t.match(re); return m ? Number(m[1].replace(/,/g, "")) : null; };
    return {
      distance: f(/(?:Oil Pattern Distance|^\s*DISTANCE)\s*:?\s*(\d{2})(?:\.\d)?\b/im),
      drop: f(/(?:Reverse Brush Drop|DROP BRUSH)\s*:?\s*(\d{1,2})\b/i),
      opb: f(/(?:Oil Per Board|PUMP)\s*:?\s*(\d{2,3})\s*[uµμ]/i),
      fwdMl: f(/(?:Forward Oil Total|\bFORWARD)\s*:?\s*(\d{1,2}(?:\.\d+)?)\s*mL/i),
      revMl: f(/(?:Reverse Oil Total|\bREVERSE)\s*:?\s*(\d{1,2}(?:\.\d+)?)\s*mL/i),
      totalMl: f(/(?:Volume Oil Total|\bVOLUME)\s*:?\s*(\d{1,3}(?:\.\d+)?)\s*mL/i)
    };
  }

  // ---------- Kegel load tables ----------
  const HEADS = { START: "start", STOP: "stop", LOADS: "loads", LOAD: "loads", MICS: "mics", MIC: "mics", SPEED: "speed", BUFF: "buff", BUFFER: "buff",
    TANK: "tank", CROSSED: "crossed", END: "end", FEET: "feet", "T.OIL": "toil", TOIL: "toil", DISTANCE: "distance", "#": "idx" };
  function lev(a, b) {
    const m = a.length, n = b.length, d = Array.from({ length: m + 1 }, (_, i) => [i, ...new Array(n).fill(0)]);
    for (let j = 1; j <= n; j++) d[0][j] = j;
    for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    return d[m][n];
  }
  function headName(s) {
    const u = s.toUpperCase().replace(/[^A-Z.#]/g, "");
    if (!u) return null;
    if (HEADS[u]) return HEADS[u];
    if (u.length >= 4) for (const k of Object.keys(HEADS)) if (k.length >= 4 && lev(u, k) <= 1) return HEADS[k];
    return null;
  }
  const isHeader = (l) => { const n = l.tokens.map((t) => headName(t.s)).filter((x) => x && x !== "idx"); return n.length >= 4 && (n.includes("start") || n.includes("stop") || n.includes("loads")); };
  function headerColumns(l) {
    const cols = []; let starts = 0;
    for (const t of l.tokens) {
      let n = headName(t.s); if (!n) continue;
      if (n === "start") n = starts++ || cols.some((c) => c.name !== "idx") ? "d0" : "b0";
      else if (n === "stop") n = "b1"; else if (n === "end") n = "d1";
      if (cols.some((c) => c.name === n)) continue;
      cols.push({ name: n, x0: t.x0, x1: t.x1 });
    }
    return completeColumns(cols);
  }
  // the column orders that sheets use; detected header words are matched to one and missing columns are placed between their neighbours
  const TEMPLATES = [
    ["b0", "b1", "loads", "mics", "speed", "buff", "tank", "crossed", "d0", "d1", "feet", "toil"],
    ["b0", "b1", "loads", "mics", "speed", "buff", "crossed", "d0", "d1", "feet", "toil"],
    ["b0", "b1", "loads", "mics", "speed", "tank", "crossed", "d0", "d1", "feet", "toil"],
    ["b0", "b1", "loads", "mics", "speed", "crossed", "d0", "d1", "feet", "toil"],
    ["b0", "b1", "loads", "speed", "buff", "tank", "crossed", "d0", "d1", "feet", "toil"],
    ["b0", "b1", "loads", "speed", "tank", "crossed", "d0", "d1", "feet", "toil"],
    ["b0", "b1", "loads", "speed", "buff", "crossed", "d0", "d1", "feet", "toil"],
    ["b0", "b1", "loads", "speed", "crossed", "d0", "d1", "feet", "toil"],
    ["idx", "b0", "b1", "loads", "mics", "speed", "buff", "tank", "distance", "toil"]
  ];
  function completeColumns(cols) {
    const names = cols.map((c) => c.name);
    let best = null;
    for (const T of TEMPLATES) {
      let j = 0, ok = true;
      for (const n of names) { const k = T.indexOf(n, j); if (k < 0) { ok = false; break; } j = k + 1; }
      if (!ok) continue;
      const missing = T.length - names.length;
      if (!best || missing < best.missing) best = { T, missing };
    }
    if (!best || !best.missing || cols.length < 3) return cols;
    const at = (n) => cols.find((c) => c.name === n);
    const pitch = (cols[cols.length - 1].x1 - cols[0].x0) / Math.max(1, best.T.indexOf(cols[cols.length - 1].name) - best.T.indexOf(cols[0].name) + 1);
    const out = [];
    best.T.forEach((n, i) => {
      if (at(n)) { out.push(at(n)); return; }
      let a = i - 1; while (a >= 0 && !at(best.T[a])) a--;
      let b = i + 1; while (b < best.T.length && !at(best.T[b])) b++;
      let x0, x1;
      if (a >= 0 && b < best.T.length) { const L = at(best.T[a]), R = at(best.T[b]), step = (R.x0 - L.x1) / (b - a); x0 = L.x1 + step * (i - a - 1) + step * 0.15; x1 = L.x1 + step * (i - a) - step * 0.15; }
      else if (a >= 0) { const L = at(best.T[a]); x0 = L.x1 + pitch * (i - a - 1) + pitch * 0.2; x1 = x0 + pitch * 0.6; }
      else { const R = at(best.T[b]); x1 = R.x0 - pitch * (b - i - 1) - pitch * 0.2; x0 = x1 - pitch * 0.6; }
      out.push({ name: n, x0, x1, guessed: true });
    });
    return out;
  }
  // tokens of a row → cells by column (header positions); tokens left of the first column are the row number
  function rowCells(line, cols, byOrder) {
    const first = cols.find((c) => c.name !== "idx"), w0 = first.x1 - first.x0;
    const bounds = cols.map((c, i) => (i + 1 < cols.length ? (c.x1 + cols[i + 1].x0) / 2 : c.x1 + (c.x1 - c.x0) * 1.2));
    const cells = {};
    let tokens = line.tokens;
    // OCR: row number and the two boards are the tokens left of LOADS, in order (their x is less reliable than their order)
    const iL = cols.findIndex((c) => c.name === "loads");
    if (byOrder && iL > 0 && cols[iL - 1].name === "b1") {
      const edge = bounds[iL - 1];
      const P = tokens.filter((t) => (t.x0 + t.x1) / 2 <= edge);
      tokens = tokens.filter((t) => (t.x0 + t.x1) / 2 > edge);
      if (P.length >= 3) { cells.idx = P[0].s; cells.b0 = P[1].s; cells.b1 = P.slice(2).map((t) => t.s).join(""); }
      else if (P.length === 2) {
        const b0c = cols.find((c) => c.name === "b0");
        if (/^\d{1,2}$/.test(P[0].s) && (P[0].x0 + P[0].x1) / 2 < b0c.x0 - (b0c.x1 - b0c.x0) * 0.15) { cells.idx = P[0].s; cells.b0 = P[1].s; }
        else { cells.b0 = P[0].s; cells.b1 = P[1].s; }
      } else if (P.length === 1) cells.b0 = P[0].s;
    }
    for (const t of tokens) {
      const cx = (t.x0 + t.x1) / 2;
      let name;
      if (!cols.some((c) => c.name === "idx") && cx < first.x0 - w0 * 0.25) name = "idx";
      else { const i = bounds.findIndex((b) => cx <= b); if (i < 0) continue; name = cols[i].name; }
      cells[name] = cells[name] ? cells[name] + " " + t.s : t.s;
    }
    return cells;
  }
  // all tables on a page: header line, then the rows under it
  function tablesFromLines(lines) {
    const tables = [];
    for (let i = 0; i < lines.length; i++) {
      if (!isHeader(lines[i])) continue;
      const cols = headerColumns(lines[i]);
      const cap = lines.slice(Math.max(0, i - 2), i).map((l) => l.text).join(" ");
      const t = { cols, dir: /REVERSE/i.test(cap) ? "R" : /FORWARD/i.test(cap) ? "F" : null, rows: [], headerY: lines[i].y };
      let miss = 0;
      for (let j = i + 1; j < lines.length && !isHeader(lines[j]); j++) {
        if (/LOADS DATA|FORWARD|REVERSE/i.test(lines[j].text) && t.rows.length) break;
        const c = rowCells(lines[j], cols);
        if ((c.b0 || c.b1) && /\d/.test((c.loads || "") + (c.speed || "")) && /\d/.test((c.b0 || "") + (c.b1 || ""))) { t.rows.push(c); miss = 0; } else if (t.rows.length && ++miss > 2) break;
      }
      if (t.rows.length) tables.push(t);
    }
    return tables;
  }

  // ---------- solving a table: repair OCR slips with the sheet's own arithmetic ----------
  const PASS_S = 1.68;                       // one load (one pass) ≈ 1.68 s; distance = loads × 1.68 × ips / 12
  const bIndex = (n, side) => (side === "L" ? n : side === "R" ? 40 - n : n);
  // candidate readings of a board cell: [{n, side}]
  function boardCands(raw) {
    const s = String(raw || "").toUpperCase().replace(/[^0-9LRC]/g, "");
    const out = [], push = (n, side) => { if (n >= 1 && n <= 20 && !out.some((o) => o.n === n && o.side === side)) out.push({ n, side }); };
    let m;
    if ((m = s.match(/^C?(\d{1,2})([LR])?$/))) {
      const n = +m[1];
      if (m[2]) push(n, m[2]); else if (n === 20) push(20, null); else { push(n, "L"); push(n, "R"); }
    }
    if ((m = s.match(/^(\d{1,2})1$/))) { push(+m[1], "L"); }           // "121" = 12L read with l → 1
    if ((m = s.match(/^(\d)0(\d)?([LR])$/))) push(+(m[1] + (m[2] || "")), m[3]);   // "100L" = 10L
    if ((m = s.match(/^[LR]?(\d{1,2})[LR]?([LR])$/))) push(+m[1], m[2]);
    return out;
  }
  // candidate numbers for a cell where the decimal point may have been lost
  function numCands(raw) {
    const s = String(raw || "").replace(/[,\s>→-]/g, "").replace(/\.+/g, ".");
    if (!s || !/\d/.test(s)) return [];
    const out = [];
    if (/^\d*\.?\d*$/.test(s)) out.push(Number(s));
    if (!s.includes(".") && s.length >= 2) { out.push(Number(s.slice(0, -1) + "." + s.slice(-1))); if (s.length >= 3) out.push(Number(s.slice(0, -2) + "." + s.slice(-2))); }
    if ((s.match(/\./g) || []).length > 1) out.push(Number(s.replace(/\./g, "").replace(/(\d)(\d{2})$/, "$1.$2")));
    return out.filter((x) => Number.isFinite(x));
  }
  const int = (raw) => { const s = String(raw || "").replace(/[^0-9]/g, ""); return s ? Number(s) : null; };
  // DISTANCE cell of the newer sheets: "0 → 8"
  function distPair(raw) {
    const m = String(raw || "").replace(/,/g, "").match(/(\d+(?:\.\d+)?)\D+(\d+(?:\.\d+)?)/);
    return m ? [Number(m[1]), Number(m[2])] : null;
  }

  function solveTable(t, dir, ctx) {
    const out = [];
    let pos = dir === "F" ? 0 : (ctx.drop || null);
    t.rows.forEach((c, k) => {
      const r = { dir, idx: int(c.idx) || k + 1, issues: [], raw: c };
      const loads = int(c.loads), speed = int(c.speed);
      let mics = int(c.mics);
      const crossed = int(c.crossed), toil = int(c.toil);
      if (!(mics >= 10 && mics <= 200)) mics = ctx.opb || null;
      r.loads = loads; r.speed = speed;
      // boards: readings as printed, plus readings implied by the checks (crossed = loads × boards, T.OIL = crossed × µL)
      const c0 = boardCands(c.b0), c1 = boardCands(c.b1);
      const pairs = [];
      const addPair = (i0, i1, why) => { if (i0 >= 1 && i1 <= 39 && i1 >= i0 && !pairs.some((q) => q.i0 === i0 && q.i1 === i1)) pairs.push({ i0, i1, why }); };
      for (const a of c0) for (const b of c1) addPair(bIndex(a.n, a.side || "L"), bIndex(b.n, b.side || "R"), "read");
      let ld = loads;
      if (ld == null && (crossed === 0 || toil === 0)) ld = 0;
      const nbs = [];
      const pushNb = (x) => { if (Number.isInteger(x) && x >= 1 && x <= 39 && !nbs.includes(x)) nbs.push(x); };
      if (ld > 0 && crossed > 0) pushNb(crossed / ld);
      if (ld > 0 && toil > 0 && mics) { pushNb(toil / (ld * mics)); pushNb(toil / (2 * ld * mics)); }
      if (!(ld > 0) && crossed > 0) {                         // loads unreadable: try what the boards and crossed allow
        for (const q of pairs) { const x = crossed / (q.i1 - q.i0 + 1); if (Number.isInteger(x) && x >= 1 && x <= 20) { ld = x; pushNb(q.i1 - q.i0 + 1); break; } }
      }
      for (const nb of nbs) {
        for (const a of c0) { const i0 = bIndex(a.n, a.side || "L"); addPair(i0, i0 + nb - 1, "nb"); }
        for (const b of c1) { const i1 = bIndex(b.n, b.side || "R"); addPair(i1 - nb + 1, i1, "nb"); }
        if ((41 - nb) % 2 === 0) addPair((41 - nb) / 2, (39 + nb) / 2, "sym");
      }
      let best = null;
      for (const q of pairs) {
        const nb = q.i1 - q.i0 + 1;
        let sc = 0, tanks = 1;
        if (ld > 0 && crossed != null) sc += crossed === ld * nb ? 3 : 0;
        if (ld > 0 && toil != null && mics) {
          if (Math.abs(toil - ld * nb * mics) < 1) sc += 3;
          else if (Math.abs(toil - 2 * ld * nb * mics) < 1) { sc += 3; tanks = 2; }      // tanks A & B together
        }
        const agree = (cands, idx, def) => cands.some((x) => bIndex(x.n, x.side || def) === idx) ? 1 : cands.some((x) => x.n === (idx <= 20 ? idx : 40 - idx)) ? 0.5 : 0;
        sc += agree(c0, q.i0, "L") + agree(c1, q.i1, "R") + (q.i0 + q.i1 === 40 ? 0.3 : 0);
        if (!best || sc > best.sc) best = { sc, i0: q.i0, i1: q.i1, nb, tanks, why: q.why };
      }
      if (!best) { r.issues.push("板番号を読めません"); r.loads = ld; r.ul = mics; r.c0 = c0; r.c1 = c1; r.pos = pos; r.k = k; out.push(r); return; }
      if (ld !== loads) { r.loads = ld; r.issues.push(`ロード数を検算から補いました（${ld}）`); }
      const loadsOk = ld;
      r.b0 = best.i0; r.b1 = best.i1;
      if (loadsOk > 0 && best.sc < 3 && (crossed != null || toil != null)) r.issues.push("板数・量の検算が合いません");
      else if (best.why !== "read" && loadsOk > 0) r.issues.push(`板番号を検算から補いました（${best.i0 <= 20 ? best.i0 + "L" : 40 - best.i0 + "R"}〜${best.i1 <= 20 ? best.i1 + "L" : 40 - best.i1 + "R"}）`);
      if (!mics && loadsOk > 0 && toil > 0) mics = Math.round(toil / (loadsOk * best.nb));
      if (best.tanks === 2) { mics *= 2; r.note = "タンク A・B の 2 本で吐出"; }
      r.ul = mics;
      if (loadsOk == null) r.issues.push("ロード数を読めません");
      if (loadsOk > 0 && !mics) r.issues.push("µL が不明です");
      // printed distances
      const pair = distPair(c.distance);
      const p0 = pair ? [pair[0]] : numCands(c.d0), p1 = pair ? [pair[1]] : numCands(c.d1);
      const exact = !pair;                                  // older sheets print decimals; newer ones round to whole feet
      const tol = exact ? 0.06 : 0.51;
      const near = (cands, x) => cands.length && x != null ? cands.reduce((m, v) => (Math.abs(v - x) < Math.abs(m - x) ? v : m)) : null;
      if (dir === "R" && pos == null) pos = near(p0, 99) ?? null;
      if (loadsOk > 0) {
        let sp = speed;
        const n = dir === "F" && k === 0 ? loadsOk - 1 : loadsOk;
        if (!(sp >= 4 && sp <= 40)) {                       // speed unreadable: recover it from the printed distances
          const a = near(p0, pos), b = near(p1, dir === "F" ? pos + 5 : pos - 5);
          if (a != null && b != null && n > 0) { sp = Math.round((Math.abs(b - a) * 12) / (PASS_S * n)); r.issues.push("速度を距離から逆算しました"); }
        }
        if (!(sp >= 4 && sp <= 40) || pos == null) { r.issues.push("距離を計算できません"); out.push(r); return; }
        const len = (n * PASS_S * sp) / 12;
        let a = pos, b = dir === "F" ? pos + len : pos - len;
        const pa = near(p0, a), pb = near(p1, b);
        // older sheets print distances to 0.1 ft from their own timing; use them when they agree with the calculation
        if (exact && pa != null && pb != null && Math.abs(pa - a) <= 0.3 && Math.abs(pb - b) <= 0.3) { a = pa; b = pb; }
        else if (exact && pa != null && pb != null && Math.abs(Math.abs(pb - pa) - len) <= 0.3 && (dir === "F" ? pb > pa : pb < pa)) {
          // the row is consistent in itself but does not follow on: a row above was probably missed, so follow the print
          r.issues.push(`前の行の終わり（${a.toFixed(2)}）と開始位置（${pa}）が続いていません。上の行の読み落としがないか確認してください`);
          a = pa; b = pb;
        } else if ((pa != null && Math.abs(pa - a) > tol) || (pb != null && Math.abs(pb - b) > tol)) {
          if (exact && pa != null && pb != null && Math.abs(pb - pa - (b - a)) <= 0.3 && Math.abs(pa - a) > 0.3) r.issues.push(`開始位置が前の行の終わりと合いません（印刷 ${pa}、計算 ${a.toFixed(2)}）`);
          else if (pa == null || pb == null || Math.abs(pa - a) > 0.3 || Math.abs(pb - b) > 0.3) r.issues.push(`印刷の距離（${pa ?? "?"}→${pb ?? "?"}）と計算（${a.toFixed(2)}→${b.toFixed(2)}）が合いません`);
        }
        r.speed = sp; r.d0 = Math.min(a, b); r.d1 = Math.max(a, b); pos = b;
      } else {
        const b = near(p1, dir === "F" ? (pos ?? 0) + 4 : Math.max(0, (pos ?? 0) - 4));
        if (b != null) pos = b;
      }
      out.push(r);
    });
    return out;
  }

  function directionOf(t, i) {
    if (t.dir) return t.dir;
    let up = 0, down = 0;
    for (const c of t.rows) {
      const pr = distPair(c.distance); const a = pr ? pr[0] : numCands(c.d0)[0], b = pr ? pr[1] : numCands(c.d1)[0];
      if (a != null && b != null) { if (b > a) up++; else if (b < a) down++; }
      if (/-\s*\d/.test(c.feet || "")) down++;
    }
    return up > down ? "F" : down > up ? "R" : i === 0 ? "F" : "R";
  }

  function kegelResult(tables, hdr, meta) {
    const rows = [];
    const ctx = { opb: hdr.opb, drop: hdr.drop };
    const dirs = tables.map(directionOf);
    tables.forEach((t, i) => rows.push(...solveTable(t, dirs[i], ctx)));
    const amount = (r) => r.loads * r.ul * (r.b1 - r.b0 + 1);
    // a sheet total read by OCR may have lost its decimal point ("34" for 3.4)
    const sheetOf = (v, calc) => {
      if (v == null || meta.method !== "ocr" || String(v).includes(".")) return v;
      return [v, v / 10, v / 100].reduce((m, x) => (Math.abs(x - calc) < Math.abs(m - calc) ? x : m));
    };
    // one unreadable row in a direction: the sheet's total gives its boards
    for (const d of ["F", "R"]) {
      const sheet = d === "F" ? hdr.fwdMl : hdr.revMl;
      const lost = rows.filter((r) => r.dir === d && !r.b0 && r.loads > 0 && r.ul);
      if (sheet == null || lost.length !== 1) continue;
      const known = rows.filter((r) => r.dir === d && r.b0 && r.loads > 0 && r.ul).reduce((a, r) => a + amount(r), 0);
      const r = lost[0];
      const nb = (sheet * 1000 - known) / (r.loads * r.ul);
      if (!(Math.abs(nb - Math.round(nb)) < 0.02 && nb >= 1 && nb <= 39)) continue;
      const n = Math.round(nb), pairs = [];
      for (const a of r.c0 || []) { const i0 = bIndex(a.n, a.side || "L"); if (i0 + n - 1 <= 39) pairs.push([i0, i0 + n - 1]); }
      for (const b of r.c1 || []) { const i1 = bIndex(b.n, b.side || "R"); if (i1 - n + 1 >= 1) pairs.push([i1 - n + 1, i1]); }
      if ((41 - n) % 2 === 0) pairs.push([(41 - n) / 2, (39 + n) / 2]);
      if (!pairs.length) continue;
      [r.b0, r.b1] = pairs[0];
      r.issues = [`板番号を読めないため、シートの合計量から補いました（${r.b0 <= 20 ? r.b0 + "L" : 40 - r.b0 + "R"}〜${r.b1 <= 20 ? r.b1 + "L" : 40 - r.b1 + "R"}）`];
      // place it in the chain: between its neighbours
      const sp = r.speed, nload = d === "F" && r.k === 0 ? r.loads - 1 : r.loads;
      if (sp >= 4 && sp <= 40 && r.pos != null) { const len = (nload * PASS_S * sp) / 12; r.d0 = d === "F" ? r.pos : r.pos - len; r.d1 = d === "F" ? r.pos + len : r.pos; }
    }
    const good = rows.filter((r) => r.b0 && r.loads > 0 && r.ul && r.d1 != null);
    const loads = good.map((r) => ({ dir: r.dir, b0: r.b0, b1: r.b1, loads: r.loads, ul: r.ul, d0: +r.d0.toFixed(3), d1: +r.d1.toFixed(3), speed: r.speed }));
    // every screen with a speed, buff-only ones too: the machine's travel speed along each pass (lane-app speedLine)
    const screens = rows.filter((r) => r.d1 != null && r.d0 != null && r.d1 > r.d0 && r.speed >= 4 && r.speed <= 40).map((r) => ({ dir: r.dir, d0: +r.d0.toFixed(3), d1: +r.d1.toFixed(3), speed: r.speed }));
    const sum = (d) => loads.filter((l) => l.dir === d).reduce((s, l) => s + l.loads * l.ul * (l.b1 - l.b0 + 1), 0) / 1000;
    const totals = { F: { calc: sum("F"), sheet: sheetOf(hdr.fwdMl, sum("F")) }, R: { calc: sum("R"), sheet: sheetOf(hdr.revMl, sum("R")) } };
    // pattern length: header, or the end of the forward table (it runs to the end of the pattern)
    let distance = hdr.distance;
    if (!distance) {
      const ends = tables.filter((t, i) => dirs[i] === "F").flatMap((t) => t.rows.map((c) => { const p = distPair(c.distance); return p ? p[1] : Math.max(...numCands(c.d1).filter((x) => x <= 70), 0); }));
      distance = Math.max(0, ...ends, ...loads.map((l) => Math.ceil(l.d1)));
    }
    return { kind: "kegel", ...meta, distance, drop: hdr.drop || null, rows, loads, screens, totals, header: hdr };
  }

  // ---------- Brunswick zone sheet (text) ----------
  function brunswickFromLines(lines) {
    const zl = lines.find((l) => /Zone End (Distance|Length)/i.test(l.text));
    const head = lines.findIndex((l) => l.tokens.filter((t) => /^[LRC]\d{1,2}$/.test(t.s)).length >= 20);
    if (!zl || head < 0) return null;
    const ends = (zl.text.replace(/^.*Zone End (Distance|Length)\s*:?/i, "").match(/\d+(\.\d+)?/g) || []).map(Number);
    const zones = [];
    for (let j = head + 1; j < lines.length && zones.length < 8; j++) {
      const nums = lines[j].tokens.map((t) => t.s).filter((s) => /^\d+(\.\d+)?$/.test(s)).map(Number);
      if (nums.length >= 21 && nums[0] >= 1 && nums[0] <= 8) zones.push({ zone: nums[0], units: nums.slice(1, nums.length >= 40 ? 40 : 21) });
    }
    if (!zones.length) return null;
    const txt = lines.map((l) => l.text).join("\n");
    const nm = txt.match(/Pattern Name\s+(.+?)\s+(?:Cleaner|Mode|$)/m);
    const zv = (txt.match(/Zone Volume \(ml\)\s+([\d.\s]+)/i) || [, ""])[1].trim().split(/\s+/).map(Number).filter(Number.isFinite);
    const pv = txt.match(/Pattern Volume \(ml\)\s+([\d.]+)/i);
    const so = txt.match(/Start Oiling\s+(\d+(?:\.\d+)?)/i);
    const text = zones.filter((z) => ends[z.zone - 1] != null).map((z) => [ends[z.zone - 1], ...z.units].join(",")).join("\n");
    return { kind: "brunswick", name: nm ? nm[1].trim() : null, text, zoneMl: zv, totalMl: pv ? Number(pv[1]) : null, startOilingIn: so ? Number(so[1]) : null };
  }

  // ---------- OCR of a sheet whose tables are pictures ----------
  // the pictures on a page (pdf.js decodes them); a page with none is rendered whole
  async function pageImages(page) {
    const lib = await pdfjs(), ops = await page.getOperatorList(), out = [];
    for (let i = 0; i < ops.fnArray.length; i++) {
      if (ops.fnArray[i] !== lib.OPS.paintImageXObject) continue;
      const [id, w, h] = ops.argsArray[i];
      if (w * h < 40000 || w < 150 || h < 50) continue;
      const im = await new Promise((ok) => page.objs.get(id, ok));
      if (im && im.bitmap && !out.some((o) => o.id === id)) out.push({ id, src: im.bitmap, w: im.width, h: im.height });
    }
    if (!out.length) { const c = await renderPage(page, 2400); out.push({ id: "page", src: c, w: c.width, h: c.height }); }
    return out;
  }
  function scaled(src, sx, sy, sw, sh, k) {
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(sw * k)); c.height = Math.max(1, Math.round(sh * k));
    const g = c.getContext("2d", { willReadFrequently: true });
    g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
    g.imageSmoothingEnabled = true; g.imageSmoothingQuality = "high";
    g.drawImage(src, sx, sy, sw, sh, 0, 0, c.width, c.height);
    return c;
  }
  const WHITELIST = "0123456789LRC.-,> ";
  async function ocrPage(page, progress) {
    const imgs = await pageImages(page);
    const tables = [], allText = [], seen = [];
    for (const [n, im] of imgs.entries()) {
      progress(`画像 ${n + 1} / ${imgs.length} を文字認識しています`);
      const kA = Math.max(1, Math.min(4, 1900 / Math.max(im.w, im.h * 0.75)));
      const A = await ocrLines(binarize(scaled(im.src, 0, 0, im.w, im.h, kA)), { tessedit_char_whitelist: "", tessedit_pageseg_mode: "3" });
      allText.push(...A.map((l) => l.text));
      // headers in the picture's own pixels
      let heads = A.filter(isHeader).map((h) => {
        const hts = h.tokens.filter((t) => headName(t.s)).map((t) => t.h).sort((a, b) => a - b);
        return { y: h.y / kA, h: h.h / kA, hh: Math.max(4, (hts[hts.length >> 1] || h.h) / kA), x0: h.items[0].x0 / kA, x1: h.items[h.items.length - 1].x1 / kA,
          tokens: h.tokens.map((t) => ({ s: t.s, x0: t.x0 / kA, x1: t.x1 / kA })) };
      });
      // one header in a tall picture: look again below that table, larger (the second table's header is often missed)
      if (heads.length === 1 && im.h - (heads[0].y + heads[0].hh * 40) > heads[0].hh * 12) {
        const top = heads[0].y + heads[0].hh * 3, k2 = Math.max(1, Math.min(4, 1900 / Math.max(im.w, (im.h - top) * 0.75)));
        const B = await ocrLines(binarize(scaled(im.src, 0, top, im.w, im.h - top, k2)), { tessedit_char_whitelist: "", tessedit_pageseg_mode: "3" });
        allText.push(...B.map((l) => l.text));
        for (const h of B.filter(isHeader)) {
          const hts = h.tokens.filter((t) => headName(t.s)).map((t) => t.h).sort((a, b) => a - b);
          heads.push({ y: top + h.y / k2, h: h.h / k2, hh: Math.max(4, (hts[hts.length >> 1] || h.h) / k2), x0: h.items[0].x0 / k2, x1: h.items[h.items.length - 1].x1 / k2,
            tokens: h.tokens.map((t) => ({ s: t.s, x0: t.x0 / k2, x1: t.x1 / k2 })) });
        }
      }
      // a table picture whose header was not read: same layout as a table picture of the same size (forward / reverse)
      if (!heads.length) { const twin = seen.find((o) => Math.abs(o.w - im.w) <= 2 && Math.abs(o.h - im.h) <= 2); if (twin) heads = twin.heads; }
      else seen.push({ w: im.w, h: im.h, heads });
      if (window.PdfImport.debug && !heads.length) window.PdfImport.debug.push({ img: n, w: im.w, h: im.h, kA, kB: 0, header: "(none) " + A.slice(0, 4).map((l) => l.text).join(" | "), cols: "", lines: [] });
      for (const [k, h] of heads.entries()) {
        progress(`画像 ${n + 1}：表 ${k + 1} / ${heads.length} を読み取っています`);
        const hx0 = h.x0, hx1 = h.x1, hh = h.hh, hw = hx1 - hx0;
        const below = heads.slice(k + 1).find((o) => o.y > h.y && o.x0 < hx1 && o.x1 > hx0);
        const y0 = Math.max(0, h.y - hh * 1.5), y1 = Math.min(im.h, below ? below.y - below.h * 1.5 : h.y + Math.max(hh * 40, im.h * 0.15));
        const small = im.w < 1200;
        const x0 = small ? 0 : Math.max(0, hx0 - hw * 0.3), x1 = small ? im.w : Math.min(im.w, hx1 + hw * 0.9);
        const kB = Math.max(1, Math.min(6, 30 / hh, 7000 / (x1 - x0)));
        const img = binarize(scaled(im.src, x0, y0, x1 - x0, y1 - y0, kB));
        const full = await ocrLines(img, { tessedit_char_whitelist: "", tessedit_pageseg_mode: "6" });
        // the clearer of the two readings of the header (this crop, or the whole picture)
        const fromA = { y: (h.y - y0) * kB, tokens: h.tokens.map((t) => ({ s: t.s, x0: (t.x0 - x0) * kB, x1: (t.x1 - x0) * kB })) };
        const known = (l) => (l ? l.tokens.filter((t) => headName(t.s)).length : -1);
        let hl = full.filter(isHeader)[0];
        if (!hl || known(fromA) > known(hl)) hl = { ...fromA, y: hl ? hl.y : fromA.y };
        const cols = headerColumns(hl);
        const nums = await ocrLines(img, { tessedit_char_whitelist: WHITELIST, tessedit_pageseg_mode: "6" });
        const t = { cols, dir: null, rows: [], order: n * 100 + k };
        if (window.PdfImport.debug) window.PdfImport.debug.push({ img: n, w: im.w, h: im.h, kA, kB, header: hl.tokens.map((x) => x.s).join(" "), cols: cols.map((c) => `${c.name}${c.guessed ? "?" : ""}@${Math.round(c.x0)}-${Math.round(c.x1)}`).join(" "), lines: nums.map((l) => l.text + "  ⇒ " + JSON.stringify(rowCells(l, cols, true))) });
        let exp = 1;
        for (const l of nums) {
          if (l.y <= hl.y + 3) continue;
          const c = rowCells(l, cols, true);
          // the row number can be glued to the first board ("12L" = row 1, 2L)
          if (!/^\d{1,2}$/.test(c.idx || "") && c.b0) { const m = c.b0.replace(/\s/g, "").match(new RegExp(`^${exp}[.,]?(\\d{1,2}[LR.]?)$`)); if (m) { c.idx = String(exp); c.b0 = m[1].replace(".", "L"); } }
          if (!c.idx && boardCands(c.b0).length && boardCands(c.b1).length && Object.keys(c).length >= 6 && t.rows.length) c.idx = String(exp);   // row number lost
          if (!/^\d{1,2}$/.test(c.idx || "")) continue;
          if (!/^\d{1,3}[LRC]{0,2}$/.test((c.b0 || c.b1 || "").replace(/[^0-9LRC]/g, ""))) continue;
          if (!/\d/.test((c.loads || "") + (c.speed || ""))) continue;
          t.rows.push(c); exp = Number(c.idx) + 1;
        }
        if (t.rows.length) tables.push(t);
      }
    }
    return { tables, hdr: headerFields(allText.join("\n")) };
  }

  // ---------- entry ----------
  async function readPdf(data, fileName, progress = () => {}) {
    const lib = await pdfjs();
    progress("PDF を開いています");
    const doc = await lib.getDocument({ data }).promise;
    const pages = Math.min(doc.numPages, 4);
    let firstText = "";
    for (let i = 1; i <= pages; i++) {
      const page = await doc.getPage(i);
      const lines = await pageLines(page);
      const text = lines.map((l) => l.text).join("\n");
      if (!firstText) firstText = text;
      const bw = brunswickFromLines(lines);
      if (bw) return { ...bw, name: bw.name || fileName, method: "text", page: i, doc };
      const tables = tablesFromLines(lines);
      if (tables.length) {
        const title = lines.find((l) => !isHeader(l) && !/DISTANCE|VOLUME|RATIO|DROP|TANKS|LOADS DATA/i.test(l.text) && /[A-Za-z0-9]/.test(l.text));
        return kegelResult(tables, headerFields(text), { name: title ? title.text : fileName, method: "text", page: i, doc });
      }
    }
    // no table in the text layer: read the pictures
    const textHdr = headerFields(firstText);
    for (let i = 1; i <= pages; i++) {
      const page = await doc.getPage(i);
      const { tables, hdr } = await ocrPage(page, (m) => progress(`${i} ページ目：${m}`));
      if (tables.length) {
        const h = {}; for (const k of Object.keys(hdr)) h[k] = textHdr[k] ?? hdr[k];
        const name = (firstText.split("\n").find((s) => /[A-Za-z0-9\u3040-\u30ff\u4e00-\u9fff]/.test(s) && !/Distance|Total|Configuration/i.test(s)) || fileName).trim();
        return kegelResult(tables, h, { name, method: "ocr", page: i, doc });
      }
    }
    throw new Error("PDF からロード表もゾーン表も見つかりませんでした");
  }
  async function pagePreview(doc, n, width) { return renderPage(await doc.getPage(n), width); }

  window.PdfImport = { readPdf, pagePreview, headerFields, tablesFromLines, solveTable, boardCands, numCands, pdfjs, pageLines, groupLines, ocr, renderPage, renderRegion, binarize, ocrLines };
})();
