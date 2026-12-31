#!/usr/bin/env node
"use strict";
// Renders the contact sheets docs/core-shapes.png and docs/core-shapes-estimated.png from
// tools/core-shapes/sheet.html with Playwright (NODE_PATH must reach the playwright package).
//   node tools/core-shapes/sheet.js [outdir] [--bg light] [--view side] [--keys K1,K2]
const path = require("path");
const { chromium } = require("playwright");
const args = process.argv.slice(2), opt = k => (args.includes(k) ? args[args.indexOf(k) + 1] : null);
const out = args[0] && !args[0].startsWith("--") ? args[0] : path.resolve(__dirname, "../../docs");
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1380, height: 800 }, deviceScaleFactor: 1 });
  for (const set of opt("--keys") ? ["keys"] : ["traced", "estimated"]) {
    const qs = new URLSearchParams({ set, bg: opt("--bg") || "dark", view: opt("--view") || "three" });
    if (opt("--keys")) { qs.set("keys", opt("--keys")); qs.set("cols", opt("--cols") || "6"); }
    await p.goto("file://" + path.join(__dirname, "sheet.html") + "?" + qs);
    await p.waitForFunction(() => window.SHEET_READY);
    const file = path.join(out, set === "traced" ? "core-shapes.png" : set === "estimated" ? "core-shapes-estimated.png" : "core-shapes-keys.png");
    await p.screenshot({ path: file, fullPage: true });
    console.log("wrote", file);
  }
  await b.close();
})();
