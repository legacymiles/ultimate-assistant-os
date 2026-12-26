import { describe, expect, it } from "vitest";
import {
  guessKind,
  headlineOf,
  hfIdFrom,
  joinChapters,
  kindLabel,
  parseChannelFeed,
  parseChapters,
  parseLinks,
  splitNames,
  videoUrlAt,
} from "./channel";
import {
  autoAddable,
  blendedCost,
  isConfirmedLlm,
  isoDay,
  modelFromOr,
  stateOf,
  verdictFor,
  type Decisions,
} from "./channelAdd";
import {
  buildOrIndex,
  categoryForOrModel,
  isAliasId,
  orToPerfRow,
  isTextOnly,
  matchOrModel,
  normaliseCatalogue,
  normKey,
  outputLabel,
  searchOrModels,
  type OrModel,
} from "./openrouter";
import { aaSlugCandidates, parseAaModelPage } from "./perf";
import type { FeedItem, FeedVideo } from "./channel";

// A real description from the channel, trimmed in the middle. The shape is
// what matters: intro prose with the sponsor link, the chapter block, the link
// block, hashtags, then the channel's own boilerplate and affiliate gear.
const DESCRIPTION = `HUGE AI NEWS: OpenAI Skydive, Gemini Titanium, Kling 4.5, Muse Video, extended Riemann hypothesis, Humanoit, MOSS Live. Thanks to our sponsor ChatLLM by Abacus AI. Try it today http://chatllm.abacus.ai/?token=aisearch

00:00 AI news intro
01:17 Humanoit
08:48 Gemini Titanium
09:35 Gemini Helium
10:42 Lyria 4
15:29 OpenAI Skydive
23:57 Kling 4.5
25:03 Seedance 2.6
36:47 DeepSeek-V4.1-Flash-1214
37:11 Mistral 5 Nano and Flash
44:23 Mochi 2

Humanoit https://humanoit.dev/
Gemini Titanium https://blog.google/innovation-and-ai/models-and-research/gemini-models/gemini-titanium-frontier-cyber-defense/
Gemini Helium https://blog.google/innovation-and-ai/models-and-research/gemini-models/introducing-gemini-helium/
Lyria 4 https://deepmind.google/models/lyria/
OpenAI Skydive https://openai.com/index/meet-skydive/
Kling 4.5 Preview https://kling.ai/blog/kling45preview-is-now-live-subscribers-get-early-access
Seedance 2.6 https://dreamina.capcut.com/seedance/seedance-2-6
DeepSeek-V4.1-Flash-1214 https://huggingface.co/deepseek-ai/DeepSeek-V4.1-Flash-1214
Mistral 5 Nano and Flash https://mistral.ai/news/mistral-5/
Mochi 2 https://www.genmo.ai/blog/mochi2

#ai #ainews #aitools #aivideo #agi #singularity


See my X for more AI updates: https://x.com/aisearchio

Newsletter: https://aisearch.substack.com/
Find AI tools & jobs: https://ai-search.io/
Support: https://ko-fi.com/aisearch

Here's my equipment, in case you're wondering:
Lenovo Thinkbook: https://amzn.to/4jWeKwH
GPU: Nvidia RTX 5000 Ada https://nvda.ws/3zfqGqS
Mic: Shure SM7B https://amzn.to/3DErjt1`;

const FEED_XML = `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns:yt="http://www.youtube.com/xml/schemas/2015" xmlns:media="http://search.yahoo.com/mrss/">
  <title>AI Search</title>
  <entry>
    <yt:videoId>_mWaFIeaLiU</yt:videoId>
    <title>Skydive, Gemini Helium, Kling 4.5: AI NEWS</title>
    <published>2026-12-20T15:00:00+00:00</published>
    <media:group>
      <media:title>Skydive, Gemini Helium, Kling 4.5: AI NEWS</media:title>
      <media:thumbnail url="https://i.ytimg.com/vi/_mWaFIeaLiU/hqdefault.jpg" width="480" height="360"/>
      <media:description>Short one. 00:00 intro

Gemini Helium https://blog.google/introducing-gemini-helium/</media:description>
    </media:group>
  </entry>
  <entry>
    <yt:videoId>abc123XYZ</yt:videoId>
    <media:group>
      <media:title>Deepseek did it again! &amp; more</media:title>
      <media:description>No links here.</media:description>
    </media:group>
  </entry>
</feed>`;

