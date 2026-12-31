"use client";

// ---------------------------------------------------------------------------
// DTF Studio › the AI tab — the shop artist, in the Studio's left dock.
//
// The owner, 29 Dec 2026: *"remove the create tab page and put those features
// here in the studio page instead … add the jarvis chat harness that users can
// talk to … when a image is created in the ai agent tab it can either be put on a
// shirt or saved to the explore page as a reusable style."*
//
// One chat, no modes (owner, 31 Dec 2026: *"remove all those buttons and colors …
// add a new styles button, when this is clicked a pop up appears"*). The pick is
// direction 2, "Polished": docs/superpowers/specs/dtf-studio-create/design/styles-popup/.
//   ask      the artist answers with an idea, then up to two quick questions —
//            which look, any words — tapped or typed (interview.ts). The last
//            answer is the go-ahead; nothing is drawn before it. When there is
//            nothing left to ask, a "Like this?" card waits for a yes.
//   styles   one Styles button in the message box opens every style in Explore
//   result   the design shows on the Studio's shirt; Keep this one lands it as a
//            layer, and every other tool sits behind More tools
// Reading a style out of a picture is reached from Explore (?mode=style).
//
// Drawing happens in THIS tab (the Worker can't reach the PC): drawDesign in
// src/lib/dtf/create/client.ts. PC off → the confirmed brief goes to In Queue.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { ChatComposer } from "@/components/chat-shell/ChatComposer";
import "./create.css";
import { api as dtfApi } from "@/lib/dtf/client";
import { cardLines, draftBrief, hexToRgb, keyFor, styleFromBrief, lowContrastInks, placementOf, printPixels, shirtFromWords, shirtName } from "@/lib/dtf/create/brief";
import { assetUrl, checkWords, createApi, crop, cutout, drawDesign, exportPrintPng, measure, queueBrief, recolor, uploadRef, type DrawnVersion } from "@/lib/dtf/create/client";
import type { AlphaReport } from "@/lib/dtf/create/alpha";
import { trimBox } from "@/lib/dtf/create/alpha";
import { addVersion, canRedo, canUndo, currentVersion, goTo, newDesign, redo, undo } from "@/lib/dtf/create/library";
import { coverFor, coverForWords } from "@/lib/dtf/create/covers";
import { applyAnswer, matchAnswer, type Choice, type Question } from "@/lib/dtf/create/interview";
import { styleUsable } from "@/lib/dtf/create/styles";
import { actionFor, busyLine, isDrawYes, openingFor, placeholderFor } from "@/lib/dtf/create/turn";
import { MODES, PLACEMENTS, type CreateMode, type Design, type DesignBrief, type DesignVersion, type Placement, type ShirtStyle } from "@/lib/dtf/create/types";
import { useStyles } from "@/lib/dtf/create/useCreateData";
import { DEFAULT_BRAIN } from "@/lib/image-studio/styleprint/brains";
import { reportCaught } from "@/lib/site-errors/client";
import { StyleProfile, type Sample } from "./StyleProfile";

const StylesPopup = dynamic(() => import("./StylesPopup"), { ssr: false });

const SHIRTS = [
  { hex: "#121212", name: "Black" },
  { hex: "#f4f4f2", name: "White" },
  { hex: "#9aa0a8", name: "Heather" },
  { hex: "#d9c8a4", name: "Sand" },
  { hex: "#b3261e", name: "Red" },
  { hex: "#1d2a4d", name: "Navy" },
  { hex: "#22472f", name: "Forest" },
];

/** A colour from the words, snapped to the swatch it means (white #ffffff → the White swatch). */
function nearestShirt(hex: string | null): string | null {
  const rgb = hex ? hexToRgb(hex) : null;
  if (!rgb) return null;
  let best = SHIRTS[0].hex;
  let bestD = Infinity;
  for (const s of SHIRTS) {
    const c = hexToRgb(s.hex)!;
    const d = (c[0] - rgb[0]) ** 2 + (c[1] - rgb[1]) ** 2 + (c[2] - rgb[2]) ** 2;
    if (d < bestD) [best, bestD] = [s.hex, d];
  }
  // Only snap when it is plainly that swatch; an unusual colour keeps its own hex.
  return bestD < 60 ** 2 ? best : hex;
}

const shirtLabelOf = (hex: string) => SHIRTS.find((s) => s.hex === hex)?.name.toLowerCase() ?? shirtName(hex);

const SAMPLE_SUBJECTS = ["a cat wearing sunglasses", "a vintage rocket ship", "the word MOM inside a heart"];

interface Msg {
  id: number;
  role: "you" | "ai";
  text: string;
  pics?: string[];
  ideas?: string[];
  card?: { lines: { label: string; value: string }[]; title: string };
  /** A quick question; `picked` once it is answered. */
  quiz?: { q: Question; picked?: Choice };
  notes?: string[];
  queue?: boolean;
  redraw?: boolean;
  /** A style just saved from a design: offer to open it in Style mode. */
  saved?: ShirtStyle;
}

// Time-based, so a module reload (which resets a plain counter) can't reuse an id
// already on screen — that showed as duplicate-key errors on 29 Dec.
let seq = 0;
const msg = (m: Omit<Msg, "id">): Msg => ({ ...m, id: Date.now() * 1000 + (++seq % 1000) });

function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

type Tone = "ok" | "err";
type Action = { label: string; run: () => void };

export interface ArtistChatProps {
  /** Lands a finished design on the Studio garment, as a layer. */
  onPutOnShirt: (a: { assetId: string; width: number; height: number; name: string; replaces?: string | null }) => void;
  /** The garment colour on the Studio stage — what the artist designs for. */
  shirtHex: string;
  /** null while the account is still being read — no sign-in prompt flashes. */
  signedIn: boolean | null;
  /** The finished design, shown on the garment until it is kept or replaced. */
  onPreview: (a: { assetId: string; src: string; width: number; height: number; name: string; replaces?: string | null } | null) => void;
}

