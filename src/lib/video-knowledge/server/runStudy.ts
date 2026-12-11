import "server-only";
import { aiConfigured } from "@/lib/ai/provider";
import { emptyPost } from "@/lib/social-import/resolve";
import { understandPost } from "@/lib/social-import/understand";
import { addLesson, addStudyMeta } from "../knowledge";
import { capabilityLessons, cleanStudy, exampleLesson, STUDY_SYSTEM, studyMeta, studyTask } from "../study";
import type { Study } from "../types";
import { mutateKnowledge, saveStudy } from "./store";
import { saveOriginal } from "./recreation";

// ---------------------------------------------------------------------------
// Run a Study: watch one reference with its audio, keep the Study, and file
// its lessons in the knowledge base. Honest about what it saw — when the model
// could not watch the video, the Study says so and nothing it guessed is
// promoted beyond a hypothesis.
// ---------------------------------------------------------------------------

/** Gemini on OpenRouter takes inline video up to this size (base64 inflates it by a third). */
export const MAX_STUDY_BYTES = 20 * 1024 * 1024;

export class StudyError extends Error {
  constructor(
    message: string,
    readonly status = 400,
  ) {
    super(message);
  }
}

export interface StudyInput {
  uid: string;
  bytes: Buffer;
  contentType: string;
  /** The link it came from, or the uploaded file's name. */
  source: string;
  note?: string;
  wantTypes?: string[];
  blueprintId?: string;
}

export interface StudyOutcome {
  study: Study;
  added: number;
  strengthened: number;
}

export async function runStudy(input: StudyInput): Promise<StudyOutcome> {
  if (!aiConfigured()) throw new StudyError("No AI key is configured, so nothing can watch the video. Add OPENROUTER_API_KEY.", 503);
  if (!input.bytes.length) throw new StudyError("The video was empty.");
  if (input.bytes.length > MAX_STUDY_BYTES) {
    throw new StudyError(`That video is ${(input.bytes.length / 1048576).toFixed(0)} MB; the Study watches up to 20 MB. Trim it to the part that matters.`, 413);
  }
  const mime = input.contentType.startsWith("video/") ? input.contentType : "video/mp4";
  const isLink = /^https?:\/\//i.test(input.source);
  const post = emptyPost(isLink ? input.source : "", "upload");
  post.title = isLink ? "" : input.source;

  const got = await understandPost({
    post,
    system: STUDY_SYSTEM,
    task: studyTask({ source: input.source, note: input.note, wantTypes: input.wantTypes }),
    uploadDataUrl: `data:${mime};base64,${input.bytes.toString("base64")}`,
  });
  const at = new Date().toISOString();
  const cleaned = cleanStudy(got.data, {
    id: `st_${crypto.randomUUID().slice(0, 12)}`,
    source: input.source,
    watchedVideo: got.watchedVideo,
    model: got.model,
    createdAt: at,
    blueprintId: input.blueprintId,
    notice: got.watchedVideo ? undefined : post.trail.join(" ") || "The model could not watch the video itself, so this Study was written without seeing it.",
  });
  if (!cleaned) throw new StudyError("The model's answer held no usable study. Try again, or a shorter clip.", 502);
  if (!(await saveStudy(input.uid, cleaned))) throw new StudyError("Could not save the study.", 500);
  // Keep the original so a recreation can play it beside each attempt.
  const study = await saveOriginal(input.uid, cleaned, input.bytes, mime).catch(() => cleaned);

  // What it never saw is not knowledge: a Study written blind files no lessons.
  const lessons = study.watchedVideo ? [exampleLesson(study), ...study.lessons, ...capabilityLessons(study)] : [];
  const { value } = await mutateKnowledge(input.uid, (doc) => {
    let added = 0;
    let strengthened = 0;
    for (const l of lessons) {
      const r = addLesson(doc, l, { source: "study", ref: study.id, note: `From "${study.title}"` }, "reverse-engineer", at);
      if (r.created) added++;
      else strengthened++;
    }
    addStudyMeta(doc, studyMeta(study));
    return { added, strengthened };
  });
  return { study, ...value };
}
