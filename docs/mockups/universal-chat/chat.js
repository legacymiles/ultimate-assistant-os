// One chat, one markup. Only LANES differs per app; only CSS differs per look.
const I = (d) => `<svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const ic = { mic: I('<rect x="7.2" y="2.5" width="5.6" height="9.5" rx="2.8"/><path d="M4.5 9.5a5.5 5.5 0 0 0 11 0M10 15v2.5"/>'), stop: I('<rect x="5.5" y="5.5" width="9" height="9" rx="1.5" fill="currentColor"/>'), up: I('<path d="M10 16V4.5M5 9.2l5-5 5 5"/>'), down: I('<path d="m5.5 8 4.5 4.5L14.5 8"/>'), pic: I('<rect x="2.5" y="4" width="15" height="12" rx="2.5"/><circle cx="7" cy="8.3" r="1.3"/><path d="m3.5 14 4-3.6 3 2.6 2.5-2.4 4 3.6"/>'), link: I('<path d="M8.5 11.5a3 3 0 0 0 4.3 0l2.7-2.7a3 3 0 0 0-4.3-4.3l-1 1M11.5 8.500a3 3 0 0 0-4.300 0l-2.700 2.700a3 3 0 0 0 4.300 4.300l1-1"/>'), play: I('<path d="M6.500 4v12l9.500-6z" fill="currentColor"/>') };
const LANES = {
  sourcing: { app: "Vendor Sourcing", knows: "Knows your suppliers", hi: "Send me what you found.", sub: "A photo, a link, or just say it. I save it, look for better, and tell you what it really costs.", tries: ["Find me a 400gsm hoodie under $10", "Save this supplier: paste a link", "Who is cheapest with shipping?"], ph: "Say it, or paste a link", pic: "hoodie",
    you: "save this one and find me two cheaper in the same weight", link: "alibaba.com/boxy-hoodie-400gsm",
    steps: [["Read your photo and the link", "Boxy hoodie, 400gsm, $8.40"], ["Searched the web", null, ["alibaba.com", "made-in-china.com", "1688.com"]], ["Added shipping and duty to each", ""], ["Saved 3 suppliers", ""]],
    did: "Searched 3 sites, saved 3 suppliers", say: "All three are saved. Keqiao Knit is the cheapest once shipping is in: $2.10 less a piece than the one you sent.",
    res: () => list("3 suppliers saved", [["hoodie", "Keqiao Knit", "400gsm, minimum 100", "$9.10", 1], ["sweat", "Dongguan Fleece", "420gsm, minimum 50", "$9.85"], ["hoodie", "The one you sent", "400gsm, minimum 50", "$11.20"]]), ask: "Want me to write to Keqiao for a sample?", yes: "Write it",
    hear: "add the tee from this morning, four fifty, minimum two hundred" },
  video: { app: "Music Video Studio", knows: "Knows your clips", hi: "What are we filming?", sub: "Drop a photo or a song and say the shot. I plan it, make it, and check it before you see it.", tries: ["Turn this photo into a 10 second clip", "Find what's trending for streetwear", "Make the last one slower"], ph: "Describe the shot", pic: "hoodie",
    you: "10 second clip of this hoodie on a guy, slow push in, for TikTok",
    steps: [["Read your photo", "White boxy hoodie, kept exactly"], ["Looked up what's working", null, ["tiktok.com", "youtube.com"]], ["Made the clip on your PC", "Free, on your own card"], ["Watched it back", "Hoodie matches your photo"]],
    did: "Looked it up, made it, watched it back", say: "Here it is. 10 seconds, upright for TikTok, and it's in your Library.",
    res: () => shot("worn", "Hoodie, slow push in", "Play"), ask: "Put it on Friday's calendar?", yes: "Add to Friday", hear: "same clip but at sunset, and make him turn around" },
  websites: { app: "Website Studio", knows: "Knows your sites", hi: "Which site are we changing?", sub: "Say it the way you'd say it out loud. I show you the page before anything goes live.", tries: ["Add a wholesale page to Northside Prints", "Make the header bigger", "Build a booking site for a barber"], ph: "Describe the change", pic: "worn",
    you: "add a wholesale page to Northside Prints with this photo at the top",
    steps: [["Opened Northside Prints", "Read its colors and fonts"], ["Checked other wholesale pages", null, ["3 sites read"]], ["Built the page", ""], ["Pressed every button", "Phone and laptop, all working"]],
    did: "Built it and pressed every button", say: "The page is ready to look at. Nothing is live yet.",
    res: () => shot("worn", "northsideprints.com/wholesale", "Open the page"), ask: "Put it live?", yes: "Put it live", hear: "move the prices up and make the phone number bigger" },
  forms: { app: "Forms", knows: "Knows your details", hi: "What should I fill in?", sub: "Tell me a detail and I put it in the right place, or drop a photo of a form and I fill it.", tries: ["My birthday is June 2 1995", "Fill this form: drop a photo", "What's missing for Northside Prints?"], ph: "Tell me a detail", pic: null,
    you: "my birthday is June 2 1995",
    steps: [["Read it as a date of birth", ""], ["Checked your profile", "It was empty"]],
    did: "Read it and checked your profile", say: "I'll add this to your profile. Not right? Just tell me what to change.",
    res: () => `<div class="res"><div class="hd">My profile</div><div class="fact"><small>Date of birth</small><b>June 2, 1995</b></div></div>`, ask: "Keep it?", yes: "Keep it", hear: "the shop's number is five five five, zero one four seven" },
};
const list = (t, rows) => `<div class="res"><div class="hd">${t}<button class="btn" data-undo>Undo</button></div>${rows.map(([p, n, s, c, best]) => `<div class="row${best ? " best" : ""}"><img src="${IMG[p]}" alt=""><span><b>${n}</b><small>${s}</small></span><strong>${c}<small>landed</small></strong></div>`).join("")}</div>`;
const shot = (p, t, b) => `<div class="res"><div class="shot"><img src="${IMG[p]}" alt="${t}"><button class="btn" data-play>${ic.play}<span>${b}</span></button></div><div class="hd" style="padding:14px 18px">${t}</div></div>`;
const HOSTS = {
  sourcing: (d) => `<h1>Vendor Sourcing</h1><p>Best value first</p>${[...(d ? [["hoodie", "Keqiao Knit", "400gsm boxy hoodie", "$9.10", 1], ["sweat", "Dongguan Fleece", "420gsm hoodie", "$9.85", 1]] : []), ["tee", "Hangzhou Luoqi", "240gsm heavy tee", "$4.95"], ["sweat", "Guangzhou Terry", "380gsm crewneck", "$10.40"], ["hoodie", "Ningbo Cotton", "450gsm hoodie", "$12.75"]].map(([p, a, b, c, f]) => `<div class="line${f ? " fresh" : ""}"><img src="${IMG[p]}" alt=""><b>${a}</b><span>${b}</span><span>${c} landed</span></div>`).join("")}`,
  video: () => `<h1>Music Video Studio</h1><p>Your last three scenes</p><div class="strip"><img src="${IMG.clip}" alt=""><img src="${IMG.worn}" alt=""><img src="${IMG.sweat}" alt=""></div>`,
  websites: () => `<h1>Website Studio</h1><p>Northside Prints</p><div class="site"><b>Northside Prints</b><img src="${IMG.tee}" alt=""></div>`,
  forms: (d) => `<h1>My profile</h1><p>Details Jarvis can fill in for you</p>${[["Name", "Added"], ["Date of birth", d ? "June 2, 1995" : "Missing"], ["Phone", "Added"], ["Business", "Northside Prints"]].map(([a, b]) => `<div class="field"><span>${a}</span><b>${b}</b></div>`).join("")}`,
};
const MODELS = [["Auto", "Picks for you. Free models first."], ["Claude, my plan", "Best at building. Runs on your PC."], ["Gemini 3.8 Flash", "Sees pictures, hears sound, watches video."], ["DeepSeek 4.1 Flash", "Very cheap and quick."], ["My graphics card", "Free and private. PC must be on."]];
const q = new URLSearchParams(location.search), B = document.body;
const S = { look: q.get("look") || B.dataset.look, app: q.get("app") || "sourcing", show: q.get("show") || "done", view: q.get("view") || "laptop", model: "Auto", pic: null, open: true, menu: false, said: null, text: "" };
const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
let timers = []; const later = (f, ms) => timers.push(setTimeout(f, ms));
const group = (k, name, opts, cls = "") => `<div class="${cls}"><span>${name}</span>${opts.map(([v, t]) => `<button data-set="${k}:${v}" aria-pressed="${String(S[k]) === v}">${t}</button>`).join("")}</div>`;
const me = (t, pic, link) => `<div class="me">${pic ? `<img src="${pic}" alt="Your photo">` : ""}<div><p>${esc(t)}</p>${link ? `<span class="lk">${ic.link}${link}</span>` : ""}</div></div>`;
const steps = (L, n) => `<ul class="steps" data-component="@magicui/animated-list">${L.steps.slice(0, n === undefined ? 9 : n + 1).map(([a, b, sites], i) => `<li class="${i === n ? "on" : ""}"><span><b>${a}</b>${b && i !== n ? `<small>${b}</small>` : ""}${sites && i !== n ? `<span class="sites">${sites.map((s) => `<span>${s}</span>`).join("")}</span>` : ""}</span></li>`).join("")}</ul>`;
let at = 0;
function log(L) {
  if (S.said) return me(S.said.t, S.said.pic) + `<p class="ans">This is a mockup, so I can't do that one yet. In the real chat I'd start on it right here.</p><div class="ask"><div><button class="btn" data-set="show:working">Watch an example</button></div></div>`;
  if (S.show === "new" || S.show === "listening") return `<div class="hi"><h3>${L.hi}</h3><p>${L.sub}</p><div class="try">${L.tries.map((t) => `<button class="btn" data-try="${t}">${t}</button>`).join("")}</div></div>`;
  const m = me(L.you, L.pic && IMG[L.pic], L.link);
  if (S.show === "working") return m + steps(L, at);
  const wide = S.look === "3" && S.view === "laptop" && innerWidth > 760;
  return m + `<details class="did"${wide ? " open" : ""}><summary class="btn">${L.did}${ic.down}</summary>${steps(L)}</details>` + (S.show === "backup" ? `<p class="note">Claude was busy, so Gemini finished this one.</p>` : "") + `<div class="right"><p class="ans">${L.say}</p>${L.res()}<div class="ask" data-ask><p>${L.ask}</p><div><button class="btn go" data-yes>${L.yes}</button><button class="btn" data-no>Not now</button></div></div></div>`;
}
function draw() {
  const L = LANES[S.app], done = ["done", "backup"].includes(S.show) && !S.said, busy = S.show === "working" && !S.said, hear = S.show === "listening" && !S.said;
  B.dataset.look = S.look; B.dataset.view = S.view;
  B.innerHTML = `<nav class="sw" aria-label="Mockup switches">${"all" in B.dataset ? group("look", "Look", [["1", "1 First Light"], ["2", "2 One Line"], ["3", "3 Night Green"]]) : ""}${group("app", "In", [["sourcing", "Sourcing"], ["video", "Video"], ["websites", "Websites"], ["forms", "Forms"]])}${group("show", "Show", [["new", "New chat"], ["working", "Working"], ["done", "Done"], ["listening", "Talking"], ["backup", "AI busy"]])}${group("view", "On", [["laptop", "Laptop"], ["phone", "Phone"]], "v")}</nav>
