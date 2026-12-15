"use client";

// ---------------------------------------------------------------------------
// Baby No Scroll — hand over the screen, not the device.
//
// The app is two screens that could not look less alike, and that is deliberate.
//
// The CONSOLE is the parent's: hub-dark, dense, every switch labelled with what
// it actually does and what it cannot do. It is read once, standing up, usually
// one-handed, usually in a hurry.
//
// The NURSERY is the child's: one video or one game, filling the screen, with no
// text, no menu, no tab bar and no button anywhere — except the padlock, which
// is the only thing in the app that answers to a touch.
//
// Pressing Hand it over crosses between them. Dragging the padlock along two
// dotted lines, round a right-angle corner, crosses back.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useMemo, useState, type PointerEvent as ReactPointerEvent } from "react";
import { useRemotePull } from "@/lib/sync/useSync";
import {
  KEY,
  forgetLock,
  loadSettings,
  recallLock,
  rememberLock,
  removeShow,
  saveSettings,
  sortedShows,
  touchShow,
  upsertShow,
} from "@/lib/baby-no-scroll/store";
import { DEFAULT_SETTINGS, type Mode, type Settings, type Target } from "@/lib/baby-no-scroll/types";
import { GAMES } from "@/lib/baby-no-scroll/games";
import { describeTarget, parseYouTube } from "@/lib/baby-no-scroll/youtube";
import { useScreenLock } from "@/lib/baby-no-scroll/useScreenLock";
import { CORNERS } from "@/lib/baby-no-scroll/lock";
import type { Corner } from "@/lib/baby-no-scroll/types";
import { Padlock } from "./Padlock";
import { PasswordGate } from "./PasswordGate";
import { PasswordSetup } from "./PasswordSetup";
import { GameGlyph } from "./GameGlyph";
import { CameraCheck } from "./CameraCheck";
import { checkPin } from "@/lib/baby-no-scroll/password";
import { GameStage, gameHue } from "./GameStage";
import { YouTubeStage } from "./YouTubeStage";
import { EscapeProof } from "./EscapeProof";
import { InstallFirst } from "./InstallFirst";
import { detectPlatform, type Platform } from "@/lib/baby-no-scroll/device";
import { setVolume } from "@/lib/baby-no-scroll/audio";
import { AGE_GROUPS } from "@/lib/baby-no-scroll/ages";
import { prewarmFaces } from "@/lib/baby-no-scroll/faceEngine";
import { EMPTY_PROGRESS } from "@/lib/baby-no-scroll/progress";
import { setProgress, useKid } from "@/lib/baby-no-scroll/kidStore";
import { AgeSelect } from "./arcade/AgeSelect";
import { Arcade } from "./arcade/Arcade";
import "./baby-no-scroll.css";

