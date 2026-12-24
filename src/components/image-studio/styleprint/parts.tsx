"use client";

// Small pieces every screen uses: the Feature Rail each page opens with, the
// honest provider banner, the profile-versus-LoRA label, empty states that
// teach, and the style card.

import { CardSpotlight } from "@/components/aceternity/card-spotlight";
import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { BorderBeam } from "@/components/magicui/border-beam";
import { NumberTicker } from "@/components/magicui/number-ticker";
import type { Me, Styleprint } from "@/lib/image-studio/styleprint/types";
import { traits } from "@/lib/image-studio/styleprint/spec";
import { imageUrl } from "@/lib/image-studio/styleprint/images";
import { probeAnyDrawer, ENGINE_LABEL, type Engine } from "@/lib/images/pcDraw";
import { Icon, type IconName } from "./icons";
import { lookFor, Swatch, seedOf } from "./Swatch";

// ---------------------------------------------------------------------------
// Two real registry components, already ported into this repo under MIT:
// Magic UI's Number Ticker (every count on every page counts up to its real
// value) and its Border Beam (one travelling light around the one thing each
// page is actually about). Both carry data-component so the design check can
// see them, and both are restyled to the darkroom rather than left in their
// demo dress.
// ---------------------------------------------------------------------------

/** A real figure, counted up. Never a decorative number — these are live counts. */
export function Count({ value, one, many }: { value: number; one: string; many?: string }) {
  return (
    <span className="count">
      <NumberTicker value={value} className="count-n" data-component="@magicui/number-ticker" />
      <span> {value === 1 ? one : (many ?? `${one}s`)}</span>
    </span>
  );
}

/** The one thing a page is about, lit. */
export function Lit({ children, label }: { children: ReactNode; label: string }) {
  return (
    <div className="lit" data-standout={label}>
      {children}
      <BorderBeam size={220} duration={9} colorFrom="oklch(0.80 0.15 75)" colorTo="oklch(0.70 0.12 250)" dataComponent="@magicui/border-beam" />
    </div>
  );
}

// ---------------------------------------------------------------------------
// The Feature Rail: every page introduces itself with what it can do, in words.
// Marked data-rail so the design check can find it.
// ---------------------------------------------------------------------------

export interface Feature {
  icon: IconName;
  label: string;
  line: string;
  onClick?: () => void;
  href?: string;
}

export function FeatureRail({ page, features }: { page: string; features: Feature[] }) {
  return (
    /* The rail is on every screen and is in the FIRST paint — it is the page
       introducing itself before any data has arrived. Aceternity's Card
       Spotlight (MIT) rides on it so that first paint is already alive, and
       so every page carries a real sourced component without waiting on a
       fetch. The light is the same radial the registry draws; it holds still
       under prefers-reduced-motion. */
    <CardSpotlight className="feat" data-rail={page} data-component="@aceternity/card-spotlight">
      {features.map((f) =>
        f.onClick || f.href ? (
          <button key={f.label} className="feat-item" type="button" onClick={f.onClick}>
            <Icon name={f.icon} />
            <span>
              <b>{f.label}</b>
              {f.line}
            </span>
          </button>
        ) : (
          <div key={f.label} className="feat-item">
            <Icon name={f.icon} />
            <span>
              <b>{f.label}</b>
              {f.line}
            </span>
          </div>
        ),
      )}
    </CardSpotlight>
  );
}

// ---------------------------------------------------------------------------
// What can actually draw, said plainly, before anyone presses Generate.
// ---------------------------------------------------------------------------

