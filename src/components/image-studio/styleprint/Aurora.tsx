/**
 * Aurora — the colour behind every Styleprint page.
 *
 * Ported from Aceternity's aurora-background (MIT): their layered, slowly
 * drifting blurred gradients, restyled to this app's direction rather than
 * shipped in its demo colours. It is marked `data-component` so the design
 * check can see a real sourced component, and it is mounted once in the shell
 * instead of per page — the drift is one composited layer, and three of them
 * on one screen would be mud.
 *
 * Why it exists: the owner's rule of 16 Dec 2026 — no black page, ever. The
 * three faint room lights this app shipped with ticked "glass needs something
 * behind it" and still read as flat black. This is the thing behind the glass
 * you can actually see.
 *
 * Each ribbon takes its hue from --room, which is the open style's own
 * dominant colour, so a cold style still cools the whole room: the grade is a
 * floor under that behaviour, never a replacement for it.
 */
export function Aurora() {
  return (
    <div className="aurora" aria-hidden data-component="@aceternity/aurora-background">
      <i className="aurora-1" />
      <i className="aurora-2" />
      <i className="aurora-3" />
      <i className="aurora-4" />
    </div>
  );
}
