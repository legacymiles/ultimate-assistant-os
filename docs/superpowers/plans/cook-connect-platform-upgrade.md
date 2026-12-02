# Cook Connect — platform upgrade plan

Started 2026-12-02. Source brief: the owner's "Cook Connect — complete platform upgrade" prompt.
App record: `docs/apps/cook-connect.md`. Depth: **commercial** (signed-in users, a server, other people).

## Named bar

**NYT Cooking's recipe page + Pinterest's discovery grid**, with Instacart's hosted cart as the
checkout. Every stage is scored against that pairing.

## What the audit found (2026-12-02, `main` = `origin/main`)

| Area | Today | Consequence for the plan |
|---|---|---|
| Shape | One client component (`CookConnect.tsx`) with an in-memory route stack. Two halves: **Cookbook** (cookbooks, recipes, journal, groups) and **Connect** (spades, chess, video tables, leaderboards) | Connect stays as it is, holo table included. The redesign is the Cookbook half plus the shared shell |
| URLs | None. Every screen lives at `/apps/cook-connect`, so no recipe, cookbook or holiday page can be linked to | Mirror the route into `?view=…&id=…` so Share, holiday pages and Instacart's back-link work |
| Data | Supabase schema `cook` (profiles, follows, cookbooks, recipes, cookbook_saves, cookbook_shares, activity, matches, games, messages, journal, groups), all with RLS. Legacy duplicates in `public.*` from Cookbook Genie are not read by this app | Extend `cook`, never `public`. All changes additive: new nullable columns and new tables, no data touched |
| Recipes | Belong to exactly one cookbook. Ingredients are JSON `{name, amount: string, unit}`. Categories are free `tags`. No cuisine, difficulty, method, diet, nutrition, video or status columns | Add those columns, plus a parser that turns `amount` + `unit` into a number and a canonical unit on read (no rewrite of stored rows) |
| Saving | Only whole cookbooks can be saved. Personal 1–10 ranks live in localStorage | Add `cookbook_items` so a cookbook can hold other people's recipes by reference, with order |
| Demo mode | Without Supabase keys, a generic PostgREST shim over localStorage (`local/db.ts`) runs everything | New tables work there for free. Server-only features say plainly what key they need |
| AI | `POST /api/cook-connect/recipe` (draft / revise) through `src/lib/ai/provider.ts`, with a heuristic fallback. Importer handles links, photos and videos (`compose.ts`, `found.ts`) | Reuse the provider. The assistant gets real tools over the same tables |
| Roles | None. Profile rows are self-editable, so a `role` column on them would let anyone promote themself | Separate `cook.staff` table, writable only by the service role, plus `cook.is_staff()` for policies |
| Access | The hub signs everyone in with Google before any `/apps/*` page loads | The community is hub accounts. Public reading of recipes without sign-in is out of scope unless the owner asks |
| Look | Dark ink-on-panel "ledger" (`cook-connect.css`), ember accent | Cookbook half moves to a warm editorial look (three coded mockups first, owner picks) |

## Instacart, as documented (read 2026-12-02)

- `POST https://connect.instacart.com/idp/v1/products/products_link` makes a **hosted** shopping-list
  or recipe page from line items `{name, display_text, line_item_measurements:[{quantity, unit}]}`.
  The response is only `products_link_url`. Dev host: `connect.dev.instacart.tools`.
- `GET /idp/v1/retailers?postal_code=&country_code=US|CA` lists stores: key, name and logo only.
- **No product search, prices, product images or in-app checkout is documented for partners.**
  Instacart matches products on its own page, and the user picks the store, reviews substitutions
  and checks out there.
- Key: apply at instacart.com/company/business/developers (about 30-40 days to a production key),
  then `INSTACART_API_KEY` and `INSTACART_ENV=development|production` go in the server env.

So the shopping list shows quantities, never invented prices or products. The provider interface
declares what each provider can do, so a provider with real search or pricing can fill those
columns later.

## Stages (each ships, is tested and is recorded before the next)