describe("parseChannelFeed", () => {
  it("reads each video with its full description", () => {
    const entries = parseChannelFeed(FEED_XML);
    expect(entries).toHaveLength(2);
    expect(entries[0]!.videoId).toBe("_mWaFIeaLiU");
    expect(entries[0]!.title).toBe("Skydive, Gemini Helium, Kling 4.5: AI NEWS");
    expect(entries[0]!.thumbnail).toContain("_mWaFIeaLiU");
    expect(entries[0]!.description).toContain("Gemini Helium https://");
  });

  it("unescapes entities in a title", () => {
    expect(parseChannelFeed(FEED_XML)[1]!.title).toBe("Deepseek did it again! & more");
  });

  it("falls back to the standard thumbnail when the feed has none", () => {
    expect(parseChannelFeed(FEED_XML)[1]!.thumbnail).toBe("https://i.ytimg.com/vi/abc123XYZ/hqdefault.jpg");
  });

  it("returns nothing rather than throwing on junk", () => {
    expect(parseChannelFeed("<html>not a feed</html>")).toEqual([]);
    expect(parseChannelFeed("")).toEqual([]);
  });
});

describe("parseChapters", () => {
  it("reads the timestamp block", () => {
    const chapters = parseChapters(DESCRIPTION);
    expect(chapters[0]).toEqual({ at: "00:00", seconds: 0, title: "AI news intro" });
    expect(chapters.find((c) => c.title === "Gemini Helium")?.seconds).toBe(9 * 60 + 35);
    expect(chapters.find((c) => c.title === "Mistral 5 Nano and Flash")?.at).toBe("37:11");
  });

  it("handles hour-long timestamps", () => {
    expect(parseChapters("1:02:03 Late chapter")[0]).toEqual({
      at: "1:02:03",
      seconds: 3723,
      title: "Late chapter",
    });
  });
});

describe("parseLinks", () => {
  const links = parseLinks(DESCRIPTION);
  const urls = links.map((l) => l.url);

  it("reads every model link in the link block", () => {
    expect(links.find((l) => l.name === "Gemini Helium")?.url).toBe(
      "https://blog.google/innovation-and-ai/models-and-research/gemini-models/introducing-gemini-helium/",
    );
    expect(links.map((l) => l.name)).toContain("DeepSeek-V4.1-Flash-1214");
    expect(links).toHaveLength(10);
  });

  it("leaves the sponsor link out — it is above the chapter block", () => {
    expect(urls.some((u) => u.includes("abacus.ai"))).toBe(false);
  });

  it("leaves the channel's own socials, newsletter and tip jar out", () => {
    expect(urls.some((u) => u.includes("x.com/aisearchio"))).toBe(false);
    expect(urls.some((u) => u.includes("substack"))).toBe(false);
    expect(urls.some((u) => u.includes("ko-fi"))).toBe(false);
    expect(urls.some((u) => u.includes("ai-search.io"))).toBe(false);
  });

  it("leaves the affiliate gear out", () => {
    expect(urls.some((u) => u.includes("amzn.to"))).toBe(false);
    expect(urls.some((u) => u.includes("nvda.ws"))).toBe(false);
  });

  it("still finds links when a description has no chapters at all", () => {
    const found = parseLinks("Qwen 4 https://example.com/qwen4\nMic: Shure https://amzn.to/x");
    expect(found).toEqual([{ name: "Qwen 4", url: "https://example.com/qwen4" }]);
  });

  it("skips prose that merely ends in a link", () => {
    const found = parseLinks(
      "0:00 intro\nThis week we looked at a great many things and then at last we got to it https://example.com/x",
    );
    expect(found).toEqual([]);
  });

  it("drops a duplicate address", () => {
    const found = parseLinks("0:00 a\nOne https://example.com/x\nAgain https://example.com/x");
    expect(found).toHaveLength(1);
  });

  it("trims a trailing bracket off an address", () => {
    const found = parseLinks("0:00 a\nThing (see here https://example.com/x)");
    expect(found[0]?.url).toBe("https://example.com/x");
  });
});

describe("joinChapters", () => {
  it("pairs a link with its chapter even when the wording differs", () => {
    const joined = joinChapters(parseLinks(DESCRIPTION), parseChapters(DESCRIPTION));
    // Chapter says "Kling 4.5", the link says "Kling 4.5 Preview".
    expect(joined.find((l) => l.name === "Kling 4.5 Preview")?.at).toBe("23:57");
    expect(joined.find((l) => l.name === "Gemini Helium")?.at).toBe("09:35");
    expect(joined.find((l) => l.name === "Humanoit")?.seconds).toBe(77);
  });

  it("leaves a link with no chapter untimed rather than guessing", () => {
    const joined = joinChapters([{ name: "Nothing Like It", url: "https://e.com" }], parseChapters(DESCRIPTION));
    expect(joined[0]!.at).toBeUndefined();
  });
});

