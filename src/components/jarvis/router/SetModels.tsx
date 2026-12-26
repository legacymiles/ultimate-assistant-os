"use client";

// ---------------------------------------------------------------------------
// Router › Set models — the strip at the very top of the page.
//
// The owner's ask (2026-12-26): "i also need this to show what set models i am
// using at the top. set models are things like nemotron for image inputs on
// free models and tiers."
//
// WHY IT GOES ABOVE THE RAIL. Everything else on this page answers "what have I
// got". This answers "what is actually being used right now, without me
// choosing" — the pins. Those are the picks that take the most calls and were
// the only ones with no screen at all: an app sends a photo, provider.ts puts
// Nemotron in front of whatever the app named, and nothing anywhere said so.
//
// Nothing here is typed. Every row comes out of assignedModels(), which reads
// the same constants the provider routes on, so moving VISION_MODEL moves this
// strip with it. A card that disagreed with the code would be worse than no card.
// ---------------------------------------------------------------------------

import { assignedModels, type AssignedModel } from "@/lib/ai/assigned";
import { DECISION_MODELS, FREE_DECIDER, JEV, decisionModel } from "@/lib/ai/decisions";
import { Modalities } from "./Modalities";
import { Icon } from "../../icons";

const TONE: Record<AssignedModel["cost"], { tone: string; word: string }> = {
  free: { tone: "free", word: "free" },
  plan: { tone: "free", word: "your plan" },
  paid: { tone: "paid", word: "per token" },
  routed: { tone: "paid", word: "it decides" },
  none: { tone: "off", word: "not set" },
};

export function SetModels({
  picked,
  routing,
  fallbacks,
  open,
  onToggle,
}: {
  picked: string;
  routing: boolean;
  fallbacks?: string[];
  open: boolean;
  onToggle: () => void;
}) {
  // The decision models' own names, so "Paid decisions" reads "Jev 1.14" rather
  // than the raw id with its vendor cut off.
  const names = Object.fromEntries(DECISION_MODELS.map((m) => [m.id, m.label]));
  const rows = assignedModels({ picked, routing, fallbacks, freeDecider: FREE_DECIDER, paidDecider: JEV, names });
  const free = rows.filter((r) => r.cost === "free" || r.cost === "plan").length;
  const paid = rows.filter((r) => r.cost === "paid").length;
  const freeDecider = decisionModel(FREE_DECIDER);

  return (
    <section className="rt-set" data-standout="The models every app inherits without picking one">
      <button type="button" className="rt-sethead" onClick={onToggle} aria-expanded={open}>
        <span className="rt-seticon" aria-hidden="true">
          <Icon.Target width={22} height={22} />
        </span>
        <span className="rt-settext">
          <b>Set models</b>
          <small>
            {rows.length} standing jobs · {free} cost nothing
            {paid ? `, ${paid} billed per token` : ", none billed per token"}. Pictures and sound are pinned to a free
            reader before any app&apos;s own pick.
          </small>
        </span>
        <span className="rt-setmore">
          {open ? "Hide" : "Show all"}
          <Icon.Chevron width={16} height={16} style={{ transform: open ? "rotate(180deg)" : undefined }} />
        </span>
      </button>

      <div className="rt-setgrid" data-open={open || undefined}>
        {rows.map((r, i) => (
          <article className="rt-setcard" key={r.job} style={{ "--i": i } as React.CSSProperties} data-cost={r.cost}>
            <header>
              <h4>{r.job}</h4>
              <span className="rt-pill" data-tone={TONE[r.cost].tone}>
                {TONE[r.cost].word}
              </span>
            </header>
            <p className="rt-setmodel">{r.label}</p>
            <Modalities takes={r.takes} makes={r.makes} />
            <p className="rt-setwhy">{r.why}</p>
            {/* Where the assignment is written. The owner asked to SEE what is
                set; the next person to change it needs to know where it lives,
                and a page that shows a value without its home sends them
                grepping. */}
            <p className="rt-setwhere">{r.where}</p>
          </article>
        ))}
      </div>

      {freeDecider && (
        <p className="rt-note">
          Free decisions run on <b>{freeDecider.label}</b> — {freeDecider.latency}, {freeDecider.price.toLowerCase()}, and it
          reads pictures, so deciding about a photo costs nothing. {decisionModel(JEV)?.label} is the net behind it for
          anything the chat is waiting on.
        </p>
      )}
    </section>
  );
}
