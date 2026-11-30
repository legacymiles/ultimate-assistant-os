import { describe, expect, it } from "vitest";
import { newPersona } from "@/lib/social-personas/logic";
import { newDraft } from "@/lib/social-personas/studio";
import { seedPersona } from "@/lib/social-personas/seed";
import type { Account, Board, Draft, Persona, Post } from "@/lib/social-personas/types";
import { slashQueryAt, slashTokensIn } from "@/lib/studio/effects";
import { hubAnalytics, insightLines, realPosts } from "./analytics";
import { ITEMS, allItems, itemById, resolveSlash, searchItems } from "./catalog";
import { afterRun, cleanChannelPatch, cleanIdeas, decide, defaultChannel, dueChannels, isRepeat, pruneIdeas, untilText } from "./ideas";
import { contentTypeOf, filterLibrary, NO_FILTER, recordFromGallery, videoViews } from "./library";
import { atDay, checkSchedule, draftFromHubIdea, duplicatesOf, monthGrid, planStatusOf, PLAN_STATUSES, stageFor, suggestSchedule } from "./plan";
import { applyReg, approvedItems, canApprove, clashes, cleanRecipe, compatOf, recommend, statusOf } from "./registry";
import { answerHub, HUB_DO_NAMES, HUB_TOOLS, summariseHub, type HubWorld } from "./tools";
import { EMPTY_REGISTRY, type ChannelConfig, type HubIdea, type RegistryDoc, type RegTest, type VideoRecord } from "./types";

const NOW = Date.parse("2026-11-30T15:00:00Z");
const iso = (h: number) => new Date(NOW + h * 3_600_000).toISOString();

const checks = (at: string, ok = true): RegTest => ({ id: `c${at}`, at, kind: "checks", ok, detail: "" });
const render = (at: string, ok = true): RegTest => ({ id: `r${at}`, at, kind: "render", ok, detail: "", ...(ok ? { videoId: "v1" } : {}) });

const account = (id: string, over: Partial<Account> = {}): Account => ({ id, platform: "tiktok", handle: id, url: "", ...over });
const persona = (id: string, over: Partial<Persona> = {}): Persona => ({ ...newPersona({ name: id, niche: "sitcoms" }), id, accounts: [account(`${id}-a`)], ...over });
const board = (...personas: Persona[]): Board => ({ version: 1, personas });
const profile = { name: "Rooftop", niche: "POV parkour", audience: "", tone: "", aboutMe: "", avoid: "", contentTypes: [], insights: [] };
const channel = (over: Partial<ChannelConfig> = {}): ChannelConfig => ({ ...defaultChannel("c1", profile, NOW), ...over });
const idea = (over: Partial<HubIdea> = {}): HubIdea => ({ id: "i1", channelId: "c1", title: "Crane to crane", hook: "", story: "He jumps between two cranes before the storm hits.", beats: [], caption: "", hashtags: [], why: "", recipe: { skills: [] }, status: "new", by: "timer", createdAt: iso(-2), ...over });

describe("the three systems", () => {
  it("puts every video workflow, style, move and effect in exactly one system, with unique ids", () => {
    expect(new Set(ITEMS.map((i) => i.id)).size).toBe(ITEMS.length);
    for (const s of ["workflow", "style", "skill"] as const) expect(ITEMS.filter((i) => i.system === s).length).toBeGreaterThan(20);
  });
  it("finds what the owner calls things", () => {
    const first = (q: string, s: string) => searchItems(ITEMS.filter((i) => i.system === s), q)[0]?.name;
    expect(first("short drama", "workflow")).toBe("Short story drama");
    expect(first("virtual try-on", "workflow")).toBeTruthy();
    expect(first("claymation", "style")).toBe("Claymation");
    expect(first("stick figure", "style")).toBe("Stick figure");
    expect(first("realistic", "style")).toBe("Realistic");
    expect(first("3d", "style")).toBe("CGI family film");
    expect(first("bullet time", "skill")).toMatch(/bullet/i);
    expect(first("fpv drone", "skill")).toBeTruthy();
    expect(first("car grip", "skill")).toBe("Car grip POV");
    expect(first("crisis evasion", "skill")).toMatch(/crisis/i);
  });
  it("lists a move that is also a workflow once", () => {
    expect(ITEMS.filter((i) => /^(wf|mv):bullet-time$/.test(i.id))).toHaveLength(1);
  });
  it("reads /tokens without mistaking a date or a path for one", () => {
    expect(slashTokensIn("run /embers then /match-cut, not 9/16 or a/b")).toEqual(["embers", "match-cut"]);
    expect(resolveSlash(["embers", "not-a-thing"]).map((e) => e.id)).toEqual(["fx:embers"]);
    expect(slashQueryAt("she runs /bul", 13)).toEqual({ start: 9, query: "bul" });
    expect(slashQueryAt("9:16 and/or", 11)).toBeNull();
  });
});

