# Images & Videos — Project spec
Created 2026-12-30. Upgrade of the Photos/Videos tabs in Jarvis (`src/components/recall/photos`, `src/lib/recall/photos`, `src/lib/dashboard/driveBackup`, `src/lib/identity`).

**End goal:** a phone camera roll empties itself into named, searchable, backed-up albums with a few swipes, and client footage has a safe home. **Beyond:** it keeps itself right: nobody thinks about storage again.

## Core Ledger (never cut)
| ID | Owner's words | You'll see it when |
|---|---|---|
| C1 | "redesign it so it looks better and cooler and I actually want to use it" | owner picks a style board and every page wears it |
| C2 | "just for me but I need this for clients also" | a second account sees only its own files |
| C3 | "save bulk videos and not interrupt storage on my website, Cloudflare, my local storage" | a 2 GB video uploads; site storage grows only by its preview |
| C4 | "backed up to google drive routinely with a storage management preventative maintenance" | backup and caretaker run with every tab closed |
| C5 | "fill up the next google drive etc." | a nearly full Drive makes the next file land in the next one |
| C6 | "making sure it knows where it is being saved to the drive" | every file opens to its Drive, folder and last check |
| C7 | "see 1000 images in my phone and auto sort and make folder albums" | 1,000 photos produce album stacks with no per-photo AI call |
| C8 | "folders that I have to approve" | nothing enters real albums or Drive without a yes |
| C9 | "intake can be removed once moved to my actual website" | verified items leave intake; phone list shows only verified ones |
| C10 | "memes, cooking, kid 1, woman 1, old man 1" | exactly those kinds of stacks appear |
| C11 | "instead of woman 1 it knows that is Brandy" | name once; the next intake says Brandy |
| C12 | "an ai agent so I can talk to it" | "find Brandy at Christmas" by voice returns those files |
| C13 | "images will need words attached" | people, event, holiday, place words are on each file and editable |
| C14 | "search christmas, thanksgiving, birthdays" | each search returns the right files |
| C15 | "users can also give prompts or info on the image" | a typed or spoken note is searchable at once |
| C16 | "a folder or something for clients … music videos" | a client room holds bulk footage |

## Features approved 2026-12-30 (all must)
F1 on-device face grouping · F2 swipe-to-approve stacks · F3 Drive chain with gauges · F4 where-is-it receipt · F5 nightly caretaker · F6 safe-to-delete list · F7 resumable bulk video upload · F8 client rooms · F9 "Who is this?" game · F10 search inside videos · F11 voice notes · F12 duplicate and blurry cleanup.
Later, not picked: people timeline, auto highlight films, private vault.

## Depth and bar
`commercial` (clients sign in; free, no prices). Named bar: Google Photos' people and search, with Frame.io's client review.

## Decisions and constraints
- Originals live in Drive; the site stores small previews, words, face signatures and a location ledger.
- Face signatures are computed on the device, sealed at rest, per account. Client rooms: recognition off until that client agrees. Extends `src/lib/identity`; never a second people store.
- Unattended backup needs a server-held Google refresh token (today's token is browser-only, one hour).
- Files go from the browser straight to Drive in resumable chunks; bytes never pass through the Worker.
- A website cannot delete from the iPhone library: a Shortcut does, with Apple's confirmation.
- Chaining free Google accounts: no clear Google rule found either way. Any mix of paid and free Drives works.
- Measured 2026-12-30: free vision models hit their daily cap, so sorting cannot depend on one call per photo.

## Assets
Sample family and music-video stills: Flux 2 Klein on WanGP, following `promo-poster`. All people are invented.

## Decided 2026-12-30
Style picked by the owner: **The Kitchen Table**. Page board shown, awaiting approval.

## Limits found while planning (the screens say these plainly)
- C4: the nightly check runs with everything closed, but a file added in a browser needs that page open until it has uploaded.
- C10: faces and cooking sort on the device; memes are unproven (0 of 3 in a first try) and need their own rule.
- C11: one person may start as two piles; the owner joins them in "Who is this?" or on the pile page.
- F6: covers photos sent by the iPhone shortcut only.
- Client playback streams through a separate small Worker; uploads never pass through one.
