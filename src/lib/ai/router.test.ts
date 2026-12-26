import { describe, expect, it } from "vitest";
import { ROUTER_MODELS, capable, difficultyOf, isLong, planRoute, readRequest, routerModel } from "./router";

/** A chat-completions body, as a route in this hub would build one. */
function body(over: Record<string, unknown> = {}): Record<string, unknown> {
  return { model: "anthropic/claude-opus-5", messages: [{ role: "user", content: "Tag this note." }], ...over };
}

function text(n: number): string {
  return "x".repeat(n);
}

const plan = (over: Record<string, unknown> = {}) => planRoute(readRequest(body(over)));

describe("reading a request", () => {
  it("finds every modality a body carries", () => {
    const req = readRequest(
      body({
        messages: [
          {
            role: "user",
            content: [
              { type: "text", text: "what is in these" },
              { type: "image_url", image_url: { url: "data:image/png;base64,AAAA" } },
              { type: "input_audio", input_audio: { data: "AAAA", format: "mp3" } },
              { type: "video_url", video_url: { url: "https://example.com/a.mp4" } },
              { type: "file", file: { filename: "a.pdf", file_data: "AAAA" } },
            ],
          },
        ],
      }),
    );
    expect(req.need.sort()).toEqual(["audio", "file", "image", "video"]);
  });

  it("does not count a base64 image as prompt text", () => {
    // The trap this guards: a 2MB data URL is 2 million characters. Counted as
    // text it would read as the hardest question in the hub and route a photo
    // tag to the reasoning model.
    const req = readRequest(
      body({
        messages: [
          {
            role: "user",
            content: [
              { type: "text", text: "tag it" },
              { type: "image_url", image_url: { url: `data:image/png;base64,${text(2_000_000)}` } },
            ],
          },
        ],
      }),
    );
    expect(req.chars).toBe(6);
    expect(difficultyOf(req)).toBe("simple");
  });

  it("counts the fields of a requested schema, however deep", () => {
    const req = readRequest(
      body({
        response_format: {
          type: "json_schema",
          json_schema: {
            schema: {
              type: "object",
              properties: {
                a: { type: "string" },
                b: { type: "object", properties: { c: { type: "string" }, d: { type: "string" } } },
              },
            },
          },
        },
      }),
    );
    expect(req.json).toBe(true);
    expect(req.schemaFields).toBe(4);
  });
});

describe("how hard it is", () => {
  // The flaw this guards: the Jarvis agent sends ~20,000 characters of memory,
  // folders, lists and tool instructions with EVERY request. Counted as task
  // size, that scored "Reply with exactly: ok" as harder than anything the free
  // rung was allowed to answer, so the agent tab could never reach it.
  it("does not count the system prompt as task difficulty", () => {
    const req = readRequest(
      body({
        messages: [
          { role: "system", content: text(20_000) },
          { role: "user", content: "Reply with exactly: ok" },
        ],
      }),
    );
    expect(req.systemChars).toBe(20_000);
    expect(req.chars).toBe(22);
    expect(difficultyOf(req)).toBe("simple");
    expect(planRoute(req).models[0]).toBe("prime-intellect/intellect-4:free");
  });

  // It still has to FIT, though — that is a different question from how hard it is.
  it("counts the system prompt toward fitting in the window", () => {
    const req = readRequest(
      body({ messages: [{ role: "system", content: text(4_700_000) }, { role: "user", content: "hi" }] }),
    );
    expect(difficultyOf(req)).toBe("simple");
    expect(planRoute(req).models[0]).not.toBe("nvidia/nemotron-3.5-super-vl:free");
  });

  it("does not let the system prompt count as a long conversation either", () => {
    const req = readRequest(
      body({ messages: [{ role: "system", content: "s" }, { role: "user", content: "hi" }] }),
    );
    expect(req.messages).toBe(1);
  });

  it("treats ordinary short work as simple", () => {
    expect(difficultyOf(readRequest(body()))).toBe("simple");
  });

  it("reads structure, not words: two questions with the same keywords rank the same", () => {
    const why = (q: string) => difficultyOf(readRequest(body({ messages: [{ role: "user", content: q }] })));
    expect(why("why did my deploy fail")).toBe(why("why is the sky blue"));
  });

  // Tools are NOT a signal: the chat and the Studio agent always carry them, and
  // counting them meant neither ever reached the free rung.
  it("does not escalate a request just because it carries tools", () => {
    expect(difficultyOf(readRequest(body({ tools: [{ type: "function", function: { name: "f" } }] })))).toBe("simple");
    expect(plan({ tools: [{ type: "function", function: { name: "f" } }] }).models[0]).toBe("prime-intellect/intellect-4:free");
  });

  it("counts a long conversation and a chapter-length prompt", () => {
    expect(difficultyOf(readRequest(body({ messages: Array(9).fill({ role: "user", content: "hi" }) })))).toBe("harder");
    expect(difficultyOf(readRequest(body({ messages: [{ role: "user", content: text(7_000) }] })))).toBe("harder");
    expect(difficultyOf(readRequest(body({ messages: [{ role: "user", content: text(41_000) }] })))).toBe("hardest");
    expect(difficultyOf(readRequest(body({ reasoning: { effort: "high" } })))).toBe("hardest");
  });

  it("lets a caller declare what the heuristic cannot see", () => {
    expect(difficultyOf(readRequest(body({ task: { difficulty: "hardest" } })))).toBe("hardest");
    expect(isLong(readRequest(body({ task: { long: true } })))).toBe(true);
  });

  // 8000 is the Studio agent's ordinary budget for a shot table. A threshold on
  // it would hand every Studio call to the router model.
  it("calls a request long only when it asks for an answer bigger than this hub's ordinary ceiling", () => {
    expect(isLong(readRequest(body({ max_tokens: 20_000 })))).toBe(true);
    expect(isLong(readRequest(body({ max_tokens: 8_000 })))).toBe(false);
    expect(isLong(readRequest(body({ max_tokens: 2_000 })))).toBe(false);
  });
});

