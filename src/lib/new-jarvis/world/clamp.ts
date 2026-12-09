// ---------------------------------------------------------------------------
// The model's scene, made safe. Whatever comes back — a missing field, a made-
// up object ("telescope"), a colour name instead of hex, a beat aimed at an
// object that does not exist — becomes a SceneSpec the runtime can build.
// Unknown objects are not dropped: they map to the nearest model, or become a
// `custom` sculpture with their name on it. Pure.
// ---------------------------------------------------------------------------

import { clampPalette } from "./palettes";
import {
  ACTIONS,
  ACTIVITIES,
  BEHAVIORS,
  CAMERAS,
  CAST_KINDS,
  CAST_MOODS,
  LIGHTINGS,
  OBJECT_KINDS,
  PARTICLES,
  SHAPES,
  TRANSITIONS,
  WORLDS,
  type ActionKind,
  type Beat,
  type CustomShape,
  type ObjectKind,
  type ObjectSpec,
  type SceneSpec,
} from "./types";

const pick = <T extends string>(list: readonly T[], v: unknown, dflt: T): T =>
  typeof v === "string" && (list as readonly string[]).includes(v.trim().toLowerCase()) ? (v.trim().toLowerCase() as T) : dflt;

const num = (v: unknown, lo: number, hi: number, dflt: number) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : dflt;
};

const text = (v: unknown, max: number, dflt = "") => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : dflt);

/** A cheap stable hash → [0, 1). */
export function hash01(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 100000) / 100000;
}

/** Words a model reaches for that are not kit names, mapped to the nearest model. */
const SYNONYMS: [RegExp, ObjectKind][] = [
  [/magnif|loupe|microscope|telescope/, "magnifier"],
  [/microphone|\bmic\b/, "microphone"],
  [/camera|cinecam|\blens\b/, "camera"],
  [/spot ?light|stage ?light|flood ?light|fresnel/, "spotlight"],
  [/\breels?\b/, "film-reel"],
  [/\bfilm\b|negative|filmstrip/, "film-strip"],
  [/clapper|\bclap|\bslate\b/, "clapperboard"],
  [/timeline|edit(ing)? bay|\bsequencer?\b/, "timeline"],
  [/screen|monitor|display|billboard|\btv\b|projector|tablet|\bphone\b/, "screen"],
  [/\bchair\b|\bseat\b|throne/, "director-chair"],
  [/wave ?form|\baudio\b|sound ?wave|equali[sz]er|spectrum/, "waveform"],
  [/vinyl|\brecord\b|turntable|\bdisc\b/, "vinyl"],
  [/speaker|\bamp\b|subwoofer/, "speaker"],
  [/piano|\bkeyboard\b|\bsynth|\borgan\b/, "piano"],
  [/\bface\b|\bhead\b|\bbust\b|\bmask\b|portrait/, "face"],
  [/\bframes?\b|storyboard|keyframe|\bcards?\b|\bphotos?\b/, "frames"],
  [/mannequin|\bfigure\b|puppet|\bdoll\b|character|statue/, "mannequin"],
  [/\bui\b|interface|component|website|\bapps?\b|tower|skyscraper|framework/, "ui-tower"],
  [/\bpanel\b|\bwindow\b|dashboard|\bform\b|widget/, "ui-panel"],
  [/\bnodes?\b|\bgraph\b|network map|web of|constellation|\bmesh\b/, "node-graph"],
  [/terminal|console|\bcode\b|\beditor\b|\bide\b/, "terminal"],
  [/\bcrane\b|scaffold/, "crane"],
  [/neural|neuron|\bmodel\b|\blayers?\b|transformer|\bllm\b|machine learning|\bai\b|\bml\b/, "neural-net"],
  [/\bchip\b|\bcpu\b|\bgpu\b|processor|circuit|silicon|\bserver\b/, "chip"],
  [/\bcore\b|reactor|\bbrain\b|\bengine\b|\bheart\b|\bsun\b/, "orb-core"],
  [/candle|bar chart|ohlc/, "candles"],
  [/chart|\bprice\b|\bstock\b|\bcurve\b|\btrend\b/, "chart"],
  [/\bcoins?\b|money|\bgold\b|\btokens?\b|\bcash\b|treasure/, "coins"],
  [/\bgears?\b|\bcogs?\b|clockwork|mechanism|machine/, "gears"],
  [/conveyor|\bbelt\b|assembly line|\bqueue\b/, "conveyor"],
  [/\bpipes?\b|\btubes?\b|plumbing|pipeline|\bvalve\b/, "pipes"],
  [/robot|\barm\b|automaton/, "robot-arm"],
  [/shel(f|ves)\b|library|archive|database|catalog/, "bookshelf"],
  [/\bbooks?\b|\bpages?\b|journal|notebook|manual/, "books"],
  [/\bglobe\b|\bworld\b|\bearth\b|\bmaps?\b|\batlas\b/, "globe"],
  [/scroll|parchment|scripture|\bletter\b|document|\bpaper\b/, "scroll"],
  [/\btrees?\b|\bplants?\b|flower|forest|\bvines?\b|bonsai/, "tree"],
  [/crystal|\bgems?\b|diamond|quartz|shard|\bice\b/, "crystal"],
  [/monolith|pillar|obelisk|column|\bvault\b|\bsafe\b|\bdoor\b/, "monolith"],
  [/\bstairs?\b|staircase|ladder|\bsteps\b|\bramp\b/, "stairs"],
  [/planet|\bmoons?\b|\bstars?\b|asteroid/, "planet"],
  [/\blamp\b|lantern|light ?bulb|\bbulb\b/, "lamp"],
  [/pencil|\bpen\b|\bbrush\b|\bquill\b|\bmarker\b/, "pencil"],
  [/rocket|spaceship|starship|\bship\b|shuttle|\blaunch\b/, "rocket"],
  [/building|\bhouse\b|\bhome\b|castle|architecture|\bcity\b|\boffice\b/, "building"],
];

