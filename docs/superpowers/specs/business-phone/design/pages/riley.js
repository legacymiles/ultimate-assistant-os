"use strict";
(() => {
  const VOICES = [["Juniper", "Warm, medium pace", 5], ["Cole", "Low and steady", 3], ["Wren", "Bright, a little quicker", 7], ["Ellis", "Soft and unhurried", 4]];
  const TONES = { Warm: "I’m sorry, let’s get someone out. Is the water shut off?", Brief: "Got it. Is the water shut off?", Cheerful: "Oh no, we can help with that. Is the water shut off?", Formal: "I am sorry to hear that. Has the water been shut off?" };
  const ASKS = ["Name", "Reason for calling", "Address", "Email", "Best time to call back", "How they heard about you"];
  const base = {
    on: true, name: "Riley", voice: "Juniper", tone: "Warm", greeting: "Harbor Plumbing, this is Riley. How can I help?",
    instructions: "If water is running, ask them to shut off the main valve first. Do not quote a price that is not on the list.",
    about: "Family plumbing company in Dayton, Ohio. We fix leaks, water heaters, drains, faucets and sump pumps in homes and small shops.",
    faqs: [{ q: "Do you replace sump pumps?", a: "Yes. Someone will look at the pump and give you a price before any work starts." }, { q: "Which towns do you cover?", a: "Dayton, Kettering, Oakwood and Beavercreek." }, { q: "Do you come out on weekends?", a: "Saturday mornings, yes. We are closed on Sunday." }],
    services: [{ name: "Service visit", detail: "$89, taken off the bill if we do the work" }, { name: "Water heater replacement", detail: "from $1,450 installed" }, { name: "Drain clearing", detail: "from $140" }],
    transfers: [{ name: "Sam Rourke", to: "(937) 555-0185", when: "The caller asks for Sam, or a job is already under way" }, { name: "Jo", to: "(937) 555-0186", when: "Questions about a bill" }],
    fallback: "(937) 555-0187", leads: true, ask: ["Name", "Reason for calling", "Address"],
    booking: true, rules: "First visit is at 8 AM, last one at 3 PM. Monday to Friday. Leave two hours for each job.",
    follow: true, body: "Thanks for calling Harbor Plumbing. We have your request and will confirm the time soon.",
  };
  const copy = (x) => JSON.parse(JSON.stringify(x));
  const N = [
    { tel: "(937) 555-0142", label: "Main line", cfg: copy(base), sync: "live" },
    { tel: "(937) 555-0118", label: "New jobs", cfg: { ...copy(base), tone: "Brief", greeting: "Harbor Plumbing, new jobs. This is Riley. What needs fixing?", transfers: base.transfers.slice(0, 1) }, sync: "live" },
    { tel: "(800) 555-0199", label: "Toll-free", cfg: { ...copy(base), on: false, faqs: [], services: [], transfers: [], greeting: "Thanks for calling Harbor Plumbing. This is Riley. How can I help?" }, sync: "live" }];
  N.forEach((n) => { n.saved = copy(n.cfg); });
  let at = 0, sec = "voice", scene = "leak", row = -1, fail = false, over = "stop";
  const me = () => N[at], cfg = () => N[at].cfg;
  const plural = (n, w) => n ? `${n} ${w}${n === 1 ? "" : "s"}` : "None yet";
  const tones = Object.keys(TONES);

  const SEC = {
    voice: ["Name and voice", (c) => `${c.name}, ${c.voice}`, "leak"], greeting: ["Greeting", (c) => c.greeting, "leak"], about: ["About the business", (c) => c.about, "ask"],
    faqs: ["Questions and answers", (c) => plural(c.faqs.length, "answer"), "ask"], services: ["Services and prices", (c) => plural(c.services.length, "service"), "price"],
    transfers: ["Pass calls to people", (c) => c.transfers.map((t) => t.name).join(", ") || "Nobody yet", "person"], ask: ["What to ask callers", (c) => c.leads ? c.ask.join(", ") : "Off", "leak"],
    booking: ["Appointment requests", (c) => c.booking ? "On, you confirm" : "Off", "leak"], follow: ["Text after the call", (c) => c.follow ? "On" : "Off", "leak"], minutes: ["AI minutes", () => "162 of 300 used", "leak"] };

  /* ---- the rehearsal: built from what is typed on the left ---- */
  const when = (c) => (c.rules.match(/\b\d{1,2}(:\d\d)? ?(AM|PM)\b/i) || ["8 AM"])[0].toUpperCase();
  const dot = (s) => /[.?!]$/.test(s.trim()) ? s.trim() : s.trim() + ".";
  const SCENES = {
    leak: ["A leak", (c) => {
      const l = [["r", c.greeting || "Hello.", "greeting voice"], ["k", "Hi, my water heater is leaking all over the garage."], ["r", TONES[c.tone], "tone voice"], ["k", "Yes, just now."]], extra = c.ask.filter((a) => a !== "Reason for calling").map((a) => a.toLowerCase());
      if (c.leads && extra.length) l.push(["r", `Before I pass this on, can I get your ${extra.join(", ").replace(/, ([^,]*)$/, " and $1")}?`, "ask"], ["k", extra.includes("address") ? "Dana Whitfield, 12 Canal Street." : "It’s Dana Whitfield."]);
      l.push(["r", c.booking ? `I can ask for ${when(c)} tomorrow. The office will confirm it. Does that work?` : "I’ll pass this on, and someone will call you back.", "booking"], ["k", c.booking ? "Yes please." : "Thank you."]);
      return { l, out: [["Summary", "Water heater leaking, water is off."], c.booking ? ["Appointment request", `${when(c)} tomorrow, waiting for you to confirm`] : ["Message for you", "Asked for a call back"], c.follow ? ["Text to the caller", c.body, 1] : ["Text to the caller", "None. It is switched off."]] };
    }],
    ask: ["A question", (c) => {
      const f = c.faqs[row >= 0 && sec === "faqs" ? row : 0];
      return { l: [["r", c.greeting || "Hello.", "greeting voice"], ["k", f?.q || "Do you replace sump pumps?"], ["r", f?.a ? dot(f.a) : `I don’t have that written down. Can I take a message for the crew?`, "faqs about"], ["k", f?.a ? "Great, thank you." : "Sure, please do."]], out: [["Summary", f?.a ? "Asked a question and got the answer." : "Asked something Riley has no answer for."]] };
    }],
    price: ["A price", (c) => {
      const s = c.services[row >= 0 && sec === "services" ? row : 0];
      return { l: [["r", c.greeting || "Hello.", "greeting voice"], ["k", s ? `How much is a ${s.name.toLowerCase() || "visit"}?` : "How much do you charge?"], ["r", s?.detail ? `A ${s.name.toLowerCase()} is ${dot(s.detail)}` : "I don’t have a price for that. I can have someone call you with one.", "services"], ["k", "OK, good to know."]], out: [["Summary", "Asked about a price."]] };
    }],
    person: ["A person", (c) => {
      const t = c.transfers[row >= 0 && sec === "transfers" ? row : 0];
      return { l: [["r", c.greeting || "Hello.", "greeting voice"], ["k", `Can I talk to ${t?.name.split(" ")[0] || "the owner"}?`], ["r", t ? `One moment, I’ll try ${t.name.split(" ")[0]} now.` : "I can’t put you through, but I can take a message.", "transfers"]], out: [t ? ["The call goes to", `${t.name}, ${t.to || "no number yet"}`] : ["Message for you", "Wants to speak to the owner"]] };
    }],
  };
  let call = null, outKey = "";
  function rehearse(tag) {
    const c = cfg(), s = SCENES[scene][1](c), lines = s.l;
    $("#scenes").innerHTML = Object.entries(SCENES).map(([k, v]) => `<button data-s="${k}" aria-pressed="${k === scene}">${v[0]}</button>`).join("");
    if (!call) call = player($("#pl"), { lines, secs: 48, riley: c.name, name: "Caller", at: 0.01 });
    call.playing = false; call.riley = c.name || "Riley"; call.set(lines); script(call, $("#pl .script"));
    const i = Math.max(0, lines.findIndex((l) => (l[2] || "").split(" ").includes(tag)));
    call.seek(call.segs[i].b - .012);
    const key = JSON.stringify(s.out); if (key !== outKey) { outKey = key; $("#after").innerHTML = s.out.map(([a, b, t]) => `<li><b>${a}</b>${t ? `<p class="bub">${esc(b)}</p>` : `<p>${esc(b)}</p>`}</li>`).join(""); }
  }

  /* ---- sections ---- */
  const F = (label, k, o = {}) => `<label class="f">${label}${o.max ? `<i class="count num" style="font-style:normal" data-c="${k}">${cfg()[k].length} of ${o.max}</i>` : ""}${o.hint ? `<span>${o.hint}</span>` : ""}${o.area ? `<textarea data-k="${k}" maxlength="${o.max || 4000}" style="min-height:${o.area}px">${esc(cfg()[k])}</textarea>` : `<input data-k="${k}" value="${esc(cfg()[k])}" maxlength="${o.max || 80}" ${o.tel ? 'inputmode="tel"' : ""}>`}</label>`;
  const S = (label, small, k) => `<label class="sw"><span>${label}<small>${small}</small></span><input type="checkbox" data-k="${k}" ${cfg()[k] ? "checked" : ""}></label>`;
  const squig = (n) => { let d = "M0 14"; for (let x = 1; x <= 54; x++) d += `L${x} ${(14 + 10 * Math.sin(x * n / 9) * Math.abs(Math.sin(x / 12 + n))).toFixed(1)}`; return `<svg width="54" height="28" viewBox="0 0 54 28" aria-hidden="true" style="margin-left:auto;flex:none"><path d="${d}" fill="none" stroke="#006a5e" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`; };
  const LISTS = {
    faqs: { add: "Add a question", none: "Write the questions people ask most. Without an answer here, Riley takes a message.", f: [["q", "Question"], ["a", "Riley’s answer", 1]], sum: (x) => [x.q || "New question", x.a || "No answer yet"], blank: { q: "", a: "" }, gone: "Question removed" },
    services: { add: "Add a service", none: "Without a price here, Riley says someone will call back with one.", f: [["name", "Service"], ["detail", "Price or details"]], sum: (x) => [x.name || "New service", x.detail || "No price yet"], blank: { name: "", detail: "" }, gone: "Service removed" },
    transfers: { add: "Add a person", none: "Nobody is listed, so Riley takes a message instead.", f: [["name", "Name"], ["to", "Phone number"], ["when", "When Riley should pass the call", 1]], sum: (x) => [`${x.name || "New person"}${x.to ? ", " + x.to : ""}`, x.when || "When the caller asks for them"], blank: { name: "", to: "", when: "" }, gone: "Person removed" } };
  const listOf = (k) => { const L = LISTS[k], a = cfg()[k]; return `<div>${a.length ? a.map((x, i) => { const [p, q] = L.sum(x); return `<div class="rowx"><button data-row="${i}" aria-expanded="${i === row}"><span style="min-width:0"><b>${esc(p)}</b><span>${esc(q)}</span></span><i>${i === row ? "Close" : "Edit"}</i></button>${i === row ? `<div>${L.f.map(([f, n, ar]) => `<label class="f">${n}${ar ? `<textarea data-l="${f}" style="min-height:84px">${esc(x[f])}</textarea>` : `<input data-l="${f}" value="${esc(x[f])}">`}</label>`).join("")}<button class="btn line small" data-del="${i}" style="justify-self:start">Remove</button></div>` : ""}</div>`; }).join("") : `<p class="note" style="margin:0">${L.none}</p>`}</div><button class="btn line small" data-add="${k}" style="justify-self:start">${L.add}</button>`; };
  const BODY = {
    voice: () => F("Name", "name", { hint: "Callers hear this name. If they ask, Riley says it is an AI receptionist." }) + `<div role="radiogroup" aria-label="Voice"><p class="lab">Voice</p><div class="voices">${VOICES.map(([n, d, k]) => `<label class="radio"><input type="radio" name="voice" value="${n}" ${cfg().voice === n ? "checked" : ""}><span style="margin:0"><b>${n}</b><small>${d}</small></span>${squig(k)}</label>`).join("")}</div><p class="note" style="font-size:16px;margin-top:12px">Voice samples play in the finished product.</p></div><div><p class="lab">Personality</p><div class="pick" id="tone" role="group" aria-label="Personality">${tones.map((t) => `<button data-t="${t}" aria-pressed="${t === cfg().tone}">${t}</button>`).join("")}</div></div>`,
    greeting: () => F("Greeting", "greeting", { hint: "The first thing every caller hears.", area: 84, max: 500 }) + `<p class="note" style="margin:0;font-size:16px">When call recording is on, Riley first says “This call may be recorded.” <a href="settings.html#recording">Call recording</a></p>` + F("Special instructions", "instructions", { hint: "Rules Riley follows on every call.", area: 130, max: 6000 }),
    about: () => F("About the business", "about", { hint: "What you do, where you work, what you do not take on.", area: 170, max: 4000 }) + `<p class="note" style="margin:0">Riley also knows your open hours. <a href="settings.html#hours">Change hours</a></p>`,
    faqs: () => `<p>Riley only says what is written here.</p>` + listOf("faqs"), services: () => `<p>Riley reads these prices out as you wrote them.</p>` + listOf("services"),
    transfers: () => `<p>Who Riley can put a caller through to.</p>` + listOf("transfers") + F("Fallback number", "fallback", { hint: "Rings this phone if Riley cannot take the call.", tel: 1 }),
    ask: () => S("Take down caller details", "Saved to the call and to Contacts.", "leads") + `<div class="ask" ${cfg().leads ? "" : "hidden"}>${[...new Set([...ASKS, ...cfg().ask])].map((a) => `<label><input type="checkbox" data-ask="${esc(a)}" ${cfg().ask.includes(a) ? "checked" : ""}>${esc(a)}</label>`).join("")}</div><form class="f" id="own" ${cfg().leads ? "" : "hidden"}><label for="ownI">Ask something else</label><div style="display:flex;gap:8px;align-items:end"><input id="ownI" maxlength="60" placeholder="Is it a rental?"><button class="btn line small" style="min-height:52px">Add it</button></div></form>`,
    booking: () => S("Take appointment requests", "Riley writes down the time the caller wants. Nothing is set until you confirm it.", "booking") + (cfg().booking ? F("Rules for times", "rules", { hint: "Days, first and last visit, how long a job takes.", area: 104, max: 1000 }) + `<div class="pick" role="group" aria-label="Add a rule">${["No same-day visits.", "Mornings only.", "Emergencies any time."].map((r) => `<button data-rule="${r}">Add “${r.slice(0, -1)}”</button>`).join("")}</div>` : `<p class="note" style="margin:0">Riley takes a message instead.</p>`) + `<a class="btn quiet small" style="justify-self:start" href="contacts.html#requests">See appointment requests</a>`,
    follow: () => S("Text the caller after the call", "One text, the same words every time.", "follow") + (cfg().follow ? F("Message", "body", { area: 120, max: 300 }) : "") + `<p class="note" style="margin:0;font-size:16px">Texts deliver once your business is registered with the phone carriers. <a href="messages.html">Messages</a></p>`,
    minutes: () => `<p>Shared by all your numbers. Starts again on January 14.</p>` + meter("AI minutes", 162, 300) + `<div role="radiogroup" aria-label="When the minutes run out"><p class="lab">When the 300 minutes run out</p><label class="radio"><input type="radio" name="over" value="stop" ${over === "stop" ? "checked" : ""}>Stop Riley until January 14</label><label class="radio"><input type="radio" name="over" value="charge" ${over === "charge" ? "checked" : ""}>Keep going at $0.25 a minute</label><p class="note" style="font-size:16px">If Riley stops, calls go to your phone or voicemail.</p></div><a class="btn quiet small" style="justify-self:start" href="billing.html">See all usage</a>`,
  };
  const phone = matchMedia("(max-width:760px)");
  function form() {
    const c = cfg();
    $("#ed").innerHTML = Object.entries(SEC).map(([k, [n, v]]) => `<button data-sec="${k}" aria-expanded="${k === sec}"><b>${n}</b><span data-v="${k}">${esc(v(c))}</span></button>${k === sec ? `<section aria-label="${n}"><h2>${n}</h2>${BODY[k]()}</section>` : ""}`).join("");
  }
  const dirty = (n) => Object.keys(n.cfg).filter((k) => JSON.stringify(n.cfg[k]) !== JSON.stringify(n.saved[k])).length;
  function status() {
    const n = me(), c = n.cfg, d = dirty(n);
    $("#lines").innerHTML = N.map((x, i) => `<button role="tab" data-n="${i}" aria-selected="${i === at}" tabindex="${i === at ? 0 : -1}"><b class="num">${x.tel}</b><small>${x.label}</small><span class="st ${dirty(x) ? "warn" : x.sync === "error" ? "bad" : x.saved.on ? "" : "off"}">${dirty(x) ? "Not saved" : x.sync === "error" ? "Not updated" : x.sync === "saving" ? "Saving" : x.saved.on ? "Live" : "Off"}</span></button>`).join("");
    $("#swI").checked = c.on; $("#swT").innerHTML = `${esc(c.name || "Riley")} answers <span class="num" style="white-space:nowrap">${n.tel}</span>`; $("#swT").style.fontWeight = 600;
    $("#swS").textContent = c.on ? ["After hours, and when nobody picks up during the day", "Every call, day and night", ""][at] || "On the calls you send to Riley under Phone Numbers" : "Off. Calls go to voicemail.";
    $("#tell").innerHTML = n.sync === "error" && !d ? `<div class="tell bad" style="margin-bottom:20px"><span>Your changes are kept here, but Riley could not be updated. Callers still hear the old version.</span><button class="btn fill small" id="again">Try again</button></div>` : "";
    $("#bar").hidden = !d; $("#barT").textContent = `${d} change${d === 1 ? "" : "s"} not saved on ${n.tel}`;
    Object.entries(SEC).forEach(([k, [, v]]) => { const e = $(`[data-v="${k}"]`); if (e) e.textContent = v(c); });
  }
  const touch = (tag) => { status(); rehearse(tag || sec); };
  const all = () => { form(); status(); rehearse(sec); };
  function save() {
    const n = me(), c = n.cfg, wrong = (s, k, w) => { sec = s; form(); const el = $(`[data-k="${k}"]`); Desk.say(el, w); el.focus(); };
    if (!c.name.trim()) return wrong("voice", "name", "Give your receptionist a name.");
    if (!c.greeting.trim()) return wrong("greeting", "greeting", "Write a greeting. It is the first thing callers hear.");
    if (c.fallback && !Desk.tel(c.fallback)) return wrong("transfers", "fallback", "That is not a full phone number. Use 10 digits.");
    const bad = c.transfers.findIndex((t) => !Desk.tel(t.to)); if (bad >= 0) { sec = "transfers"; row = bad; form(); const el = $('[data-l="to"]'); Desk.say(el, "Type a 10 digit phone number for this person."); return el.focus(); }
    if (c.follow && !c.body.trim()) return wrong("follow", "body", "Write the text, or switch it off.");
    c.transfers.forEach((t) => { t.to = Desk.tel(t.to); }); if (c.fallback) c.fallback = Desk.tel(c.fallback);
    n.saved = copy(c); n.sync = "saving"; status(); setTimeout(() => { n.sync = fail ? "error" : "live"; status(); if (!fail) kit.toast(c.on ? "Saved. New callers hear this now." : `Saved. Riley is off on ${n.tel}.`); }, 500);
  }
  $("#lines").onclick = (e) => { const b = e.target.closest("[data-n]"); if (b) { at = +b.dataset.n; row = -1; all(); $(`[data-n="${at}"]`).focus(); } };
  $("#lines").onkeydown = (e) => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (d) { at = (at + d + 3) % 3; row = -1; all(); $(`[data-n="${at}"]`).focus(); } };
  $("#scenes").onclick = (e) => { const b = e.target.closest("[data-s]"); if (b) { scene = b.dataset.s; rehearse(); call.t = 0; call.play(); } };
  $("#swI").onchange = (e) => { cfg().on = e.target.checked; status(); };
  $("#tell").onclick = (e) => { if (e.target.closest("#again")) { fail = false; me().sync = "live"; status(); kit.toast("Riley is up to date."); } };
  $("#save").onclick = save; $("#undo").onclick = () => { const n = me(), was = copy(n.cfg); n.cfg = copy(n.saved); row = -1; all(); kit.toast("Changes undone.", () => { n.cfg = was; all(); }); };
  const ed = $("#ed");
  ed.onclick = (e) => {
    const b = e.target.closest("button"); if (!b) return; const d = b.dataset, c = cfg();
    if (d.sec) { sec = d.sec; row = -1; scene = SEC[sec][2]; all(); const h = $(`[data-sec="${sec}"]`); h.focus({ preventScroll: true }); if (phone.matches) h.scrollIntoView({ block: "start" }); }
    if (d.t) { c.tone = d.t; form(); touch("tone"); }
    if (d.row) { row = row === +d.row ? -1 : +d.row; form(); rehearse(sec); }
    if (d.add) { c[d.add].push({ ...LISTS[d.add].blank }); row = c[d.add].length - 1; form(); touch(); $("[data-l]").focus(); }
    if (d.del) { const k = sec, i = +d.del, x = c[k].splice(i, 1)[0]; row = -1; form(); touch(); kit.toast(LISTS[k].gone, () => { c[k].splice(i, 0, x); all(); }); }
    if (d.rule) { if (!c.rules.includes(d.rule)) c.rules = (c.rules.trim() + " " + d.rule).trim(); form(); touch(); }
  };
  ed.addEventListener("submit", (e) => { e.preventDefault(); const v = $("#ownI").value.trim(); if (!v) return Desk.say($("#ownI"), "Type what Riley should ask for."); if (cfg().ask.length >= 8) return Desk.say($("#ownI"), "Eight is the most. Untick one first."); if (!cfg().ask.includes(v)) cfg().ask.push(v); form(); touch(); $("#ownI").focus(); });
  ed.addEventListener("input", (e) => {
    const t = e.target, d = t.dataset, c = cfg();
    if (t.name === "voice") { c.voice = t.value; return touch("voice"); }
    if (t.name === "over") { over = t.value; return kit.toast(over === "stop" ? "Saved. Riley stops at 300 minutes." : "Saved. Extra AI minutes cost $0.25 each."); }
    if (d.ask) { c.ask = t.checked ? [...c.ask, d.ask] : c.ask.filter((a) => a !== d.ask); return touch(); }
    if (d.l) { c[sec][row][d.l] = t.value; Desk.say(t, ""); const [p, q] = LISTS[sec].sum(c[sec][row]), r = $(`[data-row="${row}"]`); $("b", r).textContent = p; $("span span", r).textContent = q; return touch(); }
    if (!d.k) return;
    if (t.type === "checkbox") { c[d.k] = t.checked; form(); touch(); return $(`[data-k="${d.k}"]`).focus(); }
    if (d.k === "name") { const was = c.name; if (was && t.value) c.greeting = c.greeting.replace(was, t.value); }
    c[d.k] = t.value; if (t.hasAttribute("aria-invalid")) Desk.say(t, ""); const n = $(`[data-c="${d.k}"]`); if (n) n.textContent = `${t.value.length} of ${t.maxLength}`; touch();
  });
  Desk.states([["normal", "Set up"], ["error", "Could not update"], ["plan", "Not on this plan"]], (v) => {
    fail = v === "error"; N[0].sync = v === "error" ? "error" : "live"; const no = v === "plan"; $("#on").hidden = no; $("#nope").hidden = !no;
    (no ? $("#nopeR") : $(".rl")).append($("#reh")); all();
    if (no) { scene = "leak"; rehearse(); call.seek(.45); }
  });
})();
