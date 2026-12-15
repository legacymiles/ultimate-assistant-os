"use client";

// ---------------------------------------------------------------------------
// Putting a whole note, or a whole request, on the clipboard.
//
// One job, three attempts, because the first one is refused more often than it
// looks: `navigator.clipboard.writeText` needs a focused document AND the
// clipboard-write permission, and a background tab, an embedded frame or a
// phone keyboard can take either away.
//
// The first version fell back to `window.prompt`, which is wrong twice over: it
// hands a 5,000-character note to a one-line dialog, and in some embeddings
// prompt() simply throws "not supported" — which is exactly what happened, so
// the button sat on "Copy all" having copied nothing and said nothing.
//
// So: the async clipboard, then the old execCommand path (no permission needed,
// works off a selection), then — honestly — say it did not copy, with the text
// selected so one key press finishes it. The ladder is separated from the DOM
// below so the order, and the honesty of the result, can be tested.
// ---------------------------------------------------------------------------

export type CopyResult = "copied" | "selected" | "failed";

export interface CopyEffects {
  /** The async clipboard. Rejects when the document is not focused. */
  write: (text: string) => Promise<void>;
  /** The legacy path: put `text` in a scratch field and run `copy`. */
  exec: (text: string) => boolean;
  /** Select everything in the field the text is already showing in. */
  select: () => boolean;
}

/**
 * Try each route in turn and report which one worked, honestly.
 *
 * Pure apart from the effects handed in, so the ladder itself is testable: the
 * bug this replaced was a fallback that threw, and a label that lied about it.
 */
export async function copyVia(text: string, fx: CopyEffects): Promise<CopyResult> {
  if (!text) return "failed";

  try {
    await fx.write(text);
    return "copied";
  } catch {
    // Refused — not focused, not permitted, or not a secure origin.
  }

  try {
    if (fx.exec(text)) return "copied";
  } catch {
    // execCommand is gone or disabled; there is still the selection.
  }

  try {
    if (fx.select()) return "selected";
  } catch {
    // Nothing left to offer.
  }
  return "failed";
}

function selectAll(el: HTMLTextAreaElement | HTMLInputElement): void {
  el.focus();
  el.select();
  el.setSelectionRange(0, el.value.length);
}

/** The real effects, in the browser. */
function browserEffects(field?: HTMLTextAreaElement | null): CopyEffects {
  return {
    write: async (text) => {
      if (!navigator.clipboard?.writeText) throw new Error("no clipboard api");
      await navigator.clipboard.writeText(text);
    },
    exec: (text) => {
      // A real, focusable node is required: execCommand copies the SELECTION,
      // and a detached or `display: none` node has none.
      const pad = document.createElement("textarea");
      pad.value = text;
      pad.setAttribute("readonly", "");
      pad.setAttribute("aria-hidden", "true");
      pad.style.cssText = "position:fixed;top:0;left:0;width:1px;height:1px;padding:0;border:0;opacity:0;";
      document.body.appendChild(pad);
      try {
        selectAll(pad);
        return document.execCommand("copy");
      } finally {
        pad.remove();
      }
    },
    select: () => {
      if (!field) return false;
      selectAll(field);
      return true;
    },
  };
}

/**
 * Copy `text` in full. `field` is the box it is showing in, when there is one.
 *
 * Returns what actually happened — never say "Copied" for "selected".
 */
export function copyWhole(text: string, field?: HTMLTextAreaElement | null): Promise<CopyResult> {
  return copyVia(text, browserEffects(field));
}
