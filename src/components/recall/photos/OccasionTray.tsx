"use client";

// ---------------------------------------------------------------------------
// "What were these taken for?" — the occasion tags, proposed and confirmed.
//
// Enrolling a face answered WHO. This answers WHEN, which is the other half of
// "show me Thanksgiving with my son" and the half a camera roll records
// nowhere: the file is IMG_4821.HEIC and the folder is Unsorted.
//
// It never writes a tag without a yes. These words end up in search, in the
// memory index and in what Jarvis says out loud, so a wrong one is not a
// cosmetic error — it is Jarvis telling the owner a funeral was a birthday.
// Sure reads arrive ticked, unsure ones do not, and "not an occasion" is a
// first-class answer rather than a failure to find one.
//
// The live feed is the progress bar. Each row lands when that photo's answer
// actually landed, so the motion IS the work rather than a bar animating over
// it — which also means a stall looks like a stall instead of a smooth lie.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatedList } from "../../magicui/animated-list";
import { Icon } from "../../icons";
import type { Item } from "@/lib/recall/types";
import { getData, updateItem } from "@/lib/recall/store";
import {
  customOccasion,
  occasionPatch,
  OWN_KEY,
  READ_KEY,
  rememberRead,
  unread,
  ownVocabulary,
  rememberWord,
  type Occasion,
  type ReadAtRest,
} from "@/lib/recall/photos/occasions";
import type { OwnWordsAtRest } from "@/lib/recall/photos/occasions";
import { loadLocal, saveSynced } from "@/lib/sync/appState";
import { runOccasions, readable, type OccasionRead } from "@/lib/recall/photos/occasionRun";
import { getFaceSettings } from "@/lib/identity/settings";

/** Reads at or above this arrive ticked; below, the owner looks first. */
const SURE = 0.75;

interface Row {
  read: OccasionRead;
  item: Item;
}