/** The kit model for any name, or null when only a custom sculpture will do. */
export function kindFor(v: unknown): ObjectKind | null {
  if (typeof v !== "string") return null;
  const s = v.trim().toLowerCase();
  if ((OBJECT_KINDS as readonly string[]).includes(s)) return s as ObjectKind;
  for (const [re, k] of SYNONYMS) if (re.test(s)) return k;
  return null;
}

const SAFE_ID = /[^a-z0-9_-]/g;

function clampObject(raw: unknown, i: number, maxScale: number): ObjectSpec | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const name = typeof r.kind === "string" ? r.kind : typeof r.name === "string" ? r.name : "";
  if (!name) return null;
  const kind = kindFor(name) ?? "custom";
  const label = text(r.label, 28) || (kind === "custom" ? text(name, 28) : "");
  const id = (text(r.id, 24).toLowerCase().replace(SAFE_ID, "") || `${kind.replace(/[^a-z]/g, "").slice(0, 6)}${i}`).slice(0, 24);
  const shape: CustomShape | undefined =
    kind === "custom" ? pick(SHAPES, r.shape, SHAPES[Math.floor(hash01(label || id) * SHAPES.length)]) : undefined;
  return {
    id,
    kind,
    scale: num(r.scale, 0.8, maxScale, Math.min(maxScale, 3)),
    ...(label ? { label } : {}),
    ...(typeof r.color === "string" && /^#?[0-9a-f]{6}$/i.test(r.color.trim()) ? { color: r.color.trim().startsWith("#") ? r.color.trim() : `#${r.color.trim()}` } : {}),
    behavior: pick(BEHAVIORS, r.behavior, "still"),
    ...(shape ? { shape } : {}),
  };
}

function clampBeat(raw: unknown, ids: Set<string>, heroId: string): Beat | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const verb = typeof r.do === "string" ? r.do : typeof r.action === "string" ? r.action : "";
  const act = pick(ACTIONS, verb, "inspect" as ActionKind);
  const t = typeof r.target === "string" ? r.target.trim().toLowerCase() : "";
  const target = t === "camera" || t === "cast" || ids.has(t) ? t : heroId;
  return { do: act, target, seconds: num(r.seconds, 1.5, 8, 3.5) };
}

