(() => {
const P = "../../../../../../../public/styleprint/", I = "../img/";
const S = [
["Hollywood Blockbuster","Movie posters","summer-blockbuster-one-sheet"],["Star Athlete Promo Poster","Sports","twelfth-round-fight-poster"],["Game-Winner Action Shot","Sports","stadium-strobe"],["The Fake Celebrity Tabloid","Funny","breaking-news-me"],["Plushie Transformation","Collectibles","storybook-3d-feature-poster"],["The Family Superteam","Family","origin-story-heroes"],["Dark Thriller","Movie posters","the-antagonist-reveal-poster"],["Giant Among Us","Surreal","giant-over-miniature-city"],["Custom Sneaker Drop","Streetwear","sole-hero-poster"],["Mugshot Millionaire","Funny","height-chart-mixtape"],["Portal Jumper","Surreal","monumental-portal-traveler"],["The Cereal Superstar","Funny","mascot-cereal-box"],["Luxury Parody","Funny","billion-dollar-tissue"],["Space Captain","Movie posters","star-voyage-family"],["Legendary Warrior","Fantasy","realm-of-ash-and-banner-poster"],["Awkward Family Studio Portrait","Family","velvet-soul-sleeve"],["Undercover Agents","Movie posters","bodyguard-for-hire-trailer"],["The Video Game Cover","Gaming","boxed-hero-game-cover"],["Underwater Kingdom","Fantasy","sunken-kingdom-fabric"],["Royal Renaissance","Portraits","palace-oil-portrait"],["Celebrity Fragrance Campaign","Luxury","unreasonable-fragrance-ad"],["Artist Spotlight","Portraits","pause-on-channel-nine"],["Gravity Doesn't Exist","Surreal","impossible-sleeve-universe"],["Apocalypse Rising","Cinematic","after-the-fall-survivor-poster"],["Fake Billionaire","Funny","impossible-flex"],["The Ultimate Food Commercial","Advertising","drive-thru-royalty"],["Zero to Hero Transformation","Movie posters","before-after-reveal"],["Punk Propaganda","Distressed","landslide-campaign-poster"],["Outlaw Heritage","Vintage","dead-or-alive-wanted-sheet"],["The Neon Identity","Cinematic","rain-city-crime-series-poster"],["Corporate Villain","Funny","money-room-set"],["The Luxury Magazine Spread","Luxury","newsstand-takeover-cover"],["Intergalactic Empire","Fantasy","twin-suns-saga-key-art"],["Playable Character Select","Gaming","reunion-special-promo-blast"],["The Museum Collection","Collectibles","living-statue-marble"],["Internet Legend","Funny","die-cut-reaction-stickers"],["The Family Disaster Movie","Family","snowglobe-feature-poster"],["Luxury Watch Society","Luxury","light-catch-jewel-campaign"],["Underground Grunge","Distressed","sticker-bomb-demo-tape"],["The Alternate Universe","Surreal","split-identity-sleeve"],["The Personal Time Capsule","Vintage","tape-twelve-living-room"],["Comic Pop","Comic book","origin-night-hero-poster"],
].map(([n, c, p]) => ({ n, c, p: P + p + "-1.webp" }));
const by = (n) => S.find((s) => s.n === n);
let fav = new Set(["Hollywood Blockbuster", "Star Athlete Promo Poster", "Giant Among Us", "The Cereal Superstar", "Space Captain", "Awkward Family Studio Portrait"]);
let used = ["Comic Pop", "Hollywood Blockbuster", "Mugshot Millionaire", "The Fake Celebrity Tabloid"];
const mine = ["Underground Grunge", "Artist Spotlight"];
const LOOKS = [["Movie poster", "It already looks like one", "Hollywood Blockbuster"], ["Comic book", "Bold ink lines and big colour", "Comic Pop"], ["Retro screen print", "A few flat inks, worn in", "Punk Propaganda"], ["Dark thriller", "One hard light, deep shadow", "Dark Thriller"]];
const WORDS = [["No text", "Just the picture", "none"], ["THE LAST SHIFT", "Coming soon", "shift"], ["HELL OF A MONDAY", "Rated tired", "monday"], ["STILL STANDING", "No sequel needed", "standing"]];
const q = new URLSearchParams(location.search), at = window.AT || {};
let d = +(at.d || q.get("d") || 1), start = at.s || q.get("s") || "ask", timers = [];
let st;
const esc = (t) => t.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const $ = (s) => document.querySelector(s);
const later = (f, ms) => timers.push(setTimeout(f, ms));
const root = document.createElement("div"); document.body.append(root);
const TEE = "../../../../../../../public/dtf/garments/tee-front.webp";
function frame() {
  timers.forEach(clearTimeout); timers = [];
  st = { style: null, words: null, step: "start", filter: "All", find: "", look: S[0], msgs: [] };
  document.body.className = "d" + d;
  root.className = ""; root.innerHTML = `<div class="top"><span class="wm">DTF<small>STUDIO</small></span><span class="pill">Explore</span><span class="pill">Designs</span><span class="pill">Orders</span><span class="pill buy">Add to bag <b>$18.00</b></span></div>
<div class="stage"><img id="tee" alt="The shirt" src="${I}tee-blank.webp"><div class="press" hidden><i></i>Making your shirt</div></div>
<div class="dock"><div class="rail"><span>Shirt</span><span>Upload</span><span>Text</span><span class="on">AI</span><span>Layers</span><span>Check</span></div>
<div class="chat"><div class="hd"><h1>AI artist</h1></div><div class="log" aria-live="polite"></div>
<form class="cc"><div class="r1"><button type="button" class="slot">Photo</button><textarea aria-label="Message"></textarea></div><div class="r2"><button type="button">Talk</button><button type="button" class="rt">Jarvis router</button><button type="button" class="st"></button><button class="send">Send</button></div></form></div></div>`;
  $(".cc").onsubmit = (e) => { e.preventDefault(); say($(".cc textarea").value.trim()); };
  $(".cc textarea").onkeydown = (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); say(e.target.value.trim()); } };
  $(".st").onclick = pop; box();
}
function box() {
  const b = $(".st"); b.classList.toggle("on", !!st.style);
  b.innerHTML = st.style ? `<img alt="" src="${st.style.p}"><span>${esc(st.style.n)}</span>` : "Styles";
  $(".cc textarea").placeholder = st.step === "style" ? "Tap an answer, or type your own" : st.step === "words" ? "Tap one, or type your own words" : st.step === "done" ? "Change anything: “bigger title”" : "What goes on the shirt?";
}
function add(html, cls) {
  const l = $(".log"); l.querySelectorAll(".last").forEach((x) => x.classList.remove("last"));
  const e = document.createElement("div"); e.className = cls + " last"; e.innerHTML = html; l.append(e); l.scrollTop = 1e6; return e;
}
const me = (t, pic) => add(`${pic ? `<img alt="Your photo" src="${pic}">` : ""}<p>${esc(t)}</p>`, "me");
function ask(kind, title, list) {
  st.step = kind; box(); root.classList.toggle("has-words", kind === "words");
  const e = add(`<p class="q">${kind === "style" ? '<span class="idea">My idea: keep the whole scene, make it a film poster, fade it into a black tee.</span>' : ""}${title}</p><div class="ch">${list.map((c, i) => `<button class="c ${kind === "words" ? "txt" : ""}" data-i="${i}"><span class="n">${i + 1}</span>${kind === "style" ? `<img alt="" src="${by(c[2]).p}">` : ""}<span><b>${c[0]}</b><small>${c[1]}</small></span></button>`).join("")}</div>`, "ask " + kind);
  e.querySelectorAll(".c").forEach((b) => (b.onclick = () => pick(kind, +b.dataset.i)));
  $(".log").scrollTop = 1e6;
}
function pick(kind, i, own) {
  if (st.step !== kind) return;
  const e = [...document.querySelectorAll(".ask." + kind)].pop();
  if (e) { e.classList.add("done"); const b = e.querySelectorAll(".c")[i]; if (b && !own) b.classList.add("on"); else if (own) { e.querySelector(".ch").innerHTML = `<button class="c on"><span><b>${esc(own)}</b></span></button>`; } }
  if (kind === "style") { if (!own) st.style = by(LOOKS[i][2]); later(words, at.fast ? 0 : 420); st.step = "wait"; box(); }
  else { st.words = own ? "shift" : WORDS[i][2]; st.said = own || WORDS[i][0]; draw(); }
}
const words = () => ask("words", "What should it say?", WORDS);
function draw() {
  st.step = "draw"; box(); add("<i></i><i></i><i></i> Drawing it now", "dots"); $(".press").hidden = false;
  later(result, at.fast ? 0 : 1700);
}
function result() {
  $(".press").hidden = true; root.classList.add("has", "big"); const t = $("#tee"); t.classList.add("out");
  const n = new Image(); n.src = I + `tee-${st.words}.webp`; n.alt = "Your design on a black shirt"; n.id = "tee"; n.className = "out"; t.removeAttribute("id"); t.after(n);
  n.decode().catch(() => {}).then(() => { n.classList.remove("out"); setTimeout(() => t.remove(), 600); });
  st.step = "done"; box();
  document.querySelectorAll(".dots").forEach((x) => x.remove());
  const e = add(`<p class="ai">Done. The whole scene stays and melts into the black shirt, no box around it.</p><div class="acts"><button class="b go">Keep this one</button><button class="b" data-a="again">Try another</button><button class="b" data-a="style">Change style</button></div>`, "res");
  e.querySelector("[data-a=again]").onclick = () => { me("Try another"); draw(); }; e.querySelector("[data-a=style]").onclick = pop;
}
function say(t) {
  const x = $(".cc textarea"); if (!t && st.step === "start") return go(); if (!t) return; x.value = "";
  const n = t.toLowerCase(), list = st.step === "style" ? LOOKS : st.step === "words" ? WORDS : null;
  me(t);
  if (list) { let i = /^[1-4]$/.test(n) ? +n - 1 : list.findIndex((c) => n.includes(c[0].toLowerCase())); if (st.step === "words" && /^(no|none|nothing|no words)$/.test(n)) i = 0; return pick(st.step, i, i < 0 ? t : 0); }
  if (st.step === "done") return draw(); go(true);
}
function go(said) {
  if (!said) me("turn this into a super cool t shirt design", S[0].p);
  st.step = "wait"; const dd = add("<i></i><i></i><i></i> Looking at your photo", "dots");
  later(() => { dd.remove(); add("<b>My idea:</b> keep your photo as the whole scene, make it a film poster, and let the fire and smoke fade into a black tee.", "ai"); 
    later(() => (st.style ? words() : ask("style", "Which style?", LOOKS)), at.fast ? 0 : 500); }, at.fast ? 0 : 900);
}
function apply(s) {
  st.style = s; used = [s.n, ...used.filter((x) => x !== s.n)]; $(".veil")?.remove(); box();
  if (st.step === "style") { const e = [...document.querySelectorAll(".ask.style")].pop(); e.classList.add("done"); e.querySelector(".ch").innerHTML = `<button class="c on"><img alt="" src="${s.p}"><span><b>${esc(s.n)}</b><small>From Styles</small></span></button>`; st.step = "wait"; later(words, 420); }
  else if (st.step === "done") { me("Use " + s.n); draw(); }
}
const FIL = ["All", "Favourites", "Last used", "Mine", "Movie posters", "Sports", "Funny", "Family", "Collectibles", "Surreal", "Fantasy", "Luxury", "Gaming", "Portraits", "Streetwear"];
const NUM = { All: 126, "Movie posters": 8, Sports: 7, Funny: 14, Family: 5, Collectibles: 10, Surreal: 10, Fantasy: 10, Luxury: 10, Gaming: 4, Portraits: 6, Streetwear: 7 };
function shown() {
  let l = S; const f = st.filter;
  if (f === "Favourites") l = S.filter((s) => fav.has(s.n)); else if (f === "Last used") l = used.map(by); else if (f === "Mine") l = mine.map(by); else if (f !== "All") l = S.filter((s) => s.c === f);
  const k = st.find.toLowerCase(); return k ? l.filter((s) => (s.n + s.c).toLowerCase().includes(k)) : l;
}
function pop() {
  if ($(".veil")) return; const v = document.createElement("div"); v.className = "veil";
  v.innerHTML = `<div class="pop" role="dialog" aria-label="Styles"><div class="ph"><h2>Styles</h2><input placeholder="Search styles" aria-label="Search styles"><button class="x">Close</button></div>${d === 2 ? '<div class="bd">' : ""}<div class="fl"></div><div class="gr"></div>${d === 2 ? '<div class="pv"></div></div>' : ""}</div>`;
  root.append(v); v.onclick = (e) => e.target === v && v.remove(); v.querySelector(".x").onclick = () => v.remove();
  v.querySelector("input").oninput = (e) => { st.find = e.target.value; grid(); }; st.look = st.style || S[0]; grid();
}
function grid() {
  const c = (f) => (f === "Favourites" ? fav.size : f === "Last used" ? used.length : f === "Mine" ? mine.length : NUM[f]);
  $(".fl").innerHTML = FIL.map((f) => `<button class="f ${f === st.filter ? "on" : ""}">${f}${d === 2 ? `<i style="font-style:normal;opacity:.75">${c(f)}</i>` : ""}</button>`).join("");
  $(".fl").querySelectorAll(".f").forEach((b, i) => (b.onclick = () => { st.filter = FIL[i]; grid(); }));
  const l = shown(), cur = d === 2 ? st.look : st.style;
  $(".gr").innerHTML = l.length ? l.map((s) => `<div class="s ${cur === s ? "on" : ""}"><button class="im" aria-label="${d === 2 ? "Look at" : "Use"} ${esc(s.n)}"><img loading="lazy" alt="" src="${s.p}"></button><button class="fav" aria-label="Favourite ${esc(s.n)}" aria-pressed="${fav.has(s.n)}"><svg viewBox="0 0 24 24"><path d="M12 20.5S3.5 15.6 3.5 9.4A4.6 4.6 0 0 1 12 7a4.6 4.6 0 0 1 8.5 2.4c0 6.2-8.5 11.1-8.5 11.1Z"/></svg></button><b>${esc(s.n)}</b><small>${s.c}</small></div>`).join("") : '<p class="empty">Nothing here yet. Tap a heart to keep a style.</p>';
  $(".gr").querySelectorAll(".s").forEach((e, i) => { e.querySelector(".im").onclick = () => { if (d === 2) { st.look = l[i]; const y = $(".gr").scrollTop; grid(); $(".gr").scrollTop = y; } else apply(l[i]); }; e.querySelector(".fav").onclick = () => { fav.has(l[i].n) ? fav.delete(l[i].n) : fav.add(l[i].n); const y = $(".gr").scrollTop; grid(); $(".gr").scrollTop = y; }; });
  const pv = $(".pv"); if (pv) { pv.innerHTML = `<img alt="" src="${st.look.p}"><h3>${esc(st.look.n)}</h3><p>${st.look.c}</p><button class="b go">Use this style</button>`; pv.querySelector(".go").onclick = () => apply(st.look); }
}
window.MOCK = (dir, s) => { d = dir; frame(); if (s === "styles") { go(); later(pop, 1500); if (at.fast) { timers.forEach(clearTimeout); $(".log").innerHTML = ""; me("turn this into a super cool t shirt design", S[0].p); add("<b>My idea:</b> keep your photo as the whole scene.", "ai"); ask("style", "Which style?", LOOKS); pop(); } }
  else if (s === "words") { me("turn this into a super cool t shirt design", S[0].p); ask("style", "Which style?", LOOKS); pick("style", 0); }
  else if (s === "result") { at.fast = 1; me("turn this into a super cool t shirt design", S[0].p); ask("style", "Which style?", LOOKS); st.step = "style"; pick("style", 0); later(() => pick("words", 1), 30); }
  else go(); };
window.MOCK(d, start);
})();