describe("videoUrlAt", () => {
  it("links to the moment when there is one", () => {
    expect(videoUrlAt("abc", 77)).toBe("https://www.youtube.com/watch?v=abc&t=77s");
    expect(videoUrlAt("abc")).toBe("https://www.youtube.com/watch?v=abc");
    expect(videoUrlAt("abc", 0)).toBe("https://www.youtube.com/watch?v=abc");
  });
});

describe("splitNames", () => {
  it("splits siblings and carries the stem onto the short half", () => {
    expect(splitNames("Mistral 5 Nano and Flash")).toEqual(["Mistral 5 Nano", "Mistral 5 Flash"]);
  });

  it("leaves two whole names alone", () => {
    expect(splitNames("Muse Video 2 and Muse Image 2")).toEqual(["Muse Video 2", "Muse Image 2"]);
  });

  it("leaves a plain name alone", () => {
    expect(splitNames("Gemini Helium")).toEqual(["Gemini Helium"]);
  });
});

describe("hfIdFrom", () => {
  it("reads owner/repo off a model page", () => {
    expect(hfIdFrom("https://huggingface.co/deepseek-ai/DeepSeek-V4.1-Flash-1214")).toBe(
      "deepseek-ai/DeepSeek-V4.1-Flash-1214",
    );
  });

  it("is not fooled by a spaces or datasets URL", () => {
    expect(hfIdFrom("https://huggingface.co/spaces/someone/demo")).toBeUndefined();
    expect(hfIdFrom("https://example.com/a/b")).toBeUndefined();
  });
});

describe("guessKind", () => {
  it("reads the obvious kinds off a name", () => {
    expect(guessKind("Kling 4.5 Preview", "https://kling.ai/blog/x").kind).toBe("video");
    expect(guessKind("Hy Image 3.5", "https://aistudio.tencent.com/visual").kind).toBe("image");
    expect(guessKind("Lyria 4", "https://deepmind.google/models/lyria/").kind).toBe("music");
    expect(guessKind("UBTECH Walker S3", "https://x.com/UBTECHRobotics/status/1").kind).toBe("robotics");
    expect(guessKind("Seed3D 3.0", "https://seed.bytedance.com/x").kind).toBe("3d");
  });

  it("calls a project page research when nothing else fits", () => {
    expect(guessKind("PoCoRA", "https://gvrm.dev/pocora").kind).toBe("unknown");
    expect(guessKind("DeFormer", "https://facebookresearch.github.io/DeFormer/").kind).toBe("research");
  });
});

// ----- the gate that keeps image and video models off the LLM board -----------

const OR_RAW = [
  {
    id: "google/gemini-helium",
    name: "Google: Gemini Helium",
    description: "A fast reasoning model.",
    created: 1797877359,
    context_length: 1000000,
    is_open_weight: false,
    architecture: { input_modalities: ["text", "image"], output_modalities: ["text"] },
    pricing: { prompt: "0.000004", completion: "0.00002" },
    supported_parameters: ["tools"],
    benchmarks: { design_arena: [{ elo: 1515 }, { elo: 1402 }] },
  },
  {
    id: "google/lyria-4",
    name: "Google: Lyria 4",
    description: "Music generation.",
    created: 1797877000,
    context_length: 32000,
    architecture: { input_modalities: ["text"], output_modalities: ["text", "audio"] },
    pricing: { prompt: "0.000001", completion: "0" },
  },
  {
    id: "deepseek/deepseek-v4.1-flash-1214",
    name: "DeepSeek: DeepSeek V4.1 Flash",
    description: "An open-weight flash model.",
    created: 1797000000,
    context_length: 160000,
    is_open_weight: true,
    hugging_face_id: "deepseek-ai/DeepSeek-V4.1-Flash-1214",
    architecture: { input_modalities: ["text"], output_modalities: ["text"] },
    pricing: { prompt: "0.00000008", completion: "0.00000032" },
  },
  {
    id: "mistralai/mistral-5-flash",
    name: "Mistral: Mistral 5 Flash",
    created: 1796000000,
    context_length: 256000,
    architecture: { input_modalities: ["text"], output_modalities: ["text"] },
    pricing: { prompt: "0", completion: "0" },
  },
  {
    id: "someone/image-maker",
    name: "Someone: Image Maker",
    created: 1795000000,
    architecture: { input_modalities: ["text"], output_modalities: ["image"] },
    pricing: {},
  },
];

const CATALOGUE = normaliseCatalogue(OR_RAW);
const INDEX = buildOrIndex(CATALOGUE);
const byId = (id: string) => CATALOGUE.find((m) => m.id === id)!;

