"use client";

// ---------------------------------------------------------------------------
// Your profiles, and the one this form is being answered as.
//
// Two jobs in one component on purpose. The owner asked to SEE their personal
// and business profiles here, and to CONFIRM which one a form is filled from
// before it fills — and those are the same picture. A separate read-only list
// plus a separate dropdown would be two places showing the same thing, and the
// dropdown is the version nobody checks.
//
// So: one card per profile, each showing what it can actually answer — how many
// facts, which sections, a few rows — and picking a card is the confirmation.
// The facts count is the honest signal: a business card reading "0 facts" is
// why a form came back blank, and it says so where the owner is about to press
// fill, not afterwards.
// ---------------------------------------------------------------------------

import { useState } from "react";
import { Icon } from "../../icons";
import { MagicCard } from "../../magicui/magic-card";
import type { ProfileCard, ScopeBoard } from "@/lib/new-jarvis/forms/scope";
import { cardDetail, scopeChoices } from "@/lib/new-jarvis/forms/scope";
import type { ProfilesData } from "@/lib/profiles/types";

/** A business is square and blue; a person is round and warm. Profiles' own rule. */
function tone(card: ProfileCard): { hue: number; Glyph: typeof Icon.User } {
  return card.kind === "business"
    ? { hue: card.hue ?? 208, Glyph: Icon.Building }
    : { hue: card.hue ?? 34, Glyph: Icon.User };
}