describe("registry", () => {
  const id = "wf:short-drama";
  const doc = (tests: RegTest[], over = {}): RegistryDoc => ({ entries: { [id]: { id, tests, ...over } }, imported: [] });

  it("is experimental until something is proven, and a word can't make it verified", () => {
    expect(statusOf(undefined)).toBe("experimental");
    expect(statusOf(doc([checks(iso(-3))]).entries[id], NOW)).toBe("testing");
    expect(statusOf(doc([render(iso(-3))]).entries[id], NOW)).toBe("testing");
    expect(statusOf(doc([checks(iso(-3)), render(iso(-2))]).entries[id], NOW)).toBe("verified");
    expect(statusOf({ id, tests: [checks(iso(-3)), { ...render(iso(-2)), videoId: undefined }] }, NOW)).toBe("testing");
  });
  it("only offers approved entries, and approval needs proof first", () => {
    expect(() => applyReg(doc([checks(iso(-3))]), { type: "approve", id, at: iso(0) }, NOW)).toThrow(/test render/);
    const ok = applyReg(doc([checks(iso(-3)), render(iso(-2))]), { type: "approve", id, at: iso(-1) }, NOW);
    expect(statusOf(ok.entries[id], NOW)).toBe("approved");
    expect(approvedItems(ok, "workflow", NOW).map((i) => i.id)).toEqual([id]);
    expect(approvedItems(doc([checks(iso(-3)), render(iso(-2))]), "workflow", NOW)).toEqual([]);
  });
  it("an approval dated before its proof doesn't stand, and a later failure takes it away", () => {
    expect(statusOf({ id, approvedAt: iso(-5), tests: [checks(iso(-3)), render(iso(-2))] }, NOW)).toBe("verified");
    expect(statusOf({ id, approvedAt: iso(-1), tests: [render(iso(-0.5), false), checks(iso(-3)), render(iso(-2))] }, NOW)).toBe("testing");
  });
  it("disabling beats everything and re-enabling returns to what the evidence says", () => {
    const off = applyReg(doc([checks(iso(-3)), render(iso(-2))], { approvedAt: iso(-1) }), { type: "disable", id, on: true }, NOW);
    expect(statusOf(off.entries[id], NOW)).toBe("disabled");
    expect(canApprove(off.entries[id], NOW).ok).toBe(false);
    expect(statusOf(applyReg(off, { type: "disable", id, on: false }, NOW).entries[id], NOW)).toBe("approved");
  });
  it("forgets a test whose tab was closed", () => {
    expect(statusOf({ id, tests: [], testingSince: iso(-1) }, NOW)).toBe("testing");
    expect(statusOf({ id, tests: [], testingSince: iso(-9) }, NOW)).toBe("experimental");
  });
  it("imports become real, searchable, removable entries; a twin name is refused", () => {
    const item = { id: "im:mirror-run", system: "skill" as const, name: "Mirror run", note: "", prompt: "The runner is seen only in shop windows as they pass.", from: "You", addedAt: iso(0) };
    const d = applyReg(EMPTY_REGISTRY, { type: "import", item }, NOW);
    expect(itemById("im:mirror-run", d.imported)?.token).toBe("/mirror-run");
    expect(statusOf(d.entries["im:mirror-run"])).toBe("experimental");
    expect(() => applyReg(d, { type: "import", item: { ...item, id: "im:x" } }, NOW)).toThrow(/already/);
    expect(() => applyReg(d, { type: "forget", id }, NOW)).toThrow(/Disable/);
    expect(allItems(applyReg(d, { type: "forget", id: item.id }, NOW).imported)).toHaveLength(ITEMS.length);
  });
  it("knows what can't be combined, and recommends only approved and compatible", () => {
    expect(clashes({ workflow: "wf:film-3d", style: "st:style-claymation", skills: ["fx:embers"] }).filter((c) => c.level === "block")).toHaveLength(2);
    expect(clashes({ workflow: "wf:short-drama", style: "st:style-claymation", skills: ["fx:embers", "mv:crane-up"] })).toEqual([]);
    expect(clashes({ skills: ["fx:match-cut"] })[0].text).toMatch(/two shots/);
    expect(compatOf(itemById("wf:film-3d")!).avoid.length).toBeGreaterThan(20);
    const d: RegistryDoc = { entries: Object.fromEntries(["fx:rain-storm", "mv:crane-up"].map((x) => [x, { id: x, approvedAt: iso(-1), tests: [checks(iso(-3)), render(iso(-2))] }])), imported: [] };
    expect(recommend({ workflow: "wf:short-drama", skills: [] }, d, 4, NOW).map((i) => i.id)).toEqual(["fx:rain-storm", "mv:crane-up"]);
    expect(recommend({ workflow: "wf:film-3d", skills: [] }, d, 4, NOW)).toEqual([]);
  });
  it("cleans a recipe a model wrote", () => {
    expect(cleanRecipe({ workflow: "wf:made-up", style: "st:style-claymation", skills: ["fx:embers", "wf:short-drama", "fx:embers"] })).toEqual({ style: "st:style-claymation", skills: ["fx:embers"] });
  });
});

