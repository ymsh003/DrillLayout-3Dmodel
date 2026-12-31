"use strict";
/*
 * Polite HTTP client for the spec updater.
 * - honours robots.txt (Disallow and Crawl-delay for "*"), and a minimum delay per host
 * - retries network errors and 429/5xx with backoff; never retries 4xx
 * - optional cache directory: a run can be replayed offline (--cache), and the
 *   tests run the adapters on saved pages
 * Uses Node's built-in fetch. Behind a proxy, run with NODE_USE_ENV_PROXY=1.
 */
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const UA = "BowlingLabSpecUpdater/1.0 (maker spec check; one request at a time)";
const sleep = ms => new Promise(r => setTimeout(r, ms));

function parseRobots(txt) {
  const groups = []; let cur = null, lastWasAgent = false;
  for (const raw of String(txt || "").split(/\r?\n/)) {
    const line = raw.replace(/#.*/, "").trim(); if (!line) continue;
    const m = /^([a-z-]+)\s*:\s*(.*)$/i.exec(line); if (!m) continue;
    const k = m[1].toLowerCase(), v = m[2].trim();
    if (k === "user-agent") { if (!lastWasAgent) { cur = { agents: [], disallow: [], allow: [], delay: 0 }; groups.push(cur); } cur.agents.push(v.toLowerCase()); lastWasAgent = true; continue; }
    lastWasAgent = false; if (!cur) continue;
    if (k === "disallow" && v) cur.disallow.push(v);
    else if (k === "allow" && v) cur.allow.push(v);
    else if (k === "crawl-delay") cur.delay = Math.max(cur.delay, parseFloat(v) || 0);
  }
  const star = groups.filter(g => g.agents.includes("*"));
  return { disallow: star.flatMap(g => g.disallow), allow: star.flatMap(g => g.allow), delay: Math.max(0, ...star.map(g => g.delay)) };
}
const rx = p => new RegExp("^" + p.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\\\$$/, "$"));
function allowed(rules, urlPath) {
  const hit = list => list.filter(p => rx(p).test(urlPath)).reduce((a, p) => Math.max(a, p.length), -1);
  const d = hit(rules.disallow), a = hit(rules.allow);
  return d < 0 || a >= d;
}

function createClient({ cacheDir = null, offline = false, minDelayMs = 1500, retries = 3, log = () => {}, fetchImpl = globalThis.fetch } = {}) {
  const hosts = new Map(); // host → {rules, next}
  const stats = { requests: 0, cached: 0, failed: 0 };
  const cacheFile = url => cacheDir && path.join(cacheDir, crypto.createHash("sha1").update(url).digest("hex").slice(0, 20) + ".txt");
  async function hostInfo(u) {
    if (hosts.has(u.host)) return hosts.get(u.host);
    const h = { rules: { disallow: [], allow: [], delay: 0 }, next: 0 };
    hosts.set(u.host, h);
    if (!offline) {
      try { const r = await raw(`${u.protocol}//${u.host}/robots.txt`, h); if (r.status === 200) h.rules = parseRobots(r.text); } catch { /* no robots.txt: defaults */ }
    }
    return h;
  }
  async function raw(url, h) {
    const wait = h.next - Date.now(); if (wait > 0) await sleep(wait);
    h.next = Date.now() + Math.max(minDelayMs, (h.rules.delay || 0) * 1000);
    stats.requests++;
    const r = await fetchImpl(url, { headers: { "user-agent": UA, accept: "text/html,application/json,application/xml;q=0.9,*/*;q=0.5" }, redirect: "follow", signal: AbortSignal.timeout(45000) });
    return { status: r.status, text: await r.text(), url: r.url || url };
  }
  /** GET a URL as text. Resolves {status, text, url}; status 0 = network failure. */
  async function get(url) {
    const f = cacheFile(url);
    if (f && fs.existsSync(f)) { stats.cached++; const t = fs.readFileSync(f, "utf8"); const nl = t.indexOf("\n"); return { status: +t.slice(0, nl) || 200, text: t.slice(nl + 1), url, cached: true }; }
    if (offline) return { status: 0, text: "", url, error: "offline (not in cache)" };
    const u = new URL(url), h = await hostInfo(u);
    if (!allowed(h.rules, u.pathname + u.search)) return { status: 0, text: "", url, error: "robots.txt disallows" };
    let last = null;
    for (let i = 0; i <= retries; i++) {
      try {
        const r = await raw(url, h);
        if (r.status === 429 || r.status >= 500) { last = { ...r, error: `HTTP ${r.status}` }; await sleep(2000 * 2 ** i); continue; }
        if (f && r.status === 200) { fs.mkdirSync(cacheDir, { recursive: true }); fs.writeFileSync(f, `${r.status}\n${r.text}`); }
        return r;
      } catch (e) { last = { status: 0, text: "", url, error: String((e && e.cause && e.cause.code) || e.message || e) }; await sleep(2000 * 2 ** i); }
    }
    stats.failed++; log(`  ! ${url}: ${last && last.error}`);
    return last;
  }
  return { get, stats };
}

module.exports = { createClient, parseRobots, allowed, UA };
