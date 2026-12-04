"use client";

// ---------------------------------------------------------------------------
// Profiles › Face recognition — the inbox and the roster.
//
// Two halves, both of which also appear in the Photos tab (recall/photos/
// FaceRecognitionSection) so the answer is in both places the owner looks:
//
//   FaceInbox    photos sitting in people's profiles that recognition has not
//                been offered yet. Vision reads them first and ticks the clear
//                faces, the owner confirms, and that is the whole ceremony —
//                confirming switches the person's recognition on and pushes
//                the templates out. No second switch, no apply button.
//
//   FaceRoster   everyone recognition can currently name, with the reference
//                photos it compares against. The answer to "is it actually
//                looking for my son?", which until now could only be worked
//                out by opening each profile in turn.
// ---------------------------------------------------------------------------

import { useEffect, useMemo, useRef, useState } from "react";
import { Check, ScanFace, TriangleAlert, X } from "lucide-react";
import type { ProfilesStore } from "@/lib/profiles/useProfiles";
import type { Media, ProfileNode, ProfilesData } from "@/lib/profiles/types";
import { buildIdentities } from "@/lib/identity/registry";
import { confirmSummary, pending, suggested, type FaceRead, type PendingPerson } from "@/lib/identity/enroll";
import { confirmPerson, screenPerson, type Apply } from "@/lib/identity/inbox";
import { sweepPlan } from "@/lib/identity/sweepRun";
import { MediaTile } from "./bits";
import type { Nav } from "./views";

/** What each verdict means on the card, when vision did not write its own line. */
const READ_WORD: Record<FaceRead, string> = {
  face: "clear face",
  group: "more than one face",
  notface: "no face in it",
  unknown: "hard to read",
};

export interface InboxProps {
  data: ProfilesData;
  apply: Apply;
  toast: (text: string, undoId?: string) => void;
  /** Scope the inbox to one person — their own Face recognition settings. */
  nodeId?: string;
  /** Open a profile. Omitted in the Photos tab, which links out instead. */
  onOpen?: (id: string) => void;
}

/** Everyone with photos waiting on an answer. Renders nothing when the queue is empty. */
export function FaceInbox({ data, apply, toast, nodeId, onOpen }: InboxProps) {
  const queue = useMemo(() => pending(data).filter((p) => !nodeId || p.id === nodeId), [data, nodeId]);
  if (!queue.length) return null;
  return (
    <>
      {queue.map((p) => (
        <PersonQueue key={p.id} p={p} node={data.nodes[p.id]} apply={apply} toast={toast} onOpen={onOpen} />
      ))}
    </>
  );
}

