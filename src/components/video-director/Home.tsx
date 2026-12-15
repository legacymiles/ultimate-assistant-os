"use client";

// The home: OpenArt Director's stage (glow, gradient headline, the 32px
// composer) over the Quick Starts grid — every workflow a picture card that
// opens its own intake sheet.

import { useMemo, useRef, useState } from "react";
import { ArrowRight, ArrowUpRight, Cpu, FlaskConical, MessageSquareText, Plus, ScanSearch, Wand2 } from "lucide-react";
import { BorderBeam } from "../magicui/border-beam";
import { closestWorkflow } from "@/lib/video-director/director";
import { CATEGORIES } from "@/lib/video-director/workflows";
import type { CategoryId, DirectorWorkflow, ProductionSummary } from "@/lib/video-director/types";
import { ago, CAT_ICON, FeatureRail } from "./parts";
import { HoverMedia } from "./ReverseEngineer";

const SUGGEST = [
  "A micro drama: a barista keeps finding notes hidden in coffee cups",
  "A 90s camcorder music video for a summer breakup song",
  "A product ad for a frosted perfume bottle",
  "A horror short in an empty hospital corridor",
  "A trailer for a space survival film",
];

export function Home({
  workflows,
  productions,
  onPick,
  onOpen,
  onLab,
  onAuthor,
  onReverse,
}: {
  workflows: DirectorWorkflow[];
  productions: ProductionSummary[];
  onPick: (w: DirectorWorkflow, story?: string) => void;
  onOpen: (id: string) => void;
  onLab: (wf?: string) => void;
  onAuthor: () => void;
  onReverse: () => void;
}) {
  const [text, setText] = useState("");
  const [forced, setForced] = useState<string | null>(null);
  const [tab, setTab] = useState<"all" | CategoryId>("all");
  const gridRef = useRef<HTMLDivElement>(null);
  const guess = useMemo(() => (forced ? workflows.find((w) => w.id === forced) : text.trim().split(/\s+/).length >= 3 ? closestWorkflow(text, workflows) : undefined), [forced, text, workflows]);
  const cats = CATEGORIES.filter((c) => c.id !== "custom" || workflows.some((w) => w.custom));
  const shown = tab === "all" ? cats : cats.filter((c) => c.id === tab);

  const direct = () => {
    const w = guess ?? workflows[0];
    onPick(w, text.trim());
  };

  return (
    <>
      <section className="vd-stage">
        <div className="vd-stage-in">
          <span className="vd-eyebrow">
            <Wand2 size={16} aria-hidden /> {workflows.length} specialist directors · renders free on your GPU
          </span>
          <h1 className="vd-h1">
            <span className="vd-grad-text">What will you </span>
            <span className="vd-pink-text">direct</span>
            <span className="vd-grad-text"> today?</span>
          </h1>
          <p className="vd-lede">Describe the video. A director made for that kind of film plans it with you, casts it, storyboards it and renders every shot.</p>
          <div className="vd-composer" data-component="@magicui/border-beam" data-standout>
            <BorderBeam size={140} duration={9} colorFrom="#FFCBEF" colorTo="#FB23C2" />
            <label htmlFor="vd-idea" className="sr-only">
              Describe your video
            </label>
            <textarea
              id="vd-idea"
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey && text.trim()) {
                  e.preventDefault();
                  direct();
                }
              }}
              placeholder="A micro drama about a barista who keeps finding cryptic notes in coffee cups…"
            />
            <div className="vd-composer-bar">
              {guess ? (
                <button type="button" className="vd-chip" aria-pressed onClick={() => gridRef.current?.scrollIntoView({ behavior: "smooth" })} title="Change the workflow">
                  <img src={guess.image} alt="" />
                  Workflow: {guess.name}
                </button>
              ) : (
                <button type="button" className="vd-chip" onClick={() => gridRef.current?.scrollIntoView({ behavior: "smooth" })}>
                  Choose a workflow
                </button>
              )}
              {forced && (
                <button type="button" className="vd-chip" onClick={() => setForced(null)}>
                  Let the words choose
                </button>
              )}
              <button type="button" className="vd-cta" data-primary disabled={!text.trim()} onClick={direct}>
                Direct it <ArrowRight size={18} aria-hidden />
              </button>
            </div>
          </div>
          <div className="vd-pills">
            {SUGGEST.map((s) => (
              <button key={s} type="button" className="vd-pill" onClick={() => setText(s)}>
                {s.split(":")[0].length < 30 ? s.split(":")[0] : s.slice(0, 32) + "…"}
              </button>
            ))}
          </div>
        </div>
      </section>

      <FeatureRail
        page="home"
        items={[
          { icon: Wand2, label: "Pick a workflow", line: "22 specialist directors, each with its own skill", onClick: () => gridRef.current?.scrollIntoView({ behavior: "smooth" }) },
          { icon: MessageSquareText, label: "Direct in chat", line: "Plan, cast, storyboard and fix shots by talking" },
          { icon: Cpu, label: "Render on your GPU", line: "H3 clips made free on your PC, nothing paid" },
          { icon: ScanSearch, label: "Reverse engineer a video", line: "Paste a link — get a new workflow from it", onClick: onReverse },
          { icon: FlaskConical, label: "Skills that learn", line: "Tested on real renders, scored, improved", onClick: () => onLab() },
        ]}
      />

      {productions.length > 0 && (
        <section className="vd-section" aria-labelledby="vd-prods-h">
          <div className="vd-section-head">
            <div>
              <h2 className="vd-h2" id="vd-prods-h">
                Your productions
              </h2>
              <p className="vd-sub">Each one keeps its own chat, cast, references and clips.</p>
            </div>
          </div>
          <div className="vd-prods">
            {productions.slice(0, 8).map((p) => {
              const w = workflows.find((x) => x.id === p.workflowId);
              return (
                <button key={p.id} type="button" className="vd-prod" onClick={() => onOpen(p.id)}>
                  <img src={p.cover || w?.image || ""} alt="" />
                  <div>
                    <b>{p.title}</b>
                    <span>
                      {w?.name ?? "Workflow"} · {p.rendered}/{p.shots} shots · {ago(p.updatedAt)}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}

      <section className="vd-section" ref={gridRef} aria-labelledby="vd-qs-h" style={{ scrollMarginTop: 24 }}>
        <div className="vd-section-head">
          <div>
            <h2 className="vd-h2" id="vd-qs-h">
              Quick starts
            </h2>
            <p className="vd-sub">Pick a workflow to open its brief. Each one is its own director.</p>
          </div>
          <div className="vd-tabs" role="tablist" aria-label="Workflow categories">
            <button type="button" role="tab" className="vd-tab" aria-selected={tab === "all"} onClick={() => setTab("all")}>
              All
            </button>
            {cats.map((c) => (
              <button key={c.id} type="button" role="tab" className="vd-tab" aria-selected={tab === c.id} onClick={() => setTab(c.id)}>
                {c.name}
              </button>
            ))}
          </div>
        </div>

        {shown.map((c) => {
          const list = workflows.filter((w) => w.category === c.id);
          const Icon = CAT_ICON[c.id];
          return (
            <div key={c.id}>
              <h3 className="vd-cat-title">
                {c.name} <span>{c.blurb}</span>
              </h3>
              <div className="vd-grid">
                {list.map((w) => (
                  <button
                    key={w.id}
                    type="button"
                    className="vd-card"
                    onClick={() => {
                      setForced(w.id);
                      onPick(w, text.trim());
                    }}
                    aria-label={`${w.name}: ${w.tagline}`}
                  >
                    <img className="vd-card-bg" src={w.image} alt="" aria-hidden />
                    <div className="vd-card-glass">
                      <div className="vd-card-media">
                        <HoverMedia image={w.image} loop={w.preview} />
                        {w.custom && <span className="vd-card-badge">Yours</span>}
                        <span className="vd-card-arrow" aria-hidden>
                          <ArrowUpRight size={18} />
                        </span>
                      </div>
                      <div className="vd-card-label">
                        <Icon size={18} aria-hidden />
                        <em>{w.name}</em>
                      </div>
                    </div>
                  </button>
                ))}
                {(c.id === "custom" || tab === c.id || c.id === shown[shown.length - 1].id) && (
                  <button type="button" className="vd-card-new" onClick={onAuthor}>
                    <Plus size={26} aria-hidden />
                    <b>New workflow</b>
                    Describe it in one sentence — it gets its own skill and is tested on H3.
                  </button>
                )}
                {(c.id === "custom" || tab === c.id || c.id === shown[shown.length - 1].id) && (
                  <button type="button" className="vd-card-new" onClick={onReverse}>
                    <ScanSearch size={26} aria-hidden />
                    <b>From a video</b>
                    Paste a link you love — the agent watches it and builds the workflow.
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </section>
    </>
  );
}