describe("the owner's rules", () => {
  it("sends ordinary text to the free text model", () => {
    expect(plan().models[0]).toBe("prime-intellect/intellect-4:free");
  });

  it("sends an image or a video prompt to the free vision model", () => {
    const withImage = plan({
      messages: [{ role: "user", content: [{ type: "text", text: "a" }, { type: "image_url", image_url: { url: "u" } }] }],
    });
    const withVideo = plan({
      messages: [{ role: "user", content: [{ type: "text", text: "a" }, { type: "video_url", video_url: { url: "u" } }] }],
    });
    expect(withImage.models[0]).toBe("nvidia/nemotron-3.5-super-vl:free");
    expect(withVideo.models[0]).toBe("nvidia/nemotron-3.5-super-vl:free");
  });

  it("sends audio to the free model that listens", () => {
    const p = plan({
      messages: [{ role: "user", content: [{ type: "input_audio", input_audio: { data: "A", format: "mp3" } }] }],
    });
    expect(p.models[0]).toBe("nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free");
  });

  it("sends a bit more complicated to DeepSeek", () => {
    expect(plan({ task: { difficulty: "harder" } }).models[0]).toBe("deepseek/deepseek-v4.1-flash");
  });

  it("sends the hardest questions to Luna Pro", () => {
    expect(plan({ task: { difficulty: "hardest" } }).models[0]).toBe("openai/gpt-6-luna-pro");
  });

  // This used to buy the paid all-rounder, because the free listener of the day
  // was deaf to video. The Omni model reads all four, so it does not any more.
  it("sends audio AND video in one prompt to the free listener, which reads all four", () => {
    const p = plan({
      messages: [
        {
          role: "user",
          content: [
            { type: "input_audio", input_audio: { data: "A", format: "mp3" } },
            { type: "video_url", video_url: { url: "u" } },
          ],
        },
      ],
    });
    expect(p.models[0]).toBe("nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free");
  });

  it("gives a task that could take too long to Jev", () => {
    expect(plan({ task: { long: true } }).models[0]).toBe("typesafe/jev-router");
    expect(plan({ max_tokens: 20_000 }).models[0]).toBe("typesafe/jev-router");
    expect(plan({ max_tokens: 8_000 }).models[0]).not.toBe("typesafe/jev-router");
  });
});

