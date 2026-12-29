// Kegel Pattern Library API JSON → app pattern, with every load screen (buff-only ones too) for the machine speed
module.exports = function conv(d) {
  d = d.Pattern || d;
  const all = [...d.ForwardLoadscreens, ...d.ReverseLoadscreens].filter((l) => Math.abs(l.EndDistance - l.StartDistance) > 1e-6 || l.Loads > 0);
  const m = (l) => ({ dir: l.Type === "Forward" ? "F" : "R", b0: Math.min(l.Start, l.Stop), b1: Math.max(l.Start, l.Stop), loads: l.Loads, ul: l.Microliter,
    d0: Math.min(l.StartDistance, l.EndDistance), d1: Math.max(l.StartDistance, l.EndDistance), speed: l.SpeedIps });
  return { name: d.Name, distance: d.Distance, reverseBrushDrop: d.ReverseDropBrushDistance, loads: all.filter((l) => l.Loads > 0 && l.Start > 0).map(m), screens: all.map(m) };
};
