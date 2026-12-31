"use strict";
/*
 * USBC Approved Ball List (bowl.com PDF): brand, ball name and approval date.
 * The PDF is turned into text with pdftotext -layout (poppler-utils); columns are
 * separated by runs of two or more spaces.
 */
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { execFileSync } = require("node:child_process");

const URL_PDF = "https://bowl.com/getmedia/8b570e80-761c-4486-8628-9d50d718dd60/approved_balllist_CURRENT.pdf";

function parseText(txt) {
  const balls = []; let updated = "";
  for (const line of String(txt).split(/\r?\n/)) {
    const s = line.trim(); if (!s) continue;
    if (!updated && /^\d{1,2}\/\d{1,2}\/\d{4}$/.test(s)) { updated = s; continue; }
    const p = s.split(/\s{2,}/);
    if (p.length !== 3 || /^brand$/i.test(p[0]) || /^page \d+/i.test(s)) continue;
    balls.push({ brand: p[0].trim(), name: p[1].trim(), approvedDate: p[2].trim() });
  }
  return { updated, balls };
}

async function fetchList(client, { pdfUrl = URL_PDF } = {}) {
  // binary: fetched directly (the cache client keeps text only)
  const r = await fetch(pdfUrl, { headers: { "user-agent": "BowlingLabSpecUpdater/1.0" }, signal: AbortSignal.timeout(90000) });
  if (r.status !== 200) throw new Error(`HTTP ${r.status}`);
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "usbc-")), "list.pdf");
  fs.writeFileSync(f, Buffer.from(await r.arrayBuffer()));
  const txt = execFileSync("pdftotext", ["-layout", f, "-"], { encoding: "utf8", maxBuffer: 64 << 20 });
  return { ...parseText(txt), sourceUrl: pdfUrl };
}

module.exports = { URL_PDF, parseText, fetchList };
