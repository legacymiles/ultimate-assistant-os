"use client";

// ---------------------------------------------------------------------------
// The one bar.
//
// Picked from three coded mockups on Dec 6 2026 ("Jarvis bar"). It replaces
// four separate places to type on this screen — the shell's search field,
// TELL THE AGENT, "Ask your photos" and the floating Ask Jarvis button —
// because four boxes doing four jobs is four decisions before you have asked
// anything.
//
// Two things make one bar honest rather than merely tidier:
//
//   IT SAYS WHERE IT SENT YOU. Under the bar is one card, and the card names
//   the words that found the photos ("birthday", "Isaiah"), or says plainly
//   that the line was handed to the agent and why. A single bar that silently
//   chooses between four engines is worse than four bars; a single bar that
//   shows its choice is better than all of them.
//
//   THE FREE PATH STAYS FREE. A question made of words the vocabulary knows is
//   answered by a loop over the tags — instant, no key, no model, identical
//   offline. Only what the loop cannot answer costs a round trip. See bar.ts.
//
// The beam runs while Photos is actually working (an import, the agent reading
// an instruction), not while you type: a light that spins for show is a light
// that stops meaning anything.
// ---------------------------------------------------------------------------

import { useEffect, useState, type RefObject } from "react";
import { Icon } from "../../icons";
import { BorderBeam } from "@/components/magicui/border-beam";
import type { Item } from "@/lib/recall/types";
import { ask, saidBack, type Answer, type AskPerson, type AskResult, type Term } from "@/lib/recall/photos/ask";
import { route, type BarIntent } from "@/lib/recall/photos/bar";
import type { Occasion } from "@/lib/recall/photos/occasions";

/** The album every one of these photos sits in, when they share one. */
export interface AlbumRef {
  folderId: string;
  name: string;
}

type Said =
  | { kind: "find"; result: AskResult; album: AlbumRef | null }
  | { kind: "handed"; intent: Exclude<BarIntent, "find" | "batch">; text: string; because: string }
  | { kind: "batch"; text: string };

