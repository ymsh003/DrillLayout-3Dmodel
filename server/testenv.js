/*
 * A test environment on this computer: npm run testenv (then open http://localhost:8080).
 * Development settings (http, anyone may register a shop), its own data folder (data/testenv), and the demo shop:
 *   店舗 ID demo ／ 店長 demo-master（管理者）／ スタッフ demo-staff
 * npm run testenv:reset deletes the folder (every shop made there, and the demo shop's changes).
 * Any of the settings can still be given in the environment (PORT=9000 npm run testenv).
 */
"use strict";
const path = require("node:path");
const fs = require("node:fs");
const dir = path.join(__dirname, "..", "data", "testenv");
if (process.argv[2] === "--reset") { fs.rmSync(dir, { recursive: true, force: true }); console.log(`消しました: ${dir}`); process.exit(0); }
const defaults = { APP_ENV: "development", COOKIE_SECURE: "0", SIGNUP: "open", DEMO_SEED: "1", DATA_DIR: dir, PORT: "8080", HOST: "127.0.0.1" };
for (const [k, v] of Object.entries(defaults)) if (process.env[k] == null) process.env[k] = v;
console.log(`テスト環境: http://localhost:${process.env.PORT}/`);
console.log("  デモ店  店舗 ID demo ／ 店長 demo-master（管理者）／ スタッフ demo-staff");
console.log("  新しい店舗も登録できます（登録コードなし）。終了は Ctrl+C");
require("./index.js");
