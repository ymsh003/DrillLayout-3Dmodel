"use strict";
/*
 * Official product picture of a ball: the URL only (the picture stays on the maker's
 * server and the page loads it from there). Accepted from the makers' own hosts.
 */
const { decode } = require("./text.js");

const HOSTS = [/^assets\.\d+\.commercebuild\.com$/, /^(brunswickbowling|dv8bowling|radicalbowling)\.nyc3\.cdn\.digitaloceanspaces\.com$/, /^cdn\.shopify\.com$/,
  /^(www\.)?(hammerbowling|ebonite|trackbowling|columbia300|dv8bowling|radicalbowling|brunswickbowling|stormbowling)\.com$/];
function official(u) {
  try {
    const x = new URL(decode(String(u || "")).trim().replace(/^http:\/\//, "https://"));
    if (x.protocol !== "https:" || !HOSTS.some(h => h.test(x.hostname))) return "";
    if (!/\.(png|jpe?g|webp)$/i.test(x.pathname)) return "";
    return x.href;
  } catch { return ""; }
}
/** og:image (secure URL first) of a product page. */
function ogImage(html) {
  const metas = [...String(html).matchAll(/<meta\b[^>]*>/gi)].map(m => m[0]);
  const val = prop => { for (const m of metas) if (new RegExp(`(property|name)=["']${prop}["']`, "i").test(m)) { const c = /content=["']([^"']+)["']/i.exec(m); if (c) return c[1]; } return ""; };
  return official(val("og:image:secure_url")) || official(val("og:image"));
}
module.exports = { official, ogImage, HOSTS };
