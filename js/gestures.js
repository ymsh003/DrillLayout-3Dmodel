/*
 * Touch and mouse gestures for the 3D views, shared by the drill model and the lane views.
 * One pointer drags; two pointers pinch (zoom) and move together (tilt); a double tap or double click resets.
 * Moving from two pointers back to one does not make the view jump.
 */
(() => {
  "use strict";
  function attach(el, h) {
    const pts = new Map();
    let last = null, tap = null, moved = 0;
    const two = () => { const [a, b] = [...pts.values()]; return { d: Math.hypot(a.x - b.x, a.y - b.y), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; };
    el.addEventListener("pointerdown", (e) => {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      try { el.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pts.size === 1) { moved = 0; last = { x: e.clientX, y: e.clientY }; if (h.onStart) h.onStart(e); }
      else if (pts.size === 2) last = two();
    });
    el.addEventListener("pointermove", (e) => {
      if (!pts.has(e.pointerId)) return;
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pts.size === 1 && last) {
        const dx = e.clientX - last.x, dy = e.clientY - last.y;
        last = { x: e.clientX, y: e.clientY }; moved += Math.abs(dx) + Math.abs(dy);
        if (h.onDrag && (dx || dy)) h.onDrag(dx, dy, e);
      } else if (pts.size === 2 && last) {
        const t = two();
        if (h.onPinch && last.d > 0 && t.d > 0) h.onPinch(t.d / last.d);
        if (h.onTwoDrag) h.onTwoDrag(t.x - last.x, t.y - last.y);
        last = t; moved += 99;
      }
    });
    const up = (e, cancelled) => {
      if (!pts.has(e.pointerId)) return;
      pts.delete(e.pointerId);
      if (pts.size === 1) { const [p] = [...pts.values()]; last = { x: p.x, y: p.y }; return; }   // two → one: carry on from here
      if (pts.size) return;
      last = null;
      if (h.onEnd) h.onEnd(e);
      if (cancelled || moved > 10) { tap = null; return; }
      const now = performance.now();
      if (tap && now - tap.t < 320 && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) < 30) { tap = null; if (h.onDoubleTap) h.onDoubleTap(e); }
      else tap = { t: now, x: e.clientX, y: e.clientY };
    };
    el.addEventListener("pointerup", (e) => up(e, false));
    el.addEventListener("pointercancel", (e) => up(e, true));
    el.addEventListener("lostpointercapture", (e) => { if (pts.has(e.pointerId)) up(e, true); });
    // mouse wheel and trackpad pinch (ctrl + wheel)
    el.addEventListener("wheel", (e) => {
      if (!h.onPinch) return;
      e.preventDefault();
      h.onPinch(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015)));
    }, { passive: false });
  }
  // a bar under a view: what the gestures do, in a few words, and buttons that do the same with one tap
  // (WCAG 2.5.1 / 2.5.7: anything done with a pinch or a drag can also be done with a single pointer)
  const COARSE = window.matchMedia("(pointer: coarse)");
  function bar(el, o) {
    const b = document.createElement("div");
    b.className = "gbar";
    const tip = document.createElement("span");
    tip.className = "gtip";
    // one phrase per span, so a narrow view breaks between phrases, not inside one
    const setTip = () => { tip.replaceChildren(...(COARSE.matches ? o.touch : o.mouse).split("　").map((t) => Object.assign(document.createElement("span"), { textContent: t }))); };
    setTip(); if (COARSE.addEventListener) COARSE.addEventListener("change", setTip);
    b.appendChild(tip);
    const btn = (txt, label, fn) => {
      const x = document.createElement("button");
      x.type = "button"; x.className = "gbtn"; x.textContent = txt; x.setAttribute("aria-label", label); x.title = label;
      x.addEventListener("click", fn); b.appendChild(x);
    };
    if (o.zoom) { btn("−", "縮小", () => o.zoom(1 / 1.25)); btn("＋", "拡大", () => o.zoom(1.25)); }
    if (o.reset) btn("↺", "元の向きに戻す", o.reset);
    el.insertAdjacentElement("afterend", b);
    return b;
  }
  window.Gestures = { attach, bar, coarse: () => COARSE.matches };
})();
