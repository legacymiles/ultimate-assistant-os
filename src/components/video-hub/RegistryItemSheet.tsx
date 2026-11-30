"use client";

// One registry entry: the clip that proves it and the owner's yes, then the
// direction, the evidence, and what it works with.

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { relativeTime } from "@/lib/utils";
import type { HubItem } from "@/lib/video-hub/catalog";
import { loadDeck, playableUrl, posterOf, proveWith, reg, testItem, useHub } from "@/lib/video-hub/client";
import { canApprove, compatOf, isTesting, statusOf, STATUS_NAME } from "@/lib/video-hub/registry";
import type { Recipe, RegEntry, VideoRecord } from "@/lib/video-hub/types";
import { Icon } from "../icons";
import { ENGINE_WORDS, MIN_PER_TEST, ownScreen, SYSTEM_WORD, testLive } from "./registryShared";
import { Btn, dayText, ItemArt, Poster, RegChip, Sheet, type PageProps } from "./ui";

interface Props extends Pick<PageProps, "flash" | "go"> {
  item: HubItem;
  onClose: () => void;
  onOpen: (id: string) => void;
}

const recipeFor = (item: HubItem): Recipe => (item.system === "workflow" ? { workflow: item.id, skills: [] } : item.system === "style" ? { style: item.id, skills: [] } : { skills: [item.id] });
const uses = (v: VideoRecord, id: string) => v.recipe.workflow === id || v.recipe.style === id || v.recipe.skills.includes(id);

export function ItemSheet({ item, onClose, onOpen, flash, go }: Props) {
  const entry = useHub((s) => s.registry.entries[item.id]);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => setAsking(false), [item.id]);
  const status = statusOf(entry);

  const act = async (action: string, done: string, extra: Record<string, unknown> = {}) => {
    setBusy(true);
    const r = await reg(action, item.id, extra);
    setBusy(false);
    flash(r.ok ? done : r.error, !r.ok);
    return r.ok;
  };

  return (
    <Sheet
      wide
      title={item.name}
      onClose={onClose}
      footer={
        asking ? (
          <>
            <span className="rg-ask">Remove {item.name} from the registry, with its tests and approval? This can&apos;t be undone.</span>
            <Btn tone="bad" disabled={busy} onClick={() => void act("forget", `${item.name} was removed.`).then((ok) => ok && onClose())}>
              Remove it
            </Btn>
            <Btn tone="ghost" onClick={() => setAsking(false)}>
              Keep it
            </Btn>
          </>
        ) : (
          <>
            <Btn
              disabled={status === "disabled"}
              onClick={() => {
                loadDeck({ recipe: recipeFor(item), prompt: "" });
                go("home");
              }}
            >
              Try it in the deck
            </Btn>
            {status === "approved" && (
              <Btn disabled={busy} onClick={() => void act("unapprove", `${item.name} is no longer approved.`)}>
                Remove approval
              </Btn>
            )}
            {status === "disabled" ? (
              <Btn disabled={busy} onClick={() => void act("disable", `${item.name} is switched on.`, { on: false })}>
                Switch on
              </Btn>
            ) : (
              <Btn disabled={busy} onClick={() => void act("disable", `${item.name} is switched off and out of your menus.`, { on: true })}>
                Disable
              </Btn>
            )}
            {item.source === "imported" && (
              <Btn tone="bad" onClick={() => setAsking(true)}>
                <Icon.Trash width={13} height={13} /> Remove
              </Btn>
            )}
          </>
        )
      }
    >
      <Body key={item.id} item={item} entry={entry} flash={flash} onOpen={onOpen} />
    </Sheet>
  );
}

