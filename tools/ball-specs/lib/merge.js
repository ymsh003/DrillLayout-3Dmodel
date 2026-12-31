"use strict";
/*
 * Merges freshly parsed records into the existing catalog ("last known good"):
 * - a ball is never removed: retired balls stay valid for customers who own them
 * - a value is replaced only by a validated new value; weights not on the new page are kept
 * - each ball records when it was first seen and last confirmed at its source
 * - every change is listed, so a person can review the update before it ships
 * - manual overrides (overrides.json) are applied last and win
 */
const { nameKey } = require("../../../js/catalog.js");

const keyOf = r => `${nameKey(r.brand)}|${nameKey(r.name)}`;
const FIELDS = ["sku", "cover", "coverType", "surface", "color", "core", "coreType", "hardness", "releaseDate", "line", "status", "image", "sourceLabel", "sourceUrl"];

function merge(existing, fresh, { today, overrides = [] } = {}) {
  const byKey = new Map();
  for (const r of existing) byKey.set(keyOf(r), { ...r, specsByWeight: { ...(r.specsByWeight || {}) } });
  const changes = { added: [], updated: [], confirmed: 0 };
  for (const r of fresh) {
    const k = keyOf(r), old = byKey.get(k);
    if (!old) { byKey.set(k, { ...r, firstSeen: today, checked: today }); changes.added.push({ brand: r.brand, name: r.name, weights: Object.keys(r.specsByWeight) }); continue; }
    const diffs = [];
    for (const f of FIELDS) if (r[f] && r[f] !== old[f]) { diffs.push(`${f}: ${old[f] || "—"} → ${r[f]}`); old[f] = r[f]; }
    for (const [w, s] of Object.entries(r.specsByWeight)) {
      const o = old.specsByWeight[w];
      const same = o && +o.rg === s.rg && +o.diff === s.diff && (+o.intDiff || 0) === (s.intDiff || 0);
      if (!same) { diffs.push(`${w} lb: ${o ? fmt(o) : "なし"} → ${fmt(s)}`); old.specsByWeight[w] = s; }
    }
    old.checked = today; if (!old.firstSeen) old.firstSeen = old.checked;
    if (diffs.length) changes.updated.push({ brand: old.brand, name: old.name, diffs }); else changes.confirmed++;
  }
  for (const o of overrides) {
    const k = keyOf(o), cur = byKey.get(k) || { brand: o.brand, name: o.name, specsByWeight: {}, firstSeen: today };
    const { reason, source, ...vals } = o;
    Object.assign(cur, vals, { specsByWeight: { ...cur.specsByWeight, ...(vals.specsByWeight || {}) }, override: { reason: reason || "", source: source || "" } });
    byKey.set(k, cur);
  }
  const balls = [...byKey.values()].sort((a, b) => `${a.brand} ${a.name}`.localeCompare(`${b.brand} ${b.name}`, "en"));
  return { balls, changes };
}
const fmt = s => `RG ${s.rg} / Diff ${s.diff}${s.intDiff ? ` / 中間 ${s.intDiff}` : ""}`;

module.exports = { merge, keyOf };