describe("normaliseCatalogue", () => {
  it("strips the vendor prefix and scales the price to dollars per million", () => {
    const m = byId("google/gemini-helium");
    expect(m.name).toBe("Gemini Helium");
    expect(m.vendor).toBe("Google");
    expect(m.pin).toBe(4);
    expect(m.pout).toBe(20);
    expect(m.contextLength).toBe(1_000_000);
    expect(m.supportsVision).toBe(true);
    expect(m.supportsTools).toBe(true);
    expect(m.elo).toBe(1515);
  });

  it("leaves a missing price null, never zero", () => {
    const m = byId("someone/image-maker");
    expect(m.pin).toBeNull();
    expect(m.pout).toBeNull();
    expect(m.free).toBe(false);
  });

  it("calls a genuinely zero-priced model free", () => {
    expect(byId("mistralai/mistral-5-flash").free).toBe(true);
  });

  it("drops an entry with no id rather than inventing one", () => {
    expect(normaliseCatalogue([{ name: "No id" }])).toEqual([]);
    expect(normaliseCatalogue(null)).toEqual([]);
  });
});

describe("categoryForOrModel — which shelf a clicked model lands on", () => {
  it("files a text-only model under LLMs", () => {
    expect(categoryForOrModel({ outputModalities: ["text"] })).toBe("llm");
  });

  it("files by what it PUTS OUT, never by the name", () => {
    expect(categoryForOrModel({ outputModalities: ["image"] })).toBe("image");
    expect(categoryForOrModel({ outputModalities: ["text", "video"] })).toBe("text-to-video");
    expect(categoryForOrModel({ outputModalities: ["text", "audio"] })).toBe("tts");
  });

  it("falls back to LLMs when OpenRouter lists nothing", () => {
    expect(categoryForOrModel({ outputModalities: [] })).toBe("llm");
  });

  it("prefers video over image when a model does both", () => {
    expect(categoryForOrModel({ outputModalities: ["image", "video"] })).toBe("text-to-video");
  });
});

// The owner typed "qwen3.5" into the page's own search box and got nothing,
// and read that as the site not being connected to OpenRouter. The matching
// was fine; the box was only ever searching the board. These lock the four
// spellings a person actually types.
describe("searchOrModels — the owner's own words", () => {
  const qwen35: OrModel = {
    id: "qwen/qwen3.5-9b", name: "Qwen3.5-9B", vendor: "Qwen", summary: "", created: 3,
    contextLength: 262144, pin: 0.04, pout: 0.14, inputModalities: ["text"], outputModalities: ["text"],
    openWeights: true, hfId: "Qwen/Qwen3.5-9B", free: false, elo: null, supportsTools: true, supportsVision: false,
  };
  const qwen4: OrModel = { ...qwen35, id: "qwen/qwen4-max", name: "Qwen4 Max", hfId: null, openWeights: false };

  it("finds a version the way the owner types it", () => {
    const pool = [qwen35, qwen4, byId("google/gemini-helium")];
    for (const typed of ["qwen3.5", "Qwen3.5", "qwen 3.5", "qwen3.5-9b"]) {
      const hits = searchOrModels(pool, typed);
      expect(hits.length, `"${typed}" found nothing`).toBeGreaterThan(0);
      expect(hits[0].id, `"${typed}" ranked the wrong model first`).toBe("qwen/qwen3.5-9b");
    }
  });

  it("does not match a model that misses one of the words", () => {
    expect(searchOrModels([qwen4], "qwen3.5")).toEqual([]);
  });
});

describe("isTextOnly — the auto-add gate", () => {
  it("opens for a model that only writes words", () => {
    expect(isTextOnly(byId("google/gemini-helium"))).toBe(true);
    expect(isTextOnly(byId("deepseek/deepseek-v4.1-flash-1214"))).toBe(true);
  });

  it("stays shut for a music model with a chat-model name", () => {
    expect(isTextOnly(byId("google/lyria-4"))).toBe(false);
    expect(outputLabel(byId("google/lyria-4"))).toBe("text + audio");
  });

  it("stays shut for an image model", () => {
    expect(isTextOnly(byId("someone/image-maker"))).toBe(false);
  });

  it("stays shut when no modality is stated — unknown is not a yes", () => {
    expect(isTextOnly({ outputModalities: [] })).toBe(false);
  });
});

