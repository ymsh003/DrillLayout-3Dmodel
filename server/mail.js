/*
 * Sending e-mail: the confirmation of a customer's address and the password-reset link. No npm packages.
 *
 *   createMailer({ mode, smtpUrl, from, outbox, log })
 *     mode "smtp": SMTP_URL = smtps://user:pass@host:465 (TLS from the start) or smtp://user:pass@host:587 (STARTTLS,
 *                  required: the client refuses to send the password or the mail over a plain connection)
 *     mode "log":  nothing leaves the server; each mail is appended to the outbox file (JSON lines) and kept in memory,
 *                  for development and test environments, where /dev/mail shows them (server/app.js)
 *   mailer.send({ to, subject, text }) → Promise
 *
 * The message is UTF-8 plain text (base64), the subject RFC 2047-encoded; one recipient per mail.
 */
"use strict";
const net = require("node:net");
const tls = require("node:tls");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const b64 = (s) => Buffer.from(String(s), "utf8").toString("base64");
const lines76 = (s) => s.replace(/.{1,76}/g, "$&\r\n");
const ADDR_RE = /^[^\s@<>"',;:\\]+@[^\s@<>"',;:\\]+\.[^\s@<>"',;:\\]+$/;

function message({ from, to, subject, text, date = new Date(), id }) {
  const head = [
    `From: ${from}`, `To: <${to}>`, `Subject: =?UTF-8?B?${b64(subject)}?=`, `Date: ${date.toUTCString().replace("GMT", "+0000")}`,
    `Message-ID: <${id || crypto.randomBytes(12).toString("hex")}@${(from.match(/@([^>\s]+)/) || [, "localhost"])[1]}>`,
    "MIME-Version: 1.0", "Content-Type: text/plain; charset=UTF-8", "Content-Transfer-Encoding: base64"
  ];
  return head.join("\r\n") + "\r\n\r\n" + lines76(b64(String(text).replace(/\r?\n/g, "\r\n")));
}

/** One SMTP conversation: connect, (STARTTLS), AUTH PLAIN, MAIL, RCPT, DATA, QUIT. */
function smtpSend(url, envelope, data, { timeout = 20000, tlsOptions = {} } = {}) {
  const u = new URL(url), secure = u.protocol === "smtps:", host = u.hostname, port = +u.port || (secure ? 465 : 587);
  const user = decodeURIComponent(u.username || ""), pass = decodeURIComponent(u.password || "");
  return new Promise((resolve, reject) => {
    let sock, buf = "", waiting = null, done = false;
    const fail = (e) => { if (done) return; done = true; try { sock && sock.destroy(); } catch (x) { /* ignore */ } reject(e instanceof Error ? e : new Error(String(e))); };
    const attach = (s) => {
      s.setEncoding("utf8"); s.setTimeout(timeout, () => fail(new Error("SMTP: 応答がありません")));
      s.on("data", (d) => { buf += d; pump(); }); s.on("error", fail);
    };
    // a reply is complete when a line has a space after its code ("250 ok"); "250-…" lines continue it
    function pump() {
      while (waiting) {
        const m = buf.match(/^(?:\d{3}-[^\n]*\n)*(\d{3}) [^\n]*\n/);
        if (!m) return;
        buf = buf.slice(m[0].length);
        const w = waiting; waiting = null; w({ code: +m[1], text: m[0] });
      }
    }
    const reply = () => new Promise((r) => { waiting = r; pump(); });
    const cmd = async (line, ok) => {
      if (line != null) sock.write(line + "\r\n");
      const r = await reply();
      if (!ok.includes(r.code)) throw new Error(`SMTP: ${line ? line.split(" ")[0] : "接続"} が拒否されました（${r.text.trim().slice(0, 200)}）`);
      return r;
    };
    (async () => {
      sock = secure ? tls.connect({ host, port, servername: host, ...tlsOptions }) : net.connect({ host, port });
      attach(sock);
      await cmd(null, [220]);
      let ehlo = await cmd("EHLO drilllayout.local", [250]);
      if (!secure) {
        if (!/STARTTLS/i.test(ehlo.text)) throw new Error("SMTP: サーバーが STARTTLS に対応していません（暗号化なしでは送りません）");
        await cmd("STARTTLS", [220]);
        sock.removeAllListeners("data"); sock.setTimeout(0);
        sock = tls.connect({ socket: sock, servername: host, ...tlsOptions });
        attach(sock);
        await new Promise((r, j) => { sock.once("secureConnect", r); sock.once("error", j); });
        ehlo = await cmd("EHLO drilllayout.local", [250]);
      }
      if (user) await cmd("AUTH PLAIN " + Buffer.from(`\0${user}\0${pass}`, "utf8").toString("base64"), [235]);
      await cmd(`MAIL FROM:<${envelope.from}>`, [250]);
      await cmd(`RCPT TO:<${envelope.to}>`, [250, 251]);
      await cmd("DATA", [354]);
      await cmd(data.replace(/^\./gm, "..") + "\r\n.", [250]);
      sock.write("QUIT\r\n"); done = true; sock.end(); resolve();
    })().catch(fail);
  });
}

