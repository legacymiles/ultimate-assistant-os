"use client";

// ---------------------------------------------------------------------------
// Studio — the video and image workflows, as a wall of cards.
//
// The composer sits on top and the wall of cards under it, because the prompt
// is the thing being made and the cards are ingredients you reach down for.
// Clicking a card mixes it in; several can be mixed. The composer is where a
// variant (E-commerce › Flat lay), style keywords and the camera deck (film
// setup, camera, style, colour, lighting, and the #camera-moves typed into the
// box) are chosen. "Start" writes the mix as @-mentions into a conversation
// that runs HERE, on this tab: the forms, the shot plan, the renders and the
// replies all belong to the thing being made, so moving the owner to the Chat
// tab to watch them was moving them away from the wall they were working from.
// The same @- and #-mentions work typed straight into chat, and the camera deck
// follows across.
//
// References — a photo, a clip, a track — are collected HERE too, next to the
// idea they belong to, and travel with it. They ARE numbered here now. The
// number used to be withheld on the grounds that only the conversation could
// know it; but the conversation is this tab's own conversation, so the count is
// knowable, and withholding it meant dropping a photo in and then having no way
// to say which one you meant. So the tiles carry their Subject / Audio badge and
// the @ menu offers them by name, with their thumbnail, above the catalog.
// ---------------------------------------------------------------------------

import { AnimatePresence } from "motion/react";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { MOVES, movesIn, selectionCount, withMove, withoutMove } from "@/lib/studio/cinema";
import { setProduction } from "@/lib/studio/production";
import { itemById, styleItemId, styleOptionId, type HubItem } from "@/lib/video-hub/catalog";
import { useHub } from "@/lib/video-hub/client";
import { clashes, recommend, statusOf } from "@/lib/video-hub/registry";
import type { ItemId, Recipe, RegStatus } from "@/lib/video-hub/types";
import { useBoardState } from "@/components/social-personas/useBoard";
import { BorderBeam } from "../video-hub/BorderBeam";
import { ItemDropdown, SkillsPanel, slashAt, useSkillRows, withoutSlash, type SlashState } from "../video-hub/Pickers";
import { Btn, RegChip, hueStyle, type SectionId } from "../video-hub/ui";
import { CinemaBar, CinemaOutputRow } from "./CinemaDeck";
import { StudioGallery } from "./StudioGallery";
import { ChatTab } from "./ChatTab";
import { KidsFlow } from "./kids-flow/KidsFlow";
import type { KidsSeed } from "@/lib/studio/kids-flow/useKidsFlow";
import { Film3DFlow } from "./film3d/Film3DFlow";
import type { Film3DSeed } from "@/lib/studio/film3d/useFilm3D";
import { VideoSwap } from "./video-swap/VideoSwap";
import type { SwapSeed } from "@/lib/studio/video-swap/useVideoSwap";
import { WorkflowMaker } from "./workflow-maker/WorkflowMaker";
import type { MakerSeed } from "@/lib/studio/workflow-maker/useWorkflowMaker";

/** The card whose prompt opens the Kids Animation Flow screen instead of a chat. */
const KIDS_FLOW_ID = "animate-my-character";
/** The card whose prompt opens the 3D Animation Flow screen (a Three.js film made in code). */
const FILM3D_ID = "film-3d";
/** The card whose prompt (and clip + pictures) opens the Custom Video Swap screen. */
const SWAP_ID = "custom-video-swap";
/** The card whose prompt (and video/pictures) opens the Workflow Maker — "rea to workflow". */
const MAKER_ID = "workflow-maker";
import type { JarvisStore } from "@/lib/jarvis/types";
import type { Profile } from "@/lib/new-dashboard/types";
import { useCinemaOutput, useCinemaSelection } from "@/lib/studio/useCinema";
import { Icon } from "../icons";
import { MicButton } from "./MicButton";
import { useDictation } from "@/lib/new-jarvis/useDictation";
import { ReferenceTile } from "./ReferenceTile";
import {
  ACCEPT_REFERENCES,
  MAX_ATTACHMENTS,
  referenceFiles,
  toAttachment,
  type Attachment,
} from "@/lib/jarvis/chatImages";
import { uid } from "@/lib/jarvis/store";
import {
  CATEGORIES,
  WORKFLOWS,
  cardStill,
  mentionQueryAt,
  mentionsIn,
  type CategoryId,
  type Medium,
  type Mention,
  type Workflow,
} from "@/lib/studio/workflows";
import {
  draftSource,
  numberReferences,
  referenceToken,
  referencesIn,
  trackToken,
  tracksIn,
  turnSources,
  type ReferenceMention,
} from "@/lib/studio/references";
import { useCharacters } from "@/lib/studio/useCharacters";
import { atRowsFor, MentionMenu, type AtRow } from "./MentionMenu";

interface Picked {
  id: string;
  variant: string;
}