export function ArtistChat(props: ArtistChatProps) {
  const { styles, act: styleAct, loading: stylesLoading, error: stylesError, reload: reloadStyles } = useStyles();
  const [note, setNote] = useState<{ text: string; tone: Tone; action?: Action; id: number } | null>(null);
  const toast = useCallback((text: string, tone: Tone = "ok", action?: Action) => setNote({ text, tone, action, id: Date.now() }), []);
  useEffect(() => {
    if (!note || note.tone === "err" || note.action) return;
    const t = window.setTimeout(() => setNote((n) => (n?.id === note.id ? null : n)), 6000);
    return () => window.clearTimeout(t);
  }, [note]);

  const [mode, setMode] = useState<CreateMode>("design");
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [text, setText] = useState("");
  const [pending, setPending] = useState<{ id: string; url: string }[]>([]);
  const [refIds, setRefIds] = useState<string[]>([]);
  const [brief, setBrief] = useState<DesignBrief | null>(null);
  const [awaiting, setAwaiting] = useState(false);
  /** The quick questions still open, first one on screen. */
  const [quiz, setQuiz] = useState<Question[]>([]);
  const [picking, setPicking] = useState(false);
  const [keptId, setKeptId] = useState<string | null>(null);
  const [design, setDesign] = useState<Design | null>(null);
  const designRef = useRef<Design | null>(null);
  const [fresh, setFresh] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  // The after-draw proof-read runs in the background: shown, but it never locks a button.
  const [checking, setChecking] = useState<string | null>(null);
  const [styleId, setStyleId] = useState<string | undefined>();
  const [shirt, setShirt] = useState(props.shirtHex);
  const [more, setMore] = useState(false);
  const [brain, setBrain] = useState(DEFAULT_BRAIN);
  const [alpha, setAlpha] = useState<AlphaReport | null>(null);
  // Style mode
  const [draft, setDraft] = useState<ShirtStyle | null>(null);
  const [changed, setChanged] = useState<string[]>([]);
  const [samples, setSamples] = useState<Sample[]>([]);
  const [savedStyle, setSavedStyle] = useState(false);
  // Edit tools
  const [recolorFrom, setRecolorFrom] = useState<string | null>(null);
  const [recolorTo, setRecolorTo] = useState("#ffd23f");
  const [placement, setPlacement] = useState<Placement>("full-front");
  const [widthCm, setWidthCm] = useState(28);

  const log = useRef<HTMLDivElement>(null);
  const tools = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const style = useMemo(() => styles.find((s) => s.id === styleId) ?? null, [styles, styleId]);
  const v = design ? currentVersion(design) : null;
  const src = v ? (fresh[v.assetId] ?? assetUrl(v.assetId)) : null;
  const signedIn = props.signedIn !== false;

  // The garment on the stage is the shirt the artist designs for.
  useEffect(() => setShirt(props.shirtHex), [props.shirtHex]);

  // The design on screen is the one on the shirt, until it is kept as a layer.
  const { onPreview } = props;
  useEffect(() => {
    onPreview(v && src && design && mode !== "style" && v.assetId !== keptId ? { assetId: v.assetId, src, width: v.width, height: v.height, name: design.name, replaces: keptId } : null);
  }, [onPreview, v, src, design, mode, keptId]);
  useEffect(() => () => onPreview(null), [onPreview]);

  // ----- arrival: ?mode= ?style= ?design= ------------------------------------------
  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    const m = p.get("mode");
    if (m && MODES.some((x) => x.id === m)) setMode(m as CreateMode);
    const s = p.get("style");
    if (s) setStyleId(s);
    const edit = p.get("edit");
    if (edit) {
      setMode("style");
      createApi
        .styles()
        .then(({ styles: all }) => {
          const found = all.find((x) => x.id === edit);
          if (!found) {
            toast("That style isn't here any more.", "err");
            return;
          }
          // A starter is read-only: editing one makes it yours, as a copy.
          const own = found.origin === "starter" ? { ...found, id: "", origin: "duplicate" as const, name: `${found.name} copy`.slice(0, 48), uses: 0, favorite: undefined } : found;
          setDraft(own);
          setSavedStyle(false);
          setMsgs([msg({ role: "ai", text: `“${own.name}” is open. Tell me what to change — “grittier”, “swap the inks to gold and black” — or edit any trait on the right, then say “save it”.` })]);
        })
        .catch((err) => {
          reportCaught(err, "dtf-create/open-style");
          toast("That style couldn't be opened. Try again from Explore.", "err");
        });
    }
    const d = p.get("design");
    if (d) {
      createApi
        .designs()
        .then(({ designs }) => {
          const found = designs.find((x) => x.id === d);
          if (!found) {
            toast("That design isn't in your library any more.", "err");
            return;
          }
          designRef.current = found;
          setDesign(found);
          setBrief(found.brief);
          setMode(found.mode === "style" ? "design" : found.mode);
          setStyleId(found.brief.styleId);
          setShirt(found.brief.shirtColor);
          setPlacement(found.brief.placement);
          setWidthCm(found.brief.widthCm);
          setMsgs([msg({ role: "ai", text: `Opened “${found.name}” — version ${found.current + 1} of ${found.versions.length}. Say what to change, put it on the shirt, or save its look to Explore.` })]);
        })
        .catch((err) => {
          reportCaught(err, "dtf-create/open-design");
          toast("Your design couldn't be opened. Try again from My designs.", "err");
        });
    }
  }, [toast]);

  useEffect(() => {
    const saved = window.localStorage.getItem("dtf-create:brain");
    if (saved) setBrain(saved);
  }, []);

  useEffect(() => {
    const box = log.current;
    if (!box) return;
    // A question taller than the window is shown from its first line, not its last answer.
    const ask = [...box.querySelectorAll<HTMLElement>(".quiz:not([data-done])")].pop();
    const top = ask && !busy ? box.scrollTop + ask.getBoundingClientRect().top - box.getBoundingClientRect().top - 12 : Infinity;
    box.scrollTo({ top: Math.min(top, box.scrollHeight) });
  }, [msgs, busy]);

  // The "alpha ✓" is measured from the saved file, never assumed.
  useEffect(() => {
    setAlpha(null);
    if (!src) return;
    let live = true;
    measure(src)
      .then((r) => live && setAlpha(r))
      .catch((err) => reportCaught(err, "dtf-create/measure"));
    return () => {
      live = false;
    };
  }, [src]);

  const push = (m: Omit<Msg, "id">) => setMsgs((list) => [...list, msg(m)]);

  const switchMode = (m: CreateMode) => {
    if (m !== mode) startOver(m);
  };

  /** A clean chat. The finished design stays in My designs, and a kept one stays on the shirt. */
  const startOver = (m: CreateMode = mode) => {
    setMode(m);
    setMsgs([]);
    setBrief(null);
    setAwaiting(false);
    setQuiz([]);
    setDesign(null);
    designRef.current = null;
    setPending([]);
    setRefIds([]);
    setDraft(null);
    setChanged([]);
    setSamples([]);
    setSavedStyle(false);
    setMore(false);
    setKeptId(null);
    setStyleId(undefined);
  };

  // ----- persistence -----------------------------------------------------------------
  const persist = useCallback(
    async (d: Design) => {
      try {
        const r = await createApi.designAction({ action: "save", design: d });
        if (r.design) {
          designRef.current = r.design;
          setDesign(r.design);
        }
      } catch (err) {
        reportCaught(err, "dtf-create/design-save");
        toast(err instanceof Error ? `Not saved: ${err.message}` : "Your design wasn't saved.", "err", { label: "Try again", run: () => void persist(d) });
      }
    },
    [toast],
  );

  const adopt = (d: Design, save = true) => {
    designRef.current = d;
    setDesign(d);
    if (save) void persist(d);
  };

  /** A new version from an edit tool: upload the PNG, add it, save. */
  const addEdit = async (blob: Blob, note: string, size: { width: number; height: number }, preview?: string) => {
    const d = designRef.current;
    if (!d) return;
    const { asset } = await dtfApi.upload(blob, "processed", `${d.name}-${note}.png`.slice(0, 80));
    const r = await measureBlob(blob);
    const ver: DesignVersion = {
      id: `ver_${Math.random().toString(36).slice(2, 10)}`,
      assetId: asset.id,
      width: size.width,
      height: size.height,
      note,
      transparentShare: Math.round((r?.transparentShare ?? 0) * 1000) / 1000,
      createdAt: new Date().toISOString(),
    };
    if (preview) setFresh((f) => ({ ...f, [asset.id]: preview }));
    adopt(addVersion(d, ver));
  };

  // ----- drawing ------------------------------------------------------------------------
  const draw = async (b: DesignBrief, opts: { count?: number; note?: string; startVariant?: number } = {}) => {
    // The look travels in the brief, so an answer given a moment ago is the one drawn.
    const look = styles.find((s) => s.id === b.styleId) ?? null;
    setAwaiting(false);
    setQuiz([]);
    setBusy(busyLine("drawing"));
    // "Inspire" references shaped the plan in words; shown to Flux, it would edit
    // the picture's own subject back in. Portraits always need the faces.
    const keepRefs = b.kind !== "portrait" && b.refRole === "inspire" ? [] : [...refIds];
    const refining = !!designRef.current && !opts.startVariant;
    const cur = designRef.current ? currentVersion(designRef.current) : null;
    // A change keeps what was liked: the current artwork goes along as a reference —
    // but only when it cut clean and the plan names something to keep. Flux copies
    // a reference closely, so a picture with a painted-in panel or a misspelled
    // title would come straight back with the same mistakes (seen 29 Dec).
    if (refining && cur && alpha?.realAlpha && b.keep.length) keepRefs.unshift(cur.assetId);
    let n = 0;
    try {
      const res = await drawDesign(b, look, {
        count: opts.count ?? b.variations,
        refIds: keepRefs.slice(0, 3),
        startVariant: opts.startVariant,
        note: opts.note,
        onOne: (one: DrawnVersion) => {
          n++;
          setFresh((f) => ({ ...f, [one.version.assetId]: one.preview }));
          const d = designRef.current;
          const used: DesignBrief = one.faded ? { ...b, finish: "fade" } : b;
          const next = d ? addVersion({ ...d, brief: used }, one.version) : newDesign(used, one.version);
          designRef.current = next;
          setDesign(next);
          setBusy(`${busyLine("drawing")} ${n} of ${opts.count ?? b.variations} done`);
        },
      });
      if (!res.ok && res.unreachable) {
        push({ role: "ai", text: `${res.why} I can send this confirmed design to your PC's queue — it gets drawn as soon as the PC is on, and lands in your library.`, queue: true });
        return;
      }
      if (!res.ok) {
        reportCaught(new Error(res.why), "dtf-create/draw");
        push({ role: "ai", text: `That drawing didn't work: ${res.why}`, queue: true });
        return;
      }
      const d = designRef.current;
      if (d) {
        // Variations land as versions; show the first of this batch.
        const first = d.versions.length - res.drawn.length;
        const shown = goTo(d, Math.max(0, first));
        adopt(shown);
      }
      // Popularity only; never blocks the art.
      if (look) styleAct({ action: "use", id: look.id }).catch(() => undefined);
      const notes = res.drawn.map((x) => x.note).filter((x): x is string => !!x);
      const real = res.drawn.filter((x) => x.report.realAlpha).length;
      push({
        role: "ai",
        text:
          (res.drawn.length > 1 ? `${res.drawn.length} versions, tap one to see it on the shirt. ` : "Done. ") +
          (real !== res.drawn.length
            ? "It kept its background. Remove it in More tools if you want it gone."
            : res.drawn[0].faded
              ? `The whole scene stays and melts into the ${shirtLabelOf(b.shirtColor)} shirt, no box around it.`
              : "The background is cut away clean."),
        notes,
      });
      window.setTimeout(() => void proofRead(res.drawn[0].preview, b), 0);
    } catch (err) {
      reportCaught(err, "dtf-create/draw");
      push({ role: "ai", text: err instanceof Error ? `That drawing failed: ${err.message}` : "That drawing failed.", queue: true });
    } finally {
      setBusy(null);
    }
  };

  /** After a draw with words on it: read what was really drawn, and say so. */
  const proofRead = async (src: string, b: DesignBrief) => {
    setChecking(b.text.length ? "Proof-reading the lettering…" : "Checking no stray words crept in…");
    try {
      const r = await checkWords(src, b.text);
      if (!r.ran) {
        // Nothing to spell-check: an unread picture is not worth a message.
        if (b.text.length) push({ role: "ai", text: r.why });
        return;
      }
      if (!b.text.length) {
        // No words were asked for: stray lettering is the mistake to catch.
        if (r.read.replace(/[^A-Z]/g, "").length >= 3) push({ role: "ai", text: `You asked for no words, but the drawer added lettering (“${r.read}”). Try another, or erase it on the shirt.`, redraw: true });
        return;
      }
      if (r.ok) {
        push({ role: "ai", text: `Spelling checked: ${b.text.map((t) => `“${t}”`).join(", ")} is right.` });
        return;
      }
      const wrong = [...r.missing.map((m) => `“${m}” isn't on it as written`), ...r.nearMisses.map((w) => `“${w}” is misspelled`)];
      push({
        role: "ai",
        text: `Check the lettering before you print: ${wrong.join("; ")}. I read “${r.read || "no words"}”. Try another, or add the words with the Text tool, where they're set in a real font.`,
        redraw: true,
      });
    } catch (err) {
      reportCaught(err, "dtf-create/spell-check");
      if (b.text.length) push({ role: "ai", text: "The spelling check didn't run — read the words yourself before printing." });
    } finally {
      setChecking(null);
    }
  };

  const toQueue = async () => {
    if (!brief) return;
    setBusy("Sending it to your PC's queue…");
    try {
      const r = await queueBrief(brief, styles.find((s) => s.id === brief.styleId) ?? null, refIds);
      push({ role: "ai", text: r === "already" ? "That one is already in your PC's queue." : "Sent to your PC's queue (In Queue › DTF Studio). It'll be drawn as soon as the PC is on." });
    } catch (err) {
      reportCaught(err, "dtf-create/queue");
      toast("It couldn't be sent to the queue. Try again in a moment.", "err", { label: "Try again", run: () => void toQueue() });
    } finally {
      setBusy(null);
    }
  };

  // ----- the quick questions ------------------------------------------------------------
  /** Settle the question on screen: keep the answer, ask the next one, or draw. */
  const answer = (c: Choice) => {
    const [q, ...rest] = quiz;
    if (!q || !brief || busy) return;
    const next = applyAnswer(brief, q, c, styles);
    setBrief(next);
    if (q.step === "style") setStyleId(next.styleId);
    setMsgs((list) => {
      const at = list.findLastIndex((m) => m.quiz && !m.quiz.picked);
      const done = list.map((m, i) => (i === at ? { ...m, quiz: { q, picked: c } } : m));
      return rest.length ? [...done, msg({ role: "ai", text: "", quiz: { q: rest[0] } })] : done;
    });
    setQuiz(rest);
    if (!rest.length) void draw(next);
  };

  // ----- the Styles popup ----------------------------------------------------------------
  /** A style from the popup lands wherever the conversation is. */
  const takeStyle = (s: ShirtStyle) => {
    setPicking(false);
    const asked: Question = { step: "style", ask: "", choices: [] };
    const choice: Choice = { id: "popup", label: s.name, styleId: s.id, line: "From Styles" };
    if (quiz[0]?.step === "style") return answer(choice);
    setStyleId(s.id);
    if (design && !busy) {
      push({ role: "you", text: `Use ${s.name}` });
      const next = applyAnswer(design.brief, asked, choice, styles);
      setBrief(next);
      return void draw(next, { count: 1, startVariant: design.versions.length, note: s.name });
    }
    if (!brief) return void box.current?.focus();
    const next = applyAnswer(brief, asked, choice, styles);
    setBrief(next);
    if (awaiting) push({ role: "ai", text: "", card: { lines: cardLines(next, s), title: "Like this?" } });
  };

  const clearStyle = () => {
    setPicking(false);
    setStyleId(undefined);
    if (brief) setBrief({ ...brief, styleId: undefined });
  };

  const favourite = async (s: ShirtStyle) => {
    if (!signedIn) return toast("Sign in to keep favourites.", "err");
    try {
      await styleAct({ action: "favorite", id: s.id, on: !s.favorite });
    } catch (err) {
      toast(err instanceof Error ? err.message : "That favourite didn't save.", "err");
    }
  };

  // ----- one turn ---------------------------------------------------------------------
  const send = async (override?: string) => {
    const said = (override ?? text).trim();
    // A tapped look or idea still carries the photo waiting in the composer.
    const pics = pending;
    const action = actionFor({ text: said, pictures: pics.length, mode, awaitingConfirm: awaiting, drawn: !!design, styleUsable: !!draft && styleUsable(draft), busy: !!busy });
    if (action === "nothing") return;
    if (!signedIn) {
      toast("Sign in first — the artist keeps your pictures and designs with your account.", "err");
      return;
    }
    push({ role: "you", text: said, pics: pics.map((p) => p.url) });
    // "for a white tee" moves the swatch, so the page and the artist agree.
    const named = nearestShirt(shirtFromWords(said));
    const shirtNow = named ?? shirt;
    if (named && named !== shirt) setShirt(named);
    if (!override) setText("");
    setPending([]);
    const allRefs = [...refIds, ...pics.map((p) => p.id)].slice(-3);
    if (pics.length) setRefIds(allRefs);

    if (action === "draw" && brief) return draw(brief);
    if (quiz.length && brief && !pics.length) {
      if (isDrawYes(said)) return draw(brief);
      const c = matchAnswer(quiz[0], said, styles);
      if (c) return answer(c);
    }
    // Not an answer: the artist hears it, and asks again if it still needs to.
    setQuiz([]);
    if (action === "save-style") return saveStyle();
    if (mode === "style") return styleTurn(said, allRefs, pics.map((p) => p.id));

    setBusy(busyLine(action));
    try {
      const history = msgs.slice(-10).map((m) => ({ role: m.role === "you" ? ("user" as const) : ("assistant" as const), content: m.text || (m.quiz ? `${m.quiz.q.ask}${m.quiz.picked ? ` (they picked: ${m.quiz.picked.label})` : ""}` : "") })).filter((m) => m.content);
      const r = await createApi.chat({
        mode,
        message: said,
        history,
        brief,
        drawn: !!design,
        shirtColor: shirtNow,
        styleId,
        referenceAssetIds: allRefs,
        brain,
        interview: !design,
      });
      const ask = r.brief && !design ? (r.questions ?? []) : [];
      if (r.brief) {
        setBrief(r.brief);
        setQuiz(ask);
        setAwaiting(!ask.length);
        if (r.brief.shirtColor) setShirt(r.brief.shirtColor);
        setPlacement(r.brief.placement);
        setWidthCm(r.brief.widthCm);
      }
      push({
        role: "ai",
        text: [r.reply, ask.length ? null : r.question].filter(Boolean).join("\n\n"),
        ideas: !ask.length && r.ideas.length ? r.ideas : undefined,
        card: r.brief && !ask.length ? { lines: r.card.length ? r.card : cardLines(r.brief, style), title: design ? "Change it like this?" : "Like this?" } : undefined,
        notes: [...r.notes, ...(r.offline ? ["The AI artist is offline, so this plan came from the shop's own rules — it still draws the same way."] : [])],
      });
      if (ask.length) push({ role: "ai", text: "", quiz: { q: ask[0] } });
    } catch (err) {
      reportCaught(err, "dtf-create/chat");
      push({ role: "ai", text: err instanceof Error ? `I couldn't answer that: ${err.message}` : "I couldn't answer that — try again." });
    } finally {
      setBusy(null);
    }
  };

  // ----- style mode ---------------------------------------------------------------
  const styleTurn = async (said: string, refs: string[], newRefs: string[]) => {
    setBusy(busyLine(newRefs.length ? "read-style" : "talk"));
    try {
      const r = await createApi.style({ message: said || "Read the style of this picture.", referenceAssetIds: newRefs.length ? newRefs : refs, current: draft, brain });
      setDraft(r.style);
      setChanged(r.changed);
      setSavedStyle(false);
      push({ role: "ai", text: r.reply, notes: [...r.notes, ...(r.changed.length ? [`Changed: ${r.changed.join(", ")}`] : [])] });
    } catch (err) {
      reportCaught(err, "dtf-create/style");
      push({ role: "ai", text: err instanceof Error ? `I couldn't read that: ${err.message}` : "I couldn't read that style — try again." });
    } finally {
      setBusy(null);
    }
  };

  const saveStyle = async () => {
    if (!draft) return;
    setBusy(busyLine("save-style"));
    try {
      const s = await styleAct({ action: "save", style: draft });
      if (s) {
        setDraft(s);
        setSavedStyle(true);
        push({ role: "ai", text: `Saved “${s.name}” to Explore. It's in Styles too.` });
        toast(`“${s.name}” is in Explore.`, "ok", { label: "Open Explore", run: () => (window.location.href = `/apps/dtf-studio/explore?open=${s.id}`) });
      }
    } catch (err) {
      toast(err instanceof Error ? err.message : "The style wasn't saved.", "err", { label: "Try again", run: () => void saveStyle() });
    } finally {
      setBusy(null);
    }
  };

  const previewStyle = async () => {
    if (!draft) return;
    setSamples(SAMPLE_SUBJECTS.map((s) => ({ subject: s, src: null })));
    setBusy("Drawing three new subjects in this style…");
    let first: string | null = null;
    for (const subject of SAMPLE_SUBJECTS) {
      const b = { ...draftBrief("design", subject, shirt), variations: 1 };
      try {
        const r = await drawDesign(b, draft, { count: 1, refIds: [] });
        if (r.ok) {
          first ??= r.drawn[0].version.assetId;
          setSamples((list) => list.map((x) => (x.subject === subject ? { ...x, src: r.drawn[0].preview } : x)));
        } else {
          setSamples((list) => list.map((x) => (x.subject === subject ? { ...x, failed: r.unreachable ? "PC is off" : "didn't draw" } : x)));
          if (r.unreachable) {
            push({ role: "ai", text: `${r.why} Previews need your PC — you can still save the style and use it later.` });
            break;
          }
        }
      } catch (err) {
        reportCaught(err, "dtf-create/style-preview");
        setSamples((list) => list.map((x) => (x.subject === subject ? { ...x, failed: "didn't draw" } : x)));
      }
    }
    if (first) setDraft((d) => (d ? { ...d, previewAssetId: first! } : d));
    setBusy(null);
  };

  // ----- attaching pictures -----------------------------------------------------------
  const attach = async (files: File[]) => {
    if (!signedIn) {
      toast("Sign in to add pictures — they're kept private with your account.", "err");
      return;
    }
    setBusy("Adding your picture…");
    try {
      for (const f of files.slice(0, 3)) {
        const id = await uploadRef(f);
        setPending((p) => [...p, { id, url: URL.createObjectURL(f) }].slice(-3));
      }
    } catch (err) {
      reportCaught(err, "dtf-create/attach");
      toast(err instanceof Error ? `That picture didn't upload: ${err.message}` : "That picture didn't upload.", "err");
    } finally {
      setBusy(null);
    }
  };

  // ----- edit tools ---------------------------------------------------------------------
  const tool = async (label: string, run: () => Promise<void>) => {
    if (!v || busy) return;
    setBusy(label);
    try {
      await run();
    } catch (err) {
      reportCaught(err, `dtf-create/tool-${label}`);
      toast(err instanceof Error ? `${label.replace("…", "")} didn't work: ${err.message}` : "That didn't work.", "err");
    } finally {
      setBusy(null);
    }
  };

  const removeBg = () =>
    tool("Removing the background…", async () => {
      // Pressed on purpose: cut even a backdrop the automatic pass kept whole.
      const c = await cutout(src!, designRef.current ? keyFor(designRef.current.brief.palette).hex : undefined, { force: true });
      if (c.background === "none") {
        if (alpha && !alpha.realAlpha && designRef.current) {
          const d = designRef.current;
          toast("This backdrop is painted in and shaded, so it can't be cut away without cutting into the art. Draw it again — the drawer is told to leave the background flat.", "err", {
            label: "Draw it again",
            run: () => void draw(d.brief, { count: 1, startVariant: d.versions.length, note: "redrawn" }),
          });
        } else toast("There's no background left around this artwork — it's already transparent.", "ok");
        return;
      }
      await addEdit(c.blob, "background removed", { width: c.width, height: c.height }, c.dataUrl);
    });

  /** Undo a cut nobody wanted: the picture as drawn becomes the next version. */
  const restoreBg = () =>
    tool("Putting the background back…", async () => {
      const raw = v?.rawAssetId;
      const d = designRef.current;
      if (!raw || !d) return;
      const url = assetUrl(raw);
      const size = await new Promise<{ w: number; h: number }>((ok, no) => {
        const img = new Image();
        img.crossOrigin = "anonymous";
        img.onload = () => ok({ w: img.naturalWidth, h: img.naturalHeight });
        img.onerror = () => no(new Error("the picture as drawn couldn't be loaded"));
        img.src = url;
      });
      adopt(addVersion(d, { id: `ver_${Math.random().toString(36).slice(2, 10)}`, assetId: raw, width: size.w, height: size.h, note: "background restored", transparentShare: 0, createdAt: new Date().toISOString() }));
    });

  /** "Keep this one": the previewed design becomes a layer on the garment, right there. */
  const keep = () => {
    if (!v || !design) return;
    setKeptId(v.assetId);
    props.onPutOnShirt({ assetId: v.assetId, width: v.width, height: v.height, name: design.name, replaces: keptId === v.assetId ? null : keptId });
    push({ role: "ai", text: "It's on your shirt. Move or resize it there, or tell me what to change." });
  };

  /** "Try another": the same idea drawn once more, next to the first. */
  const again = (shirtColor?: string) => {
    if (!design) return;
    const b = { ...design.brief, ...(shirtColor ? { shirtColor } : {}) };
    setBrief(b);
    void draw(b, { count: 1, startVariant: design.versions.length, note: shirtColor ? `for ${shirtLabelOf(shirtColor)}` : "another take" });
  };

  /** "Save style to Explore": the design's LOOK read into a reusable style — never the picture itself. */
  const saveLook = async () => {
    if (!v || !design || busy) return;
    setBusy("Reading the look of this design into a style…");
    try {
      // The AI reader first; when it can't answer (free models at their daily cap),
      // the design's own confirmed plan says how it was made — never a dead button.
      let read: { style: ShirtStyle; notes: string[] };
      try {
        const r = await createApi.style({
          message: "Read the style of this design so it can be reused on completely different subjects. Name it after its look, not its subject.",
          referenceAssetIds: [v.assetId],
          current: null,
          brain,
        });
        read = { style: r.style, notes: r.notes };
      } catch (err) {
        reportCaught(err, "dtf-studio-ai/read-look");
        read = { style: styleFromBrief(design.brief, v.assetId), notes: ["The AI reader is busy, so this style was written from the design's own plan — fine-tune it any time."] };
      }
      const saved = await styleAct({ action: "save", style: { ...read.style, previewAssetId: v.assetId } });
      if (!saved) throw new Error("Explore didn't take it");
      setStyleId(saved.id);
      push({ role: "ai", text: `Saved “${saved.name}” to Explore as a reusable style. Your next design will use it.`, notes: read.notes, saved });
      toast(`“${saved.name}” is in Explore.`, "ok", { label: "Open Explore", run: () => (window.location.href = `/apps/dtf-studio/explore?open=${saved.id}`) });
    } catch (err) {
      reportCaught(err, "dtf-studio-ai/save-look");
      toast(err instanceof Error ? `The style wasn't saved: ${err.message}` : "The style wasn't saved.", "err", { label: "Try again", run: () => void saveLook() });
    } finally {
      setBusy(null);
    }
  };

  const trim = () =>
    tool("Trimming to the artwork…", async () => {
      const r = await measure(src!);
      const t = trimBox(r, v!.width, v!.height);
      if (t.w >= v!.width - 2 && t.h >= v!.height - 2) {
        toast("It's already trimmed tight to the artwork.", "ok");
        return;
      }
      const blob = await crop(src!, t);
      await addEdit(blob, "trimmed", { width: t.w, height: t.h });
    });

  const doRecolor = () =>
    tool("Recolouring…", async () => {
      if (!recolorFrom) return;
      const blob = await recolor(src!, recolorFrom, recolorTo);
      await addEdit(blob, `recoloured ${recolorFrom}→${recolorTo}`, { width: v!.width, height: v!.height });
      setRecolorFrom(null);
    });

  const variations = () => {
    if (!design) return;
    void draw(design.brief, { count: 2, startVariant: design.versions.length, note: "variation" });
  };

  const placementInfo = placementOf(placement);
  const aspect = v ? v.height / v.width : placementInfo.heightCm / placementInfo.widthCm;
  const heightCm = Math.round(widthCm * aspect * 10) / 10;
  const px = printPixels({ widthCm, heightCm });
  const enlarge = v ? px.width / v.width : 1;

  const exportPng = () =>
    tool("Rendering the print file…", async () => {
      const out = await exportPrintPng(src!, widthCm, heightCm, 300);
      download(out.blob, `${(design?.name ?? "design").replace(/[^\w-]+/g, "-")}-${out.width}x${out.height}-300dpi.png`);
      toast(`Downloaded ${out.width} × ${out.height} px PNG at 300 DPI, transparent.`, "ok");
    });

  const warnings = useMemo(() => {
    const w: string[] = [];
    const inks = design?.brief.palette ?? brief?.palette ?? [];
    const low = lowContrastInks(inks, shirt);
    if (low.length) w.push(`${low.length === 1 ? `One ink (${low[0]}) barely shows` : `${low.length} inks (${low.join(", ")}) barely show`} on a ${shirtLabelOf(shirt)} shirt — say “add a keyline” or pick another shirt.`);
    if (v && enlarge > 4) w.push(`Drawn at ${v.width} px, printing at ${px.width} px — ${enlarge.toFixed(1)}× enlargement. Fine for bold art; fine detail will soften.`);
    if (alpha && !alpha.realAlpha) w.push("This version still has a background — press Remove background.");
    return w;
  }, [design, brief, shirt, v, enlarge, px.width, alpha]);

  // A fade is made of the shirt's own colour, so another shirt needs its own drawing.
  const wrongShirt = !!design && design.brief.finish === "fade" && nearestShirt(design.brief.shirtColor) !== nearestShirt(props.shirtHex);
  const openQuiz = [...msgs].reverse().find((m) => m.quiz && !m.quiz.picked)?.id;
  const lastCardId = [...msgs].reverse().find((m) => m.card)?.id;
  const sendLabel = mode === "style" ? (draft && styleUsable(draft) && /^\s*(save|approve|keep it)/i.test(text) ? "Save it" : "Send") : awaiting && isDrawYes(text) ? "Draw it" : "Send";

  return (
    <div className="dtfc dtfp">
      <div className="ph">
        <strong>{mode === "style" ? "Read a style" : "AI artist"}</strong>
        {mode === "style" && (
          <button className="cbtn xs" type="button" onClick={() => switchMode("design")}>
            Back to designing
          </button>
        )}
        {mode !== "style" && design && (
          <button className="cbtn xs" type="button" onClick={() => startOver("design")} disabled={!!busy}>
            New design
          </button>
        )}
      </div>

      <div className="log" ref={log} aria-live="polite" data-component="jarvis-chat">
            <div className="msg ai">
              <div className="b">{openingFor(mode)}</div>
            </div>
            {msgs.map((m) => (
              <div key={m.id} className={`msg ${m.role === "you" ? "me" : "ai"}`} style={m.card || m.quiz ? { maxWidth: "100%", width: "100%" } : undefined}>
                {m.pics?.length ? (
                  <div className="pics">
                    {m.pics.map((p) => (
                      <img key={p} src={p} alt="Your picture" />
                    ))}
                  </div>
                ) : null}
                {m.text && <div className="b">{m.text}</div>}
                {m.quiz && <Quiz quiz={m.quiz} styles={styles} live={m.id === openQuiz && quiz.length > 0 && !busy} onPick={answer} />}
                {m.ideas && (
                  <div className="quick">
                    {m.ideas.map((idea) => (
                      <button key={idea} type="button" onClick={() => void send(`Let's go with: ${idea}`)} disabled={!!busy}>
                        {idea}
                      </button>
                    ))}
                  </div>
                )}
                {m.card && brief && (
                  <div className="confirm" data-standout={m.id === lastCardId ? "confirm-card" : undefined}>
                    <h2>{m.card.title}</h2>
                    <dl>
                      {m.card.lines.map((l) => (
                        <div key={l.label} style={{ display: "contents" }}>
                          <dt>{l.label}</dt>
                          <dd>{l.value}</dd>
                        </div>
                      ))}
                    </dl>
                    {brief.palette.length > 0 && (
                      <div className="inks">
                        {brief.palette.map((c) => (
                          <span key={c} style={{ ["--c" as string]: c }}>
                            {c}
                          </span>
                        ))}
                      </div>
                    )}
                    {m.id === lastCardId && awaiting && (
                      <div className="acts">
                        <button className="cbtn go" type="button" onClick={() => { push({ role: "you", text: "Draw it" }); void draw(brief); }} disabled={!!busy}>
                          Draw it
                        </button>
                        <button className="cbtn" type="button" onClick={() => { setAwaiting(false); box.current?.focus(); }}>
                          Change something
                        </button>
                        <button
                          type="button"
                          className="tog"
                          role="switch"
                          aria-checked={brief.variations > 1}
                          onClick={() => setBrief({ ...brief, variations: brief.variations > 1 ? 1 : 3 })}
                        >
                          <i /> {brief.variations > 1 ? `${brief.variations} variations` : "1 version"}
                        </button>
                      </div>
                    )}
                  </div>
                )}
                {m.notes?.map((n) => (
                  <span key={n} className="note">
                    {n}
                  </span>
                ))}
                {m.redraw && design && (
                  <div className="acts" style={{ marginTop: 6 }}>
                    <button className="cbtn sm go" type="button" disabled={!!busy} onClick={() => void draw(design.brief, { count: 1, startVariant: design.versions.length, note: "redrawn" })}>
                      Draw it again
                    </button>
                    {v && (
                      <button className="cbtn sm" type="button" onClick={keep}>
                        Keep it and fix the words with Text
                      </button>
                    )}
                  </div>
                )}
                {m.saved && (
                  <div className="acts" style={{ marginTop: 6 }}>
                    <button
                      className="cbtn sm"
                      type="button"
                      onClick={() => {
                        const st = m.saved!;
                        switchMode("style");
                        setDraft(st);
                        setSavedStyle(true);
                      }}
                    >
                      Fine-tune “{m.saved.name}”
                    </button>
                  </div>
                )}
                {m.queue && brief && (
                  <div className="acts" style={{ marginTop: 6 }}>
                    <button className="cbtn sm go" type="button" onClick={() => void toQueue()} disabled={!!busy}>
                      Send to my PC's queue
                    </button>
                    <button className="cbtn sm" type="button" onClick={() => void draw(brief)} disabled={!!busy}>
                      Try drawing again
                    </button>
                  </div>
                )}
              </div>
            ))}
        {mode === "style" && draft && (
          <div className="pstyle">
            <p className="lbl">The style · {savedStyle ? "saved to Explore" : "draft — not saved"}</p>
            <StyleProfile
              style={draft}
              changed={changed}
              samples={samples}
              busy={busy}
              saved={savedStyle}
              onChange={(s) => {
                setDraft(s);
                setSavedStyle(false);
              }}
              onPreview={() => void previewStyle()}
              onSave={() => void saveStyle()}
              onUse={() => {
                const id = draft?.id;
                switchMode("design");
                setStyleId(id);
                toast("Style picked. Tell the artist what goes on the shirt.");
              }}
              onRefine={() => box.current?.focus()}
            />
          </div>
        )}
        {mode !== "style" && design && v && src && (
          <div className="result" data-standout="result-card">
            {wrongShirt && (
              <div className="swap">
                <span>
                  Made for a {shirtLabelOf(design.brief.shirtColor)} shirt. This one is {shirtLabelOf(nearestShirt(props.shirtHex) ?? props.shirtHex)}.
                </span>
                <button className="cbtn xs" type="button" onClick={() => again(nearestShirt(props.shirtHex) ?? props.shirtHex)} disabled={!!busy}>
                  Draw it for this shirt
                </button>
              </div>
            )}
            <div className="acts">
              <button className="cbtn go" type="button" onClick={keep} disabled={!!busy}>
                {keptId === v.assetId ? "Add it again" : "Keep this one"}
              </button>
              <button className="cbtn" type="button" onClick={() => again()} disabled={!!busy}>
                Try another
              </button>
              <button className="cbtn" type="button" onClick={() => setPicking(true)} disabled={!!busy}>
                Change style
              </button>
              <button className="cbtn" type="button" aria-expanded={more} onClick={() => { setMore((x) => !x); if (!more) window.setTimeout(() => tools.current?.scrollIntoView({ block: "start", behavior: "smooth" }), 30); }}>
                {more ? "Fewer tools" : "More tools"}
              </button>
            </div>
            {design.versions.length > 1 && (
                  <div>
                    <p className="lbl">
                      Versions · {design.current + 1} of {design.versions.length}
                    </p>
                    <div className="vars" data-standout="version-rail">
                      {design.versions.slice(-8).map((ver) => {
                        const i = design.versions.indexOf(ver);
                        return (
                          <button key={ver.id} type="button" aria-pressed={i === design.current} onClick={() => adopt(goTo(design, i))} title={ver.note}>
                            <div>
                              <img src={fresh[ver.assetId] ?? assetUrl(ver.assetId)} alt="" loading="lazy" />
                            </div>
                            <span>
                              v{i + 1} · {ver.note}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                    <div className="row" style={{ marginTop: 10 }}>
                      <button className="cbtn xs" type="button" onClick={() => adopt(undo(design))} disabled={!canUndo(design)}>
                        ↶ Undo
                      </button>
                      <button className="cbtn xs" type="button" onClick={() => adopt(redo(design))} disabled={!canRedo(design)}>
                        ↷ Redo
                      </button>
                      <button className="cbtn xs" type="button" onClick={() => adopt(goTo(design, 0))} disabled={design.current === 0}>
                        Back to the original
                      </button>
                    </div>
                  </div>
            )}

            {more && (
              <>
                  <div ref={tools}>
                    <p className="lbl">Edit</p>
                    <div className="row">
                      <button className="cbtn xs" type="button" onClick={() => void saveLook()} disabled={!!busy || !signedIn}>
                        Save style to Explore
                      </button>
                      {v.rawAssetId && (
                        <button className="cbtn xs" type="button" onClick={restoreBg} disabled={!!busy}>
                          Restore background
                        </button>
                      )}
                      <button className="cbtn xs" type="button" onClick={removeBg} disabled={!!busy}>
                        Remove background
                      </button>
                      <button className="cbtn xs" type="button" onClick={() => setRecolorFrom(recolorFrom ? null : (design.brief.palette[0] ?? "#ffffff"))} disabled={!!busy} aria-expanded={!!recolorFrom}>
                        Recolour
                      </button>
                      <button className="cbtn xs" type="button" onClick={trim} disabled={!!busy}>
                        Trim to the art
                      </button>
                      <button className="cbtn xs" type="button" onClick={variations} disabled={!!busy}>
                        Two more versions
                      </button>
                      <button
                        className="cbtn xs"
                        type="button"
                        onClick={() => {
                          setText(`Fix the text — it should read exactly: ${design.brief.text.map((t) => `“${t}”`).join(" ") || "“…”"}`);
                          box.current?.focus();
                        }}
                      >
                        Fix text
                      </button>
                    </div>
                    {recolorFrom && (
                      <div className="row" style={{ marginTop: 10, alignItems: "center" }}>
                        <span style={{ color: "var(--ink-2)" }}>Change</span>
                        {(design.brief.palette.length ? design.brief.palette : ["#ffffff"]).map((c) => (
                          <button key={c} type="button" className="chip" aria-pressed={recolorFrom === c} onClick={() => setRecolorFrom(c)} style={{ paddingRight: 16, outline: recolorFrom === c ? "2px solid var(--cyan)" : undefined }}>
                            <i style={{ width: 18, height: 18, borderRadius: 999, background: c, border: "2px solid #000" }} /> {c}
                          </button>
                        ))}
                        <label style={{ display: "flex", alignItems: "center", gap: 8 }}>
                          to <input type="color" value={recolorTo} onChange={(e) => setRecolorTo(e.target.value)} style={{ width: 44, height: 44, border: 0, background: "none" }} aria-label="New colour" />
                        </label>
                        <button className="cbtn xs go" type="button" onClick={doRecolor} disabled={!!busy}>
                          Apply
                        </button>
                      </div>
                    )}
                    <p className="tip">For new words, a new pose or other colours, just say so in the chat. The original is always kept.</p>
                  </div>

                  <div>
                    <p className="lbl">Print file</p>
                    <div className="grid2">
                      <label className="field">
                        Placement
                        <select
                          value={placement}
                          data-component="originui-select"
                          onChange={(e) => {
                            const p = e.target.value as Placement;
                            setPlacement(p);
                            const box = placementOf(p);
                            setWidthCm(Math.min(box.widthCm, Math.round((box.heightCm / aspect) * 10) / 10));
                          }}
                        >
                          {PLACEMENTS.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.label} · {p.widthCm}×{p.heightCm} cm
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="field">
                        Width (cm) · height follows
                        <input type="number" min={3} max={40} step={0.5} value={widthCm} onChange={(e) => setWidthCm(Math.max(3, Math.min(40, Number(e.target.value) || 3)))} />
                      </label>
                    </div>
                    <div className="acts">
                      <button className="cbtn go sm" type="button" onClick={exportPng} disabled={!!busy || !v}>
                        Download PNG
                      </button>
                    </div>
                  </div>
              <div className="spec" aria-label="Print check">
                <span>
                  {px.width}×{px.height} px @300
                </span>
                {v && (
                  <span>
                    drawn {v.width}×{v.height}
                  </span>
                )}
                {alpha ? (
                  alpha.realAlpha ? (
                    <span className="ok">✓ real alpha · {Math.round(alpha.transparentShare * 100)}% clear · corners clear</span>
                  ) : (
                    <span className="no">! background still there</span>
                  )
                ) : v ? (
                  <span>checking alpha…</span>
                ) : (
                  <span>transparent by default</span>
                )}
              </div>
              {warnings.length > 0 && (
                <ul className="checks">
                  {warnings.map((w) => (
                    <li key={w} className="w">
                      {w}
                    </li>
                  ))}
                </ul>
              )}

              </>
            )}
          </div>
        )}
        {(busy ?? checking) && (
          <div className="msg ai">
            <span className="typing" role="status">
              <i />
              <i />
              <i /> {busy ?? checking}
            </span>
          </div>
        )}
      </div>

      {props.signedIn === false && (
        <div className="ptoast">
          <span>Sign in to talk to the artist — your pictures, designs and styles are kept with your account.</span>
          <a className="cbtn xs go" href="/login?next=/apps/dtf-studio%3Ftool%3Dai">
            Sign in
          </a>
        </div>
      )}

      {note && (
        <div className={`ptoast ${note.tone}`} role={note.tone === "err" ? "alert" : "status"}>
          <span>{note.text}</span>
          {note.action && (
            <button
              type="button"
              onClick={() => {
                const run = note.action!.run;
                setNote(null);
                run();
              }}
            >
              {note.action.label}
            </button>
          )}
          <button type="button" aria-label="Dismiss" onClick={() => setNote(null)}>
            ✕
          </button>
        </div>
      )}

          <div className="composer">
        <ChatComposer
          value={text}
          onChange={setText}
          onSend={() => void send()}
          busy={!!busy}
          placeholder={quiz[0] ? (quiz[0].step === "style" ? "Tap an answer, or type your own" : "Tap one, or type your own words") : placeholderFor(mode, !!design)}
          label="Talk to the shop artist"
          sendLabel={sendLabel}
          attachLabel={mode === "style" ? "Add a design to read" : "Add a photo"}
          attachments={pending.map((p) => p.url)}
          onAttach={(files) => void attach(files)}
          onRemoveAttachment={(i) => setPending((p) => p.filter((_, n) => n !== i))}
          maxAttachments={3}
          accept="image/png,image/jpeg,image/webp"
          textareaRef={box}
          model={{
            value: brain,
            onChange: (id) => {
              setBrain(id);
              window.localStorage.setItem("dtf-create:brain", id);
            },
          }}
          controls={
            mode !== "style" ? (
              <button type="button" className="jv-btn" aria-haspopup="dialog" aria-pressed={!!style} onClick={() => setPicking(true)} disabled={!!busy} title={style ? `Style: ${style.name}` : "Pick a style"}>
                {style && (style.previewAssetId || coverFor(style)) && <img className="dtfp-thumb" src={style.previewAssetId ? assetUrl(style.previewAssetId) : coverFor(style)!} alt="" />}
                <span className="dtfp-pick">{style ? style.name : "Styles"}</span>
              </button>
            ) : null
          }
        />
      </div>

      {picking && (
        <StylesPopup
          styles={styles}
          loading={stylesLoading}
          error={stylesError}
          onRetry={() => void reloadStyles()}
          value={styleId}
          useLabel={design ? "Redraw in this style" : "Use this style"}
          onUse={takeStyle}
          onClear={clearStyle}
          onFavourite={(s) => void favourite(s)}
          onClose={() => setPicking(false)}
        />
      )}
    </div>
  );
}

/** One quick question: four answers to tap, or just the one that was picked. */
function Quiz({ quiz, styles, live, onPick }: { quiz: { q: Question; picked?: Choice }; styles: ShirtStyle[]; live: boolean; onPick: (c: Choice) => void }) {
  const { q, picked } = quiz;
  const art = (c: Choice) => {
    if (q.step !== "style") return null;
    const s = c.styleId ? styles.find((x) => x.id === c.styleId) : undefined;
    return s?.previewAssetId ? assetUrl(s.previewAssetId) : ((s && coverFor(s)) ?? coverForWords(c.label));
  };
  return (
    <div className="quiz" data-done={!!picked || undefined} data-step={q.step} role="group" aria-label={q.ask}>
      <p>{q.ask}</p>
      <div>
        {(picked ? [picked] : q.choices).map((c) => {
          const pic = art(c);
          return (
            <button key={c.id} type="button" aria-pressed={!!picked} disabled={!live} onClick={() => onPick(c)}>
              {pic && <img src={pic} alt="" />}
              <span>
                <b>{c.label}</b>
                {c.line && <small>{c.line}</small>}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** Measure a freshly made PNG before it is saved, for the version's transparentShare. */
async function measureBlob(blob: Blob): Promise<AlphaReport | null> {
  const url = URL.createObjectURL(blob);
  try {
    return await measure(url);
  } catch {
    return null; // The share is informational; the live check measures again from the saved file.
  } finally {
    URL.revokeObjectURL(url);
  }
}

