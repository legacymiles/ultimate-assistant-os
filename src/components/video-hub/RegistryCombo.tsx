"use client";

// Combination check: pick a workflow, a style and some skills, and read what the
// registry's own rules say about them together before spending a render on it.

import { useMemo, useState } from "react";
import { allItems, itemById, searchItems, type HubItem, type System } from "@/lib/video-hub/catalog";
import { loadDeck, useHub } from "@/lib/video-hub/client";
import { clashes, recommend, statusOf, STATUS_NAME } from "@/lib/video-hub/registry";
import type { Recipe } from "@/lib/video-hub/types";
import { Icon } from "../icons";
import { Btn, Field, type PageProps } from "./ui";

const MAX_SKILLS = 6;

export function RegistryCombo({ flash, go }: Pick<PageProps, "flash" | "go">) {
  const registry = useHub((s) => s.registry);
  const [recipe, setRecipe] = useState<Recipe>({ skills: [] });
  const [query, setQuery] = useState("");

  const all = useMemo(() => allItems(registry.imported), [registry.imported]);
  const groupsOf = (system: System) => {
    const m = new Map<string, HubItem[]>();
    for (const i of all) if (i.system === system) m.set(i.group, [...(m.get(i.group) ?? []), i]);
    return [...m];
  };
  const label = (i: HubItem) => {
    const s = statusOf(registry.entries[i.id]);
    return s === "approved" ? `${i.name} (approved)` : s === "disabled" ? `${i.name} (disabled)` : i.name;
  };

  const picks = [recipe.workflow, recipe.style, ...recipe.skills].filter(Boolean).length;
  const found = clashes(recipe, registry.imported);
  const blocked = found.some((c) => c.level === "block");
  const ideas = picks ? recommend(recipe, registry) : [];
  const anyApprovedSkill = useMemo(() => all.some((i) => i.system === "skill" && statusOf(registry.entries[i.id]) === "approved"), [all, registry.entries]);
  const results = query.trim()
    ? searchItems(
        all.filter((i) => i.system === "skill" && !recipe.skills.includes(i.id)),
        query,
        6,
      )
    : [];

  const add = (id: string) => {
    if (recipe.skills.length >= MAX_SKILLS) return flash(`Six skills is the most one video takes.`, true);
    setRecipe({ ...recipe, skills: [...recipe.skills, id] });
    setQuery("");
  };

  return (
    <section className="rg-combo" aria-label="Combination check">
      <header className="rg-side-h">
        <h2>Combination check</h2>
        {picks > 0 && (
          <Btn size="sm" tone="ghost" onClick={() => setRecipe({ skills: [] })}>
            Clear
          </Btn>
        )}
      </header>

      {(["workflow", "style"] as const).map((system) => (
        <Field key={system} label={system === "workflow" ? "Workflow" : "Style"}>
          <select className="vh-input" value={recipe[system] ?? ""} onChange={(e) => setRecipe({ ...recipe, [system]: e.target.value || undefined })}>
            <option value="">None</option>
            {groupsOf(system).map(([g, items]) => (
              <optgroup key={g} label={g}>
                {items.map((i) => (
                  <option key={i.id} value={i.id}>
                    {label(i)}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </Field>
      ))}

      <div className="vh-field">
        <span className="vh-field-l">Skills</span>
        {recipe.skills.length > 0 && (
          <div className="rg-tags">
            {recipe.skills.map((id) => {
              const i = itemById(id, registry.imported);
              if (!i) return null;
              return (
                <button key={id} type="button" className="rg-tag" aria-label={`Remove ${i.name}`} onClick={() => setRecipe({ ...recipe, skills: recipe.skills.filter((x) => x !== id) })}>
                  {i.name}
                  <Icon.Close width={11} height={11} />
                </button>
              );
            })}
          </div>
        )}
        <label className="vh-search">
          <Icon.Search width={13} height={13} />
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Add a skill" aria-label="Find a skill to add" />
        </label>
        {query.trim() && (
          <ul className="rg-found">
            {results.map((i) => (
              <li key={i.id}>
                <button type="button" onClick={() => add(i.id)}>
                  <b>{i.name}</b>
                  <span>{STATUS_NAME[statusOf(registry.entries[i.id])]}</span>
                </button>
              </li>
            ))}
            {results.length === 0 && <li className="rg-none">No skill matches that.</li>}
          </ul>
        )}
      </div>

      <div className="rg-verdict" aria-live="polite">
        {picks < 2 ? (
          <p className="rg-none">Pick two or more and the clashes show here.</p>
        ) : found.length === 0 ? (
          <p className="rg-ok">
            <Icon.Check width={14} height={14} /> Nothing here clashes.
          </p>
        ) : (
          <ul className="rg-clashes">
            {found.map((c) => (
              <li key={c.text} className={`is-${c.level}`}>
                <b>{c.level === "block" ? "Won't work" : "Watch out"}</b> {c.text}
              </li>
            ))}
          </ul>
        )}
        {picks > 0 &&
          (ideas.length > 0 ? (
            <div className="rg-goes">
              <span className="vh-field-l">Goes well with</span>
              <div className="rg-tags">
                {ideas.map((i) => (
                  <button key={i.id} type="button" className="rg-tag is-add" onClick={() => add(i.id)}>
                    <Icon.Plus width={11} height={11} />
                    {i.name}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <p className="rg-none">{anyApprovedSkill ? "No approved skill left to suggest for this one." : "Suggestions come from approved skills. Approve one and it can show up here."}</p>
          ))}
      </div>

      <Btn
        disabled={!picks || blocked}
        onClick={() => {
          loadDeck({ recipe, prompt: "" });
          go("home");
        }}
      >
        Load in the deck
      </Btn>
      {blocked && <p className="rg-none">Change the part that won&apos;t work first.</p>}
    </section>
  );
}
