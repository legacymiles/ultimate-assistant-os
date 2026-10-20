// ---------------------------------------------------------------------------
// Talk-to-text for a text box: what was already typed, plus what is being said.
//
// Pure, so the joining rules are tested rather than eyeballed: spoken words
// are added after what is in the box with exactly one space, never glued onto
// the last word and never doubling a space; the first letter of a new
// sentence is capitalised; and the browser's habit of sending each final
// phrase with a leading space is absorbed.
// ---------------------------------------------------------------------------

/** Collapse runs of whitespace and trim. */
function tidy(s: string): string {
  return s.replace(/\s+/g, " ").trim();
}

function capitalise(s: string): string {
  return s ? s[0].toUpperCase() + s.slice(1) : s;
}

/**
 * The text the box should show.
 *
 * `base` is what was in the box when the microphone went on, `spoken` the
 * final phrases heard since, `interim` the words still being heard.
 */
export function dictated(base: string, spoken: string, interim = ""): string {
  const said = tidy(`${spoken} ${interim}`);
  if (!said) return base;
  const head = base.replace(/\s+$/, "");
  if (!head) return capitalise(said);
  const startsSentence = /[.!?]$/.test(head);
  return `${head} ${startsSentence ? capitalise(said) : said}`;
}

/** Plain-English reasons the browser gives for not listening. */
export function dictationError(code: string): string {
  switch (code) {
    case "not-allowed":
    case "service-not-allowed":
      return "Microphone blocked — allow it for this site in the browser's address bar, then tap the mic again.";
    case "audio-capture":
      return "No microphone found on this device.";
    case "network":
      return "Speech recognition needs an internet connection.";
    case "no-speech":
      return "";
    default:
      return "The microphone stopped. Tap it to try again.";
  }
}
