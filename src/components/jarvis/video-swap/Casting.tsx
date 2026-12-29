"use client";

// ---------------------------------------------------------------------------
// "The line-up" — the owner's pick of 2026-12-29, and the ONE screen Custom
// Video Swap has.
//
// It is rendered in two shells and nowhere else: as a sheet over any chat
// (CastingSheet) and as the app's own page (VideoSwap). The owner asked for
// exactly this on 2026-12-29 — "i just wanted the pop up from the chat and the
// app to look the same … if u want to redesign just make sure both are the
// same" — so there is no second stylesheet and no second set of panels to drift
// apart. A change here changes both, because there is only one of them.
//
// It opens over ANY of their chats the moment a sentence asks to recast a clip
// (src/lib/studio/video-swap/casting.ts decides, once, for every door). What
// they see: everyone in the clip standing in one row, in the order they appear
// left to right, and directly underneath each one, who they become.
//
// Why the top row is a real photograph and not a label: the first three
// directions were rejected with "i want to see people who will be swapping side
// by side", and they were rejected because the person FROM the video was only a
// name. So the top face is `person.crop` — the face cut out of the clip's own
// frame by the engine — and the bottom is `person.image`, who goes in. Same
// frame, same size, same light, or the comparison is a lie.
//
// The engine underneath is the app's own (useVideoSwap): one draft, one
// pipeline, one In Queue job. This sheet is a second VIEW of Custom Video Swap,
// never a second copy of it.
//
// The chat strip at the bottom is the ONE harness (JarvisChatPane, lane
// "swap"), which is also where the LLM dropdown comes from — the owner's ask of
// the same day: "make sure the univeral jarvis harnes is connected it should
// have llm drop down menu etc".
//
// `page` is the only difference between the two shells, and it only ever ADDS
// what a full screen has room for: marking a face on the frame, trimming, the
// five render stages written out, and the earlier swaps. Nothing is styled
// differently, nothing is laid out differently.
// ---------------------------------------------------------------------------

import "./casting.css";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { JarvisChatPane } from "../../jarvis-chat/JarvisChatPane";
import { Icon } from "../../icons";
import { reportCaught } from "@/lib/site-errors/client";
import { filmstrip, formatTime } from "@/lib/studio/video-swap/frame";
import {
  MAX_PEOPLE,
  SWAP_FOLDER,
  blankPerson,
  humanMinutes,
  leftToRight,
  sideOf,
} from "@/lib/studio/video-swap/plan";
import { MAX_CAST, castSays, isCast, nameFromFile, roleName, seedIsEmpty, type CastSlot } from "@/lib/studio/video-swap/intent";
import { heardLine, list, type CastingAsk, type CastingPersona } from "@/lib/studio/video-swap/casting";
import { useVideoSwap, type SwapSeed } from "@/lib/studio/video-swap/useVideoSwap";
import { vsFonts } from "./fonts";
import { SwapJob } from "./SwapJob";

const CIRCLED = ["①", "②", "③", "④"];

/** The other doors the owner can call by name, offered where they named this one. */
const OTHER_DOORS = [
  { id: "gflow", name: "gflow", what: "stills", href: "" },
  { id: "seedance-studio", name: "Music Video Studio", what: "song to film", href: "/apps/seedance-studio" },
  { id: "workflow-maker", name: "Workflow Maker", what: "build a flow", href: "/apps/workflow-maker" },
];

export interface CastingProps {
  ask: CastingAsk;
  /** The clip and pictures from the turn that opened it. */
  files?: File[];
  personas: CastingPersona[];
  /** Closing a sheet. The app's own page has nothing to close, so it passes none. */
  onClose?: () => void;
  /** Where a job goes when the PC is off. The app's own folder by default. */
  queueFolder?: string;
  /**
   * The app's own page rather than a sheet over a chat. It only ever ADDS what a
   * full screen has room for — marking, the stages, earlier swaps, the render
   * view.
   */
  page?: boolean;
  /**
   * A card picked in the Studio composer, with its uploads already on it. It
   * comes in here rather than being started by the page, so there is one hook
   * and not two: a draft started on another copy of the engine would never
   * reach the screen drawing this one.
   */
  swapSeed?: SwapSeed | null;
}

