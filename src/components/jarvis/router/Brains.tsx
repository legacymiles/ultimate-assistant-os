"use client";

// ---------------------------------------------------------------------------
// Router › Brains — every LLM Jarvis can think with, and which one gets a call.
//
// The owner's ask: "the router in the toolbox should show the llms in the
// universal llm models dropdown". So this panel reads the SAME source the chat's
// model menu reads — `groupedChatModels` in src/lib/new-jarvis/chatModels.ts —
// rather than a second list that would drift from it within a week. A model
// added to the menu appears here with no edit, and vice versa.
//
// On top of that list, two facts the menu cannot show in a dropdown: the local
// group is extended with whatever Bionic actually holds right now, and any model
// that also sits on the router's ladder says which rung it is.
// ---------------------------------------------------------------------------

import { Icon } from "../../icons";
import {
  groupedChatModels,
  localModelsToShow,
  ROUTE_NOTE,
  ROUTE_TITLE,
  type ChatModel,
  type ChatRoute,
} from "@/lib/new-jarvis/chatModels";
import type { LocalModel } from "@/lib/new-jarvis/localLlm";
import { TIER_RULES } from "@/lib/ai/router";
import { shortModel } from "@/lib/ai/trouble";
import { Modalities } from "./Modalities";

/** Which rung of the ladder a model is, when it is on it at all. */
function rungOf(id: string): { n: number; when: string } | null {
  const at = TIER_RULES.findIndex((r) => r.model.id === id);
  return at < 0 ? null : { n: at + 1, when: TIER_RULES[at].when };
}

/** What a pick costs, in the owner's terms rather than per-million-tokens. */
function cost(route: ChatRoute): { tone: "free" | "paid"; text: string } {
  if (route === "local") return { tone: "free", text: "free · your GPU" };
  if (route === "subscription") return { tone: "free", text: "free · your plan" };
  return { tone: "paid", text: "per token" };
}