describe("what outranks what", () => {
  // This used to cost money: both free models of the day were JSON-blind, so
  // every strict-JSON call in the hub — which is most of them, because the apps
  // parse what they get back — bought the paid rung. Nemotron 3.5 Super VL has a
  // JSON mode, so now it does not.
  it("strict JSON stays free, because the free text rung answers in JSON", () => {
    const p = plan({ response_format: { type: "json_object" } });
    expect(p.models[0]).toBe("prime-intellect/intellect-4:free");
  });

  // The listener is the exception, and the rule still holds for it: it has no
  // JSON mode, so it never appears on a call that demands one.
  it("strict JSON still skips the free listener, which has no JSON mode", () => {
    const p = plan({
      response_format: { type: "json_object" },
      messages: [{ role: "user", content: [{ type: "input_audio", input_audio: { data: "A", format: "mp3" } }] }],
    });
    expect(p.models).not.toContain("nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free");
    expect(p.why).toContain("no JSON mode");
  });

  it("a modality the tier cannot read beats the difficulty", () => {
    // Luna Pro is the hardest-question model and cannot watch video.
    const p = plan({
      task: { difficulty: "hardest" },
      messages: [{ role: "user", content: [{ type: "video_url", video_url: { url: "u" } }] }],
    });
    expect(p.models[0]).not.toBe("openai/gpt-6-luna-pro");
    expect(routerModel(p.models[0])!.reads).toContain("video");
    expect(p.why).toContain("cannot read");
  });

  it("audio plus strict JSON skips the free listener and lands on the all-four model", () => {
    const p = plan({
      response_format: { type: "json_object" },
      messages: [{ role: "user", content: [{ type: "input_audio", input_audio: { data: "A", format: "mp3" } }] }],
    });
    expect(p.models[0]).toBe("xiaomi/mimo-v2.6-flash");
  });

  it("a prompt too big for the free window moves up rather than failing", () => {
    // A million tokens of context, so ~3.5M characters is past it — while still
    // fitting the slightly larger windows above, which is the point: it moves up
    // a rung rather than running out of ladder.
    const p = plan({ messages: [{ role: "user", content: text(3_550_000) }] });
    expect(p.models[0]).not.toBe("nvidia/nemotron-3.5-super-vl:free");
    expect(routerModel(p.models[0])!.context).toBeGreaterThan(1_000_000);
  });

  it("every plan names at least one model, and only models it can actually use", () => {
    const awkward = plan({
      response_format: { type: "json_schema", json_schema: { schema: { type: "object", properties: { a: {} } } } },
      messages: [
        {
          role: "user",
          content: [
            { type: "input_audio", input_audio: { data: "A", format: "mp3" } },
            { type: "video_url", video_url: { url: "u" } },
            { type: "file", file: { filename: "a.pdf", file_data: "A" } },
          ],
        },
      ],
    });
    expect(awkward.models.length).toBeGreaterThan(0);
    const req = readRequest(
      body({
        response_format: { type: "json_schema", json_schema: { schema: { type: "object", properties: { a: {} } } } },
        messages: [
          {
            role: "user",
            content: [
              { type: "input_audio", input_audio: { data: "A", format: "mp3" } },
              { type: "video_url", video_url: { url: "u" } },
              { type: "file", file: { filename: "a.pdf", file_data: "A" } },
            ],
          },
        ],
      }),
    );
    for (const id of awkward.models) expect(capable(routerModel(id)!, req)).toBe(true);
  });
});

describe("retries", () => {
  it("never drops below the rank that was picked", () => {
    const p = plan({ task: { difficulty: "hardest" } });
    const picked = routerModel(p.models[0])!;
    for (const id of p.models.slice(1)) {
      expect(routerModel(id)!.rank).toBeGreaterThanOrEqual(picked.rank);
    }
  });

  it("gives the free tier somewhere to go when it is rate-limited", () => {
    const p = plan();
    expect(p.models.length).toBeGreaterThan(1);
    expect(p.models[1]).not.toBe(p.models[0]);
  });
});

