"use client";

// ---------------------------------------------------------------------------
// Whether this channel posts by itself, said out loud above the calendar.
//
// Not buried in a settings sheet: whether a channel can post without asking is
// the single most consequential thing about it, and it belongs where the
// schedule is. Changing it says, in words, what the new setting means — not
// "required", which means nothing on its own.
//
// The gate itself is src/lib/social-personas/approval.ts, and the SERVER
// enforces it (server/approvalGate.ts). This row only sets the mode.
// ---------------------------------------------------------------------------

import { modeOf, waitingCount } from "@/lib/social-personas/approval";
import type { ApprovalMode, Persona } from "@/lib/social-personas/types";

const MEANS: Record<ApprovalMode, string> = {
  none: "Posts go out as scheduled, without asking.",
  optional: "Approval is tracked and shown, but nothing is held back.",
  required: "Nothing posts by itself until you approve it.",
};

const LABEL: Record<ApprovalMode, string> = {
  none: "No approval needed",
  optional: "Track approval",
  required: "Approval required",
};

export function ApprovalRow({ persona, onMode, onShowWaiting }: { persona: Persona; onMode: (m: ApprovalMode) => void; onShowWaiting?: () => void }) {
  const mode = modeOf(persona);
  const waiting = waitingCount(persona);

  return (
    <section className="flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-xl border border-line bg-panel/60 px-3 py-2" aria-label="Approval before posting">
      <label className="flex items-center gap-2 text-xs">
        <span className="font-medium">Before posting</span>
        <select
          value={mode}
          onChange={(e) => onMode(e.target.value as ApprovalMode)}
          className="rounded-lg border border-line bg-black/20 px-2 py-1.5 text-xs"
        >
          {(Object.keys(LABEL) as ApprovalMode[]).map((m) => (
            <option key={m} value={m}>
              {LABEL[m]}
            </option>
          ))}
        </select>
      </label>

      <p className="min-w-0 flex-1 text-[11.5px] leading-snug text-ink-muted">{MEANS[mode]}</p>

      {waiting > 0 && (
        <button
          type="button"
          onClick={onShowWaiting}
          className="shrink-0 rounded-lg border border-amber-400/50 bg-amber-500/10 px-2.5 py-1 text-[11.5px] font-medium text-amber-200"
        >
          {waiting} waiting on you
        </button>
      )}
    </section>
  );
}
