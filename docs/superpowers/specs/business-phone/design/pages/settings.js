"use strict";
(() => {
  const D = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"], NOW = { d: 2, h: 19 };
  const copy = (x) => JSON.parse(JSON.stringify(x));
  let s = { name: "Harbor Plumbing", tz: "America/New_York", hours: [0, 1, 2, 3, 4].map(() => ({ on: true, a: 8, b: 17 })).concat({ on: false, a: 9, b: 12 }, { on: false, a: 9, b: 17 }),
    greet: "You’ve reached Harbor Plumbing. Leave your name, number and what’s going on, and we’ll call you back.", tbOn: true, tb: "Sorry we missed you. This is Harbor Plumbing. What do you need help with?", ar: "after_hours", arB: "Thanks for your text. We open at 8 AM and will reply then.", rec: true,
    al: [{ n: "Sam Rourke", t: "sam@harborplumbing.example", on: [1, 1, 0, 1] }, { n: "Jo", t: "(937) 555-0186", on: [1, 1, 1, 1] }, { n: "Crew phone", t: "(937) 555-0187", on: [0, 0, 0, 1] }] };
  const start = copy(s);
  let saved = copy(s), hot = -1, fail = false;
  const T = (h) => `${Math.floor(h) % 12 || 12}${h % 1 ? ":30" : ""} ${h % 24 < 12 ? "AM" : "PM"}`;
  const ok = (h) => !h.on || h.b > h.a;

  /* ---- the week as one line ---- */
  const cv = $(".wl canvas"); let raf = 0, head = CALM ? 1 : 0, time = 0, last = 0, awake = 0;
  const kick = () => { raf ||= requestAnimationFrame(paint); }, wake = () => { awake = performance.now() + 2200; last = 0; kick(); };
  function paint(now) {
    raf = 0; const w = cv.clientWidth, H = cv.clientHeight, d = Math.min(devicePixelRatio || 1, 2), small = w < 600; if (!w) return;
    const W2 = Math.round(w * d), H2 = Math.round(H * d); if (cv.width !== W2 || cv.height !== H2) { cv.width = W2; cv.height = H2; }
    const dt = last ? Math.min(.05, (now - last) / 1e3) : 0; last = now; if (!CALM) { time += dt; head = Math.min(1, head + dt * .8); }
    const g = cv.getContext("2d"), y0 = (H - 44) / 2 + 6, A = (H - 60) * .5; g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, w, H); g.lineCap = g.lineJoin = "round"; const k = small ? .42 : .2;
    for (const [lag, sc, lw, al] of [[15, .7, 1.6, .28], [0, 1, small ? 2.4 : 3.6, 1]]) {
      g.globalAlpha = al; g.lineWidth = lw; let col = "";
      for (let x = 0; x <= w * head; x += 1.5) {
        const u = x / w * 7, i = Math.min(6, u | 0), h = (u - i) * 24, o = s.hours[i], on = o.on && ok(o) && h >= o.a && h <= o.b, y = y0 + (on ? A * ends((h - o.a) / (o.b - o.a)) * syll(x * 1.9 + 60) * sc * osc(x - lag, time, k) : 0), c = !ok(o) ? CORAL : on ? TEAL : INK;
        if (c !== col) { if (col) { g.lineTo(x, y); g.stroke(); } g.beginPath(); g.moveTo(x, y); g.strokeStyle = col = c; } else g.lineTo(x, y);
      }
      if (col) g.stroke();
    }
    g.globalAlpha = 1; const x = (NOW.d + NOW.h / 24) / 7 * w;
    if (head * w >= x) { g.fillStyle = CORAL; g.beginPath(); g.arc(x, y0, small ? 6 : 8, 0, 7); g.fill(); g.fillStyle = INK; g.fillRect(x - 1, 24, 2, y0 - 34); g.font = '600 16px "Host Grotesk"'; g.textAlign = "center"; g.fillText("Now", x, 17); }
    if (!CALM && (head < 1 || now < awake)) kick(); else last = 0;
  }
  function sayNow() {
    const t = s.hours[NOW.d]; let line = "Closed all week.";
    if (t.on && ok(t) && NOW.h >= t.a && NOW.h < t.b) line = `Open now until ${T(t.b)}.`;
    else for (let i = 0; i < 8; i++) { const j = (NOW.d + i) % 7, o = s.hours[j]; if (!o.on || !ok(o) || (i === 0 && NOW.h >= o.a)) continue; line = `Closed now. Opens ${i === 0 ? "today" : i === 1 ? "tomorrow" : D[j]} at ${T(o.a)}.`; break; }
    $("#now").textContent = line; const n = s.hours.reduce((a, o) => a + (o.on && ok(o) ? o.b - o.a : 0), 0);
    $("#nowS").innerHTML = `Open ${n} hours a week. Choose who answers when you’re closed under <a href="numbers.html">Phone Numbers</a>.`;
  }
  function week() {
    $("#days").innerHTML = D.map((n, i) => { const o = s.hours[i]; return `<button data-d="${i}" ${i === hot ? 'aria-current="true"' : ""} aria-label="${n}, ${!o.on ? "closed" : `${T(o.a)} to ${T(o.b)}`}"><b>${n.slice(0, 3)}</b><span>${!o.on ? "Closed" : !ok(o) ? "Check times" : `${T(o.a).replace(/ [AP]M/, "")} to ${T(o.b)}`}</span></button>`; }).join("");
    sayNow(); wake();
  }
  const opts = (v) => Array.from({ length: 48 }, (_, i) => i / 2).map((h) => `<option value="${h}" ${h === v ? "selected" : ""}>${T(h)}</option>`).join("");
  function rows() {
    $("#rows").innerHTML = D.map((n, i) => { const o = s.hours[i], bad = ok(o) ? "" : 'aria-invalid="true" style="border-color:var(--coral-ink)"'; return `<div class="day ${i === hot ? "hot" : ""}" id="d${i}"><label class="sw"><span>${n}</span><input type="checkbox" data-on1="${i}" aria-label="${n} open" ${o.on ? "checked" : ""}></label>${o.on ? `<select class="in-f" data-a="${i}" aria-label="${n} opens">${opts(o.a)}</select><p>to</p><select class="in-f" data-b="${i}" aria-label="${n} closes" ${bad}>${opts(o.b)}</select>${ok(o) ? "" : `<p class="bad2" role="alert">Closing time has to be later than ${T(o.a)}.</p>`}` : `<p class="shut">Closed</p>`}</div>`; }).join("");
  }
  const EV = ["Missed call", "Voicemail", "Riley call", "Appointment request"];
  function alerts() { $("#al").innerHTML = s.al.map((p, i) => `<tr><td><span><b style="font-weight:600">${esc(p.n)}</b><small>${esc(p.t)}</small></span></td>${EV.map((x, j) => `<td data-l="${x}"><label><input type="checkbox" data-al="${i},${j}" aria-label="${esc(p.n)}, ${x.toLowerCase()}" ${p.on[j] ? "checked" : ""}></label></td>`).join("")}<td class="r"><button class="btn quiet small" data-rm="${i}" aria-label="Remove ${esc(p.n)}">Remove</button></td></tr>`).join("") || `<tr><td colspan="6">Nobody gets alerts. Add someone so requests are not missed.</td></tr>`; }
  const TXT = ["name", "tz", "greet", "tb", "arB"];
  function marks() {
    $("#tbF").hidden = !s.tbOn; $("#arF").hidden = s.ar === "off"; $$("#ar button").forEach((b) => b.setAttribute("aria-pressed", b.dataset.w === s.ar));
    $("#arS").textContent = { off: "Nobody gets an automatic reply.", after_hours: "Sent when someone texts while you are closed.", always: "Sent to everyone who texts, day or night." }[s.ar];
    $("#recS").textContent = s.rec ? "On. Play calls back under Calls." : "Off. Calls are not recorded."; $("#recQ").innerHTML = `<small>${s.rec ? "Callers hear this first" : "When it is on, callers hear this first"}</small>“This call may be recorded.”`;
    const n = Object.keys(s).filter((k) => JSON.stringify(s[k]) !== JSON.stringify(saved[k])).length; $("#bar").hidden = !n; $("#barT").textContent = `${n} change${n === 1 ? "" : "s"} not saved`;
  }
  const all = () => { week(); rows(); alerts(); TXT.forEach((k) => { $("#" + k).value = s[k]; Desk.say($("#" + k), ""); }); $("#tbOn").checked = s.tbOn; $("#rec").checked = s.rec; marks(); };
  const hoursAll = () => { week(); rows(); marks(); };
  const pick = (i) => { hot = i; $$("#days button").forEach((b, j) => { if (j === i) b.setAttribute("aria-current", "true"); else b.removeAttribute("aria-current"); }); $$(".day").forEach((r, j) => r.classList.toggle("hot", j === i)); };
  $("#days").onclick = (e) => { const b = e.target.closest("[data-d]"); if (!b) return; pick(+b.dataset.d); const r = $("#d" + hot); r.scrollIntoView({ block: "center" }); $("input", r).focus({ preventScroll: true }); };
  $("#rows").onchange = (e) => {
    const t = e.target, d = t.dataset; let q;
    if (d.on1) { hot = +d.on1; s.hours[hot].on = t.checked; q = `[data-on1="${hot}"]`; } else if (d.a) { hot = +d.a; s.hours[hot].a = +t.value; q = `[data-a="${hot}"]`; } else { hot = +d.b; s.hours[hot].b = +t.value; q = `[data-b="${hot}"]`; }
    hoursAll(); $(q).focus();
  };
  $("#copy").onclick = () => { const was = copy(s.hours); for (let i = 1; i < 5; i++) s.hours[i] = { ...s.hours[0] }; hot = -1; hoursAll(); kit.toast("Monday’s hours copied to Tuesday through Friday.", () => { s.hours = was; hoursAll(); }); };
  TXT.forEach((k) => { $("#" + k).oninput = (e) => { s[k] = e.target.value; Desk.say(e.target, ""); marks(); }; });
  $("#tbOn").onchange = (e) => { s.tbOn = e.target.checked; marks(); }; $("#rec").onchange = (e) => { s.rec = e.target.checked; marks(); };
  $("#ar").onclick = (e) => { const b = e.target.closest("[data-w]"); if (b) { s.ar = b.dataset.w; marks(); } };
  $("#al").onchange = (e) => { const [i, j] = e.target.dataset.al.split(","); s.al[i].on[j] = e.target.checked ? 1 : 0; marks(); };
  $("#al").onclick = (e) => { const b = e.target.closest("[data-rm]"); if (!b) return; const i = +b.dataset.rm, p = s.al.splice(i, 1)[0]; alerts(); marks(); kit.toast(`${p.n} removed from alerts.`, () => { s.al.splice(i, 0, p); alerts(); marks(); }); };
  $("#wf").onsubmit = (e) => { e.preventDefault(); const n = $("#wn").value.trim(), v = $("#wt").value.trim(), t = /^\S+@\S+\.\S+$/.test(v) ? v : Desk.tel(v), a = Desk.say($("#wn"), n ? "" : "Type a name."), b = Desk.say($("#wt"), t ? "" : "Type an email address or a 10 digit number."); if (!a || !b) return; s.al.push({ n, t, on: [1, 1, 0, 1] }); alerts(); marks(); $("#who").close(); e.target.reset(); };
  $("#undo").onclick = () => { const was = s; s = copy(saved); hot = -1; all(); kit.toast("Changes undone.", () => { s = was; all(); }); };
  $("#save").onclick = () => {
    const bad = s.hours.findIndex((h) => !ok(h)); if (bad >= 0) { pick(bad); $(`[data-b="${bad}"]`).focus(); return kit.toast(`Fix ${D[bad]} first. It closes before it opens.`); }
    for (const [k, w, need] of [["name", "Type your business name.", 1], ["tb", "Write the text, or switch it off.", s.tbOn], ["arB", "Write the reply, or choose Off.", s.ar !== "off"]]) if (need && !s[k].trim()) { Desk.say($("#" + k), w); return $("#" + k).focus(); }
    if (fail) { tell(true); return scrollTo({ top: 0 }); }
    saved = copy(s); hot = -1; pick(-1); marks(); kit.toast("Saved. Your numbers use these settings now.");
  };
  function tell(on) { $("#tell").innerHTML = on ? `<div class="tell bad" style="margin-bottom:20px"><span>Your changes could not be saved. They are still on this page.</span><button class="btn fill small" id="again">Try again</button></div>` : ""; if (on) $("#again").onclick = () => { fail = false; tell(false); $("#save").click(); }; }
  new ResizeObserver(kick).observe(cv); document.fonts.ready.then(wake);
  Desk.states([["normal", "Saved"], ["wrong", "Hours mistake"], ["error", "Could not save"]], (v) => {
    s = copy(start); saved = copy(start); hot = -1; fail = v === "error"; if (v === "wrong") { s.hours[3] = { on: true, a: 14, b: 9 }; hot = 3; } if (fail) s.hours[5].b = 14; all(); tell(fail);
  });
})();
