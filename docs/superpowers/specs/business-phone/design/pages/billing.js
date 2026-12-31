"use strict";
(() => {
  /* Billing period December 14 to January 14. Today is day 17 of 31, 15 days are left. */
  const DAY = 17, DAYS = 31, LEFT = 15, money = (n) => `$${n.toFixed(2)}`, num = (n) => Math.round(n).toLocaleString("en-US");
  const PLANS = { starter: { n: "Starter Line", p: 19, numbers: 1, min: 500, txt: 250, ai: 0, d: "1 number, 500 call minutes, 250 texts, voicemail, forwarding" }, business: { n: "Business", p: 39, numbers: 3, min: 2000, txt: 1000, ai: 0, d: "3 numbers, 2,000 call minutes, 1,000 texts, business hours, missed-call text-back, shared inbox" }, ai: { n: "AI Receptionist", p: 99, numbers: 3, min: 2000, txt: 1000, ai: 300, d: "Everything in Business, 300 AI minutes, call summaries, lead capture, appointment requests" } };
  const USED = { min: 1140, txt: 412, ai: 162, numbers: 3 };
  let plan = "ai", over = "stop", ends = false, failed = false, view = "normal";
  const P = () => PLANS[plan], pace = (n) => Math.round(n / DAY * DAYS);
  const rows = () => {
    const p = P(), a = [["Call minutes", "min", .03, "minutes"], ["Texts", "txt", .03, "texts"]]; if (p.ai) a.push(["AI minutes", "ai", .25, "minutes"]);
    return a.map(([n, k, rate, w]) => { const used = view === "first" ? 0 : USED[k], cap = p[k], end = k === "ai" && over === "stop" ? Math.min(cap, pace(used)) : pace(used), x = Math.max(0, end - cap); return { n, k, w, used, cap, end, x, cost: x * rate, rate }; });
  };
  const extraNums = () => Math.max(0, USED.numbers - P().numbers);

  function lineOf(cv, r, seed) {
    const w = cv.clientWidth, H = cv.clientHeight, d = Math.min(devicePixelRatio || 1, 2); if (!w) return; cv.width = w * d; cv.height = H * d;
    const g = cv.getContext("2d"), top = Math.max(r.cap, r.end) * 1.02, u1 = r.used / top, u2 = r.end / top, uc = r.cap / top, y0 = H / 2; g.scale(d, d); g.lineCap = g.lineJoin = "round"; let col = "";
    for (let x = 3; x <= w - 3; x += 1.5) {
      const u = x / w, past = u > uc, on = u <= u1, soon = !on && u <= u2, amp = on ? H * .4 * Math.min(1, x / 40) * syll(x * 1.8 + seed) : soon ? H * (past ? .26 : .2 * syll(x * 1.8 + seed)) : 0, y = y0 + amp * osc(x, seed, past ? .42 : .2), c = u > uc ? on || soon ? CORAL : "#15180e30" : on ? TEAL : soon ? "#8fc3b8" : "#15180e40";
      if (c !== col) { if (col) { g.lineTo(x, y); g.stroke(); } g.beginPath(); g.lineWidth = on ? 3.4 : soon ? 2.6 : 2.4; g.moveTo(x, y); g.strokeStyle = col = c; } else g.lineTo(x, y);
    }
    g.stroke(); g.fillStyle = INK; const xc = Math.min(w - 2, uc * w); g.fillRect(xc - 1.5, 8, 3, H - 16); if (r.used) { g.beginPath(); g.arc(Math.max(8, u1 * w), y0, 7, 0, 7); g.fill(); }
  }
  const lines = () => $$("#use canvas").forEach((c, i) => lineOf(c, rows()[i], 31 + i * 57));
  function draw() {
    const p = P(), R = rows(), nx = extraNums(), extras = R.filter((r) => r.x), total = p.p + nx * 5 + extras.reduce((a, r) => a + r.cost, 0);
    $("#sub").textContent = ends ? `${p.n} plan, ends January 14` : `${p.n} plan, renews January 14`;
    $("#pn").textContent = p.n; $("#pp").textContent = `$${p.p}`; $("#pd").textContent = ends ? "Everything works until January 14, then it stops." : "Renews January 14 on your Visa ending 4242."; $("#cancel").textContent = ends ? "Keep my plan" : "Cancel plan";
    $("#bh").textContent = ends ? "Your last bill, January 14" : "Your next bill, January 14"; $("#bs").textContent = view === "first" ? "Nothing used yet. This is the plan price alone." : "An estimate at the pace you are going. Extras are counted on the day.";
    $("#bl").innerHTML = (ends ? "" : li(`${p.n} plan`, money(p.p))) + (nx ? li(`${nx} extra number${nx > 1 ? "s" : ""}`, money(nx * 5), "$5 a month each") : li("Extra numbers", "$0.00", "3 included, 3 in use. One more is $5 a month.")) + (extras.length ? extras.map((r) => li(`About ${num(r.x)} extra ${r.k === "ai" ? "AI minutes" : r.k === "min" ? "call minutes" : "texts"}`, money(r.cost), `$${r.rate.toFixed(2)} each above ${num(r.cap)}`)).join("") : li("Extra minutes and texts", "$0.00", "You are inside your plan.")) + `<p class="sum2"><span>${view === "first" ? "Total" : "About"}</span><b class="num">${money(ends ? total - p.p : total)}</b></p>`;
    $("#left").textContent = view === "first" ? "31 days left" : `${LEFT} days left`; $("#left").style.color = "var(--ink-2)";
    $("#use").innerHTML = R.map((r) => `<div class="u"><div><b>${r.n}</b><span class="num">${num(r.used)} of ${num(r.cap)}</span></div><canvas role="img" aria-label="${r.n}: ${num(r.used)} used of ${num(r.cap)}, about ${num(r.end)} by January 14"></canvas><div>${!r.used ? "<span>Nothing used yet</span>" : r.k === "ai" && over === "stop" && pace(r.used) >= r.cap ? '<b class="over">Riley may stop early</b>' : r.x ? `<b class="over num">About ${num(r.x)} over, ${money(r.cost)}</b><span class="num">${num(r.end)} by January 14</span>` : `<b>Inside your plan</b><span class="num">About ${num(r.end)} by January 14</span>`}</div></div>`).join("") + `<div class="u nums"><div><b>Phone numbers</b><span class="num">${USED.numbers} of ${p.numbers} included in use${nx ? `, ${nx} extra at $5 a month` : ""}</span></div><a class="btn line small" href="numbers.html">Add a number, $5 a month</a></div>`;
    lines();
    $("#pl").innerHTML = Object.entries(PLANS).map(([k, x]) => `<div class="pr"><h3>${x.n}</h3><p class="p num" style="color:var(--ink)">$${x.p}<small>a month</small></p><p>${x.d}</p>${k === plan ? '<span class="st">Your plan</span>' : `<button class="btn ${x.p > p.p ? "teal" : "line"} small" data-to="${k}">${x.p > p.p ? "Upgrade" : "Move down"} to ${k === "ai" ? "AI" : x.n.split(" ")[0]}</button>`}</div>`).join("");
    $("#aiBox").hidden = !p.ai; $(`[name=over][value=${over}]`).checked = true; $("#overS").textContent = over === "stop" ? "Calls then go to your phone or voicemail. No extra charge." : "Riley keeps answering. Extra minutes are added to your next bill.";
    $("#card").textContent = "Visa ending 4242"; $("#cardS").className = failed ? "st bad" : "st"; $("#cardS").textContent = failed ? "Declined" : "Working";
    const T = $("#tell"); T.hidden = !failed && !ends;
    T.innerHTML = failed ? `<div class="tell bad"><span>Your $99.00 payment on December 14 was declined. Your numbers still work while the card is tried again.</span><button class="btn fill small" data-open="stripe">Update card</button></div>` : ends ? `<div class="tell"><span>Your plan ends on January 14. Calls, texts and Riley work until then.</span><button class="btn fill small" data-keep>Keep my plan</button></div>` : "";
    const I = view === "business" ? [["Dec 14, 2026", "Business", 39, 1], ["Nov 14, 2026", "Business", 39, 1], ["Oct 14, 2026", "Business", 39, 1]] : view === "first" ? [["Dec 14, 2026", "AI Receptionist, first month", 99, 1]] : [["Dec 14, 2026", "AI Receptionist", 99, failed ? 0 : 1], ["Nov 14, 2026", "AI Receptionist<small>46 extra call minutes</small>", 100.38, 1], ["Oct 14, 2026", "AI Receptionist", 99, 1], ["Sep 14, 2026", "Business", 39, 1]];
    $("#inv tbody").innerHTML = I.map((x, i) => `<tr><td style="white-space:nowrap">${x[0]}</td><td data-l="For">${x[1]}</td><td data-l="Status"><span class="st ${x[3] ? "" : "bad"}">${x[3] ? "Paid" : "Declined"}</span></td><td class="r" data-l="Total">${money(x[2])}</td><td class="r">${x[3] ? `<button class="btn quiet small" data-dl="${i}" aria-label="Download invoice, ${x[0]}">Download</button>` : '<button class="btn quiet small" data-open="stripe">Pay now</button>'}</td></tr>`).join("");
    draw.I = I;
  }
  const part = (a, b) => Math.abs(PLANS[b].p - PLANS[a].p) * LEFT / DAYS, row = (a, b, lose) => `<li class="${lose ? "lose" : ""}"><b>${a}</b><span>${b}</span></li>`;
  function change(k) {
    const p = P(), x = PLANS[k], up = x.p > p.p, m = money(part(plan, k)); $("#ch").textContent = `${up ? "Upgrade" : "Move down"} to ${x.n}`;
    let h = "";
    if (up) h += row("Right away", k === "ai" ? "Riley, 300 AI minutes, call summaries and appointment requests. You set Riley up next." : "3 numbers, 2,000 call minutes, 1,000 texts, business hours and missed-call text-back.") + row("January 14", `$${x.p} for the next month, plus ${m} for the 15 days left in this one.`);
    else {
      if (p.ai) h += row("Right away", "Riley stops answering on all your numbers. Those calls go to your phone or voicemail. Riley’s setup is kept.", 1);
      if (k === "starter") { const ex = Math.max(0, USED.min - x.min) * .03 + Math.max(0, USED.txt - x.txt) * .03; h += row("You lose", "Business hours, missed-call text-back and the shared inbox.", 1) + row("Your numbers", "Starter includes 1. You have 3, so 2 cost $5 each a month until you release them.") + row("Already used", `1,140 minutes and 412 texts, more than Starter includes. That adds at least ${money(ex)} to this month.`); }
      h += row("January 14", `$${x.p} for the next month, less ${m} credit for the 15 days left in this one.`);
    }
    $("#cl").innerHTML = h; $("#ca").innerHTML = `<button class="btn teal" data-yes="${k}">${up ? "Upgrade" : "Move down"} now</button><button class="btn line" data-close>Keep ${p.n}</button>`; $("#chg").showModal();
  }
  document.addEventListener("click", (e) => {
    const b = e.target.closest("button"); if (!b) return; const d = b.dataset;
    if (d.to) change(d.to);
    if (d.yes) { const up = PLANS[d.yes].p > P().p; plan = d.yes; ends = false; $("#chg").close(); draw(); scrollTo({ top: 0 }); kit.toast(up ? `You are on ${P().n} now.` : `You are on ${P().n} now. The credit is on your next bill.`); }
    if (b.id === "cancel" && !ends) { $("#ch").textContent = "Cancel your plan?"; $("#cl").innerHTML = row("Until January 14", "Everything keeps working. You can change your mind any day before then.") + row("January 14", "Your 3 numbers stop taking calls and texts, and Riley stops answering.", 1) + row("Last bill", "Only extra minutes and texts from this month, if there are any."); $("#ca").innerHTML = `<button class="btn danger" data-stop>Cancel on January 14</button><button class="btn line" data-close>Keep my plan</button>`; $("#chg").showModal(); }
    else if ("keep" in d || (b.id === "cancel" && ends)) { ends = false; draw(); kit.toast("Your plan stays on. It renews January 14."); }
    if ("stop" in d) { ends = true; $("#chg").close(); draw(); scrollTo({ top: 0 }); }
    if (b.id === "go") { $("#stripe").close(); const was = failed; failed = false; draw(); kit.toast(was ? "Card saved and the payment went through." : "Stripe’s page opens here in the finished product."); }
    if (d.dl) { const x = draw.I[+d.dl], a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([`Legacy Line invoice\n${x[0]}\nBilled to: Harbor Plumbing, Dayton, OH\n\n${x[1].replace(/<small>/, ", ").replace(/<.small>/, "")}\nTotal ${money(x[2])}, paid with Visa ending 4242\n\nExample from the mockup.\n`], { type: "text/plain" })); a.download = `invoice ${x[0].replace(",", "")}.txt`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1e3); kit.toast(`Invoice for ${x[0]} downloaded.`); }
  });
  document.addEventListener("change", (e) => { if (e.target.name === "over") { over = e.target.value; draw(); $(`[name=over][value=${over}]`).focus(); kit.toast("Saved."); } });
  let w = 0; new ResizeObserver(() => { const n = $("#use").clientWidth; if (n !== w) { w = n; lines(); } }).observe($("#use"));
  Desk.states([["normal", "Normal"], ["failed", "Payment failed"], ["ends", "Cancelled"], ["business", "On Business"], ["first", "First month"]], (v) => { view = v; failed = v === "failed"; ends = v === "ends"; plan = v === "business" ? "business" : "ai"; over = "stop"; draw(); });
  if (location.hash === "#plans") $("#plans").scrollIntoView();
})();
