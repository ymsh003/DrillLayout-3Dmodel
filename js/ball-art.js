/*
 * Ball pictures (BallArt). Only real pictures are shown:
 *   1. the shop's own photo of the ball (arsenal item), else
 *   2. the maker's official product picture (ball.image: the URL read from the official
 *      product page; the picture is loaded from the maker's server, not copied), else
 *   3. no picture: an empty, plainly neutral circle ("画像なし" when there is room).
 * No ball is drawn or imitated. When an official picture cannot be loaded (offline, a host
 * that refuses, a frame that blocks remote images) it gives way to the empty circle.
 *
 *   BallArt.svg(ball, { size, photo, title })  → "<svg …>"  (standalone)
 *   BallArt.defs(ball, id) / BallArt.body(ball, id, x, y, r, { photo })  → parts for use inside another SVG
 *   BallArt.has(ball, photo) → whether a real picture exists to try
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.BallArt = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  const f = v => (Math.round(v * 1000) / 1000).toString();
  const attr = s => String(s).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

  /** Official picture URL at about `px` pixels where the server can resize (Shopify CDN). */
  function imgUrl(u, px) {
    if (!u) return "";
    try {
      const x = new URL(u);
      if (x.protocol !== "https:") return "";
      if (x.hostname === "cdn.shopify.com" || /\/cdn\/shop\//.test(x.pathname)) x.searchParams.set("width", String(Math.min(800, Math.max(64, Math.round(px)))));
      return x.href;
    } catch { return ""; }
  }
  const official = (ball, px) => (ball && ball.image ? imgUrl(ball.image, px) : "");
  const has = (ball, photo) => !!(photo || official(ball, 64));

  /** <defs> for one picture: the circle that clips a photo; ids are prefixed with `id`. */
  function defs(ball, id) { return `<clipPath id="${id}-cl"><circle cx="0" cy="0" r="1"/></clipPath>`; }

  /** No picture: an empty neutral circle (colours from the page's theme, see .ball-none in lab.css). */
  const unitNone = (label, hidden) => `<g class="ball-none"${hidden ? ' style="display:none"' : ""}><circle r=".94"/>${label ? `<text y=".1" text-anchor="middle">画像なし</text>` : ""}</g>`;
  /** The shop's own photo, clipped to the circle. */
  const unitPhoto = (src, id) => `<g clip-path="url(#${id}-cl)"><image href="${attr(src)}" x="-1" y="-1" width="2" height="2" preserveAspectRatio="xMidYMid slice"/></g>`;
  /** The maker's picture as published (transparent background), with the empty circle ready in case it fails. */
  const unitOfficial = (src, label) => `<image class="ball-official" href="${attr(src)}" x="-1.06" y="-1.06" width="2.12" height="2.12" preserveAspectRatio="xMidYMid meet"/>${unitNone(label, true)}`;

  function unit(ball, id, px, photo, label) {
    if (photo) return unitPhoto(photo, id);
    const off = official(ball, px);
    return off ? unitOfficial(off, label) : unitNone(label, false);
  }
  let n = 0;
  /** Standalone SVG picture of a ball. */
  function svg(ball, { size = 48, id, photo = "", title = "" } = {}) {
    const k = id || `ba${++n}`;
    return `<svg class="ballart" width="${size}" height="${size}" viewBox="-1.04 -1.04 2.08 2.08" role="img" aria-label="${attr(title)}" focusable="false"><defs>${defs(ball, k)}</defs>${unit(ball, k, size * 2, photo, size >= 56)}</svg>`;
  }
  /** Ball for use inside another SVG: centred at (x, y), radius r. Needs defs(ball, id) in that SVG. */
  function body(ball, id, x, y, r, { photo = "" } = {}) {
    return `<g transform="translate(${f(x)} ${f(y)}) scale(${f(r)})">${unit(ball, id, r * 4, photo, false)}</g>`;
  }

  // An official picture that cannot be loaded gives way to the empty circle.
  if (typeof document !== "undefined") document.addEventListener("error", e => {
    const t = e.target;
    if (!t || !t.classList || !t.classList.contains("ball-official")) return;
    t.style.display = "none";
    const ph = t.nextElementSibling; if (ph && ph.classList.contains("ball-none")) ph.style.display = "";
  }, true);
  return { svg, defs, body, has, imgUrl };
});
