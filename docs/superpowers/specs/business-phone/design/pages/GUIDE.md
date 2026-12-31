# Legacy Line page set: rules every screen follows

The owner picked **style C (Bold)**. These are the finished screens, one HTML file each, that they walk through before the
real build. Open `home.html` and `overview.html` (and shots/) first: they are the approved look. Read `ui.css` and `shell.js`
fully, plus `../FACTS.md`. **ui.css, shell.js, kit.js, home.html, overview.html are shared: never edit them.** Page-only CSS goes in a
`<style>` in your page; report anything the shared files lack.

## Page skeleton
```html
<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Calls, Legacy Line</title>
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Host+Grotesk:wght@300..800&display=swap" rel="stylesheet">
<link rel="stylesheet" href="ui.css"><script src="kit.js" defer></script><script src="shell.js" defer></script><script src="calls.js" defer></script>
</head><body data-shell="app" data-page="calls"><main>...</main></body></html>
```
`data-shell`: `site` (header+footer), `app` (customer sidebar), `admin` (owner sidebar). The shell draws nav/footer/icons; you write only `<main>`.
`data-nav="numbers"` marks a parent as current (number-detail). shell.js globals usable in your deferred script: `$ $$ ic esc mmss li meter icon Call player INK CORAL TEAL CALM`.
`player(el,{lines:[["r","..."],["k","..."]],secs:108,riley:"Riley",name:"Dana"})` = waveform + play + script (visual only: say so with a note where a visitor could expect sound).
`<span class="voice" data-voice="k:.1-.4 r:.5-.9"></span>` = the signature line, coral = caller (k), teal = receptionist (r), x = ringing.
site pages: `.phero` (h1 + .lead + .cta), `.voice` line, `.sec > .in`, `.two`, `.tint-t/.tint-c/.tint-y`, `.endcta`. app/admin pages: `.dbar` with h1 (small = one-line subtitle), `.tools`, `.tabs`, `.seek`, `.box`, `.cols`, `.stack`, `.tbl.fold` (each td needs `data-l`), `.st/.warn/.bad/.off`, `.f`, `.fg`, `.sw`, `.savebar`, `.tell`, `.empty`, `dialog.sheet`, `.figs`, `.meter`, `.li`.

## Look
- Big, light, one idea per section, hairline rows and big type instead of grids of cards. Coral = caller/missed/problem, teal = Riley/action, citron = brand ground. No other hues (amber dot in .warn only).
- Each page has its OWN standout moment made of the voice line or a phone number (attribute `data-standout="name"`), and one real registry component re-dressed in our tokens
  (`data-component="<registry name>"`, e.g. animated-list, number-ticker, tracing-beam, text-reveal, shine-border, command, timeline). Two pages must not have the same composition.
- Every control really works on the page (filter, tab, dialog, toggle, add/edit/remove with Undo, form checks with a plain message under the field, search with a no-match state). No dead button. Links go to real files in this folder.
- States: customer/admin pages carry the states that matter behind ONE small switch at the bottom, `<div class="tabs" data-states>` labelled "Mockup view": normal, empty, and the not-connected/error one where relevant.
- Hover, press, focus; reduced motion; 1440 and 390 px; text 16px or more; targets 44px or more; nothing past the right edge.

## Words
Plain words a shop owner says. No em dashes, no slogans, no exclamation marks, no invented reviews, customer counts, ratings, logos, uptime. Never the provider's name (Telnyx) outside admin pages. Real buttons say verb + thing.

## What the product really does: never promise more
- **Appointments are requests.** Riley writes down the job and the time the caller wants; the business confirms it. Say "asked for 8 AM", "appointment requests", never "booked".
- Outgoing calls: you press Call, we ring your own phone, then connect the customer, who sees the business number. No in-browser phone, no mute/hold/live record buttons.
- Routing per number, for open hours and closed: Riley, forward to one phone, or voicemail. If a forwarded phone is not picked up: Riley or voicemail. One forward number only.
- Voicemail is audio (play, mark heard, call back, text back). It is not transcribed. Riley's calls do have a transcript and a summary.
- Recording is off until the business turns it on, and callers are told when it is on.
- After a Riley call one follow-up text with a set message can go out. Missed-call text-back: one set message. Auto reply to texts: off, after hours, or always.
- When included AI minutes run out: stop using Riley (calls go to forward/voicemail) or keep going at $0.25 a minute, the customer chooses. Extra call minute $0.03, extra text $0.03, extra number $5 a month.
- No free trial, no contract; card required; cancel ends at the period's end. Releasing a number is permanent and asks for its last 4 digits.
- Numbers shown for sale are "examples" in these mockups; one note says the finished site shows only numbers that can really be bought.
- US texting: business texting must be registered with the carriers before texts deliver. Say so plainly where texting is sold or set up (one short line).

## Example data (one shop, same facts on every page)
Harbor Plumbing, Dayton, OH. Today is Wednesday, December 30. Plan AI Receptionist $99, renews January 14, Visa ending 4242.
Numbers: (937) 555-0142 Main line, (937) 555-0118 New jobs, (800) 555-0199 Toll-free. Month: 214 calls = 148 in + 66 out, 9 missed, 87 by Riley, 1,140 of 2,000 minutes, 412 of 1,000 texts, 162 of 300 AI minutes, 3 of 3 numbers.
People: Dana Whitfield 555-0163 (Riley, 6:42 PM, 1 min 48 s, water heater leaking, water is off, asked for 8 AM tomorrow), missed 555-0177 4:15 PM, Marcus Bell 555-0128 (you called 2:05 PM, 3 min 12 s, faucet part, Friday morning), Priya Nair 555-0150 (text 1:20 PM, disposal invoice), voicemail 555-0171 12:10 PM 14 s (kitchen sink quote), Owen Hart 555-0134 (Riley 11:48 AM, sump pump price), Lena Ortiz 555-0106 (Riley, yesterday, dripping tap, asked for Friday 10 AM), missed 555-0190 yesterday. All 937. Team: Sam Rourke (owner), Jo (dispatch), "Crew phone".

## Done means
`node check.mjs yourpage1 yourpage2` prints `0 faults` (MISSING PAGE lines for pages another person is drawing are fine), and you have LOOKED at every `shots/<page>-1440.png` and `-390.png` you made and fixed what looks weak, empty, cramped or templated. Do not commit. Do not start servers.
Report in under 150 words: pages, each page's standout, anything the shared files or the backend lack.
