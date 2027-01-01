/*
 * The operator's tool (the people who run the service, not a shop's staff). Works on the database directly;
 * run it where the server runs (docker compose exec lab node server/cli.js …).
 *
 *   node server/cli.js shop:create <shop-id> <shop-name> <master-name> <password>
 *   node server/cli.js shop:list
 *   node server/cli.js shop:disable <shop-id> | shop:enable <shop-id>
 *   node server/cli.js user:reset <shop-id> <name> <new-password>     (a shop that lost its last master password)
 *   node server/cli.js shop:export <shop-id> <file>                   (all of a shop's data as JSON: handing it back at the end)
 *   node server/cli.js shop:delete <shop-id> --confirm                (the end of the contract: the shop and all its data)
 *   node server/cli.js backup <file>                                  (encrypted with DATA_KEY, as the daily backups)
 *   node server/cli.js backup:open <file.enc> <out.sqlite>            (decrypt a backup, to restore it; needs DATA_KEY)
 *   node server/cli.js key:new                                        (a new DATA_KEY to put in .env)
 *   node server/cli.js demo:reset                                     (test environments: the demo shop, as at first)
 */
"use strict";
const path = require("node:path");
const crypto = require("node:crypto");
const { open } = require("./db.js");
const { SHOP_RE } = require("./app.js");
const A = require("../js/auth.js");
const S = require("./secrets.js");

const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(__dirname, "..", "data"));
const store = open(path.join(DATA_DIR, "lab.sqlite"));
const { st, tx } = store;
const iso = () => new Date().toISOString();
const id = (p) => `${p}_${crypto.randomBytes(9).toString("base64url")}`;
async function hash(pw) { const salt = crypto.randomBytes(16).toString("base64"); return { salt, hash: await A.hashPassword(crypto.webcrypto.subtle, pw, salt, A.ITER) }; }
const shopOf = (code) => { const s = st("SELECT * FROM shops WHERE code = ?").get(String(code || "").toLowerCase()); if (!s) throw new Error(`店舗 ID ${code} はありません`); return s; };
const log = (shopId, action, detail) => st("INSERT INTO audit (shop_id, at, by_name, action, detail, ip) VALUES (?, ?, '運営者', ?, ?, '')").run(shopId, iso(), action, detail || "");

