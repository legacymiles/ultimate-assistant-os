import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { BRIEF_MODELS } from "@/lib/client-review/models";
import { CHAT_MODELS, groupedChatModels } from "@/lib/new-jarvis/chatModels";
import { STUDIO_MODELS } from "@/lib/studio/models";
import { ORCA_MODELS, thinksByDefault } from "./models";

// ---------------------------------------------------------------------------
// Every LLM menu in the hub offers the uncensored pair.
//
// The owner's rule, 7 Dec 2026: "these models should be in all future drop llm
// down menus also." There are four menus, written by hand, with four different
// shapes and four different labels for the same model — the Studio calls one
// "DeepSeek 4.1 Flash Abliterated" where the catalogue calls it "OrcaCyber:
// DeepSeek V4.1 Flash Abliterated / Uncensored". Collapsing them into one array
// would lose the short labels a narrow menu needs, so what is enforced instead
// is the thing that actually matters: none of them may forget the pair, and a
// NEW menu is added to MENUS below. That list is the whole enforcement — a menu
// nobody registered here is a menu that can silently drop them again.
//
// A surface that RENDERS one of these lists inherits the pair for free and needs
// no entry here: the 24/7 queue composer and the chat dock both mount
// <ModelPicker>, which draws groupedChatModels(). The one-tap shortcut rows
// beside them (QUICK_MODELS in queue247/JarvisComposer, the two brain buttons in
// Onboarding, MODEL_SUGGESTIONS in h3-lab) are shortcuts to a few ids, not menus
// — each sits next to the full picker, so leaving them short costs nothing.
// ---------------------------------------------------------------------------
const MENUS: { where: string; entries: { id: string; label: string }[] }[] = [
  {
    where: "the hub's own picker (ai/models.ts — listModels puts these first)",
    entries: ORCA_MODELS.map((m) => ({ id: m.id, label: m.name })),
  },
  {
    where: "the Jarvis chat (new-jarvis/chatModels.ts)",
    entries: CHAT_MODELS.map((m) => ({ id: m.id, label: m.label })),
  },
  {
    where: "Client Review's brief writer (client-review/models.ts)",
    entries: BRIEF_MODELS.map((m) => ({ id: m.value, label: m.label })),
  },
  {
    where: "the Studio's film chain (studio/models.ts)",
    entries: STUDIO_MODELS.map((m) => ({ id: m.id, label: m.label })),
  },
];

describe("the uncensored models the owner pays OrcaRouter for", () => {
  it("is a real list, so the guards below cannot pass by being empty", () => {
    expect(ORCA_MODELS.length).toBeGreaterThan(1);
    expect(ORCA_MODELS.every((m) => m.id.startsWith("orca/"))).toBe(true);
  });

  it.each(MENUS)("is offered by $where", ({ entries }) => {
    const ids = entries.map((e) => e.id);
    for (const m of ORCA_MODELS) expect(ids).toContain(m.id);
  });

  // The owner looks for these by the word they know them by. A menu that listed
  // the id but called it something else would pass the check above and still
  // leave them scrolling 361 models for a model they could not name.
  it.each(MENUS)("is findable by the word 'abliterated' in $where", ({ entries }) => {
    for (const m of ORCA_MODELS) {
      const found = entries.find((e) => e.id === m.id);
      expect(found?.label.toLowerCase()).toContain("abliterated");
    }
  });

  // The phone, and the PC switched off. This is the mode where an uncensored
  // model matters most — the plan cannot be reached, so a refusal from Claude is
  // the end of the turn — and a route filter is exactly how it would get dropped
  // without anyone noticing on the desktop.
  it("stays in the menu when the PC is off and only cloud models are offered", () => {
    const ids = groupedChatModels(true).flatMap((g) => g.items.map((m) => m.id));
    for (const m of ORCA_MODELS) expect(ids).toContain(m.id);
  });

  // Measured on OrcaRouter, 7 Dec 2026: these think by default and pay for it out
  // of max_tokens, so a capped call comes back with content: "" — not a worse
  // answer, NO answer. Every menu above sits in front of a capped caller.
  it("cannot answer a capped call with nothing", () => {
    for (const m of ORCA_MODELS) expect(thinksByDefault(m.id)).toBe(true);
  });
});