export function Casting({ ask, files = [], personas, onClose, queueFolder = SWAP_FOLDER, page = false, swapSeed = null }: CastingProps) {
  const swap = useVideoSwap();
  const { loadDraft, setClip, patchPerson, patchScene, setSceneImage, setPersonImage, markFrame, send } = swap;
  const { draft, clip, meta, still } = swap;

  // The names live here. The render plan has no room for them — a SwapPerson is
  // a mark and two pictures — and giving every person in the clip a name they
  // can change was the owner's own ask ("it will show the names of the people u
  // are adding or make up names users can change").
  const [cast, setCast] = useState<CastSlot[]>(ask.seed.cast);
  const [menu, setMenu] = useState(false);
  const [strip, setStrip] = useState<string[]>([]);
  const [frame, setFrame] = useState(0);
  const [sending, setSending] = useState(false);
  const [openFailed, setOpenFailed] = useState("");
  const [scrolled, setScrolled] = useState(false);
  const [marking, setMarking] = useState(false);
  const scroller = useRef<HTMLDivElement | null>(null);
  const plate = useRef<HTMLDivElement | null>(null);
  const started = useRef(false);

  // The sentence IS the opening state, so it is loaded whole rather than
  // patched onto whatever the engine had saved from last time — otherwise the
  // sheet opens on an old cast and the owner's words change nothing, which is
  // the failure the owner has already reported twice ("a pick must change the
  // thing"). loadDraft keeps the ids the names in `cast` are keyed to.
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const video = files.find((f) => f.type.startsWith("video/")) ?? null;
    // Opening the app is not a job. Its seed is a blank draft, and loading that
    // would wipe whatever the owner had already marked — mark two people,
    // refresh, line-up empty. A sentence always carries something, so it loads.
    if (!video && seedIsEmpty(ask.seed)) return;
    void (async () => {
      try {
        await loadDraft(ask.seed.draft, video);
        // A photo on the same turn is the first character going in, unless the
        // sentence already put a persona's picture there.
        const picture = files.find((f) => f.type.startsWith("image/"));
        const first = ask.seed.draft.people[0];
        if (picture && first && !ask.seed.cast.some((c) => c.image)) {
          await setPersonImage(first.id, picture);
        }
      } catch (e) {
        reportCaught(e, "custom-video-swap/casting-open");
        setOpenFailed(e instanceof Error ? e.message : "The clip wouldn't open.");
      }
    })();
  }, [files, ask, loadDraft, setPersonImage]);

  // A Studio card picked with its uploads on it. Same engine, so what it starts
  // is what the line-up below draws.
  const seededAt = useRef<number | null>(null);
  const { startFromSeed } = swap;
  useEffect(() => {
    if (!swapSeed || seededAt.current === swapSeed.nonce) return;
    seededAt.current = swapSeed.nonce;
    started.current = true; // the card IS the opening; don't also load the ask
    void startFromSeed(swapSeed);
  }, [swapSeed, startFromSeed]);

  // The filmstrip, for picking which frame is the preview the whole sheet reads
  // from. Eight frames, drawn in the browser from the clip already in the tab.
  useEffect(() => {
    if (!clip) return setStrip([]);
    let alive = true;
    filmstrip(clip.url, 8, 160)
      .then((f) => alive && setStrip(f))
      .catch((e) => reportCaught(e, "custom-video-swap/filmstrip"));
    return () => {
      alive = false;
    };
  }, [clip]);

  // Fade the right edge only while there is more line-up to scroll to.
  const onScroll = useCallback(() => {
    const el = scroller.current;
    if (el) setScrolled(el.scrollWidth - el.clientWidth - el.scrollLeft > 6);
  }, []);
  useEffect(() => {
    onScroll();
    window.addEventListener("resize", onScroll);
    return () => window.removeEventListener("resize", onScroll);
  }, [onScroll, cast.length]);

  // The clip's people in the order they stand in the frame — left to right is
  // how the owner refers to them ("the one on the left"), so it is the order the
  // row is drawn in, not the order they were added.
  const ordered = useMemo(() => {
    const people = leftToRight(draft.people);
    return people.map((p, i) => {
      const slot = cast.find((c) => c.id === p.id) ?? { ...p, name: roleName("", i), asName: "", personaId: "", nameWasMadeUp: true };
      return { ...slot, ...p, name: slot.name, asName: slot.asName, personaId: slot.personaId, nameWasMadeUp: slot.nameWasMadeUp };
    });
  }, [draft.people, cast]);

  // Somebody can only really be swapped when BOTH halves are there: a mark on
  // the frame saying WHICH person in the clip they are, and a picture of who
  // goes in. A name alone renders nothing — the brief comes out "Swap: none"
  // while two chairs read "cast". Measured live on 2026-12-29: Make it filed a
  // background-only job with Brandy and Kiara sitting in the line-up, which is
  // the owner telling something and nothing changing.
  const unfinished = useMemo(
    () =>
      ordered
        .filter((p) => (p.asName.trim() || p.personaId) && (!p.image || p.x < 0 || p.y < 0))
        .map((p) => p.asName.trim() || p.name),
    [ordered],
  );

  const doneCount = ordered.filter(isCast).length;
  const tooMany = ordered.filter((c) => c.image || c.asName).length > MAX_PEOPLE;
  const canMake = Boolean(clip && meta) && (doneCount > 0 || (draft.scene.mode === "replace" && Boolean(draft.scene.image || draft.scene.prompt.trim())));

  const rename = (id: string, name: string) => setCast((c) => withSlot(c, ordered, id, { name, nameWasMadeUp: false }));
  const renameAs = (id: string, asName: string) => {
    setCast((c) => withSlot(c, ordered, id, { asName }));
    // The pair in the owner's own words is what the PC reads out of the brief.
    const who = ordered.find((p) => p.id === id);
    patchPerson(id, { note: asName && who ? `${who.name} → ${asName}` : "" });
  };

  /** Tap a persona (or drop one) into the first chair still waiting. */
  const castPersona = useCallback(
    async (p: CastingPersona, onId?: string) => {
      const target = onId ?? ordered.find((s) => !s.asName)?.id ?? "";
      if (!target) return;
      setCast((c) => withSlot(c, ordered, target, { asName: p.name, personaId: p.id }));
      const who = ordered.find((s) => s.id === target);
      patchPerson(target, { note: who ? `${who.name} → ${p.name}` : p.name });
      if (p.avatar) {
        try {
          const blob = await (await fetch(p.avatar)).blob();
          await setPersonImage(target, blob);
        } catch (e) {
          reportCaught(e, "custom-video-swap/persona-picture");
        }
      }
    },
    [ordered, patchPerson, setPersonImage],
  );

  // Marking a face used to live only in the app, so the sheet could do no more
  // than say "Mark them on the frame" and send the owner to another screen —
  // the round trip that made a sentence unable to finish a cast. The frame is
  // right here in both shells, so the mark happens here in both.
  const tapFrame = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!marking || !still) return;
    const img = plate.current?.querySelector("img");
    if (!img) return;
    // The still is letterboxed inside the plate, so the tap is mapped into the
    // PICTURE, not into the box around it.
    const box = img.getBoundingClientRect();
    const ratio = img.naturalWidth / img.naturalHeight;
    const wide = box.width / box.height > ratio;
    const w = wide ? box.height * ratio : box.width;
    const h = wide ? box.height : box.width / ratio;
    const x = (e.clientX - (box.left + (box.width - w) / 2)) / w;
    const y = (e.clientY - (box.top + (box.height - h) / 2)) / h;
    if (x < 0 || x > 1 || y < 0 || y > 1) return;
    void swap.tap(Math.round(x * 1000) / 1000, Math.round(y * 1000) / 1000);
  };

  /**
   * The clip, from a drop or the picker.
   *
   * Without this the app's own page said "drop one in the chat below" and had
   * no other way in — the first step of the job, hidden behind a chat attach
   * button. A sheet opened by a sentence usually arrives with its clip, but
   * when it doesn't it was the same dead end.
   */
  const takeClip = useCallback(
    async (file: File | null | undefined) => {
      if (!file || !file.type.startsWith("video/")) return;
      try {
        await setClip(file);
      } catch (e) {
        reportCaught(e, "custom-video-swap/casting-clip");
        setOpenFailed(e instanceof Error ? e.message : "That clip wouldn't open.");
      }
    },
    [setClip],
  );

  /** Turn marking on and put the frame where the owner can see it. */
  const startMarking = () => {
    setMarking(true);
    plate.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  };

  const addSlot = () => {
    const next = blankPerson();
    setCast((c) => [...c, { ...next, name: roleName("", c.length), asName: "", personaId: "", nameWasMadeUp: true }]);
    swap.addPerson();
  };

  const make = async () => {
    setSending(true);
    try {
      await send();
      // A sheet gets out of the way once the job is filed; the app's own page
      // has nowhere to go — the engine moves it to the render view itself.
      onClose?.();
    } catch (e) {
      reportCaught(e, "custom-video-swap/casting-make");
    } finally {
      setSending(false);
    }
  };

  const usedIds = new Set(ordered.map((o) => o.personaId).filter(Boolean));
  const keepBg = draft.scene.mode === "keep";

  // The SAME body, in a sheet or on a page. Only the outermost two elements and
  // the dialog roles differ; everything from <header> down is one piece of
  // markup wearing one stylesheet, which is what "make sure both are the same"
  // has to mean if it is to stay true next month.
  const shell = page
    ? { className: `cs cs-page ${vsFonts}`, role: undefined, modal: undefined }
    : { className: `cs ${vsFonts}`, role: "dialog" as const, modal: true };

  // The render view belongs to THIS component, because it belongs to THIS
  // hook. Letting the page hold its own useVideoSwap() gave the screen two
  // separate states: Make it filed the job and moved one of them to "job",
  // while the one deciding what to draw still said "compose" — so pressing the
  // button looked like it did nothing.
  if (page && swap.view === "job") {
    return (
      <section className={`cs cs-page ${vsFonts}`}>
        <div className="cs-sheet">
          <header className="cs-jobtop">
            <button type="button" className="cs-alt" onClick={() => swap.backToCompose()}>
              <Icon.ArrowLeft width={12} height={12} aria-hidden /> The line-up
            </button>
            <h1 id="cs-title">Custom Video Swap</h1>
            {swap.swaps.length > 0 && <SwapsMenu swap={swap} />}
          </header>
          <SwapJob swap={swap} />
        </div>
      </section>
    );
  }

  return (
    <section className={shell.className} role={shell.role} aria-labelledby="cs-title" aria-modal={shell.modal}>
      <div className="cs-sheet">
        {onClose && (
          <button type="button" className="cs-x" onClick={onClose} aria-label="Close the casting sheet">
            <Icon.Close width={14} height={14} aria-hidden />
          </button>
        )}

        {/* While marking, the header gives the whole width to the frame: a face
            cannot be tapped on a 220px thumbnail, and a cropped one hides the
            people standing at the edges of the shot. */}
        <header className={`cs-head ${marking ? "is-marking" : ""}`}>
          <div>
            <h1 id="cs-title">Custom Video Swap</h1>
            {ask.because && <div className="cs-rec">recognised from “{ask.because}”</div>}

            <div className="cs-tools">
              <button
                type="button"
                className="cs-cmd"
                aria-haspopup="true"
                aria-expanded={menu}
                onClick={() => setMenu((m) => !m)}
              >
                <kbd>Switch</kbd>
                <span>
                  gflow · Music Video Studio · <b>Custom Video Swap</b>
                </span>
              </button>
              {menu && (
                <div className="cs-menu">
                  {OTHER_DOORS.map((d) => (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => {
                        setMenu(false);
                        if (d.href) window.location.assign(d.href);
                      }}
                    >
                      {d.name}
                      <em>{d.what}</em>
                    </button>
                  ))}
                  <button type="button" onClick={() => setMenu(false)}>
                    Custom Video Swap <em>open now</em>
                  </button>
                </div>
              )}
            </div>

            <p className="cs-heard">{heardLine(ask.seed)}</p>
          </div>

          <div className="cs-clip">
            <div
              className={`cs-plate ${marking ? "is-marking" : ""}`}
              // The frame's own shape, so `contain` fills the box exactly and
              // leaves no bars. That is what makes a pin's "30% across" mean
              // 30% across the PICTURE — the same number the PC is sent.
              style={meta ? { aspectRatio: `${meta.width} / ${meta.height}` } : undefined}
              ref={plate}
              onClick={tapFrame}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                void takeClip(e.dataTransfer.files?.[0]);
              }}
              role={marking ? "button" : undefined}
              aria-label={marking ? "Tap each person you want to replace" : undefined}
            >
              {still ? (
                <img src={still} alt="The frame this swap is marked on" />
              ) : clip ? (
                <video src={clip.url} muted playsInline preload="metadata" />
              ) : (
                <label className="cs-drophere">
                  <input
                    type="file"
                    accept="video/*"
                    className="sr-only"
                    onChange={(e) => void takeClip(e.target.files?.[0])}
                  />
                  <b>Choose the clip</b>
                  <em>or drop it here — the video the motion comes from</em>
                </label>
              )}
              {/* Where each person stands, so the frame and the row below it are
                  visibly the same people. The number is the one on their chair. */}
              {still &&
                ordered.map((p, i) =>
                  p.x >= 0 && p.y >= 0 ? (
                    <b
                      key={p.id}
                      className={`cs-pin ${isCast(p) ? "ok" : ""}`}
                      style={{ left: `${p.x * 100}%`, top: `${p.y * 100}%` }}
                      aria-hidden
                    >
                      {i + 1}
                    </b>
                  ) : null,
                )}
              {marking && <span className="cs-tapme">Tap each person you want to replace</span>}
            </div>
            {still && (
              <button
                type="button"
                className={`cs-mark ${marking ? "on" : ""}`}
                aria-pressed={marking}
                onClick={() => setMarking((m) => !m)}
              >
                {marking ? "Done marking" : "Mark people on the frame"}
              </button>
            )}
            <div className="cs-meta mono">
              {meta ? (
                <>
                  {meta.name}
                  <br />
                  {formatTime(meta.duration)} · {meta.width}×{meta.height}
                </>
              ) : (
                "waiting for the clip"
              )}
            </div>
            {strip.length > 0 && (
              <>
                <div className="cs-film">
                  {strip.map((src, i) => (
                    <button
                      key={i}
                      type="button"
                      className={`cs-fr ${frame === i ? "on" : ""}`}
                      aria-pressed={frame === i}
                      aria-label={`Use frame ${i + 1} as the preview`}
                      onClick={() => {
                        setFrame(i);
                        if (meta) void markFrame((meta.duration * (i + 0.5)) / strip.length);
                      }}
                    >
                      <img src={src} alt="" />
                    </button>
                  ))}
                </div>
                <label>tap a frame to choose the preview</label>
              </>
            )}
          </div>
        </header>

        <div className="cs-castbar">
          <h2>The line-up</h2>
          <p>{ordered.some((o) => o.nameWasMadeUp) ? "names we made up — change any of them" : "tap a name to change it"}</p>
          <p className="mono">
            {doneCount} of {ordered.length} cast · {MAX_CAST} people maximum
          </p>
        </div>

        <div className={`cs-lineup ${scrolled ? "more-right" : ""}`}>
          <div className="cs-gut">
            <span className="g1">
              In the video<small>left to right</small>
            </span>
            <span className="g2">
              Going in<small>who they become</small>
            </span>
          </div>
          <div className="cs-scroller" ref={scroller} onScroll={onScroll}>
            <div className="cs-row">
              {ordered.map((p, i) => (
                <Column
                  key={p.id}
                  person={p}
                  index={i}
                  still={still}
                  onRename={rename}
                  onRenameAs={renameAs}
                  onPicture={(file) => {
                    void setPersonImage(p.id, file);
                    // One gesture, not two: a photo that arrives without a name
                    // takes one from its file name, unless the chair is already
                    // named or the file is just a camera's own IMG_4821.
                    const slot = ordered.find((o) => o.id === p.id);
                    const guess = slot?.asName.trim() ? "" : nameFromFile(file.name);
                    if (guess) setCast((c) => withSlot(c, ordered, p.id, { asName: guess }));
                  }}
                  onDropPersona={(id) => {
                    const found = personas.find((q) => q.id === id);
                    if (found) void castPersona(found, p.id);
                  }}
                />
              ))}
              {ordered.length < MAX_CAST && (
                <div className="cs-col is-extra" style={{ "--i": ordered.length } as React.CSSProperties}>
                  <div className="cs-tface cs-walk">
                    <button type="button" className="cs-more" onClick={addSlot}>
                      + someone else
                      <br />
                      in the shot
                    </button>
                  </div>
                  <div className="cs-tname cs-walk">
                    <small>{MAX_CAST} is the maximum</small>
                  </div>
                  <div className="cs-band">
                    <i className="cs-drop" />
                    <span className="mono">{CIRCLED[ordered.length]} becomes</span>
                  </div>
                  <div className="cs-bface cs-walk">
                    <div className="cs-later" />
                  </div>
                  <div className="cs-bname cs-walk">
                    <small>opens when {CIRCLED[ordered.length]} is picked</small>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {tooMany && (
          <p className="cs-note">
            {ordered.filter((c) => c.image || c.asName).length} people are cast. One frame edit masks {MAX_PEOPLE} cleanly — the
            {" "}
            {ordered.length > MAX_PEOPLE ? "last one" : "extra one"} may come back soft. Nothing is dropped; this is just so you
            know before it renders.
          </p>
        )}

        <div className="cs-lower">
          <div>
            <h3>Your personas</h3>
            <p className="cs-hint">
              {personas.length ? "Drag a face onto an empty chair, or tap it." : "No personas yet — Personas Studio is where they live."}
            </p>
            <div className="cs-people">
              {personas.slice(0, 8).map((p) => {
                const used = usedIds.has(p.id);
                const at = ordered.findIndex((o) => o.personaId === p.id);
                return (
                  <button
                    key={p.id}
                    type="button"
                    className={`cs-pp ${used ? "used" : ""}`}
                    draggable={!used}
                    aria-disabled={used}
                    onDragStart={(e) => e.dataTransfer.setData("text/persona", p.id)}
                    onClick={() => !used && void castPersona(p)}
                  >
                    <span className="cs-mini">
                      {p.avatar ? <img src={p.avatar} alt="" /> : p.name.slice(0, 1).toUpperCase()}
                    </span>
                    <span className="cs-pn">{p.name}</span>
                    {p.username && <span className="mono cs-hd">@{p.username}</span>}
                    <span className="cs-tag">{used ? `already in ${CIRCLED[at] ?? ""}` : "tap to cast"}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className={keepBg ? "cs-kept" : ""}>
            <h3>The world</h3>
            <p className="cs-hint">What stands behind them.</p>
            <label className="cs-bg">
              {draft.scene.image && <img src={draft.scene.image} alt="" />}
              <b>{draft.scene.image ? "Change the background" : "Drop a background image"}</b>
              <input
                type="file"
                accept="image/*"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void setSceneImage(f);
                }}
              />
            </label>
            <textarea
              className="cs-words"
              rows={2}
              aria-label="Describe the new background"
              placeholder="rooftop at golden hour, city lights behind her"
              value={draft.scene.prompt}
              onChange={(e) => patchScene({ prompt: e.target.value, mode: "replace" })}
            />
            <button
              type="button"
              className="cs-sw"
              role="switch"
              aria-checked={keepBg}
              onClick={() => patchScene({ mode: keepBg ? "replace" : "keep" })}
            >
              <i />
              Keep the original background
            </button>
          </div>
        </div>

        {/* The ONE harness. Not a second chat loop: words out through askJarvis,
            steps and gates back through liveChat, In Queue when the PC is off —
            and the model dropdown the owner asked for comes with it. */}
        <div className="cs-chat">
          <div className="cs-chat-head">
            <h3>Say the change</h3>
            <p>“Brandy is the one on the left” · “put them on a rooftop”</p>
          </div>
          <div className="cs-pane">
            <JarvisChatPane
              purpose="swap"
              queueFolder={queueFolder}
              accent="#2f6b46"
              brainWhenAlone
              shell={false}
              // The clip panel says "drop one in the chat below and it lands
              // here", so it has to. onSent is the harness's own door for a page
              // MIRRORING a turn: it cannot change, stop or answer the turn, so
              // this is not a second chat loop — the same words still go to the
              // agent and still gate exactly as before.
              onSent={(turn) => {
                const video = turn.files.find((f) => f.type.startsWith("video/"));
                if (video) void setClip(video);
                const picture = turn.files.find((f) => f.type.startsWith("image/"));
                const waiting = ordered.find((p) => !p.image);
                if (picture && waiting) void setPersonImage(waiting.id, picture);
              }}
            />
          </div>
        </div>

        {(swap.error || openFailed) && (
          <div className="cs-err" role="alert">
            <p>{swap.error || openFailed}</p>
            <button
              type="button"
              onClick={() => {
                swap.setError(null);
                setOpenFailed("");
              }}
            >
              Try again
            </button>
            {!page && (
              <button type="button" onClick={() => window.location.assign("/apps/custom-video-swap")}>
                Open the full app
              </button>
            )}
          </div>
        )}

        {page && swap.stages.length > 0 && (
          <ol className="cs-stages" aria-label="What your PC will do">
            {swap.stages.map((st) => (
              <li key={st.id} className={st.on ? "" : "off"}>
                <b>{st.label}</b>
                <span className="mono">
                  {st.on ? `${st.engine} · ≈ ${humanMinutes(st.minutes)}` : "not needed"}
                </span>
              </li>
            ))}
          </ol>
        )}

        <footer className="cs-foot">
          <span className="mono">
            {clip && meta ? `≈ ${humanMinutes(swap.minutes)} on your PC` : "add the clip for a time"}
          </span>
          <p>Viggle swaps the people, H3 builds the new world, then they&rsquo;re composited.</p>
          {unfinished.length > 0 && (
            <p className="cs-warn">
              {list(unfinished)} {unfinished.length === 1 ? "is" : "are"} named but not cut out yet, so this run would
              change the world around them and leave the people as they are.{" "}
              <button type="button" onClick={startMarking}>
                Mark them on the frame
              </button>
            </p>
          )}
          {onClose && (
            <button type="button" className="cs-alt" onClick={onClose}>
              Not now
            </button>
          )}
          <button type="button" className="cs-go" disabled={!canMake || sending || Boolean(swap.busy)} onClick={make}>
            {sending || swap.busy ? "Filing…" : "Make it"}
          </button>
        </footer>

        {!canMake && (
          <p className="cs-note">
            {!clip
              ? "Add the clip — drop it in the chat below, or drag it onto this page."
              : "Cast at least one person, or describe the new background, and Make it turns on."}
          </p>
        )}
      </div>
    </section>
  );
}

/** One pair: the face from the clip, the word becomes, the face going in. */
function Column({
  person,
  index,
  still,
  onRename,
  onRenameAs,
  onPicture,
  onDropPersona,
}: {
  person: CastSlot;
  index: number;
  still: string;
  onRename: (id: string, name: string) => void;
  onRenameAs: (id: string, name: string) => void;
  onPicture: (file: File) => void;
  onDropPersona: (id: string) => void;
}) {
  const [over, setOver] = useState(false);
  const done = isCast(person);
  const marked = person.x >= 0 && person.y >= 0;

  return (
    <div className={`cs-col ${done ? "is-done" : ""}`} style={{ "--i": index } as React.CSSProperties}>
      <div className="cs-tface cs-walk">
        <div className="cs-face">
          {person.crop ? (
            <img src={person.crop} alt={`${person.name}, from the clip`} />
          ) : still ? (
            <em>Tap them on the frame above to cut this face out</em>
          ) : (
            <em>The clip&rsquo;s own face appears here once a frame is picked</em>
          )}
          <b className="cs-num">{index + 1}</b>
        </div>
      </div>
      <div className="cs-tname cs-walk">
        <span className="cs-name">
          <input
            className="cs-ed"
            value={person.name}
            spellCheck={false}
            aria-label={`Name for person ${index + 1} in the video`}
            onChange={(e) => onRename(person.id, e.target.value)}
          />
        </span>
        <small>{marked ? sideOf(person.x) : "not marked yet"}</small>
      </div>

      <div className="cs-band">
        <i className="cs-drop" />
        <span className="mono">{CIRCLED[index] ?? index + 1} becomes</span>
      </div>

      <div className="cs-bface cs-walk">
        {person.image ? (
          <div className="cs-face">
            <img src={person.image} alt={person.asName || "Going in"} />
          </div>
        ) : (
          <label
            className={`cs-slot ${over ? "over" : ""}`}
            onDragOver={(e) => {
              e.preventDefault();
              setOver(true);
            }}
            onDragLeave={() => setOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setOver(false);
              const id = e.dataTransfer.getData("text/persona");
              if (id) return onDropPersona(id);
              const f = e.dataTransfer.files?.[0];
              if (f?.type.startsWith("image/")) onPicture(f);
            }}
          >
            <i aria-hidden>＋</i>
            <span>Drop a persona or a photo</span>
            <input
              type="file"
              accept="image/*"
              className="sr-only"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) onPicture(f);
              }}
            />
          </label>
        )}
      </div>
      <div className="cs-bname cs-walk">
        <span className="cs-name">
          <input
            className="cs-ed"
            value={person.asName}
            spellCheck={false}
            placeholder="who goes in"
            aria-label={`Who person ${index + 1} becomes`}
            onChange={(e) => onRenameAs(person.id, e.target.value)}
          />
        </span>
        <small className={`cs-st ${done ? "ok" : "no"}`}>{castSays(person)}</small>
      </div>
    </div>
  );
}

