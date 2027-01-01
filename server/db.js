/*
 * Storage of the service: one SQLite file (node:sqlite, WAL), every row tagged with its shop.
 *
 *   shops     a pro shop (tenant): its sign-in ID (code), name, idle time, whether it is stopped, which version of the
 *             terms it agreed to (when, by whom)
 *   users     accounts of a shop: name (unique in the shop), role master / general, PBKDF2 hash, lock state
 *   sessions  signed-in browsers: only the SHA-256 of the cookie token is kept; last input; admin mode start
 *   records   the shop's data as documents: kind (customers / balls / arsenal / patterns), id, JSON, revision,
 *             the shop's change sequence number (for the other devices to catch up), deleted flag (tombstone)
 *   audit     who did what, per shop (the IP address masked: server/secrets.js)
 *   customer_accounts  the customer app: one account per person, kept small on purpose: a keyed hash of the e-mail address
 *                      (server/secrets.js; the address itself is not kept), when it was confirmed and last used, which
 *                      version of the customer terms was agreed to, the main center. No password, name or phone (the
 *                      columns of earlier releases stay empty). Deleted by the customer, or after 2 years unused
 *   customer_requests  (earlier releases: a customer waiting for the center; no longer used, emptied at start)
 *                      (then deleted); 30 days at most (a new one is made when the app is opened). No name (the name columns
 *                      of an earlier release stay empty)
 *   customer_links     which customer record of which shop an account is (one per shop; a customer of two shops has two)
 *   customer_invites   one-time invite codes a shop gives a customer (only the SHA-256 is kept), with their expiry
 *   customer_codes     the 6-digit sign-in code last mailed to an address (both kept as hashes): 10 minutes, 5 tries, sends limited
 *   customer_signups   an address (its keyed hash) proven by a code but with no account yet: the ticket (SHA-256) to register
 *   customer_tokens    (no longer written: the earlier confirmation and reset links)
 *   customer_sessions  signed-in customer browsers (SHA-256 of the cookie token)
 *   customer_passkeys  a customer's passkeys: the credential id and its public key (no biometric data ever reaches us)
 */
"use strict";
const { DatabaseSync } = require("node:sqlite");
const fs = require("node:fs");
const path = require("node:path");