describe("idea timers", () => {
  it("runs only channels that are on, due, unlocked and not already full", () => {
    expect(dueChannels([channel()], [], NOW)).toHaveLength(1);
    expect(dueChannels([channel({ on: false })], [], NOW)).toHaveLength(0);
    expect(dueChannels([channel({ nextRunAt: iso(1) })], [], NOW)).toHaveLength(0);
    expect(dueChannels([channel({ lockedAt: iso(-0.01) })], [], NOW)).toHaveLength(0);
    expect(dueChannels([channel({ lockedAt: iso(-1) })], [], NOW)).toHaveLength(1);
    expect(dueChannels([channel({ maxWaiting: 1 })], [idea()], NOW)).toHaveLength(0);
  });
  it("sets the next run from its own interval, and retries a failure sooner", () => {
    expect(afterRun(channel({ everyHours: 8 }), { ok: true }, NOW).nextRunAt).toBe(iso(8));
    const bad = afterRun(channel({ everyHours: 24 }), { ok: false, error: "no AI" }, NOW);
    expect(bad.nextRunAt).toBe(iso(1));
    expect(bad.lastError).toBe("no AI");
  });
  it("refuses settings outside its limits", () => {
    expect(cleanChannelPatch({ everyHours: 1, count: 99 })).toEqual({ count: 6 });
    expect(cleanChannelPatch({ everyHours: 8, on: false })).toEqual({ everyHours: 8, on: false });
  });
  it("drops repeats, empties and recipes that don't exist", () => {
    const ctx = { channelId: "c1", by: "timer" as const, defaults: { skills: [] }, earlier: [idea({ status: "rejected" })], imported: [], makeId: () => "n", now: iso(0) };
    const out = cleanIdeas(
      {
        ideas: [
          { title: "Crane to crane again", story: "He jumps between two cranes just before the storm hits." },
          { title: "Ledge gives way", story: "A ledge breaks and he has one second to pick a direction.", recipe: { workflow: "wf:nope", style: "st:style-photoreal", skills: ["fx:helmet-cam"] } },
          { title: "x", story: "" },
        ],
      },
      ctx,
    );
    expect(out.map((i) => i.title)).toEqual(["Ledge gives way"]);
    expect(out[0].recipe).toEqual({ style: "st:style-photoreal", skills: ["fx:helmet-cam"] });
    expect(isRepeat({ title: "Dog runs for mayor", story: "A dog wins." }, [idea()])).toBe(false);
  });
  it("moves an idea only where it can go", () => {
    expect(decide([idea()], "i1", "approved", iso(0), "d1")[0]).toMatchObject({ status: "approved", draftId: "d1" });
    expect(() => decide([idea({ status: "created" })], "i1", "new", iso(0))).toThrow(/already created/);
    expect(() => decide([], "i1", "approved", iso(0))).toThrow();
    expect(decide([idea({ status: "rejected" })], "i1", "new", iso(0))[0].status).toBe("new");
  });
  it("never prunes an idea that is still waiting", () => {
    const many = Array.from({ length: 400 }, (_, i) => idea({ id: `r${i}`, status: "rejected", decidedAt: iso(-i) }));
    const kept = pruneIdeas([idea(), idea({ id: "s", status: "saved" }), ...many]);
    expect(kept.filter((i) => i.status !== "rejected")).toHaveLength(2);
    expect(kept.length).toBeLessThan(200);
  });
  it("says when in words", () => {
    expect(untilText(iso(0.87), NOW)).toBe("in 52 m");
    expect(untilText(iso(-1), NOW)).toBe("due now");
  });
});

