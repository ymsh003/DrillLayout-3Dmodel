/*
 * The service's HTTP handler: the app's static files and the JSON API under /api. No dependencies beyond Node 22.
 *
 * Security (OWASP ASVS / cheat sheets: Session Management, Authentication, CSRF, HTTP Headers):
 *  - Sessions: a random 256-bit token in an HttpOnly, SameSite=Strict cookie (Secure behind HTTPS); the database keeps
 *    only its SHA-256. A session ends after the shop's idle time without requests, after 12 hours in all, and on sign-out.
 *  - Passwords: PBKDF2-SHA-256, 210,000 iterations, 16-byte salt (js/auth.js, shared with the device mode); five wrong
 *    tries lock the account for 30 s; at most 30 sign-in attempts per IP address in 15 minutes. A failed sign-in does
 *    not say whether the shop, the name or the password was wrong.
 *  - Roles are checked here, not only in the page: master-only actions (js/auth.js MASTER_ONLY) and, for the admin
 *    page's actions (ADMIN_PAGE), admin mode — the password typed again within 10 minutes of the last admin input.
 *  - CSRF: changes need the custom header X-Lab: 1 (a cross-site form or fetch cannot send it without a CORS
 *    preflight, which this server never allows) and, when the browser sends Origin, the site's own origin.
 *  - Every row belongs to one shop and every query is limited to the session's shop.
 *  - Headers: Content-Security-Policy (scripts only from this site, inline scripts by hash), nosniff, no referrer,
 *    frame-ancestors 'none', HSTS behind HTTPS, no caching of the API and the page.
 */
"use strict";
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const A = require("../js/auth.js");
const { installCustomerApi } = require("./customer-api.js");
const { emailKeyer, maskIp } = require("./secrets.js");
const { createMailer } = require("./mail.js");

const KINDS = new Set(["customers", "balls", "arsenal", "patterns", "stock"]);
/** Staff permissions are kept as a comma-separated list. */
const permsIn = (txt) => A.permsOf(String(txt || "").split(",").filter(Boolean));
const ID_RE = /^[A-Za-z0-9_.:-]{1,80}$/;
const SHOP_RE = /^[a-z0-9][a-z0-9-]{2,31}$/;
const ELEV_MS = A.ELEV_MS, MAX_TRIES = 5, LOCK_MS = 30000, ABS_MS = 12 * 3600 * 1000;
const LIMIT_JSON = 8 * 1024 * 1024, LIMIT_IMPORT = 64 * 1024 * 1024, LIMIT_RECORD = 1024 * 1024;
const COOKIE = "lab_sid";
const BLANK_CUSTOMER_KEYS = ["familyName", "givenName", "kanaFamily", "kanaGiven", "kana", "code", "phone", "email", "notes"];

const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".json": "application/json", ".png": "image/png", ".svg": "image/svg+xml", ".gz": "application/gzip", ".wasm": "application/wasm", ".ico": "image/x-icon" };
/** What the browser may load: the app and nothing else (no server code, tests, notes, data files or dotfiles). */
const STATIC_TOP = new Set(["index.html", "admin.html", "ball-motion.js", "lane-sim.js", "kegel-patterns.js", "oil-pattern-difficulty.js", "pdf-import.js"]);
const STATIC_DIRS = new Set(["css", "js", "vendor", "legal"]);
/** What the legal pages (legal/*.html) fill in: {{KEY}} ← config.operator[key], from the environment (server/index.js). */
const OPERATOR_FIELDS = { OPERATOR_NAME: "運営者の名称", OPERATOR_ADDRESS: "運営者の住所", OPERATOR_REPRESENTATIVE: "代表者の氏名",
  OPERATOR_EMAIL: "お問い合わせ先", DATA_LOCATION: "サーバーの所在国・地域", INFRA_PROVIDER: "サーバーの提供事業者",
  COURT: "管轄裁判所", FEES: "料金と支払方法" };

class HttpError extends Error { constructor(status, message) { super(message); this.status = status; } }
const bad = (m) => new HttpError(400, m);
const now = () => Date.now();
const iso = () => new Date().toISOString();
const sha = (s) => crypto.createHash("sha256").update(s).digest("hex");
const newId = (p) => `${p}_${crypto.randomBytes(9).toString("base64url")}`;

/**
 * createApp({ store (server/db.js), root (the app's files), config }) → { handle(req, res), ... }.
 * config: { signup: "closed" | "code" | "open", signupCode, secureCookie, trustProxy, publicOrigin, clock,
 *           dataKey: the 32-byte master key (server/secrets.js; a random one for this process when absent, as in tests) }
 */
