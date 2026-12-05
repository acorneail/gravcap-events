// Server ordering on the phone: build an order from the Square menu, send it. Food goes to the kitchen iPad, drinks to the Bar screen.
// Also: My tabs (add more to a tab), the Bar screen (bartender) and manager tools. Plain steps, big targets, one hand.
import { api, esc, money, fmtTime, toast } from "./common.js";

const view = document.getElementById("posView"), nav = document.getElementById("posNav"), overlay = document.getElementById("posOverlay"), title = document.getElementById("posTitle");
const CHECK = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>`;
const ROUTE = { food: "Kitchen", drink: "Bar", none: "Square only" };
let access = null, menu = null, timer = null;
const cart = { lines: [], crid: null, who: { table: "", tab: "" }, cat: null, q: "" };
let addingTab = null; // { id, name } when adding a round to an existing tab

const newKey = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}${Math.random().toString(16).slice(2)}`).replace(/[^A-Za-z0-9-]/g, "") .padEnd(20, "0");
const lineCents = (l) => (l.v.price_cents + l.mods.reduce((s, m) => s + m.price_cents, 0)) * l.qty;
const cartCents = () => cart.lines.reduce((s, l) => s + lineCents(l), 0);
const cartCount = () => cart.lines.reduce((s, l) => s + l.qty, 0);
const fromPrice = (it) => { const p = it.variations.filter((v) => !v.variable).map((v) => v.price_cents); return p.length ? (it.variations.length > 1 ? "from " : "") + money(Math.min(...p)) : "ask"; };
const asIso = (v) => (String(v).includes("T") ? String(v) : String(v).replace(" ", "T") + "Z");
const sinceMin = (v) => Math.max(0, Math.floor((Date.now() - new Date(asIso(v)).getTime()) / 60000));

function setNav(active, tabCount = 0, opts = {}) {
  const link = (h, label, extra = "") => `<a href="#${h}" class="${active === h ? "on" : ""}">${label}${extra}</a>`;
  nav.innerHTML = [
    access.server && link("order", addingTab ? "Add items" : "New order"),
    access.server && link("tabs", "My tabs", tabCount ? ` <span class="cnt">${tabCount}</span>` : ""),
    access.can_bar && link("register", "Register", opts.registerCount ? ` <span class="cnt">${opts.registerCount}</span>` : ""),
    access.can_bar && link("bar", "Bar"),
    access.admin && link("tools", "Tools")
  ].filter(Boolean).join("");
}

let payTimer = null;
function close() { clearInterval(payTimer); overlay.innerHTML = ""; }
function sheet(html) {
  overlay.innerHTML = `<div class="pos-sheet-wrap"><button class="pos-sheet-bg" type="button" data-close aria-label="Close"></button><div class="pos-sheet" role="dialog" aria-modal="true">${html}</div></div>`;
  overlay.querySelector("[data-close]").addEventListener("click", close);
  return overlay.querySelector(".pos-sheet");
}