export function ProviderNotice({ me }: { me: Me | null }) {
  // The server's `localUp` is always false on the live site: it runs on
  // Cloudflare and can only probe its OWN loopback, never the owner's PC. This
  // banner therefore announced "Nothing can draw pictures right now … start
  // WanGP" on every screen, including directly above a picture WanGP had just
  // drawn. The tab is the only thing that can reach the drawer, so the tab
  // answers; the server's word is only used until it has.
  const [tab, setTab] = useState<boolean | null>(null);
  const [engine, setEngine] = useState<Engine | null>(null);
  const [uploads, setUploads] = useState(false);
  useEffect(() => {
    let live = true;
    const look = () => void probeAnyDrawer(true).then((d) => { if (live) { setTab(d.up); setEngine(d.engine); setUploads(d.uploads); } });
    look();
    window.addEventListener("image-engine-change", look);
    return () => { live = false; window.removeEventListener("image-engine-change", look); };
  }, []);
  if (!me) return null;
  const { paidKeyed, paidAllowed } = me.lanes;
  const localUp = tab ?? me.lanes.localUp;
  // The owner's rule, 16 Dec 2026: free lanes only until they say otherwise.
  // So a key on its own is not a drawer any more, and this banner says the
  // true thing rather than offering a model the picker will refuse.
  const paidUp = paidKeyed && paidAllowed;
  if (localUp) {
    return (
      <div className="notice" data-tone="ok">
        <Icon name="check" />
        <p>
          {/* This used to say the paid lane was "the only one that takes a
              reference image". That was never true of WanGP -- its /health has
              reported refs: true all along -- and printing it told the owner
              their attached photo could not be used, while the code quietly
              threw it away. Measured 17 Dec 2026: the same prompt and seed
              gives a different picture with a reference than without. */}
          <b>Drawing free from your own PC.</b>{" "}
          {engine === "gflow"
            ? uploads
              ? `${ENGINE_LABEL.gflow} draws it, and takes the photo you attach so the picture keeps the likeness.`
              : `${ENGINE_LABEL.gflow} draws it — until you allow Flow uploads (run flow.mjs allow-uploads once) a photo you attach goes to Flux 2 Klein instead, which keeps the likeness.`
            : "Flux 2 Klein, in WanGP on your PC — it takes the photo you attach and keeps the likeness."}{" "}
          Nothing here is charged to you
          {paidUp
            ? " unless you pick the paid model yourself, which draws at 2048 px."
            : ", and paid image models are switched off."}
        </p>
      </div>
    );
  }
  if (paidUp) {
    return (
      <div className="notice">
        <Icon name="info" />
        <p>
          <b>WanGP isn&rsquo;t answering, so drawing costs credit.</b> Start WanGP in Pinokio to draw free on your own card instead.
        </p>
      </div>
    );
  }
  return (
    <div className="notice" data-tone="warn">
      <Icon name="warn" />
      <p>
        <b>Nothing can draw pictures right now.</b> The free drawer on your PC isn&rsquo;t answering — start WanGP in Pinokio — and paid image models are switched off, so nothing
        fell back to costing you money. {paidKeyed ? "Reading a picture and refining a style still work; those run on a free model." : "Reading a picture and refining a style need an AI key (OPENROUTER_API_KEY in Connections)."}{" "}
        Everything else on this screen works as it is.
      </p>
    </div>
  );
}