0. **Foundation.** Migration `cook_connect_platform` (recipe columns, `cookbook_items`,
   `recipe_reviews`, `made_this`, `occasions` + `occasion_recipes`, `featured_slots` for Meal of the Day
   and featured slots, `shopping_lists` + `shopping_list_items`, `staples`, `grocery_handoffs`,
   `staff`, `settings`, `api_failures`, search vector + indexes, RLS on every table). Types. The
   ingredient engine: parse, convert, scale, consolidate, all with tests. Grocery provider
   interface plus Instacart. URL deep links.
1. **Look and discovery.** ✅ Built 2026-12-02 — owner picked mockup 3 "Bold" (espresso
   "Today's Table" cover, orbiting ingredients, warm paper body), locked as the Cookbook side's
   direction. Carried to every screen the same day (pick 2 "Polished"): cover band on each screen,
   warm paper on the Cookbook side, floating React Bits Dock instead of the rail, and an address
   (`?v=…`) for every screen. Three coded mockups → owner's pick → editorial theme for the Cookbook
   half. New Discover home: Meal of the Day, breakfast/lunch/dinner/dessert of the day, featured,
   trending, new, cuisines, the collections (quick, budget, healthy, high-protein, comfort, family,
   copycat), cooking videos, featured cooks, and search with filters (name, ingredient, cuisine,
   course, time, difficulty, diet, method) in a masonry grid.
2. **Recipe page.** Cover, author, scalable servings, prep/cook/total time, difficulty, equipment,
   substitutions, notes, nutrition, video, reviews and ratings, Made This gallery and upload, Save
   to cookbook, Share (link), Print (print stylesheet), and a step-at-a-time **Cooking Mode** with
   timers and wake lock.
3. **Smart grocery.** Shop Ingredients from one or many recipes → "what do you already have?"
   checklist (remembered staples, optional) → consolidated, editable list → extra items → save →
   send to Instacart (store picker from the retailers endpoint) → hosted checkout. Grocery
   section: current list, saved lists, lists by recipe.
4. **Cookbooks.** Add or remove anyone's recipe, drag to reorder, cover upload, public/private,
   share, browse public cookbooks, export as a printable PDF cookbook.
5. **Holidays.** Upcoming occasions computed from the calendar (Thanksgiving, Christmas, Super
   Bowl, Valentine's, Easter, Mother's/Father's Day, Fourth of July, Halloween, cookouts, birthdays,
   graduations, gatherings). One landing page each with the courses, community recipes, save the
   whole collection, an AI menu (guests, budget, preferences) and the menu sent to one shopping
   list.
6. **Community.** Profiles with favourite cuisines, recipes, videos, cookbooks, Made This photos
   and tips. Follow, comment, tips and modifications, cooking challenges, discover cooks.
7. **AI Cooking Assistant.** A tool-calling agent over real data: search, similar, scale,
   healthier or high-protein versions, substitutions, generate a recipe, build a menu, make a
   shopping list. Writes only after the user confirms. Plus photo → recipe and URL import
   (schema.org Recipe JSON-LD first, the existing importer second).
8. **Admin.** Staff-only: Meal of the Day (manual pick or automatic by rating, season and
   activity), featured recipes and cooks, occasions, categories, moderation queue, users, grocery
   provider status, failed API calls, AI settings.
9. **Gate.** 390 px and desktop screenshots, the design check, `web-design-guidelines`, a score
   against the named bar, then the app record updated.

## Decisions taken

- **House recipe library.** The discovery home needs real recipes on day one. A "Cook Connect
  Kitchen" staff account publishes a starter library of genuine recipes, labelled as house
  recipes, with food photography made locally on WanGP (Flux 2 Klein). The in-browser demo still
  starts empty (owner's earlier rule).
- **Video:** stored as a link (YouTube, Vimeo, or an uploaded file in Supabase Storage). No
  transcoding service.
- **PDF export:** a print-designed page the browser saves as PDF. No PDF server or paid service.
- **No pricing, pantry inventory or weekly meal planner.** The owner ruled these out, and Instacart
  does not provide prices.
