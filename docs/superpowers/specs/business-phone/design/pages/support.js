"use strict";
(() => {
  /* ---- the line check: a call walks from the caller to whoever answers ---- */
  const L = [
    { t: "(937) 555-0142", n: "Main line", s: [["Your plan is on", "Paid up. Renews January 14."], ["The number is active", "It can take calls and texts."], ["Closed now, so Riley answers", "Set under Phone Numbers."], ["The last call got through", "Today, 6:42 PM. Riley answered."]], fix: "This line looks fine. Call it from another phone to hear what your callers hear.", go: ["See the last calls", "calls.html"] },
    { t: "(937) 555-0118", n: "New jobs", s: [["Your plan is on", "Paid up. Renews January 14."], ["The number is active", "It can take calls and texts."], ["Riley answers every call", "Set under Phone Numbers."], ["The last call got through", "Today, 11:48 AM. Riley answered."]], fix: "This line looks fine. Call it from another phone to hear what your callers hear.", go: ["See the last calls", "calls.html"] },
    { t: "(800) 555-0199", n: "Toll-free", s: [["Your plan is on", "Paid up. Renews January 14."], ["The number is active", "It can take calls and texts."], ["Calls go to Crew phone", "(937) 555-0187, then voicemail."], ["Crew phone did not pick up", "Yesterday, 3:22 PM. The caller hung up.", 1]], fix: "The number works, but nobody picked up the crew phone. Let Riley answer when that happens.", go: ["Change who answers", "number-detail.html?n=0199"] }];
  const cv = $(".chk canvas"); let at = 0, p = 1, raf = 0, last = 0, busy = false;
  const kick = () => { raf ||= requestAnimationFrame(paint); };
  function paint(now) {
    raf = 0; if (busy) { p = Math.min(1, p + (last ? Math.min(.05, (now - last) / 1e3) : 0) / 2.6); last = now; steps(); if (p >= 1) { busy = false; last = 0; steps(); } }
    const w = cv.clientWidth, H = cv.clientHeight, d = Math.min(devicePixelRatio || 1, 2); if (!w) return; const a = Math.round(w * d), b = Math.round(H * d); if (cv.width !== a || cv.height !== b) { cv.width = a; cv.height = b; }
    const g = cv.getContext("2d"), y0 = H / 2, S = L[at].s, small = w < 600, n = 4, pad = small ? 18 : 28, cell = (w - 2 * pad + (small ? 0 : 22)) / n, X = (i) => pad + i * cell + (small ? 14 : 10); g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, w, H); g.lineCap = g.lineJoin = "round"; g.lineWidth = small ? 2.8 : 4; const end = w * p; let col = "";
    g.beginPath(); g.strokeStyle = "#15180e26"; g.moveTo(0, y0); g.lineTo(w, y0); g.stroke();
    for (let x = 0; x <= end; x += 1.5) {
      let i = 0; while (i < 3 && x >= X(i + 1)) i++; const x0 = X(i) + 16, x1 = (i < 3 ? X(i + 1) : w) - 10, v = (x - x0) / (x1 - x0), bad = S[3][2] && i === 3, amp = x < X(0) || v < 0 || v > 1 ? 0 : (bad ? .1 : [.2, .26, .32, .4][i]) * H * ends(v) * (bad ? 1 : syll(x * 1.8 + at * 90)), y = y0 + amp * osc(x, now * (busy ? .002 : 0) + at, small ? .3 : bad ? .4 : .18), c = bad ? CORAL : i === 3 ? TEAL : x < X(0) ? INK : TEAL;
      if (c !== col) { if (col) { g.lineTo(x, y); g.stroke(); } g.beginPath(); g.moveTo(x, y); g.strokeStyle = col = c; } else g.lineTo(x, y);
    }
    if (col) g.stroke();
    S.forEach((s, i) => { const x = X(i); if (x > end + 1) return; g.fillStyle = s[2] ? CORAL : TEAL; g.beginPath(); g.arc(x, y0, small ? 9 : 13, 0, 7); g.fill(); g.strokeStyle = "#fff"; g.lineWidth = small ? 2 : 2.8; const k = small ? .62 : 1; g.beginPath(); if (s[2]) { g.moveTo(x - 4 * k, y0 - 4 * k); g.lineTo(x + 4 * k, y0 + 4 * k); g.moveTo(x + 4 * k, y0 - 4 * k); g.lineTo(x - 4 * k, y0 + 4 * k); } else { g.moveTo(x - 5 * k, y0); g.lineTo(x - 1.5 * k, y0 + 4 * k); g.lineTo(x + 5.5 * k, y0 - 4 * k); } g.stroke(); });
    if (busy) kick();
  }
  let shown = -1;
  function steps() {
    const l = L[at], n = Math.min(4, Math.floor(p * 4 + .9)), key = at * 10 + n + (busy ? .5 : 0); if (key === shown) return; shown = key;
    $("#st").innerHTML = l.s.map((s, i) => `<li class="${s[2] ? "no" : ""} ${i >= n ? "wait" : ""}"><b>${i >= n ? "Checking" : s[0]}</b><p>${i >= n ? "&nbsp;" : s[1]}</p></li>`).join("");
    $("#fix").innerHTML = busy ? "<p>Checking your plan, the number, who answers and the last call.</p>" : `<p>${l.fix}</p><a class="btn line small" href="${l.go[1]}">${l.go[0]}</a><button class="btn quiet small" id="still">Still not ringing? Write to us</button>`;
    $("#run").disabled = busy; $("#run").textContent = busy ? "Checking" : "Check this line";
  }
  $("#ln").innerHTML = L.map((l, i) => `<option value="${i}">${l.t}, ${l.n}</option>`).join("");
  const check = () => { at = +$("#ln").value; shown = -1; last = 0; if (CALM) { p = 1; busy = false; } else { p = 0; busy = true; } steps(); kick(); };
  $("#run").onclick = check; $("#ln").onchange = check;
  $("#fix").onclick = (e) => { if (!e.target.closest("#still")) return; $("#topic").value = "Calls"; $("#urg").checked = true; if (!$("#msg").value.trim()) $("#msg").value = `Calls to ${L[at].t} (${L[at].n}) are not coming through. `; $("#write").scrollIntoView({ block: "center" }); const m = $("#msg"); m.focus({ preventScroll: true }); m.setSelectionRange(m.value.length, m.value.length); };
  new ResizeObserver(kick).observe(cv);

  /* ---- quick answers ---- */
  const Q = [["Why did a customer not get my text?", "They may have texted STOP, or your business may not be registered with the phone carriers yet. The message shows what happened.", "Open Messages", "messages.html"],
    ["How do I change who answers a number?", "Each number has one choice for open hours and one for closed: Riley, a phone you pick, or voicemail.", "Open Phone Numbers", "numbers.html"],
    ["How do I change what Riley says?", "Edit the greeting, answers and prices. The rehearsal call shows the change before you save.", "Open AI Receptionist", "riley.html"],
    ["Is 8 AM on the calendar when Riley takes it?", "No. It is a request until you confirm it by text or call.", "See appointment requests", "contacts.html#requests"],
    ["How do I change my open hours?", "Set each day, or copy Monday to the rest of the work week.", "Open Business Settings", "settings.html#hours"],
    ["Where do I hear a voicemail?", "Play it, mark it heard, then call or text back.", "Open Voicemail", "voicemail.html"],
    ["What happens when my AI minutes run out?", "You choose: Riley stops until the plan renews, or keeps going at $0.25 a minute.", "Open Billing", "billing.html"],
    ["Can I turn on call recording?", "Yes. Callers hear “This call may be recorded” first.", "Open call recording", "settings.html#recording"]];
  let open = 0;
  function answers() {
    const q = $("#q").value.trim().toLowerCase(), m = Q.map((x, i) => [x, i]).filter(([x]) => !q || q.split(/\s+/).every((w) => x.join(" ").toLowerCase().includes(w)));
    $("#qa").innerHTML = m.length ? m.map(([x, i]) => `<div class="qa"><button data-q="${i}" aria-expanded="${i === open}">${x[0]}${ic("plus").replace("0 0 20 20", "0 0 22 22")}</button>${i === open ? `<div><p>${x[1]}</p><a class="btn quiet small" href="${x[3]}">${x[2]}</a></div>` : ""}</div>`).join("") : `<div class="empty" style="padding:26px 0"><span>No answer for “${esc($("#q").value.trim())}”.</span><button class="btn line small" id="askIt">Send it as a question</button></div>`;
  }
  $("#q").oninput = () => { const q = $("#q").value.trim(); open = q ? -1 : 0; answers(); const b = $("#qa [data-q]"); if (q && b) { open = +b.dataset.q; answers(); } };
  $("#q").onkeydown = (e) => { if (e.key === "ArrowDown") { e.preventDefault(); $("#qa [data-q]")?.focus(); } };
  $("#qa").onkeydown = (e) => { const d = { ArrowDown: 1, ArrowUp: -1 }[e.key]; if (!d || !e.target.dataset.q) return; e.preventDefault(); const a = $$("#qa [data-q]"), i = a.indexOf(e.target) + d; (a[i] || (i < 0 ? $("#q") : a[a.length - 1])).focus(); };
  $("#qa").onclick = (e) => { const b = e.target.closest("[data-q]"); if (b) { const i = +b.dataset.q; open = open === i ? -1 : i; answers(); $(`[data-q="${i}"]`).focus(); } if (e.target.id === "askIt") { $("#msg").value = $("#q").value; $("#topic").value = "Something else"; $("#msg").focus(); } };

  /* ---- conversations ---- */
  const C = () => [
    { s: "Texts to one customer fail", st: "answered", d: "December 18", m: [["us", "Sam", "December 17, 9:40 AM", "Our texts to Hal Brandt at (937) 555-0129 stopped going through. Everyone else gets theirs."], ["", "Legacy Line support", "December 18, 8:55 AM", "Hal texted STOP on December 16, so the carriers do not allow texts to him. If he texts START to your number, they will go through again. You can still call him."]] },
    { s: "Riley gave the wrong Saturday hours", st: "closed", d: "November 23", m: [["us", "Jo", "November 22, 2:12 PM", "Riley told a caller we are open on Saturday. We are closed."], ["", "Legacy Line support", "November 23, 9:30 AM", "Saturday was still switched on in Business Settings. We left it for you to change, since it affects every number."], ["us", "Jo", "November 23, 9:48 AM", "Fixed. Riley has it right now, thank you."]] }];
  let T = C(), cur = 0, fail = false, sending = null; const ST = { open: ["Waiting for us", "warn"], answered: ["Answered", ""], closed: ["Solved", "off"] };
  function talks() {
    const t = T[cur];
    $("#cv").className = t ? "conv" : ""; $("#cv").innerHTML = !t ? `<div class="empty" style="padding:20px 0 26px"><span>No messages yet. When you write to us, the answer shows up here.</span><button class="btn line small" id="first">Write to us</button></div>` : `<ul class="l">${T.map((x, i) => `<li><button data-c="${i}" ${i === cur ? 'aria-current="true"' : ""}><b>${esc(x.s)}</b><span><span class="st ${ST[x.st][1]}" style="margin-right:12px">${ST[x.st][0]}</span>${x.d}</span></button></li>`).join("")}</ul>
    <div class="th"><div class="rec-top"><div><h3>${esc(t.s)}</h3></div>${t.st === "closed" ? "" : '<button class="btn line small" id="solve">Mark solved</button>'}</div>${t.m.map((m) => `<div class="m ${m[0]}"><small>${m[1]}, ${m[2]}</small><p>${esc(m[3])}</p></div>`).join("")}<form class="reply" id="rf" novalidate><label><span>${t.st === "closed" ? "Write again to reopen it" : "Reply"}</span><textarea id="rt" maxlength="2000"></textarea></label><button class="btn teal small">Send reply</button></form></div>`;
  }
  $("#cv").onclick = (e) => { const b = e.target.closest("button"); if (!b) return; if (b.dataset.c) { cur = +b.dataset.c; talks(); $(`[data-c="${cur}"]`).focus(); } if (b.id === "first") $("#msg").focus(); if (b.id === "solve") { const t = T[cur], was = t.st; t.st = "closed"; talks(); kit.toast("Marked solved.", () => { t.st = was; talks(); }); } };
  $("#cv").addEventListener("submit", (e) => { e.preventDefault(); const v = $("#rt").value.trim(); if (!v) return Desk.say($("#rt"), "Write a reply first."); const t = T[cur]; t.m.push(["us", "Sam", "Today, 7:02 PM", v]); t.st = "open"; t.d = "Today"; talks(); kit.toast("Reply sent."); });
  function send() {
    const v = sending; $("#tell").innerHTML = "";
    if (fail) { $("#tell").innerHTML = `<div class="tell bad" style="margin-top:14px"><span>Your message did not send. It is still written below.</span><button class="btn fill small" id="again">Try again</button></div>`; $("#again").onclick = () => { fail = false; send(); }; return; }
    T.unshift({ s: v.urgent ? `Urgent: ${v.topic.toLowerCase()} not working` : `Question about ${v.topic === "Something else" ? "something else" : v.topic.toLowerCase().replace("riley", "Riley")}`, st: "open", d: "Today", m: [["us", "Sam", "Today, 7:02 PM", v.text]] }); cur = 0; talks(); $("#f").reset(); $("#past").scrollIntoView({ block: "center" }); kit.toast(v.urgent ? "Sent, at the front of the line." : "Sent. The answer will show up here.");
  }
  $("#f").onsubmit = (e) => { e.preventDefault(); const text = $("#msg").value.trim(); if (!Desk.say($("#msg"), text.length < 10 ? "Write a sentence or two so we can help." : "")) return $("#msg").focus(); sending = { text, topic: $("#topic").value, urgent: $("#urg").checked }; send(); };
  $("#msg").oninput = () => Desk.say($("#msg"), "");
  Desk.states([["normal", "Normal"], ["trouble", "A line with a problem"], ["empty", "No messages yet"], ["error", "Could not send"]], (v) => {
    T = v === "empty" ? [] : C(); cur = 0; fail = v === "error"; $("#ln").value = v === "trouble" ? 2 : 0; $("#f").reset(); $("#tell").innerHTML = ""; answers(); talks(); check();
    if (fail) { $("#msg").value = "Two customers told us the main line rang out this morning. Can you see why?"; sending = { text: $("#msg").value, topic: "Calls", urgent: false }; send(); }
  });
})();
