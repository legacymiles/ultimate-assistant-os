"use client";

// ---------------------------------------------------------------------------
// Home, between the deck and the workflow wall: the idea reel and the week.
//
// The reel is one channel at a time, because an idea only means something in
// its channel's voice; the tabs carry how many are waiting on the others. The
// countdown on the right is the real timer, not decoration: the server writes
// the next batch whether or not this page is open.
// ---------------------------------------------------------------------------

import { AnimatePresence, motion } from "motion/react";
import { useEffect, useMemo, useState } from "react";
import { newPersona } from "@/lib/social-personas/logic";
import { aboutMeTemplate } from "@/lib/social-personas/logic";
import { upsertPersona } from "@/lib/social-personas/store";
import type { Persona } from "@/lib/social-personas/types";
import { boardNow, commitBoard, useBoardState } from "@/components/social-personas/useBoard";
import { approveIdea, assignCreate } from "@/lib/video-hub/actions";
import { allItems, itemById, type HubItem } from "@/lib/video-hub/catalog";
import { editIdea, generateIdeas, removeChannel, saveChannel, setIdea, useHub } from "@/lib/video-hub/client";
import { everyText, untilText } from "@/lib/video-hub/ideas";
import { entriesOn, planEntries, weekFrom } from "@/lib/video-hub/plan";
import { approvedItems } from "@/lib/video-hub/registry";
import { EVERY_HOURS, type ChannelConfig, type HubIdea, type HubIdeaStatus } from "@/lib/video-hub/types";
import { Icon } from "../icons";
import { Btn, Chips, Empty, Field, IconBtn, ItemArt, Seg, Sheet, clock, hueStyle, type Flash, type PageProps } from "./ui";

/** Re-render twice a minute, so a countdown on screen is never a lie. */
function useNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(t);
  }, []);
  return now;
}

/** A picture per idea from its own recipe, never the same one twice on screen; none left means the channel's tint. */
function artFor(list: HubIdea[], imported: Parameters<typeof itemById>[1]): Map<string, HubItem> {
  const used = new Set<string>();
  const out = new Map<string, HubItem>();
  for (const i of list) {
    const own = [...i.recipe.skills, i.recipe.workflow, i.recipe.style].map((id) => (id ? itemById(id, imported) : undefined));
    const hit = own.find((x) => x?.still && !used.has(x.id));
    if (!hit) continue;
    used.add(hit.id);
    out.set(i.id, hit);
  }
  return out;
}

type Shelf = "new" | "saved" | "approved";

