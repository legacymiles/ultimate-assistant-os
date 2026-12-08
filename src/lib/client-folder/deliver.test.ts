import { describe, expect, it } from "vitest";
import { blockingRecords, buildsClicks, clicksAsText, deliveryLine, deliveryProgress, deliverySteps, readBuildLog } from "./deliver";

const step = (facts: Parameters<typeof deliverySteps>[0], id: string) => deliverySteps(facts).find((s) => s.id === id)!;

describe("the eight steps", () => {
  it("start with nothing done and the repository as the one thing to press", () => {
    const steps = deliverySteps({});
    expect(deliveryProgress(steps).done).toBe(0);
    expect(deliveryProgress(steps).next?.id).toBe("repo");
    expect(deliveryLine(steps)).toContain("Create the repository");
  });

  it("do NOT call the code pushed when the repo holds only the README it was created with", () => {
    // This is the bug the fileCount field exists for: creating a repository
    // writes a README, so "is there a commit" went green with no site in it.
    const readmeOnly = step({ repo: "me/glow-spa", commit: "abc1234", fileCount: 1 }, "pushed");
    expect(readmeOnly.state).toBe("ready");
    expect(readmeOnly.detail).toContain("only the README");

    const real = step({ repo: "me/glow-spa", commit: "abc1234", fileCount: 94 }, "pushed");
    expect(real.state).toBe("done");
  });

  it("say out loud that connecting the repo to Cloudflare is the one step with no API", () => {
    const s = step({ repo: "me/x", accountId: "acc" }, "builds");
    expect(s.doer).toBe("browser");
    expect(s.state).toBe("ready");
    expect(s.action).toBe("Show me the clicks");
    // Every other step is something the website itself can do with the PC off.
    expect(deliverySteps({}).filter((x) => x.doer === "browser")).toHaveLength(1);
  });

  it("block the domain on the DNS rows rather than letting Cloudflare refuse it later", () => {
    const facts = {
      repo: "me/x",
      accountId: "acc",
      worker: "glow",
      deployments: 2,
      domain: "glowspa.com",
      zoneId: "z1",
      blockingRecords: [{ id: "r1", type: "A", name: "glowspa.com", content: "76.76.21.21" }],
    };
    expect(step(facts, "dns").state).toBe("blocked");
    expect(step(facts, "dns").action).toContain("Delete");
    const domain = step(facts, "domain");
    expect(domain.state).toBe("waiting");
    expect(domain.why).toContain("refuses the domain");
    expect(deliveryLine(deliverySteps(facts))).toContain("stuck on");
  });

  it("let the domain through once the zone is clear and something is deployed", () => {
    const facts = { repo: "me/x", accountId: "acc", worker: "glow", deployments: 2, domain: "glowspa.com", zoneId: "z1", blockingRecords: [] };
    expect(step(facts, "dns").state).toBe("done");
    expect(step(facts, "domain").state).toBe("ready");
  });

  it("never call a site live until it actually answered 200", () => {
    const attached = { domain: "glowspa.com", domainAttached: true, accountId: "a", worker: "w", deployments: 1, zoneId: "z", blockingRecords: [] };
    expect(step(attached, "live").state).toBe("ready");
    expect(step({ ...attached, liveStatus: 522 }, "live").state).toBe("ready");
    expect(step({ ...attached, liveStatus: 522 }, "live").detail).toContain("522");
    expect(step({ ...attached, liveStatus: 200 }, "live").state).toBe("done");
  });

  it("report a failed build as blocked, with the log as the thing to read", () => {
    const facts = { repo: "me/x", accountId: "a", worker: "w", buildsConnected: true, lastBuild: { status: "failed", said: "total sourcemap size is too large" } };
    const s = step(facts, "deployed");
    expect(s.state).toBe("blocked");
    expect(s.action).toBe("Read the build log");
    expect(s.detail).toContain("sourcemap");
  });
});

describe("the records that block a custom domain", () => {
  const rows = [
    { id: "a1", type: "A", name: "glowspa.com", content: "76.76.21.21" },
    { id: "c1", type: "CNAME", name: "www.glowspa.com", content: "cname.vercel-dns.com" },
    { id: "m1", type: "MX", name: "glowspa.com", content: "aspmx.l.google.com" },
    { id: "t1", type: "TXT", name: "glowspa.com", content: "v=spf1 include:_spf.google.com ~all" },
    { id: "o1", type: "A", name: "shop.glowspa.com", content: "1.2.3.4" },
    { id: "w1", type: "CNAME", name: "glowspa.com", content: "glow.jarvis.workers.dev" },
  ];

  it("names the old host's A and CNAME at the apex and on www, and nothing else", () => {
    const found = blockingRecords(rows, "www.glowspa.com");
    expect(found.map((r) => r.id).sort()).toEqual(["a1", "c1"]);
  });

  it("never names an MX or TXT record — those are the client's email", () => {
    const found = blockingRecords(rows, "glowspa.com");
    expect(found.some((r) => r.type === "MX" || r.type === "TXT")).toBe(false);
  });

  it("leaves a record Cloudflare is already serving this site from alone", () => {
    expect(blockingRecords(rows, "glowspa.com").some((r) => r.id === "w1")).toBe(false);
  });

  it("leaves an unrelated subdomain alone", () => {
    expect(blockingRecords(rows, "glowspa.com").some((r) => r.id === "o1")).toBe(false);
  });

  it("finds nothing when there is no domain to judge against", () => {
    expect(blockingRecords(rows, "")).toEqual([]);
  });
});

describe("the hand-over", () => {
  it("keeps the two traps that have already cost time", () => {
    const text = clicksAsText(buildsClicks({ accountId: "acc1", repo: "me/glow-spa", worker: "glow" }));
    // The dialog asks for the subdomain alone.
    expect(text).toContain("SUBDOMAIN");
    // And Cloudflare refuses while an externally managed record is there.
    expect(text).toContain("externally managed");
    // Never offer to delete the client's email to make a domain attach.
    expect(text).toContain("Never touch MX or TXT");
    expect(text).toContain("acc1");
  });

  it("still gives a usable path before an account is connected", () => {
    const clicks = buildsClicks({});
    expect(clicks.length).toBeGreaterThan(3);
    expect(clicks[0].where).toContain("dash.cloudflare.com");
  });
});

describe("the build log, read for the owner", () => {
  it("names the source-map limit, which is the one no dry run catches", () => {
    const read = readBuildLog({
      status: "failed",
      lines: ["▲ Bundling...", "Error: Your Worker's source maps exceed the 60 MiB limit", "Build failed"],
    });
    expect(read.why).toContain("60 MiB");
    expect(read.fix).toContain("source maps off");
    // The matched line comes first, so the owner reads the reason before the noise.
    expect(read.lines[0]).toContain("source maps exceed");
  });

  it("does not invent a cause it cannot see, and shows the end of the log instead", () => {
    const read = readBuildLog({ status: "failed", lines: ["step one", "step two", "it stopped"] });
    expect(read.why).toBe("");
    expect(read.headline).toContain("does not name a cause");
    expect(read.lines).toContain("it stopped");
  });

  it("says plainly when a failed build kept no log at all", () => {
    const read = readBuildLog({ status: "failed", lines: [] });
    expect(read.headline).toContain("kept no log");
    expect(read.lines).toEqual([]);
  });

  it("stays quiet about fixes when the build succeeded", () => {
    const read = readBuildLog({ status: "success", lines: ["Uploaded", "Deployed"] });
    expect(read.why).toBe("");
    expect(read.fix).toBe("");
    expect(read.headline).toContain("finished");
  });
});
