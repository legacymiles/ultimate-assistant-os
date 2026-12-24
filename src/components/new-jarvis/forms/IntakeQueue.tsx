"use client";

// ---------------------------------------------------------------------------
// What the chat was told, waiting for a yes.
//
// Each card is one detail, and it says four things before the owner has to
// think: what it is, what it says, which profile it would land on, and where it
// came from. Two labelled buttons, never icons — this is the surface where the
// Obvious Features Law matters most, because a card nobody understands gets
// cleared rather than read.
//
// A kept detail is written through Profiles' own `apply`, so it lands in the
// log and is undoable there. A dropped one is remembered as a no, which is what
// stops the chat offering the same mishearing twice.
// ---------------------------------------------------------------------------

import { Icon } from "../../icons";
import { AnimatedList } from "../../magicui/animated-list";
import type { IntakeFact } from "@/lib/new-jarvis/forms/intake";

function when(at: string): string {
  const d = new Date(at);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

export function IntakeQueue({
  facts,
  said,
  onKeep,
  onDrop,
}: {
  facts: IntakeFact[];
  /** The line under the list after the last answer, in plain words. */
  said: string;
  onKeep: (fact: IntakeFact) => void;
  onDrop: (fact: IntakeFact) => void;
}) {
  if (!facts.length) {
    return (
      <div className="rounded-xl border border-line-soft bg-black/20 px-3 py-3">
        <p className="text-[15px] leading-relaxed text-ink-muted">
          Nothing waiting. Tell the chat a detail a form would ask for — &quot;my EIN is 88-1234567&quot;, &quot;the shop&apos;s
          mailing address is …&quot; — and it appears here to keep or drop. Nothing is ever saved without your yes.
        </p>
        {said && <p className="mt-1.5 text-[15px] text-emerald-300/90">{said}</p>}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      <AnimatedList className="items-stretch gap-2" data-component="magicui/animated-list">
        {facts.map((f) => (
          <article key={f.id} className="rounded-xl border border-amber-500/30 bg-amber-500/[0.06] px-3 py-3">
            <header className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
              <h4 className="text-base font-semibold text-ink">{f.k}</h4>
              <span className="inline-flex items-center gap-1 text-[15px] text-ink-muted">
                <Icon.ArrowRight width={11} height={11} aria-hidden />
                {f.profileName} › {f.section}
              </span>
              <span className="ml-auto rounded-full border border-amber-500/40 px-1.5 py-px text-[15px] text-amber-300">
                {f.kind === "business" ? "business profile" : "your profile"}
              </span>
            </header>

            {f.movedFrom && (
              <p className="mt-1 text-[15px] text-accent">
                Moved here from {f.movedFrom}, because you said so in the chat.
              </p>
            )}

            <p className="mt-1.5 break-words font-mono text-[13px] text-ink">{f.v}</p>

            <p className="mt-1 text-[15px] text-ink-muted">
              {f.why}
              {when(f.at) ? ` · ${when(f.at)}` : ""}
            </p>

            <div className="mt-2.5 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => onKeep(f)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-3.5 py-2 text-[15px] font-semibold text-canvas transition hover:bg-accent-2"
              >
                <Icon.Check width={13} height={13} /> Keep it
              </button>
              <button
                type="button"
                onClick={() => onDrop(f)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-line px-3.5 py-2 text-[15px] font-medium text-ink-muted transition hover:bg-elevated hover:text-ink"
              >
                <Icon.Close width={13} height={13} /> Not that
              </button>
            </div>
          </article>
        ))}
      </AnimatedList>
      {said && <p className="text-[15px] text-emerald-300/90">{said}</p>}
    </div>
  );
}
