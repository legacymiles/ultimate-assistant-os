// Page board for the picked "Polished" chat: every state the owner walks through, from bench.html's own CSS.
import { readFileSync, writeFileSync } from "node:fs";
const src = readFileSync(new URL("../jarvis-chat-3/screens/bench.html", import.meta.url), "utf8");
const css = src.match(/<style>([\s\S]*?)<\/style>/)[1];
const comp = src.match(/<form class="comp"[\s\S]*?<\/form>/)[0];
const top = src.match(/<div class="top">[\s\S]*?<\/div>/)[0];
const mocks = src.match(/<div class="mocks"[\s\S]*?<\/button><\/div>/)[0];
const drawer = src.match(/<aside class="drawer"[\s\S]*?<\/aside>/)[0];
const big = `<div class="big" style="display:grid"><span class="pg pg1"><img src="../img/bns.png" alt=""><b>Baby No Scroll</b><small>Who is playing?</small><i class="ages"><u>0–1</u><u>1–3</u><u>3–6</u></i><em>Start game</em></span></div>`;
const extra = `
.solo{display:block}.solo .talkside{height:100%;max-width:900px;margin:0 auto}.solo .scroll{display:flex;flex-direction:column;justify-content:center}
.hello{font-size:clamp(34px,5vw,58px);line-height:1.02;letter-spacing:-.035em;font-weight:700}.sub{font-size:19px;color:var(--mut);margin:14px 0 26px;max-width:32em}
.try{display:flex;flex-direction:column;align-items:flex-start;gap:8px}.try .b{white-space:normal;text-align:left;padding:10px 16px}
.now li{display:flex;gap:12px;align-items:baseline;font-size:17px}.now li::before{content:"";flex:0 0 11px;height:11px;border-radius:9px;background:var(--go)}.now .on{color:var(--ink);font-weight:700}.now .on::before{background:none;box-shadow:inset 0 0 0 3px var(--go);animation:beat 1.2s infinite alternate}.now .next::before{background:#0e303326}@keyframes beat{to{transform:scale(1.35)}}
.yes{background:var(--sheet);border-radius:22px;padding:20px;box-shadow:var(--sh);margin-top:18px}.yes h3{font-size:21px;line-height:1.25}.yes p{color:var(--mut);margin:6px 0 0}.yes code{display:block;font:500 15px/1.5 ui-monospace,monospace;background:var(--soft);padding:12px;border-radius:12px;margin-top:12px;overflow-wrap:anywhere}
.bad{border-left:0;background:#ffe9dc}.stat{display:flex;gap:10px;margin-left:auto}.on3{box-shadow:0 0 0 3px var(--go)}
@media(max-width:700px){.hello{font-size:36px}.sub{font-size:17px;margin:10px 0 18px}.now li{font-size:15px}.yes{padding:16px;border-radius:18px}.yes h3{font-size:18px}.bench.slim .stage{padding:8px 16px 14px}.bench.slim .big .pg{height:210px;font-size:7.5px}}`;
const bench = (state, body, cls = "") => `<section class="bench ${cls}" aria-label="Bench"><div class="bh"><h2>Baby No Scroll</h2><p>${state}</p></div><div class="bar"${state === "Building" ? ' style="visibility:visible"' : ""}><i${state === "Building" ? ' style="transform:translateX(-45%)"' : ""}></i></div><div class="stage">${body}</div></section>`;
const talk = (body, c = comp) => `<section class="talkside">${top}<div class="scroll">${body}</div>${c}</section>`;
const me = (t) => `<p class="me">${t}</p>`;
const ask = me("edit my baby no scroll app. make the start button huge so its easier to find");
const steps = (...rows) => `<ol class="steps now">${rows.map(([t, c]) => `<li class="${c ?? ""}">${t}</li>`).join("")}</ol>`;
const screens = {
  start: ["Start: a new chat", "solo", talk(`<h1 class="hello">What are we building?</h1><p class="sub">Say it the way you’d say it out loud. I know your apps, so just use the name.</p><div class="try"><button class="b">Make the Baby No Scroll start button huge</button><button class="b">Build a booking site for a barber</button><button class="b">What’s on my calendar this week?</button></div>`)],
  pick: ["Pick: three versions on the bench", "", talk(ask + steps(["Opened Baby No Scroll and read its notes"], ["Made three versions of the page"]) + `<p class="ans">Three versions are on the bench. Tap the one you want and I’ll build it.</p>`) + bench("Pick one", mocks)],
  building: ["Building: you watch the page and the work", "", talk(ask + steps(["Opened the app and its notes"], ["You picked “Button fills the bottom”"], ["Changing the start screen", "on"], ["Press it on phone and laptop", "next"], ["Show you the page", "next"]) + `<p class="ans">Building it now. Keep talking to me while it runs.</p><div class="acts"><button class="b">Stop</button><button class="b">Show every step</button></div>`) + bench("Building", big, "slim")],
  done: ["Done: put it live or change it", "", talk(ask + `<p class="ans" style="margin-top:20px">Done. The start button is the first thing you see now. I pressed it on phone and laptop and the game opened both times.</p><div class="acts"><button class="go">Put it live</button><button class="b">Change something</button><button class="b">Open the page</button></div>`) + bench("Ready for you", big, "slim")],
  "needs-you": ["Needs you: one clear question", "", talk(ask + `<div class="yes"><h3>Put this on your live site?</h3><p>Everyone who opens Baby No Scroll gets the new start screen.</p><div class="acts"><button class="go">Yes, put it live</button><button class="b">Not yet</button></div></div>`) + bench("Waiting on you", big, "slim")],
  stuck: ["Something broke: what, and the way out", "solo", talk(ask + `<div class="yes bad"><h3>I can’t reach your PC</h3><p>Your request is saved. It starts by itself when the PC is back on.</p><div class="acts"><button class="go">Try again</button><button class="b">Do it in the cloud</button></div></div>`)],
  chats: ["Chats: everything you’ve asked", "chats", talk(ask + `<p class="ans" style="margin-top:20px">Three versions are on the bench.</p>`) + bench("Pick one", mocks) + drawer],
};
for (const [id, [title, cls, body]] of Object.entries(screens))
  writeFileSync(new URL(`./screens/${id}.html`, import.meta.url), `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Schibsted+Grotesk:wght@400;500;600;700;800&display=swap"><style>${css}${extra}</style></head><body class="${cls}" data-stage="pick">${body}</body></html>`);
writeFileSync(new URL("./screens.json", import.meta.url), JSON.stringify({ project: "Jarvis chat, Polished", screens: Object.entries(screens).map(([id, [title]]) => ({ id, file: `screens/${id}.html`, title })) }, null, 1));
