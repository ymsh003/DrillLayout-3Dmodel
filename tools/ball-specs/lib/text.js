"use strict";
/* HTML → plain text helpers for the maker-page parsers (no dependencies). */

const ENT = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", reg: "®", trade: "™", copy: "©", deg: "°", sup2: "²", sup3: "³", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“", ndash: "–", mdash: "—", hellip: "…", frac12: "½", frac14: "¼", frac34: "¾" };
function decode(s) {
  return String(s || "")
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d))
    .replace(/&([a-z0-9]+);/gi, (m, n) => (n.toLowerCase() in ENT ? ENT[n.toLowerCase()] : m));
}
/** One line of text: tags removed, entities decoded, whitespace collapsed. */
function inline(html) {
  return decode(String(html || "").replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ").replace(/<[^>]+>/g, " ")).replace(/[\s\u00a0\u200b]+/g, " ").trim();
}
/**
 * Text cells of a page: block and inline element boundaries become cell breaks,
 * so a label and its value end up as neighbouring cells.
 */
function cells(html) {
  const t = String(html || "")
    .replace(/<(script|style|noscript|svg|template)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<\/?(p|div|li|ul|ol|tr|td|th|table|tbody|thead|h[1-6]|br|dt|dd|dl|section|article|strong|b|span|label|em|a)\b[^>]*>/gi, "\u0001")
    .replace(/<[^>]+>/g, " ");
  return decode(t).split("\u0001").map(c => c.replace(/[\s\u00a0\u200b]+/g, " ").trim()).filter(Boolean);
}
/** A number from text like "(2.488)", "2.48″", ".051"; NaN if none. */
function num(t) {
  const m = /-?(?:\d+\.\d+|\.\d+|\d+)/.exec(String(t || "").replace(/,/g, ""));
  return m ? parseFloat(m[0]) : NaN;
}
/** "S_TX-16 Solid" (Storm's internal prefix) → "TX-16 Solid". */
const tidy = t => decode(String(t || "")).replace(/^S_/, "").replace(/[\s\u00a0]+/g, " ").replace(/\s*[|]\s*$/, "").trim();

module.exports = { decode, inline, cells, num, tidy };
