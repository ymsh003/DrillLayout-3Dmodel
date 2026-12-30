/*
 * What published pattern reviews say, shown beside the recommendation (おすすめ) as references.
 * Collected 2026-12-30; details and quotes in research_notes/pattern_reviews/README.md.
 * They are not used by the physics: the simulation gives the line, these give the coaches' starting points.
 */
window.PATTERN_NOTES = {
  sources: {
    kegelLen: { label: "Kegel「Length vs. Volume」", url: "https://kegel.net/articles/oil-pattern-length-vs-volume" },
    kegelLS: { label: "Kegel「The Long and the Short of It」", url: "https://kegel.net/articles/long-and-short-oil-pattern-play-and-ball-choices" },
    btm4: { label: "Bowling This Month「Four Variables for Understanding Oil Patterns」", url: "https://www.bowlingthismonth.com/quick-tips/four-variables-for-understanding-oil-patterns/" },
    r31: { label: "31 の法則（Kegel Training Center 発祥）", url: "https://bowlinglife.eu/knowing-the-lanes-the-rule-of-31" },
    pbaFlyer: { label: "USBC「PBA Experience パターン解説」（2012年）", url: "https://images.bowl.com/bowl/media/legacy/internap/bowl/sportbowling/pdfs/PBA_Exp_Pattern_Flyer.pdf" }
  },
  /**
   * PBA "animal" patterns: the 2012 flyer (ft = length then; the patterns have been revised since) and the USBC videos.
   * bp = the breakpoint boards a player gives, play = the boards the ball is played on, minBoard = outside of it is out of play.
   */
  patterns: [
    { match: "chameleon", name: "カメレオン", src: "pbaFlyer", ft: 39, play: [5, 15], video: "https://www.youtube.com/watch?v=e9GoBSw3FEE",
      say: "レーンの表面と荒れ具合しだいで 5〜15 枚目のどこでも立てる。まずは中くらいの強さのボールから。",
      pro: "Pete Weber：3〜4 番スパットの間から。ボールは 2 番スパットより内側に保ち、オイルに合わせて左へ、強いボールで深く。" },
    { match: "cheetah", name: "チーター", src: "pbaFlyer", ft: 35, video: "https://www.youtube.com/watch?v=evO_UKlRpvE",
      say: "できるだけガター寄りで、できるだけ長く外を使う。素直に転がるボールが合う。",
      pro: "Eugene McCune：いちばん右に立ち、表面を荒らした素直に転がるボールで。レーンが荒れたら球速を上げ、内へは移らない。" },
    { match: "scorpion", name: "スコーピオン", src: "pbaFlyer", ft: 41, bp: [7, 10], video: "https://www.youtube.com/watch?v=SIg3LFjoPNQ",
      say: "ハウスコンディションに近い長さで、トラック（よく使われる 10 枚目付近）から始める。最初は強いボール、内へ移るにつれて弱いボールへ。",
      pro: "Sean Rash：10〜12 枚目から、ブレイクポイントは 7〜10 枚目。" },
    { match: "shark", name: "シャーク", src: "pbaFlyer", ft: 43, bp: [14, 15], minBoard: 10, video: "https://www.youtube.com/watch?v=k6MS51awZCE",
      say: "10 枚目より外は使えない。球速は遅めから、ボールは強めから。",
      pro: "Jason Belmonte：スパットで 23 枚目あたり、ブレイクポイントは 14〜15 枚目。ポケットから離れたブレイクにはしない。" },
    { match: "viper", name: "バイパー", src: "pbaFlyer", ft: 37, video: "https://www.youtube.com/watch?v=yABH4c8aMb4",
      say: "外から始め、レーンの変化に合わせて動く。最初は素直に転がるボール、次に手前をすっきり抜けて奥で曲がるボールへ。",
      pro: "" }
  ]
};