describe("matchOrModel", () => {
  it("finds a model the video named exactly", () => {
    expect(matchOrModel("Gemini Helium", INDEX)?.id).toBe("google/gemini-helium");
  });

  it("sees through a date suffix", () => {
    expect(matchOrModel("DeepSeek-V4.1-Flash-1214", INDEX)?.id).toBe("deepseek/deepseek-v4.1-flash-1214");
  });

  it("finds a sibling once the stem is carried over", () => {
    const names = splitNames("Mistral 5 Nano and Flash");
    const hits = names.map((n) => matchOrModel(n, INDEX)?.id);
    expect(hits).toContain("mistralai/mistral-5-flash");
  });

  it("returns nothing for a model OpenRouter doesn't serve", () => {
    expect(matchOrModel("Kling 4.5 Preview", INDEX)).toBeUndefined();
    expect(matchOrModel("Seedance 2.6", INDEX)).toBeUndefined();
    expect(matchOrModel("Mochi 2", INDEX)).toBeUndefined();
  });

  it("will not match on a short shared fragment", () => {
    expect(matchOrModel("Dust 9B", INDEX)).toBeUndefined();
    expect(normKey("DeepSeek-V4.1-Flash")).toBe("deepseekv41flash");
  });
});

describe("isConfirmedLlm", () => {
  it("confirms a text-only catalogue entry", () => {
    expect(isConfirmedLlm({ orId: "google/gemini-helium", orOutputs: ["text"] })).toBe(true);
  });

  it("refuses an audio model, however it is named", () => {
    expect(isConfirmedLlm({ orId: "google/lyria-4", orOutputs: ["text", "audio"] })).toBe(false);
  });

  it("refuses everything the catalogue has never heard of", () => {
    expect(isConfirmedLlm({})).toBe(false);
    expect(isConfirmedLlm({ hfId: "org/some-video-model" })).toBe(false);
  });

  it("accepts a Hugging Face text-generation repo", () => {
    expect(isConfirmedLlm({ hfId: "org/model" }, "text-generation")).toBe(true);
    expect(isConfirmedLlm({ hfId: "org/model" }, "image-text-to-text")).toBe(true);
  });

  it("refuses a Hugging Face repo that makes pictures", () => {
    expect(isConfirmedLlm({ hfId: "org/model" }, "text-to-image")).toBe(false);
    expect(isConfirmedLlm({ hfId: "org/model" }, "text-to-video")).toBe(false);
  });
});

describe("verdictFor", () => {
  it("says why a model was added", () => {
    expect(verdictFor({ orId: "google/gemini-helium", orOutputs: ["text"], isLlm: true, kind: "llm" })).toContain(
      "text out only",
    );
  });

  it("says what a rejected model makes instead", () => {
    const why = verdictFor({ orId: "google/lyria-4", orOutputs: ["text", "audio"], isLlm: false, kind: "music" });
    expect(why).toContain("text + audio");
    expect(why).toContain("left for you");
  });

  it("is honest when the catalogue says nothing", () => {
    expect(verdictFor({ isLlm: false, kind: "video" })).toContain("Not in the OpenRouter catalogue");
  });
});

// ----- deciding what gets added without being asked ---------------------------

const item = (over: Partial<FeedItem>): FeedItem => ({
  key: "v1:thing",
  name: "Thing",
  url: "https://example.com",
  kind: "unknown",
  why: "",
  isLlm: false,
  verdict: "",
  ...over,
});

const video = (items: FeedItem[]): FeedVideo => ({
  videoId: "v1",
  title: "AI NEWS",
  url: "https://youtube.com/watch?v=v1",
  publishedAt: "2026-12-20T00:00:00Z",
  thumbnail: "",
  headline: "",
  chapters: [],
  items,
});

describe("autoAddable", () => {
  const llm = item({ key: "v1:helium", name: "Gemini Helium", isLlm: true, kind: "llm" });
  const vid = item({ key: "v1:kling", name: "Kling 4.5", kind: "video" });
  const music = item({ key: "v1:lyria", name: "Lyria 4", kind: "music" });

  it("offers only the confirmed language models", () => {
    const got = autoAddable([video([llm, vid, music])], {}, () => false);
    expect(got.map((i) => i.name)).toEqual(["Gemini Helium"]);
  });

  it("never offers one the owner already decided about", () => {
    const decisions: Decisions = { "v1:helium": { state: "skipped", at: "x" } };
    expect(autoAddable([video([llm])], decisions, () => false)).toEqual([]);
  });

  it("never offers one already on the board", () => {
    expect(autoAddable([video([llm])], {}, () => true)).toEqual([]);
  });
});