export function BabyNoScroll({ initialMode }: { initialMode?: Mode }) {
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [ready, setReady] = useState(false);
  const [locked, setLocked] = useState(false);
  const [link, setLink] = useState("");
  const [name, setName] = useState("");
  const [picked, setPicked] = useState<string | null>(null);
  // What went on at hand-over. Held apart from the console's live inputs so a
  // reload can put the same thing back without the link that was typed.
  const [lockedTarget, setLockedTarget] = useState<Target | null>(null);
  // On a phone in a browser tab, Hand it over first offers the installed app.
  const [platform, setPlatform] = useState<Platform>("desktop");
  const [askInstall, setAskInstall] = useState(false);
  // The welcome screen (who is playing, which age) comes first; the parent's
  // console is one button away. A `?mode=youtube|games` link goes straight to
  // the console, because that is where those modes are set up.
  const [stage, setStage] = useState<"welcome" | "console">(
    initialMode === "youtube" || initialMode === "games" ? "console" : "welcome",
  );
  const [confirmReset, setConfirmReset] = useState(false);
  const { progress } = useKid();

  // localStorage is only there after mount, so the first paint is the defaults
  // and this is the correction. Same shape as every other app in the hub.
  useEffect(() => {
    const s = loadSettings();
    setSettings(initialMode ? { ...s, mode: initialMode } : s);
    setReady(true);
    setPlatform(detectPlatform(navigator.userAgent, navigator.maxTouchPoints ?? 0));
    // A reload of a locked screen comes back locked. Only the padlock opens it.
    const held = recallLock();
    if (held) {
      setLockedTarget(held.target);
      setLocked(true);
    }
  }, [initialMode]);

  useEffect(() => setVolume(settings.volume), [settings.volume]);

  useRemotePull(KEY, () => {
    if (!locked) setSettings(loadSettings());
  });

  const patch = useCallback((p: Partial<Settings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...p };
      saveSettings(next);
      return next;
    });
  }, []);

  const typed = useMemo(() => parseYouTube(link), [link]);
  const shows = useMemo(() => sortedShows(settings.shows), [settings.shows]);
  const pickedShow = useMemo(() => shows.find((s) => s.id === picked) ?? null, [picked, shows]);

  // What will actually go on. A freshly pasted link wins over a saved one,
  // because typing is the more recent intention.
  const target: Target | null = typed ?? pickedShow?.target ?? null;
  // With the password chosen, nothing locks until there is a password — a
  // locked screen with no way to open it is the one failure that matters.
  //
  // The arcade is a whole library a child moves around in for a long time, so
  // it always takes the password: the drag lock is a gesture an older sibling
  // can learn by watching, and the spec for the arcade rules that out.
  // Only when a parent has actually CHOSEN the password. The arcade used to
  // force one, which took the drag lock away from the owner without asking
  // (owner, Dec 2026: "the lock is no longer there and now it's asking for a
  // password") — the swipe is the way out again, everywhere.
  const needsPasswordFor = (_mode: Mode) => settings.unlock === "password" && !settings.passHash;
  const canLockFor = (mode: Mode) =>
    !needsPasswordFor(mode)
    && (mode === "games" || (mode === "arcade" && !!settings.age) || (mode === "youtube" && !!target));
  const needsPassword = needsPasswordFor(settings.mode);
  const canLock = canLockFor(settings.mode);

  const lockState = useScreenLock({
    active: locked,
    fullscreen: settings.fullscreen,
    keepAwake: settings.keepAwake,
  });

  // A phone in a tab cannot be locked properly (see InstallFirst.tsx), so the
  // hand-over stops there and offers the app. The installed app, a computer,
  // or a parent who has switched fullscreen off goes straight through.
  const handOver = (mode: Mode = settings.mode) => {
    if (!canLockFor(mode)) return;
    if (mode !== settings.mode) patch({ mode });
    if (settings.fullscreen && platform !== "desktop" && !lockState.installed) {
      setAskInstall(true);
      return;
    }
    lockNow(mode);
  };

  const lockNow = (mode: Mode = settings.mode) => {
    if (!canLockFor(mode)) return;
    setAskInstall(false);
    if (mode === "youtube" && target) {
      // Putting something on is also how it gets remembered, so a parent never
      // has to think about saving.
      const label = name.trim() || pickedShow?.name || describeTarget(target);
      const nextShows = pickedShow && !typed
        ? touchShow(settings.shows, pickedShow.id)
        : upsertShow(settings.shows, label, target);
      patch({ shows: nextShows });
      setName("");
    }
    const onScreen = mode === "youtube" ? target : null;
    setLockedTarget(onScreen);
    rememberLock({ target: onScreen });
    setLocked(true);
  };

  const closeInstall = useCallback(() => setAskInstall(false), []);

  const unlock = () => {
    forgetLock();
    setLocked(false);
  };

  // Fullscreen can only be re-entered from a gesture the browser counts as
  // deliberate: a mouse button going DOWN, or a finger coming UP. A finger
  // going down does not count, which is why repairing on pointerdown alone
  // never worked on a phone.
  const repairFullscreen = (e: ReactPointerEvent) => {
    if (!lockState.needsRepair) return;
    const mouse = e.pointerType === "mouse";
    if ((e.type === "pointerdown") === mouse) lockState.restoreFullscreen();
  };

  // --- the nursery ---------------------------------------------------------
  if (locked) {
    // What is on comes from the hand-over, not from the console's tab, which a
    // synced edit on another device could have flipped since.
    const showVideo = lockedTarget;
    const arcade = !showVideo && settings.mode === "arcade" && !!settings.age;
    const hue = showVideo ? 330 : arcade ? 330 : gameHue(settings.game);
    return (
      <div
        className={`bns-nursery ${showVideo ? "is-video" : ""}`}
        style={{ ["--bns-hue" as string]: hue }}
        // Fullscreen can only be re-entered inside a user gesture, and on a
        // locked screen every gesture is the baby's. So the baby repairs it,
        // without knowing, with the next thing they touch.
        onPointerDownCapture={repairFullscreen}
        onPointerUpCapture={repairFullscreen}
      >
        {showVideo ? (
          <YouTubeStage
            target={lockedTarget}
            loop={settings.loop}
            // The nursery's own capture handlers already repair fullscreen on
            // the right half of the tap; the shield only has to keep playing.
            onShieldTap={() => {}}
          />
        ) : arcade && settings.age ? (
          <Arcade age={settings.age} difficulty={settings.difficulty} />
        ) : (
          <GameStage game={settings.game} />
        )}

        {settings.unlock === "password" && settings.passHash ? (
          <PasswordGate
            corner={settings.corner}
            size={settings.lockSize}
            passLength={settings.passLength}
            check={(pin) => checkPin(pin, settings.passSalt, settings.passHash)}
            onMoveCorner={(c) => patch({ corner: c })}
            onUnlock={unlock}
          />
        ) : (
          // The drag lock: chosen, or the fallback if a synced edit ever left
          // the password method with no password behind it.
          <Padlock
            corner={settings.corner}
            size={settings.lockSize}
            holdToConfirm={settings.holdToConfirm}
            onMoveCorner={(c) => patch({ corner: c })}
            onUnlock={unlock}
          />
        )}
      </div>
    );
  }

  // --- the welcome screen ----------------------------------------------------
  if (stage === "welcome") {
    return (
      <>
        <AgeSelect
          age={settings.age}
          onAge={(age) => patch({ age })}
          needsPassword={needsPasswordFor("arcade")}
          passwordSet={!!settings.passHash}
          passLength={settings.passLength}
          onPassword={(p) => patch(p)}
          onPlay={() => handOver("arcade")}
          onParent={() => setStage("console")}
        />
        {askInstall && <InstallFirst platform={platform} onLockAnyway={() => lockNow("arcade")} onClose={closeInstall} />}
      </>
    );
  }

  // --- the console --------------------------------------------------------
  return (
    <main className="bns-console min-h-screen px-4 py-7 text-ink sm:px-6 sm:py-9 lg:px-8">
      <div className="mx-auto max-w-6xl">
        <header
          className="bns-plate mb-7 flex flex-wrap items-end justify-between gap-4 px-5 py-5 sm:mb-9 sm:px-7 sm:py-7"
          data-standout="glass name plate on the app's blue, lit along one hairline edge"
        >
          <div>
            <h1 className="text-2xl font-semibold tracking-[-0.025em] sm:text-[28px] sm:leading-[1.05]">
              Baby No Scroll
            </h1>
            <p className="mt-2 max-w-2xl text-[13px] leading-relaxed text-ink-muted">
              Put one video or one game on the whole screen and take everything else away. The only
              way back out is your password — a steel key in the corner that has to be held, then a
              number pad only you know the answer to.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setStage("welcome")}
            className="min-h-[44px] rounded-lg border border-sky-400/40 bg-sky-400/10 px-4 text-[15px] font-medium text-sky-200 transition hover:bg-sky-400/20"
          >
            ← Kids Arcade welcome screen
          </button>
          <a
            href="/apps/jarvis?tab=plugins"
            className="rounded-lg border border-line px-3 py-1.5 text-[11px] text-ink-muted transition hover:border-ink-faint hover:text-ink"
          >
            ← Jarvis
          </a>
          </div>
        </header>

        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
          {/* ---- what goes on the screen ---- */}
          <section className="rounded-xl border border-line bg-panel">
            <div className="flex border-b border-line" role="tablist" aria-label="What to lock onto">
              {(
                [
                  ["arcade", "Kids Arcade", "Every game for their age"],
                  ["youtube", "YouTube", "A video or a playlist"],
                  ["games", "One game", `${GAMES.length} things to touch`],
                ] as const
              ).map(([id, label, sub]) => (
                <button
                  key={id}
                  role="tab"
                  type="button"
                  aria-selected={settings.mode === id}
                  className={`bns-tab flex-1 px-4 py-3 text-left transition ${
                    settings.mode === id ? "bg-panel-2" : "hover:bg-panel-2/60"
                  }`}
                  onClick={() => patch({ mode: id })}
                >
                  <span
                    className={`block text-sm font-semibold ${
                      settings.mode === id ? "text-ink" : "text-ink-muted"
                    }`}
                  >
                    {label}
                  </span>
                  <span className="mt-0.5 block text-[11px] text-ink-faint">{sub}</span>
                </button>
              ))}
            </div>

            {settings.mode === "arcade" ? (
              <div className="space-y-5 p-4">
                <p className="text-[15px] leading-relaxed text-ink-muted">
                  The whole arcade for one age, locked. Your child moves between games with a one-second
                  hold on the Games bubble; only your password leaves the arcade. It always uses the
                  password, even if the drag lock is picked below — a gesture can be learned by
                  watching.
                </p>
                <Choice
                  label="Age group"
                  hint="Changes which games are on the shelf and how they play."
                  value={settings.age ?? ""}
                  options={AGE_GROUPS.map((a) => [a.id, `${a.label} ${a.range.replace(" years", "")}`] as const)}
                  onChange={(v) => patch({ age: v as Settings["age"] })}
                />
                <Choice
                  label="Difficulty"
                  hint="Auto moves up after two wins in a row and back down after three struggles. Easier holds it one level lower; harder starts two higher."
                  value={settings.difficulty}
                  options={[
                    ["easier", "Easier"],
                    ["auto", "Auto"],
                    ["harder", "Harder"],
                  ]}
                  onChange={(v) => patch({ difficulty: v as Settings["difficulty"] })}
                />
                <div>
                  <label className="flex items-center justify-between gap-3 text-[15px] font-medium text-ink" htmlFor="bns-volume">
                    Volume
                    <span className="font-mono text-[15px] text-ink-muted">{Math.round(settings.volume * 100)}%</span>
                  </label>
                  <input
                    id="bns-volume"
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={settings.volume}
                    onChange={(e) => patch({ volume: Number(e.target.value) })}
                    className="mt-2 h-11 w-full accent-sky-400"
                  />
                  <p className="text-[15px] leading-snug text-ink-faint">Every sound and the cheering voice. 0 is silent.</p>
                </div>
                <div>
                  <h3 className="text-[15px] font-medium text-ink">Camera for Silly Faces</h3>
                  <p className="mt-0.5 text-[15px] leading-snug text-ink-faint">
                    Answer the browser&rsquo;s camera question here, so it never pops up on the locked screen.
                    Faces are found on this device; no picture is sent anywhere.
                  </p>
                  <CameraCheck onGranted={prewarmFaces} />
                </div>
                <div className="rounded-lg border border-line bg-panel-2/40 p-3">
                  <h3 className="text-[15px] font-medium text-ink">Progress</h3>
                  <p className="mt-0.5 text-[15px] text-ink-muted">
                    {progress.stars} stars · {progress.stickers.length} stickers · {Object.keys(progress.games).length} games played.
                    Kept on this device only.
                  </p>
                  {confirmReset ? (
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <span className="text-[15px] text-amber-300">Clears every star, sticker, level and unlock. Cannot be undone.</span>
                      <button
                        type="button"
                        className="min-h-[44px] rounded-lg border border-amber-400/50 px-4 text-[15px] text-amber-200 hover:bg-amber-400/10"
                        onClick={() => {
                          setProgress(EMPTY_PROGRESS);
                          setConfirmReset(false);
                        }}
                      >
                        Yes, reset progress
                      </button>
                      <button type="button" className="min-h-[44px] rounded-lg border border-line px-4 text-[15px] text-ink-muted" onClick={() => setConfirmReset(false)}>
                        Keep it
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      className="mt-2 min-h-[44px] rounded-lg border border-line px-4 text-[15px] text-ink-muted hover:text-ink"
                      onClick={() => setConfirmReset(true)}
                    >
                      Reset progress…
                    </button>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setStage("welcome")}
                  className="min-h-[44px] rounded-lg border border-line px-4 text-[15px] text-ink-muted hover:text-ink"
                >
                  Name, photo and age → welcome screen
                </button>
              </div>
            ) : settings.mode === "youtube" ? (
              <div className="p-4">
                <label className="block text-[11px] font-medium uppercase tracking-wide text-ink-faint">
                  Paste a link
                </label>
                <input
                  value={link}
                  onChange={(e) => {
                    setLink(e.target.value);
                    setPicked(null);
                  }}
                  inputMode="url"
                  autoComplete="off"
                  spellCheck={false}
                  placeholder="youtube.com/watch?v=… · youtu.be/… · a /playlist?list=… · or just the id"
                  className="mt-1.5 w-full rounded-lg border border-line bg-canvas px-3 py-2 font-mono text-[12px] text-ink outline-none transition placeholder:text-ink-faint/70 focus:border-ink-faint"
                />
                <p className="mt-1.5 min-h-[18px] text-[11px]">
                  {link.trim() === "" ? (
                    <span className="text-ink-faint">
                      A playlist is the better choice for a long sit: it does not run out.
                    </span>
                  ) : typed ? (
                    <span className="font-mono text-core">✓ {describeTarget(typed)}</span>
                  ) : (
                    <span className="text-amber-400">
                      Not a YouTube link this can read. A watch, youtu.be, Shorts, live or playlist
                      link all work.
                    </span>
                  )}
                </p>

                {typed && (
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <input
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Call it something — “bedtime songs”"
                      className="min-w-[200px] flex-1 rounded-lg border border-line bg-canvas px-3 py-1.5 text-[12px] outline-none transition focus:border-ink-faint"
                    />
                    <span className="text-[11px] text-ink-faint">saved when you hand it over</span>
                  </div>
                )}

                <div className="mt-5">
                  <div className="mb-2 flex items-baseline justify-between">
                    <h2 className="text-[11px] font-medium uppercase tracking-wide text-ink-faint">
                      Saved
                    </h2>
                    <span className="text-[11px] text-ink-faint">
                      {shows.length === 0 ? "nothing yet" : `${shows.length} · most recent first`}
                    </span>
                  </div>
                  {shows.length === 0 ? (
                    <p className="rounded-lg border border-dashed border-line px-3 py-6 text-center text-[11px] text-ink-faint">
                      Whatever you put on is kept here, so the second night is one tap.
                    </p>
                  ) : (
                    <ul className="divide-y divide-line-soft overflow-hidden rounded-lg border border-line">
                      {shows.map((s) => {
                        const on = picked === s.id && !typed;
                        return (
                          <li
                            key={s.id}
                            className={`flex items-center gap-3 px-3 py-2 transition ${
                              on ? "bg-elevated" : "bg-panel-2/40 hover:bg-panel-2"
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => {
                                setPicked(s.id);
                                setLink("");
                              }}
                              className="min-w-0 flex-1 text-left"
                            >
                              <span className="flex items-center gap-2">
                                <span
                                  className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                                    on ? "bg-sky-400" : "bg-ink-faint/40"
                                  }`}
                                />
                                <span className="truncate text-[13px] font-medium text-ink">
                                  {s.name}
                                </span>
                              </span>
                              <span className="mt-0.5 block truncate pl-3.5 font-mono text-[10px] text-ink-faint">
                                {describeTarget(s.target)}
                              </span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                patch({ shows: removeShow(settings.shows, s.id) });
                                if (picked === s.id) setPicked(null);
                              }}
                              className="shrink-0 rounded px-2 py-1 text-[11px] text-ink-faint transition hover:bg-canvas hover:text-ink"
                              aria-label={`Forget ${s.name}`}
                            >
                              Forget
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              </div>
            ) : (
              <div className="p-4">
                <p className="mb-3 text-[11px] text-ink-faint">
                  One game, locked on. No menu on the locked screen — a switcher would be a second
                  thing to press, and the first one a baby finds.
                </p>
                <ul className="grid gap-2.5 sm:grid-cols-2">
                  {GAMES.map((g) => {
                    const on = settings.game === g.id;
                    return (
                      <li key={g.id}>
                        <button
                          type="button"
                          onClick={() => patch({ game: g.id })}
                          aria-pressed={on}
                          className={`bns-game-tile flex h-full w-full items-start gap-3 rounded-xl border p-3 text-left transition ${
                            on
                              ? "is-on border-transparent bg-elevated"
                              : "border-line bg-panel-2/40 hover:-translate-y-px hover:border-ink-faint/40 hover:bg-panel-2"
                          }`}
                          style={{ ["--g" as string]: g.hue }}
                        >
                          <GameGlyph id={g.id} hue={g.hue} on={on} />
                          <span className="min-w-0 flex-1">
                            <span className="flex items-baseline gap-2">
                              <span className="text-[13px] font-semibold text-ink">{g.name}</span>
                              <span className="font-mono text-[10px] text-ink-faint">{g.from}+</span>
                              {on && (
                                <span className="ml-auto rounded border border-sky-400/40 px-1.5 py-px text-[9px] uppercase tracking-wide text-sky-300">
                                  on
                                </span>
                              )}
                            </span>
                            <span className="mt-1 block text-[11px] leading-snug text-ink-muted">
                              {g.line}
                            </span>
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
                {settings.game === "faces" && <CameraCheck />}
              </div>
            )}
          </section>

          {/* ---- the lock ---- */}
          <aside className="space-y-4">
            <section
              className="bns-unlock rounded-xl border border-line bg-panel p-4"
              data-standout="the password card, the one step before every hand-over"
            >
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-[11px] font-medium uppercase tracking-wide text-ink-faint">
                  How it unlocks
                </h2>
                <div className="flex overflow-hidden rounded-lg border border-line">
                  {(
                    [
                      ["password", "Password"],
                      ["drag", "Drag the lock"],
                    ] as const
                  ).map(([v, l]) => (
                    <button
                      key={v}
                      type="button"
                      onClick={() => patch({ unlock: v })}
                      aria-pressed={settings.unlock === v}
                      className={`px-2.5 py-1 text-[11px] transition ${
                        settings.unlock === v ? "bg-elevated text-ink" : "text-ink-faint hover:text-ink"
                      }`}
                    >
                      {l}
                    </button>
                  ))}
                </div>
              </div>

              {settings.unlock === "password" ? (
                <div className="mt-3">
                  <PasswordSetup
                    isSet={!!settings.passHash}
                    length={settings.passLength}
                    onSave={(p) => patch(p)}
                  />
                  <p className="mt-3 text-[11px] leading-snug text-ink-faint">
                    On the locked screen, <span className="text-ink-muted">press and hold the key</span>{" "}
                    in the corner for a second, then type it. A tap does nothing; three wrong tries and
                    the pad makes you wait. Forgot it? Close the app completely and open it again — the
                    lock does not survive that.
                  </p>
                </div>
              ) : (
                <p className="mt-3 text-[11px] leading-snug text-ink-faint">
                  The padlock opens by being dragged along a line of dots to the next corner, then
                  turned and dragged along a second line to the corner opposite. Two sides of the
                  screen, one right-angle turn, and the dots have to be followed within a fingertip:
                  stray off them, or let go anywhere along the way, and the lock goes straight home.
                  Nothing lights up as you drag, so there is no line to watch and nothing on screen
                  that shows how it is done. Nothing to remember — but an older child who has
                  watched you can copy it.
                </p>
              )}
            </section>

            <section className="rounded-xl border border-line bg-panel p-4">
              <h2 className="text-[11px] font-medium uppercase tracking-wide text-ink-faint">
                Where the lock sits
              </h2>
              <p className="mt-1 text-[11px] text-ink-faint">
                Triple-tap it on the locked screen to move it without unlocking.
              </p>
              <div className="bns-corner-pick mt-3">
                {CORNERS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    aria-pressed={settings.corner === c}
                    aria-label={CORNER_LABEL[c]}
                    onClick={() => patch({ corner: c })}
                    style={{
                      left: c === "tl" || c === "bl" ? 0 : undefined,
                      right: c === "tr" || c === "br" ? 0 : undefined,
                      top: c === "tl" || c === "tr" ? 0 : undefined,
                      bottom: c === "bl" || c === "br" ? 0 : undefined,
                    }}
                  >
                    <span />
                  </button>
                ))}
              </div>

              <div className="mt-4 space-y-3">
                <Choice
                  label="Lock size"
                  hint="Big is easier to drag one-handed; small is easier to ignore."
                  value={settings.lockSize}
                  options={[
                    ["large", "Big"],
                    ["small", "Small"],
                  ]}
                  onChange={(v) => patch({ lockSize: v as Settings["lockSize"] })}
                />
                {settings.unlock === "drag" && (
                <Toggle
                  label="Hold at the end"
                  hint="One more second on the last corner before it opens. Off by default — the right-angle turn is the hard part now — but on if you want the slowest possible way out."
                  on={settings.holdToConfirm}
                  onChange={(v) => patch({ holdToConfirm: v })}
                />
                )}
              </div>
            </section>

            <section className="rounded-xl border border-line bg-panel p-4">
              <h2 className="text-[11px] font-medium uppercase tracking-wide text-ink-faint">
                While it is locked
              </h2>
              <div className="mt-3 space-y-3">
                <Toggle
                  label="Fullscreen"
                  hint="The only thing that really hides the address bar and the tabs. If it gets lost, the next touch anywhere puts it back."
                  on={settings.fullscreen}
                  onChange={(v) => patch({ fullscreen: v })}
                />
                <Toggle
                  label="Keep the screen awake"
                  hint="Where the browser allows it. Safari does not, and the screen will dim on its own schedule there."
                  on={settings.keepAwake}
                  onChange={(v) => patch({ keepAwake: v })}
                />
                <Toggle
                  label="Loop forever"
                  hint="Repeat the video or the playlist instead of letting YouTube pick what comes next — which is the setting that matters most, because what comes next is chosen by a machine that has never met your child."
                  on={settings.loop}
                  onChange={(v) => patch({ loop: v })}
                />
              </div>
            </section>

            <button
              type="button"
              onClick={() => handOver()}
              disabled={!canLock || !ready}
              className="bns-handover w-full rounded-xl px-4 py-3.5 text-sm font-semibold disabled:cursor-not-allowed"
            >
              {needsPassword
                ? "Set a password first"
                : settings.mode === "arcade" && !settings.age
                  ? "Pick an age first"
                : settings.mode === "youtube" && !target
                  ? "Paste a link first"
                  : "Hand it over"}
            </button>

            <EscapeProof />
            {askInstall && (
              <InstallFirst
                platform={platform}
                onLockAnyway={() => lockNow()}
                onClose={closeInstall}
              />
            )}
          </aside>
        </div>
      </div>
    </main>
  );
}

const CORNER_LABEL: Record<Corner, string> = {
  tl: "Top left",
  tr: "Top right",
  br: "Bottom right",
  bl: "Bottom left",
};

function Toggle({
  label,
  hint,
  on,
  onChange,
}: {
  label: string;
  hint: string;
  on: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <div className="flex gap-3">
      <button
        type="button"
        role="switch"
        aria-checked={on}
        onClick={() => onChange(!on)}
        className={`mt-0.5 h-5 w-9 shrink-0 rounded-full border transition ${
          on ? "border-sky-400/50 bg-sky-400/30" : "border-line bg-elevated"
        }`}
      >
        <span
          className={`block h-3.5 w-3.5 rounded-full bg-ink transition-transform ${
            on ? "translate-x-[18px]" : "translate-x-[3px]"
          }`}
        />
      </button>
      <label className="min-w-0 flex-1 cursor-pointer" onClick={() => onChange(!on)}>
        <span className="block text-[12px] font-medium text-ink">{label}</span>
        <span className="mt-0.5 block text-[11px] leading-snug text-ink-faint">{hint}</span>
      </label>
    </div>
  );
}

function Choice({
  label,
  hint,
  value,
  options,
  onChange,
}: {
  label: string;
  hint: string;
  value: string;
  options: readonly (readonly [string, string])[];
  onChange: (v: string) => void;
}) {
  return (
    <div>
      <div className="flex items-center justify-between gap-3">
        <span className="text-[12px] font-medium text-ink">{label}</span>
        <div className="flex overflow-hidden rounded-lg border border-line">
          {options.map(([v, l]) => (
            <button
              key={v}
              type="button"
              onClick={() => onChange(v)}
              aria-pressed={value === v}
              className={`px-2.5 py-1 text-[11px] transition ${
                value === v ? "bg-elevated text-ink" : "text-ink-faint hover:text-ink"
              }`}
            >
              {l}
            </button>
          ))}
        </div>
      </div>
      <p className="mt-0.5 text-[11px] leading-snug text-ink-faint">{hint}</p>
    </div>
  );
}
