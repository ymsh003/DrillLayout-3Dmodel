#!/usr/bin/env node
"use strict";
/*
 * Maker spec updater: refreshes js/data/ball-spec-catalog.js (RG / differential per
 * weight from the makers' official pages) and js/data/usbc-approved-ball-catalog.js.
 *
 *   NODE_USE_ENV_PROXY=1 node tools/ball-specs/update.js [options]
 *     --only=storm,shopify,brunswick,usbc   sources to run (default: all)
 *     --cache=DIR      keep fetched pages; a later run with --offline replays them
 *     --offline        use the cache only (no network)
 *     --dry-run        report only, write nothing
 *     --strict         exit 1 when a source failed or returned far fewer balls than before
 *     --report=FILE    also write the Markdown report to FILE
 *
 * Every parsed record is validated (lib/validate.js) and merged into the existing
 * data as "last known good" (lib/merge.js): nothing is deleted, unreadable pages
 * leave the old values in place, and every change is listed in the report.
 */
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { createClient } = require("./lib/fetch.js");
const { validate } = require("./lib/validate.js");
const { merge } = require("./lib/merge.js");
const ADAPTERS = [require("./adapters/storm.js"), require("./adapters/shopify.js"), require("./adapters/brunswick.js")];
const usbc = require("./adapters/usbc.js");

const ROOT = path.resolve(__dirname, "../..");
const SPEC_FILE = path.join(ROOT, "js/data/ball-spec-catalog.js");
const USBC_FILE = path.join(ROOT, "js/data/usbc-approved-ball-catalog.js");
const OVERRIDES = path.join(__dirname, "overrides.json");
const LAST_RUN = path.join(__dirname, "last-run.json");

function loadWindowFile(file, name) {
  if (!fs.existsSync(file)) return null;
  const sb = { window: {} }; vm.runInNewContext(fs.readFileSync(file, "utf8"), sb, { filename: file });
  return sb.window[name] || null;
}
function writeWindowFile(file, name, header, obj) {
  fs.writeFileSync(file, `/* ${header} */\nwindow.${name}=${JSON.stringify(obj)};\n`);
}
function args(argv) {
  const o = {};
  for (const a of argv) { const m = /^--([a-z-]+)(?:=(.*))?$/.exec(a); if (m) o[m[1]] = m[2] === undefined ? true : m[2]; }
  return o;
}
const today = () => new Date().toISOString().slice(0, 10);

