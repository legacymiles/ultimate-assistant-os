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
//
// Two labelled acts per card, and nothing else (owner, 2026-12-24: *"it should
// be like a popup when useers click on a profile it opens bigger so u can see
// all of the info"*). Pressing the card OPENS it, in a dialog over the page,
// because that is what pressing a profile means to everyone who has ever used a
// phone. Choosing it for the form is the bar underneath, which says so in
// words. The old arrangement had the card body silently toggle the form's scope
// and hid "what is inside" behind a chevron — so the press he made did nothing
// he could see, and he said profiles do not open.
// The facts count is the honest signal: a business card reading "0 facts" is
// why a form came back blank, and it says so where the owner is about to press
// fill, not afterwards.
// ---------------------------------------------------------------------------

import { useState } from "react";
import { Icon } from "../../icons";
import { MagicCard } from "../../magicui/magic-card";
import { ProfileSheet } from "./ProfileSheet";
import type { ProfileCard, ScopeBoard } from "@/lib/new-jarvis/forms/scope";
import { scopeChoices } from "@/lib/new-jarvis/forms/scope";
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
  // Which card is open in the dialog. Opening and choosing are different acts:
  // the owner opens one to CHECK it, often before deciding, so opening must not
  // change what the form will be filled as.
  const [openId, setOpenId] = useState("");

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
                  aria-haspopup="dialog"
                  onClick={() => setOpenId(card.id)}
                  title={`Open ${card.name}`}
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
                    {on ? (
                      <span
                        className="grid size-5 shrink-0 place-items-center rounded-full bg-accent text-canvas"
                        title="This form is being filled as this profile"
                      >
                        <Icon.Check width={12} height={12} aria-hidden />
                        <span className="sr-only">Chosen for this form</span>
                      </span>
                    ) : null}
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

                  {/* Said in words, not left to an icon. The Obvious Features
                      Law: a magnifying glass in a corner is exactly the kind of
                      unlabelled hint the owner has told us he does not see. */}
                  <span className="mt-auto flex items-center gap-1.5 pt-1 text-[15px] font-semibold text-accent">
                    <Icon.ZoomIn width={13} height={13} aria-hidden />
                    {card.facts > 0
                      ? `Open it — ${card.facts === 1 ? "the one detail" : `all ${card.facts} details`}`
                      : "Open it — see what's inside"}
                  </span>
                </button>

                {/* Choosing it for the form is its own labelled control. It
                    reads as what it does, so neither press is a guess: the card
                    shows you the profile, this line answers step 2. */}
                <button
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => onPick(on ? "" : card.id)}
                  className={`flex min-h-11 w-full items-center justify-between gap-2 rounded-b-xl border-t border-line-soft px-3 py-2 text-[15px] font-semibold transition ${
                    on ? "bg-accent/15 text-ink" : "text-ink-muted hover:bg-white/[0.04] hover:text-ink"
                  }`}
                >
                  {on ? "Filling this form as this one" : "Use this one for the form"}
                  <Icon.Check width={13} height={13} aria-hidden className={on ? "" : "opacity-40"} />
                </button>
              </MagicCard>
            </li>
          );
        })}
      </ul>

      {/* Opened, in a dialog over the page — not grown underneath it. */}
      <ProfileSheet
        profileId={openId}
        data={data}
        onClose={() => setOpenId("")}
        {...(onOpenProfiles ? { onOpenProfiles } : {})}
      />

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
