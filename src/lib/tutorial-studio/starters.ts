// ---------------------------------------------------------------------------
// Tutorials that ship with the code.
//
// There is one, for iPhone Notes, and it exists for two reasons.
//
// It is the proof the engine works end to end: every target below is a
// `data-tutorial` hook written into that app in the same commit, so the tour
// has no dead step on a phone or on a laptop, and the health check can be run
// against it the day it ships.
//
// And it is the worked example. The owner reads this app's tutorials far more
// often than he writes one from scratch, and a starter he can open, read and
// change teaches the shape of a good step better than an empty editor does.
//
// A starter arrives as a DRAFT like everything else. Approving it is still his.
// ---------------------------------------------------------------------------

import type { NewTutorial } from "./engine";
import type { TutorialStep } from "./types";

const step = (id: string, title: string, body: string, extra: Partial<TutorialStep> = {}): TutorialStep => ({
  id,
  title,
  body,
  targets: [],
  side: "bottom",
  device: "any",
  ...extra,
});

const IPHONE_NOTES: NewTutorial = {
  slug: "iphone-notes",
  title: "Your first note, start to finish",
  summary: "What this screen is, where the iPhone Shortcut is set up, and how a note becomes something that actually happens.",
  source: "hand",
  keywords: ["iphone", "notes", "shortcut", "approve", "setup", "confidence"],
  note: "This one ships with the app. Every step points at a data-tutorial hook written into iPhone Notes itself, so it has no dead step. Read it, change the words to suit you, then approve it.",
  steps: [
    step(
      "s1",
      "This is where your notes land",
      "You write a note on your iPhone. A Shortcut sends it here, and Jarvis reads it into something it could do — a to-do, a shopping list, a date in your calendar. Nothing happens on its own.",
      { path: "/apps/iphone-notes" },
    ),
    step("s2", "What is waiting for you", "The big number is how many of Jarvis's suggestions are waiting for a yes or a no from you. It is the only number on this screen that matters day to day.", {
      targets: ['[data-tutorial="summary"]'],
      side: "bottom",
    }),
    step(
      "s3",
      "Where the iPhone side is set up",
      "Press iPhone setup and you get the numbered walk-through for the Shortcut, with the link your phone needs. You only ever have to do that once.",
      { targets: ['[data-tutorial="setup"]'], side: "bottom", missingNote: "The iPhone setup button is usually at the top right of the summary panel." },
    ),
    step("s4", "Checking for new notes by hand", "The Shortcut usually sends notes by itself on a timer. This button asks for them now, for when you have just written one and do not want to wait.", {
      targets: ['[data-tutorial="refresh"]'],
      side: "bottom",
    }),
    step(
      "s5",
      "How sure Jarvis is",
      "Every suggestion carries a score. Drag this rail to hide the unsure ones and see only what Jarvis is confident about. The score teaches itself from what you actually approve, so it gets better at guessing the way you think.",
      { targets: ['[data-tutorial="rail"]'], side: "top" },
    ),
    step("s6", "Waiting, Decided, All", "Waiting is your inbox. Decided is what you have already answered — worth a look when you want to see what Jarvis did with a yes.", {
      targets: ['[data-tutorial="tabs"]'],
      side: "bottom",
    }),
    step("s7", "Finding an old note", "Search looks inside the notes themselves, not just their titles, so a word you remember writing is enough to find one.", {
      targets: ['[data-tutorial="search"]'],
      side: "bottom",
    }),
    step(
      "s8",
      "Try it without your phone",
      "You do not need the Shortcut working to see how this feels. Paste a note in here — try “eggs, relish, tuna” — and watch what Jarvis suggests.",
      { targets: ['[data-tutorial="paste"]'], side: "top" },
    ),
    step(
      "s9",
      "On your phone, approving is one tap",
      "When you approve a reply or a to-do here on the phone, it runs straight away. For anything the phone itself has to send, approving opens the Shortcut and your phone does the sending — Apple does not let a website send a text.",
      { device: "phone" },
    ),
    step(
      "s10",
      "On a computer, your phone finishes the job",
      "Approve something at your desk and it is recorded here at once. Anything that needs the phone — a text going out — waits in the outbox, and your iPhone picks it up and sends it the next time the Shortcut runs.",
      { device: "laptop" },
    ),
    step("s11", "That is it", "Nothing in here ever runs without your yes, and your note on the iPhone is never changed, moved or deleted. Start this tutorial again whenever you like.", {}),
  ],
};

export const STARTERS: NewTutorial[] = [IPHONE_NOTES];

export const starterFor = (slug: string): NewTutorial | undefined => STARTERS.find((s) => s.slug === slug);

export const hasStarter = (slug: string): boolean => STARTERS.some((s) => s.slug === slug);
