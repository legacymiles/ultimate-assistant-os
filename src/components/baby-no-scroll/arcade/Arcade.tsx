"use client";

// ---------------------------------------------------------------------------
// The Kids Arcade — the child's side of the lock.
//
// Three views, all inside the locked screen (the parent's key stays in its
// corner on top of every one of them):
//
//   library  a storefront of game posters for the chosen age: one hero poster
//            with a huge START button, then a shelf of posters, each one a
//            real game that launches
//   ready    for games that star the child: dress up, pick the car — GO!
//   play     the game, full screen, with NOTHING on it but the parent's lock
//            (owner, Dec 2026: "remove that button that hold to return to
//            home screen, it should only be the lock")
//
// The arcade owns progress: a win records stars and maybe a level, a sticker
// or an unlock, plays the celebration, then remounts the game at its next
// level. Games never reset themselves.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ageInfo, arcadeGame, featuredFor, libraryFor, type AgeGroup, type ArcadeGame as Game, type ArcadeId } from "@/lib/baby-no-scroll/ages";
import { levelFor, recordPlay, recordStruggle, recordWin, STICKERS, type Difficulty } from "@/lib/baby-no-scroll/progress";
import { nextUnlock, unlockedBetween } from "@/lib/baby-no-scroll/cosmetics";
import { getProgress, setProgress, useKid } from "@/lib/baby-no-scroll/kidStore";
import { callName } from "@/lib/baby-no-scroll/kid";
import { posterFor } from "@/lib/baby-no-scroll/posters";
import { drawSticker } from "@/lib/baby-no-scroll/stickers";
import { pop, say, wakeAudio } from "@/lib/baby-no-scroll/audio";
import { prewarmFaces } from "@/lib/baby-no-scroll/faceEngine";
import { NumberTicker } from "@/components/ui/number-ticker";
import { BorderBeam } from "@/components/ui/border-beam";
import { ArcadeGame } from "./ArcadeGame";
import { Celebration } from "./Celebration";
import { DressUp } from "./DressUp";
import { Backdrop, CharacterCanvas, Icon, KidBadge, PosterCanvas, Sheet } from "./bits";
import "./arcade.css";

type View = "library" | "ready" | "play";

interface Party {
  kind: "big" | "small";
  stars: number;
  tags: string[];
  remount: boolean;
}

