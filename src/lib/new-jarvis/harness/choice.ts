// ---------------------------------------------------------------------------
// Which builder does the work.
//
// Jarvis's own (tools/jarvis-bridge/harness-jarvis.mjs), unless the owner
// picked a Claude model by hand. Until 28 Dec 2026 every build named Claude
// Code, so a lapsed Claude sign-in stopped them all; the owner's rule since is
// that builds do not depend on Claude Code. Claude and DeepSeek stay behind it
// for a helper that is too old to have it, or a PC with no OpenRouter key.
// ---------------------------------------------------------------------------

import type { HarnessId } from "./types";

export interface PcHarness {
  id: string;
  available?: boolean;
  why?: string;
}

/** Pure half. Throws a plain sentence when nothing on the PC can build. */
export function chooseHarness(list: PcHarness[], wantsClaude = false): HarnessId {
  const forced = (process.env.NEXT_PUBLIC_JARVIS_BUILD_HARNESS ?? "").trim().toLowerCase();
  const order: HarnessId[] = wantsClaude ? ["claude", "jarvis", "deepseek"] : ["jarvis", "claude", "deepseek"];
  if (forced === "deepseek" || forced === "claude") order.unshift(forced);
  const ready = order.find((id) => list.some((h) => h.id === id && h.available));
  if (ready) return ready;
  const own = list.find((h) => h.id === "jarvis");
  throw new Error(
    `Nothing on this PC can build right now. ${own ? own.why || "Jarvis's builder isn't ready." : "Update the PC helper to get Jarvis's own builder."}`,
  );
}

type Call = <T>(route: string, args?: Record<string, unknown>) => Promise<T>;

/** Ask the PC what it has, then choose. */
export async function bestHarness(call: Call, wantsClaude = false): Promise<HarnessId> {
  const { harnesses } = await call<{ harnesses?: PcHarness[] }>("harness/list");
  return chooseHarness(harnesses ?? [], wantsClaude);
}
