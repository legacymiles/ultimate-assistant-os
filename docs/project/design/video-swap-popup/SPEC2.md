# Round 2 — the casting popup, faces SIDE BY SIDE

The owner, after seeing round 1: *"im not sure can u try again .. i want to see people who will
be swapping side by side."*

**What round 1 got wrong, and what you must not repeat:** the person FROM THE VIDEO was only ever
a name ("Lead dancer") or a coloured initial disc. You could never see them. So the pair was never
side by side — it was a label pointing at a photo.

## The one rule this round
**Both halves of every pair are a real FACE, drawn at the SAME size, in the SAME frame, under the
SAME light, sitting next to each other.** Left = the person cut out of the clip. Right = who they
become. If one side is a name, a disc or a grey box, the direction has failed.

Draw both faces in CSS/SVG as small lit portraits — a head-and-shoulders shape with hair, skin tone
and the warm key from the upper left. They must read as two different real people, not as avatars:
- From the clip: ① a woman in a yellow dress, dark hair up, mid-dance · ② a woman in red, long dark
  hair · ③ a man in a blue shirt, short hair, at the bar.
- Going in: Brandy (warm brown skin, long auburn hair) · the other two slots are empty.

## Everything else on the page (unchanged from round 1)
- Opens OVER a chat. Show the dimmed chat behind, with these two bubbles:
  me → "use Brandy my persona and use this video and make a video of her as the lady in this video dancing"
  jarvis → "That's Custom Video Swap. Opening the casting sheet — Brandy's already in."
- Header: **Custom Video Swap** · "recognised from what you said" · a real CONTROL for calling
  another workflow by name, showing ⌘K and "gflow · Music Video Studio · Custom Video Swap" · a close ✕.
- The clip: the first frame as a preview, with ① ② ③ marked on the faces, `brandy-dance-ref.mp4 ·
  00:12 · 1080×1920` in mono, and an 8-frame filmstrip to choose the preview frame. In this round the
  clip is DEMOTED — it is a strip or a plate, never the biggest thing. The faces are the biggest thing.
- Four pairs maximum, and say so. Pair 1 is cast (Brandy). Pairs 2 and 3 are waiting. Pair 4 is
  "+ someone else in the shot".
- Every name on BOTH sides editable in place, with a visible caret/pencil. Say once:
  "names we made up — change any of them".
- A persona strip you can drag from: Brandy, Kiara, Deen, Marisol — each with a real drawn face,
  not an initial. Brandy reads as already used.
- The world: one slot to drop a background image, a words field placeholder "rooftop at golden hour,
  city lights behind her", and a switch "Keep the original background" (off).
- Footer: "≈ 41 min on your PC" in mono, a primary **Make it**, a secondary "Send to my PC", and the
  honest line "Viggle swaps the people, H3 builds the new world, then they're composited."

## Rules for every direction
- Single self-contained HTML file. Google Fonts link allowed (Instrument Sans + Martian Mono).
  No other external assets, no JS libraries (small inline vanilla JS is fine).
- `<link rel="stylesheet" href="../tokens2.css">` first, then push it in your own direction.
  It gives you the cyclorama ground, the palette, the chat-behind classes and a `.face` frame.
- Must read at BOTH 390px and 1440px. At 390 the popup is a bottom sheet; the pair STAYS side by
  side (two faces across), it never becomes one above the other.
- Never a uniform card/tile grid. Never a grey placeholder. Never a plain dark page.
- In <head>: `<meta name="mockup-label" content="…">` and `<meta name="mockup-reading" content="one sentence">`.
- One visible animation that belongs to the idea, plus :hover states. Honour prefers-reduced-motion.
- No fixed/sticky footer that can sit on top of the content. Check your own overlap.
- Do not let any name truncate with an ellipsis — give the name room or let it wrap.