export function ProfilePicker({
  board,
  data,
  picked,
  onPick,
  onOpenProfiles,
}: {
  board: ScopeBoard;
  /** The board itself, so a card can be opened and read in full. */
  data?: ProfilesData | null;
  /** The chosen card's id, or "" for "everything on file". */
  picked: string;
  onPick: (cardId: string) => void;
  onOpenProfiles?: () => void;
}) {
  const cards = scopeChoices(board);
  // Which card is open. Picking a card and opening it are different acts: the
  // owner opens one to CHECK it, often before deciding, so opening must not
  // change what the form will be filled as.
  const [openId, setOpenId] = useState("");
  const open = openId ? cardDetail(data, openId) : null;

  if (!cards.length) {
    return (
      <p className="rounded-xl border border-line-soft bg-black/20 px-3 py-3 text-[15px] leading-relaxed text-ink-muted">
        You have no profiles yet, so a form can only be filled from your Life Record. Tell the chat below about yourself or
        your business — &quot;my shop is Northside Prints, EIN 88-1234567&quot; — and the details appear here to keep.
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      {/* The page's standout: the wall of profile cards you choose between.
          Deliberately made of content, not motion — the spotlight on each card
          is a nicety, so with reduced motion on the wall is still all there. */}
      <ul
        className="grid gap-2 sm:grid-cols-2"
        role="radiogroup"
        aria-label="Whose form is this"
        data-standout="the wall of profile cards, each showing what it can answer"
      >
        {cards.map((card) => {
          const on = card.id === picked;
          const { hue, Glyph } = tone(card);
          return (
            <li key={card.id}>
              <MagicCard
                mode="gradient"
                gradientColor={`hsl(${hue} 90% 60%)`}
                gradientOpacity={on ? 0.2 : 0.1}
                gradientSize={200}
                className="h-full rounded-xl"
                data-component="magicui/magic-card"
              >
                <button
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => onPick(on ? "" : card.id)}
                  className={`flex h-full w-full flex-col gap-2 rounded-xl border px-3 py-3 text-left transition ${
                    on ? "border-accent/70 bg-accent/5" : "border-transparent hover:bg-white/[0.03]"
                  }`}
                >
                  <span className="flex items-start gap-2.5">
                    <span
                      aria-hidden
                      className={`grid size-9 shrink-0 place-items-center text-canvas ${
                        card.kind === "business" ? "rounded-lg" : "rounded-full"
                      }`}
                      style={{ background: `hsl(${hue} 80% 55%)` }}
                    >
                      <Glyph width={17} height={17} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-base font-semibold text-ink">{card.name}</span>
                      <span className="block truncate text-[15px] text-ink-muted">
                        {card.label}
                        {card.sub ? ` · ${card.sub}` : ""}
                      </span>
                    </span>
                    {on && (
                      <span aria-hidden className="grid size-5 shrink-0 place-items-center rounded-full bg-accent text-canvas">
                        <Icon.Check width={12} height={12} />
                      </span>
                    )}
                  </span>

                  <span className="flex flex-wrap items-baseline gap-x-2 gap-y-1 text-[15px] text-ink-muted">
                    {/* The figure itself, not a ticker.
                        
                        NumberTicker renders its startValue (0) until an
                        IntersectionObserver says it is in view and a spring
                        runs. In this wall it never fired, so EVERY card read
                        "0 saved details" — including the owner's own, holding
                        twelve. He read that as the app losing his profile. A
                        count is data: it has to be right in the first frame,
                        with no animation and no observer in the way. */}
                    <span className="font-semibold tabular-nums text-ink">{card.facts}</span>
                    <span>{card.facts === 1 ? "saved detail" : "saved details"}</span>
                    {card.example && (
                      <span className="rounded-full border border-line-soft px-1.5 py-px text-[15px] text-ink-muted">example</span>
                    )}
                  </span>

                  {card.sections.length > 0 && (
                    <span className="flex flex-wrap gap-1">
                      {card.sections.slice(0, 4).map((s) => (
                        <span key={s} className="rounded-full border border-line-soft px-1.5 py-px text-[15px] text-ink-muted">
                          {s}
                        </span>
                      ))}
                      {card.sections.length > 4 && (
                        <span className="text-[15px] text-ink-muted">+{card.sections.length - 4}</span>
                      )}
                    </span>
                  )}

                  {card.sample.length > 0 && (
                    <span className="flex flex-col gap-0.5 border-t border-line-soft pt-1.5 text-[15px]">
                      {card.sample.slice(0, 3).map((row) => (
                        <span key={row.k} className="flex gap-1.5 truncate">
                          <span className="shrink-0 text-ink-muted">{row.k}</span>
                          <span className="truncate text-ink-muted">{row.v}</span>
                        </span>
                      ))}
                    </span>
                  )}

                  {!card.facts && (
                    <span className="text-[15px] leading-snug text-amber-300/90">
                      Nothing saved on this one yet — a form filled as {card.name} would come back blank. Tell the chat its
                      details.
                    </span>
                  )}
                </button>

                {/* Opening is its own control, outside the radio: a card you
                    cannot read is a number you are asked to trust.
                    
                    On EVERY card, including one with no form rows. Gating this
                    on facts > 0 is what the owner hit: on his real board almost
                    every profile holds photos and children and no rows yet, so
                    the cards he most wanted to open were the inert ones. An
                    empty profile still has something to say. */}
                <button
                  type="button"
                  aria-expanded={openId === card.id}
                  onClick={() => setOpenId(openId === card.id ? "" : card.id)}
                  className="flex min-h-11 w-full items-center justify-between gap-2 rounded-b-xl border-t border-line-soft px-3 py-2 text-[15px] font-medium text-ink-muted transition hover:bg-white/[0.04] hover:text-ink"
                >
                  {openId === card.id
                    ? "Hide what is inside"
                    : card.facts > 0
                      ? `See ${card.facts === 1 ? "the one detail" : `all ${card.facts} details`}`
                      : "See what's inside"}
                  <Icon.Chevron
                    width={13}
                    height={13}
                    aria-hidden
                    className={openId === card.id ? "rotate-90 transition" : "transition"}
                  />
                </button>
              </MagicCard>
            </li>
          );
        })}
      </ul>

      {/* What is actually on the card you opened. Full width under the wall,
          because on a phone the grid is one column anyway and a drawer inside a
          card would put the owner's own address in a 150px box. */}
      {open && (
        <section
          aria-label={`Everything on ${open.name}`}
          className="rounded-xl border border-line bg-black/20 px-3 py-3"
        >
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
            <h4 className="text-base font-semibold text-ink">Everything on {open.name}</h4>
            <p className="text-[15px] text-ink-muted">
              {open.facts} {open.facts === 1 ? "detail" : "details"} a form can use
              {open.hidden > 0 ? ` · ${open.hidden} kept back` : ""}
              {open.photos > 0 ? ` · ${open.photos} ${open.photos === 1 ? "photo" : "photos"}` : ""}
              {open.inside.length > 0 ? ` · ${open.inside.length} inside` : ""}
            </p>
          </div>

          {/* An empty profile is not an error, and it is not nothing either.
              Say which of the two it is, and what IS on it, so the panel is
              never blank. */}
          {open.facts === 0 && (
            <p className="mt-1 text-[15px] leading-snug text-amber-300/90">
              Nothing a form can use is saved on {open.name} yet
              {open.photos > 0 || open.inside.length > 0 ? ", though it does hold " : ". "}
              {open.photos > 0 ? `${open.photos} ${open.photos === 1 ? "picture" : "pictures"}` : ""}
              {open.photos > 0 && open.inside.length > 0 ? " and " : ""}
              {open.inside.length > 0 ? `${open.inside.join(", ")}` : ""}
              {open.photos > 0 || open.inside.length > 0 ? ". " : ""}
              Tell the chat a detail — &ldquo;my address is …&rdquo; — and it waits above for your yes.
            </p>
          )}

          {open.hidden > 0 && (
            <p className="mt-1 text-[15px] leading-snug text-ink-muted">
              The {open.hidden === 1 ? "one" : open.hidden} kept back {open.hidden === 1 ? "is" : "are"} marked secret or
              keep-from-AI on the profile. {open.hidden === 1 ? "It stays" : "They stay"} on your board and never reach a
              form or a model.
            </p>
          )}

          <div className="mt-2 flex flex-col gap-3">
            {open.groups.map((g) => (
              <div key={g.id}>
                {!g.self && <p className="mb-1 text-[15px] font-semibold text-ink">Inside it · {g.name}</p>}
                {g.sections.length === 0 && (
                  <p className="text-[15px] leading-snug text-ink-muted">
                    {g.self ? "No rows on the card itself" : "Nothing saved on it"}
                    {g.photos > 0 ? ` · ${g.photos} ${g.photos === 1 ? "photo" : "photos"}` : ""}
                    {g.hidden > 0 ? ` · ${g.hidden} kept back` : ""}
                  </p>
                )}
                <div className="flex flex-col gap-2">
                  {g.sections.map((sec) => (
                    <div key={`${g.id}-${sec.title}`}>
                      <p className="text-[15px] text-ink-muted">{sec.title}</p>
                      <dl className="mt-0.5 grid gap-x-3 gap-y-0.5 sm:grid-cols-[minmax(0,13rem)_1fr]">
                        {sec.rows.map((row) => (
                          <div key={`${sec.title}-${row.k}`} className="contents">
                            <dt className="truncate text-[15px] text-ink-muted">{row.k}</dt>
                            <dd className="break-words text-[15px] text-ink">{row.v}</dd>
                          </div>
                        ))}
                      </dl>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setOpenId("")}
            className="mt-3 min-h-11 rounded-lg border border-line bg-panel px-3 py-1.5 text-[15px] font-medium text-ink-muted transition hover:bg-elevated hover:text-ink"
          >
            Close
          </button>
        </section>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => onPick("")}
          aria-pressed={!picked}
          className={`min-h-11 rounded-lg border px-3 py-1.5 text-[15px] font-medium transition ${
            picked ? "border-line bg-panel text-ink-muted hover:bg-elevated hover:text-ink" : "border-accent/60 bg-accent/10 text-ink"
          }`}
        >
          Everything on file
        </button>
        {onOpenProfiles && (
          <button
            type="button"
            onClick={onOpenProfiles}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-line bg-panel px-3 py-1.5 text-[15px] font-medium text-ink-muted transition hover:bg-elevated hover:text-ink"
          >
            <Icon.Launch width={12} height={12} /> Edit them in Profiles
          </button>
        )}
      </div>
    </div>
  );
}
