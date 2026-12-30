/*
 * Furigana from the IME. While a Japanese name is being typed, the composition holds the reading in kana
 * (やまだ) until it is converted (山田). The last all-kana composition of each conversion is kept and
 * appended to the reading, which fills the furigana field as hiragana. Once the user types in the furigana
 * field it is theirs and is no longer overwritten (clearing it hands it back).
 */
(() => {
  "use strict";
  const KANA = /^[\u3041-\u3096\u30a1-\u30fa\u30fc\u309b\u309c\s\u3000]+$/;
  const hira = (t) => t.replace(/[\u30a1-\u30f6]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60)).replace(/[\s\u3000]+/g, "");
  function attach(nameEl, kanaEl, save) {
    if (!nameEl || !kanaEl) return;
    let auto = kanaEl.value === "", reading = auto ? "" : null, pending = "";
    const fill = () => { if (!auto || reading == null) return; if (kanaEl.value !== reading) { kanaEl.value = reading; save(reading); } };
    kanaEl.addEventListener("input", () => { auto = kanaEl.value === ""; if (auto) reading = ""; });
    nameEl.addEventListener("compositionstart", () => { pending = ""; });
    nameEl.addEventListener("compositionupdate", (e) => {
      const d = String(e.data || "").replace(/[a-zA-Z']+$/, "");   // romaji still being typed after the kana
      if (d && KANA.test(d)) pending = d;
    });
    nameEl.addEventListener("compositionend", () => {
      if (reading == null) reading = "";
      if (pending) reading += hira(pending);
      pending = ""; fill();
    });
    nameEl.addEventListener("input", (e) => {
      if (e.isComposing) return;
      const v = nameEl.value.trim();
      if (!v) reading = "";
      else if (KANA.test(v)) reading = hira(v);            // typed or pasted in kana: the name is its own reading
      else if (reading == null) return;
      fill();
    });
  }
  window.Furigana = { attach, hira };
})();
