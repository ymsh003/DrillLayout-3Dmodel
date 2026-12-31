/*
 * Ball pictures (BallArt): the maker's official product picture where the catalog
 * has its URL, over a ball drawn from the published colour names ("Red / Blue /
 * Purple") and cover type. A shop's own photo of an arsenal ball comes first.
 *
 *   BallArt.svg(ball, { size, id, drilled, photo })  → "<svg …>"  (standalone)
 *
 * A ball with an official product picture (ball.image, the maker's own URL) shows
 * that picture, loaded from the maker's server; the drawn ball lies under it and
 * is what remains visible when the picture cannot be loaded (offline, blocked).
 *   BallArt.defs(ball, id) / BallArt.body(ball, id, r, opts)  → parts for use inside another SVG
 *   BallArt.colours(ball) → ["#rrggbb", …]
 *
 * The same ball always gets the same picture (patterns are seeded by its name).
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.BallArt = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  // Colour words used in ball colour names, to sRGB.
  const NAMED = {
    black: "#16171b", onyx: "#16171b", jet: "#111214", white: "#eef0f2", ivory: "#efe8d6", cream: "#efe3c2", pearl: "#e7e4dc",
    red: "#c8262d", cherry: "#a3122b", crimson: "#b0122a", scarlet: "#d4221f", ruby: "#9e1030", burgundy: "#6b1325", maroon: "#64151f", wine: "#5e1428", rust: "#a4441c",
    orange: "#ef7218", amber: "#f0a020", tangerine: "#f28a1e", copper: "#b8682f", bronze: "#9a6a2e", gold: "#d7aa2f", yellow: "#f2cf1d", lemon: "#f1e14a", sand: "#cdb68a", tan: "#c19a6b", brown: "#6e4527", chocolate: "#4b2e1d",
    lime: "#8fd21f", kiwi: "#7cb342", apple: "#79c142", avocado: "#5d7a2a", olive: "#6b7330", green: "#20a04b", emerald: "#0f8a5b", jade: "#1c9b77", forest: "#1f5a32", mint: "#83dcb4", seafoam: "#73d2b6", kelly: "#2b9a3c", hunter: "#2c5e3a",
    teal: "#11908f", aqua: "#2bc7cf", turquoise: "#23b7b3", cyan: "#20b8e0", sky: "#5ab2ea", baby: "#9fd0f2", blue: "#2457c5", royal: "#2440b8", cobalt: "#1f4fbf", sapphire: "#1d3c9e", navy: "#18264f", indigo: "#3a2e8f", midnight: "#141c3c", ice: "#cfe7f3", steel: "#6c7f92", slate: "#5b6676",
    purple: "#6c2fb0", violet: "#7d3fd0", plum: "#6a2a62", grape: "#5a2a82", lavender: "#b39ddb", lilac: "#c5a3d9", magenta: "#cc1f8a", fuchsia: "#d4229b", pink: "#ec5fa6", hot: "#e5367d", rose: "#d9557a", blush: "#efaab8", coral: "#f06e5a", salmon: "#f08a72", peach: "#f6b38a", berry: "#8e1f57",
    silver: "#b9bec6", gray: "#7c838c", grey: "#7c838c", smoke: "#8a8f96", charcoal: "#3a3e44", graphite: "#43474d", clear: "#d9e6ee", vanilla: "#f3e5b8", popsicle: "#ef7d5d"
  };
  const PATTERN_WORDS = /sparkle|glitter|metallic|neon|light|dark|bright|electric|frost|flake/;

  function hash(s) { let h = 2166136261; for (const ch of String(s || "")) { h ^= ch.codePointAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
  function rng(seed) { let x = seed || 1; return () => { x ^= x << 13; x ^= x >>> 17; x ^= x << 5; return ((x >>> 0) % 100000) / 100000; }; }
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  function hex2rgb(h) { const n = parseInt(h.slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; }
  function rgb2hex([r, g, b]) { return "#" + [r, g, b].map(v => clamp(Math.round(v), 0, 255).toString(16).padStart(2, "0")).join(""); }
  const mix = (a, b, t) => rgb2hex(hex2rgb(a).map((v, i) => v + (hex2rgb(b)[i] - v) * t));
  function hsl(h, s, l) { // h 0-360, s,l 0-1
    const k = n => (n + h / 30) % 12, a = s * Math.min(l, 1 - l), f = n => l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1));
    return rgb2hex([f(0) * 255, f(8) * 255, f(4) * 255]);
  }

  /** Colours named in the ball's colour field (first word of each part wins), else two from its name. */
  function colours(ball) {
    const raw = String((ball && (ball.color || ball.colour)) || "");
    const out = [];
    for (const part of raw.split(/[\/,&+]|\band\b/i)) {
      const words = part.toLowerCase().replace(/[^a-z\s-]/g, " ").split(/[\s-]+/).filter(Boolean);
      let c = null;
      for (let i = words.length - 1; i >= 0 && !c; i--) c = NAMED[words[i]] || null;    // "Neon Pink" → pink
      if (c) {
        if (words.includes("dark") || words.includes("midnight")) c = mix(c, "#000000", .35);
        else if (words.includes("light") || words.includes("baby") || words.includes("ice")) c = mix(c, "#ffffff", .35);
        if (!out.includes(c)) out.push(c);
      }
    }
    if (out.length) return out.slice(0, 4);
    const h = hash(`${ball && ball.brand}|${ball && ball.name}`);
    return [hsl(h % 360, .62, .42), hsl((h >> 9) % 360, .55, .30)];
  }
  const coverKind = ball => {
    const t = String((ball && (ball.coverType || ball.cover)) || "").toLowerCase();
    if (/poly|plastic|clear/.test(t)) return "poly";
    if (/urethane/.test(t)) return "urethane";
    if (/pearl/.test(t)) return "pearl";
    if (/hybrid/.test(t)) return "hybrid";
    return "solid";
  };

  /** <defs> for one ball picture (gradients, clip); ids are prefixed with `id`. */
  function defs(ball, id) {
    const k = coverKind(ball);
    return `<radialGradient id="${id}-sh" cx="36%" cy="30%" r="78%">
        <stop offset="0" stop-color="#fff" stop-opacity="${k === "pearl" || k === "poly" ? .55 : .28}"/>
        <stop offset=".45" stop-color="#fff" stop-opacity="0"/>
        <stop offset=".82" stop-color="#000" stop-opacity=".22"/>
        <stop offset="1" stop-color="#000" stop-opacity=".55"/></radialGradient>
      <radialGradient id="${id}-gl" cx="34%" cy="26%" r="22%">
        <stop offset="0" stop-color="#fff" stop-opacity="${k === "solid" ? .35 : .85}"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
      <clipPath id="${id}-cl"><circle cx="0" cy="0" r="1"/></clipPath>`;
  }

  /**
   * The ball drawn at (0,0) with radius 1 (scale it with a transform), as SVG
   * elements: base colour, marbled swirls of the other colours, shading, gloss,
   * and three grip holes for a drilled ball.
   */
  function unitBody(ball, id, { drilled = false } = {}) {
    const cs = colours(ball), k = coverKind(ball), R = rng(hash(`${ball && ball.brand}|${ball && ball.name}|${ball && ball.color}`) || 7);
    const base = cs[0];
    let swirl = "";
    const others = cs.length > 1 ? cs.slice(1) : [mix(base, "#ffffff", .25), mix(base, "#000000", .35)];
    const n = k === "solid" ? 7 : k === "poly" ? 4 : 9;
    for (let i = 0; i < n; i++) {
      const c = others[i % others.length];
      const x0 = R() * 2 - 1, y0 = R() * 2 - 1, a = R() * Math.PI * 2, L = .9 + R() * 1.1, w = .12 + R() * (k === "solid" ? .32 : .22);
      const x1 = x0 + Math.cos(a) * L, y1 = y0 + Math.sin(a) * L;
      const cx1 = x0 + (R() - .5) * 1.6, cy1 = y0 + (R() - .5) * 1.6, cx2 = x1 + (R() - .5) * 1.6, cy2 = y1 + (R() - .5) * 1.6;
      swirl += `<path d="M${f(x0)} ${f(y0)}C${f(cx1)} ${f(cy1)} ${f(cx2)} ${f(cy2)} ${f(x1)} ${f(y1)}" stroke="${c}" stroke-width="${f(w)}" stroke-linecap="round" fill="none" opacity="${k === "poly" ? .55 : k === "solid" ? .9 : .8}"/>`;
    }
    if (k === "pearl" || k === "hybrid") {           // pearl: fine light flecks along the swirls
      for (let i = 0; i < 26; i++) swirl += `<circle cx="${f(R() * 2 - 1)}" cy="${f(R() * 2 - 1)}" r="${f(.012 + R() * .03)}" fill="#fff" opacity="${f(.25 + R() * .35)}"/>`;
    }
    const holes = drilled ? [[-.18, -.42, .085], [.12, -.47, .085], [-.02, .12, .1]].map(([x, y, r]) =>
      `<circle cx="${x}" cy="${y}" r="${r}" fill="#0b0c0e" opacity=".85"/><circle cx="${x}" cy="${y - .012}" r="${r}" fill="none" stroke="#fff" stroke-opacity=".25" stroke-width=".015"/>`).join("") : "";
    return `<g clip-path="url(#${id}-cl)"><circle r="1" fill="${base}"/>${swirl}${k === "poly" ? `<circle r="1" fill="#fff" opacity=".18"/>` : ""}</g>
      ${holes}<circle r="1" fill="url(#${id}-sh)"/><ellipse cx="-.3" cy="-.42" rx=".34" ry=".22" fill="url(#${id}-gl)"/>
      <circle r=".985" fill="none" stroke="#000" stroke-opacity=".35" stroke-width=".03"/>`;
  }
  const f = v => (Math.round(v * 1000) / 1000).toString();

  /** A photo as the ball: the image clipped to the circle, with the same shading. */
  function unitPhoto(src, id) {
    return `<g clip-path="url(#${id}-cl)"><image href="${String(src).replace(/"/g, "&quot;")}" x="-1" y="-1" width="2" height="2" preserveAspectRatio="xMidYMid slice"/></g>
      <circle r="1" fill="url(#${id}-sh)" opacity=".6"/><circle r=".985" fill="none" stroke="#000" stroke-opacity=".35" stroke-width=".03"/>`;
  }

  /** Official picture URL at about `px` pixels where the server can resize (Shopify CDN). */
  function imgUrl(u, px) {
    if (!u) return "";
    try {
      const x = new URL(u);
      if (x.hostname === "cdn.shopify.com" || /\/cdn\/shop\//.test(x.pathname)) x.searchParams.set("width", String(Math.min(800, Math.max(64, Math.round(px)))));
      return x.href;
    } catch { return ""; }
  }
  const official = (ball, px) => (ball && /^https:\/\//.test(ball.image || "") ? imgUrl(ball.image, px) : "");
  const unitOfficial = (src) => `<image class="ball-official" href="${src.replace(/&/g, "&amp;").replace(/"/g, "&quot;")}" x="-1.08" y="-1.08" width="2.16" height="2.16" preserveAspectRatio="xMidYMid meet"/>`;
  let n = 0;
  /** Standalone SVG picture of a ball. */
  function svg(ball, { size = 48, id, drilled = false, photo = "", title = "" } = {}) {
    const k = id || `ba${++n}`;
    const off = !photo && official(ball, size * 2);
    return `<svg class="ballart" width="${size}" height="${size}" viewBox="-1.04 -1.04 2.08 2.08" role="img" aria-label="${title.replace(/"/g, "&quot;")}" focusable="false"><defs>${defs(ball, k)}</defs>${photo ? unitPhoto(photo, k) : (off ? `<g class="ball-drawn">${unitBody(ball, k, { drilled })}</g>${unitOfficial(off)}` : unitBody(ball, k, { drilled }))}</svg>`;
  }
  /** Ball for use inside another SVG: centred at (x, y), radius r. Needs defs(ball, id) in that SVG. */
  function body(ball, id, x, y, r, { drilled = false, photo = "" } = {}) {
    const off = !photo && official(ball, r * 4);
    return `<g transform="translate(${f(x)} ${f(y)}) scale(${f(r)})">${photo ? unitPhoto(photo, id) : (off ? `<g class="ball-drawn">${unitBody(ball, id, { drilled })}</g>${unitOfficial(off)}` : unitBody(ball, id, { drilled }))}</g>`;
  }

  // The drawn ball is only a stand-in: once the official picture has loaded, hide it,
  // so its edge does not show around the picture's own margin.
  if (typeof document !== "undefined") document.addEventListener("load", e => {
    const t = e.target;
    if (t && t.classList && t.classList.contains("ball-official") && t.previousElementSibling && t.previousElementSibling.classList.contains("ball-drawn")) t.previousElementSibling.style.visibility = "hidden";
  }, true);
  return { svg, defs, body, colours, coverKind, imgUrl, NAMED };
});
