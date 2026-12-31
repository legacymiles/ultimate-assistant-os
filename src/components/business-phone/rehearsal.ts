// The example call beside the receptionist's setup, written from what is typed
// there. It shows which words are used where. It is not a real call.

import type { AssistantConfig } from "@/lib/business-phone/types";
import type { Line } from "./Voice";

export type Section = "voice" | "greeting" | "about" | "faqs" | "services" | "transfers" | "ask" | "booking" | "follow" | "minutes";
export type Scene = "visit" | "ask" | "price" | "person";
export const SCENES: [Scene, string][] = [["visit", "A visit"], ["ask", "A question"], ["price", "A price"], ["person", "A person"]];
export const SCENE_FOR: Record<Section, Scene> = { voice: "visit", greeting: "visit", about: "ask", faqs: "ask", services: "price", transfers: "person", ask: "visit", booking: "visit", follow: "visit", minutes: "visit" };

export const TONES: [string, string, string][] = [
  ["Warm", "Warm, calm and brief", "Of course, I can help with that. When would suit you?"], ["Brief", "Brief and to the point", "Got it. When suits you?"],
  ["Cheerful", "Cheerful and upbeat", "Happy to help with that! When would you like someone?"], ["Formal", "Formal and polite", "Certainly. May I ask when would be convenient?"]];

export interface Rehearsal { lines: Line[]; at: number; after: { name: string; words: string; bubble?: boolean }[] }

const dot = (s: string) => (/[.?!]$/.test(s.trim()) ? s.trim() : `${s.trim()}.`);
const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
const timeIn = (rules: string) => (/\b\d{1,2}(:\d\d)? ?(AM|PM)\b/i.exec(rules)?.[0] ?? "9 AM").toUpperCase();
const joined = (xs: string[]) => xs.join(", ").replace(/, ([^,]*)$/, " and $1");

/** `row` is the answer, price or person being edited, or -1. */
export function rehearse(c: AssistantConfig, scene: Scene, section: Section, row: number, business: string): Rehearsal {
  const said: [Line, string][] = [[["r", c.greeting || `${business}, this is ${c.name || "your receptionist"}. How can I help?`], "greeting voice"]];
  let after: Rehearsal["after"];
  const say = (who: "r" | "k", words: string, tag = "") => { said.push([[who, words], tag]); };
  if (scene === "visit") {
    const extra = c.leads.ask.filter((a) => !/^reason/i.test(a)).map(lower), t = timeIn(c.booking.rules), about = c.services[0]?.name;
    say("k", about ? `Hi, I’m calling about ${lower(about)}.` : "Hi, I’d like someone to look at a job for me.");
    say("r", TONES.find((x) => x[1] === c.personality)?.[2] ?? TONES[0][2], "voice");
    say("k", "Tomorrow, if you can.");
    if (c.leads.on && extra.length) { say("r", `Before I pass this on, can I get your ${joined(extra)}?`, "ask"); say("k", "Sure, here you go."); }
    say("r", c.booking.on ? `I can ask for ${t} tomorrow. The business will confirm it. Does that work?` : "I’ll pass this on, and someone will get back to you.", "booking");
    say("k", c.booking.on ? "Yes please." : "Thank you.");
    if (c.followUp.on) say("r", "Thanks for calling. I’ll send you a text now.", "follow");
    after = [{ name: "Summary", words: about ? `Called about ${lower(about)}. Wants someone tomorrow.` : "Wants someone to look at a job tomorrow." },
      c.booking.on ? { name: "Appointment request", words: `${t} tomorrow, waiting for you to confirm` } : { name: "Message for you", words: "Would like an answer about tomorrow" },
      c.followUp.on ? { name: "Text to the caller", words: c.followUp.body, bubble: true } : { name: "Text to the caller", words: "None. It is switched off." }];
  } else if (scene === "ask") {
    const f = c.faqs[row >= 0 && section === "faqs" ? row : 0];
    say("k", f?.q || "Are you open on weekends?");
    say("r", f?.a ? dot(f.a) : "I don’t have that written down. Can I take a message?", "faqs about"); say("k", f?.a ? "Great, thank you." : "Sure, please do.");
    after = [{ name: "Summary", words: f?.a ? "Asked a question and got the answer." : "Asked something that is not written down yet." }];
  } else if (scene === "price") {
    const s = c.services[row >= 0 && section === "services" ? row : 0];
    say("k", s?.name ? `Can you tell me about ${lower(s.name)}?` : "How much do you charge?");
    say("r", s?.detail ? dot(`${s.name}: ${lower(s.detail)}`) : "I don’t have that written down. I can have someone call you.", "services"); say("k", "OK, good to know.");
    after = [{ name: "Summary", words: "Asked about a service." }];
  } else {
    const t = c.transfers[row >= 0 && section === "transfers" ? row : 0], who = t?.name.split(" ")[0];
    say("k", `Can I talk to ${who || "the owner"}?`);
    say("r", who ? `One moment, I’ll try ${who} now.` : "I can’t put you through, but I can take a message.", "transfers");
    after = [who ? { name: "The call goes to", words: `${t.name}, ${t.to || "no number yet"}` } : { name: "Message for you", words: "Wants to speak to the owner" }];
  }
  return { lines: said.map((x) => x[0]), at: Math.max(0, said.findIndex((x) => x[1].split(" ").includes(section))), after };
}
