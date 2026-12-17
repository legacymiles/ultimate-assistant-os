import { describe, expect, it } from "vitest";
import { draftToRow, planImport, postToRow, rowToDraft, rowToPost } from "./rows";
import type { Board, Draft, Persona, Post } from "./types";

const post = (o: Partial<Post> = {}): Post => ({
  id: "post_1",
  platform: "tiktok",
  url: "https://www.tiktok.com/@x/video/1",
  caption: "caption",
  addedAt: "2026-12-01T10:00:00.000Z",
  source: "sync",
  stats: { views: 1200, likes: 90, comments: 12, shares: 3 },
  watched: false,
  ...o,
});

const draft = (o: Partial<Draft> = {}): Draft => ({
  id: "draft_1",
  title: "A title",
  hook: "A hook",
  caption: "A caption",
  hashtags: ["#one", "#two"],
  outline: ["beat one", "beat two"],
  notes: "",
  stage: "ready",
  accountIds: ["acc_1"],
  scheduledAt: "2026-12-20T18:30:00.000Z",
  media: { key: "u/clip.mp4", name: "clip.mp4", size: 1024, type: "video/mp4" },
  results: [],
  createdAt: "2026-12-01T10:00:00.000Z",
  updatedAt: "2026-12-02T10:00:00.000Z",
  ...o,
});

const persona = (o: Partial<Persona> = {}): Persona =>
  ({
    id: "p1",
    name: "Barry",
    nickname: "Trolling agent",
    username: "barry",
    avatar: null,
    aboutMe: "# Barry",
    aboutMeVersion: 1,
    aboutMeHistory: [],
    lessonLog: [],
    learn: { wComments: 0.5, wShares: 0.35, wLikes: 0.15, minAgeHours: 48, reachFloor: 300, exploreFloor: 1 },
    overview: "",
    niche: "",
    contentTypes: [],
    audience: "",
    tone: "",
    goals: "",
    avoid: "",
    hue: 200,
    accounts: [],
    posts: [],
    brain: null,
    ideaDays: [],
    chat: [],
    drafts: [],
    createdAt: "2026-11-01T00:00:00.000Z",
    updatedAt: "2026-11-01T00:00:00.000Z",
    ...o,
  }) as Persona;

describe("posts as rows", () => {
  it("round trips a fully filled post unchanged", () => {
    const full = post({
      externalId: "ext_9",
      thumbnail: "data:image/png;base64,abc",
      postedAt: "2026-12-01T09:00:00.000Z",
      history: [
        { at: "2026-12-01T12:00:00.000Z", views: 100 },
        { at: "2026-12-02T12:00:00.000Z", views: 1200 },
      ],
      draftId: "draft_1",
      title: "T",
      format: "talking head",
      topic: "money",
      hook: "H",
      summary: "S",
      watched: true,
      analyzedAt: "2026-12-02T13:00:00.000Z",
      fromIdeaId: "idea_4",
      leverKeys: ["format:talking-head", "hookType:question"],
      basedOnLessonVersion: 7,
      aboutMeVersion: 3,
    });
    expect(rowToPost(postToRow("u1", "p1", full))).toEqual(full);
  });

  it("keeps the stat history, which is the curve every video is judged against", () => {
    const withHistory = post({ history: [{ at: "2026-12-01T12:00:00.000Z", views: 100, likes: 2 }] });
    expect(rowToPost(postToRow("u1", "p1", withHistory)).history).toEqual(withHistory.history);
  });

  it("turns an unusable date into null rather than carrying it into Postgres", () => {
    const row = postToRow("u1", "p1", post({ postedAt: "", analyzedAt: "not a date" }));
    expect(row.posted_at).toBeNull();
    expect(row.analyzed_at).toBeNull();
  });

  it("gives a post with no addedAt a real one, so newest-first still means something", () => {
    const row = postToRow("u1", "p1", post({ addedAt: "" }));
    expect(Number.isFinite(Date.parse(row.added_at!))).toBe(true);
  });

  it("files an unknown source as manual instead of writing a value the column rejects", () => {
    expect(postToRow("u1", "p1", post({ source: "wat" as Post["source"] })).source).toBe("manual");
  });

  it("leaves an empty external id null, so several link posts can coexist", () => {
    expect(postToRow("u1", "p1", post({ externalId: "" })).external_id).toBeNull();
  });
});

describe("drafts as rows", () => {
  it("round trips a draft unchanged", () => {
    expect(rowToDraft(draftToRow("u1", "p1", draft()))).toEqual(draft());
  });

  it("keeps the Video Studio fields the shared board controller promises survive every save", () => {
    const d = draft({ videoId: "vid_1", hubIdeaId: "hub_2", recipe: { workflow: "music-video", style: "noir", skills: ["h3-prompt"] } });
    const back = rowToDraft(draftToRow("u1", "p1", d));
    expect(back.videoId).toBe("vid_1");
    expect(back.hubIdeaId).toBe("hub_2");
    expect(back.recipe).toEqual(d.recipe);
  });

  it("never imports a draft as approved — the gate starts closed", () => {
    expect(draftToRow("u1", "p1", draft({ stage: "scheduled" })).approved_at).toBeNull();
  });

  it("files an unknown stage as idea rather than writing a value the column rejects", () => {
    expect(draftToRow("u1", "p1", draft({ stage: "nope" as Draft["stage"] })).stage).toBe("idea");
  });
});

describe("planImport", () => {
  const board = (personas: Persona[]): Board => ({ version: 1, personas, nicknameOrder: [] });

  it("plans every post and draft, tagged with the persona it came from", () => {
    const plan = planImport("u1", board([persona({ posts: [post()], drafts: [draft()] })]));
    expect(plan.posts).toHaveLength(1);
    expect(plan.drafts).toHaveLength(1);
    expect(plan.posts[0].persona_id).toBe("p1");
    expect(plan.posts[0].user_id).toBe("u1");
    expect(plan.personas).toBe(1);
  });

  it("is idempotent: the same board plans the same rows, with the same ids", () => {
    const b = board([persona({ posts: [post()], drafts: [draft()] })]);
    expect(planImport("u1", b)).toEqual(planImport("u1", b));
  });

  it("drops a post an older blob filed under two personas, rather than letting the batch be rejected", () => {
    const plan = planImport(
      "u1",
      board([persona({ id: "p1", posts: [post()] }), persona({ id: "p2", posts: [post()] })]),
    );
    expect(plan.posts).toHaveLength(1);
    expect(plan.posts[0].persona_id).toBe("p1");
  });

  it("copes with a persona saved before posts or drafts existed", () => {
    const old = { id: "p9", name: "Old" } as Persona;
    expect(() => planImport("u1", board([old]))).not.toThrow();
    expect(planImport("u1", board([old])).posts).toHaveLength(0);
  });

  it("ignores a board with no personas", () => {
    expect(planImport("u1", board([])).posts).toHaveLength(0);
  });
});
