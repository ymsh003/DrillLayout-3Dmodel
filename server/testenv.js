/*
 * A test environment on this computer: npm run testenv (then open http://localhost:8080; the customer app at /?app=customer,
 * the mails it would send at /dev/mail; the demo customer 見本 太郎 signs in as taro@example.com).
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
const base = `http://localhost:${process.env.PORT}`;
console.log(`
テスト環境を起動しました（終了は Ctrl+C）

  スタッフの画面   ${base}/
                   店舗 ID demo ／ 店長・demo-master（管理者）／ スタッフ・demo-staff
  お客様アプリ     ${base}/?app=customer
                   taro@example.com で入ると、デモのお客様「見本 太郎」の画面になります
                   （はじめての方の登録で、メインセンターに「デモ店」を選び、お名前を入れる）
  届いたメール     ${base}/dev/mail   （サインインのコードはここに届きます）

  パスキーを試すときは 127.0.0.1 ではなく localhost で開いてください。
  データは ${process.env.DATA_DIR}（消すには npm run testenv:reset）
`);
require("./index.js");
