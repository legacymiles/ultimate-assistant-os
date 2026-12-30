# Images & Videos: user flows

> Bold names are page ids from `sitemap.json`. Each flow becomes at least one browser journey at 390
> and 1440 px, with a reload to prove it was saved. Flow ids in brackets are the sitemap's.

**On every page.** Loading shows blank prints in the final layout, never a lone spinner. Every error says what broke in plain words, has a button, and is logged with `reportCaught` or `reportServer`. Offline, anything already loaded stays usable, changes wait on the device, and a line says so.

## 1. First thousand photos [first]
Covers F1, F2, C7, C8, C10 · Role: account holder · `first-thousand.journey.mjs`

| # | Page | User does | System does | User sees |
|---|---|---|---|---|
| 1 | welcome | signs in with Google, connects a Drive | seals the refresh token, reads free space | the first Drive's gauge |
| 2 | welcome | answers "Group faces?" yes or no | records the choice and the wording shown | what is kept, where, and how to undo it |
| 3 | add | picks photos, or sends them from the iPhone Shortcut | stores them on this device, makes previews, sorts **on the device** | a live count; piles form while it works |
| 4 | table | looks | groups by face, picture type and date; doubles set aside | "Woman 1 · 212", "Cooking · 41", "Memes · 88" |
| 5 | pile | takes out wrong ones, picks an album, taps Keep | writes the approval, then starts the Drive upload | the pile slides to the drawer; Undo |
| 6 | drawer | opens the album | reads the ledger | the photos, each marked "on its way" or "safe in Drive" |

Unhappy paths:
- Said no to faces: piles by type, date and place only. A button in **settings** turns it on later.
- Tab closed while sorting: progress is saved every 25 photos, and **table** offers "Carry on".
- Device is full: sorting stops before anything is lost and says how many were not added. Buttons: free space, or put away finished piles first.
- Google sign-in cancelled or permission unticked: "Google didn't give us a place to save." Button: Try again. Sorting still works; putting away waits.
- Not sure what a photo is: it goes to "Not sure", never into a confident pile.
- Empty **table**: "Nothing to sort." Buttons: Add photos, See the drawer.

## 2. Woman 1 becomes Brandy [name]
Covers F9, C11 · `name-a-face.journey.mjs`

| # | Page | User does | System does | User sees |
|---|---|---|---|---|
| 1 | table | taps "Who is this?" | picks the largest unnamed group | three clear faces from it |
| 2 | who | types or says "Brandy" | looks in Profiles for that name | "The Brandy you already have?" or "New person" |
| 3 | who | confirms, and agrees to remember her face | creates or links the Profiles person, records consent, seals signatures | the matching prints slide together |
| 4 | who | answers yes or no to close matches | yes adds a signature; no is remembered | the next question, or "That's everybody" |
| 5 | drawer, album | opens Brandy | | every kept photo of her; the next intake says Brandy |

Unhappy paths:
- Child: before saving, "Are you this child's parent or guardian?" No means the name is kept as a word and no signature is saved.
- "Name only, don't remember her face": words on these photos, no signature.
- Two people in one pile: "These are two people" splits it.
- Wrong name: rename or undo. Signatures move with the person.
- "I don't know": skipped, not asked again for 30 days.

## 3. Find Brandy at Christmas [find]
Covers F10, F11, C12 to C15 · `find.journey.mjs`

| # | Page | User does | System does | User sees |
|---|---|---|---|---|
| 1 | find | types or says "Brandy at Christmas" | shows the heard words, matches person + holiday words + dates | what it understood as removable chips, then results |
| 2 | find | removes a chip, or says "only last year" | searches again | the narrowed set |
| 3 | photo | opens one | loads the preview, then full size | picture, words, notes, where it is |
| 4 | photo | holds the mic: "this was at mama's house" | saves the note, suggests words | the note, searchable at once |

For a video, results show the spoken line and its time, and opening it starts there.

Unhappy paths:
- No matches: says which part found nothing and offers the nearest ("Brandy: 212, Christmas: 0"), plus Add the word to photos.
- Mic refused or unsupported: the typing box stays, with one line on turning the mic on.
- Video not yet transcribed: "Still listening to this one" or "Waiting for your PC", with Search names and words instead.
- A suggested word is wrong: one tap removes it, and it never comes back.

## 4. Where is this saved? [where]
Covers F4, C6 · `where-is-it.journey.mjs`

| # | Page | User does | System does | User sees |
|---|---|---|---|---|
| 1 | drawer, album | opens a file | | the picture |
| 2 | photo | reads the receipt | reads the ledger | Drive name, folder, size, "checked last night", Open in Drive |
| 3 | photo | taps Check now | asks Drive for size, checksum and bin state | a new time, or what is wrong |
| 4 | storage | taps See this Drive | | that Drive's gauge and its place in the line |

