/*
 * The service's one secret (DATA_KEY) and what is made from it:
 *
 *   emailKey(mail)   a keyed hash (HMAC-SHA-256) of a normalized e-mail address: the customer app keeps this in place of the
 *                    address, so a copy of the database does not hold customers' addresses, and without the secret they
 *                    cannot be found by trying addresses either
 *   encryptFile / decryptFile   backups, encrypted with AES-256-GCM ("LABENC1", 12-byte IV, the data, 16-byte tag)
 *
 * DATA_KEY: any random string of 32 characters or more (node server/cli.js key:new makes one). In production it must be set
 * in the environment (.env), and kept somewhere else as well: without it, backups cannot be opened and customers must sign
 * up again. A test environment makes one in DATA_DIR/data.key when it is not set.
 */
"use strict";
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

const MAGIC = Buffer.from("LABENC1");

/** The 32-byte master key from DATA_KEY, or (test environments only) from DATA_DIR/data.key, made once. */
function loadKey({ env = process.env, dataDir, production }) {
  let raw = env.DATA_KEY || "";
  if (!raw) {
    if (production) throw new Error("DATA_KEY が設定されていません。node server/cli.js key:new で作り、.env に DATA_KEY=… と書いてください（別の安全な場所にも控えてください）");
    const f = path.join(dataDir, "data.key");
    if (!fs.existsSync(f)) { fs.mkdirSync(dataDir, { recursive: true }); fs.writeFileSync(f, newKey() + "\n", { mode: 0o600 }); }
    raw = fs.readFileSync(f, "utf8").trim();
  }
  if (raw.length < 32) throw new Error("DATA_KEY は 32 文字以上にしてください");
  return crypto.createHash("sha256").update(raw).digest();
}
const newKey = () => crypto.randomBytes(32).toString("base64url");
/** A key for one purpose, made from the master key (HKDF-SHA-256). */
const derive = (master, label) => Buffer.from(crypto.hkdfSync("sha256", master, Buffer.alloc(0), Buffer.from(label), 32));

/** emailKey(mail) for this master key: "h1:" + base64url HMAC of the address as given (normalize it first). */
function emailKeyer(master) {
  const k = derive(master, "lab/email/v1");
  return (mail) => "h1:" + crypto.createHmac("sha256", k).update(String(mail)).digest("base64url");
}

function encryptFile(src, dest, master) {
  const iv = crypto.randomBytes(12), c = crypto.createCipheriv("aes-256-gcm", derive(master, "lab/backup/v1"), iv);
  const body = Buffer.concat([c.update(fs.readFileSync(src)), c.final()]);
  fs.writeFileSync(dest, Buffer.concat([MAGIC, iv, body, c.getAuthTag()]), { mode: 0o600 });
}
function decryptFile(src, dest, master) {
  const b = fs.readFileSync(src);
  if (!b.subarray(0, MAGIC.length).equals(MAGIC)) throw new Error("暗号化したバックアップではありません");
  const iv = b.subarray(MAGIC.length, MAGIC.length + 12), tag = b.subarray(b.length - 16), body = b.subarray(MAGIC.length + 12, b.length - 16);
  const d = crypto.createDecipheriv("aes-256-gcm", derive(master, "lab/backup/v1"), iv);
  d.setAuthTag(tag);
  let out;
  try { out = Buffer.concat([d.update(body), d.final()]); } catch (e) { throw new Error("開けませんでした（DATA_KEY が違うか、ファイルが壊れています）"); }
  fs.writeFileSync(dest, out, { mode: 0o600 });
}

/** An IP address with its last part masked (IPv4 /24, IPv6 /48): enough to see where from, not who. */
function maskIp(ip) {
  const s = String(ip || "").replace(/^::ffff:/, "");
  if (!s) return "";
  if (/^\d+\.\d+\.\d+\.\d+$/.test(s)) return s.replace(/\.\d+$/, ".0");
  if (s.includes(":")) return s.split(":").slice(0, 3).join(":") + "::";
  return "";
}

module.exports = { loadKey, newKey, derive, emailKeyer, encryptFile, decryptFile, maskIp };
