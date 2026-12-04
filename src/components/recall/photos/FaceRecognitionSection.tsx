"use client";

// ---------------------------------------------------------------------------
// Photos › Face recognition — the same queue and roster as Profiles › Face
// recognition, on the screen where the owner notices the problem.
//
// This is where someone stands when they ask "why wasn't that filed under my
// son?", so the answer belongs here and not one app away: the photos of him
// that recognition has never been offered, and the list of who it is actually
// looking for. Confirming here writes to Profiles — the one people store —
// and pushes the templates straight back out to Autopilot.
//
// Profiles owns the editing; this section links there for anything more.
// ---------------------------------------------------------------------------

import { useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "../../icons";
import { buildIdentities } from "@/lib/identity/registry";
import { confirmSummary, pending, suggested, type FaceRead, type PendingPerson } from "@/lib/identity/enroll";
import { confirmPerson, screenPerson, useProfilesBlob, writeProfiles } from "@/lib/identity/inbox";
import { FaceSweep } from "./FaceSweep";
import type { Media, ProfileNode } from "@/lib/profiles/types";

const PROFILES_HREF = "/apps/profiles";

const READ_WORD: Record<FaceRead, string> = {
  face: "clear face",
  group: "more than one face",
  notface: "no face in it",
  unknown: "hard to read",
};

export function FaceRecognitionSection({
  onToast,
  onItemsChanged,
}: {
  onToast: (msg: string) => void;
  /** A sweep tags pictures in the library, so the board around us is stale. */
  onItemsChanged?: () => void;
}) {
  const [data, reload] = useProfilesBlob();
  const [faces, setFaces] = useState<Record<string, string[]>>({});
  const queue = useMemo(() => pending(data), [data]);
  const cards = useMemo(() => (data ? buildIdentities(data) : []), [data]);
  const live = cards.filter((c) => c.enrolled);
  const waiting = queue.reduce((n, p) => n + p.media.length, 0);

  useEffect(() => {
    const read = () => void import("@/lib/identity/faces").then((f) => setFaces(f.facesSnapshot()));
    read();
    window.addEventListener("jarvis:identity-changed", read);
    return () => window.removeEventListener("jarvis:identity-changed", read);
  }, [data]);

  if (!data || (!queue.length && !cards.length)) return null;

  return (
    <section className="mb-2 mt-5">
      <div className="mb-2.5 flex items-baseline gap-2.5">
        <h2 className="text-[13px] font-bold text-ink">Face recognition</h2>
        <span className="text-[11px] text-ink-faint">
          {waiting
            ? `${waiting} profile photo${waiting === 1 ? "" : "s"} waiting on a yes`
            : live.length
              ? `looking for ${live.length} ${live.length === 1 ? "person" : "people"}`
              : "nobody enrolled yet"}
        </span>
        <a href={PROFILES_HREF} className="ml-auto text-[11px] text-ink-faint underline-offset-2 transition hover:text-ink hover:underline">
          Edit in Profiles
        </a>
      </div>

      {queue.map((p) => (
        <PersonQueue key={p.id} p={p} node={data.nodes[p.id]} onToast={onToast} onDone={reload} />
      ))}

      {/* The back catalogue. Under the inbox, because enrolling someone is what
          makes this row appear and what it is offering to act on. */}
      {live.length > 0 && <FaceSweep people={live} onToast={onToast} onItemsChanged={onItemsChanged} />}

      {live.length > 0 && (
        <div className="space-y-1.5">
          {live.map((c) => (
            <a
              key={c.id}
              href={PROFILES_HREF}
              className="flex items-center gap-3 rounded-xl border border-line bg-canvas px-2.5 py-2 transition hover:border-emerald-400/40"
            >
              <span className="flex shrink-0">
                {((faces[c.id] ?? []).slice(0, 4).length ? (faces[c.id] ?? []).slice(0, 4) : [""]).map((src, i) =>
                  src ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      key={i}
                      src={src}
                      alt=""
                      className="-ml-2.5 h-8 w-8 rounded-full border-2 border-canvas object-cover first:ml-0"
                    />
                  ) : (
                    <span key={i} className="h-8 w-8 rounded-full border-2 border-canvas bg-panel-2" />
                  ),
                )}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13px] font-semibold text-ink">{c.name}</span>
                <span className="block text-[11px] text-ink-faint">
                  {c.refCount} reference {c.refCount === 1 ? "photo" : "photos"}
                </span>
              </span>
              <span className="inline-flex shrink-0 items-center gap-1.5 text-[11px] text-emerald-300">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                Being looked for
              </span>
            </a>
          ))}
        </div>
      )}

      {!queue.length && !live.length && (
        <p className="rounded-xl border border-dashed border-line px-4 py-6 text-center text-[11.5px] leading-relaxed text-ink-muted">
          Nobody is being recognised yet. Add a few photos of someone to their profile and confirm them — they show up
          here to confirm, and then every new photo they are in is filed under their name.
        </p>
      )}
    </section>
  );
}