<main class="stage"><div class="frame"><div class="host h-${S.app}${S.open ? " withchat" : ""}">${HOSTS[S.app](done)}</div>
${S.open ? `<section class="jv${hear ? " listening" : ""}" aria-label="Jarvis chat"><header class="head"><div><h2>Jarvis</h2><p>${L.knows}</p></div><button class="btn" data-set="show:new">New chat</button><button class="btn" data-hide>Hide</button></header>
<div class="log${done ? " two" : ""}" tabindex="0" aria-label="Conversation"><div>${log(L)}</div></div>
<div class="box" data-component="kokonut/ai-prompt"><div class="top"><button class="slot${S.pic ? " full" : ""}" data-slot aria-label="${S.pic ? "Remove this photo" : "Add a photo or video"}">${S.pic ? `<img src="${S.pic}" alt=""><i>Remove</i>` : `${ic.pic}Photo`}</button><input type="file" accept="image/*" hidden><textarea aria-label="Message Jarvis" placeholder="${L.ph}">${esc(S.text)}</textarea><div class="wave" aria-live="polite"><div>${Array.from({ length: 26 }, (_, i) => `<i style="animation-delay:-${(i * 37) % 50}0ms;animation-duration:${420 + ((i * 71) % 300)}ms"></i>`).join("")}</div><span data-hear></span></div></div>
<div class="bar"><button class="btn talk" data-talk aria-pressed="${hear}">${hear ? ic.stop : ic.mic}<span>${hear ? "Stop" : "Talk"}</span></button><button class="btn router" data-menu aria-haspopup="menu" aria-expanded="${S.menu}"><span class="lab">${S.model}</span>${ic.down}</button><button class="btn go" data-send>${busy ? `Stop ${ic.stop}` : `Send ${ic.up}`}</button></div>
${S.menu ? `<div class="menu" role="menu">${MODELS.map(([a, b]) => `<button role="menuitemradio" aria-checked="${S.model === a}" data-model="${a}"><b>${a}</b><small>${b}</small></button>`).join("")}<p>If one can't answer, the next one does. You never lose your message.</p></div>` : ""}</div></section>` : `<button class="btn go open" data-open>Ask Jarvis</button>`}</div></main>`;
  B.classList.add("still"); const lg = B.querySelector(".log"); if (lg && busy) lg.scrollTop = 9e9;
  if (hear) { const words = L.hear.split(" "), el = B.querySelector("[data-hear]"); words.forEach((_, i) => later(() => (el.textContent = words.slice(0, i + 1).join(" ")), 250 * i + 300)); }
}
function set(k, v) { S[k] = v; if (k !== "show") B.classList.remove("still"); if (k !== "model" && k !== "view" && k !== "look") S.said = null; S.menu = false; S.open = true; go(); }
function go() { timers.forEach(clearTimeout); timers = []; at = 0; draw(); if (S.show === "working" && !S.said) { const n = LANES[S.app].steps.length; for (let i = 1; i < n; i++) later(() => { at = i; draw(); }, 1300 * i); later(() => set("show", "done"), 1300 * n); } }
const keep = () => { const t = B.querySelector(".box textarea"); if (t) S.text = t.value; };
const photo = (f) => { if (!f || !f.type.startsWith("image/")) return; const r = new FileReader(); r.onload = () => { keep(); S.pic = r.result; draw(); }; r.readAsDataURL(f); };
B.addEventListener("click", (e) => {
  const t = e.target.closest("button"); if (!t) { if (S.menu && !e.target.closest(".menu")) { keep(); S.menu = false; draw(); } return; }
  keep(); const d = t.dataset;
  if (d.set) return set(...d.set.split(":"));
  if ("hide" in d) { S.open = false; return draw(); } if ("open" in d) { S.open = true; B.classList.remove("still"); return draw(); }
  if ("slot" in d) { if (S.pic) { S.pic = null; return draw(); } return B.querySelector("input[type=file]").click(); }
  if ("menu" in d) { S.menu = !S.menu; return draw(); } if (d.model) { S.model = d.model; S.menu = false; return draw(); }
  if ("talk" in d) { if (S.show === "listening") { S.text = B.querySelector("[data-hear]").textContent; return set("show", "new"); } return set("show", "listening"); }
  if (d.try) { S.text = d.try; draw(); return B.querySelector("textarea").focus(); }
  if ("send" in d) return send();
  if ("play" in d) return t.parentElement.classList.toggle("play");
  if ("undo" in d) { t.textContent = t.textContent === "Undo" ? "Removed. Bring back" : "Undo"; return; }
  if ("yes" in d) return (B.querySelector("[data-ask]").innerHTML = `<p>On it. I'll tell you here when it's done.</p>`);
  if ("no" in d) return (B.querySelector("[data-ask]").innerHTML = `<p>No problem. Say the word later.</p>`);
});
function send() { if (S.show === "working" && !S.said) return set("show", "new"); if (S.show === "listening") S.text = B.querySelector("[data-hear]").textContent; if (!S.text.trim() && !S.pic) return B.querySelector("textarea").focus(); S.said = { t: S.text.trim() || "What is this?", pic: S.pic }; S.text = ""; S.pic = null; S.show = "new"; go(); }
B.addEventListener("keydown", (e) => { if (e.target.matches("textarea") && e.key === "Enter" && !e.shiftKey) { e.preventDefault(); keep(); send(); } if (e.key === "Escape" && S.menu) { keep(); S.menu = false; draw(); } });
B.addEventListener("input", (e) => { if (e.target.matches("textarea")) { e.target.style.height = "auto"; e.target.style.height = e.target.scrollHeight + "px"; } });
B.addEventListener("change", (e) => e.target.matches("input[type=file]") && photo(e.target.files[0]));
B.addEventListener("dragover", (e) => { e.preventDefault(); B.querySelector(".box")?.classList.add("over"); });
B.addEventListener("drop", (e) => { e.preventDefault(); B.querySelector(".box")?.classList.remove("over"); photo(e.dataTransfer.files[0]); });
B.addEventListener("paste", (e) => photo(e.clipboardData.files[0]));
go();