function createApp({ store, root, config = {} }) {
  const { st, tx } = store;
  const clock = config.clock || now;
  const subtle = crypto.webcrypto.subtle;
  const cfg = { signup: "closed", secureCookie: true, trustProxy: false, env: "production", backupDays: 7, operator: {}, ...config };
  const emailKey = emailKeyer(cfg.dataKey || crypto.randomBytes(32));
  const ENV_LABEL = { staging: "テスト環境", development: "開発環境", test: "テスト環境" }[cfg.env] || "";
  // the version of the terms and the privacy policy (legal/version.json): a shop agrees to each version, recorded
  const TERMS = (() => { try { return JSON.parse(fs.readFileSync(path.join(root, "legal", "version.json"), "utf8")); } catch (e) { return { version: "0", established: "", effective: "" }; } })();
  const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const jpDate = (d) => (/^\d{4}-\d{2}-\d{2}$/.test(d || "") ? `${+d.slice(0, 4)}年${+d.slice(5, 7)}月${+d.slice(8, 10)}日` : esc(d));
  /** Fills a legal page. A value the operator has not set is shown as such (highlighted), never left blank. */
  function fillLegal(html, s) {
    const op = cfg.operator || {};
    const vals = { SERVICE_NAME: esc(op.SERVICE_NAME || "ボウリング ラボ"), TERMS_VERSION: esc(TERMS.version), TERMS_ESTABLISHED: jpDate(TERMS.established),
      TERMS_EFFECTIVE: jpDate(TERMS.effective), CT_VERSION: esc((TERMS.customer || {}).version || ""), CT_ESTABLISHED: jpDate((TERMS.customer || {}).established), CT_EFFECTIVE: jpDate((TERMS.customer || {}).effective), BACKUP_DAYS: esc(cfg.backupDays), SHOP_NAME: s ? esc(s.shop.name) : "〔店舗名〕" };
    for (const [k, label] of Object.entries(OPERATOR_FIELDS)) vals[k] = op[k] ? esc(op[k]) : `<span class="unset">〔未設定：${label}〕</span>`;
    let out = html.replace(/\{\{([A-Z_]+)\}\}/g, (m, k) => (k in vals ? vals[k] : m));
    if (ENV_LABEL) out = out.replace("<main>", `<main>\n<p class="unset noprint">${ENV_LABEL}：この文書は確認用です</p>`);
    return out;
  }

  // ------------------------------------------------------------------ static files and the page's policy
  const indexPath = path.join(root, "index.html");
  let page = null;   // index.html with the service marker, and the hashes of its inline scripts for the CSP
  function loadPage() {
    const html = fs.readFileSync(indexPath, "utf8");
    const hashes = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => `'sha256-${crypto.createHash("sha256").update(m[1]).digest("base64")}'`);
    let out = html.replace("<head>", `<head>\n  <meta name="lab-service" content="1">${ENV_LABEL ? `\n  <meta name="lab-env" content="${esc(ENV_LABEL)}">\n  <meta name="robots" content="noindex">` : ""}`);
    if (ENV_LABEL) out = out.replace(/<title>([^<]*)<\/title>/, `<title>［${ENV_LABEL}］$1</title>`);
    return { html: out, csp: csp(hashes) };
  }
  function csp(hashes) {
    return ["default-src 'self'", `script-src 'self' ${hashes.join(" ")} 'wasm-unsafe-eval'`, "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: blob: https://assets.1.commercebuild.com https://brunswickbowling.nyc3.cdn.digitaloceanspaces.com https://dv8bowling.nyc3.cdn.digitaloceanspaces.com https://radicalbowling.nyc3.cdn.digitaloceanspaces.com https://cdn.shopify.com https://hammerbowling.com https://ebonite.com https://trackbowling.com https://columbia300.com", "font-src 'self'", "connect-src 'self'", "worker-src 'self' blob:", "object-src 'none'",
      "base-uri 'none'", "form-action 'self'", "frame-ancestors 'none'"].join("; ");
  }
  function baseHeaders(res) {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Cross-Origin-Opener-Policy", "same-origin");
    res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=()");
    if (cfg.secureCookie) res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
    if (ENV_LABEL) res.setHeader("X-Robots-Tag", "noindex, nofollow");   // test environments stay out of search engines
  }
  function serveStatic(req, res, url) {
    let p = decodeURIComponent(url.pathname);
    if (p === "/" || p === "") p = "/index.html";
    const parts = p.split("/").filter(Boolean);
    const ok = parts.length && !parts.some((s) => s.startsWith(".") || s === "..")
      && (parts.length === 1 ? STATIC_TOP.has(parts[0]) : STATIC_DIRS.has(parts[0]));
    const file = path.join(root, ...parts);
    if (!ok || !file.startsWith(root + path.sep)) throw new HttpError(404, "見つかりません");
    if (parts.length === 1 && parts[0] === "admin.html") {   // the admin page's own address (its redirect script is for static hosts)
      res.writeHead(302, { Location: "/#admin", "Cache-Control": "no-store" });
      return res.end();
    }
    if (parts.length === 1 && parts[0] === "index.html") {
      if (!page || cfg.reloadPage) page = loadPage();
      res.setHeader("Content-Security-Policy", page.csp);
      res.setHeader("Cache-Control", "no-store");
      res.writeHead(200, { "Content-Type": MIME[".html"] });
      return res.end(req.method === "HEAD" ? undefined : page.html);
    }
    if (parts[0] === "legal" && parts.length === 2 && parts[1].endsWith(".html")) {
      let html; try { html = fs.readFileSync(file, "utf8"); } catch (e) { throw new HttpError(404, "見つかりません"); }
      if (!page) page = loadPage();
      res.setHeader("Content-Security-Policy", page.csp);
      res.setHeader("Cache-Control", "no-store");
      res.writeHead(200, { "Content-Type": MIME[".html"] });
      return res.end(req.method === "HEAD" ? undefined : fillLegal(html, parts[1] === "shop-notice.html" ? sessionOf(req) : null));
    }
    let stat; try { stat = fs.statSync(file); } catch (e) { throw new HttpError(404, "見つかりません"); }
    if (!stat.isFile()) throw new HttpError(404, "見つかりません");
    if (!page) page = loadPage();
    res.setHeader("Content-Security-Policy", page.csp);
    res.setHeader("Cache-Control", "public, max-age=300");
    res.writeHead(200, { "Content-Type": MIME[path.extname(file)] || "application/octet-stream", "Content-Length": stat.size });
    if (req.method === "HEAD") return res.end();
    fs.createReadStream(file).pipe(res);
  }

  // ------------------------------------------------------------------ helpers
  const ipOf = (req) => (cfg.trustProxy && req.headers["x-forwarded-for"] ? String(req.headers["x-forwarded-for"]).split(",")[0].trim() : req.socket.remoteAddress || "");
  function readJson(req, limit = LIMIT_JSON) {
    return new Promise((resolve, reject) => {
      let n = 0; const chunks = [];
      req.on("data", (c) => { n += c.length; if (n > limit) { reject(new HttpError(413, "データが大きすぎます")); req.destroy(); } else chunks.push(c); });
      req.on("end", () => { if (!n) return resolve({}); try { resolve(JSON.parse(Buffer.concat(chunks).toString("utf8"))); } catch (e) { reject(bad("JSON の形式が正しくありません")); } });
      req.on("error", reject);
    });
  }
  function send(res, status, body, headers = {}) {
    res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...headers });
    res.end(JSON.stringify(body));
  }
  function cookieOf(req) {
    const m = String(req.headers.cookie || "").match(new RegExp(`(?:^|;\\s*)${COOKIE}=([A-Za-z0-9_-]{20,})`));
    return m ? m[1] : null;
  }
  const setCookie = (token) => `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Strict${cfg.secureCookie ? "; Secure" : ""}`;
  const clearCookie = () => `${COOKIE}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0${cfg.secureCookie ? "; Secure" : ""}`;
  function expectedOrigin(req) {
    if (cfg.publicOrigin) return cfg.publicOrigin.replace(/\/$/, "");
    const proto = cfg.trustProxy && req.headers["x-forwarded-proto"] ? String(req.headers["x-forwarded-proto"]).split(",")[0].trim() : (req.socket.encrypted ? "https" : "http");
    return `${proto}://${req.headers.host}`;
  }
  function checkCsrf(req) {
    if (req.headers["x-lab"] !== "1") throw new HttpError(403, "この要求は受け付けられません");
    const o = req.headers.origin;
    if (o && o !== expectedOrigin(req)) throw new HttpError(403, "この要求は受け付けられません");
  }
  function audit(shopId, by, action, detail, ip) {
    st("INSERT INTO audit (shop_id, at, by_name, action, detail, ip) VALUES (?, ?, ?, ?, ?, ?)").run(shopId, iso(), by || "", action, detail || "", maskIp(ip));   // the address is kept masked (where from, not who)
  }
  const pubUser = (u) => ({ id: u.id, name: u.name, role: u.role, perms: permsIn(u.perms), disabled: !!u.disabled, lastLogin: u.last_login || "", created: u.created });
  const pubShop = (s) => ({ code: s.code, name: s.name, idleMin: s.idle_min });
  const checkName = (n) => { const s = String(n || "").trim(); if (!s) throw bad("名前を入れてください"); if (s.length > 40) throw bad("名前は 40 文字までにしてください"); return s; };
  const checkPw = (pw, role) => { const s = String(pw || ""); if (s.length < A.MIN_LEN[role]) throw bad(`パスワードは ${A.MIN_LEN[role]} 文字以上にしてください`); if (s.length > 200) throw bad("パスワードが長すぎます"); return s; };
  async function hashPw(pw) { const salt = crypto.randomBytes(16).toString("base64"); return { salt, iter: A.ITER, hash: await A.hashPassword(subtle, pw, salt, A.ITER) }; }
  async function pwOk(u, pw) { const h = await A.hashPassword(subtle, String(pw || ""), u.salt, u.iter); return h.length === u.hash.length && crypto.timingSafeEqual(Buffer.from(h), Buffer.from(u.hash)); }

  // per-IP limit on sign-in attempts (in memory; one server process)
  const tries = new Map();
  function limitIp(ip) {
    const t = clock(), e = tries.get(ip);
    if (!e || t > e.reset) { tries.set(ip, { n: 1, reset: t + 15 * 60000 }); return; }
    if (++e.n > 30) throw new HttpError(429, "サインインの試行が多すぎます。しばらく待ってからもう一度お試しください");
  }

  /** The session of the request, or null. Ends idle and too-old sessions; marks input. */
  function sessionOf(req) {
    const token = cookieOf(req); if (!token) return null;
    const id = sha(token);
    const s = st("SELECT s.*, u.name, u.role, u.perms, u.disabled AS udis, sh.code, sh.name AS shop_name, sh.idle_min, sh.disabled AS sdis, sh.terms_version, sh.terms_at, sh.terms_by FROM sessions s JOIN users u ON u.id = s.user_id JOIN shops sh ON sh.id = s.shop_id WHERE s.id = ?").get(id);
    if (!s) return null;
    const t = clock();
    if (s.udis || s.sdis || t - s.last_seen > s.idle_min * 60000 || t - s.created > ABS_MS) { st("DELETE FROM sessions WHERE id = ?").run(id); return null; }
    if (t - s.last_seen > 15000) st("UPDATE sessions SET last_seen = ? WHERE id = ?").run(t, id);
    return { id, userId: s.user_id, shopId: s.shop_id, user: { id: s.user_id, name: s.name, role: s.role, perms: permsIn(s.perms) }, shop: { code: s.code, name: s.shop_name, idleMin: s.idle_min }, elevatedAt: s.elevated_at,
      terms: { version: s.terms_version || null, at: s.terms_at || null, by: s.terms_by || null } };
  }
  const elevated = (s) => !!s && s.user.role === "master" && !!s.elevatedAt && clock() - s.elevatedAt < ELEV_MS;
  function need(s, perm) {
    if (!s) throw new HttpError(401, "サインインしてください");
    if (!A.can(s.user, perm)) throw new HttpError(403, A.denyText(perm));
    if (A.ADMIN_PAGE[perm]) {
      if (!elevated(s)) throw new HttpError(403, "管理者ページでパスワードを入れ直してください");
      st("UPDATE sessions SET elevated_at = ? WHERE id = ?").run(clock(), s.id);   // input on the admin page keeps it open
    }
  }
  function startSession(res, u, shopId, admin) {
    const token = crypto.randomBytes(32).toString("base64url"), t = clock();
    st("INSERT INTO sessions (id, user_id, shop_id, created, last_seen, elevated_at) VALUES (?, ?, ?, ?, ?, ?)").run(sha(token), u.id, shopId, t, t, admin ? t : null);
    st("UPDATE users SET last_login = ?, tries = 0, lock_until = 0 WHERE id = ?").run(iso(), u.id);
    res.setHeader("Set-Cookie", setCookie(token));
  }
  function me(s) {
    return { user: s.user, shop: s.shop, elevatedLeft: elevated(s) ? ELEV_MS - (clock() - s.elevatedAt) : 0, elevMs: ELEV_MS,
      terms: { current: TERMS.version, effective: TERMS.effective, agreed: s.terms.version, agreedAt: s.terms.at, agreedBy: s.terms.by } };
  }

  // ------------------------------------------------------------------ data
  function nextSeq(shopId) { st("UPDATE shops SET seq = seq + 1 WHERE id = ?").run(shopId); return st("SELECT seq FROM shops WHERE id = ?").get(shopId).seq; }
  const isBlankCustomer = (d) => !!d && BLANK_CUSTOMER_KEYS.every((k) => !String(d[k] ?? "").trim());
  function allData(shopId) {
    const out = { customers: [], balls: [], arsenal: [], patterns: [], stock: [] }, revs = {};
    for (const r of st("SELECT kind, id, data, rev FROM records WHERE shop_id = ? AND deleted = 0 ORDER BY kind, id").all(shopId)) {
      out[r.kind].push(JSON.parse(r.data)); revs[`${r.kind}:${r.id}`] = r.rev;
    }
    return { data: out, revs, seq: st("SELECT seq FROM shops WHERE id = ?").get(shopId).seq };
  }
  /**
   * What only a granted account may change, checked here as well as in the page: an arsenal ball's drill layout once
   * it exists (a new ball starts from the customer's favourite), and the stock's balls, USBC No. and prices
   * (reserving and selling a ball only moves its status).
   */
  const LAYOUT_KEYS = ["drill", "pinPap", "val"], STOCK_KEYS = ["ballKey", "ballId", "weightLb", "serial", "cost", "price"];
  function guardWrite(s, kind, before, after) {
    if (kind === "arsenal" && before && LAYOUT_KEYS.some((k) => +before[k] !== +after[k])) need(s, "layout.confirm");
    if (kind === "arsenal" && before && after && before.status === "planned" && after.status === "owned") need(s, "layout.confirm");   // drilled
    if (kind === "stock" && (!before || STOCK_KEYS.some((k) => JSON.stringify(before[k] ?? null) !== JSON.stringify(after[k] ?? null)))) need(s, "stock.manage");
  }
  /** Applies changes [{kind, id, data | deleted, baseRev}] for a session. A change whose baseRev is not the stored one
   *  is not applied: it comes back in conflicts with the stored version, for the page to take. */
  function applyChanges(s, changes, ip) {
    if (!Array.isArray(changes)) throw bad("changes がありません");
    if (changes.length > 5000) throw bad("一度に送れる変更は 5000 件までです");
    return tx(() => {
      const applied = [], conflicts = [];
      let seq = null, delC = 0, delB = 0;
      for (const c of changes) {
        if (!c || !KINDS.has(c.kind) || !ID_RE.test(String(c.id))) throw bad("データの種類か ID が正しくありません");
        const cur = st("SELECT data, rev, deleted FROM records WHERE shop_id = ? AND kind = ? AND id = ?").get(s.shopId, c.kind, c.id);
        const curRev = cur ? cur.rev : 0;
        if ((c.baseRev ?? 0) !== curRev) { conflicts.push({ kind: c.kind, id: c.id, rev: curRev, data: cur && !cur.deleted ? JSON.parse(cur.data) : null }); continue; }
        if (c.deleted) {
          if (!cur || cur.deleted) { applied.push({ kind: c.kind, id: c.id, rev: curRev }); continue; }
          const d = JSON.parse(cur.data);
          if (c.kind === "customers" && !isBlankCustomer(d)) { need(s, "customers.delete"); delC++; }
          if (c.kind === "balls") { need(s, "balls.delete"); delB++; }
          if (c.kind === "stock" && d.status === "stock") need(s, "stock.manage");
          seq = nextSeq(s.shopId);
          st("UPDATE records SET data = NULL, deleted = 1, rev = ?, seq = ?, updated_at = ?, updated_by = ? WHERE shop_id = ? AND kind = ? AND id = ?").run(curRev + 1, seq, iso(), s.user.name, s.shopId, c.kind, c.id);
          if (c.kind === "customers") {   // a deleted customer leaves no app link or invite behind
            st("DELETE FROM customer_links WHERE shop_id = ? AND customer_id = ?").run(s.shopId, c.id);
            st("DELETE FROM customer_invites WHERE shop_id = ? AND customer_id = ?").run(s.shopId, c.id);
          }
          applied.push({ kind: c.kind, id: c.id, rev: curRev + 1 });
        } else {
          if (!c.data || typeof c.data !== "object" || c.data.id !== c.id) throw bad("データの中身が正しくありません");
          guardWrite(s, c.kind, cur && !cur.deleted ? JSON.parse(cur.data) : null, c.data);
          const json = JSON.stringify(c.data);
          if (json.length > LIMIT_RECORD) throw new HttpError(413, "1 件のデータが大きすぎます");
          seq = nextSeq(s.shopId);
          st(`INSERT INTO records (shop_id, kind, id, data, rev, seq, deleted, updated_at, updated_by) VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?)
              ON CONFLICT (shop_id, kind, id) DO UPDATE SET data = excluded.data, rev = excluded.rev, seq = excluded.seq, deleted = 0, updated_at = excluded.updated_at, updated_by = excluded.updated_by`)
            .run(s.shopId, c.kind, c.id, json, curRev + 1, seq, iso(), s.user.name);
          applied.push({ kind: c.kind, id: c.id, rev: curRev + 1 });
        }
      }
      if (delC) audit(s.shopId, s.user.name, "お客様を削除", `${delC} 件`, ip);
      if (delB) audit(s.shopId, s.user.name, "登録したボールを削除", `${delB} 件`, ip);
      return { applied, conflicts, seq: st("SELECT seq FROM shops WHERE id = ?").get(s.shopId).seq };
    });
  }

  // ------------------------------------------------------------------ routes
  const routes = [];
  const route = (method, re, fn, { auth = true, csrf = method !== "GET" } = {}) => routes.push({ method, re, fn, auth, csrf });

  route("GET", /^\/api\/health$/, () => ({ ok: true }), { auth: false });
  route("GET", /^\/api\/config$/, () => ({ signup: cfg.signup, elevMs: ELEV_MS, env: ENV_LABEL, terms: { version: TERMS.version, effective: TERMS.effective }, customerTerms: TERMS.customer || null, devMail: !!ENV_LABEL && mailer.mode === "log" }), { auth: false });
  /** A master agrees to the current terms (after a new version, or for a shop the operator created). Recorded. */
  route("POST", /^\/api\/terms\/agree$/, async ({ req, s, ip }) => {
    if (s.user.role !== "master") throw new HttpError(403, "利用規約への同意は管理者が行います");
    const b = await readJson(req);
    if (String(b.version || "") !== TERMS.version) throw new HttpError(409, "利用規約が更新されています。ページを読み込み直してください");
    const at = iso();
    st("UPDATE shops SET terms_version = ?, terms_at = ?, terms_by = ? WHERE id = ?").run(TERMS.version, at, s.user.name, s.shopId);
    audit(s.shopId, s.user.name, "利用規約とプライバシーポリシーに同意", `第 ${TERMS.version} 版`, ip);
    s.terms = { version: TERMS.version, at, by: s.user.name };
    return me(s);
  });

  route("POST", /^\/api\/signup$/, async ({ req, res, ip }) => {
    if (cfg.signup === "closed") throw new HttpError(403, "新しい店舗の登録は受け付けていません。運営者にお問い合わせください");
    const b = await readJson(req);
    if (cfg.signup === "code" && (!cfg.signupCode || String(b.signupCode || "") !== cfg.signupCode)) throw new HttpError(403, "登録コードが違います");
    limitIp(ip);
    const code = String(b.shopCode || "").trim().toLowerCase();
    if (!SHOP_RE.test(code)) throw bad("店舗 ID は半角の英小文字・数字・ハイフンで 3〜32 文字にしてください");
    const shopName = String(b.shopName || "").trim().slice(0, 60); if (!shopName) throw bad("店名を入れてください");
    const name = checkName(b.name), pw = checkPw(b.password, "master");
    if (b.agree !== true || String(b.termsVersion || "") !== TERMS.version) throw bad("利用規約とプライバシーポリシーを確認し、同意してください");
    const h = await hashPw(pw);
    const shopId = newId("s"), userId = newId("u");
    tx(() => {
      if (st("SELECT 1 FROM shops WHERE code = ?").get(code)) throw new HttpError(409, "この店舗 ID はすでに使われています");
      st("INSERT INTO shops (id, code, name, created, terms_version, terms_at, terms_by) VALUES (?, ?, ?, ?, ?, ?, ?)").run(shopId, code, shopName, iso(), TERMS.version, iso(), name);
      st("INSERT INTO users (id, shop_id, name, role, salt, hash, iter, created) VALUES (?, ?, ?, 'master', ?, ?, ?, ?)").run(userId, shopId, name, h.salt, h.hash, h.iter, iso());
      audit(shopId, name, "店舗と管理者を登録", shopName, ip);
      audit(shopId, name, "利用規約とプライバシーポリシーに同意", `第 ${TERMS.version} 版`, ip);
    });
    startSession(res, { id: userId }, shopId, true);
    return { ok: true };
  }, { auth: false });

  route("POST", /^\/api\/login$/, async ({ req, res, ip }) => {
    limitIp(ip);
    const b = await readJson(req);
    const code = String(b.shopCode || "").trim().toLowerCase(), name = String(b.name || "").trim();
    const fail = new HttpError(401, "店舗 ID・名前・パスワードのどれかが違います");
    const shop = st("SELECT * FROM shops WHERE code = ?").get(code);
    const u = shop && st("SELECT * FROM users WHERE shop_id = ? AND name = ?").get(shop.id, name);
    if (!u) { await A.hashPassword(subtle, "x", "AAAAAAAAAAAAAAAAAAAAAA==", A.ITER); throw fail; }   // same time as a real check
    if (shop.disabled) throw new HttpError(403, "この店舗は利用を停止しています。運営者にお問い合わせください");
    if (u.disabled) throw new HttpError(403, "このアカウントは使えません");
    if (u.lock_until && clock() < u.lock_until) throw new HttpError(429, `続けて間違えたため、${Math.ceil((u.lock_until - clock()) / 1000)} 秒待ってください`);
    if (b.admin && u.role !== "master") throw new HttpError(403, "管理者のアカウントではありません");
    if (!(await pwOk(u, b.password))) {
      const n = u.tries + 1;
      if (n >= MAX_TRIES) { st("UPDATE users SET tries = 0, lock_until = ? WHERE id = ?").run(clock() + LOCK_MS, u.id); audit(shop.id, u.name, "サインインの失敗が続いたため一時ロック", "", ip); }
      else st("UPDATE users SET tries = ? WHERE id = ?").run(n, u.id);
      throw fail;
    }
    startSession(res, u, shop.id, !!b.admin);
    audit(shop.id, u.name, b.admin ? "管理者ページからサインイン" : "サインイン", "", ip);
    return { ok: true };
  }, { auth: false });

  route("POST", /^\/api\/logout$/, ({ s, res, ip }) => {
    if (s) { st("DELETE FROM sessions WHERE id = ?").run(s.id); audit(s.shopId, s.user.name, "サインアウト", "", ip); }
    res.setHeader("Set-Cookie", clearCookie());
    return { ok: true };
  }, { auth: false });

  route("GET", /^\/api\/me$/, ({ s }) => me(s));
  route("POST", /^\/api\/touch$/, ({ s }) => { st("UPDATE sessions SET last_seen = ? WHERE id = ?").run(clock(), s.id); return me(s); });

  route("POST", /^\/api\/elevate$/, async ({ req, s, ip }) => {
    if (s.user.role !== "master") throw new HttpError(403, "管理者のアカウントでサインインしてください");
    const b = await readJson(req), u = st("SELECT * FROM users WHERE id = ?").get(s.userId);
    if (u.lock_until && clock() < u.lock_until) throw new HttpError(429, `続けて間違えたため、${Math.ceil((u.lock_until - clock()) / 1000)} 秒待ってください`);
    if (!(await pwOk(u, b.password))) {
      const n = u.tries + 1;
      if (n >= MAX_TRIES) st("UPDATE users SET tries = 0, lock_until = ? WHERE id = ?").run(clock() + LOCK_MS, u.id); else st("UPDATE users SET tries = ? WHERE id = ?").run(n, u.id);
      throw new HttpError(401, "パスワードが違います");
    }
    st("UPDATE users SET tries = 0, lock_until = 0 WHERE id = ?").run(u.id);
    st("UPDATE sessions SET elevated_at = ?, last_seen = ? WHERE id = ?").run(clock(), clock(), s.id);
    audit(s.shopId, s.user.name, "管理者ページに入る", "", ip);
    return me({ ...s, elevatedAt: clock() });
  });
  route("POST", /^\/api\/admin\/touch$/, ({ s }) => {
    if (!elevated(s)) return me(s);
    const t = clock(); st("UPDATE sessions SET elevated_at = ?, last_seen = ? WHERE id = ?").run(t, t, s.id);
    return me({ ...s, elevatedAt: t });
  });
  route("POST", /^\/api\/admin\/leave$/, ({ s, ip }) => { if (s.elevatedAt) { st("UPDATE sessions SET elevated_at = NULL WHERE id = ?").run(s.id); audit(s.shopId, s.user.name, "管理者ページを出る", "", ip); } return { ok: true }; });

  route("POST", /^\/api\/password$/, async ({ req, s, ip }) => {
    const b = await readJson(req), u = st("SELECT * FROM users WHERE id = ?").get(s.userId);
    if (u.lock_until && clock() < u.lock_until) throw new HttpError(429, `続けて間違えたため、${Math.ceil((u.lock_until - clock()) / 1000)} 秒待ってください`);
    if (!(await pwOk(u, b.oldPassword))) {
      const n = u.tries + 1;
      if (n >= MAX_TRIES) st("UPDATE users SET tries = 0, lock_until = ? WHERE id = ?").run(clock() + LOCK_MS, u.id); else st("UPDATE users SET tries = ? WHERE id = ?").run(n, u.id);
      throw new HttpError(401, "今のパスワードが違います");
    }
    const h = await hashPw(checkPw(b.newPassword, u.role));
    st("UPDATE users SET salt = ?, hash = ?, iter = ?, tries = 0 WHERE id = ?").run(h.salt, h.hash, h.iter, u.id);
    st("DELETE FROM sessions WHERE user_id = ? AND id <> ?").run(u.id, s.id);   // other signed-in browsers of this account end
    audit(s.shopId, u.name, "自分のパスワードを変更", "", ip);
    return { ok: true };
  });

  // ---- admin page
  const masters = (shopId) => st("SELECT COUNT(*) AS n FROM users WHERE shop_id = ? AND role = 'master' AND disabled = 0").get(shopId).n;
  const userIn = (s, id) => { const u = st("SELECT * FROM users WHERE id = ? AND shop_id = ?").get(id, s.shopId); if (!u) throw new HttpError(404, "見つかりません"); return u; };
  route("GET", /^\/api\/admin\/users$/, ({ s }) => { need(s, "users.manage"); return { users: st("SELECT * FROM users WHERE shop_id = ? ORDER BY created").all(s.shopId).map(pubUser) }; });
  route("POST", /^\/api\/admin\/users$/, async ({ req, s, ip }) => {
    need(s, "users.manage");
    const b = await readJson(req);
    if (!A.ROLES[b.role]) throw bad("権限を選んでください");
    const name = checkName(b.name), h = await hashPw(checkPw(b.password, b.role)), id = newId("u");
    tx(() => {
      if (st("SELECT 1 FROM users WHERE shop_id = ? AND name = ?").get(s.shopId, name)) throw new HttpError(409, "同じ名前のアカウントがあります");
      st("INSERT INTO users (id, shop_id, name, role, perms, salt, hash, iter, created) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)").run(id, s.shopId, name, b.role, A.permsOf(b.perms).join(","), h.salt, h.hash, h.iter, iso());
      audit(s.shopId, s.user.name, "アカウントを追加", `${name}（${A.ROLES[b.role]}）`, ip);
    });
    return { user: pubUser(st("SELECT * FROM users WHERE id = ?").get(id)) };
  });
  route("PATCH", /^\/api\/admin\/users\/([\w-]+)$/, async ({ req, s, m, ip }) => {
    need(s, "users.manage");
    const b = await readJson(req), u = userIn(s, m[1]);
    const h = b.password != null ? await hashPw(checkPw(b.password, b.role || u.role)) : null;
    tx(() => {
      if (b.role != null) {
        if (!A.ROLES[b.role]) throw bad("権限を選んでください");
        if (u.role === "master" && b.role !== "master" && !u.disabled && masters(s.shopId) <= 1) throw new HttpError(409, "管理者が 1 人もいなくなるため変更できません");
        st("UPDATE users SET role = ? WHERE id = ?").run(b.role, u.id);
        if (b.role !== "master") st("UPDATE sessions SET elevated_at = NULL WHERE user_id = ?").run(u.id);
        audit(s.shopId, s.user.name, "権限を変更", `${u.name} → ${A.ROLES[b.role]}`, ip);
      }
      if (b.perms != null) {
        const ps = A.permsOf(b.perms);
        st("UPDATE users SET perms = ? WHERE id = ?").run(ps.join(","), u.id);
        audit(s.shopId, s.user.name, "権限を変更", `${u.name}：${ps.map((p) => A.GRANTABLE[p]).join("・") || "追加の権限なし"}`, ip);
      }
      if (b.disabled != null) {
        if (b.disabled && u.id === s.userId) throw new HttpError(409, "自分のアカウントは止められません");
        if (b.disabled && u.role === "master" && masters(s.shopId) <= 1) throw new HttpError(409, "管理者が 1 人もいなくなるため止められません");
        st("UPDATE users SET disabled = ? WHERE id = ?").run(b.disabled ? 1 : 0, u.id);
        if (b.disabled) st("DELETE FROM sessions WHERE user_id = ?").run(u.id);
        audit(s.shopId, s.user.name, b.disabled ? "アカウントを停止" : "アカウントを再開", u.name, ip);
      }
      if (h) {
        st("UPDATE users SET salt = ?, hash = ?, iter = ?, tries = 0, lock_until = 0 WHERE id = ?").run(h.salt, h.hash, h.iter, u.id);
        st("DELETE FROM sessions WHERE user_id = ? AND id <> ?").run(u.id, s.id);
        audit(s.shopId, s.user.name, "パスワードを再設定", u.name, ip);
      }
    });
    return { user: pubUser(st("SELECT * FROM users WHERE id = ?").get(u.id)) };
  });
  route("DELETE", /^\/api\/admin\/users\/([\w-]+)$/, ({ s, m, ip }) => {
    need(s, "users.manage");
    const u = userIn(s, m[1]);
    if (u.id === s.userId) throw new HttpError(409, "自分のアカウントは削除できません");
    tx(() => {
      if (u.role === "master" && !u.disabled && masters(s.shopId) <= 1) throw new HttpError(409, "管理者が 1 人もいなくなるため削除できません");
      st("DELETE FROM users WHERE id = ?").run(u.id);
      audit(s.shopId, s.user.name, "アカウントを削除", u.name, ip);
    });
    return { ok: true };
  });
  route("PATCH", /^\/api\/admin\/shop$/, async ({ req, s, ip }) => {
    need(s, "shop.settings");
    const b = await readJson(req);
    if (b.name != null) { const n = String(b.name).trim().slice(0, 60); if (!n) throw bad("店名を入れてください"); st("UPDATE shops SET name = ? WHERE id = ?").run(n, s.shopId); }
    if (b.idleMin != null) st("UPDATE shops SET idle_min = ? WHERE id = ?").run(Math.max(5, Math.min(240, Math.round(+b.idleMin || 30))), s.shopId);
    audit(s.shopId, s.user.name, "店舗の設定を変更", "", ip);
    return { shop: pubShop(st("SELECT * FROM shops WHERE id = ?").get(s.shopId)) };
  });
  route("GET", /^\/api\/admin\/log$/, ({ s }) => {
    need(s, "log.view");
    return { log: st("SELECT at, by_name AS by, action, detail FROM audit WHERE shop_id = ? ORDER BY n DESC LIMIT 500").all(s.shopId) };
  });
  route("GET", /^\/api\/admin\/export$/, ({ s, ip }) => {
    need(s, "data.export");
    const { data } = allData(s.shopId);
    audit(s.shopId, s.user.name, "全データを書き出し", "", ip);
    return { app: "DrillLayout3D", exportedAt: iso(), version: 4, ...data };
  });
  route("POST", /^\/api\/admin\/import$/, async ({ req, s, ip }) => {
    need(s, "data.import");
    const b = await readJson(req, LIMIT_IMPORT), inc = b.data || {}, replace = b.mode === "replace";
    for (const k of KINDS) if (inc[k] != null && !Array.isArray(inc[k])) throw bad(`${k} の形式が正しくありません`);
    const r = tx(() => {
      const n = { customers: 0, balls: 0, arsenal: 0, patterns: 0, stock: 0 };
      if (replace) {
        for (const row of st("SELECT kind, id, rev FROM records WHERE shop_id = ? AND deleted = 0").all(s.shopId)) {
          st("UPDATE records SET data = NULL, deleted = 1, rev = ?, seq = ?, updated_at = ?, updated_by = ? WHERE shop_id = ? AND kind = ? AND id = ?").run(row.rev + 1, nextSeq(s.shopId), iso(), s.user.name, s.shopId, row.kind, row.id);
        }
      }
      for (const kind of KINDS) for (const d of inc[kind] || []) {
        if (!d || !ID_RE.test(String(d.id))) continue;
        const cur = st("SELECT rev, deleted FROM records WHERE shop_id = ? AND kind = ? AND id = ?").get(s.shopId, kind, d.id);
        if (cur && !cur.deleted) continue;   // merge: what is here stays
        const json = JSON.stringify(d); if (json.length > LIMIT_RECORD) continue;
        st(`INSERT INTO records (shop_id, kind, id, data, rev, seq, deleted, updated_at, updated_by) VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?)
            ON CONFLICT (shop_id, kind, id) DO UPDATE SET data = excluded.data, rev = excluded.rev, seq = excluded.seq, deleted = 0, updated_at = excluded.updated_at, updated_by = excluded.updated_by`)
          .run(s.shopId, kind, d.id, json, (cur ? cur.rev : 0) + 1, nextSeq(s.shopId), iso(), s.user.name);
        n[kind]++;
      }
      audit(s.shopId, s.user.name, replace ? "データを読み込んで入れ替え" : "データを読み込み", `お客様 ${n.customers}`, ip);
      return n;
    });
    return { imported: r };
  });

  // ---- data
  route("GET", /^\/api\/data$/, ({ s }) => allData(s.shopId));
  route("GET", /^\/api\/changes$/, ({ s, url }) => {
    const since = Math.max(0, parseInt(url.searchParams.get("since"), 10) || 0);
    const rows = st("SELECT kind, id, data, rev, deleted FROM records WHERE shop_id = ? AND seq > ? ORDER BY seq LIMIT 5001").all(s.shopId, since);
    if (rows.length > 5000) return { reload: true, seq: st("SELECT seq FROM shops WHERE id = ?").get(s.shopId).seq };
    return { seq: st("SELECT seq FROM shops WHERE id = ?").get(s.shopId).seq, changes: rows.map((r) => ({ kind: r.kind, id: r.id, rev: r.rev, data: r.deleted ? null : JSON.parse(r.data) })) };
  });
  route("POST", /^\/api\/records$/, async ({ req, s, ip }) => { const b = await readJson(req); return applyChanges(s, b.changes, ip); });

  // ---- the customer app (server/customer-api.js)
  const mailer = cfg.mailer || createMailer({ mode: "log", log: { log() {}, error() {} }, keep: cfg.env !== "production" });
  /** A new record written by the server itself (a customer made from an app registration); other devices get it as a change. */
  function putRecord(shopId, kind, data, by) {
    const seq = nextSeq(shopId);
    st("INSERT INTO records (shop_id, kind, id, data, rev, seq, deleted, updated_at, updated_by) VALUES (?, ?, ?, ?, 1, ?, 0, ?, ?)").run(shopId, kind, data.id, JSON.stringify(data), seq, iso(), by);
  }
  /** Changes (data) or deletes (null) an existing record, as a change the shop's devices receive. */
  function setRecord(shopId, kind, id, data, by) {
    const seq = nextSeq(shopId);
    st("UPDATE records SET data = ?, deleted = ?, rev = rev + 1, seq = ?, updated_at = ?, updated_by = ? WHERE shop_id = ? AND kind = ? AND id = ?")
      .run(data ? JSON.stringify(data) : null, data ? 0 : 1, seq, iso(), by, shopId, kind, id);
  }
  const sweepCustomers = installCustomerApi({ route, st, tx, readJson, HttpError, bad, audit, limitIp, clock, iso, sha, newId, cfg, mailer, originOf: expectedOrigin, TERMS, putRecord, setRecord, emailKey });
  /** Test environments with MAIL=log: the mails the server would have sent, to follow the links by hand. */
  function devMail(res, url) {
    // a public test environment (DEV_MAIL_KEY set): the page opens only with ?key=…, so a stranger cannot read sign-in codes
    const want = cfg.devMailKey || "", got = url.searchParams.get("key") || "";
    if (want && !(got.length === want.length && crypto.timingSafeEqual(Buffer.from(got), Buffer.from(want)))) {
      res.writeHead(got ? 403 : 401, { "Content-Type": MIME[".html"], "Cache-Control": "no-store", "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'", "X-Robots-Tag": "noindex" });
      return res.end(`<!DOCTYPE html><html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>送信メールの記録</title><style>body{font:16px/1.7 system-ui,sans-serif;max-width:420px;margin:40px auto;padding:0 16px}input,button{font:inherit;min-height:44px;padding:6px 10px;box-sizing:border-box}input{width:100%;margin:6px 0 10px}</style></head><body><h1>送信メールの記録</h1><p>${got ? "鍵が違います。" : ""}このテスト環境は外から開けるため、メールの記録を見るには鍵がいります（サーバーの設定 DEV_MAIL_KEY）。</p><form method="get" action="/dev/mail"><label>鍵<input name="key" type="password" autocomplete="current-password" required></label><button type="submit">開く</button></form></body></html>`);
    }
    const rows = mailer.recent().map((m) => `<article><p class="h"><b>${esc(m.subject)}</b><br>宛先 ${esc(m.to)}・${esc(m.at)}</p><pre>${esc(m.text).replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1">$1</a>')}</pre></article>`).join("") || "<p>まだメールはありません。</p>";
    res.writeHead(200, { "Content-Type": MIME[".html"], "Cache-Control": "no-store", "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'", "X-Robots-Tag": "noindex" });
    res.end(`<!DOCTYPE html><html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>送信メールの記録（${ENV_LABEL}）</title><style>body{font:15px/1.6 system-ui,sans-serif;max-width:760px;margin:20px auto;padding:0 14px;color:#111}article{border:1px solid #ccc;border-radius:10px;padding:10px 14px;margin:12px 0}pre{white-space:pre-wrap;font:inherit}.note{background:#fff4d6;padding:8px 12px;border-radius:8px}</style></head><body><h1>送信メールの記録</h1><p class="note">${ENV_LABEL}のため、メールは送らずにここへ記録しています（新しい順・最大 100 件）。本番では送信されます。</p>${rows}</body></html>`);
  }

  // ------------------------------------------------------------------ dispatch
  async function handle(req, res) {
    baseHeaders(res);
    let url;
    try { url = new URL(req.url, "http://x"); } catch (e) { res.writeHead(400); return res.end(); }
    try {
      if (!url.pathname.startsWith("/api/")) {
        if (req.method !== "GET" && req.method !== "HEAD") throw new HttpError(405, "使えない方法です");
        if (url.pathname === "/dev/mail" && ENV_LABEL && mailer.mode === "log") return devMail(res, url);
        return serveStatic(req, res, url);
      }
      const r = routes.find((x) => x.method === req.method && x.re.test(url.pathname));
      if (!r) throw new HttpError(404, "見つかりません");
      if (r.csrf) checkCsrf(req);
      const s = sessionOf(req);
      if (r.auth && !s) { res.setHeader("Set-Cookie", clearCookie()); throw new HttpError(401, "サインインしてください"); }
      const out = await r.fn({ req, res, url, s, m: url.pathname.match(r.re), ip: ipOf(req) });
      send(res, 200, out);
    } catch (e) {
      const status = e instanceof HttpError ? e.status : 500;
      if (status === 500) console.error(e);
      if (res.headersSent) return res.end();
      if (url.pathname.startsWith("/api/")) send(res, status, { error: status === 500 ? "サーバーで問題が起きました" : e.message });
      else { res.writeHead(status, { "Content-Type": "text/plain; charset=utf-8" }); res.end(status === 404 ? "見つかりません" : "エラー"); }
    }
  }

  /** Ends old sessions (run hourly). */
  function sweep() { sweepCustomers(); st("DELETE FROM sessions WHERE created < ? OR last_seen < ?").run(clock() - ABS_MS, clock() - 240 * 60000); for (const [k, v] of tries) if (clock() > v.reset) tries.delete(k); }
  return { handle, sweep, applyChanges, allData, HttpError, TERMS, mailer };
}

module.exports = { createApp, KINDS, SHOP_RE, OPERATOR_FIELDS };