// ---------------- routing between screens ----------------
async function route() {
  clearInterval(timer); close();
  const [h, arg] = (location.hash.replace(/^#/, "") || (access.server ? "order" : access.can_bar ? "register" : "order")).split("/");
  try {
    if (h === "register") return arg ? await showCloseout(Number(arg)) : await showRegister();
    if (h === "tabs") return await showTabs();
    if (h === "bar") return await showBar();
    if (h === "tools") return await showTools();
    if (h === "order" && arg) addingTab = { id: Number(arg) }; else if (h === "order") addingTab = null;
    return await showOrder();
  } catch (e) { view.innerHTML = `<div class="pos-banner err">${esc(e.message)}</div>`; }
}

// ---------------- order screen ----------------
async function showOrder() {
  title.textContent = addingTab ? "Add to a tab" : "Take an order";
  setNav("order");
  if (!access.server) { view.innerHTML = `<div class="empty-state"><strong>Ordering is for servers</strong>Ask a manager to add you to the Server group.</div>`; return; }
  if (!access.enabled) { view.innerHTML = `<div class="empty-state"><strong>Ordering isn't turned on yet</strong>${access.admin ? "Turn it on under Manager tools." : "A manager will turn it on when it's ready."}</div>`; return; }
  if (!menu) menu = await api("/api/pos/menu");
  if (addingTab && !addingTab.name) {
    const t = (await api("/api/pos/tabs")).tabs.find((x) => x.id === addingTab.id);
    if (!t) { addingTab = null; location.hash = "#tabs"; toast("That tab is closed."); return; }
    addingTab.name = t.name;
  }
  if (!cart.crid) cart.crid = newKey();
  const rank = { food: 0, drink: 1, none: 2 };
  menu.categories = menu.categories.map((c, i) => ({ c, i })).sort((a, b) => rank[a.c.route] - rank[b.c.route] || a.i - b.i).map((x) => x.c);
  if (!cart.cat || !menu.categories.some((c) => c.name === cart.cat)) cart.cat = menu.categories[0]?.name || null;
  drawOrder();
}

function drawOrder() {
  const q = cart.q.trim().toLowerCase();
  const items = menu.items.filter((i) => (q ? i.name.toLowerCase().includes(q) || i.category.toLowerCase().includes(q) : i.category === cart.cat));
  let html = "";
  if (menu.example) html += `<div class="pos-banner">EXAMPLE MENU: Square isn't connected yet, so this is a sample menu and orders stay in the app. Real Square items replace it once Square is connected.</div>`;
  if (menu.warning) html += `<div class="pos-banner err">${esc(menu.warning)}</div>`;
  html += `<div class="pos-card">${addingTab
    ? `<div class="pos-adding"><small>ADDING TO TAB</small>${esc(addingTab.name || "…")}<small><a href="#order">Start a new tab instead</a></small></div>`
    : `<div class="pos-who"><label class="pos-field"><span>Table</span><input id="posTable" inputmode="numeric" autocomplete="off" maxlength="6" placeholder="6" value="${esc(cart.who.table)}" /></label>
         <label class="pos-field"><span>Name on tab (optional)</span><input id="posTab" autocomplete="off" maxlength="30" placeholder="Pat" value="${esc(cart.who.tab)}" /></label></div>`}</div>`;
  html += `<div class="pos-search"><input id="posQ" type="search" placeholder="Search the menu" value="${esc(cart.q)}" aria-label="Search the menu" /></div>`;
  if (!q) html += `<div class="pos-cats" role="tablist">${menu.categories.map((c) => `<button class="pos-cat${c.name === cart.cat ? " on" : ""}" type="button" data-cat="${esc(c.name)}" role="tab">${esc(c.name)}</button>`).join("")}</div>`;
  html += items.length ? `<div class="pos-items">${items.map((i) => {
    const out = i.variations.every((v) => v.sold_out || v.variable);
    return `<button class="pos-item" type="button" data-item="${esc(i.id)}"${out ? " disabled" : ""}><span class="pos-iname">${esc(i.name)}</span><span class="pos-iprice">${out ? (i.variations.every((v) => v.sold_out) ? "Sold out" : "On Square") : esc(fromPrice(i))}</span>
      <span class="pos-isub"><span class="pos-route ${i.route}">${ROUTE[i.route]}</span>${i.modifier_lists.some((l) => l.min > 0) ? "Needs a choice" : ""}</span></button>`;
  }).join("")}</div>` : `<div class="empty-state"><strong>Nothing found</strong>Try another word or category.</div>`;
  const n = cartCount();
  html += `<div class="pos-bottombar"><div class="inner"><button class="pos-big" type="button" id="posReview"${n ? "" : " disabled"}><span>Review order${n ? ` (${n})` : ""}</span><span>${n ? money(cartCents()) : "Add items"}</span></button></div></div>`;
  view.innerHTML = html;
  view.querySelector("#posTable")?.addEventListener("input", (e) => { cart.who.table = e.target.value; });
  view.querySelector("#posTab")?.addEventListener("input", (e) => { cart.who.tab = e.target.value; });
  view.querySelector("#posQ").addEventListener("input", (e) => { cart.q = e.target.value; const pos = e.target.selectionStart; drawOrder(); const el = view.querySelector("#posQ"); el.focus(); el.setSelectionRange(pos, pos); });
  view.querySelectorAll("[data-cat]").forEach((b) => b.addEventListener("click", () => { cart.cat = b.dataset.cat; drawOrder(); }));
  view.querySelectorAll("[data-item]").forEach((b) => b.addEventListener("click", () => openItem(menu.items.find((i) => i.id === b.dataset.item))));
  view.querySelector("#posReview").addEventListener("click", openReview);
}

function openItem(it, edit = null) {
  const sel = { v: edit ? edit.v.id : (it.variations.find((v) => !v.sold_out && !v.variable) || it.variations[0]).id, mods: new Set(edit ? edit.mods.map((m) => m.id) : []), qty: edit ? edit.qty : 1, note: edit ? edit.note : "" };
  if (!edit) for (const l of it.modifier_lists) if (l.min > 0) for (const m of l.modifiers) if (m.default && sel.mods.size < 99 && [...sel.mods].filter((id) => l.modifiers.some((x) => x.id === id)).length < l.max) sel.mods.add(m.id);
  const draw = () => {
    const v = it.variations.find((x) => x.id === sel.v);
    const modCents = [...sel.mods].reduce((s, id) => s + (it.modifier_lists.flatMap((l) => l.modifiers).find((m) => m.id === id)?.price_cents || 0), 0);
    const problems = it.modifier_lists.filter((l) => [...sel.mods].filter((id) => l.modifiers.some((m) => m.id === id)).length < l.min);
    const s = sheet(`<h2>${esc(it.name)}</h2>${it.description ? `<p class="desc">${esc(it.description)}</p>` : ""}<span class="pos-route ${it.route}">Goes to ${ROUTE[it.route]}</span>
      ${it.variations.length > 1 ? `<div class="pos-group"><h3>Size</h3>${it.variations.map((x) => `<label class="pos-opt${x.id === sel.v ? " on" : ""}"><input type="radio" name="var" value="${esc(x.id)}"${x.id === sel.v ? " checked" : ""}${x.sold_out || x.variable ? " disabled" : ""} /><span>${esc(x.name)}${x.sold_out ? " (sold out)" : ""}</span><span class="p">${x.variable ? "" : money(x.price_cents)}</span></label>`).join("")}</div>` : ""}
      ${it.modifier_lists.map((l) => `<div class="pos-group"><h3>${esc(l.name)}<em>${l.min > 0 ? "Required" : l.max < l.modifiers.length ? `Up to ${l.max}` : "Optional"}</em></h3>${l.modifiers.map((m) => `<label class="pos-opt${sel.mods.has(m.id) ? " on" : ""}"><input type="${l.selection === "single" ? "radio" : "checkbox"}" name="ml-${esc(l.id)}" data-mod="${esc(m.id)}" data-list="${esc(l.id)}"${sel.mods.has(m.id) ? " checked" : ""} /><span>${esc(m.name)}</span><span class="p">${m.price_cents ? "+" + money(m.price_cents) : ""}</span></label>`).join("")}</div>`).join("")}
      <div class="pos-qty"><button type="button" data-q="-1" aria-label="One less">−</button><b>${sel.qty}</b><button type="button" data-q="1" aria-label="One more">+</button></div>
      <label class="pos-field"><span>Note for the kitchen or bar</span><textarea id="posNote" maxlength="200" placeholder="Allergy, no onion, seat 2…">${esc(sel.note)}</textarea></label>
      ${problems.length ? `<p class="pos-err">Choose ${esc(problems.map((l) => l.name).join(", "))} first.</p>` : ""}
      <div class="pos-sticky"><button class="pos-big gold" type="button" id="posAdd"${problems.length || !v || v.sold_out ? " disabled" : ""}>${edit ? "Save changes" : "Add to order"} · ${money(((v?.price_cents || 0) + modCents) * sel.qty)}</button>
      <button class="pos-ghost" type="button" data-close2>Cancel</button></div>`);
    s.querySelectorAll('input[name="var"]').forEach((i) => i.addEventListener("change", () => { sel.v = i.value; sel.note = s.querySelector("#posNote").value; draw(); }));
    s.querySelectorAll("[data-mod]").forEach((i) => i.addEventListener("change", () => {
      const list = it.modifier_lists.find((l) => l.id === i.dataset.list);
      if (list.selection === "single") for (const m of list.modifiers) sel.mods.delete(m.id);
      if (i.checked) { sel.mods.add(i.dataset.mod); if (list.selection !== "single") { const n = [...sel.mods].filter((id) => list.modifiers.some((m) => m.id === id)); if (n.length > list.max) sel.mods.delete(n[0]); } } else sel.mods.delete(i.dataset.mod);
      sel.note = s.querySelector("#posNote").value; draw();
    }));
    s.querySelectorAll("[data-q]").forEach((b) => b.addEventListener("click", () => { sel.qty = Math.min(20, Math.max(1, sel.qty + Number(b.dataset.q))); sel.note = s.querySelector("#posNote").value; draw(); }));
    s.querySelector("[data-close2]").addEventListener("click", close);
    s.querySelector("#posAdd").addEventListener("click", () => {
      const line = { item: it, v, qty: sel.qty, note: s.querySelector("#posNote").value.trim(), mods: it.modifier_lists.flatMap((l) => l.modifiers).filter((m) => sel.mods.has(m.id)) };
      if (edit) cart.lines[cart.lines.indexOf(edit)] = line; else cart.lines.push(line);
      close(); drawOrder(); if (edit) openReview();
    });
  };
  draw();
}

function openReview(errMsg = "") {
  const split = { food: 0, drink: 0, none: 0 };
  for (const l of cart.lines) split[l.item.route] += l.qty;
  const s = sheet(`<h2>${addingTab ? `Add to ${esc(addingTab.name)}` : "Review order"}</h2>
    <p class="pos-small">${addingTab ? "" : `${cart.who.table ? `Table ${esc(cart.who.table)}` : ""}${cart.who.table && cart.who.tab ? " · " : ""}${esc(cart.who.tab)}` || "Add a table number or a name first."}</p>
    ${cart.lines.map((l, i) => `<div class="pos-line"><div><b>${l.qty}× ${esc(l.item.name)}</b></div><div class="price">${money(lineCents(l))}</div>
      <div class="sub">${esc([l.item.variations.length > 1 ? l.v.name : "", ...l.mods.map((m) => m.name)].filter(Boolean).join(" · "))}${l.note ? `<br />“${esc(l.note)}”` : ""}<br /><span class="pos-route ${l.item.route}">${ROUTE[l.item.route]}</span></div>
      <div class="acts"><button type="button" data-edit="${i}">Change</button><button type="button" data-minus="${i}" aria-label="One less">−</button><button type="button" data-plus="${i}" aria-label="One more">+</button><button type="button" class="rm" data-rm="${i}">Remove</button></div></div>`).join("")}
    <div class="pos-split">${split.food ? `<span class="pos-route food">Kitchen: ${split.food}</span>` : ""}${split.drink ? `<span class="pos-route drink">Bar: ${split.drink}</span>` : ""}${split.none ? `<span class="pos-route none">Square only: ${split.none}</span>` : ""}</div>
    <div class="pos-sum"><span>Estimate</span><span>${money(cartCents())}</span></div>
    <p class="pos-small">Tax and tip are added when the tab is paid in Square.</p>
    ${errMsg ? `<p class="pos-err" role="alert">${esc(errMsg)}</p>` : ""}
    <div class="pos-sticky"><button class="pos-big gold" type="button" id="posSend"${cart.lines.length ? "" : " disabled"}>Send order</button>
    <button class="pos-ghost" type="button" data-close2>Keep adding</button></div>`);
  s.querySelector("[data-close2]").addEventListener("click", close);
  s.querySelectorAll("[data-rm]").forEach((b) => b.addEventListener("click", () => { cart.lines.splice(Number(b.dataset.rm), 1); close(); drawOrder(); if (cart.lines.length) openReview(); }));
  s.querySelectorAll("[data-plus]").forEach((b) => b.addEventListener("click", () => { const l = cart.lines[Number(b.dataset.plus)]; l.qty = Math.min(20, l.qty + 1); openReview(); drawOrder(); }));
  s.querySelectorAll("[data-minus]").forEach((b) => b.addEventListener("click", () => { const l = cart.lines[Number(b.dataset.minus)]; l.qty = Math.max(1, l.qty - 1); openReview(); drawOrder(); }));
  s.querySelectorAll("[data-edit]").forEach((b) => b.addEventListener("click", () => { const l = cart.lines[Number(b.dataset.edit)]; openItem(l.item, l); }));
  s.querySelector("#posSend").addEventListener("click", send);
}

let sending = false;
async function send() {
  if (sending) return;
  const btn = overlay.querySelector("#posSend");
  if (!addingTab && !cart.who.table.trim() && !cart.who.tab.trim()) { openReview("Enter a table number or a name for the tab first."); return; }
  sending = true; btn.disabled = true; btn.textContent = "Sending…";
  try {
    const r = await api("/api/pos/orders", { method: "POST", body: {
      client_request_id: cart.crid, tab_id: addingTab?.id, tab_name: cart.who.tab, table: cart.who.table,
      items: cart.lines.map((l) => ({ variation_id: l.v.id, quantity: l.qty, modifier_ids: l.mods.map((m) => m.id), note: l.note }))
    } });
    cart.lines = []; cart.crid = null; cart.who = { table: "", tab: "" };
    close(); showSent(r);
  } catch (e) {
    sending = false; openReview(e.message); // the same request id is kept, so tapping Send again can never double the order
    return;
  }
  sending = false;
}

function showSent(r) {
  setNav("order");
  const bits = [];
  if (r.routed.kitchen) bits.push(`Kitchen iPad: ${r.routed.kitchen} item${r.routed.kitchen === 1 ? "" : "s"}${r.ticket_no ? ` (ticket #${r.ticket_no})` : ""}`);
  if (r.routed.bar) bits.push(`Bar screen: ${r.routed.bar} drink${r.routed.bar === 1 ? "" : "s"}`);
  if (r.routed.none) bits.push(`Square only: ${r.routed.none} item${r.routed.none === 1 ? "" : "s"}`);
  view.innerHTML = `<div class="pos-done"><div class="tick">${CHECK}</div><h2>Sent</h2><div class="pos-small">${esc(r.tab.name || "")}${r.tab.rounds > 1 ? ` · round ${r.tab.rounds}` : ""}${r.example ? " · example (not in Square)" : ""}</div>
    <ul>${bits.map((b) => `<li>${esc(b)}</li>`).join("")}</ul>
    ${(r.warnings || []).map((w) => `<div class="pos-banner err">${esc(w)}</div>`).join("")}
    <a class="pos-ghost" href="#order/${r.tab.id}" style="background:var(--gold-500);border-color:var(--gold-500)">Add more to this tab</a><a class="pos-ghost" href="#tabs">My tabs</a><a class="pos-ghost" href="#order" id="posNew">New order</a></div>`;
  view.querySelector("#posNew").addEventListener("click", () => { addingTab = null; });
}

// ---------------- my tabs ----------------
async function showTabs() {
  title.textContent = "My tabs";
  const draw = (d) => {
    setNav("tabs", d.tabs.filter((t) => t.mine).length);
    let html = "";
    if (d.tabs.some((t) => t.example)) html += `<div class="pos-banner">EXAMPLE DATA: these tabs are made up. Real Square tabs replace them once Square is connected.</div>`;
    if (d.admin) html += `<p class="pos-small"><label><input type="checkbox" id="posAll"${showAll ? " checked" : ""} /> Show every server's tabs</label></p>`;
    html += d.tabs.length ? d.tabs.map((t) => `<article class="pos-card pos-tab"><h3><span>${esc(t.name)}</span><span>${money(t.total_cents)}</span></h3>
      <div class="meta">${esc(t.server)} · ${t.rounds} round${t.rounds === 1 ? "" : "s"} · opened ${esc(fmtTime(asIso(t.created_at)))}${t.example ? " · example" : ""}</div>
      <ul>${t.items.map((i) => `<li><span>${esc(i.quantity)}× ${esc(i.name)}${i.variation ? ` <small>(${esc(i.variation)})</small>` : ""}${i.modifiers.length ? `<br /><small>${esc(i.modifiers.join(" · "))}</small>` : ""}</span><span class="pos-chip ${i.state}">${i.route === "food" ? { cooking: "Cooking", done: "Done", pending: "Sending" }[i.state] : i.route === "drink" ? { making: "At the bar", done: "Made", pending: "Sending" }[i.state] : "Square"}</span></li>`).join("")}</ul>
      ${t.pay_requested_at ? `<div class="pos-flag">Ready to pay at the register${t.pay_requested_by ? ` (${esc(t.pay_requested_by)})` : ""}</div>` : ""}
      ${t.checkout ? `<button class="pos-big gold" type="button" data-paying="${t.id}">${esc(t.checkout.status === "IN_PROGRESS" ? "Guest is paying…" : "Waiting for the Terminal…")} · open</button>`
        : `<button class="pos-big" type="button" data-pay="${t.id}"><span>Pay</span><span>${money(t.total_cents)}</span></button>`}
      ${d.can_order && !t.checkout ? `<a class="pos-ghost" href="#order/${t.id}">Add items</a>` : ""}${d.admin && !t.checkout ? `<button class="pos-ghost danger" type="button" data-cancel="${t.id}" data-name="${esc(t.name)}">Cancel tab (manager)</button>` : ""}</article>`).join("")
      : `<div class="empty-state"><strong>No open tabs</strong>Orders you send show up here. Pay them in Square when the guest is ready.</div>`;
    if (d.paid && d.paid.length) html += `<h3 class="pos-sub">Paid in the last 3 hours</h3>` + d.paid.map((p) => `<div class="pos-paid"><span><b>${esc(p.name)}</b><small>${p.via === "terminal" ? "Terminal" : "Register"} · ${esc(fmtTime(asIso(p.paid_at)))}${p.example ? " · example" : ""}</small></span><span>${money(p.paid_cents)}${p.tip_cents ? `<small>tip ${money(p.tip_cents)}</small>` : ""}</span></div>`).join("");
    html += `<p class="pos-small">Pay on a Square Terminal here, or have the bartender ring it in on the register. Either way the tab closes and drops off this list.</p>`;
    view.innerHTML = html;
    view.querySelectorAll("[data-pay]").forEach((b) => b.addEventListener("click", () => openPay(d.tabs.find((t) => t.id === Number(b.dataset.pay)), load)));
    view.querySelectorAll("[data-paying]").forEach((b) => b.addEventListener("click", () => openPaying(Number(b.dataset.paying), load)));
    view.querySelector("#posAll")?.addEventListener("change", (e) => { showAll = e.target.checked; load(); });
    view.querySelectorAll("[data-cancel]").forEach((b) => b.addEventListener("click", async () => {
      if (!confirm(`Cancel “${b.dataset.name}”? Food and drinks on it are voided in Square and removed from the kitchen and bar screens.`)) return;
      try { await api(`/api/pos/tabs/${b.dataset.cancel}/cancel`, { method: "POST", body: {} }); toast("Tab canceled."); load(); } catch (e) { toast(e.message); }
    }));
  };
  const load = async () => draw(await api(`/api/pos/tabs${showAll ? "?all=1" : ""}`));
  await load();
  timer = setInterval(() => load().catch(() => {}), 8000);
}
let showAll = false;

// ---------------- bar screen ----------------
async function showBar() {
  title.textContent = "Bar";
  const draw = (d) => {
    setNav("bar");
    let html = d.open.some((t) => t.example) ? `<div class="pos-banner">EXAMPLE DATA: sample drink tickets. Real ones arrive when servers send orders.</div>` : "";
    html += `<p class="pos-small">Drinks servers send land here. Tap each drink when it's made. Square can't show an unpaid tab on the register, so this is the bar's list.</p>`;
    html += d.open.length ? d.open.map((t) => { const m = sinceMin(t.placed_at); return `<article class="pos-card bar-t${m >= 8 ? " late" : ""}">
      <div class="bar-head"><b>${t.table ? `Table ${esc(t.table)}` : esc(t.tab || "Tab")}</b><span class="bar-age">${m}m</span></div>
      <div class="bar-sub">${[t.table && t.tab ? esc(t.tab) : "", "from " + esc(t.server), t.round > 1 ? "round " + t.round : ""].filter(Boolean).join(" · ")}</div>
      ${t.items.map((i) => `<button class="bar-it${i.done ? " done" : ""}" type="button" data-t="${t.id}" data-u="${esc(i.uid)}" data-done="${i.done ? 0 : 1}"><span class="bar-box">${CHECK}</span><span class="nm">${i.quantity}× ${esc(i.name)}<small>${esc([i.variation, ...i.modifiers, i.note ? "“" + i.note + "”" : ""].filter(Boolean).join(" · "))}</small></span></button>`).join("")}
      <button class="pos-ghost" type="button" data-all="${t.id}">All made</button></article>`; }).join("") : `<div class="empty-state"><strong>No drinks waiting</strong>New orders appear here by themselves.</div>`;
    if (d.recent.length) html += `<h3 class="pos-small" style="margin-top:18px">Made in the last 2 hours</h3>` + d.recent.map((t) => `<div class="pos-small">✓ ${t.table ? "Table " + esc(t.table) : esc(t.tab || "Tab")} · ${t.items.map((i) => `${i.quantity}× ${esc(i.name)}`).join(", ")}</div>`).join("");
    view.innerHTML = html;
    view.querySelectorAll("[data-t]").forEach((b) => b.addEventListener("click", async () => { try { await api(`/api/pos/bar/${b.dataset.t}/items/${encodeURIComponent(b.dataset.u)}`, { method: "POST", body: { done: b.dataset.done === "1" } }); load(); } catch (e) { toast(e.message); } }));
    view.querySelectorAll("[data-all]").forEach((b) => b.addEventListener("click", async () => { try { await api(`/api/pos/bar/${b.dataset.all}/done`, { method: "POST", body: {} }); load(); } catch (e) { toast(e.message); } }));
  };
  const load = async () => draw(await api("/api/pos/bar"));
  await load();
  timer = setInterval(() => load().catch(() => {}), 5000);
}

// ---------------- paying a tab ----------------
const CANCEL_WHY = { BUYER_CANCELED: "The guest canceled on the Terminal.", SELLER_CANCELED: "The payment was canceled here.", TIMED_OUT: "Nobody paid within 5 minutes, so the Terminal let go.", TERMINAL_BUSY: "That Terminal was busy.", TERMINAL_ERROR: "The Terminal had a problem." };
const taxLine = (t) => (t.tax_cents ? `<div class="pos-sumrow"><span>Subtotal</span><span>${money(t.subtotal_cents)}</span></div><div class="pos-sumrow"><span>Tax</span><span>${money(t.tax_cents)}</span></div>` : "");

async function openPay(tab, reload) {
  let terminals = [], example = false;
  try { ({ terminals, example } = await api("/api/pos/terminals")); } catch { /* the buttons below say what's missing */ }
  let pick = terminals.length === 1 ? terminals[0].id : (Number(localStorage.getItem("posTerminal")) || null);
  if (pick && !terminals.some((t) => t.id === pick)) pick = null;
  const draw = (msg = "") => {
    const s = sheet(`<h2>Pay ${esc(tab.name)}</h2><p class="pos-small">${tab.items.reduce((n, i) => n + Number(i.quantity || 0), 0)} items · ${esc(tab.server)}</p>
      ${taxLine(tab)}<div class="pos-sum"><span>Total</span><span>${money(tab.total_cents)}</span></div><p class="pos-small">The guest adds a tip on the Terminal.</p>
      ${terminals.length > 1 ? `<div class="pos-group"><h3>Which Terminal</h3>${terminals.map((t) => `<label class="pos-opt${pick === t.id ? " on" : ""}"><input type="radio" name="term" value="${t.id}"${pick === t.id ? " checked" : ""} /><span>${esc(t.name)}</span><span></span></label>`).join("")}</div>` : ""}
      ${terminals.length ? "" : `<div class="pos-banner">No Square Terminal is paired yet. A manager can add one under Tools.</div>`}
      ${msg ? `<p class="pos-err" role="alert">${esc(msg)}</p>` : ""}
      <div class="pos-sticky"><button class="pos-big gold" type="button" id="posPayTerm"${terminals.length ? "" : " disabled"}>Pay on Square Terminal</button>
      ${access.can_bar ? `<a class="pos-ghost" href="#register/${tab.id}">Ring it in on the register</a>` : `<button class="pos-ghost" type="button" id="posPayReg">Ask the bartender to ring it in</button>`}
      <button class="pos-ghost" type="button" data-close2>Not yet</button></div>`);
    s.querySelector("[data-close2]").addEventListener("click", close);
    s.querySelectorAll('input[name="term"]').forEach((r) => r.addEventListener("change", () => { pick = Number(r.value); localStorage.setItem("posTerminal", pick); draw(); }));
    s.querySelector("#posPayTerm")?.addEventListener("click", async (e) => {
      if (!pick) return draw("Choose which Terminal first.");
      e.target.disabled = true; e.target.textContent = "Sending to the Terminal…";
      try { await api(`/api/pos/tabs/${tab.id}/pay/terminal`, { method: "POST", body: { terminal_id: pick, client_request_id: payKey(tab.id) } }); openPaying(tab.id, reload); }
      catch (er) { draw(er.message); }
    });
    s.querySelector("#posPayReg")?.addEventListener("click", async (e) => {
      e.target.disabled = true;
      try { await api(`/api/pos/tabs/${tab.id}/ready-to-pay`, { method: "POST", body: {} }); close(); toast("The bartender has been told."); reload && reload(); } catch (er) { draw(er.message); }
    });
  };
  draw();
}
const payKeys = {};
const payKey = (tabId) => (payKeys[tabId] ||= newKey()); // one key per tab until it's paid, so a double tap can't start two payments
const payDot = `<span class="pos-spin" aria-hidden="true"></span>`;

async function openPaying(tabId, reload) {
  let last = "";
  const draw = (d) => {
    const c = d.checkout, tab = d.tab;
    const sig = JSON.stringify([c && c.status, tab.paid]);
    if (sig === last) return; last = sig;
    let body;
    if (tab.paid) {
      body = `<div class="pos-done" style="padding-top:6px"><div class="tick">${CHECK}</div><h2>Paid ${money(tab.paid_cents ?? tab.total_cents)}</h2>
        <div class="pos-small">${esc(tab.name)}${tab.tip_cents ? ` · includes ${money(tab.tip_cents)} tip` : ""} · the tab is closed</div></div>
        <button class="pos-big gold" type="button" id="posPayDone" style="justify-content:center">Done</button>`;
    } else if (c && c.active) {
      body = `<div class="pos-wait">${payDot}<h2>${esc(c.label)}</h2><div class="pos-bignum">${money(c.amount_cents)}</div>
        <p class="pos-small">${c.status === "PENDING" ? `Hand the guest the Terminal${c.terminal ? ` (${esc(c.terminal)})` : ""}. They'll see the items, add a tip and tap or insert their card.` : c.status === "IN_PROGRESS" ? "The guest is on the Terminal now. This updates by itself." : "Canceling…"}</p></div>
        ${c.example ? `<div class="pos-sim"><b>Example only</b> (no real Terminal): <button type="button" data-sim="in_progress">Guest starts</button><button type="button" data-sim="paid">Guest pays + 20% tip</button><button type="button" data-sim="declined">Guest cancels</button></div>` : ""}
        <button class="pos-ghost danger" type="button" id="posPayCancel"${c.status === "CANCEL_REQUESTED" ? " disabled" : ""}>Cancel this payment</button>
        <button class="pos-ghost" type="button" id="posPayHide">Hide (it keeps going)</button>`;
    } else {
      body = `<div class="pos-wait"><h2>${c && c.status === "CANCELED" ? "Payment canceled" : "No payment waiting"}</h2><p class="pos-small">${esc(CANCEL_WHY[c?.cancel_reason] || "Nothing was charged. The tab is still open.")}</p></div>
        <button class="pos-big gold" type="button" id="posPayAgain" style="justify-content:center">Try again</button><button class="pos-ghost" type="button" id="posPayHide">Close</button>`;
    }
    const s = sheet(`<h2 style="font-size:15px;color:var(--stone-600);text-transform:uppercase;letter-spacing:.05em">${esc(tab.name)}</h2>${body}`);
    s.querySelector("#posPayHide")?.addEventListener("click", () => { close(); reload && reload(); });
    s.querySelector("#posPayDone")?.addEventListener("click", () => { close(); reload && reload(); });
    s.querySelector("#posPayAgain")?.addEventListener("click", async () => { close(); const t = (await api("/api/pos/tabs")).tabs.find((x) => x.id === tabId); if (t) openPay(t, reload); });
    s.querySelector("#posPayCancel")?.addEventListener("click", async (e) => { e.target.disabled = true; try { draw(await api(`/api/pos/tabs/${tabId}/pay/cancel`, { method: "POST", body: {} })); } catch (er) { toast(er.message); } });
    s.querySelectorAll("[data-sim]").forEach((b) => b.addEventListener("click", async () => { try { draw(await api(`/api/pos/tabs/${tabId}/pay/simulate`, { method: "POST", body: { outcome: b.dataset.sim, tip_percent: 20 } })); } catch (er) { toast(er.message); } }));
  };
  const poll = async () => { try { draw(await api(`/api/pos/tabs/${tabId}/pay`)); } catch (e) { /* keep showing the last state */ } };
  await poll();
  clearInterval(payTimer); payTimer = setInterval(poll, 2000);
}

// ---------------- register close-out (bartender) ----------------
async function showRegister() {
  title.textContent = "Register";
  const draw = (d) => {
    const ready = d.tabs.filter((t) => t.pay_requested_at).length;
    setNav("register", 0, { registerCount: ready });
    let html = d.tabs.some((t) => t.example) ? `<div class="pos-banner">EXAMPLE DATA: sample tabs. Real ones show up as servers send orders.</div>` : "";
    html += `<p class="pos-small">Every open tab, newest first. Tap one to ring it in on the Square register, or send it to a Terminal. Tabs a server flagged "ready to pay" are on top.</p>`;
    const sorted = [...d.tabs].sort((a, b) => (b.pay_requested_at ? 1 : 0) - (a.pay_requested_at ? 1 : 0));
    html += sorted.length ? sorted.map((t) => `<a class="pos-card pos-reg${t.pay_requested_at ? " ready" : ""}" href="#register/${t.id}"><span class="r1"><b>${esc(t.name)}</b><b>${money(t.total_cents)}</b></span><span class="r2">${esc(t.server)} · ${t.items.reduce((n, i) => n + Number(i.quantity || 0), 0)} items${t.pay_requested_at ? ` · <em>READY TO PAY</em>` : ""}${t.checkout ? " · on a Terminal" : ""}</span></a>`).join("")
      : `<div class="empty-state"><strong>No open tabs</strong>Tabs servers open from the app show up here.</div>`;
    if (d.paid && d.paid.length) html += `<h3 class="pos-sub">Closed in the last 3 hours</h3>` + d.paid.map((p) => `<div class="pos-paid"><span><b>${esc(p.name)}</b><small>${p.via === "terminal" ? "Terminal" : "Register"} · ${esc(fmtTime(asIso(p.paid_at)))}</small></span><span>${money(p.paid_cents)}${p.tip_cents ? `<small>tip ${money(p.tip_cents)}</small>` : ""}</span></div>`).join("");
    view.innerHTML = html;
  };
  const load = async () => draw(await api("/api/pos/tabs?all=1"));
  await load();
  timer = setInterval(() => load().catch(() => {}), 6000);
}

async function showCloseout(id) {
  title.textContent = "Ring in on the register";
  setNav("register");
  const { tab } = await api(`/api/pos/tabs/${id}`);
  if (!tab || tab.paid_at || tab.canceled) { view.innerHTML = `<div class="empty-state"><strong>This tab is closed</strong><a class="pos-ghost" href="#register">Back to the register list</a></div>`; return; }
  const lines = tab.items.map((i) => {
    const sub = [i.variation, ...i.modifiers].filter(Boolean).join(" · ");
    return `<div class="co-line"><div class="co-qty">${esc(i.quantity)}×</div><div class="co-main"><div class="co-name">${esc(i.name)}</div>${sub ? `<div class="co-sub">${esc(sub)}</div>` : ""}${i.note ? `<div class="co-note">“${esc(i.note)}”</div>` : ""}</div><div class="co-price">${i.cents != null ? money(i.cents) : ""}</div></div>`;
  }).join("");
  view.innerHTML = `${tab.example ? `<div class="pos-banner">EXAMPLE tab: nothing here is in a real Square account.</div>` : ""}
    <div class="co-head"><div class="co-title">${esc(tab.name)}</div><div class="co-meta">Server ${esc(tab.server)} · ${tab.rounds} round${tab.rounds === 1 ? "" : "s"}${tab.pay_requested_at ? ` · <em>READY TO PAY</em>` : ""}</div></div>
    <div class="pos-card co-card">${lines}
      ${tab.tax_cents ? `<div class="co-sum"><span>Subtotal</span><span>${money(tab.subtotal_cents)}</span></div><div class="co-sum"><span>Tax</span><span>${money(tab.tax_cents)}</span></div>` : ""}
      <div class="co-total"><span>Total</span><span>${money(tab.total_cents)}</span></div>
      <p class="co-help">Ring these in on the Square register and take payment (add the tip there). The register's own sale is the real one.</p></div>
    ${tab.checkout ? `<div class="pos-banner err">A Terminal payment is in progress on this tab. Finish or cancel it first.</div><button class="pos-big gold" type="button" id="coOpenTerm" style="justify-content:center">Open the Terminal payment</button>`
      : `<div class="pos-foot"><button class="pos-big gold" type="button" id="coPaid" style="justify-content:center">Mark paid on register</button>
         <button class="pos-ghost" type="button" id="coTerm">Pay on Square Terminal instead</button><a class="pos-ghost" href="#register">Back</a></div>`}`;
  view.querySelector("#coOpenTerm")?.addEventListener("click", () => openPaying(tab.id, () => showCloseout(id)));
  view.querySelector("#coTerm")?.addEventListener("click", () => openPay({ ...tab }, () => { location.hash = "#register"; }));
  view.querySelector("#coPaid")?.addEventListener("click", () => {
    const ask = (msg = "") => {
      const s = sheet(`<h2>Did the register take payment?</h2><div class="pos-bignum">${money(tab.total_cents)}</div>
        <p class="pos-small">Only tap yes once the sale is rung in and paid on the register. This closes the tab here and cancels its unpaid order in Square, so Square doesn't count it twice or leave it open.</p>
        ${msg ? `<p class="pos-err" role="alert">${esc(msg)}</p>` : ""}
        <div class="pos-sticky"><button class="pos-big gold" type="button" id="coYes" style="justify-content:center">Yes, mark paid</button>
        ${msg && access.admin ? `<button class="pos-ghost danger" type="button" id="coForce">Manager: close here anyway</button>` : ""}
        <button class="pos-ghost" type="button" data-close2>Not yet</button></div>`);
      s.querySelector("[data-close2]").addEventListener("click", close);
      const go = async (force) => { try { const r = await api(`/api/pos/tabs/${tab.id}/paid-register`, { method: "POST", body: { force } }); close(); toast(r.needs_cleanup ? "Closed. Cancel the order in the Square Dashboard." : "Tab closed."); location.hash = "#register"; } catch (e) { ask(e.message); } };
      s.querySelector("#coYes").addEventListener("click", (e) => { e.target.disabled = true; go(false); });
      s.querySelector("#coForce")?.addEventListener("click", () => go(true));
    };
    ask();
  });
}

// ---------------- manager tools ----------------
async function showTools() {
  title.textContent = "Ordering tools";
  const cfg = await api("/api/pos/config");
  setNav("tools");
  view.innerHTML = `${cfg.example ? `<div class="pos-banner">Square isn't connected, so this shows the sample menu. Connect Square to use your real items.</div>` : ""}
    <div class="pos-card"><label class="pos-switch"><span>Let servers order from the app</span><input type="checkbox" id="posOn" style="width:26px;height:26px"${cfg.enabled ? " checked" : ""} /></label>
      <p class="pos-small">Off until you're ready. Servers need to be in the Server group.</p></div>
    <div class="pos-card"><b>Where each Square category goes</b><p class="pos-small">Set from your Square categories. Change one here if it's wrong. “Square only” items (like merch) go to Square and nowhere else.</p>
      <table class="pos-table">${cfg.categories.map((c, i) => `<tr><td><b>${esc(c.name)}</b><br /><small>${c.count} items${c.overridden ? " · changed by you" : ""}</small></td>
        <td><select data-route="${i}" aria-label="Where ${esc(c.name)} goes"><option value="default"${c.overridden ? "" : " selected"}>Auto: ${ROUTE[c.default_route]}</option><option value="food"${c.overridden && c.route === "food" ? " selected" : ""}>Kitchen</option><option value="drink"${c.overridden && c.route === "drink" ? " selected" : ""}>Bar</option><option value="none"${c.overridden && c.route === "none" ? " selected" : ""}>Square only</option></select></td>
        <td><label><input type="checkbox" data-hide="${i}"${c.hidden ? " checked" : ""} /> Hide</label></td></tr>`).join("")}</table>
      <button class="pos-big gold" type="button" id="posSave" style="margin-top:12px">Save</button></div>
    <div class="pos-card" id="posTermCard"><b>Square Terminals (pay at the table)</b><p class="pos-small">Servers can send a tab to a Terminal to pay. Add each Terminal here once.</p><div id="posTermList"><p class="muted">Loading…</p></div>
      <div class="pos-addterm"><input id="posTermName" maxlength="40" placeholder="Name, like Bar counter" aria-label="Terminal name" /><button class="pos-big gold" type="button" id="posTermAdd" style="justify-content:center">Pair a new Terminal</button></div></div>
    <div class="pos-card"><b>Menu</b><p class="pos-small">${cfg.fetched_at ? "Last loaded " + esc(fmtTime(asIso(cfg.fetched_at))) + (cfg.stale ? " (Square didn't answer just now)" : "") + ". " : ""}It reloads by itself every 10 minutes.</p><button class="pos-ghost" type="button" id="posRefresh">Reload menu from Square now</button></div>`;
  mountTerminals();
  view.querySelector("#posSave").addEventListener("click", async () => {
    const routes = {}, hidden = [];
    cfg.categories.forEach((c, i) => { routes[c.name] = view.querySelector(`[data-route="${i}"]`).value; if (view.querySelector(`[data-hide="${i}"]`).checked) hidden.push(c.name); });
    try { await api("/api/pos/config", { method: "PUT", body: { enabled: view.querySelector("#posOn").checked, routes, hidden_categories: hidden } }); access = await api("/api/pos/access"); menu = null; toast("Saved."); showTools(); } catch (e) { toast(e.message); }
  });
  view.querySelector("#posOn").addEventListener("change", async (e) => { try { await api("/api/pos/config", { method: "PUT", body: { enabled: e.target.checked } }); access = await api("/api/pos/access"); toast(e.target.checked ? "Ordering is on." : "Ordering is off."); } catch (er) { toast(er.message); } });
  view.querySelector("#posRefresh").addEventListener("click", async () => { try { await api("/api/pos/menu?refresh=1"); menu = null; toast("Menu reloaded."); showTools(); } catch (e) { toast(e.message); } });
}

(async () => {
  try {
    access = await api("/api/pos/access");
    if (access.admin) document.getElementById("backLink").href = "/";
    window.addEventListener("hashchange", route);
    await route();
  } catch (e) { view.innerHTML = `<div class="pos-banner err">${esc(e.message)}</div>`; }
})();

// Terminals card (manager tools): pair with a device code, then pick which ones servers can use
async function mountTerminals() {
  const list = view.querySelector("#posTermList");
  if (!list) return;
  const draw = (d) => {
    const unpaired = d.terminals.some((t) => t.status === "UNPAIRED");
    list.innerHTML = d.terminals.length ? d.terminals.map((t) => `<div class="pos-term">
      <div class="t1"><b>${esc(t.name)}</b><span class="pos-chip ${t.ready ? "done" : t.status === "UNPAIRED" ? "cooking" : ""}">${t.status === "UNPAIRED" ? "Waiting for sign-in" : t.status === "EXPIRED" ? "Code expired" : t.enabled ? "Ready" : "Turned off"}</span></div>
      ${t.status === "UNPAIRED" ? `<div class="pos-code" aria-label="Pairing code">${esc(t.code)}</div><p class="pos-small">On the Terminal: sign in, choose “Use a device code”, type this code. It works for 5 minutes.</p>${t.example ? `<button class="pos-ghost" type="button" data-simpair="${t.id}">Example only: pretend the Terminal signed in</button>` : ""}` : ""}
      ${t.status === "EXPIRED" ? `<p class="pos-small">That code timed out. Remove this one and pair again.</p>` : ""}
      <div class="t3">${t.status === "PAIRED" ? `<button type="button" data-tog="${t.id}" data-on="${t.enabled ? 0 : 1}">${t.enabled ? "Turn off" : "Turn on"}</button>` : ""}<button type="button" data-ren="${t.id}" data-name="${esc(t.name)}">Rename</button><button type="button" data-rm="${t.id}" data-name="${esc(t.name)}" class="rm">Remove</button></div></div>`).join("")
      : `<p class="pos-small">No Terminal yet.${d.example ? " (Example mode: nothing here talks to a real Square account.)" : ""}</p>`;
    list.querySelectorAll("[data-simpair]").forEach((b) => b.addEventListener("click", async () => { try { await api(`/api/pos/terminals/${b.dataset.simpair}/simulate-pair`, { method: "POST", body: {} }); load(); } catch (e) { toast(e.message); } }));
    list.querySelectorAll("[data-tog]").forEach((b) => b.addEventListener("click", async () => { await api(`/api/pos/terminals/${b.dataset.tog}/update`, { method: "POST", body: { enabled: b.dataset.on === "1" } }); load(); }));
    list.querySelectorAll("[data-ren]").forEach((b) => b.addEventListener("click", async () => { const n = prompt("Terminal name", b.dataset.name); if (n) { await api(`/api/pos/terminals/${b.dataset.ren}/update`, { method: "POST", body: { name: n } }); load(); } }));
    list.querySelectorAll("[data-rm]").forEach((b) => b.addEventListener("click", async () => { if (!confirm(`Remove “${b.dataset.name}” from the app? You can pair it again later.`)) return; try { await api(`/api/pos/terminals/${b.dataset.rm}/remove`, { method: "POST", body: {} }); load(); } catch (e) { toast(e.message); } }));
    return unpaired;
  };
  const load = async () => {
    const d = await api("/api/pos/terminals");
    for (const t of d.terminals.filter((x) => x.status === "UNPAIRED")) { try { await api(`/api/pos/terminals/${t.id}/refresh`, { method: "POST", body: {} }); } catch { /* try again next time */ } }
    const fresh = await api("/api/pos/terminals");
    draw(fresh);
  };
  await load();
  timer = setInterval(() => { if (list.isConnected && list.querySelector("[data-simpair], .pos-code")) load().catch(() => {}); }, 4000);
  view.querySelector("#posTermAdd").addEventListener("click", async (e) => {
    e.target.disabled = true;
    try { await api("/api/pos/terminals", { method: "POST", body: { name: view.querySelector("#posTermName").value } }); view.querySelector("#posTermName").value = ""; await load(); } catch (er) { toast(er.message); }
    e.target.disabled = false;
  });
}
