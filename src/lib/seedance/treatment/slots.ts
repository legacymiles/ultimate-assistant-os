// ---------------------------------------------------------------------------
// The visual plan handed to the engine that films and cuts it.
//
// One planned scene is one slot of coverage. The slot's instruction is the
// scene's own picture, who is in it, where, and what must stay the same: the
// sung line is never in it, because a model that is given the words draws them.
// ---------------------------------------------------------------------------

import type { DirectInput, SlotPlan } from "../direction/director";
import type { CoverageKind } from "../direction/coverage";
import { sectionAt, singsIn } from "../direction/spans";
import { RENDERING_STYLES, composition as compositionOf, type CompositionId } from "../taxonomy";
import { nameKey } from "./material";
import type { PlannedScene, SceneType, VisualPlan } from "./types";

const COMPOSITION: Record<SceneType, CompositionId> = { performance: "performance", storyline: "narrative", broll: "b-roll" };
const NAME: Record<SceneType, string> = { performance: "Performance", storyline: "Story", broll: "B-roll" };

const kindOf = (s: PlannedScene): CoverageKind =>
  s.type === "performance" ? "performance" : s.type === "storyline" ? "lyrical" : s.meaning === "atmospheric" ? "broll" : /\b(close-?up|macro|insert)\b/i.test(s.camera) ? "detail" : "emotional";

/** The people and the place, described the same way every time they appear. */
export function whoAndWhere(s: PlannedScene, plan: VisualPlan): string {
  const people = s.characters.flatMap((n) => {
    const c = plan.material.characters.find((x) => nameKey(x.name) === nameKey(n));
    return c?.look ? [`${c.name}: ${c.look}.`] : [];
  });
  const place = plan.material.locations.find((l) => nameKey(l.name) === nameKey(s.location));
  return [...people, place ? `Place: ${place.name}, ${place.look}.` : s.location ? `Place: ${s.location}.` : ""].filter(Boolean).join(" ");
}

export function slotsFromPlan(input: DirectInput, plan: VisualPlan): SlotPlan[] {
  const { preset } = input;
  const style = RENDERING_STYLES.find((x) => x.id === (input.renderingStyle ?? preset.visual.renderingStyles[0])) ?? RENDERING_STYLES[0];
  const m = plan.material;
  let scene = 0;
  return plan.scenes.map((s, index) => {
    const continuous = index > 0 && s.relation === "continues";
    if (!continuous) scene++;
    const sec = sectionAt(input.map, s.startSec + s.durSec / 2);
    const comp: CompositionId = s.surprise ? "surreal" : COMPOSITION[s.type];
    const sings = s.type === "performance" && singsIn(input.lines, s.startSec, s.startSec + s.durSec);
    const action = [
      `${s.visual.replace(/[.\s]+$/, "")}.`,
      s.emotion ? `Feeling: ${s.emotion}.` : "",
      continuous ? "Same place, same people, same light as the shot before: the scene carries on." : "",
      s.relation === "calls-back" ? "It should be recognised from earlier in the film, and feel different now." : "",
    ].filter(Boolean).join(" ");
    const brief = [
      s.surprise ? "" : compositionOf(comp)?.direction ?? "",
      action, whoAndWhere(s, plan), s.continuity.length ? `Keep: ${s.continuity.join("; ")}.` : "",
      s.camera ? `Camera: ${s.camera}.` : "", s.lighting ? `Light: ${s.lighting}.` : "",
      style.prompt, `Look: ${m.cinematography || preset.visual.camera}. Lens: ${preset.visual.lens}.`,
    ].filter(Boolean).join(" ");
    return {
      index, title: `${NAME[s.type]}${s.surprise ? " · the unexpected one" : ""} · ${s.visual.split(/[,:;.]/)[0].slice(0, 60)}`,
      startSec: s.startSec, durSec: s.durSec, composition: comp, kind: kindOf(s), scene: `s${scene}`, continuous, section: sec.label,
      because: `${NAME[s.type]}: ${s.purpose}`, sings, shoot: [], planned: s, action, direction: brief,
    };
  });
}
