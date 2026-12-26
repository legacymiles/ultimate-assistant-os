import { describe, expect, it } from "vitest";
import {
  FREE_DECIDER,
  JEV,
  buildDecisionBody,
  confidentChoice,
  decisionModel,
  isSchemaDecider,
  readDecisionResponse,
  readSchemaDecision,
  schemaDecisionBody,
  yesNo,
  type DecisionRequest,
} from "./decisions";

const sample = {
  id: "gen-dec-1",
  model: "typesafe/jev-1.13-20260917",
  answers: {
    is_bug: { type: "noul", noul: 0.96 },
    team: { type: "choice", choice: "payments", confidence: 0.67, probabilities: { payments: 0.78, frontend: 0.22 } },
    urgency: { type: "score", score: 1.99, confidence: 0.99, probabilities: { "0": 0, "1": 0, "2": 1 } },
    junk: { type: "choice", choice: 5 },
  },
  usage: { input_tokens: 476, output_tokens: 70, cost: 0.00002 },
};

describe("readDecisionResponse", () => {
  it("reads all three answer types and the usage", () => {
    const r = readDecisionResponse(sample, 120);
    expect(r.answers.is_bug).toEqual({ type: "noul", yes: 0.96 });
    expect(r.answers.team).toMatchObject({ type: "choice", choice: "payments", confidence: 0.67 });
    expect(r.answers.urgency).toMatchObject({ type: "score", score: 1.99 });
    expect(r.cost).toBe(0.00002);
    expect(r.inputTokens).toBe(476);
    expect(r.ms).toBe(120);
  });

  it("leaves out malformed answers instead of guessing", () => {
    expect(readDecisionResponse(sample).answers.junk).toBeUndefined();
    expect(readDecisionResponse(null).answers).toEqual({});
  });
});

describe("reading answers safely", () => {
  const r = readDecisionResponse(sample);
  it("only returns a choice above the confidence bar", () => {
    expect(confidentChoice(r, "team", 0.6)).toBe("payments");
    expect(confidentChoice(r, "team", 0.8)).toBeNull();
    expect(confidentChoice(null, "team")).toBeNull();
  });
  it("keeps a wide unsure band for yes/no", () => {
    expect(yesNo(r, "is_bug")).toBe("yes");
    expect(yesNo(readDecisionResponse({ answers: { x: { type: "noul", noul: 0.5 } } }), "x")).toBe("unsure");
    expect(yesNo(r, "missing")).toBe("unsure");
  });
});

describe("buildDecisionBody", () => {
  it("drops questions the model cannot answer", () => {
    const body = buildDecisionBody({
      model: "respan/span-01-lite:free",
      state: { text: "x".repeat(20_000) },
      questions: {
        flag: { type: "noul", instructions: "?", criteria: { true: "a", false: "b" } },
        path: { type: "choice", instructions: "?", criteria: { a: "a", b: "b" } },
      },
    });
    expect(Object.keys(body.questions)).toEqual(["flag"]);
    expect((body.state.text as string).length).toBe(8_000);
  });
});

// ---------------------------------------------------------------------------
// The free rung: the same questions, asked as a strict JSON schema.
// ---------------------------------------------------------------------------

describe("asking a free model to decide", () => {
  const req: DecisionRequest = {
    model: FREE_DECIDER,
    state: { message: "make me an app that tracks my gym sets" },
    questions: {
      lane: {
        type: "choice",
        instructions: "Which lane?",
        criteria: { build: "asks for software", chat: "a question", remember: "store a fact" },
      },
      explicit: { type: "noul", instructions: "Is it explicit?", criteria: { true: "yes", false: "no" } },
      urgency: { type: "score", instructions: "How urgent?", criteria: ["whenever", "today", "now"] },
    },
  };

  it("sends the free decider down the schema road, not the Decisions API", () => {
    expect(isSchemaDecider(FREE_DECIDER)).toBe(true);
    expect(isSchemaDecider(JEV)).toBe(false);
  });

  it("turns every question type into a schema the model cannot answer outside", () => {
    const body = schemaDecisionBody(req) as Record<string, any>;
    const props = body.response_format.json_schema.schema.properties.answers.properties;
    expect(body.model).toBe(FREE_DECIDER);
    expect(body.temperature).toBe(0);
    // Measured: thinking on took 9.6s and 462 reasoning tokens for the same answer.
    expect(body.reasoning).toEqual({ enabled: false });
    expect(props.lane.properties.choice.enum).toEqual(["build", "chat", "remember"]);
    expect(Object.keys(props)).toEqual(["lane", "explicit", "urgency"]);
    // Every option's meaning reaches the prompt, or the enum is a guessing game.
    expect(String(body.messages[1].content)).toContain("asks for software");
  });

  it("reads a good answer into the same result every caller already handles", () => {
    const out = readSchemaDecision(
      JSON.stringify({ answers: { lane: { choice: "build", confidence: 0.95 }, explicit: { yes: 0.02 }, urgency: { score: 1, confidence: 0.6 } } }),
      req.questions,
      { model: FREE_DECIDER, ms: 1200 },
    );
    expect(confidentChoice(out, "lane")).toBe("build");
    expect(yesNo(out, "explicit")).toBe("no");
    expect(out.answers.urgency).toEqual({ type: "score", score: 1, confidence: 0.6 });
    expect(out.cost).toBe(0);
  });

  it("drops an option nobody offered rather than trusting it", () => {
    const out = readSchemaDecision(
      JSON.stringify({ answers: { lane: { choice: "delete_everything", confidence: 1 } } }),
      req.questions,
    );
    expect(out.answers.lane).toBeUndefined();
    expect(confidentChoice(out, "lane")).toBeNull();
  });

  it("drops an answer to a question that was never asked", () => {
    const out = readSchemaDecision(JSON.stringify({ answers: { whoAsked: { yes: 1 } } }), req.questions);
    expect(Object.keys(out.answers)).toEqual([]);
  });

  it("digs the object out of a reply wrapped in prose, and gives up quietly on junk", () => {
    const wrapped = readSchemaDecision('Sure! {"answers":{"explicit":{"yes":0.9}}} hope that helps', req.questions);
    expect(yesNo(wrapped, "explicit")).toBe("yes");
    expect(readSchemaDecision("no idea", req.questions).answers).toEqual({});
    expect(readSchemaDecision("", req.questions).answers).toEqual({});
  });

  it("clamps a score to the scale it was given", () => {
    const out = readSchemaDecision(JSON.stringify({ answers: { urgency: { score: 99, confidence: 2 } } }), req.questions);
    expect(out.answers.urgency).toEqual({ type: "score", score: 2, confidence: 1 });
  });

  it("offers the free decider in the catalogue, as a free one that sees pictures", () => {
    const free = decisionModel(FREE_DECIDER)!;
    expect(free.price).toBe("Free");
    expect(free.images).toBe(true);
    expect(free.types).toEqual(["choice", "noul", "score"]);
  });
});
