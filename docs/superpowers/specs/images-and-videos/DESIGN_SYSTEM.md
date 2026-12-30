# Design system: The Kitchen Table (picked 2026-12-30)
**Theme: light.** A marigold tablecloth at noon. Family photos are the subject, so the room is warm and bright, and every page is a place in the same kitchen.

**Rules**
- Every page stands on its own coloured cloth or object, from the tokens. Never black, never a grid of cards.
- Photos are prints: white border, a little rotation, a real shadow. They toss, slide and settle.
- Chango is for names and headlines only. Figtree does everything else. Nothing under 15px; body 17 to 20px.
- One tomato button per page (`data-primary`). Other buttons are bottle green or outlined.
- Written labels sit on tape or paper. No icon ever appears without a word.
- Every page opens with a strip of what you can do there (`data-rail`), each with one plain line.
- Voice: the auntie who knows everybody in the picture. Quick, funny, never technical.
- Every destructive button says what happens and how long you can undo it.
- Reduced motion: everything appears in place.

| Page | Place | Its one moment | Sourced component (ported) |
|---|---|---|---|
| table | tablecloth and drawer | drag a pile into the drawer | @react-bits/Stack |
| pile | tablecloth | flick a stranger out of the pile | @kokonutui/contact-sheet |
| who | tomato cloth, one big print | the name stamps on | @react-bits/Stack |
| drawer | open wooden drawer | albums stand up like files | @aceternity/draggable-card |
| album | paper scrapbook | corners and captions | @kokonutui/contact-sheet |
| photo | table, single print | flip it over to read the back | @aceternity/3d-card |
| find | lime cloth | talk, and prints land | cmdk-style ask bar |
| clients, room, guest, upload | red felt and film tins | comments pinned on the film | @magicui/marquee, animated-list |
| storage | blue shelf | jars pour into the next | @number-flow/react |
| cleanup, phone, add, settings, welcome | paper and objects | per page | per page |

Tokens live in `design/app/kit.css`.