export function StudioTab({
  store,
  commit,
  profile,
  onDashboardChanged,
  mode = "create",
  onGo,
  between,
}: {
  store: JarvisStore;
  commit: (s: JarvisStore) => void;
  profile: Profile | null;
  onDashboardChanged?: () => void;
  /** Home shows `between` under the deck; Create is the deck and the wall alone. */
  mode?: "home" | "create";
  /** Go to another Video Studio section. */
  onGo?: (section: SectionId, focus?: string) => void;
  /** Drawn between the deck and the wall on Home: the idea reel and the week. */
  between?: ReactNode;
}) {
  const registry = useHub((h) => h.registry);
  const hubChannels = useHub((h) => h.channels);
  const deckLoad = useHub((h) => h.deck);
  /** Ideas being written or a test rendering right now: what the deck's edge light means. */
  const working = useHub((h) => h.thinking.length > 0 || h.tests.some((t) => t.phase !== "done" && t.phase !== "failed"));
  const { board } = useBoardState();
  /** Effects and imported entries picked with /. Workflow skills live in `picked`, camera moves in the text. */
  const [fx, setFx] = useState<ItemId[]>([]);
  const [slash, setSlash] = useState<SlashState | null>(null);
  const [slashIndex, setSlashIndex] = useState(0);
  const [camOpen, setCamOpen] = useState(false);
  const slashRows = useSkillRows(slash?.query ?? "");
  /** Which channel this is for, and the idea or plan it came from. */
  const [job, setJob] = useState<{ channelId: string | null; ideaId?: string; draftId?: string }>({ channelId: null });
  const [medium, setMedium] = useState<Medium>("video");
  const [category, setCategory] = useState<CategoryId | "all">("all");
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<Picked[]>([]);
  const [keywords, setKeywords] = useState<string[]>([]);
  const [custom, setCustom] = useState("");
  const [idea, setIdea] = useState("");
  /** Pictures, clips and tracks for this shot, carried into chat with the idea. */
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [problem, setProblem] = useState("");
  const [dragging, setDragging] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  // The look is shared with Chat, so a camera set here is still set there.
  const [cinema, setCinema] = useCinemaSelection();
  const [output, setOutput] = useCinemaOutput();
  /** The wall of workflows, what has been made, or the allowed add-on apps. */
  const [view, setView] = useState<"browse" | "gallery">("browse");
  // The Kids Animation Flow card opens its own screen once the prompt is sent.
  const [kids, setKids] = useState<KidsSeed | null>(null);
  // …and so does the 3D Animation Flow card.
  const [film3d, setFilm3d] = useState<Film3DSeed | null>(null);
  // …and Custom Video Swap, and the Workflow Maker — each with EVERY upload, clips included.
  const [swapSeed, setSwapSeed] = useState<SwapSeed | null>(null);
  const [makerSeed, setMakerSeed] = useState<MakerSeed | null>(null);
  /**
   * The conversation this Studio has going, if any.
   *
   * It runs HERE. Studio used to hand the mix to the Chat tab and move the
   * owner there, which meant the forms, the shot plan and the renders all
   * happened somewhere other than the tab they started on — and the wall of
   * workflows they were working from was two clicks away the whole time.
   */
  const [session, setSession] = useState<{ text: string; nonce: number; attachments?: Attachment[] } | null>(null);
  /** The half-typed "@kid" in the idea box. */
  const [mention, setMention] = useState<{ start: number; caret: number; query: string } | null>(null);
  const [mentionIndex, setMentionIndex] = useState(0);
  const ideaRef = useRef<HTMLTextAreaElement>(null);
  // Talk to type: say what you want built, the words land in the box.
  const dictation = useDictation(() => ideaRef.current?.value ?? "", setIdea);
  /** The reference token the caret is naming, lowercased, so its tile lights up. */
  const [highlight, setHighlight] = useState<string | null>(null);
  /** Everyone the Photos tab knows well enough to put in a shot. */
  const { characters } = useCharacters();

  /**
   * What "@Subject 3" and "@Audio 1" mean in this box.
   *
   * The numbering is the CONVERSATION's, not the tray's: Studio and Chat write
   * into the same conversation, so a shot started after three photos have
   * already been sent gets Subject 4 — the number the render will actually use.
   * Read off the store rather than the tray for exactly that reason.
   */
  const references: ReferenceMention[] = useMemo(
    () =>
      numberReferences([
        ...turnSources(store.conversations[0]?.turns ?? []),
        ...attachments.map(draftSource),
      ]),
    [store.conversations, attachments],
  );

  /** The reference tokens this idea already names, so their tiles can show it. */
  const named = useMemo(
    () =>
      new Set([
        ...referencesIn(idea).map((n) => referenceToken(n).toLowerCase()),
        ...tracksIn(idea).map((n) => trackToken(n).toLowerCase()),
      ]),
    [idea],
  );

  const atRows = useMemo<AtRow[]>(
    () => (mention ? atRowsFor(mention.query, characters, references) : []),
    [mention, characters, references],
  );
  const categories = CATEGORIES.filter((c) => c.medium === medium);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return WORKFLOWS.filter(
      (w) =>
        w.medium === medium &&
        (category === "all" || w.category === category) &&
        (!q ||
          `${w.name} ${w.blurb} ${(w.variants ?? []).map((v) => v.name).join(" ")}`.toLowerCase().includes(q)),
    );
  }, [medium, category, query]);

  const shelves = categories
    .map((c) => ({ category: c, items: visible.filter((w) => w.category === c.id) }))
    .filter((s) => s.items.length);

  const kidsPicked = picked.some((p) => p.id === KIDS_FLOW_ID) || /@animate-my-character\b/.test(idea);
  const film3dPicked = picked.some((p) => p.id === FILM3D_ID) || /@film-3d\b/.test(idea);
  const swapPicked = picked.some((p) => p.id === SWAP_ID) || /@custom-video-swap\b/.test(idea);
  const makerPicked = picked.some((p) => p.id === MAKER_ID) || /@workflow-maker\b/.test(idea);

  const pickedWorkflows = picked
    .map((p) => ({ p, w: WORKFLOWS.find((w) => w.id === p.id)! }))
    .filter((x) => x.w);

  // Only workflows that take keywords offer them; duplicates collapse.
  const suggested = [...new Set(pickedWorkflows.flatMap(({ w }) => w.keywords ?? []))];
  const takesKeywords = pickedWorkflows.some(({ w }) => w.keywords?.length);

  // --- the three selection systems ----------------------------------------------
  const styleItem = cinema.style ? (itemById(styleItemId(cinema.style), registry.imported) ?? null) : null;
  const pickedItems = pickedWorkflows.map(({ w }) => itemById(`wf:${w.id}`)).filter((i): i is HubItem => Boolean(i));
  const workflowItem = pickedItems.find((i) => i.system === "workflow") ?? null;
  const moves = movesIn(idea).map((m) => `mv:${m.id}`);
  const importedPick = (system: "workflow" | "style") => fx.map((x) => (x.startsWith("im:") ? itemById(x, registry.imported) : undefined)).find((i) => i?.system === system) ?? null;
  const skillIds: ItemId[] = [
    ...pickedItems.filter((i) => i.system === "skill").map((i) => i.id),
    ...moves,
    ...fx.filter((x) => itemById(x, registry.imported)?.system === "skill"),
  ];
  const wfId = importedPick("workflow")?.id ?? workflowItem?.id;
  const stId = importedPick("style")?.id ?? styleItem?.id;
  const recipe: Recipe = { ...(wfId ? { workflow: wfId } : {}), ...(stId ? { style: stId } : {}), skills: skillIds };
  const issues = clashes(recipe, registry.imported);
  const suggestions = medium === "video" && (wfId || skillIds.length) ? recommend(recipe, registry, 3) : [];

  const dropImported = (system: "workflow" | "style") => setFx((list) => list.filter((x) => !(x.startsWith("im:") && itemById(x, registry.imported)?.system === system)));
  const setWorkflow = (i: HubItem | null) => {
    dropImported("workflow");
    setPicked((list) => {
      const skills = list.filter((p) => itemById(`wf:${p.id}`)?.system === "skill");
      return i?.id.startsWith("wf:") ? [{ id: i.id.slice(3), variant: "" }, ...skills] : skills;
    });
    if (i?.id.startsWith("im:")) setFx((list) => [...list, i.id]);
  };
  const setStyle = (i: HubItem | null) => {
    dropImported("style");
    const option = styleOptionId(i?.id);
    const next = { ...cinema };
    if (option) next.style = option;
    else delete next.style;
    setCinema(next);
    // An imported style has no place on the camera deck's rail, so it travels as a /token.
    if (i && !option) setFx((list) => [...list, i.id]);
  };

  const toggleSkill = useCallback((i: HubItem) => {
    const bare = i.id.slice(3);
    if (i.id.startsWith("wf:")) setPicked((list) => (list.some((p) => p.id === bare) ? list.filter((p) => p.id !== bare) : [...list, { id: bare, variant: "" }]));
    else if (i.id.startsWith("mv:")) setIdea((t) => (movesIn(t).some((m) => m.id === bare) ? withoutMove(t, bare) : withMove(t, bare)));
    else setFx((list) => (list.includes(i.id) ? list.filter((x) => x !== i.id) : [...list, i.id]));
  }, []);

  /** Added from the / menu: the half-typed query goes back to a bare "/", and the menu stays for the next one. */
  const addFromSlash = (i: HubItem) => {
    const at = slash?.at;
    if (at) {
      setIdea((t) => `${t.slice(0, at.start)}/${t.slice(at.caret)}`);
      setSlash({ at: { start: at.start, caret: at.start + 1 }, query: "" });
      requestAnimationFrame(() => ideaRef.current?.setSelectionRange(at.start + 1, at.start + 1));
    } else setSlash({ at: null, query: "" });
    setSlashIndex(0);
    toggleSkill(i);
  };
  const closeSlash = (refocus = true) => {
    const at = slash?.at;
    setSlash(null);
    if (!at) return;
    setIdea((t) => withoutSlash(t, at));
    if (!refocus) return;
    requestAnimationFrame(() => {
      ideaRef.current?.focus();
      ideaRef.current?.setSelectionRange(at.start, at.start);
    });
  };

  // An idea, a plan, a library video or Jarvis loaded the deck.
  const loadedNonce = useRef(0);
  useEffect(() => {
    if (!deckLoad || deckLoad.nonce === loadedNonce.current) return;
    loadedNonce.current = deckLoad.nonce;
    const r = deckLoad.recipe;
    const all = [r.workflow, r.style, ...r.skills].filter((x): x is string => Boolean(x));
    const wf = all.filter((x) => x.startsWith("wf:")).map((x) => x.slice(3)).filter((x) => WORKFLOWS.some((w) => w.id === x));
    const mv = all.filter((x) => x.startsWith("mv:")).map((x) => x.slice(3)).filter((x) => MOVES.some((m) => m.id === x));
    setMedium("video");
    setPicked(wf.map((id) => ({ id, variant: "" })));
    setFx(all.filter((x) => x.startsWith("fx:") || x.startsWith("im:")));
    setIdea(mv.reduce((t, id) => withMove(t, id), deckLoad.prompt));
    const option = styleOptionId(r.style);
    if (option) setCinema({ ...cinema, style: option });
    setJob({ channelId: deckLoad.channelId ?? null, ideaId: deckLoad.ideaId, draftId: deckLoad.draftId });
    setSession(null);
    setKids(null);
    setFilm3d(null);
    setSwapSeed(null);
    setMakerSeed(null);
    setView("browse");
    setSlash(null);
    requestAnimationFrame(() => ideaRef.current?.focus());
    // Once per nonce: the camera selection it merges into is the one in force at that moment.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deckLoad]);

  const toggle = (w: Workflow) =>
    setPicked((list) =>
      list.some((p) => p.id === w.id) ? list.filter((p) => p.id !== w.id) : [...list, { id: w.id, variant: "" }],
    );

  const toggleKeyword = (k: string) =>
    setKeywords((list) => (list.includes(k) ? list.filter((x) => x !== k) : [...list, k]));

  const addCustom = () => {
    const k = custom.trim().toLowerCase();
    if (k && !keywords.includes(k)) setKeywords((list) => [...list, k]);
    setCustom("");
  };

  const clear = () => {
    setPicked([]);
    setKeywords([]);
    setIdea("");
    setAttachments([]);
    setProblem("");
    setFx([]);
    setSlash(null);
    setJob({ channelId: null });
  };

  /** Read the files into references, the same way the chat box does. */
  const attach = async (files: File[]) => {
    if (!files.length) return;
    const room = MAX_ATTACHMENTS - attachments.length;
    if (room <= 0) {
      setProblem(`Up to ${MAX_ATTACHMENTS} references per shot.`);
      return;
    }
    setProblem(files.length > room ? `Up to ${MAX_ATTACHMENTS} — I added the first ${room}.` : "");
    const added: Attachment[] = [];
    for (const f of files.slice(0, room)) {
      try {
        added.push(await toAttachment(f, uid()));
      } catch (e) {
        setProblem(e instanceof Error ? e.message : "Couldn't read that file.");
      }
    }
    setAttachments((list) => [...list, ...added].slice(0, MAX_ATTACHMENTS));
    ideaRef.current?.focus();
  };

  // The box grows with the idea, then scrolls.
  useEffect(() => {
    const el = ideaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 340)}px`;
  }, [idea, slash, medium]);

  const readMention = (el: HTMLTextAreaElement) => {
    const caret = el.selectionStart ?? el.value.length;
    const q = mentionQueryAt(el.value, caret);
    setMention(q ? { ...q, caret } : null);
    if (!q || q.query !== mention?.query) setMentionIndex(0);
    const sl = medium === "video" ? slashAt(el) : null;
    if (sl || slash?.at) setSlash(sl);
    if (!sl || sl.query !== slash?.query) setSlashIndex(0);
  };

  /** Swap the half-typed "@kid" at the caret for a finished token. */
  const insertMention = (token: string) => {
    if (!mention) return;
    const before = idea.slice(0, mention.start);
    const after = idea.slice(mention.caret).replace(/^\S*/, "");
    const inserted = `@${token} `;
    setIdea(`${before}${inserted}${after.replace(/^\s/, "")}`);
    setMention(null);
    const at = before.length + inserted.length;
    requestAnimationFrame(() => {
      ideaRef.current?.focus();
      ideaRef.current?.setSelectionRange(at, at);
    });
  };

  /** Picking a workflow from the @ menu types the token AND ticks the card, so
   *  the two ways of choosing one never disagree. */
  const chooseMention = (m: Mention) => {
    insertMention(m.token);
    setPicked((list) =>
      list.some((p) => p.id === m.workflow.id)
        ? list
        : [...list, { id: m.workflow.id, variant: m.variant?.id ?? "" }],
    );
  };

  /** A person and an upload only have to be named; nothing gets ticked. */
  const chooseAtRow = (row: AtRow | undefined) => {
    if (!row) return;
    if (row.group === "wf") chooseMention(row.mention);
    else insertMention(row.group === "cast" ? row.character.token : row.reference.token);
  };

  /** Type a reference's own token at the end of the idea, from its tile. */
  const nameReference = (token: string) =>
    setIdea((t) => `${t}${t && !/\s$/.test(t) ? " " : ""}@${token} `);

  const start = () => {
    dictation.stop();
    // A picked card, a typed idea or an attached reference — any one of them is
    // something to start from. It used to demand a card, so an idea with a photo
    // and no workflow pressed the button and nothing happened.
    if (!picked.length && !idea.trim() && !attachments.length && !fx.length) return;
    // Stamped on every clip this makes, so it files itself under the right channel and plan.
    setProduction({ recipe, channelId: job.channelId, ...(job.ideaId ? { ideaId: job.ideaId } : {}), ...(job.draftId ? { draftId: job.draftId } : {}) });
    // A workflow typed straight into the box is already an @token; only add the
    // ones picked from cards, so nothing is named twice.
    const typed = new Set(mentionsIn(idea).map((m) => m.workflow.id));
    const mentions = picked
      .filter((p) => !typed.has(p.id))
      .map((p) => `@${p.id}${p.variant ? `:${p.variant}` : ""}`)
      .join(" ");
    const channel = board.personas.find((p) => p.id === job.channelId);
    const rules = hubChannels.find((c) => c.id === job.channelId);
    const style = [
      keywords.length ? `\nKeywords: ${keywords.join(", ")}` : "",
      channel ? `\nFor my channel "${channel.name}" (${channel.niche || channel.nickname}).${rules?.characters ? ` Standing characters and rules: ${rules.characters}` : ""}` : "",
    ].join("");
    const extras = fx.map((x) => ` /${x.slice(3)}`).join("");
    // Custom Video Swap: the line, the clip and the pictures go to its own
    // screen, which drops each into its slot (driving video, who becomes who,
    // the new world). Clips travel as files — this screen needs them whole.
    if (picked.some((p) => p.id === SWAP_ID) || typed.has(SWAP_ID)) {
      setSwapSeed({ text: idea.replace(/@custom-video-swap\b/gi, "").trim(), attachments, nonce: Date.now() });
      clear();
      return;
    }
    // Workflow Maker: the video and the line go to its screen, which watches it at once.
    if (picked.some((p) => p.id === MAKER_ID) || typed.has(MAKER_ID)) {
      setMakerSeed({ text: idea.trim(), attachments, nonce: Date.now() });
      clear();
      return;
    }
    // Kids Animation Flow: the prompt and the pictures go to its own screen,
    // which writes the storyboard from them — the chat would only ask again.
    if (picked.some((p) => p.id === KIDS_FLOW_ID) || typed.has(KIDS_FLOW_ID)) {
      setKids({
        text: idea.trim(),
        keywords,
        images: attachments.filter((a) => a.kind === "image").map((a) => a.full),
        nonce: Date.now(),
      });
      clear();
      return;
    }
    // 3D Animation Flow: same hand-off — its screen plans the shots and plays the film.
    if (picked.some((p) => p.id === FILM3D_ID) || typed.has(FILM3D_ID)) {
      setFilm3d({
        text: idea.trim(),
        keywords,
        images: attachments.filter((a) => a.kind === "image").map((a) => a.full),
        nonce: Date.now(),
      });
      clear();
      return;
    }
    // The camera moves ride along inside `idea` as #tokens; the look travels on
    // its own, shared with Chat through localStorage.
    setSession({ text: `${mentions} ${idea.trim()}${extras}${style}`.trim(), nonce: Date.now(), attachments });
    clear();
  };

  if (swapSeed) {
    // The line-up scrolls as one page (the same one the sheet shows over a
    // chat), so it needs a scrolling box, not a fixed-height column.
    return (
      <div className="h-full min-h-0 overflow-y-auto">
        <VideoSwap seed={swapSeed} onClose={() => setSwapSeed(null)} />
      </div>
    );
  }

  if (makerSeed) {
    return (
      <div className="flex h-full flex-col">
        <WorkflowMaker seed={makerSeed} onClose={() => setMakerSeed(null)} />
      </div>
    );
  }

  if (film3d) {
    return (
      <div className="flex h-full flex-col">
        <Film3DFlow seed={film3d} onClose={() => setFilm3d(null)} />
      </div>
    );
  }

  if (kids) {
    return (
      <div className="flex h-full flex-col">
        <KidsFlow seed={kids} onClose={() => setKids(null)} />
      </div>
    );
  }

  // A session in progress takes the whole tab: the forms, the shot plan, the
  // renders and the replies all belong to the thing being made, and the wall
  // of workflows is one click behind them rather than another tab away.
  if (session) {
    return (
      <div className="flex h-full flex-col">
        <div className="flex shrink-0 items-center gap-2 border-b border-line bg-panel px-3 py-1.5">
          <button
            type="button"
            onClick={() => setSession(null)}
            className="inline-flex items-center gap-1 rounded-lg border border-line px-2 py-1 text-[11px] text-ink-muted transition hover:border-ink-faint hover:text-ink"
          >
            <Icon.ArrowLeft width={11} height={11} /> Workflows
          </button>
          <p className="min-w-0 flex-1 truncate text-[11px] text-ink-faint">
            {session.text || "Studio"}
          </p>
          <button
            type="button"
            onClick={() => {
              setSession(null);
              setView("gallery");
            }}
            className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-line px-2 py-1 text-[11px] text-ink-muted transition hover:border-ink-faint hover:text-ink"
          >
            <Icon.Layers width={11} height={11} /> Gallery
          </button>
        </div>
        <div className="min-h-0 flex-1">
          <ChatTab
            store={store}
            commit={commit}
            profile={profile}
            embedded
            draft={session}
            onKidsFlow={(seed) => {
              setSession(null);
              setKids({ text: seed.text, keywords: [], images: seed.images, nonce: Date.now() });
            }}
            onFilm3D={(seed) => {
              setSession(null);
              setFilm3d({ text: seed.text, keywords: [], images: seed.images, nonce: Date.now() });
            }}
            onFlow={(id, seed) => {
              setSession(null);
              if (id === "custom-video-swap") {
                setSwapSeed({ text: seed.text.replace(/@custom-video-swap\b/gi, "").trim(), attachments: seed.attachments, nonce: Date.now() });
              } else {
                setMakerSeed({ text: seed.text, attachments: seed.attachments, nonce: Date.now() });
              }
            }}
            {...(onDashboardChanged ? { onDashboardChanged } : {})}
          />
        </div>
      </div>
    );
  }

  const registryGo = () => onGo?.("registry");
  // Style has its own dropdown above, so the camera button counts the rest.
  const camCount = selectionCount({ ...cinema, style: "" }) + moves.length;
  const evening = new Date().getHours() >= 17 || new Date().getHours() < 4;
  const ready = picked.length > 0 || fx.length > 0 || Boolean(idea.trim()) || attachments.length > 0;
  return (
    <div
      className="vh-page"
      onDragOver={(e) => {
        if (!Array.from(e.dataTransfer.types).includes("Files")) return;
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        void attach(referenceFiles(e.dataTransfer));
      }}
    >
      <div className="dk-hero">
        <h1>
          What are we making <em>{evening ? "tonight?" : "today?"}</em>
        </h1>
      </div>

      <section className={`dk ${slash && medium === "video" ? "has-skills" : ""}`} aria-label="Command deck" data-standout="command-deck">
        <div className="dk-panel">
          {working && <BorderBeam />}
          {dragging && <p className="dk-drop">Drop pictures, clips or a track</p>}
          {medium === "video" && (
            <div className="dk-picks">
              <ItemDropdown system="workflow" label="Workflow" noneLabel="Any workflow" value={importedPick("workflow") ?? workflowItem} onChange={setWorkflow} onRegistry={registryGo} />
              <ItemDropdown system="style" label="Style" noneLabel="Auto" value={importedPick("style") ?? styleItem} onChange={setStyle} onRegistry={registryGo} />
            </div>
          )}

          <div className="dk-tokens">
            {pickedWorkflows.map(({ p, w }) => {
              const status = w.medium === "video" ? statusOf(registry.entries[`wf:${w.id}`]) : "approved";
              return (
                <span key={p.id} className="dk-tok" style={hueStyle(w.hue)}>
                  {w.name}
                  {w.variants && (
                    <select
                      value={p.variant}
                      onChange={(e) => setPicked((list) => list.map((x) => (x.id === p.id ? { ...x, variant: e.target.value } : x)))}
                      aria-label={`${w.name} style`}
                    >
                      <option value="">Any style</option>
                      {w.variants.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.name}
                        </option>
                      ))}
                    </select>
                  )}
                  {status !== "approved" && <small>{status === "disabled" ? "switched off in the registry" : "try-out, not approved yet"}</small>}
                  <button type="button" onClick={() => toggle(w)} aria-label={`Remove ${w.name}`}>
                    <Icon.Close width={11} height={11} />
                  </button>
                </span>
              );
            })}
            {[...moves, ...fx]
              .map((x) => itemById(x, registry.imported))
              .filter((x): x is HubItem => x?.system === "skill")
              .map((x) => (
                <span key={x.id} className="dk-tok" style={hueStyle(x.hue)}>
                  {x.name}
                  <button type="button" onClick={() => toggleSkill(x)} aria-label={`Remove ${x.name}`}>
                    <Icon.Close width={11} height={11} />
                  </button>
                </span>
              ))}
          </div>

          <div className="relative">
            {mention && (
              <MentionMenu
                rows={atRows}
                index={mentionIndex}
                onIndex={setMentionIndex}
                onChoose={chooseAtRow}
                onHighlight={setHighlight}
                placement="below"
              />
            )}
            {attachments.length > 0 && (
              <ul className="flex flex-wrap gap-2 px-2 pt-2.5" aria-label="References for this shot">
                {attachments.map((a) => {
                  // Its row in the conversation's numbering — the thing an
                  // @token names. A picture is a Subject, a track is an Audio;
                  // "3" and "A2" are two counters, so the badge says which.
                  const row = references.find((r) => r.id === a.id);
                  const token = row?.token.toLowerCase();
                  return (
                    <ReferenceTile
                      key={a.id}
                      attachment={a}
                      {...(row ? { badge: row.kind === "audio" ? `A${row.n}` : String(row.n) } : {})}
                      lit={Boolean(token && (highlight === token || named.has(token)))}
                      title={
                        row
                          ? `Name this ${row.label} in the shot${a.note ? `\n\n${a.note}` : ""}`
                          : (a.note ?? a.name)
                      }
                      {...(row
                        ? {
                            onName: () => nameReference(row.token),
                            onHover: (on: boolean) => setHighlight(on && token ? token : null),
                          }
                        : {})}
                      onRemove={() => setAttachments((list) => list.filter((x) => x.id !== a.id))}
                    />
                  );
                })}
              </ul>
            )}
            {problem && <p className="px-2 pt-2 text-xs text-amber-400">{problem}</p>}
            {dictation.error && <p className="px-2 pt-2 text-xs text-amber-400">{dictation.error}</p>}
            <textarea
              ref={ideaRef}
              value={idea}
              aria-label="Describe the video"
              onChange={(e) => {
                setIdea(e.target.value);
                readMention(e.target);
              }}
              onClick={(e) => readMention(e.currentTarget)}
              onBlur={() => {
                setMention(null);
                if (slash?.at) closeSlash(false);
              }}
              onKeyDown={(e) => {
                if (slash?.at) {
                  if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                    e.preventDefault();
                    const step = e.key === "ArrowDown" ? 1 : -1;
                    setSlashIndex((n) => (n + step + slashRows.length) % Math.max(1, slashRows.length));
                    return;
                  }
                  if (e.key === "Enter") {
                    e.preventDefault();
                    const hit = slashRows[slashIndex];
                    if (hit) addFromSlash(hit);
                    else closeSlash();
                    return;
                  }
                  if (e.key === "Escape" || e.key === "Tab") {
                    e.preventDefault();
                    closeSlash();
                    return;
                  }
                }
                if (mention && atRows.length) {
                  if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                    e.preventDefault();
                    const step = e.key === "ArrowDown" ? 1 : -1;
                    setMentionIndex((n) => (n + step + atRows.length) % atRows.length);
                    return;
                  }
                  if (e.key === "Enter" || e.key === "Tab") {
                    e.preventDefault();
                    chooseAtRow(atRows[mentionIndex] ?? atRows[0]);
                    return;
                  }
                  if (e.key === "Escape") {
                    e.preventDefault();
                    setMention(null);
                    return;
                  }
                }
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  start();
                }
              }}
              onPaste={(e) => {
                const files = referenceFiles(e.clipboardData);
                if (!files.length) return;
                e.preventDefault();
                void attach(files);
              }}
              rows={3}
              placeholder={
                swapPicked
                  ? "Custom Video Swap: drop the clip, a photo of each new character and the new background, then say who becomes who — e.g. swap the dancer with picture 1, background a neon rooftop in Tokyo, vertical"
                  : makerPicked
                  ? "Workflow Maker: drop a video of the process and say what you want — e.g. build what this video shows for clipping podcasts into money-making shorts"
                  : film3dPicked
                  ? "3D Animation Flow: attach your character's picture, then tell the story in a line — e.g. Zoe's balloon floats away and she follows it across the beach to the city at night, 30 seconds, vertical"
                  : kidsPicked
                  ? "Kids Animation Flow: attach your character's picture, then tell the story in a line — e.g. my son Milo loses his kite and chases it through town, 45 seconds"
                  : "Describe the shot: whose story, which product, what happens…  (/ for skills, @ for a person, an upload or a workflow, # for a camera move)"
              }
              className="dk-text"
            />
          </div>

          {camOpen && (
            <div className="dk-cam">
              <CinemaBar selection={cinema} onSelection={setCinema} text={idea} onText={setIdea} />
            </div>
          )}

          <div className="dk-foot">
            <input
              ref={fileRef}
              type="file"
              accept={ACCEPT_REFERENCES}
              multiple
              hidden
              onChange={(e) => {
                void attach(Array.from(e.target.files ?? []));
                e.target.value = "";
              }}
            />
            <Btn size="sm" onClick={() => fileRef.current?.click()} disabled={attachments.length >= MAX_ATTACHMENTS} title="Add pictures, clips or a track (or paste / drop them)">
              <Icon.Plus width={14} height={14} />
              {attachments.length ? `${attachments.length}/${MAX_ATTACHMENTS}` : "Image, clip or audio"}
            </Btn>
            <MicButton dictation={dictation} />
            {medium === "video" && (
              <Btn
                size="sm"
                aria-expanded={slash !== null}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  if (slash) return closeSlash();
                  setSlashIndex(0);
                  setSlash({ at: null, query: "" });
                }}
              >
                <Icon.Sparkles width={13} height={13} /> Skills {skillIds.length || "/"}
              </Btn>
            )}
            <Btn size="sm" aria-expanded={camOpen} onClick={() => setCamOpen((o) => !o)}>
              <Icon.Camera width={14} height={14} /> Camera deck{camCount ? ` ${camCount}` : ""}
            </Btn>
            <CinemaOutputRow output={output} onOutput={setOutput} />
            {hubChannels.length > 0 && medium === "video" && (
              <label className="dk-for">
                For
                <select value={job.channelId ?? ""} onChange={(e) => setJob((x) => ({ ...x, channelId: e.target.value || null }))} aria-label="Channel this is for">
                  <option value="">No channel</option>
                  {hubChannels.map((c) => (
                    <option key={c.id} value={c.id}>
                      {board.personas.find((p) => p.id === c.id)?.name ?? c.profile.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {takesKeywords &&
              [...new Set([...suggested, ...keywords])].slice(0, 8).map((k) => (
                <button
                  key={k}
                  onClick={() => toggleKeyword(k)}
                  aria-pressed={keywords.includes(k)}
                  className={`rounded-full border px-2 py-0.5 text-[11px] transition ${
                    keywords.includes(k)
                      ? "border-ink-muted bg-ink text-canvas"
                      : "border-line text-ink-muted hover:text-ink"
                  }`}
                >
                  {k}
                </button>
              ))}
            {takesKeywords && (
              <input
                value={custom}
                onChange={(e) => setCustom(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    addCustom();
                  }
                }}
                onBlur={addCustom}
                placeholder="+ keyword"
                className="w-24 rounded-full border border-dashed border-line bg-transparent px-2 py-0.5 text-[11px] text-ink placeholder:text-ink-faint focus:border-ink-faint focus:outline-none"
              />
            )}
            {ready && (
              <Btn size="sm" tone="ghost" onClick={clear}>
                Clear
              </Btn>
            )}
            <Btn tone="hot" className="dk-start" onClick={start} disabled={!ready}>
              <Icon.Send width={14} height={14} />
              {swapPicked ? "Open the swap" : makerPicked ? "Watch it" : kidsPicked || film3dPicked ? "Make the storyboard" : "Start"}
            </Btn>
          </div>

          {medium === "video" && issues.length > 0 && (
            <ul className="dk-warn" aria-live="polite">
              {issues.map((c) => (
                <li key={c.text} className={`is-${c.level}`}>
                  {c.text}
                </li>
              ))}
            </ul>
          )}
          {suggestions.length > 0 && (
            <p className="dk-rec">
              Goes well with it:
              {suggestions.map((x) => (
                <button key={x.id} type="button" onClick={() => toggleSkill(x)}>
                  + {x.name}
                </button>
              ))}
            </p>
          )}
        </div>
        <div className="dk-side">
          <AnimatePresence>
            {slash && medium === "video" && (
              <SkillsPanel
                state={slash}
                selected={skillIds}
                onToggle={addFromSlash}
                onQuery={(query) => setSlash((x) => (x ? { ...x, query } : x))}
                onClose={() => closeSlash()}
                onRegistry={registryGo}
                index={Math.min(slashIndex, Math.max(0, slashRows.length - 1))}
                onIndex={setSlashIndex}
              />
            )}
          </AnimatePresence>
        </div>
      </section>

      {mode === "home" && between}

      <section className="vh-sec" aria-label="Workflows">
        <div className="vh-h2">
          <h2>{view === "gallery" ? "Made on this device" : "Workflows"}</h2>
          <div className="vh-seg" role="tablist" aria-label="Medium">
            {(["video", "image"] as Medium[]).map((m) => (
              <button
                key={m}
                type="button"
                role="tab"
                aria-selected={medium === m}
                className={`capitalize ${medium === m ? "is-on" : ""}`}
                onClick={() => {
                  setMedium(m);
                  setCategory("all");
                  setSlash(null);
                }}
              >
                {m}
              </button>
            ))}
          </div>
          <div className="vh-seg" role="tablist" aria-label="Studio view">
            {([
              { id: "browse", label: "Workflows" },
              { id: "gallery", label: "Gallery" },
            ] as const).map((v) => (
              <button key={v.id} type="button" role="tab" aria-selected={view === v.id} className={view === v.id ? "is-on" : ""} onClick={() => setView(v.id)}>
                {v.label}
              </button>
            ))}
          </div>
          {view === "browse" && (
            <label className="vh-search wl-search vh-end">
              <Icon.Search width={14} height={14} />
              <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={`Search ${WORKFLOWS.filter((w) => w.medium === medium).length} workflows`} aria-label="Search workflows" />
            </label>
          )}
        </div>

        {view === "gallery" ? (
          // Reusing a finished piece carries its prompt, not this tray.
          <StudioGallery onReuse={(prompt) => setSession({ text: prompt, nonce: Date.now() })} />
        ) : (
          <>
            <div className="wl-cats">
              <div className="vh-chips" role="group" aria-label="Category">
                {[{ id: "all" as const, label: "All" }, ...categories].map((c) => (
                  <button key={c.id} type="button" onClick={() => setCategory(c.id)} aria-pressed={category === c.id} className={`vh-pick ${category === c.id ? "is-on" : ""}`}>
                    {c.label}
                  </button>
                ))}
              </div>
            </div>
            {shelves.map(({ category: c, items }) => (
              <section key={c.id} className="wl-shelf">
                <h3>
                  {c.label}
                  <span>{items.length}</span>
                </h3>
                <ul className="wl-grid">
                  {items.map((w) => (
                    <li key={w.id}>
                      <StudioCard w={w} picked={picked.some((p) => p.id === w.id)} onToggle={() => toggle(w)} status={w.medium === "video" ? statusOf(registry.entries[`wf:${w.id}`]) : null} />
                    </li>
                  ))}
                </ul>
              </section>
            ))}
            {!shelves.length && <p className="vh-mut">No {medium} workflow matches “{query}”.</p>}
          </>
        )}
      </section>
    </div>
  );
}

function StudioCard({ w, picked, onToggle, status }: { w: Workflow; picked: boolean; onToggle: () => void; status: RegStatus | null }) {
  const video = useRef<HTMLVideoElement>(null);
  const still = cardStill(w.id);
  return (
    <button
      onClick={onToggle}
      aria-pressed={picked}
      onMouseEnter={() => void video.current?.play().catch(() => {})}
      onMouseLeave={() => video.current?.pause()}
      className={`st-card group relative block aspect-[3/4] w-full overflow-hidden rounded-xl border text-left transition duration-200 ease-out hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink-muted ${
        picked ? "border-ink ring-1 ring-ink" : "border-line hover:border-ink-faint"
      }`}
      style={{ ["--h" as string]: w.hue }}
    >
      {w.preview?.video ? (
        <video ref={video} className="st-video" src={w.preview.video} poster={w.preview.poster} muted loop playsInline preload="none" />
      ) : still ? (
        // Lazy on purpose: 123 cards is 123 requests if they all load on paint,
        // and only the first screenful is ever seen before a scroll.
        <img src={still} alt="" loading="lazy" decoding="async" className="st-still" />
      ) : (
        <span className={`st-art st-m-${w.motif}`} aria-hidden>
          <i />
          <i />
          <i />
          <i />
          <i />
          <i />
        </span>
      )}

      <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/45 to-transparent px-2.5 pb-2.5 pt-10">
        <span className="block text-[13px] font-semibold leading-tight text-white">{w.name}</span>
        <span className="mt-0.5 block text-[11px] leading-snug text-white/70">{w.blurb}</span>
        <span className="mt-1 hidden text-[10px] text-white/55 group-hover:block">{w.format}</span>
      </span>

      <span className="absolute left-2 top-2 flex gap-1">
        {status && <RegChip status={status} />}
        {w.isNew && !status && (
          <span className="rounded-md bg-white px-1.5 py-0.5 text-[10px] font-semibold text-black">New</span>
        )}
        {w.variants && (
          <span className="rounded-md bg-black/55 px-1.5 py-0.5 text-[10px] text-white backdrop-blur-sm">
            {w.variants.length} styles
          </span>
        )}
      </span>

      <span
        className={`absolute right-2 top-2 grid h-5 w-5 place-items-center rounded-full border transition ${
          picked ? "border-white bg-white text-black" : "border-white/50 bg-black/30 text-transparent group-hover:text-white/80"
        }`}
        aria-hidden
      >
        {picked ? <Icon.Check width={11} height={11} /> : <Icon.Plus width={11} height={11} />}
      </span>
    </button>
  );
}