/** Update one slot by id, keeping any the draft gained since the sheet opened. */
function withSlot(cast: CastSlot[], ordered: CastSlot[], id: string, patch: Partial<CastSlot>): CastSlot[] {
  const known = cast.some((c) => c.id === id);
  if (known) return cast.map((c) => (c.id === id ? { ...c, ...patch } : c));
  const from = ordered.find((o) => o.id === id);
  return from ? [...cast, { ...from, ...patch }] : cast;
}


/** Earlier swaps — open one to watch it or see where it is. */
function SwapsMenu({ swap }: { swap: ReturnType<typeof useVideoSwap> }) {
  return (
    <details className="cs-swaps">
      <summary>
        <Icon.Layers width={12} height={12} aria-hidden /> Your swaps <b className="mono">{swap.swaps.length}</b>
      </summary>
      <div className="cs-menu">
        {swap.swaps.slice(0, 12).map((s) => {
          const done = s.kind === "done" ? Boolean(s.finished.video) : Boolean(s.request.video);
          const state =
            s.kind === "done"
              ? done
                ? "Ready"
                : "Finished"
              : s.request.status === "working"
                ? "On your PC"
                : "Queued";
          return (
            <button key={s.id} type="button" aria-current={swap.job?.id === s.id} onClick={() => swap.openSwap(s.id)}>
              {s.title}
              <em>
                {state} · {s.at.slice(5, 16).replace("T", " ")}
              </em>
            </button>
          );
        })}
      </div>
    </details>
  );
}