function Body({ item, entry, flash, onOpen }: { item: HubItem; entry: RegEntry | undefined; flash: PageProps["flash"]; onOpen: (id: string) => void }) {
  const top = useRef<HTMLDivElement>(null);
  const imported = useHub((s) => s.registry.imported);
  const run = useHub((s) => s.tests.find((t) => t.id === item.id));
  const status = statusOf(entry);
  const live = Boolean(run && testLive(run));
  const elsewhere = !live && isTesting(entry);
  const checks = entry?.tests.find((t) => t.kind === "checks");
  const from = item.source === "imported" ? imported.find((i) => i.id === item.id) : undefined;

  // Moving to another entry from "Works with" starts at its top.
  useEffect(() => {
    top.current?.closest(".vh-sheet-b")?.scrollTo(0, 0);
  }, []);

  const stop = async () => {
    const r = await reg("stop", item.id);
    flash(r.ok ? "Marked as stopped." : r.error, !r.ok);
  };

  return (
    <div ref={top} className="rg-body">
      <div className="rg-id">
        <ItemArt item={item} className="rg-bigart" />
        <div>
          <RegChip status={status} />
          <p>{item.note || "No note written yet."}</p>
          <p className="vh-mut">
            {SYSTEM_WORD[item.system]} in {item.group} · {ENGINE_WORDS[item.engine]}
          </p>
        </div>
      </div>

      <ProofMoment item={item} entry={entry} flash={flash} live={live} />

      {status !== "disabled" && (
        <div className="rg-testline" aria-live="polite">
          {live ? (
            <span className="rg-running">
              <i className="vh-spin" aria-hidden /> {run!.note}
            </span>
          ) : elsewhere ? (
            <>
              <span className="vh-mut">A test started {relativeTime(entry!.testingSince!)} in another tab or on another device.</span>
              <Btn size="sm" onClick={() => void stop()}>
                Mark it stopped
              </Btn>
            </>
          ) : (
            <>
              <Btn size="sm" onClick={() => testItem(item)}>
                {entry?.tests.length ? "Test again" : "Test"}
              </Btn>
              <span className="vh-mut">{ownScreen(item) ? "Runs its checks. It renders on its own screen, so its proof is a video you made with it." : `Runs its checks, then renders 5 seconds on your PC. About ${MIN_PER_TEST} minutes.`}</span>
            </>
          )}
          {run?.phase === "failed" && <p className={`vh-note ${run.note.startsWith("Checks passed") ? "" : "is-bad"}`}>{run.note}</p>}
        </div>
      )}

      <Block title="Direction">
        <p className="rg-prompt">{item.prompt}</p>
        <p className="vh-mut">
          {from ? `From ${from.from}. Added ${dayText(from.addedAt)}.` : "Built into the Studio."}
          {item.token && ` Typed as ${item.token}.`}
        </p>
      </Block>

      <Block title="Checks">
        {checks ? (
          <>
            <ul className="rg-checks">
              {(checks.checks ?? []).map((c) => (
                <li key={c.name} className={c.ok ? "is-ok" : "is-bad"}>
                  {c.ok ? <Icon.Check width={14} height={14} /> : <Icon.Close width={14} height={14} />}
                  <span>{c.name}</span>
                  <em>{c.ok ? "Pass" : "Fail"}</em>
                  {c.note && <span className="vh-mut">{c.note}</span>}
                </li>
              ))}
            </ul>
            <p className="vh-mut">Ran {relativeTime(checks.at)}. Passing means it&apos;s complete enough to render, not that it works.</p>
          </>
        ) : (
          <p className="rg-none">Its checks haven&apos;t been run yet. Press Test.</p>
        )}
      </Block>

      <ExistingProof item={item} entry={entry} flash={flash} />
      <History entry={entry} />
      <Note item={item} entry={entry} flash={flash} />
      <Works item={item} onOpen={onOpen} />
    </div>
  );
}

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="rg-block" aria-label={title}>
      <h3>{title}</h3>
      {children}
    </section>
  );
}

// --- the proof and the yes -------------------------------------------------------