Unhappy paths:
- Missing or in Drive's bin: "Drive doesn't have this any more." Buttons: Restore from the bin, Put back from this device, Look again.
- Drive signed out: "Sign in to Brandy's Drive again", with Reconnect. It is never reported as lost.

## 5. A client's music video [client]
Covers F7, F8, C2, C3, C16 · Roles: owner and client · `client-room.journey.mjs`

| # | Page | User does | System does | User sees |
|---|---|---|---|---|
| 1 | clients | makes a room, "Nova" | creates the room, face recognition off | an empty room with Add videos and Invite |
| 2 | upload | drops several multi-GB files | reserves space, opens one upload link per file, sends pieces straight to Drive | each file's progress, speed and target Drive |
| 3 | room | shares version 1, invites by email | makes a 14-day link | "Waiting for Nova" |
| 4 | guest | client opens the link, signs in with Google | checks the email, claims the invite | only this room |
| 5 | guest | plays, comments at 0:42, approves or asks for changes | streams from Drive through a checked link | the comment pinned at 0:42; Approved |
| 6 | room | answers, adds version 2 | keeps version 1 | both versions, comments under each |

The client may also add footage from **guest** when the owner allows it, with the same uploader.

Unhappy paths:
- Connection drops or tab closes: finished pieces are kept for a week. Desktop Chrome can carry on by itself; elsewhere "Pick the same file to carry on". A different file is refused.
- No Drive has room for that file: said **before** uploading, with the largest space available. Buttons: Add a Drive, Clean up. One file cannot be split across Drives.
- Wrong Google account: "This invite is for n…@…". Buttons: Switch account, Ask for a new invite.
- Invite expired or access removed: a plain page with Ask for a new link. Playback stops within a minute.
- The browser cannot play the camera format: "Making a playable copy" when the PC is on, "Waiting for the PC" when it is off; Download the original if allowed.
- Client agrees to face recognition: an off-by-default switch on **guest**. Only the client can turn it on.

## 6. Free up the phone [phone]
Covers F6, C9 · `free-phone.journey.mjs`

| # | Page | User does | System does | User sees |
|---|---|---|---|---|
| 1 | storage | taps Free up my phone | lists only originals checked in Drive within 7 days | "412 photos are safe to delete · 3.1 GB" |
| 2 | phone | unticks any to keep | | the count changes |
| 3 | phone | taps Delete on my iPhone | opens the Shortcut with the list | Apple's own confirmation |
| 4 | table | comes back | the phone reports what is left | "Gone from your phone" |

Unhappy paths:
- Not on the iPhone: "Open this on your iPhone", with a code to scan.
- Shortcut not installed: Add the Shortcut, with steps.
- Cancelled on Apple's screen: nothing changes; the list stays.
- Photo came through the browser, not the Shortcut: it has no phone id and cannot be matched safely. Listed separately under "Delete these by hand".

## 7. Clear out doubles [clean]
Covers F12 · `cleanup.journey.mjs`

**table** → **cleanup**: doubles side by side with the sharpest marked Keep, then blurry ones → owner confirms → extras go to a 30-day bin → **storage** shows the space won. Nothing is ticked for the owner in the blurry list. Unhappy: the kept copy is not yet verified in Drive, so its double cannot be removed; Check now.

## 8. The night shift
Covers F3, F5, C4, C5 · no tab open · `caretaker.test.ts` plus a run on the live site

1. The media Worker wakes hourly and starts one full round a day per account.
2. It renews each Drive sign-in, measures space, and marks nearly full Drives `full` so the next file goes to the next one.
3. It sends approved Shortcut photos waiting on the site to Drive, then removes the waiting copy.
4. It rechecks the oldest ledger rows by checksum, repairs what it can, and clears old bins and dead uploads.
5. **storage** shows "Last round 3:17 am · 1,240 checked · 1 fixed", newest first.

Unhappy paths:
- Sign-in expired: that Drive shows Reconnect, files skip to the next Drive, and one notice goes out, not one a night.
- Every Drive is full: uploads wait and **storage** says so first, with Add a Drive.
- No round for 26 hours: **storage** says "The night shift missed a round", with Run it now, and a site error is filed.
- **Limit, said on screen:** photos added in a browser are backed up while a tab on that device is open. With every tab closed, only Shortcut photos and checks continue.

## 9. Settings and leaving
**settings**: face grouping on or off, each person's consent, one-tap Forget this face, export, Delete my data. Deleting asks for the typed word DELETE, lists what goes, and says the originals stay in the account's own Drives unless ticked. Unhappy: Google cannot be reached to revoke access; the rest completes, with a link to Google's permissions page.