/** A whole scene, or null when there is nothing usable (no hero at all). */
export function clampScene(raw: unknown): SceneSpec | null {
  if (!raw || typeof raw !== "object") return null;
  const r = (("scene" in (raw as object) ? (raw as { scene: unknown }).scene : raw) ?? {}) as Record<string, unknown>;
  const lighting = pick(LIGHTINGS, r.lighting, "studio");
  const rawObjects = Array.isArray(r.objects) ? r.objects : [];
  const hero = clampObject(r.hero ?? rawObjects[0], 0, 8);
  if (!hero) return null;
  const seen = new Set([hero.id]);
  const objects: ObjectSpec[] = [];
  for (const [i, o] of (r.hero ? rawObjects : rawObjects.slice(1)).entries()) {
    const c = clampObject(o, i + 1, 6);
    if (!c) continue;
    while (seen.has(c.id)) c.id = `${c.id}x`;
    seen.add(c.id);
    objects.push(c);
    if (objects.length >= 5) break;
  }
  const props = (Array.isArray(r.props) ? r.props : [])
    .map((p) => {
      const pr = (p && typeof p === "object" ? p : { kind: p }) as Record<string, unknown>;
      const kind = kindFor(pr.kind ?? pr.name);
      return kind ? { kind, count: Math.round(num(pr.count, 1, 12, 4)) } : null;
    })
    .filter((p): p is { kind: ObjectKind; count: number } => !!p)
    .slice(0, 3);
  const castRaw = r.cast && typeof r.cast === "object" ? (r.cast as Record<string, unknown>) : null;
  const cast =
    castRaw && (CAST_KINDS as readonly string[]).includes(String(castRaw.kind))
      ? { kind: pick(CAST_KINDS, castRaw.kind, "performer"), count: Math.round(num(castRaw.count, 1, 10, 4)), mood: pick(CAST_MOODS, castRaw.mood, "watch") }
      : null;
  const beats = (Array.isArray(r.beats) ? r.beats : [])
    .map((b) => clampBeat(b, seen, hero.id))
    .filter((b): b is Beat => !!b)
    .slice(0, 6);
  if (!beats.length) beats.push({ do: "inspect", target: hero.id, seconds: 4 });
  const subject = text(r.subject, 60, "Exploring");
  const concept = text(r.concept, 140, subject);
  const spec: SceneSpec = {
    id: "",
    subject,
    concept,
    // "Jarvis inspects the ledger." → "Inspects the ledger": the caption sits beside its name already.
    caption: (() => {
      const c = text(r.caption, 90, concept).replace(/^(jarvis|the agent|the character|it)\s+/i, "").replace(/[.!]+$/, "");
      return c.charAt(0).toUpperCase() + c.slice(1);
    })(),
    world: pick(WORLDS, r.world, "soundstage"),
    lighting,
    palette: clampPalette(r.palette, lighting),
    particles: pick(PARTICLES, r.particles, "dust"),
    fog: num(r.fog, 0, 1, 0.35),
    hero: { ...hero, scale: Math.max(hero.scale, 3) },
    objects,
    props,
    cast,
    beats,
    camera: pick(CAMERAS, r.camera, "orbit"),
    transition: pick(TRANSITIONS, r.transition, "morph"),
    activity: pick(ACTIVITIES, r.activity, "idle"),
  };
  spec.id = sceneId(spec);
  return spec;
}

/** Same contents → same id, so a repeated reply does not replay a transition. */
export function sceneId(s: Omit<SceneSpec, "id">): string {
  const key = [s.world, s.lighting, s.hero.kind, s.hero.label, ...s.objects.map((o) => `${o.kind}:${o.label ?? ""}`), s.subject].join("|");
  return `s${Math.floor(hash01(key) * 1e5).toString(36)}`;
}
