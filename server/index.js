/*
 * Starts the service: node server/index.js (Node 22.5 or newer; see docs/SERVICE.md).
 *
 * Environment:
 *   PORT            listen port (8080)
 *   HOST            listen address (0.0.0.0)
 *   DATA_DIR        where the database and the backups live (./data)
 *   SIGNUP          closed (default: shops are made with the operator tool) | code (needs SIGNUP_CODE) | open
 *   SIGNUP_CODE     the code a new shop types to register, with SIGNUP=code
 *   COOKIE_SECURE   1 (default; the site is served over HTTPS) | 0 (only for trying it on http://localhost)
 *   TRUST_PROXY     1 when behind a reverse proxy (Caddy, nginx): the client address and scheme come from X-Forwarded-*
 *   PUBLIC_ORIGIN   e.g. https://lab.example.com — the origin browsers must send with changes (else Host is used)
 *   DATA_KEY        the service's secret (32+ characters; node server/cli.js key:new): customers' e-mail addresses are kept only
 *                   as keyed hashes made with it, and backups are encrypted with it. Required in production; keep a copy
 *                   elsewhere (without it backups cannot be opened). A test environment makes DATA_DIR/data.key if unset
 *   BACKUP_HOUR     hour of the daily backup, local time (3); BACKUP_KEEP: how many daily copies to keep (7). Backups are
 *                   encrypted (lab-YYYYMMDD.sqlite.enc; node server/cli.js backup:open to read one)
 *   APP_ENV         production (default) | staging | development — a test environment says so on every page, is kept out
 *                   of search engines, and may have the demo shop (server/demo.js):
 *   DEMO_SEED       1: make the demo shop at start if it is missing (not with production)
 *   DEMO_RESET_HOUR reset the demo shop to its first state every day at this hour (not with production)
 *   OPERATOR_NAME, OPERATOR_ADDRESS, OPERATOR_REPRESENTATIVE, OPERATOR_EMAIL, DATA_LOCATION, INFRA_PROVIDER, COURT, FEES,
 *   SERVICE_NAME    filled into the terms and the privacy policy (legal/); an unset one is shown as unset
 *   MAIL            smtp | log (default): how the customer app's mails (address confirmation, password reset) go out.
 *                   log sends nothing: mails go to DATA_DIR/outbox.jsonl and, in a test environment, to /dev/mail
 *   SMTP_URL        with MAIL=smtp: smtps://user:pass@host:465 or smtp://user:pass@host:587 (STARTTLS required)
 *   DEV_MAIL_KEY    a test environment that can be reached from outside: /dev/mail opens only with ?key=<this>
 *   MAIL_FROM       the sender, e.g. "ボウリング ラボ <no-reply@lab.example.com>"
 */
"use strict";
const http = require("node:http");
const path = require("node:path");
const fs = require("node:fs");
const { open } = require("./db.js");
const { createApp, OPERATOR_FIELDS } = require("./app.js");
const { seedDemo } = require("./demo.js");
const { createMailer } = require("./mail.js");
const { loadKey, encryptFile } = require("./secrets.js");

const env = process.env;
const DATA_DIR = path.resolve(env.DATA_DIR || path.join(__dirname, "..", "data"));
const config = {
  signup: ["closed", "code", "open"].includes(env.SIGNUP) ? env.SIGNUP : env.SIGNUP_CODE ? "code" : "closed",
  signupCode: env.SIGNUP_CODE || "",
  secureCookie: env.COOKIE_SECURE !== "0",
  trustProxy: env.TRUST_PROXY === "1",
  publicOrigin: env.PUBLIC_ORIGIN || "",
  devMailKey: env.DEV_MAIL_KEY || "",
  env: ["staging", "development", "test"].includes(env.APP_ENV) ? env.APP_ENV : "production",
  backupDays: Math.max(1, +env.BACKUP_KEEP || 7),
  operator: Object.fromEntries([...Object.keys(OPERATOR_FIELDS), "SERVICE_NAME"].filter((k) => env[k]).map((k) => [k, env[k]]))
};
const TEST_ENV = config.env !== "production";
try { config.dataKey = loadKey({ env, dataDir: DATA_DIR, production: !TEST_ENV }); } catch (e) { console.error(e.message); process.exit(1); }
config.mailer = createMailer({ mode: env.MAIL === "smtp" ? "smtp" : "log", smtpUrl: env.SMTP_URL || "", from: env.MAIL_FROM || "", outbox: path.join(DATA_DIR, "outbox.jsonl"), keep: TEST_ENV });
const store = open(path.join(DATA_DIR, "lab.sqlite"));
const app = createApp({ store, root: path.resolve(__dirname, ".."), config });