export function OccasionTray({
  items,
  people,
  onToast,
  onTagged,
}: {
  /** The photos in scope — whatever the board is showing. */
  items: Item[];
  /** Names only, for context in the prompt. */
  people: string[];
  onToast: (msg: string) => void;
  onTagged: () => void;
}) {
  const [stage, setStage] = useState<"idle" | "running" | "results">("idle");
  const [rows, setRows] = useState<Row[]>([]);
  const [progress, setProgress] = useState({ done: 0, total: 0, found: 0 });
  const [picked, setPicked] = useState<Record<string, string[]>>({});
  const [note, setNote] = useState("");
  const [adding, setAdding] = useState<string | null>(null);
  const [word, setWord] = useState("");
  const abort = useRef<AbortController | null>(null);

  useEffect(() => () => abort.current?.abort(), []);

  // The owner's own words rank beside the built-in ones from the moment they
  // are used once, so a vocabulary nobody can grow is never the ceiling.
  const vocab = useMemo(
    () => ownVocabulary(loadLocal<OwnWordsAtRest | null>(OWN_KEY, null)),
    // Re-read between runs so a word added during one shows up in the next.
    [stage],
  );

  // Already read and found to be nothing counts as answered: offering it
  // again on every visit would charge the owner twice for the same look.
  const untagged = useMemo(
    () => unread(readable(items), vocab, loadLocal<ReadAtRest | null>(READ_KEY, null)),
    [items, vocab, stage],
  );

  const start = useCallback(async () => {
    setStage("running");
    setNote("");
    setRows([]);
    setPicked({});
    abort.current = new AbortController();
    const r = await runOccasions({
      items: untagged,
      vocab,
      people,
      onRead: (read, item) => {
        setRows((prev) => [...prev, { read, item }]);
        if (read.occasions.length && read.confidence >= SURE)
          setPicked((p) => ({ ...p, [item.id]: read.occasions }));
      },
      onProgress: setProgress,
      signal: abort.current.signal,
    });
    // Kept even on a stop or an error: the ones already answered are answered.
    if (r.reads.length)
      saveSynced(READ_KEY, rememberRead(loadLocal<ReadAtRest | null>(READ_KEY, null), r.reads.map((x) => x.id)));
    setNote(r.error ?? (r.stopped ? "Stopped." : ""));
    setStage("results");
    if (!r.available && r.error) onToast(r.error);
  }, [untagged, vocab, people, onToast]);

  const confirm = async () => {
    let n = 0;
    for (const [id, tags] of Object.entries(picked)) {
      if (!tags.length) continue;
      const item = getData().items.find((i) => i.id === id);
      if (!item) continue;
      updateItem(id, { tags: occasionPatch(item.tags ?? [], tags) });
      n++;
    }
    setStage("idle");
    setRows([]);
    setPicked({});
    onTagged();
    onToast(n ? `${n} photo${n === 1 ? "" : "s"} filed by occasion` : "Nothing tagged");
  };

  const toggle = (id: string, tag: string) =>
    setPicked((p) => {
      const have = p[id] ?? [];
      return { ...p, [id]: have.includes(tag) ? have.filter((t) => t !== tag) : [...have, tag] };
    });

  const addWord = (id: string) => {
    const o = customOccasion(word);
    if (!o) return;
    // Written down, or the next render would not know this word is an occasion.
    saveSynced(OWN_KEY, rememberWord(loadLocal<OwnWordsAtRest | null>(OWN_KEY, null), word));
    toggle(id, o.id);
    setWord("");
    setAdding(null);
  };

  const ready = Object.values(picked).filter((t) => t.length).length;
  if (stage === "idle" && !untagged.length) return null;

  return (
    <div className="mb-2.5 rounded-xl border border-line bg-canvas p-2.5" data-standout="occasions">
      <div className="flex flex-wrap items-center gap-2">
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-amber-400/15 text-amber-300">
          <Icon.Tag width={14} height={14} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[12.5px] font-semibold text-ink">
            {stage === "results"
              ? progress.found
                ? progress.total === 1
                  ? "That one was an occasion"
                  : `${progress.found} of them ${progress.found === 1 ? "was" : "were"} an occasion`
                : progress.total === 1
                  ? "That one wasn't an occasion"
                  : "None of them were an occasion"
              : "What were these taken for?"}
          </span>
          <span className="block text-[11.5px] leading-relaxed text-ink-muted">
            {stage === "running"
              ? `Read ${progress.done} of ${progress.total}${progress.found ? ` · ${progress.found} so far` : ""}`
              : stage === "results"
                ? note || "Tick what's right. Nothing is written until you do."
                : `${untagged.length} photo${untagged.length === 1 ? " has" : "s have"} no occasion on ` +
                  `${untagged.length === 1 ? "it" : "them"} — tagging ` +
                  `${untagged.length === 1 ? "it" : "them"} is what makes "show me Thanksgiving" work.`}
          </span>
        </span>
        {stage === "idle" && (
          <button
            onClick={() => void start()}
            className="shrink-0 rounded-lg border border-amber-400/50 bg-amber-400/10 px-2.5 py-1.5 text-[11px] font-semibold text-amber-200 transition hover:bg-amber-400/20"
          >
            Read {untagged.length === 1 ? "it" : "them"}
          </button>
        )}
        {stage === "running" && (
          <button
            onClick={() => abort.current?.abort()}
            className="shrink-0 rounded-lg border border-line px-2.5 py-1.5 text-[11px] text-ink-muted transition hover:text-ink"
          >
            Stop
          </button>
        )}
      </div>

      {stage !== "idle" && rows.length > 0 && (
        <AnimatedList
          data-component="magicui/animated-list"
          className="mt-2.5 max-h-[320px] gap-1.5 overflow-y-auto"
        >
          {rows.map((r) => (
            <Read
              key={r.item.id}
              row={r}
              vocab={vocab}
              picked={picked[r.item.id] ?? []}
              onToggle={(tag) => toggle(r.item.id, tag)}
              adding={adding === r.item.id}
              word={word}
              onWord={setWord}
              onAdd={() => addWord(r.item.id)}
              onAdding={(on) => setAdding(on ? r.item.id : null)}
            />
          ))}
        </AnimatedList>
      )}

      {stage === "results" && (
        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-2.5">
          <span className="min-w-[200px] flex-1 text-[11px] leading-relaxed text-ink-muted">
            An occasion is a word on the photo, not a folder — nothing moves, and the same picture can be
            Thanksgiving and a birthday at once.
          </span>
          <span className="flex shrink-0 gap-1.5">
            <button
              onClick={() => {
                setStage("idle");
                setRows([]);
                setPicked({});
              }}
              className="rounded-lg border border-line px-2.5 py-1.5 text-[11px] text-ink-muted transition hover:text-ink"
            >
              {ready ? "Not now" : "Close"}
            </button>
            {ready > 0 && (
              <button
                onClick={() => void confirm()}
                className="rounded-lg bg-amber-400 px-2.5 py-1.5 text-[11px] font-semibold text-[#1e1403] transition hover:bg-amber-300"
              >
                Tag {ready} photo{ready === 1 ? "" : "s"}
              </button>
            )}
          </span>
        </div>
      )}
    </div>
  );
}

