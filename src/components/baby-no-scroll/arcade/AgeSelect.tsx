"use client";

// ---------------------------------------------------------------------------
// The welcome screen — the first thing the app shows.
//
// A parent is holding the phone here, not the child: it picks who is playing
// (Babies, Toddlers, Kids), optionally puts the child's own face on their
// character, and makes sure there is a parent password before anything locks.
// Then one huge button hands the whole screen to the Kids Arcade, behind the
// lock.
//
// The photo never leaves this device. It is cropped and shrunk here, in the
// browser, to a 320 px picture kept in localStorage — never synced, never
// uploaded, and removable with one button.
// ---------------------------------------------------------------------------

import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { AGE_CARD, AGE_GROUPS, type AgeGroup } from "@/lib/baby-no-scroll/ages";
import { posterFor } from "@/lib/baby-no-scroll/posters";
import { setKid, useKid } from "@/lib/baby-no-scroll/kidStore";
import { pop, say, wakeAudio } from "@/lib/baby-no-scroll/audio";
import { BorderBeam } from "@/components/ui/border-beam";
import { PasswordSetup, type PasswordSaved } from "../PasswordSetup";
import { Backdrop, CharacterCanvas, Icon, PosterCanvas, Sheet } from "./bits";
import "./arcade.css";