export function IdeaReel({ flash, go }: Pick<PageProps, "flash" | "go">) {
  const { channels, ideas, loaded, ai, thinking, error, registry } = useHub();
  const { board } = useBoardState();
  const now = useNow();
  const [chosen, setChosen] = useState<string | null>(null);
  const [shelf, setShelf] = useState<Shelf>("new");
  const [settings, setSettings] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [open, setOpen] = useState<HubIdea | null>(null);
  const [direction, setDirection] = useState("");
  const [asking, setAsking] = useState(false);

  const live = useMemo(() => channels.filter((c) => board.personas.some((p) => p.id === c.id)), [channels, board.personas]);
  const channel = live.find((c) => c.id === chosen) ?? live[0] ?? null;
  const persona = board.personas.find((p) => p.id === channel?.id) ?? null;
  const mine = ideas.filter((i) => i.channelId === channel?.id);
  const shown = mine.filter((i) => i.status === shelf);
  const busy = channel ? thinking.includes(channel.id) : false;
  const art = useMemo(() => artFor(shown.slice(0, 12), registry.imported), [shown, registry.imported]);

  const run = async () => {
    if (!channel) return;
    setAsking(false);
    const r = await generateIdeas(channel.id, { direction: direction.trim() || undefined });
    setDirection("");
    if (!r.ok) flash(r.error, true);
    else {
      setShelf("new");
      flash(`${r.data.ideas.length} new ${r.data.ideas.length === 1 ? "idea" : "ideas"} for ${channel.profile.name}.`);
    }
  };

  const decide = async (i: HubIdea, what: "approve" | "reject" | "save" | "create" | "back") => {
    try {
      if (what === "approve") flash(await approveIdea(i));
      else if (what === "create") {
        flash(await assignCreate(i));
      } else {
        const to: HubIdeaStatus = what === "reject" ? "rejected" : what === "save" ? "saved" : "new";
        const r = await setIdea(i.id, to);
        if (!r.ok) throw new Error(r.error);
        if (what === "save") flash(`Saved "${i.title}".`);
      }
      setOpen(null);
    } catch (e) {
      flash(e instanceof Error ? e.message : "That didn't save.", true);
    }
  };

  if (!loaded) {
    return (
      <section className="vh-sec" aria-busy="true" aria-label="Loading ideas">
        <div className="hm-reel">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="vh-skel hm-skel" />
          ))}
        </div>
      </section>
    );
  }
  // The records couldn't be read: an empty queue here would be a guess.
  if (error && !channels.length) return null;

  return (
    <section className="vh-sec" aria-label="Fresh ideas" data-standout="idea-reel">
      <div className="vh-h2">
        <h2>Fresh ideas</h2>
        {live.length > 0 && (
          <Chips
            label="Channel"
            value={channel?.id ?? ""}
            onChange={setChosen}
            options={live.map((c) => ({ id: c.id, label: board.personas.find((p) => p.id === c.id)?.name ?? c.profile.name, hue: board.personas.find((p) => p.id === c.id)?.hue ?? 190, count: ideas.filter((i) => i.channelId === c.id && i.status === "new").length }))}
          />
        )}
        <Btn size="sm" tone="ghost" onClick={() => setAdding(true)}>
          <Icon.Plus width={14} height={14} /> Channel
        </Btn>
        {channel && (
          <div className="vh-end vh-row">
            <span className="vh-mut hm-timer" aria-live="polite">
              <Icon.Clock width={13} height={13} />
              {channel.on ? `${everyText(channel.everyHours)}, next ${untilText(channel.nextRunAt, now)}` : "Timer off"}
            </span>
            <Btn size="sm" onClick={() => setSettings(channel.id)}>
              <Icon.Settings width={13} height={13} /> Timer and voice
            </Btn>
            <Btn size="sm" disabled={busy || !ai} onClick={() => setAsking((a) => !a)} aria-expanded={asking}>
              {busy ? <span className="vh-spin" aria-hidden /> : <Icon.Sparkles width={13} height={13} />}
              {busy ? "Writing" : "Write ideas now"}
            </Btn>
          </div>
        )}
      </div>

      {!ai && live.length > 0 && <p className="vh-note">Ideas need an AI key on this deployment. Timers are waiting, nothing is lost.</p>}
      {channel?.lastError && <p className="vh-note">The last timer run didn&apos;t work: {channel.lastError} It tries again {untilText(channel.nextRunAt, now)}.</p>}

      {asking && channel && (
        <form
          className="hm-ask"
          onSubmit={(e) => {
            e.preventDefault();
            void run();
          }}
        >
          <input className="vh-input" autoFocus value={direction} onChange={(e) => setDirection(e.target.value)} placeholder={`Anything specific for ${channel.profile.name}? Leave empty for its next best ideas.`} aria-label="Direction for this batch" maxLength={600} />
          <Btn tone="hot" type="submit">
            Write {channel.count}
          </Btn>
        </form>
      )}

      {live.length === 0 ? (
        <StarterChannels onAdded={setChosen} flash={flash} />
      ) : (
        <>
          <div className="vh-row hm-shelf">
            <Seg<Shelf>
              label="Queue"
              value={shelf}
              onChange={setShelf}
              options={[
                { id: "new", label: `To decide ${mine.filter((i) => i.status === "new").length || ""}`.trim() },
                { id: "saved", label: `Saved ${mine.filter((i) => i.status === "saved").length || ""}`.trim() },
                { id: "approved", label: `Approved ${mine.filter((i) => i.status === "approved").length || ""}`.trim() },
              ]}
            />
          </div>
          {shown.length === 0 ? (
            <Empty
              title={busy ? "Writing the first batch now." : shelf === "new" ? "Nothing waiting on you." : shelf === "saved" ? "Nothing saved yet." : "Nothing approved is waiting to be made."}
              action={shelf === "new" && !busy && ai ? <Btn tone="hot" onClick={() => void run()}>Write ideas now</Btn> : undefined}
            >
              {shelf === "new" ? (channel?.on ? `The next batch comes ${untilText(channel.nextRunAt, now)}.` : "This channel's timer is off.") : shelf === "saved" ? "The bookmark on an idea keeps it here." : "Approving an idea plans it and keeps it here until you create it."}
            </Empty>
          ) : (
            <div className="hm-reel" role="list">
              <AnimatePresence initial={false} mode="popLayout">
                {shown.slice(0, 12).map((i, n) => (
                  <IdeaCard key={i.id} idea={i} art={art.get(i.id) ?? null} lead={n === 0} hue={persona?.hue ?? 190} onOpen={() => setOpen(i)} onDecide={(w) => void decide(i, w)} />
                ))}
              </AnimatePresence>
            </div>
          )}
        </>
      )}

      {open && <IdeaSheet idea={open} onClose={() => setOpen(null)} onDecide={(w) => void decide(open, w)} flash={flash} onPlan={open.draftId ? () => go("planner", open.draftId) : undefined} />}
      {settings && <ChannelSheet id={settings} onClose={() => setSettings(null)} flash={flash} />}
      {adding && <AddChannelSheet onClose={() => setAdding(false)} onAdded={setChosen} flash={flash} />}
    </section>
  );
}