async function main(opts = args(process.argv.slice(2)), io = { log: console.log }) {
  const only = opts.only ? String(opts.only).split(",") : [...ADAPTERS.map(a => a.id), "usbc"];
  const day = opts.today || today();
  const log = io.log;
  const client = createClient({ cacheDir: opts.cache ? path.resolve(opts.cache) : null, offline: !!opts.offline, log });
  const old = loadWindowFile(SPEC_FILE, "BALL_SPEC_CATALOG") || { balls: [], sources: [] };
  const overrides = fs.existsSync(OVERRIDES) ? JSON.parse(fs.readFileSync(OVERRIDES, "utf8")).balls || [] : [];
  const knownUrls = old.balls.map(b => b.sourceUrl).filter(Boolean);
  const fresh = [], sources = [], rejected = [], warnings = [];
  const prevSources = new Map((old.sources || []).filter(s => s.id).map(s => [s.id, s]));

  for (const a of ADAPTERS) {
    const prev = prevSources.get(a.id);
    if (!only.includes(a.id)) { sources.push(prev || { id: a.id, label: a.label, url: a.url }); continue; }
    log(`■ ${a.label}`);
    let res;
    try { res = await a.run(client, { knownUrls, log }); } catch (e) { res = { records: [], errors: [String(e.message || e)], pages: 0 }; }
    let ok = 0;
    for (const r of res.records) {
      const v = validate(r);
      v.warnings.forEach(w => warnings.push(`${r.brand} ${r.name}：${w}`));
      if (v.record) { fresh.push(v.record); ok++; } else rejected.push({ brand: r.brand, name: r.name, url: r.sourceUrl, errors: v.errors });
    }
    const before = old.balls.filter(b => a.brands.includes(b.brand) && !/\/medias\//.test(b.sourceUrl || "")).length;
    const status = ok === 0 ? "failed" : before && ok < before * 0.5 ? "suspect" : "ok";
    log(`  ${res.pages} ページ、有効 ${ok} 件、除外 ${res.records.length - ok} 件、エラー ${res.errors.length} 件 → ${status}`);
    res.errors.slice(0, 8).forEach(e => log(`  ! ${e}`));
    sources.push({ id: a.id, label: a.label, url: a.url, checked: status === "failed" ? (prev && prev.checked) || "" : day, status, records: ok, errors: res.errors.slice(0, 20) });
  }
  // sources of entries that no adapter reads (maker PDF catalogs) stay listed
  for (const s of old.sources || []) if (!s.id && !sources.some(x => x.url === s.url)) sources.push({ ...s, status: "static" });

  const { balls, changes } = merge(old.balls, fresh, { today: day, overrides });
  const out = { schemaVersion: 3, updated: fresh.length ? day : old.updated, generator: "tools/ball-specs/update.js", count: balls.length, sources, balls };

  let usbcRes = null;
  if (only.includes("usbc")) {
    log("■ USBC Approved Ball List");
    const prev = loadWindowFile(USBC_FILE, "USBC_APPROVED_BALL_CATALOG");
    try {
      if (opts.offline) throw new Error("offline");
      const l = await usbc.fetchList(client);
      const n0 = prev ? prev.balls.length : 0;
      if (l.balls.length < n0 * 0.9) usbcRes = { status: "suspect", note: `${l.balls.length} 件（前回 ${n0} 件）。書き換えません` };
      else usbcRes = { status: "ok", list: { source: "USBC Approved Ball List", sourceUrl: l.sourceUrl, updated: l.updated, checked: day, count: l.balls.length, balls: l.balls }, note: `${l.updated}版 ${l.balls.length} 件（前回 ${prev ? prev.updated + "版 " + n0 : "—"} 件）` };
    } catch (e) { usbcRes = { status: "failed", note: String(e.message || e) }; }
    log(`  ${usbcRes.status}: ${usbcRes.note}`);
  }

  const report = [
    `# メーカー値の更新 ${day}`, "",
    "| 取得元 | 状態 | 有効 | エラー |", "|---|---|---|---|",
    ...sources.filter(s => s.id).map(s => `| ${s.label} | ${s.status || "—"} | ${s.records ?? "—"} | ${(s.errors || []).length} |`),
    usbcRes ? `| USBC Approved Ball List | ${usbcRes.status} | ${usbcRes.note} | |` : "", "",
    `合計 ${balls.length} 球（追加 ${changes.added.length}・値の変更 ${changes.updated.length}・変更なしで確認 ${changes.confirmed}・除外 ${rejected.length}）`, "",
    changes.added.length ? "## 追加\n" + changes.added.map(a => `- ${a.brand} ${a.name}（${a.weights.join("・")} lb）`).join("\n") + "\n" : "",
    changes.updated.length ? "## 変更\n" + changes.updated.map(u => `- ${u.brand} ${u.name}：${u.diffs.join("、")}`).join("\n") + "\n" : "",
    rejected.length ? "## 除外（検証で不合格）\n" + rejected.map(r => `- ${r.brand} ${r.name}：${r.errors.join("、")} ${r.url || ""}`).join("\n") + "\n" : "",
    warnings.length ? "## 注意\n" + warnings.slice(0, 80).map(w => `- ${w}`).join("\n") + "\n" : ""
  ].filter(x => x !== "").join("\n");

  if (!opts["dry-run"]) {
    writeWindowFile(SPEC_FILE, "BALL_SPEC_CATALOG", "Generated by tools/ball-specs/update.js from the makers' official product pages and catalogs. Edit tools/ball-specs/overrides.json for manual corrections; do not edit this file by hand.", out);
    if (usbcRes && usbcRes.list) writeWindowFile(USBC_FILE, "USBC_APPROVED_BALL_CATALOG", "Generated by tools/ball-specs/update.js from the official USBC Approved Ball List.", usbcRes.list);
    fs.writeFileSync(LAST_RUN, JSON.stringify({ date: day, sources, usbc: usbcRes && { status: usbcRes.status, note: usbcRes.note }, added: changes.added, updated: changes.updated, confirmed: changes.confirmed, rejected, warnings: warnings.length }, null, 1) + "\n");
  }
  if (opts.report) fs.writeFileSync(path.resolve(opts.report), report + "\n");
  log("\n" + report);
  const bad = sources.some(s => s.id && only.includes(s.id) && s.status !== "ok") || (usbcRes && usbcRes.status !== "ok");
  return { out, changes, rejected, sources, usbc: usbcRes, exit: opts.strict && bad ? 1 : 0 };
}

if (require.main === module) main().then(r => process.exit(r.exit)).catch(e => { console.error(e); process.exit(2); });
module.exports = { main, loadWindowFile };