describe("stateOf", () => {
  const it0 = item({ key: "k" });

  it("tells the owner an auto-add apart from their own", () => {
    expect(stateOf(it0, { k: { state: "added", auto: true, at: "x" } }, false)).toBe("added-auto");
    expect(stateOf(it0, { k: { state: "added", at: "x" } }, false)).toBe("added");
  });

  it("marks a skip, a board match and an open row", () => {
    expect(stateOf(it0, { k: { state: "skipped", at: "x" } }, false)).toBe("skipped");
    expect(stateOf(it0, {}, true)).toBe("on-board");
    expect(stateOf(it0, {}, false)).toBe("open");
  });
});

describe("modelFromOr", () => {
  const { model } = modelFromOr(byId("deepseek/deepseek-v4.1-flash-1214"), "2026-12-24T10:00:00.000Z");

  it("arrives measured, with the prices marked as OpenRouter's", () => {
    // 3:1 blended, the unit the cost dimension is scored in.
    expect(model.metrics?.cost).toBe(blendedCost(0.08, 0.32));
    expect(model.metrics?.context).toBe(160000);
    expect(model.metricsFrom?.cost).toBe("OpenRouter");
    expect(model.measuredAt).toBe("2026-12-24");
  });

  it("files it under LLMs with its real licensing", () => {
    expect(model.category).toBe("llm");
    expect(model.openSource).toBe(true);
    expect(model.runsLocally).toBe(true);
    expect(model.access).toBe("freemium");
    expect(model.hfId).toBe("deepseek-ai/DeepSeek-V4.1-Flash-1214");
  });

  it("leaves the release date blank rather than dating it to today", () => {
    const { model: m } = modelFromOr({ ...byId("someone/image-maker"), created: 0 }, "2026-12-24T10:00:00.000Z");
    expect(m.releasedAt).toBe("");
  });

  it("carries an arena score across when OpenRouter publishes one", () => {
    const { model: m } = modelFromOr(byId("google/gemini-helium"), "2026-12-24T10:00:00.000Z");
    expect(m.publicScore?.value).toBe(1515);
    expect(m.publicScore?.kind).toBe("elo");
  });
});

describe("blendedCost", () => {
  it("weights input three to one, like the board's own cost unit", () => {
    expect(blendedCost(4, 20)).toBe(8);
    expect(blendedCost(null, null)).toBeUndefined();
    expect(blendedCost(2, null)).toBe(2);
  });
});

describe("isoDay", () => {
  it("reads a unix timestamp as a day, and nothing as nothing", () => {
    expect(isoDay(1797877359)).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(isoDay(0)).toBe("");
  });
});

describe("searchOrModels", () => {
  it("puts the model you typed first", () => {
    expect(searchOrModels(CATALOGUE, "helium")[0]!.id).toBe("google/gemini-helium");
  });

  it("requires every word to land somewhere", () => {
    expect(searchOrModels(CATALOGUE, "gemini helium").map((m) => m.id)).toEqual(["google/gemini-helium"]);
    expect(searchOrModels(CATALOGUE, "gemini nonsense")).toEqual([]);
  });

  it("matches on the vendor and on the id", () => {
    expect(searchOrModels(CATALOGUE, "mistral").map((m) => m.id)).toContain("mistralai/mistral-5-flash");
    expect(searchOrModels(CATALOGUE, "deepseek").length).toBeGreaterThan(0);
  });

  it("shows the newest models before anything is typed", () => {
    expect(searchOrModels(CATALOGUE, "")[0]!.id).toBe("google/gemini-helium");
  });

  it("finds every kind of model — the search is not the gate", () => {
    // The search must show image and video models too; it is the ADD that is
    // restricted, and only the automatic one at that.
    expect(searchOrModels(CATALOGUE, "image").map((m) => m.id)).toContain("someone/image-maker");
  });
});

describe("kindLabel", () => {
  it("never claims a model is a language model on a name alone", () => {
    // Gemini Titanium is a cyber-defence model; the name heuristic says "llm"
    // off the word "gemini", and the catalogue has never heard of it.
    expect(kindLabel({ kind: "llm", isLlm: false })).toBe("Unconfirmed LLM");
  });

  it("says Language model only once the catalogue confirms it", () => {
    expect(kindLabel({ kind: "llm", isLlm: true })).toBe("Language model");
  });

  it("leaves every other kind as it is", () => {
    expect(kindLabel({ kind: "music", isLlm: false })).toBe("Music / audio");
    expect(kindLabel({ kind: "video", isLlm: false })).toBe("Video");
  });
});

