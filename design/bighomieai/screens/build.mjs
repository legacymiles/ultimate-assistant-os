// Builds the page board's six screens from ONE token file and the REAL app
// list, so every screen wears the picked style and nobody hand-types fifty
// app names. Run: node design/bighomieai/screens/build.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const data = JSON.parse(readFileSync(join(here, "apps.json"), "utf8"));
const { apps, chapters, lines } = data;
const N = apps.length;
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

// ── the depth field, baked in rather than built by script ──────────────────
// Same arithmetic as the picked direction, so the board shows the real layout.
const DEPTHS = [6, 10, 15, N - 31];
function field({ lit = null, dim = false } = {}) {
  const out = [];
  let i = 0;
  DEPTHS.forEach((n, d) => {
    const depth = d + 1;
    const topBand = [78, 56, 33, 12][d];
    for (let j = 0; j < n && i < N; j += 1, i += 1) {
      const a = apps[i];
      const left = ((j + 0.5) / n) * 100 + (((i * 37) % 11) - 5) * (0.9 / depth);
      const top = topBand + (((i * 53) % 9) - 4) * 0.8;
      const isLit = lit && a.slug === lit;
      out.push(
        `<button type="button" class="panel${isLit ? " lit" : ""}${dim && !isLit ? " dim" : ""}" data-depth="${depth}" data-seen ` +
          `style="left:${Math.max(8, Math.min(92, left)).toFixed(2)}%;top:${top.toFixed(2)}%" ` +
          `aria-label="${esc(a.name)} — ${esc(a.cat)}. Bring it forward.">` +
          `<span class="thumb" aria-hidden="true"></span><span class="nm">${esc(a.name)}</span>` +
          `<span class="cat">${esc(a.cat)}</span></button>`,
      );
    }
  });
  return out.join("\n        ");
}

const starts = (active = null) =>
  lines
    .map(
      (l) =>
        `<button type="button" class="start${l.text === active ? " on" : ""}">${esc(l.text)}</button>`,
    )
    .join("");

const bar = `<header class="bar"><div class="wrap">
    <a class="brand" href="#top"><span class="dot"></span>Big Homie AI</a>
    <div class="spacer"></div>
    <div class="slashhint"><kbd>/</kbd> all ${N} apps</div>
    <a class="signin" href="/login">Sign in</a>
  </div></header>`;

const sky = `<div class="sky" aria-hidden="true"><b></b><b></b><b></b><i></i><i></i></div>`;

// Four columns, every app by kind — the direction's own .fgrid/.fcol/.fbase,
// never a new set of class names: the footer has to wear the same style.
const footer = `<footer class="site"><div class="wrap">
    <div class="fgrid">
      ${chapters
        .map(
          (c) =>
            `<div class="fcol"><h4>${esc(c.name)} · ${c.apps.length}</h4><ul>${c.apps
              .map((n) => `<li><a href="#">${esc(n)}</a></li>`)
              .join("")}</ul></div>`,
        )
        .join("\n      ")}
    </div>
    <div class="fbase">
      <span class="free">${N} apps · free · no card · <strong>no trial</strong></span>
      <span>Built by one person on one machine.</span>
      <nav><a href="/legal/privacy">Privacy</a><a href="/legal/terms">Terms</a></nav>
    </div>
  </div></footer>`;

function page({ id, title, reading, main, extra = "" }) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Big Homie AI — ${esc(title)}</title>
<meta name="mockup-label" content="${esc(title)}">
<meta name="mockup-reading" content="${esc(reading)}">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@500;700&family=Inter+Tight:wght@400;500;600&family=JetBrains+Mono:wght@400;500&display=swap" rel="stylesheet">
<link rel="stylesheet" href="tokens.css">
<style>
/* state the board has to show without script: a lit panel, a dimmed field. */
.panel.lit{opacity:1!important;filter:none!important;z-index:30;
  outline:2px solid var(--amber);box-shadow:0 0 0 6px rgba(224,27,34,.16),var(--sh-2);transform:translateY(-6px) scale(1.06)}