/** An address as a log may show it: the first letter and the domain (a***@example.com). */
const maskAddr = (a) => String(a || "").replace(/^(.)[^@]*@/, "$1***@");
/** A mail's subject as a log may show it: digits (codes) hidden. */
const maskText = (t) => String(t || "").replace(/\d{4,}/g, (d) => "*".repeat(d.length));

/**
 * keep: log mode keeps the last mails in memory, whole, for /dev/mail — only in a test environment (keep: true).
 * The outbox file and the console get the masked address and subject only: no address, code or body.
 */
function createMailer({ mode = "log", smtpUrl = "", from = "", outbox = "", log = console, tlsOptions, keep = false } = {}) {
  const fromAddr = (from.match(/<([^>]+)>/) || [, from])[1] || "no-reply@localhost";
  const fromHeader = from || `ボウリング ラボ <${fromAddr}>`;
  const kept = [];   // log mode: the last mails, newest last
  if (mode === "smtp" && !smtpUrl) throw new Error("MAIL=smtp には SMTP_URL が要ります");
  return {
    mode,
    async send({ to, subject, text }) {
      if (!ADDR_RE.test(String(to || "")) || /[\r\n]/.test(to)) throw new Error("宛先のメールアドレスが正しくありません");
      if (mode === "smtp") {
        const data = message({ from: fromHeader.replace(/^([^<]*?)\s*</, (m, n) => (n ? `=?UTF-8?B?${b64(n.trim())}?= <` : "<")), to, subject, text });
        return smtpSend(smtpUrl, { from: fromAddr, to }, data, { tlsOptions });
      }
      const at = new Date().toISOString();
      if (keep) { kept.push({ at, to, subject, text }); if (kept.length > 100) kept.shift(); }
      if (outbox) {
        try {
          fs.mkdirSync(path.dirname(outbox), { recursive: true });
          fs.appendFileSync(outbox, JSON.stringify({ at, to: maskAddr(to), subject: maskText(subject) }) + "\n", { mode: 0o600 });
          if (fs.statSync(outbox).size > 64 * 1024) fs.writeFileSync(outbox, fs.readFileSync(outbox, "utf8").trim().split("\n").slice(-200).join("\n") + "\n", { mode: 0o600 });
        } catch (e) { log.error("outbox", e); }
      }
      log.log(`mail (送信せず記録): ${maskAddr(to)} 「${maskText(subject)}」`);
    },
    /** log mode: the mails kept, newest first. */
    recent: () => kept.slice().reverse()
  };
}

module.exports = { createMailer, message, smtpSend, ADDR_RE, maskAddr, maskText };
