p='/workspace/gravcap-events/app/public/js/reservations.js'; s=open(p).read()
def rep(old,new):
    global s
    assert old in s, old[:90]
    s=s.replace(old,new,1)
rep('''const pill = (s) =>''','''const TRIVIA_STATUS = { inquiry: "Waitlist / inquiry", held: "Held", confirmed: "Reserved", completed: "Played", no_show: "No-show", canceled: "Canceled" };
const isTrivia = (room) => room?.kind === "trivia";
const tpill = (s) => `<span class="pill ${PILL[s]}">${esc(TRIVIA_STATUS[s] || s)}</span>`;
const pill = (s) =>''')
rep('''${rooms.map((r) => `<div>${esc(r.name)}<small>Up to ${r.capacity} guests</small></div>`).join("")}''','''${rooms.map((r) => `<div>${esc(r.name)}<small>${isTrivia(r) ? `${r.max_per_night} teams a night · up to ${r.capacity} per team` : `Up to ${r.capacity} guests`}</small></div>`).join("")}''')
rep('''          const items = d.reservations.filter((r) => r.room_id === room.id && r.starts_local.slice(0, 10) === day);
          return `<div class="rv-cell">''','''          const items = d.reservations.filter((r) => r.room_id === room.id && r.starts_local.slice(0, 10) === day);
          if (isTrivia(room)) {
            const taken = items.filter((r) => ["held", "confirmed", "completed"].includes(r.status)).length;
            return `<div class="rv-cell rv-tcell">${items.length ? `<div class="rv-tcount ${taken >= room.max_per_night ? "full" : ""}"><b>${taken} of ${room.max_per_night}</b> tables${taken >= room.max_per_night ? " · full" : ""}</div>` : ""}
              ${items.map((r) => `<button class="rv-chip rv-team ${r.status}" data-id="${r.id}"><b>${esc(r.team_name || r.guest_name)}</b>${r.party_size} players · ${esc(TRIVIA_STATUS[r.status])}</button>`).join("")}
              <button class="rv-add" data-room="${room.id}" data-day="${day}" aria-label="Add a trivia team on ${esc(day)}">+ Team</button></div>`;
          }
          return `<div class="rv-cell">''')
rep('''    const v = r || { room_id: room0?.id, status: "inquiry",''','''  if (isTrivia(room0)) return openTeam(r, room0, pre);
  const v = r || { room_id: room0?.id, status: "inquiry",''')