export function Brains({
  installed,
  bionicWhy,
  picked,
  routing,
}: {
  /** What Bionic is holding, from brain/local/list. Empty when the PC is off. */
  installed: LocalModel[];
  /** Why Bionic could not be reached, in its own words. */
  bionicWhy: string;
  /** The owner's hand-picked model, which overrules the ladder. "" when none. */
  picked: string;
  routing: boolean;
}) {
  // Same call the chat's menu makes, so the two can never disagree.
  const groups = groupedChatModels(false).map((g) =>
    g.route === "local" ? { ...g, items: localModelsToShow(installed) } : g,
  );

  // Free vs paid at a glance, counted off the same list rather than typed:
  // "free" here means free TO THE OWNER — their own card, or a plan they are
  // already paying for — and paid means a bill per token.
  const free = groups.filter((g) => g.route === "local" || g.route === "subscription").reduce((n, g) => n + g.items.length, 0);
  const paid = groups.filter((g) => g.route !== "local" && g.route !== "subscription").reduce((n, g) => n + g.items.length, 0);

  // The owner's actual question behind "which llms input images": how many can
  // be sent one at all, and how many of those cost nothing. Counted off the same
  // `reads` the provider routes on, never a second opinion.
  const withEyes = groups.flatMap((g) => g.items).filter((m) => m.reads.includes("image"));
  const sees = withEyes.length;
  const freeSees = withEyes.filter((m) => m.route === "local" || m.route === "subscription" || m.id.endsWith(":free")).length;

  return (
    <>
      <dl className="rt-facts" data-standout="Free versus paid across every brain the chat can reach">
        <div className="rt-fact">
          <dt>Brains you can pick</dt>
          <dd>{free + paid}</dd>
        </div>
        <div className="rt-fact">
          <dt>Cost you nothing</dt>
          <dd>
            {free} <small>your own card, and your plan</small>
          </dd>
        </div>
        <div className="rt-fact">
          <dt>Billed per token</dt>
          <dd>
            {paid} <small>only when one of them takes a call</small>
          </dd>
        </div>
        <div className="rt-fact">
          <dt>Can be sent a picture</dt>
          <dd>
            {sees} <small>{freeSees} of them free</small>
          </dd>
        </div>
      </dl>

      <p className="rt-note">
        This is the same list the chat&apos;s model menu offers — one source, so a model added in either place shows in
        both.{" "}
        {picked
          ? `Right now every call goes to ${shortModel(picked)}, because you picked it by hand. Clear the pick on the hub's front page to hand the choice back to the ladder.`
          : routing
            ? "With nothing picked by hand, the ladder below decides per call."
            : "Routing is off, so general calls go to one cheap default instead of the ladder."}
      </p>

      {groups.map((group) => (
        <section className="rt-panel" key={group.route}>
          <div className="rt-panelhead">
            <h3>{ROUTE_TITLE[group.route]}</h3>
            <p>{ROUTE_NOTE[group.route] ?? "On OpenRouter, paid per token."}</p>
            <span className="rt-pill">{group.items.length}</span>
          </div>
          {group.route === "local" && group.items.length > 0 && bionicWhy && (
            <p className="rt-file" style={{ padding: "0.5rem 1.125rem" }}>
              {bionicWhy}
            </p>
          )}
          {group.items.map((model, i) => (
            <BrainRow key={model.id || "auto"} model={model} index={i} installed={installed} picked={picked} />
          ))}
        </section>
      ))}

      <section className="rt-panel">
        <div className="rt-panelhead">
          <h3>The ladder</h3>
          <p>Asked in this order when nothing is picked by hand. The first rung that can read the call takes it.</p>
        </div>
        {TIER_RULES.map((rule, i) => (
          <div className="rt-row" key={rule.tier} style={{ "--i": i } as React.CSSProperties}>
            <div className="rt-name">
              {i + 1}. {shortModel(rule.model.id)}
            </div>
            <div className="rt-what">
              {rule.when}
              <span style={{ display: "block", color: "var(--color-ink-muted)" }}>{rule.model.why}</span>
              <Modalities takes={rule.model.reads} makes={["text"]} />
            </div>
            <div className="rt-size">
              {rule.model.price && rule.model.price[0] === 0 ? "free" : rule.model.price ? `$${rule.model.price[0]} / $${rule.model.price[1]}` : "routed"}
            </div>
            <div className="rt-meta">{rule.model.context.toLocaleString()} ctx</div>
          </div>
        ))}
      </section>
    </>
  );
}

function BrainRow({
  model,
  index,
  installed,
  picked,
}: {
  model: ChatModel;
  index: number;
  installed: LocalModel[];
  picked: string;
}) {
  const rung = rungOf(model.id);
  const money = cost(model.route);
  // A local model's readiness is a fact only Bionic knows, and "loaded" is the
  // difference between an answer now and a two-minute load nobody mentioned.
  const warm = model.route === "local" && installed.some((m) => `local:${m.id}` === model.id && m.loaded);

  return (
    <div className="rt-row" style={{ "--i": index } as React.CSSProperties}>
      <div className="rt-name">
        {model.label}
        {picked && picked === model.id && (
          <span className="rt-pill" data-tone="live" style={{ marginLeft: "0.5rem" }}>
            <Icon.Check2 width={13} height={13} />
            picked
          </span>
        )}
        {warm && (
          <span className="rt-pill" data-tone="live" style={{ marginLeft: "0.5rem" }}>
            loaded now
          </span>
        )}
      </div>
      <div className="rt-what">
        {model.why}
        {/* What it takes and what it gives back, as icons WITH their words. It
            replaced a sentence ("Can also take pictures and video") that was
            easy to write and impossible to scan down a list of twenty models. */}
        <Modalities takes={model.reads} makes={model.makes} />
      </div>
      <div className="rt-size">
        <span className="rt-pill" data-tone={money.tone}>
          {money.text}
        </span>
      </div>
      <div className="rt-meta">{rung ? `rung ${rung.n}` : "on request"}</div>
    </div>
  );
}