function PersonQueue({
  p,
  node,
  apply,
  toast,
  onOpen,
}: {
  p: PendingPerson;
  node: ProfileNode | undefined;
  apply: Apply;
  toast: (text: string, undoId?: string) => void;
  onOpen?: (id: string) => void;
}) {
  // Only the owner's own ticks are stored. Everything else follows what vision
  // suggested, so a verdict that lands a second later moves the tick with it
  // and never un-ticks a photo the owner has touched.
  const [choice, setChoice] = useState<Record<string, boolean>>({});
  const [reading, setReading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [noModel, setNoModel] = useState(false);
  // One screening run per set of unread photos: the verdicts live on the
  // photos, so re-opening this screen must never pay for them again.
  const asked = useRef("");
  const unreadKey = p.media.filter((m) => !m.faceAsk?.read).map((m) => m.id).join(",");

  useEffect(() => {
    if (!node || !unreadKey || asked.current === unreadKey) return;
    asked.current = unreadKey;
    setReading(true);
    void screenPerson(node, apply)
      .then((r) => setNoModel(!r.available))
      .finally(() => setReading(false));
    // `apply` is a store method that changes identity on every render; keying
    // the run on the photos themselves is what stops an endless screening loop.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [node?.id, unreadKey]);

  if (!node) return null;
  const isOn = (m: Media) => choice[m.id] ?? suggested(m);
  const accept = p.media.filter(isOn).map((m) => m.id);
  const decline = p.media.filter((m) => !isOn(m)).map((m) => m.id);

  const confirm = async () => {
    setBusy(true);
    const r = await confirmPerson(node, accept, decline, apply).catch(() => null);
    setBusy(false);
    if (!r) return toast("That couldn't be saved");
    toast(
      r.enrolled
        ? `${p.name} is enrolled — Camera Autopilot is now looking for them in new photos`
        : `No photos of ${p.name} used for recognition`,
      "last",
    );
  };

  return (
    <div className="pf-fi">
      <div className="pf-fi-h">
        <span className="pf-fi-i" aria-hidden="true">
          <ScanFace />
        </span>
        <span className="pf-fi-t">
          <strong>
            {p.media.length} photo{p.media.length === 1 ? "" : "s"} of {p.name} not used for recognition yet
          </strong>
          <small>
            {reading
              ? "Reading them to see which ones show their face…"
              : noModel
                ? "No AI model is set up, so these haven't been checked — tick the ones that clearly show their face."
                : p.consent
                  ? `Tick the ones to use for recognising ${p.name}.`
                  : `Tick the ones to use for recognising ${p.name}. Confirming also switches their face recognition on.`}
          </small>
        </span>
        {onOpen ? (
          <button type="button" className="pf-btn" onClick={() => onOpen(p.id)}>
            Open profile
          </button>
        ) : null}
      </div>

      <div className="pf-pick-grid pf-fi-g">
        {p.media.map((m) => (
          <Candidate
            key={m.id}
            m={m}
            on={isOn(m)}
            name={p.name}
            onToggle={() => setChoice((c) => ({ ...c, [m.id]: !isOn(m) }))}
          />
        ))}
      </div>

      <div className="pf-fi-f">
        <span className="pf-sub">{confirmSummary(p, accept)}</span>
        <span className="pf-fi-b">
          <button
            type="button"
            className="pf-btn"
            disabled={busy || !accept.length}
            onClick={() => setChoice(Object.fromEntries(p.media.map((m) => [m.id, false])))}
          >
            None of them
          </button>
          <button type="button" className="pf-btn go" disabled={busy || reading} onClick={() => void confirm()}>
            {busy ? "Saving…" : accept.length ? `Use ${accept.length} for recognition` : "Confirm"}
          </button>
        </span>
      </div>
    </div>
  );
}

function Candidate({ m, on, onToggle, name }: { m: Media; on: boolean; onToggle: () => void; name: string }) {
  const read = m.faceAsk?.read;
  const why = m.faceAsk?.why || (read ? READ_WORD[read] : "");
  const warn = read === "notface" || read === "group";
  return (
    <span className="pf-fi-c">
      <button
        type="button"
        className={`pf-pick-t${on ? " on" : ""}`}
        aria-pressed={on}
        aria-label={`${on ? "Don't use" : "Use"} this photo to recognise ${name}${why ? ` — ${why}` : ""}`}
        onClick={onToggle}
      >
        <MediaTile m={m} />
        {on ? (
          <span className="pf-pick-ok">
            <Check />
          </span>
        ) : null}
      </button>
      {why ? (
        <small className={`pf-fi-w${warn ? " warn" : ""}`}>
          {warn ? <TriangleAlert aria-hidden="true" /> : null}
          {why}
        </small>
      ) : null}
    </span>
  );
}

/** Everyone face recognition can name right now, and what it compares against. */
export function FaceRoster({ store, nav, faces }: { store: ProfilesStore; nav: Nav; faces: Record<string, string[]> }) {
  const cards = useMemo(() => buildIdentities(store.data), [store.data]);
  const live = cards.filter((c) => c.enrolled);
  const waiting = cards.filter((c) => !c.enrolled && (c.consent || c.refCount > 0));
  if (!cards.length) return null;
  return (
    <div className="pf-fr">
      {live.length ? (
        live.map((c) => (
          <button key={c.id} type="button" className="pf-fr-row" onClick={() => nav.open({ t: "node", id: c.id })}>
            <span className="pf-fr-faces">
              {(faces[c.id] ?? []).slice(0, 4).map((src, i) => (
                // eslint-disable-next-line @next/next/no-img-element
                <img key={i} src={src} alt="" />
              ))}
              {!(faces[c.id] ?? []).length ? <i className="pf-fr-blank" aria-hidden="true" /> : null}
            </span>
            <span className="pf-fr-n">
              <strong>{c.name}</strong>
              <small>
                {c.refCount} reference photo{c.refCount === 1 ? "" : "s"}
                {c.path.includes("›") ? ` · ${c.path}` : ""}
              </small>
            </span>
            <span className="pf-status ok">
              <i />
              Being looked for
            </span>
          </button>
        ))
      ) : (
        <p className="pf-empty">Nobody is being recognised yet. Add a few photos to someone&apos;s profile and confirm them above.</p>
      )}
      {waiting.map((c) => (
        <button key={c.id} type="button" className="pf-fr-row" onClick={() => nav.open({ t: "node", id: c.id })}>
          <span className="pf-fr-faces">
            <i className="pf-fr-blank" aria-hidden="true" />
          </span>
          <span className="pf-fr-n">
            <strong>{c.name}</strong>
            <small>{c.consent ? "Switched on, but no photo confirmed yet" : `${c.refCount} photo${c.refCount === 1 ? "" : "s"} marked, recognition switched off`}</small>
          </span>
          <span className="pf-status">
            <i />
            Not yet
          </span>
        </button>
      ))}
    </div>
  );
}

/** A line on a person's page when photos of them are waiting to be confirmed. */
export function FacePendingBanner({ data, nodeId, onGo }: { data: ProfilesData; nodeId: string; onGo: () => void }) {
  const q = useMemo(() => pending(data).find((p) => p.id === nodeId), [data, nodeId]);
  if (!q) return null;
  return (
    <button type="button" className="pf-fi-banner" onClick={onGo}>
      <ScanFace aria-hidden="true" />
      <span>
        <strong>
          {q.media.length} photo{q.media.length === 1 ? "" : "s"} of {q.name} aren&apos;t used for face recognition yet
        </strong>
        <small>Confirm which show their face and Jarvis will start looking for them in new pictures.</small>
      </span>
      <em>Review</em>
    </button>
  );
}

/** Jarvis-wide count, for a badge. */
export function useFaceQueue(data: ProfilesData): PendingPerson[] {
  return useMemo(() => pending(data), [data]);
}

/**
 * The back catalogue, from the Profiles side.
 *
 * Enrolling somebody only points Camera Autopilot at NEW photos; the pictures
 * already filed were triaged when nobody knew that face. The run itself lives
 * in the Photos tab, where the library is — this is the line that tells the
 * owner it is worth going, with the number that makes it worth going.
 */
export function FaceSweepNote({ cards }: { cards: { id: string; name: string }[] }) {
  const [counts, setCounts] = useState<{ name: string; n: number }[]>([]);
  const key = cards.map((c) => c.id).join(",");
  useEffect(() => {
    let live = true;
    void (async () => {
      const out: { name: string; n: number }[] = [];
      for (const c of cards) {
        const { counts: n } = await sweepPlan(c.id);
        if (n.checkable > 0) out.push({ name: c.name, n: n.checkable });
      }
      if (live) setCounts(out);
    })();
    return () => {
      live = false;
    };
    // Keyed on who is enrolled, not on the array's identity, which changes every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  if (!counts.length) return null;
  const total = counts.reduce((n, c) => n + c.n, 0);
  return (
    <div className="pf-field" style={{ alignItems: "flex-start", flexWrap: "wrap" }}>
      <span>
        Photos already in the library
        <small>
          {total} picture{total === 1 ? "" : "s"} have never been checked for{" "}
          {counts.length === 1 ? counts[0].name : `${counts.length} of these people`}. Enrolling only points Camera
          Autopilot at new photos — the back catalogue is a separate look, one AI call per picture, and it runs in Photos.
        </small>
      </span>
      <a className="pf-btn" href="/apps/jarvis#photos">
        Look through them
      </a>
    </div>
  );
}