describe("a line that names two models", () => {
  // The live run of 19 Dec added "Mistral 5 Nano" and silently dropped Flash:
  // both records were built with the shared announcement URL, and the board's
  // duplicate check matches on URL, so the second was refused as a dupe.
  const nano: OrModel = {
    id: "mistralai/mistral-5-nano", name: "Mistral 5 Nano", vendor: "Mistral", summary: "", created: 1,
    contextLength: 1048576, pin: 0.02, pout: 0.2, inputModalities: ["text"], outputModalities: ["text"],
    openWeights: false, hfId: null, free: false, elo: null, supportsTools: false, supportsVision: false,
  };
  const flash: OrModel = { ...nano, id: "mistralai/mistral-5-flash", name: "Mistral 5 Flash", pin: 0.05, pout: 0.4 };

  it("gives each sibling its own address, so neither is mistaken for the other", () => {
    const shared = "https://mistral.ai/news/mistral-5/";
    const a = modelFromOr(nano, "2026-12-24T00:00:00.000Z", { url: undefined });
    const b = modelFromOr(flash, "2026-12-24T00:00:00.000Z", { url: undefined });
    expect(a.model.url).not.toBe(b.model.url);
    expect(a.model.url).toContain("mistral-5-nano");
    expect(b.model.url).toContain("mistral-5-flash");
    // And the collision this replaced: passing the shared link to both.
    expect(modelFromOr(nano, "2026-12-24T00:00:00.000Z", { url: shared }).model.url).toBe(shared);
    expect(modelFromOr(flash, "2026-12-24T00:00:00.000Z", { url: shared }).model.url).toBe(shared);
  });

  it("still uses the announcement link when the line named one model", () => {
    const one = "https://blog.google/introducing-gemini-helium/";
    expect(modelFromOr(nano, "2026-12-24T00:00:00.000Z", { url: one }).model.url).toBe(one);
  });
});

describe("headlineOf", () => {
  it("drops the sponsor plug and its affiliate address", () => {
    expect(
      headlineOf(
        "HUGE AI NEWS: OpenAI Skydive, Gemini Titanium, Kling 4.5, MOSS Live. Thanks to our sponsor ChatLLM by Abacus AI. Try it today http://chatllm.abacus.ai/?token=aisearch\n\n00:00 intro",
      ),
    ).toBe("HUGE AI NEWS: OpenAI Skydive, Gemini Titanium, Kling 4.5, MOSS Live");
  });

  it("drops a bare address even with no sponsor wording", () => {
    expect(headlineOf("This week in AI — https://example.com/deal")).toBe("This week in AI");
  });

  it("leaves a clean first line alone", () => {
    expect(headlineOf("Gemini Helium, Lyria 4 and a new proof\n01:00 thing")).toBe(
      "Gemini Helium, Lyria 4 and a new proof",
    );
  });

  it("is empty for an empty description", () => {
    expect(headlineOf("")).toBe("");
  });
});

describe("undo leaves the row to the owner", () => {
  const item = (key: string, isLlm: boolean): FeedItem => ({
    key,
    name: key,
    url: `https://example.com/${key}`,
    kind: "llm",
    why: "",
    isLlm,
    verdict: "",
  });

  it("reads as Your call again", () => {
    expect(stateOf(item("a", true), { a: { state: "open", at: "t" } }, false)).toBe("open");
  });

  it("says so when the model was left on the board", () => {
    expect(stateOf(item("a", true), { a: { state: "open", at: "t" } }, true)).toBe("on-board");
  });

  it("is never auto-added again, even though it is a confirmed language model", () => {
    const videos = [
      {
        videoId: "v",
        title: "",
        url: "",
        publishedAt: "",
        thumbnail: "",
        headline: "",
        chapters: [],
        items: [item("a", true), item("b", true)],
      },
    ];
    const picked = autoAddable(videos, { a: { state: "open", at: "t" } }, () => false);
    expect(picked.map((i) => i.key)).toEqual(["b"]);
  });
});