function IdeaCard({ idea, art, lead, hue, onOpen, onDecide }: { idea: HubIdea; art: HubItem | null; lead: boolean; hue: number; onOpen: () => void; onDecide: (w: "approve" | "reject" | "save" | "create" | "back") => void }) {
  const imported = useHub((s) => s.registry.imported);
  const wf = idea.recipe.workflow ? itemById(idea.recipe.workflow, imported) : undefined;
  const made = [wf, idea.recipe.style ? itemById(idea.recipe.style, imported) : undefined, ...idea.recipe.skills.map((s) => itemById(s, imported))].filter((x) => x !== undefined);
  return (
    <motion.article
      layout
      role="listitem"
      className={`hm-idea ${lead ? "is-lead" : ""}`}
      style={hueStyle(hue)}
      initial={{ opacity: 0, y: 18 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.94, transition: { duration: 0.18 } }}
      transition={{ type: "spring", stiffness: 420, damping: 36 }}
    >
      {art ? <ItemArt item={art} className="hm-art" /> : <span className="vh-art hm-art" style={hueStyle(hue)} aria-hidden />}
      <button type="button" className="hm-open" onClick={onOpen} aria-label={`Read "${idea.title}"`} />
      <div className="hm-body">
        <h3>{idea.title}</h3>
        <p className="hm-story">{idea.hook || idea.story}</p>
        <p className="hm-made">{made.length ? made.map((m) => m.name).join(" + ") : "Any workflow"}</p>
        <div className="hm-acts">
          {idea.status !== "approved" && (
            <IconBtn label="Approve: plan it" tone="yes" onClick={() => onDecide("approve")}>
              <Icon.Check width={15} height={15} />
            </IconBtn>
          )}
          <IconBtn label="Reject" tone="no" onClick={() => onDecide("reject")}>
            <Icon.Close width={15} height={15} />
          </IconBtn>
          {idea.status === "new" && (
            <IconBtn label="Save for later" onClick={() => onDecide("save")}>
              <Icon.Star width={14} height={14} />
            </IconBtn>
          )}
          <Btn tone="hot" size="sm" className="hm-create" onClick={() => onDecide("create")}>
            Create
          </Btn>
        </div>
      </div>
    </motion.article>
  );
}

