import { describe, expect, it } from "vitest";
import { canonicalUrl, domainOf, faviconUrl, isWebUrl, nameFromDomain, urlKey, urlsInText } from "./urlKey";

describe("urlKey", () => {
  it("collapses the three ways the same site gets pasted", () => {
    const a = urlKey("https://www.acme-print.com/posters/?utm_source=mail&utm_campaign=spring");
    const b = urlKey("acme-print.com/posters");
    const c = urlKey("http://ACME-PRINT.com/posters/#gallery");
    expect(a).toBe("acme-print.com/posters");
    expect(b).toBe(a);
    expect(c).toBe(a);
  });

  it("keeps parameters that choose the page, and sorts them", () => {
    expect(urlKey("https://shop.com/p?b=2&a=1")).toBe("shop.com/p?a=1&b=2");
    expect(urlKey("https://shop.com/p?id=9&fbclid=xyz")).toBe("shop.com/p?id=9");
  });

  it("keeps the key usable as a URL, so a space never survives in one", () => {
    const key = urlKey("https://alibaba.com/trade/search?keywords=poster+frames");
    expect(key).toBe("alibaba.com/trade/search?keywords=poster%20frames");
    expect(key).not.toContain(" ");
    // And the round trip still points at the same page.
    expect(new URL(canonicalUrl(key)).searchParams.get("keywords")).toBe("poster frames");
  });

  it("treats two genuinely different pages as different sites", () => {
    expect(urlKey("https://a.com/one")).not.toBe(urlKey("https://a.com/two"));
    expect(urlKey("https://a.com")).not.toBe(urlKey("https://b.com"));
  });

  it("refuses anything that is not a website", () => {
    for (const bad of ["", "   ", "not a url", "mailto:me@x.com", "data:text/html,hi", "javascript:alert(1)", "http://localhost:3000/x", "http://127.0.0.1", "file:///c:/x.html", "myserver/path"]) {
      expect(urlKey(bad), bad).toBe("");
      expect(isWebUrl(bad), bad).toBe(false);
    }
  });

  it("keeps a non-standard port, because that is a different service", () => {
    expect(urlKey("https://box.example.com:8443/panel")).toBe("box.example.com:8443/panel");
    expect(urlKey("https://box.example.com:443/panel")).toBe("box.example.com/panel");
  });

  it("gives back something openable", () => {
    expect(canonicalUrl("www.acme-print.com/posters/")).toBe("https://acme-print.com/posters");
    expect(canonicalUrl("nonsense")).toBe("");
  });

  it("reads the domain and a human name out of it", () => {
    expect(domainOf("https://www.Acme-Print.com/x")).toBe("acme-print.com");
    expect(nameFromDomain("https://acme-print.com/x")).toBe("Acme Print");
    expect(nameFromDomain("https://shop.bulk-frames.co.uk")).toBe("Bulk Frames");
    expect(faviconUrl("https://acme.com")).toContain("acme.com");
    expect(faviconUrl("nonsense")).toBe("");
  });
});

describe("urlsInText", () => {
  it("finds links written inside a note, punctuation and all", () => {
    const text = `Ordered frames from https://bulkframes.com/wholesale, and the backup is www.framesupply.co.uk.
See also [the quote](https://bulkframes.com/wholesale?utm_source=pdf) — same place.`;
    expect(urlsInText(text)).toEqual([
      "https://bulkframes.com/wholesale",
      "www.framesupply.co.uk",
    ]);
  });

  it("does not turn prose into websites", () => {
    expect(urlsInText("Call them, e.g. tomorrow. Ask about Node.js and the 3.5 release.")).toEqual([]);
    expect(urlsInText("email me at jack@example.com")).toEqual([]);
  });

  it("is empty for empty input", () => {
    expect(urlsInText("")).toEqual([]);
  });
});