// "WHY CANT I SEARCH OTHER MODELS STILL LIKE IF I WAANT TO COMPARE OPUS 5.5"
//
// Two separate causes, both locked here. Claude Opus 5.5 is on OpenRouter
// seventeen "opus" rows deep, eight of them ":batch" twins of models already
// in the list; and Artificial Analysis has measured 46 of OpenRouter's ~350
// text models, so the Charts page — which only ever held the measured ones —
// could not show it at all.
describe("comparing a model the measured set does not hold", () => {
  const opus55: OrModel = {
    id: "anthropic/claude-opus-5.5", name: "Claude Opus 5.5", vendor: "Anthropic", summary: "", created: 9,
    contextLength: 1_000_000, pin: 5, pout: 25, inputModalities: ["text"], outputModalities: ["text"],
    openWeights: false, hfId: null, free: false, elo: null, supportsTools: true, supportsVision: true,
  };
  const opus55batch: OrModel = { ...opus55, id: "anthropic/claude-opus-5.5:batch", name: "Claude Opus 5.5 (batch)", created: 8 };
  const opusAlias: OrModel = { ...opus55, id: "~anthropic/claude-opus-latest", name: "Claude Opus Latest", created: 10 };

  it("knows a second door to a model from a model", () => {
    expect(isAliasId("anthropic/claude-opus-5.5")).toBe(false);
    expect(isAliasId("anthropic/claude-opus-5.5:batch")).toBe(true);
    expect(isAliasId("~anthropic/claude-opus-latest")).toBe(true);
  });

  it("ranks the real model above its batch twin and its alias", () => {
    const hits = searchOrModels([opusAlias, opus55batch, opus55], "opus 5.5");
    expect(hits[0].id).toBe("anthropic/claude-opus-5.5");
    // Still findable, just never first.
    expect(hits.map((h) => h.id)).toContain("anthropic/claude-opus-5.5:batch");
  });

  it("carries the real price and context onto the chart, and refuses to invent the rest", () => {
    const row = orToPerfRow(opus55);
    expect(row.name).toBe("Claude Opus 5.5");
    expect(row.orId).toBe("anthropic/claude-opus-5.5");
    expect(row.pin).toBe(5);
    expect(row.pout).toBe(25);
    expect(row.ctx).toBe("1M");
    expect(row.type).toBe("paid");
    // The whole point: measured columns stay empty rather than estimated.
    expect(row.intel).toBeNull();
    expect(row.tps).toBeNull();
    expect(row.ttfa).toBeNull();
    expect(row.note).toMatch(/not measured/i);
  });

  it("reads a free open-weight model as free and open", () => {
    const row = orToPerfRow({ ...opus55, id: "z/q:free", name: "Q", free: true, openWeights: true, contextLength: 32768, pin: 0, pout: 0 });
    expect(row.type).toBe("free");
    expect(row.open).toBe(true);
    expect(row.ctx).toBe("33K");
  });

  it("says N/A rather than guessing an unknown context window", () => {
    expect(orToPerfRow({ ...opus55, contextLength: null }).ctx).toBe("N/A");
  });
});

// "I KNOW THESE HAVE BEEN TESTED TO HAVE SCORES" — and he was right. The
// leaderboard page we read is a top slice, cut again to 54 rows, so Claude
// Opus 5.5 (19th of AA's 73) missed both halves of the cut. Its own AA page
// carries everything. Fixture text is the real page, flattened.
describe("one model's own Artificial Analysis page", () => {
  const OPUS55 =
    "Model summary Intelligence Updated # 19 / 73 55 Artificial Analysis Intelligence Index 3 out of 4 " +
    "units for Intelligence. Performance # 65 / 73 Time to first answer token 269.96s Output speed 120 tok/s " +
    "27.9 Time per Intelligence Index task (minutes) 4 out of 4 units for Performance. Cost # 67 / 73 In $4.00 " +
    "Out $20.00 Cache discount 95% $12.22 Cost per Intelligence Index task 4 out of 4 units for Cost. " +
    "Claude Opus 5.5 (Max, Default Fallback) is above average in intelligence, but somewhat slow.";

  it("reads every number off the page", () => {
    const p = parseAaModelPage(`<div>${OPUS55}</div>`);
    expect(p.intel).toBe(55);
    expect(p.tps).toBe(120);
    expect(p.ttfa).toBe(269.96);
    expect(p.aaTime).toBe(27.9);
    expect(p.aaCost).toBe(12.22);
    expect(p.effort).toBe("Max, Default Fallback");
  });

  it("reports nothing rather than zero when the page measures nothing", () => {
    const p = parseAaModelPage("<div>Model summary Coming soon</div>");
    expect(p.intel).toBeNull();
    expect(p.tps).toBeNull();
    expect(p.aaCost).toBeNull();
  });

  it("turns an OpenRouter id into the slug Artificial Analysis files it under", () => {
    expect(aaSlugCandidates("anthropic/claude-opus-5.5", "Claude Opus 5.5")[0]).toBe("claude-opus-5-5");
    expect(aaSlugCandidates("qwen/qwen3.5-122b-a10b")[0]).toBe("qwen3-5-122b-a10b");
    // A :free endpoint is the same model AA measured.
    expect(aaSlugCandidates("deepseek/deepseek-v4.1:free")[0]).toBe("deepseek-v4-1");
    // The display name is a second guess, not a duplicate of the first.
    expect(aaSlugCandidates("x-ai/grok-5", "Grok 5")).toEqual(["grok-5", "x-ai-grok-5"]);
  });
});
