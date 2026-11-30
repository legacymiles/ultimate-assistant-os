// What the card beside the conversation says about him, in a few words. Pure.

export function companionLine(
  state: string | undefined,
  { busy, handsFree, supported }: { busy: boolean; handsFree: boolean; supported: boolean },
): string {
  if (state === "speaking") return "Speaking — tap him to stop";
  if (state === "hearing") return "Listening…";
  if (state === "thinking" || busy) return "Working on it…";
  if (!supported) return "This browser can't listen — Chrome or Edge can";
  return handsFree ? "Say “Jarvis”, or tap the mic" : "Tap the mic and talk";
}
