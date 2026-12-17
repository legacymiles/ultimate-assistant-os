"use client";

// ---------------------------------------------------------------------------
// One post, every platform — the per-platform versions, on the post itself.
//
// Shown as a list of the accounts this post is going to, each with its own
// words and its own character count, rather than hidden behind a "customise"
// toggle: a caption that is 400 characters too long for X is something the
// owner must SEE, not go looking for (Obvious Features Law).
//
// All of the thinking is in src/lib/social-personas/variants.ts. This only
// draws it, and it never rewrites a version the owner wrote.
// ---------------------------------------------------------------------------

import { useState } from "react";

import { clearVariant, editedCount, fillVariants, intended, overBy, regenerate, setVariant, strandedVariants, variantFor } from "@/lib/social-personas/variants";
import { CAPTION_LIMIT, type Draft, type Persona } from "@/lib/social-personas/types";

import { PlatformDot } from "./bits";

export function VariantsSection({ persona, draft, onChange }: { persona: Persona; draft: Draft; onChange: (d: Draft) => void }) {
  const [open, setOpen] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const going = draft.accountIds;
  const stranded = strandedVariants(draft);
  const edited = editedCount(draft);

  if (!going.length) {
    return (
      <section className="space-y-1" aria-label="Per platform">
        <h4 className="text-xs font-semibold">Per platform</h4>
        <p className="text-[11.5px] text-ink-muted">Pick an account above and each one gets its own version here.</p>
      </section>
    );
  }

  return (
    <section className="space-y-2" aria-label="Per platform">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <h4 className="text-xs font-semibold">Per platform</h4>
        <span className="text-[11px] text-ink-faint">
          {edited ? `${edited} written by you` : "all following the post above"}
        </span>
        <span className="ml-auto flex gap-1.5">
          <button
            type="button"
            className="rounded-lg border border-line px-2 py-1 text-[11px] hover:border-brand/60"
            onClick={() => onChange(fillVariants(persona, draft))}
          >
            Give each one a version
          </button>
          <button
            type="button"
            className="rounded-lg border border-line px-2 py-1 text-[11px] hover:border-brand/60"
            title="Rewrites only the versions you have not edited"
            onClick={() => {
              const next = regenerate(persona, draft);
              setNote(next === draft ? "Nothing to rewrite — every version is either yours or already current." : "");
              if (next !== draft) onChange(next);
            }}
          >
            Rewrite the untouched ones
          </button>
        </span>
      </div>

      {note && <p className="text-[11.5px] text-ink-muted">{note}</p>}

      <ul className="space-y-1.5">
        {going.map((id) => {
          const account = persona.accounts.find((a) => a.id === id);
          if (!account) return null;
          const v = variantFor(draft, id);
          const text = intended(draft, id);
          const over = overBy(persona, draft, id);
          const limit = CAPTION_LIMIT[account.platform];
          const isOpen = open === id;

          return (
            <li key={id} className="rounded-xl border border-line bg-panel/60 p-2">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <PlatformDot platform={account.platform} />
                <span className="text-[11.5px] font-medium">{account.handle || account.platform}</span>
                {v?.edited && <span className="rounded bg-brand/15 px-1.5 py-0.5 text-[10px] text-brand">yours</span>}
                <span className={"ml-auto text-[10.5px] tabular-nums " + (over ? "text-amber-300" : "text-ink-faint")}>
                  {text.length}/{limit}
                  {over ? ` · ${over} over` : ""}
                </span>
                <button
                  type="button"
                  className="rounded-lg border border-line px-2 py-0.5 text-[11px] hover:border-brand/60"
                  onClick={() => setOpen(isOpen ? null : id)}
                >
                  {isOpen ? "Close" : "Write for this one"}
                </button>
              </div>

              {!isOpen && <p className="mt-1 line-clamp-2 text-[11.5px] leading-snug text-ink-muted">{text || "Nothing written yet."}</p>}

              {isOpen && (
                <div className="mt-2 space-y-1.5">
                  <textarea
                    value={text}
                    rows={4}
                    onChange={(e) => onChange(setVariant(persona, draft, id, { caption: e.target.value }))}
                    className="w-full rounded-lg border border-line bg-black/20 px-2 py-1.5 text-[12px] leading-snug"
                    aria-label={`Caption for ${account.handle || account.platform}`}
                  />
                  <input
                    value={v?.firstComment ?? ""}
                    placeholder="First comment (optional)"
                    onChange={(e) => onChange(setVariant(persona, draft, id, { firstComment: e.target.value }))}
                    className="w-full rounded-lg border border-line bg-black/20 px-2 py-1.5 text-[11.5px]"
                    aria-label={`First comment for ${account.handle || account.platform}`}
                  />
                  {over > 0 && (
                    <p className="text-[11.5px] text-amber-200">
                      {over} character{over === 1 ? "" : "s"} over — it will be cut at {limit} when it posts.
                    </p>
                  )}
                  {v && (
                    <button
                      type="button"
                      className="text-[11px] text-ink-faint hover:text-ink"
                      onClick={() => {
                        onChange(clearVariant(draft, id));
                        setOpen(null);
                      }}
                    >
                      Follow the post above again
                    </button>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>

      {stranded.length > 0 && (
        <p className="text-[11.5px] text-ink-muted">
          {/* Kept rather than deleted: losing words to a mis-tap is not recoverable. */}
          {stranded.length} version{stranded.length === 1 ? "" : "s"} kept for {stranded.length === 1 ? "an account" : "accounts"} this post is no longer
          going to. Tick the account again and the words come back.
        </p>
      )}
    </section>
  );
}