rep('''// ---------------- list ----------------''','''// ---------------- trivia team table ----------------
let NIGHTS = null;
async function openTeam(r, room, pre = {}) {
  if (!NIGHTS) NIGHTS = (await api("/api/rooms/trivia-nights").catch(() => ({ nights: [] }))).nights;
  const day = r ? r.starts_local.slice(0, 10) : pre.day || ME.today;
  const match = NIGHTS.find((n) => (r?.event_id ? n.id === r.event_id : n.starts_local.slice(0, 10) === day));
  const nightOpts = NIGHTS.map((n) => `<option value="e${n.id}" ${match && match.id === n.id ? "selected" : ""}>${esc(fmtD(n.starts_local.slice(0, 10), { weekday: "short", month: "short", day: "numeric" }))} · ${esc(n.title)} · ${esc(t12(n.starts_local))}</option>`).join("");
  const v = r || { status: "confirmed", party_size: "" };
  const m = document.createElement("div");
  m.className = "ev-modal";
  m.innerHTML = `<form class="ev-modal-card ev-form" role="dialog" aria-label="Trivia team" novalidate>
    <h3>${r ? "Trivia team" : "Add a trivia team"} ${r ? tpill(r.status) : ""} ${r?.sample ? '<span class="pill pill-warn">Sample</span>' : ""}</h3>
    <p class="rv-free">Free: no deposit, no tickets. ${esc(room.name)} takes up to ${room.max_per_night} teams a night, ${room.capacity} players per team.</p>
    <div class="ev-grid2">
      <label class="ev-f"><span>Trivia night</span><select name="night_pick">${nightOpts}<option value="date" ${match ? "" : "selected"}>Another date…</option></select></label>
      <label class="ev-f" data-date ${match ? "hidden" : ""}><span>Date</span><input type="date" name="night" value="${esc(day)}" /></label>
      <label class="ev-f"><span>Team name</span><input name="team_name" value="${esc(v.team_name || "")}" maxlength="60" autocomplete="off" placeholder="Quizzly Bears" /></label>
      <label class="ev-f"><span>Team size <small>(up to ${room.capacity})</small></span><input name="party_size" inputmode="numeric" value="${esc(v.party_size)}" /></label>
      <label class="ev-f"><span>Captain name</span><input name="guest_name" value="${esc(v.guest_name || "")}" maxlength="80" autocomplete="off" /></label>
      <label class="ev-f"><span>Captain phone</span><input name="guest_phone" type="tel" value="${esc(v.guest_phone || "")}" /></label>
      <label class="ev-f"><span>Status</span><select name="status">${Object.entries(TRIVIA_STATUS).filter(([k]) => k !== "canceled" || v.status === "canceled").map(([k, l]) => `<option value="${k}" ${k === v.status ? "selected" : ""}>${l}</option>`).join("")}</select></label>
      <label class="ev-f"><span>Email <small>(optional)</small></span><input name="guest_email" type="email" value="${esc(v.guest_email || "")}" /></label>
    </div>
    <label class="ev-f"><span>Notes</span><textarea name="notes" maxlength="1000" style="min-height:60px">${esc(v.notes || "")}</textarea></label>
    <div id="bkErr"></div>
    ${r ? `<p class="ev-note">Added by ${esc(r.created_by_name || "")} · last change by ${esc(r.updated_by_name || "")}${r.cancel_reason ? ` · canceled: ${esc(r.cancel_reason)}` : ""}</p>` : ""}
    <div class="ev-sticky rv-modal-foot">
      ${r && r.status !== "canceled" ? '<button type="button" class="btn btn-outline" id="bkCancel" style="color:var(--alert-text);margin-right:auto">Cancel team</button>' : ""}
      <button type="button" class="btn btn-outline" id="bkClose">Close</button><button class="btn btn-forest" type="submit">${r ? "Save" : "Add team"}</button>
    </div></form>`;
  document.body.appendChild(m);
  const f = m.querySelector("form");
  f.night_pick.addEventListener("change", () => { m.querySelector("[data-date]").hidden = f.night_pick.value !== "date"; });
  m.querySelector("#bkClose").addEventListener("click", () => m.remove());
  m.addEventListener("click", (e) => { if (e.target === m) m.remove(); });
  m.querySelector("#bkCancel")?.addEventListener("click", async () => {
    const reason = prompt("Cancel this team's table? Reason (optional):", "");
    if (reason === null) return;
    await api(`/api/rooms/reservations/${r.id}/cancel`, { method: "POST", body: { reason } });
    m.remove(); toast("Team canceled."); route();
  });
  f.addEventListener("submit", async (e) => {
    e.preventDefault();
    const pick = f.night_pick.value;
    const body = { room_id: room.id, team_name: f.team_name.value, guest_name: f.guest_name.value, guest_phone: f.guest_phone.value, guest_email: f.guest_email.value,
      party_size: Number(f.party_size.value), status: f.status.value, notes: f.notes.value, event_id: pick.startsWith("e") ? +pick.slice(1) : null, night: pick === "date" ? f.night.value : "" };
    try {
      const out = await api(r ? `/api/rooms/reservations/${r.id}` : "/api/rooms/reservations", { method: r ? "PUT" : "POST", body });
      m.remove();
      toast(out.night ? `Saved. ${out.night.taken} of ${out.night.cap} tables taken that night.` : "Saved.");
      route();
    } catch (ex) { const el = m.querySelector("#bkErr"); el.innerHTML = `<div class="ev-err">${esc(ex.message)}</div>`; el.scrollIntoView({ block: "center" }); }
  });
}

// ---------------- list ----------------''')
rep('''      <td>${esc(r.room_name)}</td><td><b>${esc(r.guest_name)}</b>${r.sample ? ' <span class="pill pill-warn">Sample</span>' : ""}<br><span class="muted" style="font-size:12px">${esc(r.guest_phone || "")}${r.occasion ? ` · ${esc(r.occasion)}` : ""}</span></td>
      <td class="num">${r.party_size}</td><td>${pill(r.status)}''','''      <td>${esc(r.room_name)}</td><td>${r.room_kind === "trivia" ? `<b>${esc(r.team_name || "")}</b>${r.sample ? ' <span class="pill pill-warn">Sample</span>' : ""}<br><span class="muted" style="font-size:12px">Captain ${esc(r.guest_name)} · ${esc(r.guest_phone || "")}</span>` : `<b>${esc(r.guest_name)}</b>${r.sample ? ' <span class="pill pill-warn">Sample</span>' : ""}<br><span class="muted" style="font-size:12px">${esc(r.guest_phone || "")}${r.occasion ? ` · ${esc(r.occasion)}` : ""}</span>`}</td>
      <td class="num">${r.party_size}</td><td>${r.room_kind === "trivia" ? tpill(r.status) : pill(r.status)}''')
