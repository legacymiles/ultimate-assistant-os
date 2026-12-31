"use strict";
(() => {
  /* d = days before today; k: riley, miss, in, vm, out, them (their text), me (our text) */
  const P = [
    { n: "Dana Whitfield", p: "(937) 555-0163", e: "dana.whitfield@example.com", o: "Water heater is in the garage.", h: [
      { d: 0, t: "6:44 PM", k: "me", x: "Thanks for calling Harbor Plumbing. We have your request and will confirm the time soon.", s: "Sent after the Riley call" },
      { d: 0, t: "6:42 PM", k: "riley", x: "Riley answered, 1 min 48 s", s: "Water heater leaking, water is off. Asked for 8 AM tomorrow at her home.", z: 108 }] },
    { n: "", p: "(937) 555-0177", e: "", o: "", h: [{ d: 0, t: "4:15 PM", k: "miss", x: "Missed call", s: "No message left", z: 12 }] },
    { n: "Marcus Bell", p: "(937) 555-0128", e: "marcus@example.com", o: "Faucet part is at the shop.", h: [
      { d: 0, t: "2:15 PM", k: "them", x: "Sounds good, see you then." }, { d: 0, t: "2:12 PM", k: "me", x: "The part is here. We will be there Friday morning." },
      { d: 0, t: "2:05 PM", k: "out", x: "You called, 3 min 12 s", s: "Faucet part is in. Visit agreed for Friday morning.", z: 192 }, { d: 2, t: "10:08 AM", k: "out", x: "You called, 1 min 20 s", s: "Asked which finish he wants", z: 80 }, { d: 68, t: "9:26 AM", k: "in", x: "Jo answered, 2 min 40 s", s: "Kitchen faucet drips at the base", z: 160 }] },
    { n: "Ruth Adler", p: "(937) 555-0159", e: "ruth.adler@example.com", o: "Manages four rentals. Ask which address first.", h: [{ d: 0, t: "1:40 PM", k: "in", x: "Jo answered, 1 min 15 s", s: "Unit 3, no hot water", z: 75 }, { d: 13, t: "8:12 AM", k: "in", x: "Jo answered, 2 min 8 s", s: "Unit 1, slow drain", z: 128 }] },
    { n: "Priya Nair", p: "(937) 555-0150", e: "priya.nair@example.com", o: "Email invoices to her office.", h: [
      { d: 0, t: "1:20 PM", k: "them", x: "Is the invoice for the disposal ready? I need it for the office before the new year." }, { d: 2, t: "2:44 PM", k: "in", x: "Jo answered, 2 min 1 s", s: "Asked about a second disposal", z: 121 }, { d: 8, t: "4:02 PM", k: "them", x: "Working well, thank you." }, { d: 8, t: "3:40 PM", k: "me", x: "The new disposal is in. Call us if it hums." }] },
    { n: "", p: "(937) 555-0171", e: "", o: "", h: [{ d: 0, t: "12:10 PM", k: "vm", x: "Left a voicemail, 14 s", s: "New caller", z: 14 }] },
    { n: "Owen Hart", p: "(937) 555-0134", e: "", o: "", h: [{ d: 0, t: "11:50 AM", k: "me", x: "Thanks for calling Harbor Plumbing. We have your message and will call you back.", s: "Sent after the Riley call" }, { d: 0, t: "11:48 AM", k: "riley", x: "Riley answered, 1 min 4 s", s: "Wants a price for a new sump pump. Call back after 3 PM.", z: 64 }] },
    { n: "Ted Voss", p: "(937) 555-0112", e: "", o: "", h: [{ d: 0, t: "10:50 AM", k: "in", x: "Jo answered, 2 min 20 s", s: "Outdoor spigot froze", z: 140 }] },
    { n: "Valley Supply", p: "(937) 555-0145", e: "orders@valleysupply.example", o: "Parts counter. Closes at 4:30 PM.", h: [{ d: 0, t: "10:15 AM", k: "out", x: "You called, 1 min 35 s", s: "Water heater in stock", z: 95 }, { d: 0, t: "9:05 AM", k: "in", x: "Jo answered, 48 s", s: "Order ready to pick up", z: 48 }] },
    { n: "Greta Lund", p: "(937) 555-0121", e: "greta@example.com", o: "", h: [{ d: 0, t: "9:40 AM", k: "out", x: "You called, 3 min 30 s", s: "Went over the bathroom quote", z: 210 }, { d: 1, t: "11:16 AM", k: "in", x: "Jo answered, 2 min 44 s", s: "Wants a bathroom quote", z: 164 }] },
    { n: "Carl Reyes", p: "(937) 555-0167", e: "", o: "", h: [{ d: 0, t: "7:20 AM", k: "riley", x: "Riley answered, 1 min 11 s", s: "Hall toilet will not stop running. Wants a call back this morning.", z: 71 }] },
    { n: "Lena Ortiz", p: "(937) 555-0106", e: "lena.ortiz@example.com", o: "", h: [{ d: 1, t: "5:40 PM", k: "them", x: "10 AM Friday still works for me." }, { d: 1, t: "5:33 PM", k: "me", x: "Thanks for calling Harbor Plumbing. We have your request and will confirm the time soon.", s: "Sent after the Riley call" }, { d: 1, t: "5:31 PM", k: "riley", x: "Riley answered, 1 min 32 s", s: "Kitchen tap drips all night. Asked for Friday at 10 AM.", z: 92 }, { d: 1, t: "9:12 AM", k: "out", x: "You called, 58 s", s: "Followed up on last month’s visit", z: 58 }] },
    { n: "", p: "(937) 555-0190", e: "", o: "", stop: true, h: [{ d: 1, t: "3:25 PM", k: "them", x: "STOP" }, { d: 1, t: "3:23 PM", k: "me", x: "Sorry we missed you. This is Harbor Plumbing. What do you need help with?", s: "Missed-call text" }, { d: 1, t: "3:22 PM", k: "miss", x: "Missed call", s: "No message left", z: 12 }] },
    { n: "Hal Brandt", p: "(937) 555-0129", e: "", o: "", stop: true, h: [{ d: 14, t: "6:05 PM", k: "them", x: "STOP" }, { d: 15, t: "9:30 AM", k: "out", x: "You called, 48 s", s: "Drain clearing finished", z: 48 }] }].map((p, i) => ({ ...p, id: i + 1 }));
  const R = [{ id: 1, who: 1, w: "8 AM", day: "Tomorrow, Dec 31", at: "tomorrow", job: "Water heater leaking, water is off", st: "new" }, { id: 2, who: 12, w: "10 AM", day: "Friday, Jan 1", at: "Friday", job: "Kitchen tap dripping", st: "new" }];
  let all = P, tab = "all", cur = 1, hot = 0, next = 50, view = "normal";
  const phone = matchMedia("(max-width:760px)");
  const by = (id) => all.find((p) => p.id === id), name = (p) => p.n || p.p, first = (p) => p.n.split(" ")[0] || "them";
  const CALLS = ["riley", "miss", "in", "vm", "out"], TEXTS = ["them", "me"], isT = (h) => TEXTS.includes(h.k);
  const day = (d) => !d ? "Today" : d === 1 ? "Yesterday" : new Date(2026, 11, 30 - d).toLocaleDateString("en-US", { month: "short", day: "numeric" });
  const ask = (p) => R.find((r) => r.who === p.id && r.st !== "done");
  const TABS = { all: ["All", () => true], week: ["Called this week", (p) => p.h.some((h) => h.d < 7 && CALLS.includes(h.k))], text: ["Texted", (p) => p.h.some(isT)], want: ["Wants an appointment", ask] };
  const kind = (h) => !h ? "call" : h.k === "riley" || h.k === "miss" ? h.k : isT(h) ? "text" : "call";

  function requests() {
    const open = R.filter((r) => r.st !== "done"), box = $("#requests"); box.hidden = view !== "normal"; if (box.hidden) return;
    box.innerHTML = `<h2>${open.length ? "Appointment requests" : "No appointment requests waiting"}</h2>` + (open.length ? `<ul>${open.map((r) => { const p = by(r.who); return `<li><p class="w num">${r.w}<small>${r.day}</small></p><div>${p ? `<button class="who2" data-go="${r.who}">${esc(name(p))}</button>` : "<b>Deleted contact</b>"}<p>${r.job}</p>${r.st === "sent" ? '<span class="st">Confirmed by text</span>' : ""}</div><div class="acts">${r.st === "sent" || !p ? "" : `<button class="btn fill small" data-conf="${r.id}">Confirm by text</button>`}<button class="btn line small" data-done="${r.id}">Mark done</button></div></li>`; }).join("")}</ul>` : `<p style="margin-top:4px">When Riley takes one, it waits here until you confirm it.</p>`);
  }
  function list() {
    const q = $("#q").value.trim().toLowerCase(), dig = q.replace(/\D/g, ""), hit = (p) => !q || (p.n + p.p + p.e + p.o).toLowerCase().includes(q) || (dig.length > 2 && p.p.replace(/\D/g, "").includes(dig));
    $("#sub").textContent = `${all.filter((p) => p.n).length} saved, ${all.filter((p) => !p.n).length} callers without a name`;
    $("#tabs").innerHTML = Object.entries(TABS).map(([k, [n, f]]) => `<button data-t="${k}" aria-pressed="${k === tab}">${n}<span class="num" style="font-weight:400">${all.filter(f).length}</span></button>`).join("");
    const m = all.filter((p) => TABS[tab][1](p) && hit(p));
    $("#list").innerHTML = m.length ? m.map((p) => { const h = p.h[0], r = ask(p); return `<li><button data-id="${p.id}" ${p.id === cur ? 'aria-current="true"' : ""}>${Desk.mini(kind(h))}<span style="min-width:0"><b>${esc(name(p))}</b><span class="${r ? "want" : ""}">${r ? `${r.st === "sent" ? "Confirmed for" : "Asked for"} ${r.w} ${r.at}` : h ? esc(h.s && !isT(h) ? h.s : h.x) : "No calls or texts yet"}</span></span><time>${h ? h.d ? day(h.d) : h.t : ""}</time></button></li>`; }).join("")
      : all.length ? `<li class="empty"><span>${q ? `Nobody matches “${esc($("#q").value.trim())}”.` : "Nobody here right now."}</span><button class="btn line small" data-clear>Show everyone</button></li>` : "";
  }
  /* ---- the history line: every call and text in order, as one voice ---- */
  function line(p) {
    const cv = $(".hl canvas"); if (!cv) return; const w = cv.clientWidth, H = cv.clientHeight, d = Math.min(devicePixelRatio || 1, 2); if (!w) return; cv.width = w * d; cv.height = H * d;
    const g = cv.getContext("2d"), ev = [...p.h].reverse(), n = ev.length, mid = H * .42; g.scale(d, d); g.lineWidth = 3.2; g.lineCap = g.lineJoin = "round"; let col = "";
    for (let x = 0; x <= w; x += 1.5) {
      const u = x / w * n, i = Math.min(n - 1, u | 0), e = ev[i], txt = isT(e), half = txt ? .13 : Math.min(.42, .2 + (e.z || 20) / 700) * (n === 1 ? .7 : 1), v = (u - i - (.5 - half)) / (2 * half), on = v > 0 && v < 1;
      const y = mid + (on ? H * (txt ? .1 : e.k === "miss" ? .14 : .32) * ends(v) * (txt ? 1 : syll(x * 1.9 + p.id * 40)) * osc(x, p.id, txt ? .5 : .24) : 0), c = !on ? INK : e.k === "riley" ? TEAL : ["miss", "in", "vm", "them"].includes(e.k) ? CORAL : "#6d7550";
      if (c !== col) { if (col) { g.lineTo(x, y); g.stroke(); } g.beginPath(); g.moveTo(x, y); g.strokeStyle = col = c; } else g.lineTo(x, y);
    }
    g.stroke();
  }
  function one() {
    const p = by(cur), box = $("#one"); if (!p) { box.innerHTML = `<div class="empty">Choose someone from the list.</div>`; return; }
    const ev = [...p.h].reverse(), n = ev.length;
    box.innerHTML = `<button class="btn quiet small back" data-back style="margin:-6px 0 6px -14px">Back to contacts</button><div class="rec-top"><div><h2>${esc(p.n || "New caller")}</h2><p class="no num">${p.p}</p><p>${p.e ? esc(p.e) : p.n ? "No email saved" : "Not saved yet"}</p></div><button class="btn line small" data-edit1>${p.n ? "Edit" : "Add a name"}</button></div>
    <div class="acts"><button class="btn teal small" data-call>Call ${esc(p.n ? first(p) : "back")}</button>${p.stop ? "" : `<button class="btn line small" data-text>Text ${esc(p.n ? first(p) : "back")}</button>`}</div>
    ${p.stop ? `<p class="tell bad" style="margin-top:16px"><span>${p.n ? esc(first(p)) : "This caller"} texted STOP. You can call, but texts are off until they text START.</span></p>` : ""}
    ${p.o ? `<div class="notes"><b style="font-weight:600">Notes</b><p>${esc(p.o)}</p></div>` : ""}
    ${n ? `<div class="hl" data-standout="history-line"><canvas aria-hidden="true"></canvas><div role="group" aria-label="Calls and texts, oldest first">${ev.map((h, i) => { const prev = ev[i - 1]; return `<button data-h="${n - 1 - i}" aria-pressed="${n - 1 - i === hot}" aria-label="${day(h.d)}, ${h.t}, ${esc(isT(h) ? "text" : h.x)}">${prev && prev.d === h.d ? h.t : day(h.d)}</button>`; }).join("")}</div></div>
    <ul class="tl" data-component="timeline">${p.h.map((h, i) => `<li class="${kind(h)}" ${i === hot ? 'aria-current="true"' : ""}><p><span>${isT(h) ? h.k === "me" ? "You texted" : "They texted" : h.x}</span><time>${day(h.d)}, ${h.t}</time></p>${isT(h) ? `<span class="bub ${h.k}">${esc(h.x)}</span>` : ""}${h.s ? `<small>${esc(h.s)}</small>` : ""}</li>`).join("")}</ul><div class="wk"><a class="btn quiet small" href="calls.html" style="margin-left:-14px">All calls</a><a class="btn quiet small" href="messages.html">All messages</a></div>` : `<div class="empty">No calls or texts with ${esc(first(p))} yet.</div>`}`;
    line(p);
  }
  const draw = () => { requests(); list(); one(); };
  function open(id) { cur = id; hot = 0; $("#bk").classList.add("open"); list(); one(); if (phone.matches) $("#bk").scrollIntoView(); }
  let editing = null;
  function sheet(p) { editing = p; $("#eh").textContent = p ? p.n ? "Edit contact" : "Save this caller" : "Add a contact"; $("#en").value = p?.n || ""; $("#ep").value = p?.p || ""; $("#ee").value = p?.e || ""; $("#eo").value = p?.o || ""; $("#ed").hidden = !p; ["#en", "#ep", "#ee"].forEach((i) => Desk.say($(i), "")); $("#edit").showModal(); }
  $("#add").onclick = () => sheet(null);
  $("#ef").onsubmit = (e) => {
    e.preventDefault(); const n = $("#en").value.trim(), p = Desk.tel($("#ep").value), m = $("#ee").value.trim(), o = $("#eo").value.trim(), dup = all.find((x) => x.p === p && x !== editing);
    const ok = [Desk.say($("#en"), n ? "" : "Type a name."), Desk.say($("#ep"), !p ? "Type a 10 digit phone number." : dup ? `${name(dup)} already has this number.` : ""), Desk.say($("#ee"), !m || /^\S+@\S+\.\S+$/.test(m) ? "" : "That email is missing something. Check it.")];
    if (ok.includes(false)) return $("#ef [aria-invalid]").focus();
    if (editing) { const me = editing, was = { n: me.n, p: me.p, e: me.e, o: me.o }; Object.assign(me, { n, p, e: m, o }); draw(); kit.toast("Contact saved.", () => { Object.assign(me, was); draw(); }); }
    else { if (view !== "normal") { view = "own"; all = []; look(); } const x = { id: next++, n, p, e: m, o, h: [] }; all.unshift(x); tab = "all"; $("#q").value = ""; draw(); open(x.id); kit.toast(`${n} added.`); }
    $("#edit").close();
  };
  $("#ed").onclick = () => { const p = editing, i = all.indexOf(p); all.splice(i, 1); $("#edit").close(); cur = all[Math.min(i, all.length - 1)]?.id; $("#bk").classList.remove("open"); hot = 0; draw(); kit.toast(`${name(p)} deleted. The calls stay in Calls.`, () => { all.splice(i, 0, p); cur = p.id; draw(); }); };
  const act = $("#act"); let send = null;
  const ask2 = (t, html, fn) => { $("#ah").textContent = t; $("#af").innerHTML = html; send = fn; act.showModal(); };
  $("#af").onsubmit = (e) => { e.preventDefault(); if (send() !== false) act.close(); };
  const from = `<label class="f">From your number<select><option>(937) 555-0142, Main line</option><option>(937) 555-0118, New jobs</option><option>(800) 555-0199, Toll-free</option></select></label>`;
  const body = (v) => from + `<label class="f">Message<textarea id="bd" maxlength="600">${esc(v)}</textarea></label>`;
  const text = (p, s) => { const v = $("#bd").value.trim(); if (!v) return Desk.say($("#bd"), "Write a message first."); p.h.unshift({ d: 0, t: "7:02 PM", k: "me", x: v, s }); hot = 0; return true; };
  document.addEventListener("click", (e) => {
    const b = e.target.closest("button"); if (!b) return; const d = b.dataset, p = by(cur);
    if (d.t) { tab = d.t; list(); } if (d.id) open(+d.id); if (d.go) open(+d.go);
    if ("clear" in d) { tab = "all"; $("#q").value = ""; list(); } if ("back" in d) { $("#bk").classList.remove("open"); $(`[data-id="${cur}"]`)?.scrollIntoView({ block: "center" }); }
    if (d.h) { hot = +d.h; one(); $(`[data-h="${hot}"]`).focus({ preventScroll: true }); } if ("edit1" in d) sheet(p);
    if ("call" in d) ask2(`Call ${p.n ? first(p) : p.p}`, `<p>We ring your phone first. Pick up, and we connect you to ${esc(p.n ? first(p) : "the caller")}, who sees your business number.</p><label class="f">Ring this phone<select id="rg"><option>Sam Rourke, (937) 555-0185</option><option>Jo, (937) 555-0186</option><option>Crew phone, (937) 555-0187</option></select></label>${from}<div class="acts"><button class="btn teal">Ring my phone</button></div>`, () => { const r = $("#rg").value.split(", ")[1]; p.h.unshift({ d: 0, t: "7:02 PM", k: "out", x: "You called", s: `Ringing ${r} first`, z: 30 }); hot = 0; draw(); kit.toast(`Ringing ${r}. Pick up to be connected.`); });
    if ("text" in d) ask2(`Text ${p.n ? first(p) : p.p}`, body("") + `<div class="acts"><button class="btn teal">Send text</button></div>`, () => { if (!text(p)) return false; draw(); kit.toast("Text sent."); });
    if (d.conf) { const r = R.find((x) => x.id === +d.conf), who = by(r.who); ask2(`Confirm ${r.w} with ${first(who)}`, `<p>${r.job}. ${r.day}.</p>` + body(`Hi ${first(who)}, this is Harbor Plumbing. We will see you ${r.at} at ${r.w}.`) + `<div class="acts"><button class="btn teal">Send and confirm</button></div>`, () => { if (!text(who, "Appointment confirmed")) return false; r.st = "sent"; cur = who.id; draw(); kit.toast(`${r.w} confirmed with ${first(who)}.`); }); }
    if (d.done) { const r = R.find((x) => x.id === +d.done), was = r.st; r.st = "done"; draw(); kit.toast("Marked done.", () => { r.st = was; draw(); }); }
    if ("retry" in d) { $('[data-states] [data-v="normal"]').click(); kit.toast("Contacts loaded."); }
  });
  $("#q").oninput = list; let last = 0; new ResizeObserver(() => { const w = $("#one").clientWidth; if (w !== last) { last = w; const p = by(cur); if (p) line(p); } }).observe($("#one"));
  function look() {
    const n = view === "normal" || view === "own"; $("#bk").hidden = $("#tabs").parentElement.hidden = $(".dbar .seek").hidden = !n;
    $("#tell").innerHTML = view === "empty" ? `<div class="box" style="padding:10px 30px 20px"><div class="empty"><h2 style="font-size:clamp(2rem,4vw,3.2rem)">Nobody has called yet</h2><p style="max-width:32em;font-size:18px;letter-spacing:0">Everyone who calls or texts your numbers is added here, with their history. You can also add people yourself.</p><div class="acts"><button class="btn teal" onclick="document.getElementById('add').click()">Add a contact</button><a class="btn line" href="numbers.html">See your numbers</a></div></div></div>` : view === "error" ? `<div class="tell bad"><span>Your contacts could not be loaded. Nothing is lost.</span><button class="btn fill small" data-retry>Try again</button></div>` : "";
    if (!n) $("#sub").textContent = "People who call or text you";
  }
  Desk.states([["normal", "Normal"], ["empty", "Nobody yet"], ["error", "Could not load"]], (v) => { view = v; all = v === "normal" ? P : []; cur = 1; hot = 0; $("#bk").classList.remove("open"); look(); draw(); look(); });
})();
