/*
 * Coverstock strength as the makers publish it (order only: the charts give no numbers).
 *  - Storm "Core & Cover Strength Chart" (2026-12-08): one list of covers and one of cores, strongest first.
 *  - Roto Grip "Cover & Core Strength Chart" (2026-07-27): one list per cover type (solid / hybrid / pearl), most
 *    aggressive first; the chart does not rank across types. Its cores are listed by how early they read (with their
 *    RG), not by strength, so only the covers are used for Roto Grip.
 *  - 900 Global Reserve Blend: "The RB number indicates the relative strength of the coverstock within the 900 Global
 *    lineup" (RB82 cleanest … RB94 strongest current).
 * Both charts are posted by the Japanese distributor ハイスポーツ on its コア・カバーストック一覧 page; copies are in
 * research_notes/cover_strength/. Each scale is the maker's own: a position is a strength within that brand.
 */
window.COVER_STRENGTH = {
  updated: "2026-12-30",
  sources: {
    storm: { label: "Storm Core & Cover Strength Chart（2026-12-08、ハイスポーツ掲載）", url: "https://hi-sp.co.jp/core-document/" },
    roto: { label: "Roto Grip Cover & Core Strength Chart（2026-07-27、ハイスポーツ掲載）", url: "https://hi-sp.co.jp/core-document/" },
    g900: { label: "900 Global: Understanding the Reserve Blend Coverstock System（Storm）", url: "https://www.stormbowling.com/read/understanding-900-global-reserve-blend-coverstock-system" }
  },
  storm: ["ARC", "EXO+", "EXO", "N2X", "NeX+", "NeX", "GI-26", "TX-25", "TX-23", "ReX", "GI-21", "NRG Pro", "NRG-3", "NRG-2", "RX", "XT",
    "XT Shine", "NRG", "TX-16", "A2S", "A1S", "R2S Nano", "R4S", "R3X", "R3S", "R2X", "NRG Smooth", "R2S", "R2S DEEP", "Reactor", "RPM",
    "Controll XL Urethane", "Controll Urethane", "Stabilyze Urethane", "Controll 78 Urethane", "U1S"],
  /** Storm's chart ranks cores in one list too (strongest first); used with the cover for Storm balls. */
  stormCores: ["G2", "Supercoil", "RAD4", "RAD-X", "Element Max", "Solarion", "Atomic", "Shape-Lock HD", "Axis Gradient", "Torque", "Sentinel",
    "Ignition", "Catalyst", "RAD-E", "ID", "RAD-A", "RAD-TQ", "RAD+", "Element Tour", "Tensor", "F-8", "Oscillator", "Torsion", "Velocity", "Orbital",
    "Vector", "Centripetal", "Centripetal HD", "Booster", "Atmos", "Inverted Fe2 Tech", "Circuit", "C3 Control", "Warp", "Equalizer", "Surge",
    "Radius Weight Block", "Capacitor", "Traditional 3-piece"],
  /** Catalog core names that the chart writes differently. */
  coreAlias: { C3C: "C3 Control" },
  roto: {
    solid: ["Hyper-Response II", "Hyper-Response", "MicroTraX Plus", "MicroTrax", "Hyper X", "E-R1", "NanoStar", "G-R1", "XtremeTrax", "V-R1",
      "OptiTrax", "eTrax ULTRA", "U-R1", "eTrax PLUS", "eTrax", "PURE-Response", "VTC Plus", "VTC"],
    hybrid: ["Hyper-Response II", "Hyper-Response", "MicroTraX Plus", "MicroTrax", "Hyper X", "E-R1", "NanoStar", "G-R1", "XtremeTrax", "V-R1",
      "OptiTrax", "eTrax ULTRA", "U-R1", "eTrax PLUS", "eTrax", "PURE-Response", "VTC Plus", "VTC"],
    pearl: ["Hyper-Response II", "Hyper-Response", "MicroTraX Plus", "MicroTrax", "Hyper X", "E-R1", "NanoStar", "G-R1", "XtremeTrax+", "XtremeTrax",
      "V-R1", "OptiTrax", "ExtremeTrax", "eTrax ULTRA", "U-R1", "eTrax PLUS", "eTrax", "PURE-Response", "VTC Plus", "VTC"]
  },
  g900: { min: 82, max: 94 }
};