describe("planner", () => {
  it("maps the six statuses onto the drafts Personas Studio already has", () => {
    expect(PLAN_STATUSES.map((s) => s.label)).toEqual(["Idea", "Planned", "In Production", "Ready", "Scheduled", "Published"]);
    for (const s of PLAN_STATUSES) expect(planStatusOf({ stage: stageFor(s.id) })).toBe(s.id);
    expect(planStatusOf({ stage: "edit" })).toBe("production");
  });
  const d = (id: string, over: Partial<Draft> = {}): Draft => ({ ...newDraft({ title: id }), id, accountIds: ["p1-a"], ...over });

  it("refuses to schedule the same video to the same channel twice", () => {
    const a = d("a", { videoId: "v1", scheduledAt: iso(20), stage: "scheduled" });
    const b = d("b", { videoId: "v1" });
    const bd = board(persona("p1", { drafts: [a, b] }));
    expect(checkSchedule(bd, "p1", b, iso(30), NOW)).toMatchObject({ ok: false, error: expect.stringContaining("already scheduled") });
    const posted = board(persona("p1", { drafts: [{ ...a, stage: "posted" }, b] }));
    expect(checkSchedule(posted, "p1", b, iso(30), NOW)).toMatchObject({ ok: false, error: expect.stringContaining("already published") });
  });
  it("catches the same uploaded file under two names", () => {
    const media = { key: "u/x.mp4", name: "x", size: 1, type: "video/mp4" };
    const bd = board(persona("p1", { drafts: [d("a", { media, scheduledAt: iso(5) }), d("b", { media })] }));
    expect(duplicatesOf(bd, "p1", bd.personas[0].drafts[1])[0].level).toBe("block");
  });
  it("only warns when it's another channel, or just the same title", () => {
    const bd = board(persona("p1", { drafts: [d("a", { videoId: "v1", scheduledAt: iso(5) })] }), persona("p2", { drafts: [d("b", { videoId: "v1", accountIds: ["p2-a"] })] }));
    const r = checkSchedule(bd, "p2", bd.personas[1].drafts[0], iso(9), NOW);
    expect(r).toMatchObject({ ok: true });
    expect(r.ok && r.warnings.length).toBe(1);
    const twin = board(persona("p1", { drafts: [d("Storm!", { scheduledAt: iso(5) }), d("storm")] }));
    expect(duplicatesOf(twin, "p1", twin.personas[0].drafts[1])[0].level).toBe("warn");
  });
  it("won't schedule into the past, or anything already out", () => {
    const bd = board(persona("p1", { drafts: [d("a")] }));
    expect(checkSchedule(bd, "p1", bd.personas[0].drafts[0], iso(-2), NOW).ok).toBe(false);
    expect(checkSchedule(bd, "p1", d("z", { stage: "posted" }), iso(2), NOW).ok).toBe(false);
  });
  it("suggests a different slot for each video and leaves ideas alone", () => {
    const bd = board(persona("p1", { drafts: [d("a", { stage: "ready" }), d("b", { stage: "script" }), d("c", { stage: "idea" })] }));
    const s = suggestSchedule(bd, { now: new Date(NOW) });
    expect(s.map((x) => x.draftId)).toEqual(["a", "b"]);
    expect(new Set(s.map((x) => x.at)).size).toBe(2);
    expect(s[0].why).toMatch(/not enough posts/);
  });
  it("keeps the clock time when a video moves day, and draws whole weeks", () => {
    const from = new Date(2026, 11, 1, 17, 30).toISOString();
    expect(new Date(atDay("2026-12-04", from)).getHours()).toBe(17);
    expect(new Date(atDay("2026-12-04", null)).getHours()).toBe(18);
    const g = monthGrid(2026, 11);
    expect(g).toHaveLength(42);
    expect(g).toContain("2026-12-31");
  });
  it("carries an idea's recipe into its plan", () => {
    const p = persona("p1");
    const x = draftFromHubIdea(idea({ recipe: { workflow: "wf:short-drama", skills: ["fx:embers"] } }), p);
    expect(x).toMatchObject({ stage: "script", hubIdeaId: "i1", recipe: { workflow: "wf:short-drama" }, accountIds: ["p1-a"] });
  });
});