describe("what a model costs here", () => {
  // Measured: a Jarvis agent turn is 5,066 prompt tokens against 3 completion.
  // Summing the two prices equally ranked MiMo ($0.14/$0.28) below DeepSeek
  // ($0.03/$0.50), which is backwards for every call this hub actually makes.
  // Now that the free rung does JSON, the only request that rules both free
  // models out is sound plus strict JSON — so that is where the weighting is
  // still visible: the cheapest PAID model that can read all four takes it,
  // ahead of the router model that would have charged whatever it routed to.
  it("picks the cheapest capable paid model, weighting the prompt price", () => {
    const p = plan({
      response_format: { type: "json_object" },
      messages: [{ role: "user", content: [{ type: "input_audio", input_audio: { data: "A", format: "mp3" } }] }],
    });
    expect(p.models[0]).toBe("xiaomi/mimo-v2.6-flash");
    expect(p.models.indexOf("xiaomi/mimo-v2.6-flash")).toBeLessThan(p.models.indexOf("typesafe/jev-router"));
  });
});

describe("the ladder itself", () => {
  it("has one model per rung and no duplicate ids", () => {
    const tiers = ROUTER_MODELS.map((m) => m.tier);
    expect(new Set(tiers).size).toBe(tiers.length);
    const ids = ROUTER_MODELS.map((m) => m.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("ends with a model that reads everything, so nothing can dead-end", () => {
    const universal = ROUTER_MODELS.filter(
      (m) => m.json && (["image", "audio", "video"] as const).every((n) => m.reads.includes(n)),
    );
    expect(universal.length).toBeGreaterThan(0);
  });
});

describe("a picture is never stranded when one vendor's free endpoint is down", () => {
  const withPicture = () =>
    plan({
      messages: [
        {
          role: "user",
          content: [
            { type: "text", text: "What is in this picture?" },
            { type: "image_url", image_url: { url: "data:image/png;base64,AAAA" } },
          ],
        },
      ],
    });

  it("reaches a SECOND free model that can see before it reaches a paid one", () => {
    // Measured 2026-12-26: nemotron-3.5-super-vl:free answered 503 to every
    // image for over an hour while answering text in under a second, and the
    // free Omni behind it took 181 s before aborting. With only those two free
    // rungs, every picture in the hub fell through to a paid model or to the
    // caller's own timeout — which is what the owner saw in Styleprint.
    const { models } = withPicture();
    const free = models.filter((id) => id.endsWith(":free") || id === "openrouter/free");
    expect(models[0]).toBe("nvidia/nemotron-3.5-super-vl:free");
    expect(free.length).toBeGreaterThanOrEqual(3);
    expect(models).toContain("openrouter/free");
    // The free net comes BEFORE the first paid model, or it is not a net.
    expect(models.indexOf("openrouter/free")).toBeLessThan(models.indexOf("deepseek/deepseek-v4.1-flash"));
  });

  it("never picks the free net first — it is a retry, not a choice", () => {
    // It is a lucky dip: whichever free model is up. A named reader with a known
    // JSON mode beats that whenever it is working.
    expect(withPicture().models[0]).not.toBe("openrouter/free");
    expect(plan().models[0]).not.toBe("openrouter/free");
  });

  it("gives every model on the ladder a real reason to exist", () => {
    for (const m of ROUTER_MODELS) {
      expect(m.why.length).toBeGreaterThan(20);
      expect(m.reads).toContain("text");
    }
  });
});

describe("four free rungs must not push the paid net off the end", () => {
  it("leaves a paid model at the end of a plain text chain", () => {
    // INTELLECT-4, the two Nemotrons and the free pool are all $0, so they sort
    // ahead of everything paid. With a four-slot chain that left a plain text
    // request with nothing but free models — and `lastResort` empty, because the
    // retries are already at or above a rank-1 pick. Measured 2026-12-26: the
    // free pool behind INTELLECT-4 answered 429 five times in a row, so every
    // free rung refusing at once is a real afternoon, not a thought experiment.
    const { models, lastResort } = plan();
    expect(models[0]).toBe("prime-intellect/intellect-4:free");
    expect(lastResort).toEqual([]);
    expect(models).toContain("deepseek/deepseek-v4.1-flash");
  });

  it("still never reaches a paid model before a free one that can serve the request", () => {
    const { models } = plan();
    const firstPaid = models.findIndex((id) => !id.endsWith(":free") && id !== "openrouter/free");
    const lastFree = models.reduce((at, id, i) => (id.endsWith(":free") || id === "openrouter/free" ? i : at), -1);
    expect(firstPaid).toBeGreaterThan(lastFree);
  });
});
