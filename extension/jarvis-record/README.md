# Jarvis Record — browser extension

Saves what you type into job and benefits applications to your Life Record — on a click, or by
itself on the sites you switch watching on — and fills the next application from what it already
knows.

A web page cannot see what you type on another website — that is the origin boundary the whole web
rests on. This extension is the one thing that legitimately crosses it.

## Install it from Jarvis, not from here

Go to Jarvis → **Forms** (More → Toolbox → Forms) and press **Set up in one click**. You get this folder as a zip with a `config.js` already holding your hub's address and a
token minted a second earlier, and a `manifest.json` narrowed to that one origin.

Then the two steps Chrome keeps for itself, and nothing else:

1. Run **Install on Windows.cmd** from the download. It parks the extension in
   `%LOCALAPPDATA%\Jarvis Record` — an unpacked extension is read off disk forever, so it must not
   live in Downloads — puts that path on your clipboard, and opens `chrome://extensions`.
2. Developer mode on, **Load unpacked**, paste.

There is no third step. No token to copy, no options page to open, and nothing to press in Jarvis
afterwards: `connect.js` answers a ping on your hub's origin, so the Forms tab notices the
extension and says so by itself.

Chrome has not allowed a web page to install an extension since 2018, and no page may open
`chrome://extensions`. Those two clicks are permanently yours; everything that used to surround them
is gone.

### Loading this folder straight from the repo

It works, but it knows nothing: no hub, no token. On install it opens its options page. Mint a token
in Jarvis → Forms → *Setting it up by hand instead*, and paste it there with your hub's address
(deployed: `https://your-hub.vercel.app`, local: `http://localhost:3240`).

Easier: load it, then open your hub. Jarvis sees an extension with no token and hands it one without
being asked.

## Using it

On any application form, click the extension's icon:

- **Save what I typed here** — reads the fields you have filled in, works out what each one is,
  and sends them to Jarvis. Nothing enters your Record until you keep it on the Forms tab.
- **Fill this form from my Record** — types in what it already knows. It never overwrites a field
  you have already answered, and it tells you which fields it had nothing for.
- **Watch this site** — the same save, without pressing anything. See below.

Always read the form before you submit it. The extension prepares applications; you submit them.

## Watching a site

An application is rarely one page, and nobody remembers to press Save on each of them. So: open the
application, click the extension's icon once, press **Watch this site**. Chrome asks you to allow
that one site; after that, every answer you type there is saved to Jarvis as you go — on the pages
that come after as well — until you press the button again to stop.

What that does and does not mean:

- **One site, by name.** Switching on `jobs.example.com` registers a content script for
  `https://jobs.example.com/*` and nothing else (`background.js`). There is no wildcard anywhere in
  this extension's watching, and the list of watched sites lives in this browser.
- **It still only reads fields.** Watching uses `content.js`'s own field reader, so the same things
  are invisible to it: passwords, hidden inputs, file pickers, CAPTCHAs.
- **It still sends only what Jarvis has a field for.** The matcher runs before anything is sent, and
  a value it cannot place is dropped in `background.js` rather than posted. That is why a card
  number typed into an unlabelled box does not travel.
- **Nothing enters your Record on its own.** Watched captures land in the same place a pressed Save
  lands — Jarvis → Forms — marked *watched*, and wait for you to keep or discard them.
- **It never submits.** Watching is a recorder. `watch.js` has no code that presses anything.
- **The page must be reloaded once** after you switch it on, since the script is registered for the
  next load rather than injected into the current one.

Switching a site off unregisters the script. Chrome's permission for that site is left in place, so
turning it back on is one press rather than another prompt — take it away for good in
`chrome://extensions` → Jarvis Record → *Site access*.

## What it can reach

Your own hub, and — only while you are pressing one of those buttons — the tab you are on.

The content script that runs automatically, `connect.js`, is matched to your hub's origin and no
other site, and is only capable of two things: marking the page so Jarvis can see the extension is
installed, and accepting a hub address and token from it. A ping is answered with *whether* a token
exists, never with the token, so a page on your hub can replace the connection but cannot read it.

Nothing runs on the sites you fill in until you click. `content.js` is injected on that click under
`activeTab` — a permission Chrome grants for one tab and revokes when you navigate away. That is a
property of `manifest.json`, not a promise in a README.

The one exception is a site you switched watching on, and it is an exception you made: Chrome asked
you for that origin by name, and the registration covers that host alone. Everything else on this
list stays true on a watched site.

It reads form fields. It never reads a password, a hidden input, a file picker or a CAPTCHA.

## Where your Social Security number lives

Not on the server. The snapshot the extension fills from is built by `publishSnapshot`, which
strips every field marked sensitive — Social Security number, driver's licence number, Medicaid
member ID — before anything is written down. They are not withheld from the extension; they are
not there.

If you want those typed in automatically, put them in this extension's **options**, where they stay
in this browser's local storage and are merged into a fill at the last moment. Leave them empty and
the extension simply skips those fields, which is the safer default on a benefits portal.

## How a field is recognised

Three rungs, cheapest first (`src/lib/jarvis/record/fields.ts` and the `/api/jarvis/record/map`
route):

1. **The `autocomplete` attribute.** A standard with a fixed vocabulary — when a site sets it, it
   is stating the field's meaning. Most commercial job boards are solved entirely here, instantly
   and for free.
2. **The field's name, then its visible label.** Patterns ordered most-specific-first, so `/name/`
   cannot swallow `first_name`.
3. **The model**, on whatever is left — the `ctl00$Main$txt17` inputs state portals are built
   from. Its answer is cached against the domain, so a site is only ever puzzled out once.

A field it cannot place is left alone. `null` is a common and correct answer: a wrong mapping
writes a phone number into a licence-number field, and a record you cannot trust is worse than one
with holes in it.

## Files

| File | What it does |
|---|---|
| `manifest.json` | MV3. One declared content script, on your hub only. Other sites are reached on a click, or by a registration you asked for. |
| `content.js` | Runs inside an application page: reads fields, finds labels, fills values. Hands its readers to `watch.js`. |
| `watch.js` | Only on a site you switched watching on. Saves your answers as you type; fills nothing, submits nothing. |
| `popup.js` | Save, Fill, and the Watch this site switch. |
| `connect.js` | Runs on your hub only. Lets Jarvis see the extension and hand it a token. |
| `config.js` | The hub and token the download was built with. Empty in the repo copy. |
| `options.js` | Hub address, token, and the numbers that stay on this computer. |
| `background.js` | Adopts `config.js` on install; keeps the watched-site registrations; posts what the watcher saw. |

The zip is assembled by `src/app/api/jarvis/record/extension/route.ts`, which rewrites `config.js`
and narrows the manifest to the requesting origin.

## The one subtle thing in here

`setValue` in `content.js` goes through the prototype's native `value` setter and then dispatches
an `input` event, rather than assigning `el.value` directly.

React keeps its own copy of an input's state and tracks the last value it wrote on the DOM node. A
direct assignment is invisible to it: the text appears on screen, React never learns about it, and
the form submits blank. Going through the native setter bypasses React's own property descriptor,
and the dispatched event then reaches its handler. Every React, Vue and Angular form depends on
this; it is verified in the app against a real controlled input.