describe("library", () => {
  const gal = { id: "g1", medium: "video" as const, title: "Shot", prompt: "", workflows: ["Short story drama", "Bullet time"], spec: "", mime: "video/mp4", bytes: 9, createdAt: iso(-1) };
  it("files a render by what made it", () => {
    const r = recordFromGallery(gal, { channelId: "p1" });
    expect(r.recipe.workflow).toBe("wf:short-drama");
    expect(r.contentType).toBe("Stories");
    expect(r.channelId).toBe("p1");
    expect(contentTypeOf({ skills: [] })).toBe("Unsorted");
  });
  it("reads publishing status off the plan and hides test clips unless asked", () => {
    const v: VideoRecord = recordFromGallery(gal);
    const t: VideoRecord = { ...recordFromGallery({ ...gal, id: "t1" }), source: "test" };
    const bd = board(persona("p1", { drafts: [{ ...newDraft({ title: "x" }), videoId: "g1", stage: "posted", accountIds: ["p1-a"], results: [{ accountId: "p1-a", status: "posted", url: "https://x", at: iso(0) }] }] }));
    const views = videoViews([v, t], bd);
    expect(views[0]).toMatchObject({ state: "published", links: ["https://x"] });
    expect(filterLibrary(views, NO_FILTER).map((x) => x.video.id)).toEqual(["g1"]);
    expect(filterLibrary(views, { ...NO_FILTER, source: "test" }).map((x) => x.video.id)).toEqual(["t1"]);
    expect(filterLibrary(views, { ...NO_FILTER, accountId: "p1-a", state: "published", channelId: "p1" })).toHaveLength(1);
    expect(filterLibrary(views, { ...NO_FILTER, q: "bullet" })).toHaveLength(1);
  });
});

describe("analytics", () => {
  const post = (id: string, views: number, over: Partial<Post> = {}): Post => ({ id, platform: "tiktok", url: "", caption: id, addedAt: iso(-100), postedAt: iso(-100), stats: { views, likes: views / 10, comments: 0 }, source: "sync", ...over });
  it("leaves the shipped sample persona's invented posts out", () => {
    const barry = seedPersona(new Date(NOW));
    expect(barry.posts.length).toBeGreaterThan(5);
    expect(realPosts(barry)).toHaveLength(0);
    const a = hubAnalytics(board(barry), [], { now: NOW });
    expect(a).toMatchObject({ posts: 0, views: 0, engagement: null, followers: null });
    expect(insightLines(barry)).toEqual([]);
  });
  it("says nothing rather than zero when nothing is known", () => {
    const a = hubAnalytics(board(persona("p1")), [], { now: NOW });
    expect(a.followers).toBeNull();
    expect(a.engagement).toBeNull();
    expect(a.lastSyncAt).toBeNull();
  });
  it("credits a post to the workflow that made its video", () => {
    const p = persona("p1", { posts: [post("a", 1000, { draftId: "d1" }), post("b", 100)], drafts: [{ ...newDraft({ title: "x" }), id: "d1", recipe: { workflow: "wf:short-drama", skills: [] } }] });
    expect(hubAnalytics(board(p), [], { now: NOW }).workflows).toMatchObject([{ name: "Short story drama", posts: 1 }]);
  });
  it("learns nothing from one post", () => {
    expect(insightLines(persona("p1", { posts: [post("a", 9)] }))).toEqual([]);
    const p = persona("p1", { posts: [post("a", 900, { format: "skit" }), post("b", 800, { format: "skit" }), post("c", 100, { format: "vlog" })] });
    expect(insightLines(p).join(" ")).toMatch(/skit: median reach/);
    expect(insightLines(p).join(" ")).not.toMatch(/vlog: median/);
  });
});

describe("Jarvis", () => {
  const w: HubWorld = { board: board(persona("Rooftop")), snap: { channels: [channel({ id: "Rooftop" })], ideas: [idea({ channelId: "Rooftop" })], videos: [], registry: EMPTY_REGISTRY, ai: true, storage: false, persistence: null } };
  it("has no tool that approves, renders or posts", () => {
    for (const n of HUB_TOOLS.map((t) => t.name)) expect(n).not.toMatch(/approv|render|publish|post_now/);
    for (const n of HUB_DO_NAMES) expect(summariseHub(n, { channel: "x", idea: "y", video: "z", title: "t", decision: "approve" })).toBeTruthy();
  });
  it("answers from the records and says when it can't", () => {
    expect(answerHub({ what: "ideas", channel: "rooftop" }, w)).toContain("Crane to crane");
    expect(answerHub({ what: "channels", channel: "nobody" }, w)).toMatch(/No channel called/);
    expect(answerHub({ what: "analytics" }, w)).toMatch(/No real posts/);
    expect(answerHub({ what: "planner" }, { ...w, board: null })).toMatch(/can't be read/);
    expect(answerHub({ what: "recommend", query: "short drama" }, w)).toMatch(/Nothing else is approved/);
  });
});