const server = http.createServer(app.handle);
server.requestTimeout = 120000;
server.headersTimeout = 30000;
server.listen(+env.PORT || 8080, env.HOST || "0.0.0.0", () => {
  const a = server.address();
  console.log(`ボウリング ラボ: http://${a.address}:${a.port}  env=${config.env}  data=${DATA_DIR}  signup=${config.signup}  secureCookie=${config.secureCookie}`);
  const unset = Object.keys(OPERATOR_FIELDS).filter((k) => !config.operator[k]);
  if (config.mailer.mode !== "smtp" && !TEST_ENV) console.warn("警告: MAIL=smtp が設定されていないため、お客様への確認メール・再設定メールは送られません（data/outbox.jsonl に記録）");
  if (unset.length && !TEST_ENV) console.warn(`警告: 利用規約・プライバシーポリシーの項目が未設定です（${unset.join(", ")}）。公開前に .env で設定してください`);
});
if (TEST_ENV && env.DEMO_SEED === "1") seedDemo(store, { termsVersion: app.TERMS.version }).then((r) => r.created && console.log("デモ店を用意しました（店舗 ID demo）")).catch((e) => console.error("demo seed failed", e));

// daily backup: a consistent copy (VACUUM INTO), encrypted with DATA_KEY; the plain copy is removed at once. BACKUP_KEEP days
const KEEP = config.backupDays, HOUR = env.BACKUP_HOUR != null ? +env.BACKUP_HOUR : 3;
function backup() {
  const d = new Date(), day = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;
  const dir = path.join(DATA_DIR, "backups"), plain = path.join(dir, `.lab-${day}.tmp`);
  try {
    store.backupTo(plain);
    encryptFile(plain, path.join(dir, `lab-${day}.sqlite.enc`), config.dataKey);
    const all = fs.readdirSync(dir);
    for (const f of all.filter((f) => /^lab-\d{8}\.sqlite$/.test(f))) fs.unlinkSync(path.join(dir, f));   // unencrypted copies of earlier releases
    for (const f of all.filter((f) => /^lab-\d{8}\.sqlite\.enc$/.test(f)).sort().slice(0, -KEEP)) fs.unlinkSync(path.join(dir, f));
    console.log(`backup: lab-${day}.sqlite.enc`);
  } catch (e) { console.error("backup failed", e); }
  finally { try { fs.rmSync(plain, { force: true }); } catch (e) {} }
}
let lastBackupDay = null, lastResetDay = null;
setInterval(() => {
  app.sweep();
  const d = new Date();
  if (d.getHours() === HOUR && lastBackupDay !== d.toDateString()) { lastBackupDay = d.toDateString(); backup(); }
  if (TEST_ENV && env.DEMO_RESET_HOUR != null && env.DEMO_RESET_HOUR !== "" && d.getHours() === +env.DEMO_RESET_HOUR && lastResetDay !== d.toDateString()) {
    lastResetDay = d.toDateString();
    seedDemo(store, { reset: true, termsVersion: app.TERMS.version }).then(() => console.log("デモ店を初期状態に戻しました")).catch((e) => console.error("demo reset failed", e));
  }
}, 60 * 1000).unref();

function stop() { server.close(() => { store.close(); process.exit(0); }); setTimeout(() => process.exit(0), 5000).unref(); }
process.on("SIGTERM", stop);
process.on("SIGINT", stop);
