// ---------------------------------------------------------------------------
// Coverage — reading the record and deciding what is still worth asking.
//
// Pure, so it is tested and so the same answer is reached on the server (for
// the interviewer's prompt) and in the browser (for the progress rail). It
// takes NAMES ONLY — field labels, folder names, profile names — never values.
// That is the same stance `capture/detect` takes and for the same reason: the
// decision "have I asked about vehicles yet" does not need to know the plate.
//
// The one judgement call in here: an area counts as covered on a single
// matching field. That is generous on purpose. Asking twice about something
// already on file is the behaviour that teaches somebody to close the popup
// unread, and the cost of missing one is a question they can answer later.
// ---------------------------------------------------------------------------

import { TOPICS, TOPIC_BY_ID, type Topic } from "./topics";
import type { InterviewState, TopicProgress, TopicState } from "./types";

/**
 * Everything coverage is allowed to see: the labels the record holds.
 *
 * `fieldLabels` are flattened across the whole Profile tree, `folderNames`
 * are the Folders board, and `profileNames` are the people and businesses on
 * the Profiles board — a son on the board is what makes `family` covered even
 * when no field in the owner's own tree mentions one.
 */
export interface RecordNames {
  fieldLabels: string[];
  folderNames: string[];
  profileNames: { displayName: string; kind: "person" | "business" }[];
  /** Paths in the Profile tree, e.g. "Me › Vehicles › The van". */
  paths: string[];
}

export function emptyRecordNames(): RecordNames {
  return { fieldLabels: [], folderNames: [], profileNames: [], paths: [] };
}

/** Every name coverage may match against, lowercased once. */
function haystack(names: RecordNames): string[] {
  return [
    ...names.fieldLabels,
    ...names.folderNames,
    ...names.paths,
    ...names.profileNames.map((p) => p.displayName),
  ].map((s) => s.toLowerCase());
}

/** How many of a topic's probes the record can show something for. */
export function factsFor(topic: Topic, names: RecordNames): number {
  const hay = haystack(names);
  let hits = 0;
  for (const probe of topic.probes) {
    const needle = probe.toLowerCase();
    if (hay.some((h) => h.includes(needle))) hits += 1;
  }
  // A business profile on the board is itself the answer to "businesses",
  // whatever the field labels say. Same for a person and `family`.
  if (topic.id === "business" && names.profileNames.some((p) => p.kind === "business")) hits += 1;
  if (topic.id === "family" && names.profileNames.some((p) => p.kind === "person")) hits += 1;
  return hits;
}

/**
 * The state of every area, merging what the record shows with what the
 * conversation already settled.
 *
 * The conversation wins for anything it SETTLED — skipped, n/a, or answered —
 * and the record can only upgrade an area, never demote one. Two reasons:
 *
 *   A person who said "I don't drive" must not be asked again the moment an
 *   unrelated field called "insurance" turns up on their house.
 *
 *   An area they DID answer, whose facts they then declined to save (or whose
 *   fact landed under a label these probes do not match), would otherwise
 *   fall back to "untouched" and be asked again every single session. That is
 *   the bug that makes somebody stop opening the popup.
 */
const SETTLED: TopicState[] = ["skipped", "na", "answered"];

export function coverage(state: InterviewState, names: RecordNames): TopicProgress[] {
  return TOPICS.map((topic) => {
    const prior = state.topics[topic.id];
    const facts = factsFor(topic, names);

    let next: TopicState;
    if (prior && SETTLED.includes(prior.state)) next = prior.state;
    else if (facts > 0) next = "answered";
    else if (prior?.state === "asked") next = "asked";
    else next = "untouched";

    return { id: topic.id, state: next, facts, at: prior?.at };
  });
}

/** Areas with nothing in them that nobody has waved off. */
export function openTopics(state: InterviewState, names: RecordNames): Topic[] {
  return coverage(state, names)
    .filter((p) => p.state === "untouched" || p.state === "asked")
    .map((p) => TOPIC_BY_ID[p.id])
    .filter(Boolean);
}

/**
 * The area to ask about next, or null when there is nothing left.
 *
 * Table order is the priority: `name` before anything, `preferences` last.
 * An area already asked about once goes to the back of the queue rather than
 * being re-asked immediately, so a non-answer moves the conversation on
 * instead of stalling it.
 */
export function nextTopic(state: InterviewState, names: RecordNames): Topic | null {
  const open = openTopics(state, names);
  if (!open.length) return null;
  const fresh = open.filter((t) => state.topics[t.id]?.state !== "asked");
  return (fresh[0] ?? open[0]) ?? null;
}

/** 0–1, for the progress ring. Skipped and n/a count as settled, not missing. */
export function progress(state: InterviewState, names: RecordNames): number {
  const all = coverage(state, names);
  if (!all.length) return 1;
  const settled = all.filter((p) => p.state !== "untouched" && p.state !== "asked").length;
  return settled / all.length;
}

/** A one-line summary for the popup's header. */
export function progressLine(state: InterviewState, names: RecordNames): string {
  const all = coverage(state, names);
  const settled = all.filter((p) => p.state !== "untouched" && p.state !== "asked").length;
  return `${settled} of ${all.length} areas covered`;
}

/** Record a question having been asked, so the same one is not repeated. */
export function markAsked(state: InterviewState, topicId: string, at: string): InterviewState {
  const prior = state.topics[topicId];
  // An area already answered or waved off is not demoted by being mentioned.
  if (prior && prior.state !== "untouched") return { ...state, pending: topicId };
  return {
    ...state,
    pending: topicId,
    topics: { ...state.topics, [topicId]: { id: topicId, state: "asked", facts: prior?.facts ?? 0, at } },
  };
}

/** Record the owner settling an area themselves ("skip", "I don't drive"). */
export function markSettled(state: InterviewState, topicId: string, how: "skipped" | "na" | "answered", at: string): InterviewState {
  const prior = state.topics[topicId];
  return {
    ...state,
    pending: state.pending === topicId ? undefined : state.pending,
    topics: { ...state.topics, [topicId]: { id: topicId, state: how, facts: prior?.facts ?? 0, at } },
  };
}
