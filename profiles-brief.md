# Jarvis Profiles — design brief (v2)

A minimal, premium place where every person, business and job in my life has its own world of
information, and Jarvis is how I find, add and reorganise anything in it.

**Principle:** show the current level, click to go deeper, ask Jarvis for everything else.

---

## 1. The model: a web of profiles, one home each

The examples in v1 put "My Son" both on the home screen and inside "My Profile". Resolve it like this:

- Every profile has **one home** (where it lives, what its path shows) and can be **linked** into any
  other profile. My Son lives on the home screen and is *linked* inside My Profile.
- A profile holds four kinds of thing, and nothing else:
  1. **Profiles inside it** (sub-profiles: School, Equipment, Heat Press, Teacher)
  2. **Sections of facts** (label + value rows: emails, codes, dates, purchases, contacts, links)
  3. **Photos & videos** (its own, plus everything from the profiles inside it)
  4. **Links** to profiles that live elsewhere
- Sections are created from what exists. No empty sections, no placeholders, ever. A brand-new
  profile shows one line: "Tell Jarvis about [name]" and nothing else.

## 2. Screens (one application, one visual system)

| # | Screen | What must be visible |
|---|---|---|
| 1 | **Profiles home** | Small "Profiles" header, 4–6 profile cards, the Jarvis bar. Each card: identity mark, name, one-line description, the next upcoming date if there is one, and a peek of what's inside. |
| 2 | **Personal profile** (My Son) | Identity header, the profiles inside it as cards, a Photos & Videos card, then sections (Personal information, Important dates, Family…). |
| 3 | **Business profile** (T-shirt printing) | Same layout, business sections: Equipment, Vendors, Websites, Business emails, Purchases, Expenses, Resources, Contacts. |
| 4 | **Nested sub-profile** (Businesses › T-shirt printing › Equipment › Heat Press) | Four levels deep, with breadcrumb and back. Proves the depth model. |
| 5 | **Jarvis expanded** | Conversation, a direct answer, compact result cards with source paths, a move confirmation with Undo. |
| 6 | **Profile media gallery** | Grid of photos and videos, filter by sub-profile, lightbox with prev/next. |
| 7 | **Profile settings** | Name, description, colour, mark, privacy toggles, where it's linked, archive. |

## 3. Profile cards are mini-apps, not folders

- **People are round, things are square.** A person gets a glowing round avatar; a business, job,
  place or object gets a rounded-square tile with an icon. You can tell what a card is before reading it.
- **Every world has its own light.** Each top-level profile has a hue. Opening it shifts the whole
  background glow to that hue, so you always feel which world you're in.
- Cards react to the pointer (soft light follows the cursor, tiny tilt) and lift on hover.
- Never show the whole tree. A card shows a *peek* (first three names inside), never the contents.

## 4. Jarvis — an agent you talk to, and the way information gets in

Users don't fill in forms. They tell Jarvis things in plain language, drop photos and files, and
Jarvis works out where each piece belongs, builds the profiles, and asks before saving.

**Resting:** one floating glass pill, bottom centre, on every page. Breathing orb, one input, a
mic and attach button. Its placeholder is about the page you're on ("Tell Jarvis about Leo…").

**Open (the agent):** the pill expands into a full conversation sheet over the page (desktop: inset
sheet with the page dimmed behind; phone: a sheet that slides up, swipe down to close).

- **Left: the conversation.** Messages, quick-reply chips, and an attach-and-mic composer that says
  "Jarvis asks before saving anything". A context chip shows where it's working ("Working in My Son").
- **Right: a live view.** While Jarvis is filing something, this panel shows the profile being
  written. New rows glow, the row being typed shows a cursor, and a small map of the profiles lights
  the path the information is going into (My Son → School → Ms. Alvarez). When nothing is being
  written, it becomes **Changed today**: every edit Jarvis made, with where it went and an Undo.
- **Change sets.** One message can produce several edits. Jarvis shows them as one card
  ("3 changes waiting for your OK · nothing saved yet") with the destination of each, and buttons
  for Save all, Review each and Cancel. Edits show the old value struck through.
- **Follow-up questions.** After filing, Jarvis asks for what's missing ("Does she have a phone
  number?") with quick-reply chips, and offers things it noticed ("He's wearing #7. Add it as his
  jersey number?").
- **Photos.** Dropped photos are filed to the right profile and date, with a link to the gallery.
- **Questions.** Answers still come first, with sources you can click to fly there.
  Private values stay hidden until tapped.

Search results inside the conversation contain:

- **Scope switch:** *Everywhere* or *In [current profile]*.
- **A direct answer first**, in one line ("northside.supply@gmail.com — your supplier email for Northside Prints").
- **Result cards** under it, each with a source path in small caps (`MY BUSINESSES › NORTHSIDE PRINTS › BUSINESS EMAILS`)
  and a source tag (Profile · Memory · Photo). Clicking one **flies** you there level by level and
  flashes the exact row.
- **Photo answers** as a thumbnail strip that opens the lightbox.
- **Every write is confirmed inline** (Move / Add / Change / Archive) with a one-tap **Undo** after.
  Jarvis never edits silently and never invents a fact: if nothing matches it says so and offers to add it.

Must handle, at minimum:

| Ask | Result |
|---|---|
| "What email do I use for my printing suppliers?" | The email, with source; vendor rep emails as related cards |
| "What is the gas code at my job?" | The code (masked until tapped if privacy is on), with source |
| "Show me pictures of my son" | Thumbnail strip + "Open gallery" |
| "Move my son's teacher profile into his school folder" | Confirmation card → the card visibly lifts and drops into School → Undo |
| "Remember Leo's shoe size is 3Y" | Confirmation → new row in Leo › Personal information |
| "Change the gas code to 5520" | Shows old → new, confirm, Undo |
| "Open heat press" | Flies there |

## 5. Motion

- **Diving in:** the clicked card's outline expands to fill the screen while the page you're
  leaving softens and scales back; the new page's rows rise in with a short stagger (~40 ms each).
- **Pulling out:** the reverse — the page shrinks away and the parent settles back in.
- **Flying (from Jarvis):** one quick zoom per level, so you see the path you travelled.
- One easing personality throughout: quick start, long soft settle. Nothing linear, nothing bouncy.
- `prefers-reduced-motion` turns every one of these into an instant swap; everything still works.

## 6. Visual direction

Near-black with a cool bias, glass surfaces at low opacity, hairline borders, one soft glow per world.
One sans family with a mono companion for source labels and codes. Generous space; text never
smaller than 12px; values in tabular figures. Sensitive values (codes, account numbers) are masked
until tapped.

## 7. Do not

Dashboards, charts, stats or KPI tiles · permanent sidebars or second navigation panels · tab bars ·
yellow folder icons · empty sections · a large permanent chat panel · showing the whole hierarchy.

## 8. Done when

- From home, any fact is reachable in ≤ 4 clicks, or 1 question to Jarvis.
- Every Jarvis answer names its source and can take you there.
- Every Jarvis edit can be undone.
- Works at 390 px wide with the bar above the keyboard; keyboard-only works (`/` to ask, `Esc` to go back).
