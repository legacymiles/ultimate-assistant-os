# The casting popup — what is ON it (identical content in all three directions)

It opens OVER a chat. Every mockup must show the dimmed chat behind it, with these two bubbles:
  me  → "use Brandy my persona and use this video and make a video of her as the lady in this video dancing"
  jarvis → "That's Custom Video Swap. Opening the casting sheet — Brandy's already in."

## 1. Header
- Workflow name: **Custom Video Swap**, with a small line: "recognised from what you said".
- A control that lets you **call another workflow by name** — a command trigger showing ⌘K and the
  words "gflow · Music Video Studio · Custom Video Swap". It is a real control, visibly a control.
- Close ✕.

## 2. The clip
- First frame of the video as the preview. Use a CSS-drawn stand-in frame (a dance floor at night:
  gradient wash + silhouettes), labelled so it reads as a real frame, never a grey box.
- Under it: filename `brandy-dance-ref.mp4` · `00:12` · `1080×1920` in mono.
- A filmstrip of ~8 thumbnails to choose which frame is the preview; frame 1 selected.
- Numbered markers ① ② ③ sitting ON the faces in the frame.

## 3. The cast — up to 4, ORIGINAL vs NEW
Row 1  ① "Lead dancer"      →  **Brandy**  @brandyonline  (persona, already filled in from the sentence) — DONE
Row 2  ② "Woman in red"     →  empty slot: "Drop a photo · or pick a persona"            — WAITING
Row 3  ③ "Man at the bar"   →  empty slot                                                 — WAITING
Row 4      ghost: "+ Someone else in the shot"   (4 is the maximum, say so)
- Every name on BOTH sides is editable in place — show a pencil/caret so it is obvious. The left
  names were made up by the app; the copy must say so once: "names we made up — change any of them".
- A row that has both ends shows the grease-pencil swap arc inked solid; a waiting row shows it dashed.

## 4. The persona strip
Four real-looking persona chips you can drag onto a slot: Brandy, Kiara, Deen, Marisol — each a
coloured initial disc + @handle. Brandy reads as already used.

## 5. The background / the world
- One slot: "The world" — drop an image to change the background of the video.
- A words field with placeholder "rooftop at golden hour, city lights behind her".
- A switch: "Keep the original background" (off).

## 6. Footer
- Estimate: "≈ 41 min on your PC" in mono (treat it as a NumberFlow counter).
- Primary: **Make it** — visibly inactive until at least one pair is complete; here it IS active.
- Secondary: "Send to my PC".
- One honest line of what will happen: "Viggle swaps the people, H3 builds the new world, then they're composited."

## Rules for every direction
- Self-contained single HTML file. Google Fonts link allowed. No other external assets, no JS libraries.
- Must read well at BOTH 390px and 1440px (the board frames it at both). On 390 the popup is a sheet.
- Use ../tokens.css via <link rel="stylesheet" href="../tokens.css">, then push it in your own direction.
- Never a uniform card/tile grid. Never a plain grey placeholder box — draw things in CSS.
- Include in <head>:  <meta name="mockup-label" content="..."> and <meta name="mockup-reading" content="one sentence on the idea">
- At least one visible moving thing (CSS animation) that belongs to the idea, and :hover states on the slots.
- Respect prefers-reduced-motion.