export function JarvisBar({
  items,
  people,
  vocab,
  working,
  inputRef,
  albumOf,
  onOpenItem,
  onOpenAlbum,
  onAgent,
  onBatch,
  onAddPhotos,
}: {
  items: Item[];
  people: AskPerson[];
  vocab: Occasion[];
  /** True while an import or the photo agent is running — the beam. */
  working: boolean;
  /** So ⌘K from anywhere in Dashboard lands here. */
  inputRef?: RefObject<HTMLInputElement | null>;
  albumOf: (hits: Item[]) => AlbumRef | null;
  onOpenItem: (item: Item) => void;
  onOpenAlbum: (folderId: string) => void;
  /** Hand the line to the Jarvis agent — it shows the change before making it. */
  onAgent: (text: string) => void;
  /** Stage an instruction for the next batch of photos added. */
  onBatch: (text: string) => void;
  onAddPhotos: () => void;
}) {
  const [draft, setDraft] = useState("");
  const [said, setSaid] = useState<Said | null>(null);
  /** Which "because" chip is being hovered, so its own photos lift. */
  const [lit, setLit] = useState<string | null>(null);

  /**
   * The long placeholder is the whole point of one bar — it says all three
   * jobs. On a phone it would be cut off mid-word, which says none of them,
   * so the short form names the two the owner types most.
   */
  const [wide, setWide] = useState(true);
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 640px)");
    const sync = () => setWide(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  const termKey = (t: Term) => `${t.kind}:${t.key}`;
  const placeholder = wide
    ? "Ask Jarvis — find a photo, move it, or ask for help…"
    : "Ask Jarvis — find or move…";

  function submit() {
    const r = route(draft, people, vocab);
    if (!r) return;
    if (r.intent === "find") {
      const result = ask(r.text, items, people, vocab);
      const shown = (result.hits.length ? result.hits : result.near).map((a) => a.item);
      setSaid({ kind: "find", result, album: albumOf(shown) });
    } else if (r.intent === "batch") {
      onBatch(r.text);
      setSaid({ kind: "batch", text: r.text });
    } else {
      onAgent(r.text);
      setSaid({ kind: "handed", intent: r.intent, text: r.text, because: r.because });
    }
    setDraft("");
  }

  return (
    <section className="mb-2.5" data-standout="jarvis-bar">
      {/* The bar. The beam is clipped to the border by the component itself. */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
        data-component="@magicui/border-beam"
        className="relative flex h-[46px] items-center gap-[11px] overflow-hidden rounded-[13px] border border-[#2b3144] bg-[linear-gradient(140deg,#161a25,#0e1017)] px-[13px] transition focus-within:border-brand/60"
      >
        <span
          aria-hidden
          className="h-5 w-5 shrink-0 rounded-full bg-[radial-gradient(circle_at_42%_36%,#8b8cf8,#4f46e5_62%,#2a2470)] shadow-[0_0_14px_rgba(99,102,241,0.5)]"
        />
        <input
          ref={inputRef}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder={placeholder}
          aria-label="Ask Jarvis about your photos — find, move or ask for help"
          className="min-w-0 flex-1 bg-transparent text-[13px] text-ink outline-none placeholder:text-ink-muted"
        />
        {said && (
          <button
            type="button"
            onClick={() => setSaid(null)}
            className="shrink-0 text-[11px] text-ink-faint transition hover:text-ink"
          >
            Clear
          </button>
        )}
        <kbd className="hidden shrink-0 rounded-[5px] border border-line px-1.5 py-0.5 font-mono text-[9px] text-ink-faint sm:inline">
          ⌘K
        </kbd>
        <button
          type="submit"
          aria-label="Ask Jarvis"
          disabled={!draft.trim()}
          className="grid h-7 w-7 shrink-0 place-items-center rounded-[9px] bg-brand text-white transition hover:bg-brand-2 disabled:opacity-35"
        >
          <Icon.ArrowRight width={13} height={13} />
        </button>
        {working && <BorderBeam size={46} duration={5.2} colorFrom="#6366f1" colorTo="#c7d2fe" />}
      </form>

      {/* Three suggestions, one per thing the bar can do, until it is used. */}
      {!said && !draft && (
        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] text-ink-faint">Try</span>
          {[
            "thanksgiving with my son",
            "move the beach ones into Summer",
            "how do I get photos off my iPhone?",
          ].map((e) => (
            <button
              key={e}
              onClick={() => setDraft(e)}
              className="rounded-full border border-line px-2 py-0.5 text-[10.5px] text-ink-muted transition hover:border-brand/50 hover:text-ink"
            >
              {e}
            </button>
          ))}
        </div>
      )}

      {said?.kind === "find" && (
        <FindCard
          result={said.result}
          album={said.album}
          lit={lit}
          onLight={setLit}
          termKey={termKey}
          onOpenItem={onOpenItem}
          onOpenAlbum={onOpenAlbum}
        />
      )}

      {said?.kind === "handed" && (
        <Card>
          <p className="text-[12px] text-ink">
            {said.intent === "move" ? "Handed to Jarvis" : "Asked Jarvis"}: “{said.text}”
          </p>
          <div className="mt-2 flex items-center gap-1.5">
            <Label />
            <Chip tone="quiet">{said.because}</Chip>
            {said.intent === "move" && (
              <Chip tone="quiet">he shows the change before making it</Chip>
            )}
            <button
              onClick={() => onAgent(said.text)}
              className="ml-auto rounded-[9px] border border-brand/50 px-2.5 py-1 text-[10.5px] text-[#c7d2fe] transition hover:bg-brand/10"
            >
              Open the chat →
            </button>
          </div>
        </Card>
      )}

      {said?.kind === "batch" && (
        <Card>
          <p className="text-[12px] text-ink">
            I&apos;ll do that to the next photos you add: “{said.text}”
          </p>
          <div className="mt-2 flex items-center gap-1.5">
            <Label />
            <Chip tone="quiet">nothing already filed is touched</Chip>
            <button
              onClick={onAddPhotos}
              className="ml-auto rounded-[9px] border border-amber-400/50 px-2.5 py-1 text-[10.5px] text-amber-200 transition hover:bg-amber-400/10"
            >
              Add photos →
            </button>
          </div>
        </Card>
      )}
    </section>
  );
}

function Card({ children }: { children: React.ReactNode }) {
  return (
    <div className="mt-[9px] rounded-[13px] border border-line bg-[#0e1017] px-[13px] py-[11px]">{children}</div>
  );
}

function Label() {
  return (
    <span className="font-mono text-[8.5px] uppercase tracking-[0.14em] text-ink-faint">Because</span>
  );
}