function PersonQueue({
  p,
  node,
  onToast,
  onDone,
}: {
  p: PendingPerson;
  node: ProfileNode | undefined;
  onToast: (msg: string) => void;
  onDone: () => void;
}) {
  const [choice, setChoice] = useState<Record<string, boolean>>({});
  const [reading, setReading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [noModel, setNoModel] = useState(false);
  const asked = useRef("");
  const unreadKey = p.media.filter((m) => !m.faceAsk?.read).map((m) => m.id).join(",");

  useEffect(() => {
    if (!node || !unreadKey || asked.current === unreadKey) return;
    asked.current = unreadKey;
    setReading(true);
    void screenPerson(node, (c) => void writeProfiles(c).then(onDone))
      .then((r) => setNoModel(!r.available))
      .finally(() => setReading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [node?.id, unreadKey]);

  if (!node) return null;
  const isOn = (m: Media) => choice[m.id] ?? suggested(m);
  const accept = p.media.filter(isOn).map((m) => m.id);
  const decline = p.media.filter((m) => !isOn(m)).map((m) => m.id);

  const confirm = async () => {
    setBusy(true);
    const r = await confirmPerson(node, accept, decline, (c, text) => writeProfiles(c, text)).catch(() => null);
    setBusy(false);
    onDone();
    if (!r) return onToast("That couldn't be saved");
    onToast(
      r.enrolled
        ? `${p.name} is enrolled — new photos they are in will be filed under their name`
        : `No photos of ${p.name} used for recognition`,
    );
  };

  return (
    <div className="mb-2.5 rounded-xl border border-emerald-400/30 bg-emerald-400/[0.06] p-3">
      <div className="mb-2.5 flex items-start gap-2.5">
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-emerald-400/15 text-emerald-300">
          <Icon.Users width={14} height={14} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[12.5px] font-semibold text-ink">
            {p.media.length} photo{p.media.length === 1 ? "" : "s"} of {p.name} not used for recognition yet
          </span>
          <span className="block text-[11.5px] leading-relaxed text-ink-muted">
            {reading
              ? "Reading them to see which ones show their face…"
              : noModel
                ? "No AI model is set up, so these haven't been checked — tick the ones that clearly show their face."
                : p.consent
                  ? `Tick the ones to use for recognising ${p.name}.`
                  : `Tick the ones to use for recognising ${p.name}. Confirming also switches their face recognition on.`}
          </span>
        </span>
      </div>

      <div className="mb-2.5 flex flex-wrap gap-2">
        {p.media.map((m) => {
          const on = isOn(m);
          const read = m.faceAsk?.read;
          const why = m.faceAsk?.why || (read ? READ_WORD[read] : "");
          const warn = read === "notface" || read === "group";
          return (
            <span key={m.id} className="w-[76px]">
              <button
                onClick={() => setChoice((c) => ({ ...c, [m.id]: !on }))}
                aria-pressed={on}
                aria-label={`${on ? "Don't use" : "Use"} this photo to recognise ${p.name}${why ? ` — ${why}` : ""}`}
                className={
                  "relative block w-full overflow-hidden rounded-lg outline-offset-2 transition " +
                  (on ? "outline outline-2 outline-emerald-400" : "outline outline-2 outline-transparent")
                }
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={m.src} alt={m.caption} loading="lazy" className="aspect-square w-full object-cover" />
                {on && (
                  <span className="absolute right-1 top-1 flex h-5 w-5 items-center justify-center rounded-full bg-emerald-400 text-[#04140e]">
                    <Icon.Check width={11} height={11} />
                  </span>
                )}
              </button>
              {why && (
                <span className={"mt-1 block text-[10px] leading-tight " + (warn ? "text-amber-300" : "text-ink-faint")}>
                  {why}
                </span>
              )}
            </span>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-2.5">
        <span className="min-w-[200px] flex-1 text-[11px] leading-relaxed text-ink-muted">{confirmSummary(p, accept)}</span>
        <span className="flex shrink-0 gap-1.5">
          <button
            onClick={() => setChoice(Object.fromEntries(p.media.map((m) => [m.id, false])))}
            disabled={busy || !accept.length}
            className="rounded-lg border border-line px-2.5 py-1.5 text-[11px] text-ink-muted transition hover:text-ink disabled:opacity-40"
          >
            None of them
          </button>
          <button
            onClick={() => void confirm()}
            disabled={busy || reading}
            className="rounded-lg bg-emerald-400 px-2.5 py-1.5 text-[11px] font-semibold text-[#04140e] transition hover:bg-emerald-300 disabled:opacity-40"
          >
            {busy ? "Saving…" : accept.length ? `Use ${accept.length} for recognition` : "Confirm"}
          </button>
        </span>
      </div>
    </div>
  );
}
