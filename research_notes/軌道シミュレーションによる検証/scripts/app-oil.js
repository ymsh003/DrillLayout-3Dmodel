// Runs the app's oil-grid code (js/lane-app.js: Hooper's two-brush model for Kegel machines) in Node,
// so the v3 simulation sees exactly the oil the app draws.
const fs = require("fs"), path = require("path"), vm = require("vm");
const ROOT = path.resolve(__dirname, "../../..");
const js = fs.readFileSync(process.env.LANE_APP || path.join(ROOT, "js/lane-app.js"), "utf8");
const a = js.indexOf('"use strict";') + 13, b = js.indexOf("// ---------- zones ----------");
const ctx = { Math, Float64Array, Array, Number, String, Object, Set, JSON, window: {}, document: { getElementById: () => null } };
vm.createContext(ctx);
vm.runInContext(js.slice(a, b) + "\nthis.oilGrid = oilGrid; this.UL_PER_UNIT = UL_PER_UNIT;", ctx);
module.exports = { oilGrid: ctx.oilGrid, UL_PER_UNIT: ctx.UL_PER_UNIT, ROOT };
