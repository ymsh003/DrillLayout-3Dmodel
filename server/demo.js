/*
 * The demo shop of a test environment (APP_ENV=staging / development): a shop with a master and a staff account and
 * made-up customers (tests/fixtures/demo-shop.json), so a tester can sign in at once. seedDemo(store, { reset })
 * makes it if it is missing; with reset it is deleted and made again (staging resets it every night, server/index.js).
 * Never used with APP_ENV=production.
 */
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const A = require("../js/auth.js");

const DEMO = {
  code: "demo", name: "デモ店（テスト用）",
  users: [{ name: "店長", role: "master", password: "demo-master" }, { name: "スタッフ", role: "general", password: "demo-staff" }]
};
const FIXTURE = path.join(__dirname, "..", "tests", "fixtures", "demo-shop.json");
const iso = () => new Date().toISOString();
const id = (p) => `${p}_${crypto.randomBytes(9).toString("base64url")}`;

async function seedDemo(store, { reset = false, termsVersion = null } = {}) {
  const { st, tx } = store;
  const old = st("SELECT id FROM shops WHERE code = ?").get(DEMO.code);
  if (old && !reset) return { created: false };
  const hashes = [];
  for (const u of DEMO.users) {
    const salt = crypto.randomBytes(16).toString("base64");
    hashes.push({ salt, hash: await A.hashPassword(crypto.webcrypto.subtle, u.password, salt, A.ITER) });
  }
  let data = {};
  try { data = JSON.parse(fs.readFileSync(FIXTURE, "utf8")); } catch (e) { /* no fixture: an empty shop */ }
  tx(() => {
    if (old) {   // ON DELETE CASCADE removes its accounts, sessions and records
      st("DELETE FROM audit WHERE shop_id = ?").run(old.id);
      st("DELETE FROM shops WHERE id = ?").run(old.id);
    }
    const sid = id("s");
    st("INSERT INTO shops (id, code, name, created, terms_version, terms_at, terms_by) VALUES (?, ?, ?, ?, ?, ?, ?)")
      .run(sid, DEMO.code, DEMO.name, iso(), termsVersion, termsVersion ? iso() : null, termsVersion ? "運営者（デモ）" : null);
    DEMO.users.forEach((u, i) => st("INSERT INTO users (id, shop_id, name, role, salt, hash, iter, created) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
      .run(id("u"), sid, u.name, u.role, hashes[i].salt, hashes[i].hash, A.ITER, iso()));
    let seq = 0;
    for (const kind of ["customers", "balls", "arsenal", "patterns"]) {
      for (const rec of data[kind] || []) {
        if (!rec || !rec.id) continue;
        st("INSERT INTO records (shop_id, kind, id, data, rev, seq, deleted, updated_at, updated_by) VALUES (?, ?, ?, ?, 1, ?, 0, ?, '運営者（デモ）')")
          .run(sid, kind, rec.id, JSON.stringify(rec), ++seq, iso());
      }
    }
    st("UPDATE shops SET seq = ? WHERE id = ?").run(seq, sid);
    st("INSERT INTO audit (shop_id, at, by_name, action, detail, ip) VALUES (?, ?, '運営者', ?, ?, '')").run(sid, iso(), "デモ店を用意", reset ? "初期状態に戻しました" : "");
  });
  return { created: true };
}

module.exports = { seedDemo, DEMO };