rep('''      ${ME.money ? `<td class="num">${money(r.quote_cents)}</td><td class="num">${money(r.deposit_cents)}<br><span class="muted" style="font-size:12px">${r.deposit_paid ? "received" : "not yet"}</span></td>` : ""}</tr>`).join("")''','''      ${ME.money ? (r.room_kind === "trivia" ? '<td class="num muted">Free</td><td class="num muted">—</td>' : `<td class="num">${money(r.quote_cents)}</td><td class="num">${money(r.deposit_cents)}<br><span class="muted" style="font-size:12px">${r.deposit_paid ? "received" : "not yet"}</span></td>`) : ""}</tr>`).join("")''')
rep('''      <tbody>${r.rooms.map((x) => `<tr><td><b>${esc(x.room)}</b>''','''      <tbody>${r.rooms.filter((x) => x.kind !== "trivia").map((x) => `<tr><td><b>${esc(x.room)}</b>''')
rep('''    <div class="ev-grid2" style="margin-bottom:14px">
      <div class="card"><div class="card-header"><h3 class="card-title">Party sizes</h3>''','''    ${r.trivia ? `<div class="card" style="margin-bottom:14px"><div class="card-header"><div><h3 class="card-title">Trivia team tables</h3><p class="card-subtitle">Tables filled = teams ÷ (trivia nights with bookings × teams allowed per night). Free, so no money.</p></div></div>
      <div class="ev-kpis rv-tkpis">
        <div class="kpi-card"><div class="kpi-label">Teams</div><div class="kpi-value">${r.trivia.teams}</div><div class="kpi-meta">${r.trivia.inquiries} on the waitlist</div></div>
        <div class="kpi-card"><div class="kpi-label">Trivia nights</div><div class="kpi-value">${r.trivia.nights}</div><div class="kpi-meta">with team bookings</div></div>
        <div class="kpi-card"><div class="kpi-label">Tables filled</div><div class="kpi-value">${r.trivia.tables_filled_pct == null ? "—" : `${r.trivia.tables_filled_pct}%`}</div><div class="kpi-meta">${r.rooms.filter((x) => x.kind === "trivia").map((x) => `${x.max_per_night} per night`).join(", ")}</div></div>
        <div class="kpi-card"><div class="kpi-label">Players</div><div class="kpi-value">${r.trivia.players}</div><div class="kpi-meta">${r.trivia.teams ? `avg ${Math.round((r.trivia.players / r.trivia.teams) * 10) / 10} per team` : "—"}</div></div>
        <div class="kpi-card"><div class="kpi-label">No-shows</div><div class="kpi-value">${r.trivia.no_shows}</div><div class="kpi-meta">teams</div></div>
      </div></div>` : ""}
    <div class="ev-grid2" style="margin-bottom:14px">
      <div class="card"><div class="card-header"><h3 class="card-title">Party sizes</h3>''')
rep('''<td>${esc(x.room_name)}</td><td>${esc(x.guest_name)}${x.karafun ? '<span class="rv-kf">KF</span>' : ""}</td><td class="num">${x.party_size}</td><td>${pill(x.status)}</td>${ME.money ? `<td class="num">${money(x.quote_cents)}</td>` : ""}</tr>`)''','''<td>${esc(x.room_name)}</td><td>${x.room_kind === "trivia" ? `<b>${esc(x.team_name || "")}</b> <span class="muted">(${esc(x.guest_name)})</span>` : esc(x.guest_name)}${x.karafun ? '<span class="rv-kf">KF</span>' : ""}</td><td class="num">${x.party_size}</td><td>${x.room_kind === "trivia" ? tpill(x.status) : pill(x.status)}</td>${ME.money ? `<td class="num">${x.room_kind === "trivia" ? "Free" : money(x.quote_cents)}</td>` : ""}</tr>`)''')
rep('''<br><span class="muted" style="font-size:12px">${esc(x.room_name || "")} · ${x.party_size} ppl · ${esc(x.guest_phone || "")}</span></td>${ME.money ? `<td class="num">${money(x.deposit_cents)} kept</td>` : ""}''','''${x.team_name ? ` · ${esc(x.team_name)}` : ""}<br><span class="muted" style="font-size:12px">${esc(x.room_name || "")} · ${x.party_size} ppl · ${esc(x.guest_phone || "")}</span></td>${ME.money ? `<td class="num">${x.team_name ? "Free" : `${money(x.deposit_cents)} kept`}</td>` : ""}''')
rep('''<p class="card-subtitle">Up to ${r.capacity} guests</p></div><button class="btn btn-outline btn-sm" data-edit="${r.id}">Edit</button></div>
      <div class="rv-facts">''','''<p class="card-subtitle">${isTrivia(r) ? `Trivia team tables · up to ${r.capacity} players per team` : `Up to ${r.capacity} guests`}</p></div><button class="btn btn-outline btn-sm" data-edit="${r.id}">Edit</button></div>
      ${isTrivia(r) ? `<div class="rv-facts"><div><span>Teams per night</span>${r.max_per_night}</div><div><span>Max team size</span>${r.capacity} players</div><div><span>Trivia hours</span>${esc(r.open_time)}–${esc(r.close_time)}</div><div><span>Price</span>Free, no deposit</div><div><span>Tickets</span>None needed</div></div>` : `<div class="rv-facts">''')
