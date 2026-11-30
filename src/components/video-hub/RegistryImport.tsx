"use client";

// Bringing something new into the registry: written by hand, or started from a
// skill in the Skills Library. It arrives Experimental, like everything else.

import { useEffect, useMemo, useState } from "react";
import { listSkills } from "@/lib/skills/store";
import type { Skill } from "@/lib/skills/types";
import { allItems, type System } from "@/lib/video-hub/catalog";
import { reg, useHub } from "@/lib/video-hub/client";
import type { HubSnapshot } from "@/lib/video-hub/types";
import { Btn, Field, Seg, Sheet, type Flash } from "./ui";

const ABOUT_VIDEO = /\b(video|film|clip|cinematic|animation|shot|footage)s?\b/i;
const MIN_DIRECTION = 24;
const SHOW = 24;

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

interface Form {
  system: System;
  name: string;
  note: string;
  prompt: string;
  from: string;
}

const BLANK: Form = { system: "skill", name: "", note: "", prompt: "", from: "You" };

export function RegistryImport({ flash, onClose, onAdded }: { flash: Flash; onClose: () => void; onAdded: (id: string) => void }) {
  const imported = useHub((s) => s.registry.imported);
  const [form, setForm] = useState<Form>(BLANK);
  const [source, setSource] = useState<Skill | null>(null);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [skills, setSkills] = useState<Skill[] | null>(null);
  const [skillsError, setSkillsError] = useState(false);
  const [query, setQuery] = useState("");
  const [cap, setCap] = useState(SHOW);

  const load = () => {
    setSkillsError(false);
    listSkills()
      .then(setSkills)
      .catch(() => setSkillsError(true));
  };
  useEffect(load, []);

  const found = useMemo(() => {
    const have = new Set(allItems(imported).map((i) => norm(i.name)));
    const q = norm(query);
    return (skills ?? []).filter((s) => {
      if (!ABOUT_VIDEO.test(`${(s.slug ?? "").replace(/[-_:]/g, " ")} ${s.title} ${s.overview}`)) return false;
      if (have.has(norm(s.title)) || (s.slug && have.has(norm(s.slug)))) return false;
      return !q || norm(`${s.title} ${s.overview}`).includes(q);
    });
  }, [skills, imported, query]);

  const put = (p: Partial<Form>) => {
    setForm((f) => ({ ...f, ...p }));
    setProblem(null);
  };

  const bringIn = (s: Skill) => {
    setSource(s);
    put({ system: "skill", name: s.title.slice(0, 60), note: s.overview.slice(0, 140), prompt: "", from: `Skills Library, ${s.origin ?? s.source}`.slice(0, 80) });
    const field = document.getElementById("rg-direction");
    field?.scrollIntoView({ block: "center" });
    field?.focus();
  };

  const missing = !form.name.trim() ? "Give it a name." : form.prompt.trim().length < MIN_DIRECTION ? "Write the direction: what the camera should see, in a sentence or two." : null;

  const save = async () => {
    if (missing) return setProblem(missing);
    setSaving(true);
    const r = await reg<{ registry: HubSnapshot["registry"] }>("import", "", { ...form });
    setSaving(false);
    if (!r.ok) return setProblem(r.error);
    flash(`${form.name.trim()} is in the registry as Experimental. Test it next.`);
    onAdded(r.data.registry.imported[0].id);
  };

  return (
    <Sheet
      wide
      title="Add a workflow, style or skill"
      onClose={onClose}
      footer={
        <>
          <Btn tone="hot" disabled={saving} onClick={() => void save()}>
            {saving ? "Adding" : "Add it as Experimental"}
          </Btn>
          <Btn tone="ghost" onClick={onClose}>
            Cancel
          </Btn>
          {problem && (
            <span className="rg-problem" role="alert">
              {problem}
            </span>
          )}
        </>
      }
    >
      <div>
        <Seg<System>
          label="What it is"
          value={form.system}
          onChange={(system) => put({ system })}
          options={[
            { id: "workflow", label: "Workflow" },
            { id: "style", label: "Style" },
            { id: "skill", label: "Skill" },
          ]}
        />
      </div>
      <Field label="Name">
        <input className="vh-input" value={form.name} maxLength={60} onChange={(e) => put({ name: e.target.value })} />
      </Field>
      <Field label="One-line note" hint="What it does, as it should read in a menu.">
        <input className="vh-input" value={form.note} maxLength={140} onChange={(e) => put({ note: e.target.value })} />
      </Field>
      <Field label="Direction" hint={`What the camera should see: subject, movement, light. ${form.prompt.trim().length} of 1200 characters. Its checks want at least 8 words and under 900 characters.`}>
        <textarea id="rg-direction" className="vh-input rg-direction" value={form.prompt} maxLength={1200} onChange={(e) => put({ prompt: e.target.value })} />
      </Field>
      {source && (
        <details className="rg-ref" open>
          <summary>What {source.title} says about itself</summary>
          <p>{source.overview || "It has no overview."}</p>
        </details>
      )}
      <Field label="Where it came from">
        <input className="vh-input" value={form.from} maxLength={80} onChange={(e) => put({ from: e.target.value })} />
      </Field>

      <section className="rg-lib" aria-label="Found in your Skills Library">
        <h3>Found in your Skills Library</h3>
        <p className="vh-mut">A Claude Code skill runs on your PC. Bringing it in here adds its direction as a video skill, not its code, so you write that direction yourself.</p>
        {skillsError ? (
          <div className="vh-note is-bad">
            Your Skills Library couldn&apos;t be read.
            <Btn size="sm" onClick={load}>
              Try again
            </Btn>
          </div>
        ) : !skills ? (
          <div className="rg-skels" aria-label="Loading your skills">
            <div className="vh-skel" />
            <div className="vh-skel" />
            <div className="vh-skel" />
          </div>
        ) : (
          <>
            <label className="vh-search">
              <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search these skills" aria-label="Search your video skills" />
            </label>
            {found.length === 0 ? (
              <p className="rg-none">{query ? "None of them match that." : "No skill about video was found that isn't already here."}</p>
            ) : (
              <ul className="rg-libs">
                {found.slice(0, cap).map((s) => (
                  <li key={s.id}>
                    <span>
                      <b>{s.title}</b>
                      <em>{s.overview}</em>
                    </span>
                    <Btn size="sm" aria-label={`Bring in ${s.title}`} onClick={() => bringIn(s)}>
                      Bring in
                    </Btn>
                  </li>
                ))}
              </ul>
            )}
            {found.length > cap && (
              <Btn size="sm" tone="ghost" onClick={() => setCap(cap + SHOW)}>
                Show more ({found.length - cap} left)
              </Btn>
            )}
          </>
        )}
      </section>
    </Sheet>
  );
}
