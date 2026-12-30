// A control that is already chosen still answers when it is pressed (owner's
// rule: every button does something visible within a second). Pressing the
// mode you are in points at the chat box; pressing the shirt colour you are on
// flashes the stage; pressing the filter you are on brings the list into view.
// The flash is a data attribute the stylesheet animates, so it also shows with
// reduced motion (as a still outline instead of a pulse).

export function nudge(el: Element | null | undefined, opts: { scroll?: boolean } = {}) {
  if (!(el instanceof HTMLElement)) return;
  if (opts.scroll) el.scrollIntoView({ behavior: "smooth", block: "nearest" });
  el.removeAttribute("data-nudge");
  // Next frame, so pressing twice in a row restarts the flash.
  requestAnimationFrame(() => {
    el.setAttribute("data-nudge", "");
    window.setTimeout(() => el.removeAttribute("data-nudge"), 900);
  });
}
