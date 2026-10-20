import { describe, expect, it } from "vitest";
import { ddgResults, pageText, requestsIn, resultsMessage, safeUrl } from "./cloudStep";

describe("requestsIn", () => {
  it("reads searches and reads, de-duplicated and capped", () => {
    const r = requestsIn(
      "<search>free IT certs Columbus</search>\n<search>free IT certs Columbus</search><search>a</search><search>b</search><search>c</search><read>https://example.com/x</read><read>http://localhost:3000</read>",
    );
    expect(r.search).toEqual(["free IT certs Columbus", "a", "b"]);
    expect(r.read).toEqual(["https://example.com/x"]);
  });

  it("ignores requests once it has reported", () => {
    expect(requestsIn('<search>x</search><report>{"summary":"done"}</report>').search).toEqual([]);
  });
});

describe("safeUrl", () => {
  it("allows public web pages only", () => {
    expect(safeUrl("https://www.columbusstate.edu/page")).toBe(true);
    for (const bad of [
      "file:///etc/passwd",
      "http://127.0.0.1/",
      "http://169.254.169.254/latest/meta-data",
      "http://10.0.0.5/",
      "http://192.168.1.1",
      "http://intranet/",
      "https://user:pw@example.com",
      "http://[::1]/",
      "javascript:alert(1)",
    ]) {
      expect(safeUrl(bad), bad).toBe(false);
    }
  });
});

describe("pageText", () => {
  it("keeps the words, drops scripts and markup", () => {
    const t = pageText("<html><head><title>Free courses &amp; more</title><style>a{}</style></head><body><nav>menu</nav><h1>Google IT</h1><p>Free&nbsp;for Ohio residents.</p><script>x()</script></body></html>");
    expect(t).toContain("Free courses & more");
    expect(t).toContain("Google IT");
    expect(t).toContain("Free for Ohio residents.");
    expect(t).not.toMatch(/menu|x\(\)|a\{\}/);
  });
});

describe("ddgResults", () => {
  it("unwraps DuckDuckGo's redirect links and skips ads", () => {
    const html = `
      <div class="result results_links"><div class="result__body">
        <a rel="nofollow" class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fohiomeansjobs.ohio.gov%2Ftraining&amp;rut=abc">Ohio <b>training</b> programs</a>
        <a class="result__snippet" href="#">Free training for <b>Ohio</b> residents.</a>
      </div></div>
      <div class="result result--ad"><div class="result__body">
        <a class="result__a" href="https://duckduckgo.com/y.js?ad=1">Ad</a>
      </div></div>`;
    const hits = ddgResults(html);
    expect(hits).toHaveLength(1);
    expect(hits[0]).toEqual({ title: "Ohio training programs", url: "https://ohiomeansjobs.ohio.gov/training", snippet: "Free training for Ohio residents." });
  });
});

describe("resultsMessage", () => {
  it("tells the model when the last round is over", () => {
    const m = resultsMessage({ search: [{ q: "q", hits: [] }], read: [] }, true);
    expect(m).toContain("No results.");
    expect(m).toContain("last round");
  });
});
