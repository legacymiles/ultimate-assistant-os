"use client";

// ---------------------------------------------------------------------------
// What the chat was told, waiting for a yes — the RECORD of it, not the asking.
//
// It used to be the asking, and that was the bug. Owner, 2026-12-24: *"the
// accept or deny for entries and deletions should be only 1 and it should be a
// popup in the chat. i had to go search to find it before users shouldnt have
// to search."* He was describing this list: a detail he had just dictated into
// the chat appeared in a section further down a long page, so answering it
// meant going and looking for it.
//
// The asking now happens in the one popup that comes to him
// (components/new-jarvis/ApprovalPopup.tsx, fed by lib/new-jarvis/approvals.ts),
// over whatever he is looking at, for entries and deletions alike. So this is
// the mirror: it says what is waiting and what each card is about, and it has
// no buttons, because two Keep it buttons in two places is two answers to one
// question.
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
}: {
  facts: IntakeFact[];
  /** The line under the list after the last answer, in plain words. */
  said: string;
}) {
  if (!facts.length) {
    return (
      <div className="rounded-xl border border-line-soft bg-black/20 px-3 py-3">
        <p className="text-[15px] leading-relaxed text-ink-muted">
          Nothing waiting. Tell the chat a detail a form would ask for — &quot;my EIN is 88-1234567&quot;, &quot;the shop&apos;s
          mailing address is …&quot; — or ask it to take one off (&quot;remove my old address from Northside Prints&quot;), and
          the card comes straight up in front of you. Nothing is ever saved or removed without your yes.
        </p>
        {said && <p className="mt-1.5 text-[15px] text-emerald-300/90">{said}</p>}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      <p className="rounded-xl border border-accent/40 bg-accent/[0.07] px-3 py-2 text-[15px] leading-snug text-ink">
        {facts.length === 1 ? "This one is" : `These ${facts.length} are`} being asked on{" "}
        {facts.length === 1 ? "a card" : "cards"} in the chat — answer {facts.length === 1 ? "it" : "them"} there.
        Nothing here is saved yet.
      </p>
      <AnimatedList className="items-stretch gap-2" data-component="magicui/animated-list">
        {facts.map((f) => (
          <article
            key={f.id}
            className={`rounded-xl border px-3 py-3 ${
              f.op === "remove" ? "border-rose-500/35 bg-rose-500/[0.06]" : "border-amber-500/30 bg-amber-500/[0.06]"
            }`}
          >
            <header className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
              <h4 className="text-base font-semibold text-ink">{f.k}</h4>
              <span className="inline-flex items-center gap-1 text-[15px] text-ink-muted">
                <Icon.ArrowRight width={11} height={11} aria-hidden />
                {f.profileName} › {f.section}
              </span>
              <span className="ml-auto rounded-full border border-amber-500/40 px-1.5 py-px text-[15px] text-amber-300">
                {f.op === "remove" ? "would be taken off" : f.kind === "business" ? "business profile" : "your profile"}
              </span>
            </header>

            {f.movedFrom && (
              <p className="mt-1 text-[15px] text-accent">
                Moved here from {f.movedFrom}, because you said so in the chat.
              </p>
            )}

            <p className="mt-1.5 break-words font-mono text-[13px] text-ink">
              {f.v || "kept back on your profile — not shown here"}
            </p>

            <p className="mt-1 text-[15px] text-ink-muted">
              {f.why}
              {when(f.at) ? ` · ${when(f.at)}` : ""}
            </p>
          </article>
        ))}
      </AnimatedList>
      {said && <p className="text-[15px] text-emerald-300/90">{said}</p>}
    </div>
  );
}
