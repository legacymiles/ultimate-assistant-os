// Every Cook Connect screen has its own address.
//
// The app is one page (/apps/cook-connect) with its own screen stack, so
// without this every screen shared one URL: nobody could link a friend to a
// recipe, a reload dropped you on the home screen, and no checker could open
// anything but the first screen. The screen now lives in the query string —
// `?v=recipe&id=…&book=…` — written on every move and read on load.
//
// Pure: the component only calls these two functions.

/** The same union as CookConnect's Route, kept here so this file has no React import. */
export type AddressRoute =
  | { page: "discover" }
  | { page: "explore" }
  | { page: "feed" }
  | { page: "settings" }
  | { page: "profile"; userId: string }
  | { page: "cookbooks" }
  | { page: "cookbook"; id: string }
  | { page: "recipe"; id: string; cookbookId: string }
  | { page: "new-recipe"; cookbookId: string }
  | { page: "new-cookbook" }
  | { page: "play" }
  | { page: "spades"; matchId: string }
  | { page: "chess"; matchId: string }
  | { page: "leaderboards" }
  | { page: "journal" }
  | { page: "group"; id: string }
  | { page: "shared" };

/** Query keys this file owns; anything else in the address (?share=…) is left alone. */
export const ADDRESS_KEYS = ["v", "id", "book"] as const;

const SIMPLE = new Set([
  "discover", "explore", "feed", "settings", "cookbooks", "new-cookbook", "play", "leaderboards", "journal", "shared",
]);

/** Ids are uuids, `house:<slug>` or `local-…` demo ids; nothing else gets into a route. */
const ID = /^[A-Za-z0-9:_-]{1,80}$/;

/** The query pairs for a screen. Home screens still get `v`, so the address always says where you are. */
export function addressOf(route: AddressRoute): Record<string, string> {
  switch (route.page) {
    case "profile": return { v: "profile", id: route.userId };
    case "cookbook": return { v: "cookbook", id: route.id };
    case "recipe": return { v: "recipe", id: route.id, book: route.cookbookId };
    case "new-recipe": return { v: "new-recipe", book: route.cookbookId };
    case "spades": return { v: "spades", id: route.matchId };
    case "chess": return { v: "chess", id: route.matchId };
    case "group": return { v: "group", id: route.id };
    default: return { v: route.page };
  }
}

/** The screen an address names, or null when it names none (or names one badly). */
export function routeOf(params: URLSearchParams): AddressRoute | null {
  const v = params.get("v");
  if (!v) return null;
  if (SIMPLE.has(v)) return { page: v } as AddressRoute;

  const id = params.get("id") ?? "";
  const book = params.get("book") ?? "";
  const ok = (s: string) => ID.test(s);
  switch (v) {
    case "profile": return ok(id) ? { page: "profile", userId: id } : null;
    case "cookbook": return ok(id) ? { page: "cookbook", id } : null;
    case "recipe": return ok(id) && ok(book) ? { page: "recipe", id, cookbookId: book } : null;
    case "new-recipe": return ok(book) ? { page: "new-recipe", cookbookId: book } : null;
    case "spades": return ok(id) ? { page: "spades", matchId: id } : null;
    case "chess": return ok(id) ? { page: "chess", matchId: id } : null;
    case "group": return ok(id) ? { page: "group", id } : null;
    default: return null;
  }
}

/** A full href for a screen, keeping any other query keys the address already has. */
export function hrefFor(route: AddressRoute, current: string): string {
  const url = new URL(current);
  for (const k of ADDRESS_KEYS) url.searchParams.delete(k);
  for (const [k, val] of Object.entries(addressOf(route))) url.searchParams.set(k, val);
  return `${url.pathname}${url.search}${url.hash}`;
}