rep('''        <div><span>KaraFun device</span>${esc(r.karafun_device_id || "Not set")}</div>
      </div>''','''        <div><span>KaraFun device</span>${esc(r.karafun_device_id || "Not set")}</div>
      </div>`}''')
rep('''<div class="ev-toolbar"><h2>Rooms</h2><button class="btn btn-primary" id="addRoom">+ Add room</button></div>''','''<div class="ev-toolbar"><h2>Rooms</h2><div style="display:flex;gap:6px;flex-wrap:wrap">${ME.owner && !ROOMS.some(isTrivia) ? '<button class="btn btn-outline" id="addTrivia">+ Add trivia tables</button>' : ""}<button class="btn btn-primary" id="addRoom">+ Add room</button></div></div>''')
rep('''  document.getElementById("addRoom").addEventListener("click", () => roomDialog(null));''','''  document.getElementById("addRoom").addEventListener("click", () => roomDialog(null));
  document.getElementById("addTrivia")?.addEventListener("click", () => triviaDialog(null));''')
rep('''  $v.querySelectorAll("[data-edit]").forEach((b) => b.addEventListener("click", () => roomDialog(ROOMS.find((r) => r.id === +b.dataset.edit))));''','''  $v.querySelectorAll("[data-edit]").forEach((b) => b.addEventListener("click", () => { const r = ROOMS.find((x) => x.id === +b.dataset.edit); (isTrivia(r) ? triviaDialog : roomDialog)(r); }));''')
rep('''// ---------------- manager access (owners) ----------------''','''function triviaDialog(r) {
  const v = r || { name: "Trivia team tables", capacity: 6, max_per_night: 12, open_time: "19:00", close_time: "21:30", active: true };
  const lock = !ME.owner;
  const m = document.createElement("div");
  m.className = "ev-modal";
  m.innerHTML = `<form class="ev-modal-card ev-form" novalidate><h3>${r ? "Edit trivia tables" : "Add trivia tables"}</h3>
    <p class="rv-free">Teams reserve a table for a trivia night. Free: no price, deposit or tickets.</p>
    <div class="ev-grid2">
      <label class="ev-f"><span>Name</span><input name="name" value="${esc(v.name || "")}" maxlength="60" /></label>
      <label class="ev-f"><span>Teams per night <small>(tables)</small></span><input name="max_per_night" inputmode="numeric" value="${v.max_per_night}" ${lock ? "disabled" : ""} /></label>
      <label class="ev-f"><span>Max players per team</span><input name="capacity" inputmode="numeric" value="${v.capacity}" ${lock ? "disabled" : ""} /></label>
      <label class="ev-check" style="align-self:end"><input type="checkbox" name="active" ${v.active ? "checked" : ""} /> Bookable (show on the calendar)</label>
      <label class="ev-f"><span>Trivia starts <small>(for dates without a trivia event)</small></span><input type="time" name="open_time" value="${esc(v.open_time)}" /></label>
      <label class="ev-f"><span>Trivia ends</span><input name="close_time" value="${esc(v.close_time)}" placeholder="21:30" /></label>
    </div>
    ${lock ? '<p class="rv-lock">Teams per night and team size are set by the owners.</p>' : ""}
    <label class="ev-f"><span>Notes</span><input name="notes" value="${esc(v.notes || "")}" maxlength="500" /></label>
    <div id="rmErr"></div>
    <div class="ev-sticky rv-modal-foot"><button type="button" class="btn btn-outline" id="rmClose">Close</button><button class="btn btn-forest">Save</button></div></form>`;
  document.body.appendChild(m);
  const f = m.querySelector("form");
  m.querySelector("#rmClose").addEventListener("click", () => m.remove());
  f.addEventListener("submit", async (e) => {
    e.preventDefault();
    const body = { kind: "trivia", name: f.name.value, open_time: f.open_time.value, close_time: f.close_time.value, buffer_min: 0, min_hours: 1, active: f.active.checked, notes: f.notes.value };
    if (!lock) Object.assign(body, { capacity: Number(f.capacity.value), max_per_night: Number(f.max_per_night.value) });
    try { await api(r ? `/api/rooms/${r.id}` : "/api/rooms", { method: r ? "PUT" : "POST", body }); m.remove(); toast("Saved."); roomsView(); }
    catch (ex) { const el = m.querySelector("#rmErr"); el.innerHTML = `<div class="ev-err">${esc(ex.message)}</div>`; }
  });
}

// ---------------- manager access (owners) ----------------''')
open(p,'w').write(s)
print("patched")