export function AgeSelect({
  age,
  onAge,
  needsPassword,
  passwordSet,
  passLength,
  onPassword,
  onPlay,
  onParent,
}: {
  age: AgeGroup | null;
  onAge: (a: AgeGroup) => void;
  /** True when the chosen unlock is a password and none is saved yet. */
  needsPassword: boolean;
  passwordSet: boolean;
  passLength: number;
  onPassword: (p: PasswordSaved) => void;
  onPlay: () => void;
  onParent: () => void;
}) {
  const { kid, photo } = useKid();
  const [cropping, setCropping] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const canPlay = !!age && !needsPassword;

  const pick = (a: AgeGroup) => {
    wakeAudio();
    pop(1);
    onAge(a);
  };

  const onFile = (f: File | undefined) => {
    if (!f || !f.type.startsWith("image/")) return;
    const reader = new FileReader();
    reader.onload = () => typeof reader.result === "string" && setCropping(reader.result);
    reader.readAsDataURL(f);
  };

  return (
    <div className="ka is-welcome" data-age={age ?? "welcome"}>
      <Backdrop hue={age === "kid" ? 205 : age === "toddler" ? 38 : 330} kind="confetti" />
      <div className="ka-scroll">
        <div className="ka-page">
          <header className="ka-welcome-head">
            <div>
              <p className="ka-kicker">Baby No Scroll · Kids Arcade</p>
              <h1 className="ka-display ka-h1">Who&rsquo;s playing today?</h1>
              <p className="ka-lead">
                Pick an age and the arcade fills with games made for it. The screen locks while they play, and the
                only way out is the padlock in the corner: swipe up the edge, turn the corner, then across.
              </p>
            </div>
            <button type="button" className="ka-btn is-glass" onClick={onParent}>
              <Icon name="gear" />
              Parent settings
            </button>
          </header>

          {/* The page introducing itself: everything it can do, in words. */}
          <nav className="ka-rail" data-rail="welcome" aria-label="What this screen does">
            <a className="ka-glass ka-rail-item" href="#ka-ages">
              <span className="ka-rail-icon"><Icon name="star" /></span>
              <span><b>Pick an age</b><span>Babies, Toddlers or Kids</span></span>
            </a>
            <button type="button" className="ka-glass ka-rail-item" onClick={() => fileRef.current?.click()}>
              <span className="ka-rail-icon"><Icon name="photo" /></span>
              <span><b>Add a photo</b><span>Their face on their racer — optional</span></span>
            </button>
            <a className="ka-glass ka-rail-item" href="#ka-go">
              <span className="ka-rail-icon"><Icon name="play" /></span>
              <span><b>Let&rsquo;s play</b><span>Locks the screen to the arcade</span></span>
            </a>
            <button type="button" className="ka-glass ka-rail-item" onClick={onParent}>
              <span className="ka-rail-icon"><Icon name="lock" /></span>
              <span><b>Parent settings</b><span>Lock, volume, camera, YouTube</span></span>
            </button>
          </nav>

          {/* ---- the child ---- */}
          <section className="ka-glass ka-profile" aria-label="Who is playing">
            <div className="ka-profile-face" data-standout="the child's own face on their bobblehead, live">
              <CharacterCanvas look={kid.look} photo={photo} crown expression="happy" dance={0.6} />
            </div>
            <div className="ka-profile-copy">
              <label className="ka-small" htmlFor="ka-name">
                Their name (optional — the arcade cheers it)
              </label>
              <input
                id="ka-name"
                className="ka-field"
                value={kid.name}
                maxLength={20}
                autoComplete="off"
                placeholder="e.g. Mia"
                onChange={(e) => setKid({ ...kid, name: e.target.value.replace(/[^\p{L}\p{M} '-]/gu, "") })}
              />
              <div className="ka-profile-actions">
                <button type="button" className="ka-btn is-glass" onClick={() => fileRef.current?.click()}>
                  <Icon name="photo" />
                  {kid.photo ? "Change photo" : "Add their photo"}
                </button>
                {kid.photo && (
                  <button
                    type="button"
                    className="ka-btn is-glass"
                    onClick={() => setKid({ ...kid, photo: null })}
                    title="Deletes the photo from this device"
                  >
                    <Icon name="trash" />
                    Remove photo
                  </button>
                )}
              </div>
              <p className="ka-small ka-privacy">
                <Icon name="lock" size={18} /> The photo stays on this device. It is never uploaded or shared.
              </p>
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                hidden
                onChange={(e) => {
                  onFile(e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
            </div>
          </section>

          {/* ---- the ages ---- */}
          <section id="ka-ages" aria-label="Age groups" style={{ marginTop: 34 }}>
            <h2 className="ka-display ka-h2">How old?</h2>
            <div className="ka-ages" style={{ marginTop: 16 }}>
              {AGE_GROUPS.map((a) => {
                const on = age === a.id;
                return (
                  <button
                    key={a.id}
                    type="button"
                    className="ka-age"
                    aria-pressed={on}
                    onClick={() => pick(a.id)}
                    style={{ background: `linear-gradient(155deg, hsl(${a.hue} 92% 62%), hsl(${a.hue2} 80% 42%))` }}
                  >
                    <PosterCanvas paint={posterFor(AGE_CARD[a.id])} animate={on} />
                    {on && (
                      <span data-component="@magicui/border-beam" style={{ display: "contents" }}>
                        <BorderBeam size={140} duration={5} borderWidth={4} colorFrom="#fff6b0" colorTo="#ffd23a" />
                      </span>
                    )}
                    <span className="ka-age-copy">
                      <span className="ka-display">{a.label}</span>
                      <span className="ka-age-range">{a.range}</span>
                      <span className="ka-age-line">{a.line}</span>
                    </span>
                    {on && (
                      <span className="ka-age-check">
                        <Icon name="check" />
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </section>

          {/* ---- the password, if there is none yet ---- */}
          {needsPassword && (
            <section className="ka-parent-box" aria-label="Parent password">
              <h2 className="ka-display ka-h2">First, a parent password</h2>
              <p className="ka-small" style={{ marginTop: 6 }}>
                You turned the password on in Parent settings, so the arcade needs one before it locks. Prefer
                the padlock swipe? Switch back in Parent settings — the swipe is the default.
              </p>
              <div className="ka-parent-form">
                <PasswordSetup isSet={passwordSet} length={passLength} onSave={onPassword} />
              </div>
            </section>
          )}

          <div id="ka-go" className="ka-go-row">
            <button
              type="button"
              className="ka-btn is-go"
              data-primary
              disabled={!canPlay}
              onClick={() => {
                wakeAudio();
                say(kid.name.trim() ? `Let's play, ${kid.name.trim()}!` : "Let's play!");
                onPlay();
              }}
            >
              <Icon name="play" size={34} />
              {canPlay ? "Let’s play!" : !age ? "Pick an age first" : "Set a password first"}
            </button>
          </div>
        </div>
      </div>

      {cropping && (
        <PhotoCrop
          src={cropping}
          onCancel={() => setCropping(null)}
          onSave={(dataUrl) => {
            setKid({ ...kid, photo: dataUrl, look: { ...kid.look, base: "me" } });
            setCropping(null);
          }}
        />
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Crop the face: drag to move, slider to zoom, inside a round window. The
// result is drawn on a canvas and shrunk to 320 px — the original file is
// never kept.
// ---------------------------------------------------------------------------

const OUT = 320;
const VIEW = 260;

function PhotoCrop({ src, onCancel, onSave }: { src: string; onCancel: () => void; onSave: (dataUrl: string) => void }) {
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [zoom, setZoom] = useState(1);
  const [off, setOff] = useState({ x: 0, y: 0 });
  const drag = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const i = new Image();
    i.onload = () => setImg(i);
    i.src = src;
  }, [src]);

  // Draw a square of side VIEW/(cover*zoom) around the image centre + offset.
  const draw = (c: HTMLCanvasElement, size: number) => {
    if (!img) return;
    const ctx = c.getContext("2d");
    if (!ctx) return;
    const cover = Math.max(size / img.width, size / img.height) * zoom;
    const w = img.width * cover;
    const h = img.height * cover;
    const k = size / VIEW;
    ctx.clearRect(0, 0, size, size);
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, size, size);
    ctx.drawImage(img, (size - w) / 2 + off.x * k, (size - h) / 2 + off.y * k, w, h);
  };

  useEffect(() => {
    const c = canvas.current;
    if (!c || !img) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    c.width = VIEW * dpr;
    c.height = VIEW * dpr;
    draw(c, VIEW * dpr);
  });

  const down = (e: ReactPointerEvent) => {
    try { (e.target as Element).setPointerCapture?.(e.pointerId); } catch {}
    drag.current = { x: e.clientX, y: e.clientY, ox: off.x, oy: off.y };
  };
  const move = (e: ReactPointerEvent) => {
    const d = drag.current;
    if (!d) return;
    setOff({ x: d.ox + e.clientX - d.x, y: d.oy + e.clientY - d.y });
  };
  const up = () => (drag.current = null);

  const save = () => {
    const c = document.createElement("canvas");
    c.width = OUT;
    c.height = OUT;
    draw(c, OUT);
    onSave(c.toDataURL("image/jpeg", 0.85));
  };

  return (
    <Sheet title="Fit their face in the circle" onClose={onCancel}>
      <div className="ka-crop">
        <div className="ka-crop-view" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
          <canvas ref={canvas} style={{ width: VIEW, height: VIEW }} aria-label="Photo to crop — drag to move" />
          <span className="ka-crop-ring" aria-hidden />
        </div>
        <label className="ka-small" htmlFor="ka-zoom" style={{ marginTop: 16, display: "block" }}>
          Drag the photo to move it. Zoom:
        </label>
        <input
          id="ka-zoom"
          className="ka-range"
          type="range"
          min={1}
          max={3}
          step={0.01}
          value={zoom}
          onChange={(e) => setZoom(Number(e.target.value))}
        />
        <div className="ka-profile-actions" style={{ marginTop: 18 }}>
          <button type="button" className="ka-btn is-go" onClick={save} disabled={!img} style={{ minHeight: 60 }}>
            <Icon name="check" />
            Use this photo
          </button>
          <button type="button" className="ka-btn is-glass" onClick={onCancel}>
            Cancel
          </button>
        </div>
        <p className="ka-small ka-privacy" style={{ marginTop: 14 }}>
          <Icon name="lock" size={18} /> Shrunk to a small picture and kept only on this device.
        </p>
      </div>
    </Sheet>
  );
}