.panel.lit .nm{color:var(--amber-ink)}
.panel.dim{opacity:.22!important;filter:blur(1.4px)!important}
.start.on{border-color:var(--amber);color:var(--amber-ink);background:rgba(224,27,34,.07)}
.screen-note{position:fixed;left:12px;bottom:12px;z-index:90;font-family:var(--d-mono);font-size:11px;
  background:var(--ink);color:var(--bone-2);padding:5px 10px;border-radius:999px;opacity:.82}
/* On a phone the far two depths stop being panels and become the haze they
   were always meant to read as: fifty named cards in 390px is a jumble, and
   the names on the near ones were being cut in half to fit. The near depths
   grow instead, so what you CAN read is legible and the rest is atmosphere. */
@media(max-width:700px){
  .field{overflow:clip}
  .panel[data-depth="3"],.panel[data-depth="4"]{width:34px;height:22px;overflow:hidden}
  .panel[data-depth="3"] .nm,.panel[data-depth="4"] .nm{display:none}
  .panel[data-depth="1"]{width:132px}
  .panel[data-depth="2"]{width:112px}
  .panel .nm{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;display:block;max-width:100%}
  /* the one panel that matters is never abbreviated */
  .panel.lit{width:min(230px,62vw)!important;height:auto}
  .panel.lit .nm{white-space:normal;font-size:13px;line-height:1.25}
}
${extra}
</style>
</head>
<body>
${sky}
${bar}
${main}
${footer}
<span class="screen-note">${esc(id)}</span>
</body>
</html>
`;
}

const claim = `<div class="claim">
        <h1>One chat. <em>${N} apps</em> I built myself.</h1>
        <div class="count"><span class="n mono">${N}</span>
          <span class="lbl">real apps and studios — videos, websites, music, trading, games, a cookbook. Ask for one and it opens here.</span></div>
      </div>`;

const near = (reach, active) => `<div class="near">
        <form class="box" onsubmit="return false">
          <label class="sr" for="ask-${Math.random().toString(36).slice(2, 7)}">Tell Big Homie AI what you want made</label>
          <input placeholder="Make me a music video for this song"${active ? ` value="${esc(active)}"` : ""}>
          <button class="clip" type="button" aria-label="Add a picture">+</button>
          <button class="go" type="submit">Ask</button>
        </form>
        <p class="reach mono">${reach}</p>
        <div class="starts">${starts(active)}</div>
        <p class="note">Free. No card. No trial. Press <kbd>/</kbd> for all ${N}.</p>
      </div>`;

const trust = `<section class="band"><div class="wrap trust">
    <h2>No card. No trial. It runs on my own machine.</h2>
    <div class="t"><span class="k">What it costs</span><p>Free. No card. No trial. There is no paid tier to find later.</p></div>
    <div class="t"><span class="k">Why it's free</span><p>It runs on my own machine, which is why it costs nothing.</p></div>
    <div class="t"><span class="k">Signing in</span><p>Only when you want to keep what you made. Everything above runs before you do.</p></div>
  </div></section>`;

const chapterBands = `<section class="band cats"><div class="wrap">
    <h2>Seven kinds of thing, ${N} of them finished.</h2>
    ${chapters
      .map(
        (c) =>
          `<div class="cat-row"><h3>${esc(c.name)} <span class="mono">${c.apps.length}</span></h3>` +
          `<div class="chips">${c.apps.map((n) => `<span class="chip">${esc(n)}</span>`).join("")}</div></div>`,
      )
      .join("\n    ")}
  </div></section>`;

const screens = [
  {
    id: "home",
    title: "Home — first paint",
    reading: `The claim, the live count of ${N}, the input at the near plane and every app hanging in the dawn haze behind it. Nothing has been typed.`,
    main: `<main id="top"><section class="hero" data-standout="hero-depth-field"><div class="wrap">
      ${claim}
      <div class="field"><h2 class="sr">The ${N} apps</h2>
        ${field()}
        <span class="sweephint mono">sweep to see what they make</span>
      </div>
      ${near("Start typing — the app that answers lights up behind.")}
    </div></section>${trust}</main>`,
  },
  {
    id: "typed",
    title: "Typed — the app lights up",
    reading:
      "One of the four lines has been typed. Music Video Studio lifts out of the haze in crimson and everything else dims, before anything is pressed.",
    main: `<main id="top"><section class="hero" data-standout="hero-depth-field"><div class="wrap">
      ${claim}
      <div class="field"><h2 class="sr">The ${N} apps</h2>
        ${field({ lit: "seedance-studio", dim: true })}
      </div>
      ${near('Music Video Studio is reaching for this. Press Ask and it opens.', lines[0].text)}
    </div></section></main>`,
  },
  {
    id: "running",
    title: "Running — the app came forward",
    reading:
      "Ask was pressed: the matched app flew out of the haze and runs full width on the near plane, with the one line saying what signing in is for.",
    main: `<main id="top"><section class="hero"><div class="wrap">
      ${claim}
      <div class="field"><h2 class="sr">The ${N} apps</h2>
        ${field({ lit: "seedance-studio", dim: true })}
        <div class="stage" data-on><div class="card" role="region" aria-label="The app that answered">
          <header><span class="tag mono">reached for</span><span class="nm">Music Video Studio</span>
            <span class="spacer"></span><button class="xbtn" aria-label="Close this app">✕</button></header>
          <div class="screen"><div class="fake-app"><span class="mono">the app's own screen, running</span></div></div>
          <footer><span>Running here. Nothing saved yet.</span><a href="/login">Sign in to keep what you make →</a></footer>
        </div></div>
      </div>
      ${near("Music Video Studio is running. It keeps nothing until you sign in.", lines[0].text)}
    </div></section></main>`,
    extra: `.fake-app{height:100%;min-height:220px;display:grid;place-items:center;border-radius:var(--r-s);
  background:linear-gradient(140deg,#2a1f08,#120d04);color:var(--dawn-2)}
/* On a phone the card stops being centred in the field and simply takes the
   field's place: centred, it was taller than the haze and its own header and
   the "sign in to keep this" line were clipped away by the field's edge —
   losing the one sentence the running state exists to say. */
@media(max-width:700px){
  .field{overflow:visible;min-height:0;height:auto}
  .field .panel,.field .sweephint{display:none}
  .stage[data-on]{position:static;display:block}
  .stage[data-on] .card{position:static;transform:none;width:100%;animation:none}
  .card .screen{height:clamp(150px,22vh,210px)}
}`,
  },
  {
    id: "commands",
    title: "Commands — the / list of every app",
    reading: `Pressing / opens the command list: every one of the ${N} apps, searchable, grouped by kind. This is the control the page is built around, not a tile grid.`,
    main: `<main id="top"><section class="hero"><div class="wrap">
      ${claim}
      <div class="field"><h2 class="sr">The ${N} apps</h2>${field({ dim: true })}</div>
      ${near("Start typing — the app that answers lights up behind.")}
    </div></section></main>
    <div class="palette-wrap"><div class="palette" role="dialog" aria-label="All ${N} apps">
      <div class="pbox"><kbd>/</kbd><input placeholder="Search all ${N} apps" value=""><span class="mono">${N}</span></div>
      <div class="plist">${chapters
        .map(
          (c) =>
            `<div class="pgroup"><h5 class="mono">${esc(c.name)}</h5>` +
            c.apps.map((n, k) => `<button type="button" class="prow${k === 0 && c.name === "AI" ? " on" : ""}"><span>${esc(n)}</span><span class="mono go">↵</span></button>`).join("") +
            `</div>`,
        )
        .join("")}</div>
      <div class="pfoot mono">↑↓ to move · ↵ to open · esc to close</div>
    </div></div>`,
    extra: `.palette-wrap{position:fixed;inset:0;z-index:80;background:rgba(29,26,20,.42);backdrop-filter:blur(6px);display:grid;place-items:start center;padding-top:9vh}
.palette{width:min(680px,92vw);max-height:76vh;display:flex;flex-direction:column;background:var(--bone-2);
  border:1px solid var(--line);border-radius:var(--r);box-shadow:var(--sh-2);overflow:hidden}
.pbox{display:flex;align-items:center;gap:12px;padding:16px 18px;border-bottom:1px solid var(--line)}
.pbox input{flex:1;border:0;background:none;font:inherit;font-size:18px;outline:none}
.plist{overflow:auto;padding:8px}
.pgroup h5{margin:12px 10px 4px;font-size:11px;letter-spacing:.14em;text-transform:uppercase;color:var(--ink-3)}
.prow{display:flex;width:100%;align-items:center;justify-content:space-between;gap:10px;padding:11px 12px;
  border:0;background:none;border-radius:var(--r-s);text-align:left;font-size:15px;min-height:44px;cursor:pointer}
.prow:hover,.prow.on{background:rgba(224,27,34,.09);color:var(--amber-ink)}
.prow .go{opacity:0}.prow:hover .go,.prow.on .go{opacity:.7}
.pfoot{padding:11px 18px;border-top:1px solid var(--line);font-size:12px;color:var(--ink-3)}`,
  },
  {
    id: "chapters",
    title: "Chapters — the scroll down the page",
    reading:
      "Below the fold the haze clears and the apps arrive as chapters, one per kind, with the trust strip and the designed footer under them.",
    main: `<main id="top">${chapterBands}${trust}</main>`,
    extra: `.cat-row{padding:26px 0;border-top:1px solid var(--line)}
.cat-row h3{font-size:clamp(22px,3vw,34px);margin-bottom:12px}
.cat-row h3 .mono{font-size:14px;color:var(--amber-ink);vertical-align:super}
.chips{display:flex;flex-wrap:wrap;gap:8px}
.chip{padding:7px 13px;border:1px solid var(--line);border-radius:999px;background:var(--glass);font-size:14px}
.band.cats .wrap>h2{font-size:clamp(26px,4vw,44px);max-width:20ch}`,
  },
  {
    id: "signin",
    title: "Sign in — where the one button goes",
    reading:
      "The only place the page asks for anything, in the same style: one Google button, and a line saying what signing in is for.",
    main: `<main id="top"><section class="hero signin-screen"><div class="wrap">
      <div class="signin-card">
        <h1>Keep what you made.</h1>
        <p class="lede">Everything on the front page runs before you sign in. Signing in is only so the thing you made is still here tomorrow.</p>
        <button type="button" class="google"><span class="g" aria-hidden="true">G</span> Continue with Google</button>
        <p class="note">Free. No card. No trial. <a href="/">Back to the apps</a></p>
      </div>
    </div></section></main>`,
    extra: `.signin-screen{min-height:calc(100svh - 58px);display:grid;place-items:center}
.signin-card{width:min(520px,100%);text-align:center;background:var(--glass);backdrop-filter:blur(12px);
  border:1px solid var(--line);border-radius:var(--r);box-shadow:var(--sh-2);padding:clamp(28px,5vw,52px)}
.signin-card h1{font-size:clamp(30px,5vw,46px);margin-bottom:14px}
.signin-card .lede{color:var(--ink-2);margin:0 0 26px;font-size:17px}
.google{display:inline-flex;align-items:center;gap:12px;min-height:52px;padding:0 26px;border-radius:999px;
  border:1px solid var(--ink);background:var(--ink);color:var(--bone-2);font-weight:600;font-size:16px;cursor:pointer}
.google .g{display:grid;place-items:center;width:24px;height:24px;border-radius:50%;background:var(--bone-2);color:var(--ink);font-weight:700}
.signin-card .note{margin-top:20px;color:var(--ink-3);font-size:14px}`,
  },
];

for (const s of screens) writeFileSync(join(here, `${s.id}.html`), page(s));
writeFileSync(
  join(here, "..", "screens.json"),
  JSON.stringify(
    {
      project: "Big Homie AI — the front page, screen by screen",
      screens: screens.map((s) => ({ id: s.id, file: `screens/${s.id}.html`, title: s.title })),
    },
    null,
    2,
  ) + "\n",
);
console.log(`wrote ${screens.length} screens from ${N} real apps`);
