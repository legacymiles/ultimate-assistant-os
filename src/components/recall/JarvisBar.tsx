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
// The beam runs while the tab is actually working (an import, the agent reading
// an instruction), not while you type: a light that spins for show is a light
// that stops meaning anything.
//
// ONE BAR, A LANE PER TAB (owner, Dec 6 2026: "yes, all tabs"). Every home tab
// of Dashboard mounts this same bar; a lane only changes what FIND means there
// and what it suggests. On Photos find is the closed tag vocabulary, drawn as
// an answer card with its working shown. Everywhere else find is the
// account-wide text search the tab already had, so the bar drives it live as
// you type and the results render below in the page's own way — a search that
// waited for Enter would be a slower search wearing a new coat. Change and
// question go to the same one agent on every tab; the lane never takes a
// capability away.
// ---------------------------------------------------------------------------

import { useEffect, useRef, useState, type RefObject } from "react";
import { Icon } from "../icons";
import { BorderBeam } from "@/components/magicui/border-beam";
import type { Item } from "@/lib/recall/types";
import { ask, saidBack, type Answer, type AskPerson, type AskResult, type Term } from "@/lib/recall/photos/ask";
import { route, type BarIntent } from "@/lib/recall/bar";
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

/**
 * What finding means on this tab.
 *
 *  - `live`: the tab already has a text search over everything. The bar runs it
 *    as you type and draws no card, because the results ARE the answer.
 *  - `card`: Photos. A closed vocabulary of names and occasions, answered on
 *    Enter as one card that shows which words found what.
 */
export type BarFind =
  | { kind: "live"; run: (text: string) => void }
  | {
      kind: "card";
      items: Item[];
      albumOf: (hits: Item[]) => AlbumRef | null;
      onOpenItem: (item: Item) => void;
      onOpenAlbum: (folderId: string) => void;
    };

export interface BarLane {
  /** The tab this bar is standing on, for the test and the DOM. */
  id: string;
  /** Long, then the short one a phone has room for. */
  placeholder: [string, string];
  /** Three suggestions, one per thing the bar does here. */
  tries: string[];
  find: BarFind;
  /** Photos only: an instruction about photos that are not here yet. */
  onBatch?: (text: string) => void;
  /** What carries that instruction out, so the card can offer it. */
  batchAction?: { label: string; run: () => void };
}

export function JarvisBar({
  lane,
  people,
  vocab,
  working,
  inputRef,
  onAgent,
}: {
  lane: BarLane;
  people: AskPerson[];
  vocab: Occasion[];
  /** True while this tab is actually working — the beam. */
  working: boolean;
  /** So ⌘K from anywhere in Dashboard lands here. */
  inputRef?: RefObject<HTMLInputElement | null>;
  /** Hand the line to the Jarvis agent — it shows the change before making it. */
  onAgent: (text: string) => void;
}) {
  const own = useRef<HTMLInputElement>(null);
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

  /**
   * ⌘K and ⌘J belong to whichever bar is on screen. The bar claims them
   * itself rather than the page it sits in, so a board that mounts it — the
   * lists and the calendar inside Jarvis, which are not Dashboard screens —
   * gets the same two keys without wiring anything.
   */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey)) return;
      const k = e.key.toLowerCase();
      if (k !== "k" && k !== "j") return;
      const el = inputRef?.current ?? own.current;
      if (!el) return;
      e.preventDefault();
      el.focus();
      el.select();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [inputRef]);

  const termKey = (t: Term) => `${t.kind}:${t.key}`;
  const placeholder = lane.placeholder[wide ? 0 : 1];
  const live = lane.find.kind === "live" ? lane.find.run : null;
  const opts = { fallback: live ? ("find" as const) : ("help" as const) };

  /**
   * Typing is the search on every tab whose find is live. The router runs on
   * each keystroke, so "beach" filters while "move the beach ones" does not —
   * and the moment a line stops reading as a search the results go away rather
   * than sitting under an instruction nobody ran.
   */
  function onType(text: string) {
    setDraft(text);
    if (!live) return;
    const r = route(text, people, vocab, opts);
    live(r && r.intent === "find" ? r.text : "");
    if (r && r.intent === "find") setSaid(null);
  }

  function clear() {
    setDraft("");
    setSaid(null);
    live?.("");
  }

  function submit() {
    const r = route(draft, people, vocab, opts);
    if (!r) return;
    if (r.intent === "find") {
      // A live lane is already showing them; there is nothing to say twice.
      if (live) return live(r.text);
      if (lane.find.kind !== "card") return;
      const result = ask(r.text, lane.find.items, people, vocab);
      const shown = (result.hits.length ? result.hits : result.near).map((a) => a.item);
      setSaid({ kind: "find", result, album: lane.find.albumOf(shown) });
    } else if (r.intent === "batch" && lane.onBatch) {
      lane.onBatch(r.text);
      setSaid({ kind: "batch", text: r.text });
    } else {
      // A tab with nothing to stage treats "do this to these" as an ordinary
      // instruction — the agent can ask what "these" are; the bar cannot.
      onAgent(r.text);
      setSaid({
        kind: "handed",
        intent: r.intent === "batch" ? "move" : r.intent,
        text: r.text,
        because: r.because,
      });
    }
    setDraft("");
    live?.("");
  }

  return (
    <section className="mb-2.5" data-standout="jarvis-bar" data-lane={lane.id}>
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
          ref={inputRef ?? own}
          value={draft}
          onChange={(e) => onType(e.target.value)}
          placeholder={placeholder}
          aria-label={placeholder}
          className="min-w-0 flex-1 bg-transparent text-[13px] text-ink outline-none placeholder:text-ink-muted"
        />
        {(said || draft) && (
          <button
            type="button"
            onClick={clear}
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
          {lane.tries.map((e) => (
            <button
              key={e}
              onClick={() => onType(e)}
              className="rounded-full border border-line px-2 py-0.5 text-[10.5px] text-ink-muted transition hover:border-brand/50 hover:text-ink"
            >
              {e}
            </button>
          ))}
        </div>
      )}

      {said?.kind === "find" && lane.find.kind === "card" && (
        <FindCard
          result={said.result}
          album={said.album}
          lit={lit}
          onLight={setLit}
          termKey={termKey}
          onOpenItem={lane.find.onOpenItem}
          onOpenAlbum={lane.find.onOpenAlbum}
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
            {lane.batchAction && (
              <button
                onClick={lane.batchAction.run}
                className="ml-auto rounded-[9px] border border-amber-400/50 px-2.5 py-1 text-[10.5px] text-amber-200 transition hover:bg-amber-400/10"
              >
                {lane.batchAction.label} →
              </button>
            )}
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