function IdeaSheet({ idea, onClose, onDecide, flash, onPlan }: { idea: HubIdea; onClose: () => void; onDecide: (w: "approve" | "reject" | "save" | "create") => void; flash: Flash; onPlan?: () => void }) {
  const registry = useHub((s) => s.registry);
  const [title, setTitle] = useState(idea.title);
  const [hook, setHook] = useState(idea.hook);
  const [story, setStory] = useState(idea.story);
  const [workflow, setWorkflow] = useState(idea.recipe.workflow ?? "");
  const [style, setStyle] = useState(idea.recipe.style ?? "");
  const dirty = title !== idea.title || hook !== idea.hook || story !== idea.story || workflow !== (idea.recipe.workflow ?? "") || style !== (idea.recipe.style ?? "");
  const options = (system: "workflow" | "style", current: string) => {
    const ok = approvedItems(registry, system);
    const now = current ? itemById(current, registry.imported) : undefined;
    // What the idea already names stays choosable even while it isn't approved.
    return [...(now && !ok.some((i) => i.id === now.id) ? [now] : []), ...(ok.length ? ok : system === "workflow" ? [] : [])];
  };
  const save = async () => {
    const r = await editIdea(idea.id, { title, hook, story, recipe: { ...idea.recipe, workflow: workflow || undefined, style: style || undefined } });
    flash(r.ok ? "Saved." : r.error, !r.ok);
    return r.ok;
  };
  const act = async (w: "approve" | "reject" | "save" | "create") => {
    if (dirty && !(await save())) return;
    onDecide(w);
  };
  return (
    <Sheet
      title="Idea"
      onClose={onClose}
      footer={
        <>
          <Btn tone="hot" onClick={() => void act("create")}>
            Create
          </Btn>
          {idea.status !== "approved" && <Btn onClick={() => void act("approve")}>Approve and plan</Btn>}
          {idea.status === "new" && <Btn onClick={() => void act("save")}>Save for later</Btn>}
          <Btn tone="bad" onClick={() => void act("reject")}>
            Reject
          </Btn>
          {dirty && (
            <Btn className="vh-end" onClick={() => void save()}>
              Save changes
            </Btn>
          )}
        </>
      }
    >
      <Field label="Title">
        <input className="vh-input" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={90} />
      </Field>
      <Field label="First second">
        <input className="vh-input" value={hook} onChange={(e) => setHook(e.target.value)} maxLength={240} />
      </Field>
      <Field label="What happens">
        <textarea className="vh-input" rows={5} value={story} onChange={(e) => setStory(e.target.value)} maxLength={900} />
      </Field>
      {idea.beats.length > 0 && (
        <ol className="hm-beats">
          {idea.beats.map((b, i) => (
            <li key={i}>{b}</li>
          ))}
        </ol>
      )}
      <div className="hm-two">
        <Field label="Workflow">
          <select className="vh-input" value={workflow} onChange={(e) => setWorkflow(e.target.value)}>
            <option value="">Decide in the deck</option>
            {options("workflow", workflow || (idea.recipe.workflow ?? "")).map((i) => (
              <option key={i.id} value={i.id}>
                {i.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Style">
          <select className="vh-input" value={style} onChange={(e) => setStyle(e.target.value)}>
            <option value="">Auto</option>
            {options("style", style || (idea.recipe.style ?? "")).map((i) => (
              <option key={i.id} value={i.id}>
                {i.name}
              </option>
            ))}
          </select>
        </Field>
      </div>
      {idea.recipe.skills.length > 0 && <p className="vh-mut">Skills: {idea.recipe.skills.map((s) => allItems(registry.imported).find((i) => i.id === s)?.name ?? s).join(", ")}</p>}
      {idea.caption && <p className="vh-mut">Caption: {idea.caption}</p>}
      {idea.why && <p className="vh-mut">Why: {idea.why}</p>}
      {onPlan && (
        <Btn onClick={onPlan}>
          <Icon.Calendar width={14} height={14} /> Open its plan
        </Btn>
      )}
    </Sheet>
  );
}

// --- channels ------------------------------------------------------------------------

/** The kinds of channel the owner named, ready to become real ones. */
const STARTERS: { name: string; nickname: string; hue: number; niche: string; audience: string; tone: string; contentTypes: string[]; characters: string; style: string }[] = [
  { name: "Laugh Track Lane", nickname: "Funny sitcoms", hue: 38, niche: "Original micro-sitcoms set in one apartment building", audience: "Phone-first viewers 16-40 who send clips to friends", tone: "Dry, quick, warm underneath; the joke is in the reaction", contentTypes: ["sitcom scene", "running gag", "cold open"], characters: "Invent two or three recurring neighbours on the first batch, then keep their names, looks and flaws the same.", style: "Under 45 seconds, vertical, punchline on the last frame." },
  { name: "Ninety Seconds", nickname: "Short dramas", hue: 328, niche: "One-scene dramas that turn on a single reveal", audience: "Vertical-drama viewers 18-45", tone: "Restrained and intimate; the twist is earned, never shouted", contentTypes: ["short drama", "two-hander", "cliffhanger"], characters: "Adults only. Faces and wardrobe stay consistent inside a story.", style: "60 to 90 seconds, vertical, ends on the reveal." },
  { name: "Rooftop POV", nickname: "POV parkour", hue: 168, niche: "First-person runs through impossible city routes", audience: "Action and gaming viewers 13-30", tone: "No dialogue; breath, footsteps and near misses", contentTypes: ["POV run", "chase", "one-take route"], characters: "The runner is never seen except hands, shoes and shadow: grey gloves, worn black trainers.", style: "15 to 30 seconds, vertical, one unbroken take." },
  { name: "Impact Frame", nickname: "Action videos", hue: 210, niche: "Original action set pieces with one clear idea each", audience: "Action fans 16-35", tone: "Tense, physical, a beat of humour after the hit", contentTypes: ["fight", "chase", "stunt"], characters: "Original characters only, no existing heroes or uniforms.", style: "20 to 45 seconds, one location, the payoff in slow motion." },
];

async function addStarter(s: (typeof STARTERS)[number]): Promise<{ ok: boolean; id: string; error?: string }> {
  const base: Persona = newPersona({ name: s.name, nickname: s.nickname, hue: s.hue, niche: s.niche, audience: s.audience, tone: s.tone, contentTypes: s.contentTypes });
  const p: Persona = { ...base, aboutMe: base.aboutMe?.trim() ? base.aboutMe : aboutMeTemplate(base) };
  commitBoard(upsertPersona(boardNow(), p));
  const r = await saveChannel(p.id, { on: true, everyHours: 24, count: 3, characters: s.characters, postingStyle: s.style });
  return { ok: r.ok, id: p.id, ...(r.ok ? {} : { error: r.error }) };
}

function StarterChannels({ onAdded, flash }: { onAdded: (id: string) => void; flash: Flash }) {
  const { board } = useBoardState();
  const [busy, setBusy] = useState<string | null>(null);
  const start = async (s: (typeof STARTERS)[number]) => {
    setBusy(s.name);
    const r = await addStarter(s);
    setBusy(null);
    if (!r.ok) return flash(r.error ?? "That channel couldn't be set up.", true);
    onAdded(r.id);
    flash(`${s.name} is a channel now. It's also in Content Creator Studio, where you connect its accounts.`);
    const g = await generateIdeas(r.id);
    if (!g.ok) flash(g.error, true);
  };
  return (
    <div className="hm-start">
      <div>
        <p className="vh-empty-t">Pick a channel and its first ideas start now.</p>
        <p className="vh-empty-b">Each one becomes a persona you can rename, re-voice and connect. The timer writes new ideas even with this page closed.</p>
      </div>
      <ul>
        {STARTERS.filter((s) => !board.personas.some((p) => p.name === s.name)).map((s) => (
          <li key={s.name} style={hueStyle(s.hue)}>
            <span>
              <b>{s.nickname}</b>
              <small>{s.niche}</small>
            </span>
            <Btn size="sm" disabled={busy !== null} onClick={() => void start(s)}>
              {busy === s.name ? <span className="vh-spin" aria-hidden /> : <Icon.Plus width={13} height={13} />} Start
            </Btn>
          </li>
        ))}
        {board.personas.slice(0, 8).map((p) => (
          <li key={p.id} style={hueStyle(p.hue)}>
            <span>
              <b>{p.name}</b>
              <small>{p.niche || p.nickname}. Already in Content Creator Studio.</small>
            </span>
            <Btn
              size="sm"
              disabled={busy !== null}
              onClick={() => {
                setBusy(p.id);
                void saveChannel(p.id, { on: true }).then((r) => {
                  setBusy(null);
                  if (r.ok) onAdded(p.id);
                  else flash(r.error, true);
                });
              }}
            >
              Use
            </Btn>
          </li>
        ))}
      </ul>
    </div>
  );
}

function AddChannelSheet({ onClose, onAdded, flash }: { onClose: () => void; onAdded: (id: string) => void; flash: Flash }) {
  const { board } = useBoardState();
  const channels = useHub((s) => s.channels);
  const [name, setName] = useState("");
  const [niche, setNiche] = useState("");
  const [audience, setAudience] = useState("");
  const [characters, setCharacters] = useState("");
  const [busy, setBusy] = useState(false);
  const free = board.personas.filter((p) => !channels.some((c) => c.id === p.id));
  const unused = STARTERS.filter((s) => !board.personas.some((p) => p.name === s.name));
  const done = (id: string, label: string) => {
    onAdded(id);
    flash(`${label} is a channel now.`);
    onClose();
    void generateIdeas(id).then((g) => g.ok || flash(g.error, true));
  };
  const make = async () => {
    if (!name.trim() || !niche.trim()) return;
    if (board.personas.some((p) => p.name.trim().toLowerCase() === name.trim().toLowerCase())) return flash("There's already a channel with that name.", true);
    setBusy(true);
    const p = newPersona({ name: name.trim(), nickname: niche.trim().slice(0, 40), niche: niche.trim(), audience: audience.trim(), hue: Math.floor(Math.random() * 360) });
    commitBoard(upsertPersona(boardNow(), { ...p, aboutMe: p.aboutMe?.trim() ? p.aboutMe : aboutMeTemplate(p) }));
    const r = await saveChannel(p.id, { on: true, characters });
    setBusy(false);
    if (r.ok) done(p.id, p.name);
    else flash(r.error, true);
  };
  return (
    <Sheet title="Add a channel" onClose={onClose}>
      {free.length > 0 && (
        <div className="hm-listbox">
          <p className="vh-field-l">From Content Creator Studio</p>
          {free.map((p) => (
            <button key={p.id} type="button" className="hm-line" style={hueStyle(p.hue)} disabled={busy} onClick={() => void saveChannel(p.id, { on: true }).then((r) => (r.ok ? done(p.id, p.name) : flash(r.error, true)))}>
              <b>{p.name}</b>
              <small>{p.niche || p.nickname}</small>
              <Icon.Plus width={14} height={14} />
            </button>
          ))}
        </div>
      )}
      {unused.length > 0 && (
        <div className="hm-listbox">
          <p className="vh-field-l">Ready to go</p>
          {unused.map((s) => (
            <button key={s.name} type="button" className="hm-line" style={hueStyle(s.hue)} disabled={busy} onClick={() => void addStarter(s).then((r) => (r.ok ? done(r.id, s.name) : flash(r.error ?? "That didn't work.", true)))}>
              <b>{s.nickname}</b>
              <small>{s.niche}</small>
              <Icon.Plus width={14} height={14} />
            </button>
          ))}
        </div>
      )}
      <form
        className="hm-form"
        onSubmit={(e) => {
          e.preventDefault();
          void make();
        }}
      >
        <p className="vh-field-l">Your own</p>
        <Field label="Name">
          <input className="vh-input" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} />
        </Field>
        <Field label="What it makes" hint="One line, as you'd say it to a friend.">
          <input className="vh-input" value={niche} onChange={(e) => setNiche(e.target.value)} maxLength={200} />
        </Field>
        <Field label="Who watches">
          <input className="vh-input" value={audience} onChange={(e) => setAudience(e.target.value)} maxLength={200} />
        </Field>
        <Field label="Recurring characters" hint="Optional. Names, looks, flaws.">
          <textarea className="vh-input" value={characters} onChange={(e) => setCharacters(e.target.value)} maxLength={2000} />
        </Field>
        <Btn tone="hot" type="submit" disabled={busy || !name.trim() || !niche.trim()}>
          Add channel
        </Btn>
      </form>
    </Sheet>
  );
}

function ChannelSheet({ id, onClose, flash }: { id: string; onClose: () => void; flash: Flash }) {
  const c = useHub((s) => s.channels.find((x) => x.id === id));
  const { board } = useBoardState();
  const p = board.personas.find((x) => x.id === id);
  const [asking, setAsking] = useState(false);
  const [characters, setCharacters] = useState(c?.characters ?? "");
  const [posting, setPosting] = useState(c?.postingStyle ?? "");
  const now = useNow();
  if (!c) return null;
  const save = async (patch: Partial<ChannelConfig>) => {
    const r = await saveChannel(id, patch);
    if (!r.ok) flash(r.error, true);
  };
  return (
    <Sheet
      title={c.profile.name}
      onClose={onClose}
      footer={
        asking ? (
          <>
            <span className="vh-mut">Stops its timer. Its ideas, plans and accounts stay.</span>
            <Btn
              tone="bad"
              onClick={() =>
                void removeChannel(id).then((r) => {
                  if (r.ok) onClose();
                  else flash(r.error, true);
                })
              }
            >
              Take it off Video Studio
            </Btn>
            <Btn onClick={() => setAsking(false)}>Keep it</Btn>
          </>
        ) : (
          <>
            <Btn
              tone="hot"
              onClick={() =>
                void save({ characters, postingStyle: posting }).then(() => {
                  flash("Saved.");
                  onClose();
                })
              }
            >
              Save
            </Btn>
            <Btn tone="ghost" className="vh-end" onClick={() => setAsking(true)}>
              Remove from Video Studio
            </Btn>
          </>
        )
      }
    >
      <label className="hm-switch">
        <input type="checkbox" checked={c.on} onChange={(e) => void save({ on: e.target.checked })} />
        <span aria-hidden />
        <b>Write ideas on a timer</b>
        <small>{c.on ? `Next batch ${untilText(c.nextRunAt, now)}. Runs with every browser closed.` : "Off. Ideas only when you ask."}</small>
      </label>
      <div className="hm-two">
        <Field label="How often">
          <select className="vh-input" value={c.everyHours} onChange={(e) => void save({ everyHours: Number(e.target.value) })}>
            {EVERY_HOURS.map((h) => (
              <option key={h} value={h}>
                {everyText(h)}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Ideas each time">
          <select className="vh-input" value={c.count} onChange={(e) => void save({ count: Number(e.target.value) })}>
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </Field>
      </div>
      <Field label="Pause when this many are waiting" hint="So an unread queue never piles up.">
        <select className="vh-input" value={c.maxWaiting} onChange={(e) => void save({ maxWaiting: Number(e.target.value) })}>
          {[3, 6, 9, 12, 18, 30].map((n) => (
            <option key={n}>{n}</option>
          ))}
        </select>
      </Field>
      <Field label="Recurring characters and standing rules" hint="Names, looks and flaws the ideas must keep.">
        <textarea className="vh-input" rows={5} value={characters} onChange={(e) => setCharacters(e.target.value)} maxLength={2000} />
      </Field>
      <Field label="Posting style">
        <textarea className="vh-input" rows={3} value={posting} onChange={(e) => setPosting(e.target.value)} maxLength={800} />
      </Field>
      <p className="vh-mut">
        {p ? `Niche: ${p.niche || "not set"}. Audience: ${p.audience || "not set"}. ` : ""}
        Its voice, accounts and character document are in{" "}
        <a className="hm-link" href="/apps/personas-studio">
          Content Creator Studio
        </a>
        .
      </p>
    </Sheet>
  );
}

// --- the week --------------------------------------------------------------------------

export function WeekRibbon({ go }: Pick<PageProps, "go">) {
  const { board } = useBoardState();
  const entries = useMemo(() => planEntries(board), [board]);
  const days = weekFrom(new Date());
  return (
    <section className="vh-sec" aria-label="This week">
      <div className="vh-h2">
        <h2>This week</h2>
        <Btn size="sm" className="vh-end" onClick={() => go("planner")}>
          Open planner
        </Btn>
      </div>
      <ol className="hm-week">
        {days.map((d, n) => {
          const list = entriesOn(entries, d);
          return (
            <li key={d} className={n === 0 ? "is-today" : ""}>
              <p>
                {n === 0 ? "Today" : new Date(`${d}T12:00`).toLocaleDateString([], { weekday: "short" })} <b>{Number(d.slice(8))}</b>
              </p>
              {list.slice(0, 4).map((e) => (
                <button key={e.draft.id} type="button" className={`hm-ev is-${e.status}`} style={hueStyle(e.persona.hue)} title={`${e.persona.name}: ${e.draft.title || "Untitled"}`} onClick={() => go("planner", e.draft.id)}>
                  <span className="vh-num">{clock(e.draft.scheduledAt!)}</span> {e.draft.title || "Untitled"}
                </button>
              ))}
              {list.length > 4 && <small>{list.length - 4} more</small>}
            </li>
          );
        })}
      </ol>
      {!entries.some((e) => e.draft.scheduledAt && days.includes(e.draft.scheduledAt.slice(0, 10))) && entries.filter((e) => !e.draft.scheduledAt && e.status !== "published").length > 0 && (
        <p className="vh-mut hm-hint">
          {entries.filter((e) => !e.draft.scheduledAt && e.status !== "published").length} planned without a time.{" "}
          <button type="button" className="hm-link" onClick={() => go("planner")}>
            Let Jarvis suggest times
          </button>
        </p>
      )}
    </section>
  );
}