function Read({
  row,
  vocab,
  picked,
  onToggle,
  adding,
  word,
  onWord,
  onAdd,
  onAdding,
}: {
  row: Row;
  vocab: Occasion[];
  picked: string[];
  onToggle: (tag: string) => void;
  adding: boolean;
  word: string;
  onWord: (w: string) => void;
  onAdd: () => void;
  onAdding: (on: boolean) => void;
}) {
  const { read, item } = row;
  const label = (id: string) => vocab.find((o) => o.id === id)?.label ?? id;
  // What it proposed, plus anything the owner has ticked on top of it.
  const offered = [...new Set([...read.occasions, ...picked])];

  return (
    <div className="flex w-full items-start gap-2 rounded-lg border border-line/70 bg-panel px-2 py-1.5">
      {item.attachment?.url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={item.attachment.url} alt="" loading="lazy" className="h-9 w-9 shrink-0 rounded object-cover" />
      ) : (
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded bg-panel-2 text-ink-faint">
          <Icon.Image width={13} height={13} />
        </span>
      )}
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-1">
          {offered.length ? (
            offered.map((tag) => {
              const on = picked.includes(tag);
              return (
                <button
                  key={tag}
                  onClick={() => onToggle(tag)}
                  aria-pressed={on}
                  className={
                    "rounded-full border px-1.5 py-0.5 text-[10.5px] font-semibold transition " +
                    (on
                      ? "border-amber-400/60 bg-amber-400/20 text-amber-100"
                      : "border-line text-ink-faint hover:border-amber-400/40 hover:text-ink")
                  }
                >
                  {label(tag)}
                </button>
              );
            })
          ) : (
            <span className="text-[11px] text-ink-faint">Not an occasion</span>
          )}
          {adding ? (
            <input
              autoFocus
              value={word}
              onChange={(e) => onWord(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") onAdd();
                if (e.key === "Escape") onAdding(false);
              }}
              onBlur={() => onAdding(false)}
              placeholder="your own word"
              className="w-[110px] rounded-full border border-line bg-canvas px-1.5 py-0.5 text-[10.5px] text-ink outline-none focus:border-amber-400/60"
            />
          ) : (
            <button
              onClick={() => onAdding(true)}
              title="Add your own word"
              className="rounded-full border border-dashed border-line px-1.5 py-0.5 text-[10.5px] text-ink-faint transition hover:border-amber-400/40 hover:text-ink"
            >
              +
            </button>
          )}
        </span>
        <span className="mt-0.5 block truncate text-[10px] leading-tight text-ink-faint" title={`${item.title} — ${read.why}`}>
          {read.why || item.title}
        </span>
      </span>
    </div>
  );
}