function Chip({ tone, children, ...rest }: {
  tone: "occasion" | "person" | "quiet";
  children: React.ReactNode;
} & React.ComponentPropsWithoutRef<"span">) {
  const look =
    tone === "occasion"
      ? "border-amber-400/25 bg-amber-400/[0.08] text-amber-100"
      : tone === "person"
        ? "border-[#2b3144] bg-[#0d1320] text-ink-muted"
        : "border-[#2b3144] bg-[#0d1320] text-ink-muted";
  return (
    <span className={"rounded-full border px-2.5 py-0.5 text-[10.5px] " + look} {...rest}>
      {children}
    </span>
  );
}

/**
 * The answer, with its working shown. Carried over whole from the old "Ask
 * your photos" card — hovering a reason lifts the photos it brought in, and a
 * word that is not a tag yet is named back rather than dropped. Both were the
 * reason that surface was trusted, and neither depends on which bar it is in.
 */
function FindCard({
  result,
  album,
  lit,
  onLight,
  termKey,
  onOpenItem,
  onOpenAlbum,
}: {
  result: AskResult;
  album: AlbumRef | null;
  lit: string | null;
  onLight: (k: string | null) => void;
  termKey: (t: Term) => string;
  onOpenItem: (item: Item) => void;
  onOpenAlbum: (folderId: string) => void;
}) {
  const shown = result.hits.length ? result.hits : result.near;
  return (
    <Card>
      <p className="text-[12px] text-ink">{saidBack(result)}</p>

      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        <Label />
        {result.question.terms.map((t) => (
          <Chip
            key={termKey(t)}
            tone={t.kind === "person" ? "person" : "occasion"}
            onMouseEnter={() => onLight(termKey(t))}
            onMouseLeave={() => onLight(null)}
            title={t.kind === "person" ? `Photos of ${t.label}` : `Photos tagged ${t.label}`}
          >
            {t.label}
          </Chip>
        ))}
        {album && (
          <button
            onClick={() => onOpenAlbum(album.folderId)}
            className="ml-auto rounded-[9px] border border-amber-400/50 px-2.5 py-1 text-[10.5px] text-amber-200 transition hover:bg-amber-400/10"
          >
            Open {album.name} →
          </button>
        )}
      </div>

      {result.question.unknown.length > 0 && (
        <p className="mt-1.5 text-[11px] leading-relaxed text-ink-faint">
          I don&apos;t know{" "}
          {result.question.unknown.map((w, i) => (
            <span key={w}>
              {i > 0 && ", "}
              <span className="text-ink-muted">&ldquo;{w}&rdquo;</span>
            </span>
          ))}{" "}
          yet — tag a photo with it once and I will from then on.
        </p>
      )}

      {!result.hits.length && result.near.length > 0 && (
        <p className="mt-1.5 text-[11px] text-ink-faint">Nothing matched all of it, so these matched part of it.</p>
      )}

      {shown.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-2">
          {shown.slice(0, 48).map((a) => (
            <Hit key={a.item.id} answer={a} lit={lit} termKey={termKey} onOpen={() => onOpenItem(a.item)} />
          ))}
        </div>
      )}
    </Card>
  );
}

function Hit({
  answer,
  lit,
  termKey,
  onOpen,
}: {
  answer: Answer;
  lit: string | null;
  termKey: (t: Term) => string;
  onOpen: () => void;
}) {
  const { item, because } = answer;
  const raised = lit !== null && because.some((t) => termKey(t) === lit);
  const dimmed = lit !== null && !raised;

  return (
    <button
      onClick={onOpen}
      title={`${item.title} — ${because.map((t) => t.label).join(" + ")}`}
      className={
        "w-[86px] text-left transition duration-150 motion-reduce:transform-none " +
        (raised ? "-translate-y-1 " : "") +
        (dimmed ? "opacity-40" : "")
      }
    >
      <span className={"block overflow-hidden rounded-lg border transition " + (raised ? "border-brand/70" : "border-line")}>
        {item.attachment?.url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={item.attachment.url} alt="" loading="lazy" className="aspect-square w-full object-cover" />
        ) : (
          <span className="flex aspect-square w-full items-center justify-center bg-panel-2 text-ink-faint">
            <Icon.Image width={16} height={16} />
          </span>
        )}
      </span>
      <span className="mt-1 block truncate text-[10px] leading-tight text-ink-faint">
        {because.map((t) => t.label).join(" · ")}
      </span>
    </button>
  );
}
