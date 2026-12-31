/*
 * 在庫 (#stock): the shop's stock, one record per ball (js/store.js, kind "stock"). Balls are grouped by model and weight;
 * each ball has its USBC No. (the serial engraved on it, also needed to register a ball for a tournament), purchase
 * cost and selling price. A ball is reserved for a customer (it becomes their planned arsenal ball), sold when that ball
 * is drilled, and back on the shelf when the planned ball is removed. Receiving balls, editing a ball's USBC No. and
 * prices, and deleting a ball need the stock.manage permission; the purchase cost is shown only to those who have it.
 */
(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const PS = () => window.ProShop;
  const can = (p) => !window.LabGate || window.LabGate.can(p);
  const yen = (v) => (v == null ? "—" : `¥${Number(v).toLocaleString("ja-JP")}`);
  const toast = (m) => { const t = $("toast"); if (!t) return; t.textContent = m; t.classList.add("show"); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove("show"), 2800); };
  const ui = { q: "", show: "stock", open: new Set(), edit: null, adding: false, pick: null, find: "" };
  const hitsSeen = new Map();   // key → search hit (a model only on the USBC list carries its own ball values)
  const hitHtml = (hits) => hits.map((h) => { hitsSeen.set(h.key, h); return `<button type="button" class="cathit" data-key="${esc(h.key)}"><b>${esc(h.ja || h.name)}</b><span>${esc(h.brand)}${h.ja ? `・${esc(h.name)}` : ""}</span></button>`; }).join("");

  function ballLabel(b) {
    if (!b) return { ja: "（ボール不明）", en: "" };
    const cat = PS() && PS().store.catalog, ja = cat && cat.jaNames ? cat.jaNames(b.brand, b.name) : [];
    return { ja: ja.length ? ja[0].ja : `${b.brand} ${b.name}`, en: `${b.brand} ${b.name}` };
  }
  const customerName = (id) => { const st = PS().store, c = id && st.customer(id); return c ? `${window.ProStore.displayName(c) || "（名前なし）"} 様` : ""; };

  function render() {
    const ps = PS(); if (!ps || $("wsStock").hidden) return;
    const st = ps.store, manage = can("stock.manage"), cur = ps.current().customer;
    $("skAddBtn").hidden = !manage;
    $("skAddBtn").setAttribute("aria-expanded", String(ui.adding));
    $("skAdd").hidden = !(manage && ui.adding);
    if (manage && ui.adding) renderAdd();
    $("skCust").innerHTML = cur
      ? `<p class="note">選択中：<b>${esc(window.ProStore.displayName(cur) || "新しいお客様")} 様</b>。在庫のボールの「押さえる」で、このお客様のこれから開けるボールに登録します。</p>`
      : `<p class="note small">お客様を選ぶと、在庫のボールをそのお客様に押さえられます。</p>`;
    const q = ui.q.trim().toLowerCase();
    const groups = st.stockGroups().filter((g) => {
      const l = ballLabel(g.ball);
      if (q && ![l.ja, l.en, ...g.units.map((u) => u.serial)].some((t) => String(t).toLowerCase().includes(q))) return false;
      return ui.show === "all" ? true : ui.show === "sold" ? g.sold > 0 : g.stock + g.reserved > 0;
    }).sort((a, b) => ballLabel(a.ball).en.localeCompare(ballLabel(b.ball).en) || a.weightLb - b.weightLb);
    const total = st.stock().reduce((n, u) => { n[u.status]++; return n; }, { stock: 0, reserved: 0, sold: 0 });
    $("skSum").innerHTML = `在庫 <b>${total.stock}</b> 個・押さえ済み <b>${total.reserved}</b> 個・販売済み <b>${total.sold}</b> 個`;
    document.querySelectorAll("#skShow [data-show]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.show === ui.show)));
    if (!groups.length) {
      $("skList").innerHTML = `<p class="note">${st.stock().length ? "該当するボールがありません。" : manage ? "まだ在庫がありません。「＋ 入荷を登録」から登録します。" : "まだ在庫がありません。"}</p>`;
      return;
    }
    $("skList").innerHTML = groups.map((g) => {
      const l = ballLabel(g.ball), open = ui.open.has(g.key) || !!q;
      const units = g.units.filter((u) => ui.show === "all" || (ui.show === "sold" ? u.status === "sold" : u.status !== "sold"))
        .sort((a, b) => ({ stock: 0, reserved: 1, sold: 2 }[a.status] - { stock: 0, reserved: 1, sold: 2 }[b.status]) || String(a.serial).localeCompare(String(b.serial)));
      return `<details class="sk-g" data-g="${esc(g.key)}"${open ? " open" : ""}>
        <summary><span class="sk-pic" aria-hidden="true">${window.BallArt ? window.BallArt.svg(g.ball, { size: 44 }) : ""}</span>
          <span class="sk-name"><b>${esc(l.ja)}</b><small>${esc(l.en)}・${g.weightLb} lb</small></span>
          <span class="sk-n"><span class="sk-c sk-ok"><b>${g.stock}</b>在庫</span><span class="sk-c"><b>${g.reserved}</b>押さえ</span><span class="sk-c"><b>${g.sold}</b>販売</span></span>
          <span class="sk-p">${g.price ? (g.price[0] === g.price[1] ? yen(g.price[0]) : `${yen(g.price[0])}〜${yen(g.price[1])}`) : ""}</span></summary>
        <div class="wrap"><table class="sk-t"><thead><tr><th scope="col">USBC No.</th><th scope="col">状態</th><th scope="col">お客様</th><th scope="col">売価</th>${manage ? `<th scope="col">仕入れ値</th>` : ""}<th scope="col">入荷日</th><th scope="col"><span class="sr">操作</span></th></tr></thead>
        <tbody>${units.map((u) => row(u, manage, cur)).join("")}</tbody></table></div>
      </details>`;
    }).join("");
  }
  function row(u, manage, cur) {
    if (ui.edit === u.id) {
      return `<tr class="sk-edit" data-u="${esc(u.id)}">
        <td data-l="USBC No."><input data-f="serial" value="${esc(u.serial)}" aria-label="USBC No." autocomplete="off" spellcheck="false"></td>
        <td class="c-st">${esc(window.ProStore.STOCK_STATUS[u.status])}</td><td class="c-who"${u.customerId ? "" : ' data-empty="1"'}>${esc(customerName(u.customerId))}</td>
        <td data-l="売価"><input data-f="price" type="number" min="0" step="100" value="${u.price ?? ""}" aria-label="売価（円）"></td>
        <td data-l="仕入れ値"><input data-f="cost" type="number" min="0" step="100" value="${u.cost ?? ""}" aria-label="仕入れ値（円）"></td>
        <td data-l="入荷日"><input data-f="receivedAt" type="date" value="${esc(u.receivedAt)}" aria-label="入荷日"></td>
        <td class="c-act"><div class="sk-acts"><button type="button" class="btn sm primary" data-act="save">保存</button><button type="button" class="btn sm" data-act="cancel">やめる</button></div></td></tr>`;
    }
    const who = u.customerId ? `<button type="button" class="linkbtn" data-act="cust" data-c="${esc(u.customerId)}" data-i="${esc(u.itemId || "")}">${esc(customerName(u.customerId) || "（削除されたお客様）")}</button>` : "";
    return `<tr data-u="${esc(u.id)}" class="st-${u.status}">
      <th scope="row">${u.serial ? `<code>${esc(u.serial)}</code>` : `<span class="muted">未入力</span>`}</th>
      <td class="c-st"><span class="sk-st ${u.status}">${esc(window.ProStore.STOCK_STATUS[u.status])}</span>${u.soldAt ? `<small> ${esc(u.soldAt)}</small>` : ""}</td>
      <td class="c-who"${who ? "" : ' data-empty="1"'}>${who}</td><td data-l="売価">${yen(u.price)}</td>${manage ? `<td data-l="仕入れ値">${yen(u.cost)}</td>` : ""}<td data-l="入荷日">${esc(u.receivedAt || "—")}</td>
      <td class="c-act"><div class="sk-acts">${u.status === "stock" && cur ? `<button type="button" class="btn sm primary" data-act="reserve">押さえる</button>` : ""}
        ${manage ? `<button type="button" class="btn sm" data-act="edit">編集</button>` : ""}
        ${manage && u.status === "stock" ? `<button type="button" class="btn sm danger" data-act="del">削除</button>` : ""}</div></td></tr>`;
  }

  // ---------- receiving balls ----------
  function renderAdd() {
    const ps = PS(), cat = ps.store.catalog, b = ui.pick ? ps.store.resolveBall(ui.pick) : null;
    const hits = ui.find && cat.searchJa ? cat.searchJa(ui.find, 20) : [];
    $("skPick").innerHTML = b
      ? `<p class="sk-chosen"><b>${esc(ballLabel(b).ja)}</b> <small>${esc(ballLabel(b).en)}</small> <button type="button" class="linkbtn" id="skRepick">選び直す</button></p>`
      : `<input type="search" id="skFind" value="${esc(ui.find)}" placeholder="例：ファントム、Phaze" autocomplete="off" aria-label="ボール名で探す"><div class="sk-hits" id="skHits">${hitHtml(hits)}</div>`;
  }
  $("skAdd").addEventListener("input", (e) => {
    if (e.target.id !== "skFind") return;
    ui.find = e.target.value;
    const cat = PS().store.catalog, hits = ui.find ? cat.searchJa(ui.find, 20) : [];
    $("skHits").innerHTML = hitHtml(hits);
  });
  $("skAdd").addEventListener("click", (e) => {
    const h = e.target.closest("[data-key]");
    if (h) { const x = hitsSeen.get(h.dataset.key); ui.pick = x && !x.hasSpec && x.ball ? { ballKey: x.key, ball: x.ball } : { ballKey: h.dataset.key }; renderAdd(); $("skWeight").focus(); return; }
    if (e.target.closest("#skRepick")) { ui.pick = null; renderAdd(); const f = $("skFind"); if (f) f.focus(); }
  });
  $("skAdd").addEventListener("submit", (e) => {
    e.preventDefault();
    const st = PS().store;
    try {
      if (!ui.pick) throw new Error("ボールを選んでください");
      const serials = $("skSerials").value.split(/[\n,、，]+/).map((x) => x.trim()).filter(Boolean);
      const out = st.addStock(ui.pick, { weightLb: +$("skWeight").value, serials, count: serials.length ? 0 : +$("skCount").value || 0,
        cost: $("skCost").value, price: $("skPrice").value, receivedAt: $("skDate").value, note: $("skNote").value.trim() });
      const g = `${ui.pick.ballKey}|${+$("skWeight").value}`; ui.open.add(g);
      toast(`${out.length} 個を在庫に登録しました`);
      $("skSerials").value = ""; $("skCount").value = "1"; ui.adding = false; ui.show = "stock"; render();
      const d = document.querySelector(`#skList [data-g="${CSS.escape(g)}"]`); if (d) { d.scrollIntoView({ block: "nearest" }); d.querySelector("summary").focus(); }
    } catch (err) { $("skMsg").textContent = err.message; }
  });
  $("skAddBtn").addEventListener("click", () => {
    ui.adding = !ui.adding; $("skMsg").textContent = "";
    if (ui.adding && !$("skDate").value) $("skDate").value = window.ProStore.today();
    render(); if (ui.adding) { const f = $("skFind") || $("skWeight"); if (f) f.focus(); }
  });
  $("skAddCancel").addEventListener("click", () => { ui.adding = false; render(); $("skAddBtn").focus(); });

  // ---------- list ----------
  $("skQ").addEventListener("input", (e) => { ui.q = e.target.value; render(); });
  $("skShow").addEventListener("click", (e) => { const b = e.target.closest("[data-show]"); if (!b) return; ui.show = b.dataset.show; render(); });
  $("skList").addEventListener("toggle", (e) => { const d = e.target.closest("details[data-g]"); if (!d) return; if (d.open) ui.open.add(d.dataset.g); else ui.open.delete(d.dataset.g); }, true);
  $("skList").addEventListener("click", (e) => {
    const b = e.target.closest("[data-act]"); if (!b) return;
    const ps = PS(), st = ps.store, tr = b.closest("tr"), id = tr && tr.dataset.u, u = id && st.stockUnit(id);
    try {
      if (b.dataset.act === "reserve") {
        const c = ps.current().customer; if (!c || !u) return;
        const it = st.reserveStock(id, c.id);
        toast(`${window.ProStore.displayName(c)} 様のこれから開けるボールに登録しました${u.serial ? `（USBC No. ${u.serial}）` : ""}`);
        ps.loadItem(it.id, true); window.LabShell.goTab("arsenal"); ps.goArsenal("item");
        return;
      }
      if (b.dataset.act === "cust") {
        const cid = b.dataset.c; if (!st.customer(cid)) return;
        ps.selectCustomer(cid); window.LabShell.goTab("arsenal");
        if (b.dataset.i && st.item(b.dataset.i)) { ps.loadItem(b.dataset.i, true); ps.goArsenal("item"); }
        return;
      }
      if (b.dataset.act === "edit") { ui.edit = id; render(); const f = document.querySelector(`#skList tr[data-u="${CSS.escape(id)}"] input`); if (f) f.focus(); return; }
      if (b.dataset.act === "cancel") { ui.edit = null; render(); return; }
      if (b.dataset.act === "save") {
        const v = (f) => tr.querySelector(`[data-f="${f}"]`).value;
        st.updateStock(id, { serial: v("serial"), price: v("price"), cost: v("cost"), receivedAt: v("receivedAt") });
        ui.edit = null; render(); toast("保存しました"); return;
      }
      if (b.dataset.act === "del") {
        if (b.dataset.armed) { st.removeStock(id); render(); toast("在庫から削除しました"); return; }
        b.dataset.armed = "1"; b.textContent = "もう一度押すと削除"; setTimeout(() => { if (b.isConnected) { delete b.dataset.armed; b.textContent = "削除"; } }, 4000);
      }
    } catch (err) { toast(err.message); }
  });

  if (window.ProShop) window.ProShop.onChange(() => render());
  window.StockUI = { render };
})();