export function Arcade({ age, difficulty }: { age: AgeGroup; difficulty: Difficulty }) {
  const { kid, progress, photo } = useKid();
  const [view, setView] = useState<View>("library");
  const [game, setGame] = useState<ArcadeId>(() => featuredFor(age).id);
  const [round, setRound] = useState(0);
  const [party, setParty] = useState<Party | null>(null);
  const [sheet, setSheet] = useState<"dress" | "stickers" | null>(null);
  const struggledRound = useRef(-1);
  const info = ageInfo(age);
  const shelf = useMemo(() => libraryFor(age), [age]);
  const featured = shelf[0];
  const current = arcadeGame(game) ?? featured;
  const level = levelFor(progress, game, difficulty);

  // Warm the face tracker while the child is still choosing, so Silly Faces opens instantly.
  useEffect(() => {
    if (shelf.some((g) => g.id === "faces")) {
      const t = window.setTimeout(prewarmFaces, 1500);
      return () => window.clearTimeout(t);
    }
  }, [shelf]);

  const start = (g: Game) => {
    wakeAudio();
    pop(1.1);
    setGame(g.id);
    if (g.character) {
      setView("ready");
      say(g.id === "race" ? "Pick your racer!" : "Get ready!");
    } else go(g.id);
  };

  const go = (id: ArcadeId) => {
    setProgress(recordPlay(getProgress(), id));
    setRound((r) => r + 1);
    setView("play");
  };

  const onWin = useCallback(
    (stars: number, opts?: { keepPlaying?: boolean }) => {
      const before = getProgress();
      const r = recordWin(before, game, stars);
      setProgress(r.progress);
      const tags: string[] = [];
      if (r.levelUp) tags.push(`Level ${levelFor(r.progress, game, difficulty)}!`);
      if (r.sticker) tags.push("New sticker!");
      for (const u of unlockedBetween(before.stars, r.progress.stars).slice(0, 2)) tags.push(`New ${u.item.name}!`);
      setParty((p) => p ?? { kind: opts?.keepPlaying ? "small" : "big", stars, tags, remount: !opts?.keepPlaying });
    },
    [game, difficulty],
  );

  const onStruggle = useCallback(() => {
    if (struggledRound.current === round) return;
    struggledRound.current = round;
    setProgress(recordStruggle(getProgress(), game));
    say("You can do it! Keep going!");
  }, [game, round]);

  const partyDone = () => {
    setParty((p) => {
      if (p?.remount) setRound((r) => r + 1);
      return null;
    });
  };

  const next = nextUnlock(progress.stars);

  // --- play ---------------------------------------------------------------------
  if (view === "play") {
    return (
      <div className="ka" data-age={age}>
        <ArcadeGame key={`${game}-${round}`} id={game} age={age} level={level} onWin={onWin} onStruggle={onStruggle} paused={!!party} />
        {/* The child's own face over every game — see KidBadge in bits.tsx. */}
        <KidBadge look={kid.look} photo={photo} name={callName(kid)} cheer={party ? 1 : 0} />
        {party && <Celebration kind={party.kind} stars={party.stars} tags={party.tags} onDone={partyDone} />}
      </div>
    );
  }

  // --- ready (dress up first) ------------------------------------------------------
  if (view === "ready") {
    const racing = current.id === "race" || current.id === "turbo";
    return (
      <div className="ka" data-age={age}>
        <Backdrop hue={info.hue} kind="confetti" />
        <div className="ka-scroll">
          <div className="ka-page">
            <div className="ka-top">
              <button type="button" className="ka-btn is-glass" onClick={() => setView("library")}>
                <Icon name="back" />
                Games
              </button>
            </div>
            <h1 className="ka-display ka-h1" style={{ marginTop: 18 }}>
              {racing ? "Pick your racer!" : "Get ready!"}
            </h1>
            <div style={{ marginTop: 22 }}>
              <DressUp rows={racing ? ["character", "car", "track", "outfit", "hat", "accessory"] : ["character", "outfit", "hat", "accessory"]} />
            </div>
            <div style={{ position: "sticky", bottom: 18, display: "flex", justifyContent: "center", marginTop: 26 }}>
              <button type="button" className="ka-btn is-go ka-pulse" data-primary onClick={() => go(current.id)}>
                <span className="ka-go-arrow">
                  <Icon name="play" />
                </span>
                GO!
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // --- library --------------------------------------------------------------------
  return (
    <div className="ka" data-age={age}>
      <Backdrop hue={info.hue} kind={age === "kid" ? "stars" : "bubbles"} />
      <div className="ka-scroll">
        <div className="ka-page">
          <div className="ka-top">
            <button type="button" className="ka-glass ka-me" onClick={() => setSheet("dress")} aria-label="Dress up your character">
              <CharacterCanvas look={kid.look} photo={photo} headOnly animate={false} />
              <b>{callName(kid)}</b>
            </button>
            <div className="ka-glass ka-stars" aria-label={`${progress.stars} stars`}>
              <span style={{ color: "#ffd23a", display: "grid" }}>
                <Icon name="star" size={30} />
              </span>
              <NumberTicker value={progress.stars} className="!text-white !tracking-normal" data-component="@magicui/number-ticker" />
            </div>
          </div>

          <nav className="ka-rail" data-rail="arcade" aria-label="What you can do here">
            <button type="button" className="ka-glass ka-rail-item" onClick={() => start(featured)}>
              <span className="ka-rail-icon"><Icon name="play" /></span>
              <span><b>Play</b><span>{featured.name}</span></span>
            </button>
            <button type="button" className="ka-glass ka-rail-item" onClick={() => setSheet("dress")}>
              <span className="ka-rail-icon"><Icon name="shirt" /></span>
              <span><b>Dress up</b><span>Outfits, hats, cars</span></span>
            </button>
            <button type="button" className="ka-glass ka-rail-item" onClick={() => setSheet("stickers")}>
              <span className="ka-rail-icon"><Icon name="sticker" /></span>
              <span><b>Stickers</b><span>{progress.stickers.length} collected</span></span>
            </button>
          </nav>

          {/* the hero poster */}
          <div style={{ position: "relative", marginTop: 26 }}>
            <button type="button" className="ka-hero-poster" onClick={() => start(featured)} aria-label={`Start ${featured.name}`} data-standout="animated hero poster for the star game, with the START button">
              <PosterCanvas paint={posterFor(featured.id)} animate />
              <span data-component="@magicui/border-beam" style={{ display: "contents" }}>
                <BorderBeam size={260} duration={7} colorFrom="#ffd23a" colorTo="#ffffff" borderWidth={4} />
              </span>
              <span className="ka-hero-copy">
                <span>
                  {featured.ribbon && <span className="ka-ribbon">{featured.ribbon}</span>}
                  <span className="ka-display" style={{ display: "block", marginTop: 10 }}>{featured.name}</span>
                  <span className="ka-lead" style={{ display: "block", marginTop: 6 }}>{featured.tagline} · Level {levelFor(progress, featured.id, difficulty)}</span>
                </span>
                <span className="ka-btn is-go ka-pulse" data-primary>
                  <span className="ka-go-arrow"><Icon name="play" /></span>
                  START GAME
                </span>
              </span>
            </button>
          </div>

          <h2 className="ka-display ka-h2" style={{ margin: "44px 0 18px" }}>
            More games for {info.label.toLowerCase()}
          </h2>
          <div className="ka-shelf">
            {shelf.slice(1).map((g, i) => (
              <button key={g.id} type="button" className="ka-card" style={{ animationDelay: `${i * 50}ms` }} onClick={() => start(g)} aria-label={`Play ${g.name}`}>
                <PosterCanvas paint={posterFor(g.id)} />
                {g.ribbon && <span className={`ka-ribbon ka-card-ribbon ${g.ribbon === "New" ? "is-new" : ""}`}>{g.ribbon}</span>}
                {g.scored && (
                  <span className="ka-card-level">
                    <Icon name="star" size={16} /> Level {levelFor(progress, g.id, difficulty)}
                  </span>
                )}
                <span className="ka-card-copy">
                  <span className="ka-display">{g.name}</span>
                  <span className="ka-card-meta">
                    <span className="ka-small">{g.tagline}</span>
                    <span className="ka-play-dot" aria-hidden><Icon name="play" size={22} /></span>
                  </span>
                </span>
              </button>
            ))}
          </div>

          {next && (
            <div className="ka-glass" style={{ marginTop: 36, padding: "18px 22px", display: "flex", alignItems: "center", gap: 16, flexWrap: "wrap" }}>
              <span className="ka-rail-icon"><Icon name="lock" /></span>
              <span style={{ flex: 1, minWidth: 200 }}>
                <b className="ka-display" style={{ fontSize: 20 }}>Next: {next.item.name}</b>
                <span className="ka-small" style={{ display: "block" }}>{next.item.stars - progress.stars} more stars to unlock it</span>
                <span style={{ display: "block", height: 14, borderRadius: 99, background: "rgba(255,255,255,0.25)", marginTop: 8, overflow: "hidden" }}>
                  <span style={{ display: "block", height: "100%", width: `${Math.min(100, (progress.stars / next.item.stars) * 100)}%`, background: "#ffd23a", borderRadius: 99 }} />
                </span>
              </span>
            </div>
          )}
        </div>
      </div>

      {sheet === "dress" && (
        <Sheet title="Dress up" onClose={() => setSheet(null)}>
          <div style={{ marginTop: 18 }}>
            <DressUp rows={["character", "outfit", "hat", "accessory", "car", "track"]} />
          </div>
        </Sheet>
      )}
      {sheet === "stickers" && (
        <Sheet title="Sticker book" onClose={() => setSheet(null)}>
          <StickerBook earned={progress.stickers} />
        </Sheet>
      )}
    </div>
  );
}

function StickerBook({ earned }: { earned: string[] }) {
  const ref = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const el = ref.current;
    const ctx = el?.getContext("2d");
    if (!el || !ctx) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const W = el.clientWidth;
    const cols = W > 600 ? 5 : 4;
    const cell = W / cols;
    const rows = Math.ceil(STICKERS.length / cols);
    el.style.height = `${rows * cell}px`;
    el.width = W * dpr;
    el.height = rows * cell * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    STICKERS.forEach((id, i) => {
      const x = (i % cols) * cell + cell / 2;
      const y = Math.floor(i / cols) * cell + cell / 2;
      const r = cell * 0.36;
      if (i < earned.length) drawSticker(ctx, earned[i], x, y, r, i);
      else {
        ctx.strokeStyle = "rgba(255,255,255,0.45)";
        ctx.setLineDash([8, 8]);
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    });
  }, [earned]);
  return (
    <div style={{ marginTop: 14 }}>
      <p className="ka-lead">Win three games to earn a sticker. {earned.length} of {STICKERS.length} so far.</p>
      <canvas ref={ref} style={{ width: "100%", display: "block", marginTop: 12 }} aria-label={`${earned.length} stickers collected`} />
    </div>
  );
}
