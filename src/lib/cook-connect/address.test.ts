import { describe, expect, it } from "vitest";
import { addressOf, hrefFor, routeOf, type AddressRoute } from "./address";

const every: AddressRoute[] = [
  { page: "discover" }, { page: "explore" }, { page: "feed" }, { page: "settings" },
  { page: "profile", userId: "6f1c2d1e-0000-4000-8000-000000000001" }, { page: "cookbooks" },
  { page: "cookbook", id: "b1" }, { page: "recipe", id: "house:shakshuka", cookbookId: "house" },
  { page: "new-recipe", cookbookId: "b1" }, { page: "new-cookbook" }, { page: "play" },
  { page: "spades", matchId: "m1" }, { page: "chess", matchId: "m2" }, { page: "leaderboards" },
  { page: "journal" }, { page: "group", id: "g1" }, { page: "shared" },
];

describe("an address for every screen", () => {
  it("round-trips all seventeen screens", () => {
    for (const route of every) {
      expect(routeOf(new URLSearchParams(addressOf(route)))).toEqual(route);
    }
  });

  it("names nothing when there is no v, or when v is unknown or its id is missing", () => {
    expect(routeOf(new URLSearchParams(""))).toBeNull();
    expect(routeOf(new URLSearchParams("v=nope"))).toBeNull();
    expect(routeOf(new URLSearchParams("v=recipe&id=x"))).toBeNull();
    expect(routeOf(new URLSearchParams("v=cookbook&id=<script>"))).toBeNull();
  });

  it("keeps other query keys and swaps only its own", () => {
    const href = hrefFor({ page: "explore" }, "https://x.test/apps/cook-connect?share=abc&v=recipe&id=r&book=b");
    expect(href).toBe("/apps/cook-connect?share=abc&v=explore");
  });
});