function ProofMoment({ item, entry, flash, live }: { item: HubItem; entry: RegEntry | undefined; flash: PageProps["flash"]; live: boolean }) {
  const videos = useHub((s) => s.videos);
  const renders = entry?.tests.filter((t) => t.kind === "render") ?? [];
  // A clip that failed the look is shown too: the owner may see what the check missed.
  const proof = renders.find((t) => t.ok && t.videoId) ?? renders.find((t) => t.videoId);
  const video = proof && videos.find((v) => v.id === proof.videoId);
  const failedSince = proof && renders[0] !== proof ? renders[0] : undefined;
  const status = statusOf(entry);
  const gate = canApprove(entry);

  const [src, setSrc] = useState<{ id: string; url: string | null } | null>(null);
  const [ready, setReady] = useState(false);
  const [broken, setBroken] = useState(false);
  const [busy, setBusy] = useState(false);
  const [calm] = useState(() => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  const id = video?.id;
  const key = video?.mediaKey;

  useEffect(() => {
    setReady(false);
    setBroken(false);
    setSrc(null);
    const v = useHub.getState().videos.find((x) => x.id === id);
    if (!v) return;
    let stop = false;
    let made: string | null = null;
    void playableUrl(v).then((url) => {
      if (stop) {
        if (url?.startsWith("blob:")) URL.revokeObjectURL(url);
        return;
      }
      made = url;
      setSrc({ id: v.id, url });
    });
    return () => {
      stop = true;
      if (made?.startsWith("blob:")) URL.revokeObjectURL(made);
    };
  }, [id, key]);

  const checksOk = Boolean(entry?.tests.find((t) => t.kind === "checks")?.ok);
  const approved = status === "approved";
  const why = approved
    ? ""
    : !gate.ok
      ? gate.why
      : !video
        ? "The clip that proved it is no longer in the library. Test it again, or use another video as proof."
        : src && !src.url
          ? "That clip is only on the device that made it, so it can't be watched here. Open Video Studio on that device."
          : broken
            ? "The clip wouldn't play here, so it can't be approved from this screen."
            : !ready
              ? "Loading the clip. You approve it once you can see it."
              : "";

  const approve = async () => {
    setBusy(true);
    const r = await reg("approve", item.id);
    setBusy(false);
    flash(r.ok ? `${item.name} is approved and in your menus.` : r.error, !r.ok);
  };

  const steps = [
    { done: checksOk, text: checksOk ? "Checks pass" : "Checks not passed" },
    { done: Boolean(proof?.ok && !failedSince), text: proof && !proof.ok ? "Clip made, but it didn't pass" : proof && !failedSince ? "Real clip made" : failedSince ? "Latest render failed" : "No real clip yet" },
    { done: approved, text: approved ? `You said yes ${dayText(entry!.approvedAt!)}` : "Your yes" },
  ];

  return (
    <section className={`rg-proof ${approved ? "is-yes" : ""}`} data-standout aria-label="Proof and approval">
      <div className="rg-screen">
        {src?.url && !broken ? (
          <video
            key={src.url}
            src={src.url}
            poster={video ? (posterOf(video) ?? undefined) : undefined}
            controls
            playsInline
            muted
            loop
            autoPlay={!calm}
            aria-label={`The clip that proves ${item.name}`}
            onLoadedData={() => setReady(true)}
            onError={() => setBroken(true)}
          />
        ) : (
          <div className="rg-noclip">
            {video && !src ? <i className="vh-spin" aria-hidden /> : <Icon.Film width={26} height={26} />}
            <p>{video ? (src ? why : "Loading the clip") : proof ? "The clip that proved it was removed from the library." : live ? "The clip shows here when the render finishes." : "No clip has been made with this yet."}</p>
          </div>
        )}
      </div>
      <ol className="rg-steps">
        {steps.map((s) => (
          <li key={s.text} className={s.done ? "is-done" : ""}>
            <i aria-hidden>{s.done && <Icon.Check width={11} height={11} />}</i>
            {s.text}
          </li>
        ))}
      </ol>
      <div className="rg-yes">
        <div>
          {proof && <p className="vh-num">{proof.detail}</p>}
          {failedSince && <p className="rg-bad">This is an earlier clip. The latest render failed: {failedSince.detail}</p>}
          {why && (
            <p className="rg-why" id="rg-why" aria-live="polite">
              {why}
            </p>
          )}
          {approved && <p className="rg-why">It&apos;s in your menus.</p>}
        </div>
        {!approved && (
          <Btn tone="hot" disabled={Boolean(why) || busy} aria-describedby={why ? "rg-why" : undefined} onClick={() => void approve()}>
            <Icon.Check width={14} height={14} /> {busy ? "Saving" : "Approve"}
          </Btn>
        )}
      </div>
    </section>
  );
}

function ExistingProof({ item, entry, flash }: { item: HubItem; entry: RegEntry | undefined; flash: PageProps["flash"] }) {
  const videos = useHub((s) => s.videos);
  const [busy, setBusy] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const made = useMemo(() => videos.filter((v) => uses(v, item.id)).sort((a, b) => b.createdAt.localeCompare(a.createdAt)), [videos, item.id]);
  const render = entry?.tests.find((t) => t.kind === "render");
  const current = render?.ok ? render.videoId : undefined;

  const use = async (v: VideoRecord) => {
    setBusy(v.id);
    const r = await proveWith(item, v);
    setBusy(null);
    const st = statusOf(useHub.getState().registry.entries[item.id]);
    flash(!r.ok ? r.error : st === "verified" || st === "approved" ? `"${v.title}" is now its proof. Watch it, then approve.` : `"${v.title}" is recorded, but its checks don't pass yet.`, !r.ok);
  };

  return (
    <Block title="Use an existing video as proof">
      <p className="vh-mut">{ownScreen(item) ? "This one renders on its own screen, so a video you made with it is the only way to prove it." : "A library video already made with this counts the same as a test render."}</p>
      {made.length === 0 ? (
        <p className="rg-none">No video in your library was made with {item.name} yet. Make one with it and it shows here.</p>
      ) : (
        <ul className="rg-proofs">
          {(all ? made : made.slice(0, 5)).map((v) => {
            const short = v.durationSec !== undefined && v.durationSec < 2;
            const unknown = !v.durationSec;
            return (
              <li key={v.id}>
                <Poster video={v} className="rg-thumb" />
                <span>
                  <b>{v.title}</b>
                  <em>
                    {dayText(v.createdAt)}
                    {v.durationSec ? `, ${v.durationSec.toFixed(1)} s` : ""}
                    {short ? ". Too short to prove anything" : unknown ? ". Length not known yet: open Video Studio on the device that made it" : ""}
                  </em>
                </span>
                {v.id === current ? (
                  <span className="rg-quiet">Its proof now</span>
                ) : (
                  <Btn size="sm" disabled={busy !== null || short || unknown} aria-label={`Use ${v.title} as proof`} onClick={() => void use(v)}>
                    {busy === v.id ? "Saving" : "Use as proof"}
                  </Btn>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {made.length > 5 && !all && (
        <Btn size="sm" tone="ghost" onClick={() => setAll(true)}>
          Show all {made.length}
        </Btn>
      )}
    </Block>
  );
}

// --- history and note ----------------------------------------------------------------

function History({ entry }: { entry: RegEntry | undefined }) {
  const tests = useMemo(() => [...(entry?.tests ?? [])].sort((a, b) => b.at.localeCompare(a.at)), [entry]);
  return (
    <Block title="Test history">
      {tests.length === 0 ? (
        <p className="rg-none">Nothing has been tested yet.</p>
      ) : (
        <ol className="rg-history">
          {tests.map((t) => (
            <li key={t.id} className={t.ok ? "is-ok" : "is-bad"}>
              <b>
                {t.kind === "checks" ? "Checks" : "Render"} {t.ok ? "passed" : "failed"}
              </b>
              <time dateTime={t.at}>
                {dayText(t.at)}, {relativeTime(t.at)}
              </time>
              <span>{t.detail}</span>
              {t.engine && <em>{t.engine}</em>}
            </li>
          ))}
        </ol>
      )}
    </Block>
  );
}

function Note({ item, entry, flash }: { item: HubItem; entry: RegEntry | undefined; flash: PageProps["flash"] }) {
  const saved = entry?.note ?? "";
  const [text, setText] = useState(saved);
  const [busy, setBusy] = useState(false);
  const last = useRef(saved);
  // Another device's note replaces this one only while nothing is half-typed here.
  useEffect(() => {
    setText((t) => (t === last.current ? saved : t));
    last.current = saved;
  }, [saved]);
  const save = async () => {
    setBusy(true);
    const r = await reg("note", item.id, { note: text });
    setBusy(false);
    flash(r.ok ? "Note saved." : r.error, !r.ok);
  };
  return (
    <Block title="Your note">
      <textarea className="vh-input" aria-label={`Your note on ${item.name}`} maxLength={600} value={text} onChange={(e) => setText(e.target.value)} placeholder="What you noticed, or what to avoid with it" />
      <div className="vh-row">
        <Btn size="sm" disabled={busy || text === saved} onClick={() => void save()}>
          {busy ? "Saving" : text === saved && saved ? "Saved" : "Save note"}
        </Btn>
      </div>
    </Block>
  );
}

// --- compatibility -------------------------------------------------------------------

const PAGE = 12;

function Works({ item, onOpen }: { item: HubItem; onOpen: (id: string) => void }) {
  const registry = useHub((s) => s.registry);
  const compat = useMemo(() => compatOf(item, registry.imported), [item, registry.imported]);
  const [query, setQuery] = useState("");
  const [cap, setCap] = useState(PAGE);
  const [avoidCap, setAvoidCap] = useState(6);

  const works = useMemo(() => {
    const q = query.trim().toLowerCase();
    const isApproved = (i: HubItem) => statusOf(registry.entries[i.id]) === "approved";
    return compat.works
      .filter((i) => !q || `${i.name} ${i.group} ${i.aliases.join(" ")}`.toLowerCase().includes(q))
      .sort((a, b) => Number(isApproved(b)) - Number(isApproved(a)));
  }, [compat, query, registry.entries]);

  return (
    <Block title="What it works with">
      <dl className="rg-dl">
        <dt>Models</dt>
        <dd>{compat.models.join(", ")}</dd>
        <dt>Tools</dt>
        <dd>{compat.tools.join(", ")}</dd>
      </dl>

      <div className="rg-sub">
        <h4>
          Works with <span className="vh-num">{compat.works.length}</span>
        </h4>
        <label className="vh-search">
          <Icon.Search width={13} height={13} />
          <input
            type="search"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setCap(PAGE);
            }}
            placeholder="Search"
            aria-label={`Search what ${item.name} works with`}
          />
        </label>
      </div>
      {works.length === 0 ? (
        <p className="rg-none">{query ? "None of them match that." : "Nothing else can share a clip with this one."}</p>
      ) : (
        <ul className="rg-withs">
          {works.slice(0, cap).map((i) => {
            const s = statusOf(registry.entries[i.id]);
            return (
              <li key={i.id}>
                <button type="button" onClick={() => onOpen(i.id)}>
                  <b>{i.name}</b>
                  <span>{SYSTEM_WORD[i.system]}</span>
                  <em className={`is-${s}`}>{STATUS_NAME[s]}</em>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {works.length > cap && (
        <Btn size="sm" tone="ghost" onClick={() => setCap(cap + 48)}>
          Show more ({works.length - cap} left)
        </Btn>
      )}

      <div className="rg-sub">
        <h4>
          Doesn&apos;t work with <span className="vh-num">{compat.avoid.length}</span>
        </h4>
      </div>
      {compat.avoid.length === 0 ? (
        <p className="rg-none">No known clashes.</p>
      ) : (
        <ul className="rg-avoid">
          {compat.avoid.slice(0, avoidCap).map(({ item: i, why }) => (
            <li key={i.id}>
              <button type="button" onClick={() => onOpen(i.id)}>
                {i.name}
              </button>
              <span>{why}</span>
            </li>
          ))}
        </ul>
      )}
      {compat.avoid.length > avoidCap && (
        <Btn size="sm" tone="ghost" onClick={() => setAvoidCap(compat.avoid.length)}>
          Show all {compat.avoid.length}
        </Btn>
      )}
    </Block>
  );
}
