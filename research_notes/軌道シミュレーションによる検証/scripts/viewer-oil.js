// Runs the viewer's own oil-grid code (kegel-pattern-3d.html) in Node, so the simulation sees exactly what the viewer draws.
const fs = require("fs"), path = require("path"), vm = require("vm");
const ROOT = path.resolve(__dirname, "../../..");
const html = fs.readFileSync(path.join(ROOT, "kegel-pattern-3d.html"), "utf8");
const a = html.indexOf("const NB = 39"), b = html.indexOf("// ---------- zones ----------");
const src = html.slice(a, b).replace(/^const \$ = .*$/m, "").replace(/^const state = .*$/m, "");
const ctx = { Math, Float64Array, Array, Number, String, Object, Set, JSON };
vm.createContext(ctx);
vm.runInContext(src + "\nthis.oilGrid = oilGrid; this.UL_PER_UNIT = UL_PER_UNIT;", ctx);
module.exports = { oilGrid: ctx.oilGrid, UL_PER_UNIT: ctx.UL_PER_UNIT, ROOT };
