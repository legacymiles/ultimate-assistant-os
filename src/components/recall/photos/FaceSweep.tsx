"use client";

// ---------------------------------------------------------------------------
// "Look through the photos already here for <name>."
//
// Enrolling someone only points Camera Autopilot at NEW photos. Everything
// already filed was triaged when nobody knew that face, so photos of the
// owner's son sit in Unsorted under nobody's name. This is the catch-up, and
// it lives in the Photos tab because that is where the library is.
//
// It never starts by itself: the row says how many photos and that it is one
// AI look each, and the owner presses the button. It can be stopped at any
// point and keeps what it found. A match TAGS the picture with the person —
// it never moves it, because re-filing hundreds of photos is a far bigger
// action and the owner has not asked for it.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useRef, useState } from "react";
import { Icon } from "../../icons";
import type { IdentityCard } from "@/lib/identity/registry";
import type { SweepCounts, SweepHit, SweepItem, SweepSplit } from "@/lib/identity/sweep";
import { runSweep, sweepPlan, tagSwept } from "@/lib/identity/sweepRun";

interface Plan {
  items: SweepItem[];
  counts: SweepCounts;
}

export function FaceSweep({
  people,
  onToast,
  onItemsChanged,
}: {
  people: IdentityCard[];
  onToast: (msg: string) => void;
  onItemsChanged?: () => void;
}) {
  const [plans, setPlans] = useState<Record<string, Plan>>({});
  // A finished sweep marks every photo as checked, so the plan it was started
  // from goes to zero and this row would have nothing left to offer. Dropping
  // it then would throw away the results the owner is being asked about, so a
  // row that is running or showing findings stays mounted until it is closed.
  const [busy, setBusy] = useState<Record<string, boolean>>({});

  const reload = useCallback(async () => {
    const next: Record<string, Plan> = {};
    for (const c of people) next[c.id] = await sweepPlan(c.id);
    setPlans(next);
  }, [people]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const waiting = people.filter((c) => plans[c.id] && ((plans[c.id].counts.checkable ?? 0) > 0 || busy[c.id]));
  if (!waiting.length) return null;

  return (
    <div className="mb-2.5 space-y-1.5">
      {waiting.map((c) => (
        <SweepRow
          key={c.id}
          card={c}
          plan={plans[c.id]}
          onToast={onToast}
          onDone={reload}
          onBusy={(on) => setBusy((b) => ({ ...b, [c.id]: on }))}
          onItemsChanged={onItemsChanged}
        />
      ))}
    </div>
  );
}

type Stage = "idle" | "running" | "results";

function SweepRow({
  card,
  plan,
  onToast,
  onDone,
  onBusy,
  onItemsChanged,
}: {
  card: IdentityCard;
  plan: Plan;
  onToast: (msg: string) => void;
  onDone: () => void;
  onBusy: (on: boolean) => void;
  onItemsChanged?: () => void;
}) {
  const [stage, setStage] = useState<Stage>("idle");
  const [progress, setProgress] = useState({ done: 0, total: 0, found: 0 });
  const [split, setSplit] = useState<SweepSplit | null>(null);
  const [picked, setPicked] = useState<Record<string, boolean>>({});
  const [note, setNote] = useState("");
  const abort = useRef<AbortController | null>(null);
  // The run is held still against the plan it started from: the live plan
  // empties out underneath it as photos get marked checked.
  const [ran, setRan] = useState<Plan | null>(null);
  const shown = ran ?? plan;
  const byId = new Map(shown.items.map((i) => [i.id, i]));

  useEffect(() => () => abort.current?.abort(), []);

  const close = (then?: () => void) => {
    setStage("idle");
    setSplit(null);
    setPicked({});
    setRan(null);
    onBusy(false);
    then?.();
    onDone();
  };

  const start = async () => {
    setStage("running");
    setNote("");
    setRan(plan);
    onBusy(true);
    setProgress({ done: 0, total: plan.counts.checkable, found: 0 });
    abort.current = new AbortController();
    const identifiers = await import("@/lib/recall/photos/store")
      .then((m) => m.getPhotos().people.find((p) => p.identityId === card.id)?.sheet?.identifiers ?? [])
      .catch(() => [] as string[]);
    const r = await runSweep({
      identityId: card.id,
      name: card.name,
      items: plan.items,
      identifiers,
      onProgress: setProgress,
      signal: abort.current.signal,
    });
    setSplit(r.split);
    // Sure matches arrive ticked, maybes do not — the owner looks at the
    // picture before their son's name goes on someone else's photo.
    setPicked(Object.fromEntries(r.split.sure.map((h) => [h.id, true])));
    setNote(
      r.error ??
        (r.stopped ? "Stopped." : "") ,
    );
    setStage("results");
    if (!r.available && r.error) onToast(r.error);
  };

  const confirm = async () => {
    const ids = Object.entries(picked).filter(([, on]) => on).map(([id]) => id);
    const n = await tagSwept(ids, card.id, card.name).catch(() => 0);
    close();
    // The people counts and the tiles around us were drawn before these tags
    // existed; leaving them stale reads as "it did nothing".
    if (n) onItemsChanged?.();
    onToast(n ? `${n} photo${n === 1 ? "" : "s"} tagged as ${card.name}` : `Nothing tagged as ${card.name}`);
  };

  const faces = (split?.sure.length ?? 0) + (split?.maybe.length ?? 0);
  const n = shown.counts.checkable;
  const u = shown.counts.unsorted;
  const idle =
    u === n
      ? `${n} photo${n === 1 ? " in Unsorted has" : "s in Unsorted have"} never been checked for them`
      : `${n} photo${n === 1 ? "" : "s"} never checked for them${u ? `, ${u} of them in Unsorted` : ""}`;

  return (
    <div className="rounded-xl border border-line bg-canvas p-2.5">
      <div className="flex flex-wrap items-center gap-2">
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-sky-400/15 text-sky-300">
          <Icon.Image width={14} height={14} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[12.5px] font-semibold text-ink">
            {stage === "results"
              ? faces
                ? `Found ${card.name} in ${faces} photo${faces === 1 ? "" : "s"}`
                : `${card.name} wasn't in any of them`
              : `Look through the photos already here for ${card.name}`}
          </span>
          <span className="block text-[11.5px] leading-relaxed text-ink-muted">
            {stage === "running" ? (
              `Checked ${progress.done} of ${progress.total}${progress.found ? ` · ${progress.found} so far` : ""}`
            ) : stage === "results" ? (
              [note, split?.missed ? `${split.missed} weren't them.` : ""].filter(Boolean).join(" ") || "Tick the ones to tag."
            ) : (
              <>
                {idle} — one AI look each.
                {shown.counts.unreadable ? ` ${shown.counts.unreadable} more can only be checked on the device they were imported on.` : ""}
              </>
            )}
          </span>
        </span>
        {stage === "idle" && (
          <button
            onClick={() => void start()}
            className="shrink-0 rounded-lg border border-sky-400/50 bg-sky-400/10 px-2.5 py-1.5 text-[11px] font-semibold text-sky-200 transition hover:bg-sky-400/20"
          >
            Look for {card.name}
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

      {stage === "running" && (
        <div className="mt-2 h-1 overflow-hidden rounded-full bg-panel-2">
          <div
            className="h-full rounded-full bg-sky-400 transition-[width] duration-300"
            style={{ width: `${progress.total ? Math.round((progress.done / progress.total) * 100) : 0}%` }}
          />
        </div>
      )}

      {stage === "results" && split && (
        <>
          {faces > 0 && (
            <div className="mt-2.5 flex flex-wrap gap-2">
              {[...split.sure, ...split.maybe].map((h) => (
                <Found
                  key={h.id}
                  hit={h}
                  item={byId.get(h.id)}
                  name={card.name}
                  on={Boolean(picked[h.id])}
                  onToggle={() => setPicked((p) => ({ ...p, [h.id]: !p[h.id] }))}
                />
              ))}
            </div>
          )}
          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-2.5">
            <span className="min-w-[200px] flex-1 text-[11px] leading-relaxed text-ink-muted">
              {faces
                ? `Tagging adds ${card.name} to the picture so it turns up under their name everywhere. Nothing is moved out of the folder it is in.`
                : `Every photo checked is remembered, so looking again only costs the ones that arrive from now on.`}
            </span>
            <span className="flex shrink-0 gap-1.5">
              <button
                onClick={() => close()}
                className="rounded-lg border border-line px-2.5 py-1.5 text-[11px] text-ink-muted transition hover:text-ink"
              >
                {faces ? "Not now" : "Close"}
              </button>
              {faces > 0 && (
                <button
                  onClick={() => void confirm()}
                  className="rounded-lg bg-sky-400 px-2.5 py-1.5 text-[11px] font-semibold text-[#04121e] transition hover:bg-sky-300"
                >
                  Tag {Object.values(picked).filter(Boolean).length} as {card.name}
                </button>
              )}
            </span>
          </div>
        </>
      )}
    </div>
  );
}

function Found({
  hit,
  item,
  name,
  on,
  onToggle,
}: {
  hit: SweepHit;
  item: SweepItem | undefined;
  name: string;
  on: boolean;
  onToggle: () => void;
}) {
  const pct = Math.round(hit.confidence * 100);
  return (
    <span className="w-[82px]">
      <button
        onClick={onToggle}
        aria-pressed={on}
        aria-label={`${on ? "Don't tag" : "Tag"} ${item?.title ?? "this photo"} as ${name} — ${pct}% sure, ${hit.why}`}
        className={
          "relative block w-full overflow-hidden rounded-lg outline-offset-2 transition " +
          (on ? "outline outline-2 outline-sky-400" : "outline outline-2 outline-transparent")
        }
      >
        {item?.thumb ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={item.thumb} alt="" loading="lazy" className="aspect-square w-full object-cover" />
        ) : (
          <span className="flex aspect-square w-full items-center justify-center bg-panel-2 text-ink-faint">
            <Icon.Image width={16} height={16} />
          </span>
        )}
        {on && (
          <span className="absolute right-1 top-1 flex h-5 w-5 items-center justify-center rounded-full bg-sky-400 text-[#04121e]">
            <Icon.Check width={11} height={11} />
          </span>
        )}
        <span className="absolute bottom-1 left-1 rounded bg-black/70 px-1 text-[9.5px] font-semibold text-white">{pct}%</span>
      </button>
      <span className="mt-1 block truncate text-[10px] leading-tight text-ink-faint" title={`${hit.why} · ${item?.folderPath ?? ""}`}>
        {hit.why || item?.folderPath}
      </span>
    </span>
  );
}
