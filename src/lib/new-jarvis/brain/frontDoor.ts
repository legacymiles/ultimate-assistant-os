// ---------------------------------------------------------------------------
// "Make the Baby No Scroll start button huge" opens mockups. Every time.
//
// Measured on the live chat, 2026-12-28: that exact sentence, with the app's
// place and "a change to how something looks goes to show_mockups first" both
// in the prompt, and the free model still guessed a folder that does not exist
// and searched the whole C: drive. A rule a model may skip is not a rule, so
// the plain case is decided here and costs no model at all.
//
// Strict on purpose. Anything mixed, asked as a question, about a fault, or
// about more than one app goes to the model exactly as before.
//
// Pure, so it is tested without a network.
// ---------------------------------------------------------------------------

import { appsNamed, APP_MAP, type AppPlace } from "./map";

const CHANGE = /\b(make|change|edit|move|add|remove|redesign|restyle|turn|put|swap|resize|recolou?r|update|give|show me)\b/i;
const LOOK =
  /\b(colou?rs?|bigger|smaller|larger|huge|giant|tiny|wider|taller|fonts?|layout|spacing|background|theme|darker|lighter|gradient|buttons?|header|footer|hero|menu|logo|icons?|banner|animations?|look|looks|style|redesign|restyle|mock-?ups?|prettier|cooler|modern|rounded|glow|headline|title|cards?)\b/i;
/** They asked to skip the board, or it is a fault and not a look. */
const SKIP = /\b(quick|quickly|rough|scratch|just do it|no mock-?ups?|without mock-?ups?|fix|fixed|broken|bugs?|errors?|crash(es|ed|ing)?|not working|does ?n[o']?t work|faster|slow)\b/i;
/** A new thing that only mentions an app, or a job with a second half the board would drop. */
const OTHER =
  /\b(new|another|separate) (app|website|site|game|page|tool|plugin|workflow)\b|\b(like|similar to|based on|copy of|version of)\b|\b(then|also|after that)\b|\band (send|email|text|call|open|search|find|remind|push|deploy|save|tell)\b/i;
const QUESTION = /^(what|why|how|where|when|who|which|is|are|was|does|do|did|has|should)\b/i;
/** The board's own pick, coming back as the owner's yes. */
const PICKED = /\bmock-?up I just picked\b/i;
/** Games are Game Studio's, whichever words they are asked for in. */
const GAME = /\bgame\b/i;

export interface FrontDoorStep {
  name: "show_mockups";
  args: { app: string; change: string };
}

/** The mockup board for a plain "change how this app looks", or null to let the model decide. */
export function mockupsFirst(said: string, apps: AppPlace[] = APP_MAP): FrontDoorStep | null {
  const text = said.trim();
  if (text.length < 8 || text.length > 1_500) return null;
  if (PICKED.test(text) || QUESTION.test(text) || SKIP.test(text) || OTHER.test(text)) return null;
  const named = appsNamed(text, apps);
  if (named.length !== 1) return null;
  const app = named[0];
  if (GAME.test(text) || GAME.test(app.title)) return null;
  // The app's own name must not be what makes it a look: "Skills Library".
  const rest = text.replace(new RegExp(app.title.replace(/[^\w ]/g, ".").replace(/ +/g, "\\s+"), "ig"), " ");
  if (!CHANGE.test(rest) || !LOOK.test(rest)) return null;
  return { name: "show_mockups", args: { app: app.slug, change: text } };
}
