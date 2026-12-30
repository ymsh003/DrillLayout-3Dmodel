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
 *   BACKUP_HOUR     hour of the daily backup, local time (3); BACKUP_KEEP: how many daily copies to keep (14)
 */
"use strict";
const http = require("node:http");
const path = require("node:path");
const fs = require("node:fs");
const { open } = require("./db.js");
const { createApp } = require("./app.js");

const env = process.env;
const DATA_DIR = path.resolve(env.DATA_DIR || path.join(__dirname, "..", "data"));
const config = {
  signup: ["closed", "code", "open"].includes(env.SIGNUP) ? env.SIGNUP : env.SIGNUP_CODE ? "code" : "closed",
  signupCode: env.SIGNUP_CODE || "",
  secureCookie: env.COOKIE_SECURE !== "0",
  trustProxy: env.TRUST_PROXY === "1",
  publicOrigin: env.PUBLIC_ORIGIN || ""
};
const store = open(path.join(DATA_DIR, "lab.sqlite"));
const app = createApp({ store, root: path.resolve(__dirname, ".."), config });

const server = http.createServer(app.handle);
server.requestTimeout = 120000;
server.headersTimeout = 30000;
server.listen(+env.PORT || 8080, env.HOST || "0.0.0.0", () => {
  const a = server.address();
  console.log(`ボウリング ラボ: http://${a.address}:${a.port}  data=${DATA_DIR}  signup=${config.signup}  secureCookie=${config.secureCookie}`);
});

// daily backup (a consistent copy by VACUUM INTO), keeping BACKUP_KEEP days
const KEEP = Math.max(1, +env.BACKUP_KEEP || 14), HOUR = env.BACKUP_HOUR != null ? +env.BACKUP_HOUR : 3;
function backup() {
  const d = new Date(), day = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;
  const dir = path.join(DATA_DIR, "backups");
  try {
    store.backupTo(path.join(dir, `lab-${day}.sqlite`));
    const old = fs.readdirSync(dir).filter((f) => /^lab-\d{8}\.sqlite$/.test(f)).sort().slice(0, -KEEP);
    for (const f of old) fs.unlinkSync(path.join(dir, f));
    console.log(`backup: lab-${day}.sqlite`);
  } catch (e) { console.error("backup failed", e); }
}
let lastBackupDay = null;
setInterval(() => {
  app.sweep();
  const d = new Date();
  if (d.getHours() === HOUR && lastBackupDay !== d.toDateString()) { lastBackupDay = d.toDateString(); backup(); }
}, 60 * 1000).unref();

function stop() { server.close(() => { store.close(); process.exit(0); }); setTimeout(() => process.exit(0), 5000).unref(); }
process.on("SIGTERM", stop);
process.on("SIGINT", stop);