/** The truth label the brief asks for, in the words a person would use. */
export function LoraTruth() {
  return (
    <div className="notice">
      <Icon name="info" />
      <p>
        <b>A Styleprint is a style profile, not a trained model.</b> It is a written recipe — light, lens, colour, grain, the lot — sent with your prompt to an image model. Nothing here
        is a LoRA, and there is no adapter file to download. The specs are stored so that trained adapters can be added later without any of your styles changing.
      </p>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Empty states. Each one names its feature, says what it does, and carries the
// button that starts it — "Nothing here yet" on its own is a failure.
// ---------------------------------------------------------------------------

export function Empty({
  title,
  line,
  action,
  onAction,
  icon = "spark",
  primary = true,
}: {
  title: string;
  line: string;
  action?: string;
  onAction?: () => void;
  icon?: IconName;
  /** False where the page already has its one primary action elsewhere. */
  primary?: boolean;
}) {
  // On a page with nothing on it yet, the teaching card IS the page — so it is
  // the lit thing and its button is the primary action, rather than the screen
  // having neither.
  const body = (
    <div className="empty">
      <Icon name={icon} size={30} />
      <h3 className="h4">{title}</h3>
      <p>{line}</p>
      {action ? (
        <button className="btn" data-primary={primary ? "" : undefined} type="button" onClick={onAction}>
          <Icon name="create" />
          <span>{action}</span>
        </button>
      ) : null}
    </div>
  );
  return primary ? <Lit label="nothing-here-yet">{body}</Lit> : body;
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="field">
      <span>
        {label}
        {hint ? <i>{hint}</i> : null}
      </span>
      {children}
    </label>
  );
}

// ---------------------------------------------------------------------------
// The style card.
// ---------------------------------------------------------------------------

export function StyleCard({
  style,
  favorited,
  onOpen,
  onFavorite,
  wide = false,
}: {
  style: Styleprint;
  favorited?: boolean;
  onOpen: (id: string) => void;
  onFavorite?: (id: string, on: boolean) => void;
  wide?: boolean;
}) {
  const cover = style.examples[0] ?? style.previews[0] ?? null;
  const fan = [...style.examples, ...style.previews].slice(0, 3);
  const look = lookFor(style);
  // One badge decides the rank, one says what state the style is in. Three
  // badges is what overflowed a 166px card and clipped the third mid-word.
  const rank = style.featured ? "Featured" : style.staffPick ? "Staff pick" : null;
  const state = style.removed ? "Taken down" : style.visibility === "private" ? "Private" : !cover ? "Swatch" : null;
  const uses = style.uses >= 1000 ? `${(style.uses / 1000).toFixed(1)}k uses` : `${style.uses} uses`;
  return (
    <article className={`card${wide ? " card-wide" : ""}`} style={cover ? ({ ["--tint"]: cover.tint } as CSSProperties) : undefined}>
      <div className="card-art">
        {/* The picture is a convenience, not a control: clicking it opens the
            card for a mouse, while the real, labelled way in is the title
            button over it. Hidden from assistive tech on purpose — as a button
            it was 61 nameless controls on one screen, and as a labelled one it
            fought the title for the same name. */}
        {/* eslint-disable-next-line jsx-a11y/no-static-element-interactions, jsx-a11y/click-events-have-key-events */}
        <div className="card-shot" onClick={() => onOpen(style.id)} aria-hidden="true">
          {cover ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img className="card-img" src={imageUrl(cover.src, { style: style.id }, true)} alt="" style={{ background: cover.tint }} loading="lazy" />
          ) : (
            <Swatch look={look} seed={seedOf(style.id)} />
          )}
          {fan.length > 1 ? (
            <div className="fan">
              {fan.map((p) => (
                // eslint-disable-next-line @next/next/no-img-element
                <img key={p.src} src={imageUrl(p.src, { style: style.id }, true)} alt="" loading="lazy" />
              ))}
            </div>
          ) : null}
          <span className="card-scrim" />
        </div>
        {/* Outside the picture, so a screen reader still reaches them. */}
        <div className="card-rank">
          {rank ? (
            <span className="flag" data-tone="accent">
              {rank}
            </span>
          ) : null}
          {state ? <span className="flag">{state}</span> : null}
        </div>
        <div className="card-over">
          <b>
            <button type="button" className="as-link" onClick={() => onOpen(style.id)}>
              {style.name}
            </button>
          </b>
          <span className="card-uses">{uses}</span>
        </div>
      </div>
      <div className="card-body">
        <p className="card-desc">
          {style.description ||
            traits(style.spec, 2)
              .map((t) => t.text)
              .join(" · ")}
        </p>
        <div className="card-meta">
          <span className="who">
            <i />
            {style.creator}
          </span>
          <span>·</span>
          <span>{style.category}</span>
          {onFavorite ? (
            <button className="fav" type="button" aria-pressed={favorited ? "true" : "false"} onClick={() => onFavorite(style.id, !favorited)} style={{ marginLeft: "auto" }}>
              <Icon name="fav" size={18} />
              <span>{favorited ? "Favorited" : "Favorite"}</span>
            </button>
          ) : null}
        </div>
      </div>
    </article>
  );
}