const SCHEMA = `
PRAGMA journal_mode = WAL;
PRAGMA secure_delete = ON;
PRAGMA foreign_keys = ON;
PRAGMA busy_timeout = 5000;
CREATE TABLE IF NOT EXISTS shops (
  id TEXT PRIMARY KEY, code TEXT NOT NULL UNIQUE, name TEXT NOT NULL, idle_min INTEGER NOT NULL DEFAULT 30,
  disabled INTEGER NOT NULL DEFAULT 0, seq INTEGER NOT NULL DEFAULT 0, created TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY, shop_id TEXT NOT NULL REFERENCES shops(id) ON DELETE CASCADE, name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('master','general')), salt TEXT NOT NULL, hash TEXT NOT NULL, iter INTEGER NOT NULL,
  disabled INTEGER NOT NULL DEFAULT 0, tries INTEGER NOT NULL DEFAULT 0, lock_until INTEGER NOT NULL DEFAULT 0,
  last_login TEXT, created TEXT NOT NULL, UNIQUE (shop_id, name));
CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, shop_id TEXT NOT NULL,
  created INTEGER NOT NULL, last_seen INTEGER NOT NULL, elevated_at INTEGER);
CREATE INDEX IF NOT EXISTS sessions_user ON sessions (user_id);
CREATE TABLE IF NOT EXISTS records (
  shop_id TEXT NOT NULL REFERENCES shops(id) ON DELETE CASCADE, kind TEXT NOT NULL, id TEXT NOT NULL, data TEXT,
  rev INTEGER NOT NULL, seq INTEGER NOT NULL, deleted INTEGER NOT NULL DEFAULT 0, updated_at TEXT NOT NULL, updated_by TEXT,
  PRIMARY KEY (shop_id, kind, id));
CREATE INDEX IF NOT EXISTS records_seq ON records (shop_id, seq);
CREATE TABLE IF NOT EXISTS audit (
  n INTEGER PRIMARY KEY AUTOINCREMENT, shop_id TEXT NOT NULL, at TEXT NOT NULL, by_name TEXT, action TEXT NOT NULL,
  detail TEXT, ip TEXT);
CREATE INDEX IF NOT EXISTS audit_shop ON audit (shop_id, n);
CREATE TABLE IF NOT EXISTS customer_accounts (
  id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, salt TEXT NOT NULL, hash TEXT NOT NULL, iter INTEGER NOT NULL,
  verified_at TEXT, disabled INTEGER NOT NULL DEFAULT 0, tries INTEGER NOT NULL DEFAULT 0, lock_until INTEGER NOT NULL DEFAULT 0,
  last_login TEXT, created TEXT NOT NULL, terms_version TEXT, terms_at TEXT,
  family_name TEXT NOT NULL DEFAULT '', given_name TEXT NOT NULL DEFAULT '', kana_family TEXT NOT NULL DEFAULT '',
  kana_given TEXT NOT NULL DEFAULT '', phone TEXT NOT NULL DEFAULT '', main_shop_id TEXT);
CREATE TABLE IF NOT EXISTS customer_requests (
  account_id TEXT NOT NULL REFERENCES customer_accounts(id) ON DELETE CASCADE, shop_id TEXT NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  created TEXT NOT NULL, declined_at TEXT, PRIMARY KEY (account_id, shop_id));
CREATE TABLE IF NOT EXISTS customer_links (
  account_id TEXT NOT NULL REFERENCES customer_accounts(id) ON DELETE CASCADE, shop_id TEXT NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  customer_id TEXT NOT NULL, created TEXT NOT NULL, PRIMARY KEY (account_id, shop_id), UNIQUE (shop_id, customer_id));
CREATE TABLE IF NOT EXISTS customer_invites (
  code_hash TEXT PRIMARY KEY, shop_id TEXT NOT NULL REFERENCES shops(id) ON DELETE CASCADE, customer_id TEXT NOT NULL,
  expires INTEGER NOT NULL, created TEXT NOT NULL, created_by TEXT);
CREATE INDEX IF NOT EXISTS customer_invites_c ON customer_invites (shop_id, customer_id);
CREATE TABLE IF NOT EXISTS customer_tokens (
  token_hash TEXT PRIMARY KEY, kind TEXT NOT NULL CHECK (kind IN ('verify','reset')),
  account_id TEXT NOT NULL REFERENCES customer_accounts(id) ON DELETE CASCADE, expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS customer_codes (
  email TEXT PRIMARY KEY, code_hash TEXT NOT NULL, expires INTEGER NOT NULL, tries INTEGER NOT NULL DEFAULT 0,
  sent_at INTEGER NOT NULL, sends INTEGER NOT NULL DEFAULT 1, sends_from INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS customer_signups (
  ticket_hash TEXT PRIMARY KEY, email TEXT NOT NULL, expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS customer_sessions (
  id TEXT PRIMARY KEY, account_id TEXT NOT NULL REFERENCES customer_accounts(id) ON DELETE CASCADE,
  created INTEGER NOT NULL, last_seen INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS customer_passkeys (
  id TEXT PRIMARY KEY, account_id TEXT NOT NULL REFERENCES customer_accounts(id) ON DELETE CASCADE,
  public_key TEXT NOT NULL, alg INTEGER NOT NULL, sign_count INTEGER NOT NULL DEFAULT 0, created TEXT NOT NULL, last_used TEXT);
CREATE INDEX IF NOT EXISTS customer_passkeys_a ON customer_passkeys (account_id);
`;

function open(file) {
  if (file !== ":memory:") fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec(SCHEMA);
  // columns added after the first release: added to an existing database at start
  const has = (t, c) => db.prepare(`PRAGMA table_info(${t})`).all().some((r) => r.name === c);
  for (const [t, c, def] of [["shops", "terms_version", "TEXT"], ["shops", "terms_at", "TEXT"], ["shops", "terms_by", "TEXT"], ["users", "perms", "TEXT NOT NULL DEFAULT ''"],
    ...["family_name", "given_name", "kana_family", "kana_given", "phone"].map((c) => ["customer_accounts", c, "TEXT NOT NULL DEFAULT ''"]), ["customer_accounts", "main_shop_id", "TEXT"], ["customer_requests", "no", "TEXT NOT NULL DEFAULT ''"],
    ...["family_name", "given_name", "kana_family", "kana_given"].map((c) => ["customer_requests", c, "TEXT NOT NULL DEFAULT ''"])])
    if (!has(t, c)) db.exec(`ALTER TABLE ${t} ADD COLUMN ${c} ${def}`);
  const q = new Map();
  /** Prepared statement, cached. */
  const st = (sql) => { let s = q.get(sql); if (!s) { s = db.prepare(sql); q.set(sql, s); } return s; };
  /** Runs fn in one write transaction (BEGIN IMMEDIATE: one writer at a time, no lost updates). */
  function tx(fn) {
    db.exec("BEGIN IMMEDIATE");
    try { const r = fn(); db.exec("COMMIT"); return r; } catch (e) { db.exec("ROLLBACK"); throw e; }
  }
  /** A consistent copy of the whole database (VACUUM INTO), for backups. */
  function backupTo(dest) {
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    if (fs.existsSync(dest)) fs.unlinkSync(dest);
    db.exec(`VACUUM INTO '${dest.replace(/'/g, "''")}'`);
  }
  return { db, st, tx, backupTo, close: () => db.close() };
}

module.exports = { open, SCHEMA };