const cmds = {
  async "demo:reset"() {
    if ((process.env.APP_ENV || "production") === "production") throw new Error("デモ店は テスト環境（APP_ENV=staging か development）でだけ使えます");
    const { seedDemo } = require("./demo.js");
    const terms = JSON.parse(require("node:fs").readFileSync(path.join(__dirname, "..", "legal", "version.json"), "utf8"));
    await seedDemo(store, { reset: true, termsVersion: terms.version });
    console.log("デモ店を初期状態に戻しました（店舗 ID demo／店長 demo-master／スタッフ demo-staff）");
  },
  async "shop:create"(code, name, master, pw) {
    code = String(code || "").toLowerCase();
    if (!SHOP_RE.test(code)) throw new Error("店舗 ID は半角の英小文字・数字・ハイフンで 3〜32 文字");
    if (!name || !master) throw new Error("店名と管理者の名前を指定してください");
    if (String(pw || "").length < A.MIN_LEN.master) throw new Error(`パスワードは ${A.MIN_LEN.master} 文字以上`);
    const h = await hash(pw), sid = id("s");
    tx(() => {
      if (st("SELECT 1 FROM shops WHERE code = ?").get(code)) throw new Error("この店舗 ID はすでに使われています");
      st("INSERT INTO shops (id, code, name, created) VALUES (?, ?, ?, ?)").run(sid, code, name, iso());
      st("INSERT INTO users (id, shop_id, name, role, salt, hash, iter, created) VALUES (?, ?, ?, 'master', ?, ?, ?, ?)").run(id("u"), sid, master, h.salt, h.hash, A.ITER, iso());
      log(sid, "店舗と管理者を登録", name);
    });
    console.log(`作成しました: ${code}（${name}）管理者 ${master}`);
  },
  "shop:list"() {
    for (const s of st("SELECT s.code, s.name, s.disabled, s.created, s.terms_version, s.terms_at, (SELECT COUNT(*) FROM users u WHERE u.shop_id = s.id) AS users, (SELECT COUNT(*) FROM records r WHERE r.shop_id = s.id AND r.kind = 'customers' AND r.deleted = 0) AS customers FROM shops s ORDER BY s.created").all())
      console.log(`${s.code}\t${s.name}\tアカウント ${s.users}\tお客様 ${s.customers}\t${s.disabled ? "停止中" : "利用中"}\t${s.created.slice(0, 10)}\t規約 ${s.terms_version ? `第 ${s.terms_version} 版（${s.terms_at.slice(0, 10)}）` : "未同意"}`);
  },
  "shop:export"(code, file) {
    const s = shopOf(code);
    if (!file) throw new Error("書き出すファイルを指定してください");
    const out = { format: "bowling-lab-shop", version: 1, exportedAt: iso(), shop: { code: s.code, name: s.name }, customers: [], balls: [], arsenal: [], patterns: [] };
    for (const r of st("SELECT kind, data FROM records WHERE shop_id = ? AND deleted = 0 ORDER BY kind, id").all(s.id)) out[r.kind].push(JSON.parse(r.data));
    require("node:fs").writeFileSync(file, JSON.stringify(out, null, 2), { mode: 0o600 });
    log(s.id, "運営者が全データを書き出し", path.basename(file));
    console.log(`書き出しました: ${file}（お客様 ${out.customers.length} 件）。個人情報を含むので、渡した後は削除してください`);
  },
  "shop:delete"(code, confirm) {
    const s = shopOf(code);
    if (confirm !== "--confirm") throw new Error(`店舗 ${s.code}（${s.name}）のアカウントとデータをすべて削除します。実行するには --confirm を付けてください`);
    tx(() => { st("DELETE FROM audit WHERE shop_id = ?").run(s.id); st("DELETE FROM shops WHERE id = ?").run(s.id); });
    console.log(`削除しました: ${s.code}。バックアップからは保存期間（BACKUP_KEEP 日）の経過で消えます`);
  },
  "shop:disable"(code) { const s = shopOf(code); st("UPDATE shops SET disabled = 1 WHERE id = ?").run(s.id); st("DELETE FROM sessions WHERE shop_id = ?").run(s.id); log(s.id, "店舗の利用を停止"); console.log(`${s.code} を停止しました`); },
  "shop:enable"(code) { const s = shopOf(code); st("UPDATE shops SET disabled = 0 WHERE id = ?").run(s.id); log(s.id, "店舗の利用を再開"); console.log(`${s.code} を再開しました`); },
  async "user:reset"(code, name, pw) {
    const s = shopOf(code), u = st("SELECT * FROM users WHERE shop_id = ? AND name = ?").get(s.id, name);
    if (!u) throw new Error(`${name} というアカウントはありません`);
    if (String(pw || "").length < A.MIN_LEN[u.role]) throw new Error(`パスワードは ${A.MIN_LEN[u.role]} 文字以上`);
    const h = await hash(pw);
    st("UPDATE users SET salt = ?, hash = ?, iter = ?, tries = 0, lock_until = 0, disabled = 0 WHERE id = ?").run(h.salt, h.hash, A.ITER, u.id);
    st("DELETE FROM sessions WHERE user_id = ?").run(u.id);
    log(s.id, "パスワードを再設定（運営者）", name);
    console.log(`${s.code} の ${name} のパスワードを再設定しました`);
  },
  backup(file) {
    if (!file) throw new Error("保存先のファイルを指定してください");
    const key = S.loadKey({ dataDir: DATA_DIR, production: process.env.APP_ENV !== "staging" && process.env.APP_ENV !== "development" }), tmp = path.resolve(file) + ".tmp";
    try { store.backupTo(tmp); S.encryptFile(tmp, path.resolve(file), key); } finally { require("node:fs").rmSync(tmp, { force: true }); }
    console.log(`暗号化して保存しました: ${file}（開くには backup:open と同じ DATA_KEY が要ります）`);
  },
  "backup:open"(file, out) {
    if (!file || !out) throw new Error("node server/cli.js backup:open <暗号化したファイル> <書き出す .sqlite>");
    S.decryptFile(path.resolve(file), path.resolve(out), S.loadKey({ dataDir: DATA_DIR, production: process.env.APP_ENV !== "staging" && process.env.APP_ENV !== "development" }));
    console.log(`復号しました: ${out}`);
  },
  "key:new"() { console.log(S.newKey()); }
};

(async () => {
  const [cmd, ...args] = process.argv.slice(2);
  if (!cmds[cmd]) { console.log(Object.keys(cmds).join("\n")); process.exit(cmd ? 1 : 0); }
  try { await cmds[cmd](...args); } catch (e) { console.error(e.message); process.exitCode = 1; }
  store.close();
})();
