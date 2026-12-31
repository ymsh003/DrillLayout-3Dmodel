#!/usr/bin/env node
"use strict";
/**
 * Downloads the official weight-block images that build.js measures into a local cache
 * (NOT committed: the images are the makers' copyright; only the derived numbers are).
 *   NODE_USE_ENV_PROXY=1 node tools/core-shapes/fetch.js <cache dir> [--all]
 * Frame 0 (front view, PIN up) of each block, frame 15 where an inner block is read from it;
 * --all fetches all 30 frames (12° apart) for checking by eye.
 */
const fs = require("fs"), path = require("path");
const { CORES } = require("./build.js");
const CDN = "https://stormproducts.nyc3.cdn.digitaloceanspaces.com/product_pages/Balls/Coresequencing";
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const cache = process.argv[2], all = process.argv.includes("--all");
  if (!cache) { console.error("usage: fetch.js <cache dir> [--all]"); process.exit(1); }
  for (const [key, cfg] of Object.entries(CORES)) {
    if (cfg.cube) continue; // modelled, not measured
    const frames = all ? Array.from({ length: 30 }, (_, i) => i) : [0, ...(cfg.inner && cfg.inner.frame ? [cfg.inner.frame] : [])];
    fs.mkdirSync(path.join(cache, key), { recursive: true });
    for (const t of frames) {
      const name = String(t).padStart(5, "0") + ".png", file = path.join(cache, key, name);
      if (fs.existsSync(file) && fs.statSync(file).size > 0) continue;
      const res = await fetch(`${CDN}/${key}/${key}_${name}`);
      if (!res.ok) { console.warn(key, name, res.status); continue; }
      fs.writeFileSync(file, Buffer.from(await res.arrayBuffer()));
      await sleep(250); // a modest rate for the CDN
    }
    console.log("ok", key);
  }
})();
