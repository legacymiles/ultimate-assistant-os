# Cook Connect

Route: `/apps/cook-connect` · Category: Apps · Live

Record reviewed: 2026-12-15

> **This file is the truth about this app.** Read it before changing the app and update it in the
> same commit. Everything above the "From the code" block is written by hand and kept; that block
> is rewritten from the code by `npm run apps:records`, and `npm run check:records` (part of
> `npm run verify`) fails when it is stale. Edit prompt: `npm run change-it -- cook-connect "what to change"`.

## What it does

A cookbook and a card table in one social app. Publish a cookbook, save the ones worth keeping, and search a directory of cooks by name, handle or city — then challenge any of them to spades or chess without leaving the page. A profile shows someone's cookbooks and their game record side by side, because here they are the same person. Two leaderboards keep score: players ranked on win rate, with a minimum-games qualifier so a 3–0 newcomer cannot top a 40–25 season, and cookbooks ranked by how many people have saved them. Every table carries text chat and in-app WebRTC video, and computer players fill any empty seat so a game never waits for a fourth. Recipes are drafted by AI from one sentence and then fully editable. Runs on its own Supabase schema, or entirely in the browser with no keys — where two tabs can genuinely play each other.

## Features

_Seeded from this app's edit log. Rewrite it into plain features the next time the app is edited, then set Record reviewed._

- **Every failed link download is written down** — Pasting a social link into "Add a recipe" now records the attempt whether it works or not: which site, which strategies ran, what each said, how long it took and whether this PC was asked. The owner sees it; so does Claude Code, through the connector. Nobody has to resend a link to report that an import failed.
- **Cookbook Genie and Pod Play Connect, merged** — A new app at /apps/cook-connect where a person's cookbooks and their game record are the same profile. Publish and save cookbooks, search a directory of cooks, and challenge any of them to spades or …
- **Playing out of turn is no longer a renig** — A renig is now only acting like you are out of a suit when you still hold it (off-suit while holding the led suit, or an early spade lead while holding other suits). Out-of-turn play is still allowed…
- **Spades video shows all four cameras at once, one bigger than the rest** — Video area is now a gallery of every seat: the big camera plus the other three always visible - Tap any camera (or a player's seat) to make it the big one; ✕ makes all four the same size - Laptop: bi…
- **Video chat on every seat at the spades table, one enlarged at a time** — Each player on video shows live on their own seat in place of their avatar - Only one video is ever big: tap a seat to enlarge it (or swap), tap again to shrink - The big video has its own space — th…
- **Spades plays like a real table — dealer rotation, shuffle & deal, team bids, no bags** — Hand sized to the screen so no card is cut off; bigger ranks and suits; bigger trick cards - Real order: left of the dealer bids first and leads, dealer bids last, deal passes left each hand; dealer …
- **Social feed, recipe filters and personal 1–10 ranks, profiles and settings** — Feed on both sides: recipes as photo posts with saves/follows/wins between, scroll-reveal, endless scroll, people to follow - Explore › Recipes and Cookbooks › My recipes: search by dish or main ingr…
- **Spades gets a four-colour deck, bigger hand, Place Bid, two-step card play and Next screens** — Each suit has its own colour on the cards (spades black, hearts red, diamonds blue, clubs green), set by the theme and editable in Game Play Design Styling - Your hand is much bigger and overlapped s…
- **Two apps in one — Cookbook / Connect switch with its own tabs, Explore and leaderboards** — A big Cookbook | Connect switch (top of the rail, and the phone header) splits Cook Connect into two halves on one account. Cookbook: Cookbooks, Explore, Journal, Boards. Connect: Play, Explore, Boar…
- **One video can give several recipes, bulk links/videos, keep or skip each** — A video showing separate dishes now comes back as one recipe per dish (components of one dish stay one recipe). Pasting a list of links or dropping in several videos reads each on its own, two at a t…
- **Holo table redesign, every hand held as a curved fan** — The spades table is rebuilt (taste-skill + webgl-trail-reveal): a tilted oval of WebGL felt on a dark stage, where the pointer paints a fading trail that scans glowing circuitry in, with a thin chrom…
- **Spades matchmaking with bots, merged with the cinematic spades; renig follows the owner's spec** — Matchmaking: "Play bots now" (you + a computer partner vs two computers) or "Find real players" (join the fullest waiting table, or open one). While waiting everyone at the table can chat and video. …
- **Renege rule and cinematic spades — every trick is a fight** — Renege house rule (on by default, switchable while bidding): off-suit plays are allowed with a two-tap confirm, every renege is logged, anyone on the other team can call it once it is provable (they …
- **A photo of your nan's card and "make it for six" belong in the same box** — Add a recipe was two tabs that could not see each other, so a picture of a dish with an instruction beside it had nowhere to go. It is now one tray: a link, up to six photos, a video and your own wor…
- **A Facebook link never reached the downloader** — The recipe importer resolved a pasted link with resolveSocialPost(), which only ever reads the page. Facebook shows an anonymous page fetch no video and often nothing at all, so every Facebook link d…
- **Every screen in the picked look, a floating dock instead of the rail, and an address for every screen** (2026-12-02, owner picked mockup 2 "Polished") — The side rail and the phone's bottom bar are gone. Navigation is React Bits' Dock (`fx/Dock.tsx`, copied unchanged from the registry; `CookDock.tsx` wraps it), floating bottom-middle: Discover, Cookbooks, Feed, Explore, Journal, Boards and You on the Cookbook side, Play, Feed, Explore, Boards and You on Connect. Only the icon under the pointer grows (46 → 74 px) with its name above, and an ember (Connect: blue) dot marks the current screen. It tucks away at the spades and chess tables until the pointer reaches the bottom edge. The top bar is an espresso band holding the wordmark, the Cookbook/Connect switch, Settings, Sign out and the Jarvis link. Every screen opens with a cover band (`PageHead` in `Columns.tsx`, portalled full width by the shell): a big DM Serif Display title with one word in ember italic ("Your *Cookbooks*", "Food *Journal*", "Your *Kitchen*", "Pick a *Game*"). The Cookbook side is warm paper with soft-shadow cards, pill tabs and serif section heads (`editorial.css`); Connect keeps its dark holo canvas, with a navy band and dock. **Addresses**: every screen has its own link (`?v=explore`, `?v=recipe&id=…&book=…`; `src/lib/cook-connect/address.ts`, tested), so screens can be shared, reloaded and checked; a link beats the "open on" setting.
- **Discover — the Cookbook side's new home, a food-magazine cover called "Today's Table"** (2026-12-02, owner picked mockup 3 "Bold") — Espresso cover with the Meal of the Day plate in the middle and its ingredients orbiting it (Magic UI Orbiting Circles, ported to `fx/OrbitingCircles.tsx`). Story and facts on the left; View recipe, Save to a cookbook and Shop the ingredients on the right. Breakfast, Lunch, Dinner and Dessert of the day overlap the cover's edge, then a warm-paper page: search (reads "chicken and rice" as ingredients and ranks dishes using both first), filters for course, cuisine, time, difficulty, diet and method, Featured this week as a masonry grid, Trending (only once people have really saved or made something), Recently added, the next holiday with a live countdown, popular cuisines, seven collections (quick, budget, healthy, high-protein, comfort, family, copycats), cooking videos when any exist, and featured cooks. Meal of the Day rotates daily from the best in-season dishes and never repeats yesterday's; a staff pick for the day wins (`src/lib/cook-connect/discover.ts`, tested). **House library**: 20 complete recipes from Cook Connect Kitchen (`house/recipes.ts`) with food photos drawn locally on WanGP Flux 2 Klein (`public/cook-connect/house/*.webp`). They show no invented ratings or counts and open on the recipe page read-only. **Shop Ingredients** (`discover/ShopSheet.tsx`): tick what you already have (remembered on this device if you want), get one combined list, edit amounts, remove lines, add anything else, then copy, print or send it to Instacart. **Save to a cookbook** (`discover/SaveSheet.tsx`) copies the recipe into one of your cookbooks, or a new one. Fonts: DM Serif Display + DM Sans, served from the repo.
- **Platform upgrade, stage 0: the foundation for discovery, holidays, Made This and Smart Grocery** (2026-12-02) — Plan: `docs/superpowers/plans/cook-connect-platform-upgrade.md`. Additive migration `20261202000000_cook_connect_platform.sql` (recipe cuisine/course/difficulty/diets/collections/nutrition/video/status columns with full-text search; staff, settings, featured slots, occasions, cookbook items, reviews, Made This, challenges, shopping lists, staples, preferences, grocery handoffs, failed-call log; a `cook-media` bucket where each person writes only their own folder). Ingredient engine (`src/lib/cook-connect/grocery/ingredients.ts`): reads amounts like "1 1/2" and "2-3", converts spoons, cups and weights, and merges the same ingredient across recipes — 2 cups + 1 cup of milk is 3 cups. Grocery providers (`grocery/providers.ts`) with Instacart on its two documented endpoints: `products_link` for a hosted list and `retailers` for nearby stores. Instacart returns no prices or product data to partners, so none are shown. `/api/cook-connect/grocery` sends a saved list and reuses the link while the list is unchanged.
- **Pasted Pinterest links import; YouTube and Instagram say what really happened** (2026-12-09) — yt-dlp is a program, and Cloudflare Workers run no programs, so on the deployed site every yt-dlp attempt has always been a dead end ("The child_process.execFile method is not implemented", confirmed in the real runtime). Pinterest now has a route that needs nothing but fetch: a video pin's page carries its own mp4, read from its schema.org VideoObject first and its inline rendition list second, because Pinterest serves the same pin in two unrelated page shapes at random and reading only one of them fails about one request in three. A pin with no video of its own (an image pin, or one that merely links to a YouTube short) falls through quietly instead of erroring. YouTube gets its own player endpoint, which is plain fetch — it serves some videos and answers a bot check for most, and when it refuses the trail carries YouTube's own words instead of a vague failure. Instagram has no keyless route at all: signed out, its post page and both embed addresses answer with the same app shell and nothing about the post, so its message now says that rather than telling the owner to sign in to something that would not help here. Measured end to end inside the deployed runtime; the numbers are in the headers of `src/lib/social-import/pinterest.ts` and `youtubePlayer.ts`.
- **"Add a recipe" asks your PC for the video instead of giving up** (2026-12-15) — The owner reported social links failing about four times in five across every app that takes one. Measured that day, on their own failing link (a PUBLIC Facebook reel): all three of Facebook's keyless page routes — `/reel/<id>/`, `/watch/?v=`, `plugins/video.php`, all three of which were serving the video on 2026-12-09 — answered with an app shell and no video, while the helper on their PC downloaded the same reel in 6.7 seconds signed in to nothing. So the server was never going to get it, and the error it showed ("get it with your PC") named a button that did not exist on this screen. A read of a Facebook or Instagram link now asks this PC FIRST (`pc.first(platform)` in `src/lib/social-import/usePcVideo.ts`), before spending a minute failing through dead routes; any read the server could not finish asks it once afterwards and re-reads the link with the file attached. The file goes into the same `videoDataUrl` an uploaded video uses, so from there the read is identical to one the cook uploaded by hand. The row says which step it is on ("Getting the video with your PC…"), because a PC download takes seconds longer and silence reads as a hang. TikTok, X, YouTube and Pinterest keep the server route — `tikwm.com` and `api.fxtwitter.com` were verified alive the same day and are instant. Rules and measurements: `src/lib/social-import/pcVideo.ts`.
- **A way back to Jarvis** — A link in the top bar, beside Start a game. It is an anchor rather than an internal route, because it leaves the app rather than moving inside it, and it follows the arrow-plus-destination shape the …

## Must keep working

_The flows a user would notice breaking. Sign-in, data rules, routes and keys are listed from the code below by themselves._

- Pasting a link that cannot be downloaded must still leave an editable recipe plus an honest note — never a dead end and never a 500.
- Recording a download attempt must never be able to fail the download itself; the log is best-effort by design.
- The Connect half (spades with renig rules, chess, matchmaking with bots, table chat and video) is untouched by the platform upgrade and must keep working exactly as before.
- Merging a shopping list never drops an ingredient. Amounts that cannot be added together (cloves and tablespoons of garlic) stay side by side on one line.
- No price, product or store stock is ever shown unless a provider actually returned it.
- The six Facebook share links the owner pasted on 2026-12-09 all download AND arrive with their
  caption: `share/r/1Bg6XG9d7v`, `1WPK3mAixK`, `1A46dND9Wt`, `share/v/1BFBwgwF8m`, `19sJ99gopn`,
  `1DfGBX35MK`. Facebook changes these pages often, so the routes that still work are written out
  in the header of `src/lib/social-import/facebook.ts` with the date they were measured — on the
  laptop and inside the real `workerd` runtime. Re-measure there before changing the order.
- "Sign in to Facebook" is only ever said when Facebook actually answered with its login wall.
  yt-dlp cannot run on the deployed Worker at all, and that must never be reported as a login wall.
- The Cookbook side opens on Discover. The floating dock keeps Discover, Cookbooks, Feed, Explore, Journal, Boards and You reachable (Connect: Play, Feed, Explore, Boards, You), and the top bar keeps the Cookbook/Connect switch, Settings, Sign out and the link back to Jarvis.
- Only one dock icon grows at a time, and the dock never covers your hand at the card table.
- Every screen's address opens that screen; Back from a linked screen leads home; a share link (`?share=`) still works alongside it.
- Meal of the Day changes at the viewer's midnight, never repeats the day before, and a staff pick for the day always wins.
- Shop Ingredients works with no grocery key: the checklist, the combined list, Copy and Print all work, and Shop on Instacart explains what's missing instead of failing.
- House recipes never show ratings, saves or "made this" numbers unless real people created them.
- A pasted Pinterest video pin imports: the mp4, the pin's text with its line breaks, and the
  creator's name. Both of Pinterest's page shapes must work — a parser that reads only
  `video_list`/`V_720P` and not `videoList`/`v720P` fails intermittently while looking fine in
  tests.
- A pin with no video of its own, and a YouTube or Instagram link that cannot be downloaded, never
  claim the wrong reason. "Sign in" is said only where a login wall was actually seen.
- A pasted Facebook or Instagram link reaches this PC's helper when it is running, and the recipe
  comes back with the video read. It must never tell the cook to "get it with your PC" without
  either doing it or naming the button that starts the helper.
- One read asks the PC at most once, so a failing link cannot loop. Pressing "Try again" lifts
  that, because it is usually pressed BECAUSE the helper was just started.

## Requested, not built yet

Platform upgrade stages 2–9 (see the plan; stage 1, Discover, is built): admin control of Meal of the Day, recipe page 2.0 with Cooking Mode, the Shop Ingredients flow and Grocery section, cookbooks 2.0 with PDF export, holiday pages with AI menus, community and challenges, the AI Cooking Assistant, the admin panel. Instacart goes live once `INSTACART_API_KEY` is set.

<!-- code:start -->
## From the code

_Rewritten by `npm run apps:records` from the source — do not edit by hand. `npm run check:records` fails when it is out of date._

### Where it lives

- Page `/apps/cook-connect` — owner's sign-in
- `src/app/api/cook-connect/`
- `src/components/cook-connect/`
- `src/lib/cook-connect/`

### Sign-in & who can use it

- Account sign-up — `src/components/cook-connect/views/AuthView.tsx`
- Email + password sign-in — `src/components/cook-connect/views/AuthView.tsx`, `src/lib/cook-connect/local/index.ts`
- Google sign-in (OAuth redirect) — `src/components/cook-connect/views/AuthView.tsx`
- Needs a signed-in user (requireUser / auth.getUser) — `src/app/api/cook-connect/account/route.ts`, `src/app/api/cook-connect/grocery/route.ts`

### Server routes

| Methods | Route | Who can call it |
|---|---|---|
| DELETE | `/api/cook-connect/account` | owner's sign-in |
| GET POST | `/api/cook-connect/grocery` | owner's sign-in |
| POST | `/api/cook-connect/recipe` | owner's sign-in |

### Data & database rules

- Table `activity` (cook.activity) · RLS on — used in `src/lib/cook-connect/social.ts`
  - policy cook.activity · activity_read — for select using (true)
  - policy cook.activity · activity_write — for insert with check (actor_id = auth.uid())
- Table `api_failures` (cook.api_failures) · RLS on — used in `src/app/api/cook-connect/grocery/route.ts`
  - policy cook.api_failures · api_failures_read — for select using (cook.is_staff())
- Table `chess_games` (cook.chess_games) · RLS on — used in `src/lib/cook-connect/hooks/useChess.ts`, `src/lib/cook-connect/matches.ts`
  - policy cook.chess_games · chess_read — for select using (true)
  - policy cook.chess_games · chess_update — for update using ( cook.is_seated(match_id) or white_id is null or black_id is null )
  - policy cook.chess_games · chess_write — for insert with check ( exists (select 1 from cook.matches m where m.id = match_id and m.created_by = auth.uid()) )
- Table `cookbook_saves` (cook.cookbook_saves) · RLS on — used in `src/lib/cook-connect/social.ts`
  - policy cook.cookbook_saves · saves_delete — for delete using (user_id = auth.uid())
  - policy cook.cookbook_saves · saves_read — for select using (true)
  - policy cook.cookbook_saves · saves_write — for insert with check (user_id = auth.uid())
- Table `cookbook_shares` (cook.cookbook_shares, public.cookbook_shares) · RLS on — used in `src/lib/cook-connect/shares.ts`
  - policy cook.cookbook_shares · shares_delete — for delete using (shared_by = auth.uid())
  - policy cook.cookbook_shares · shares_read — for select using (shared_by = auth.uid() or shared_with_user_id = auth.uid())
  - policy cook.cookbook_shares · shares_write — for insert with check ( shared_by = auth.uid() and exists (select 1 from cook.cookbooks c where c.id = cookbook_id and c.owner_id = auth.uid()) )
  - policy public.cookbook_shares · shares_delete — for delete using (shared_by = auth.uid())
  - policy public.cookbook_shares · shares_insert — for insert with check (auth.uid() = shared_by and public.is_cookbook_owner(cookbook_id, auth.uid()))
  - policy public.cookbook_shares · shares_select — for select using ( shared_by = auth.uid() or shared_with_user_id = auth.uid() or shared_with_email = (auth.jwt() ->> 'email') )
  - policy public.cookbook_shares · shares_update — for update using (shared_by = auth.uid()) with check (shared_by = auth.uid())
- Table `cookbooks` (cook.cookbooks, public.cookbooks) · RLS on — used in `src/components/cook-connect/discover/SaveSheet.tsx`, `src/components/cook-connect/views/CookbookView.tsx`, `src/components/cook-connect/views/NewCookbookView.tsx` +3 more
  - policy cook.cookbooks · cookbooks_delete — for delete using (owner_id = auth.uid())
  - policy cook.cookbooks · cookbooks_read — for select using ( privacy = 'public' or owner_id = auth.uid() or exists ( select 1 from cook.cookbook_shares s where s.cookbook_id = cookbooks.id and s.shared_with_user_id = auth.uid() and (s.expires_at is null or s.expires_at > now()) ) )
  - policy cook.cookbooks · cookbooks_update — for update using (owner_id = auth.uid())
  - policy cook.cookbooks · cookbooks_write — for insert with check (owner_id = auth.uid())
  - policy public.cookbooks · cookbooks_delete — for delete using (auth.uid() = owner_id)
  - policy public.cookbooks · cookbooks_insert — for insert with check (auth.uid() = owner_id)
  - policy public.cookbooks · cookbooks_select — for select using ( owner_id = auth.uid() or privacy = 'public' or public.can_view_cookbook(id, auth.uid()) )
  - policy public.cookbooks · cookbooks_update — for update using (auth.uid() = owner_id)
- Table `favorite_cities` (cook.favorite_cities, public.favorite_cities) · RLS on — used in `src/lib/cook-connect/journal.ts`
  - policy cook.favorite_cities · cities_delete — for delete using (user_id = auth.uid())
  - policy cook.favorite_cities · cities_read — for select using (true)
  - policy cook.favorite_cities · cities_update — for update using (user_id = auth.uid())
  - policy cook.favorite_cities · cities_write — for insert with check (user_id = auth.uid())
  - policy public.favorite_cities · favorite_cities_select — for select using (true)
- Table `favorite_dishes` (cook.favorite_dishes, public.favorite_dishes) · RLS on — used in `src/lib/cook-connect/journal.ts`
  - policy cook.favorite_dishes · dishes_own — for all using (user_id = auth.uid()) with check (user_id = auth.uid())
  - policy public.favorite_dishes · favorite_dishes_select — for select using (auth.uid() = user_id)
- Table `favorite_restaurants` (cook.favorite_restaurants, public.favorite_restaurants) · RLS on — used in `src/lib/cook-connect/journal.ts`
  - policy cook.favorite_restaurants · restaurants_delete — for delete using (user_id = auth.uid())
  - policy cook.favorite_restaurants · restaurants_read — for select using (true)
  - policy cook.favorite_restaurants · restaurants_update — for update using (user_id = auth.uid())
  - policy cook.favorite_restaurants · restaurants_write — for insert with check (user_id = auth.uid())
  - policy public.favorite_restaurants · favorite_restaurants_select — for select using (true)
- Table `featured_slots` (cook.featured_slots) · RLS on — used in `src/components/cook-connect/views/DiscoverView.tsx`
  - policy cook.featured_slots · featured_slots_read — for select using (true)
  - policy cook.featured_slots · featured_slots_write — for all using (cook.is_staff()) with check (cook.is_staff())
- Table `follows` (cook.follows, public.follows) · RLS on — used in `src/lib/cook-connect/account.ts`, `src/lib/cook-connect/social.ts`
  - policy cook.follows · follows_delete — for delete using (follower_id = auth.uid())
  - policy cook.follows · follows_read — for select using (true)
  - policy cook.follows · follows_write — for insert with check (follower_id = auth.uid())
  - policy public.follows · follows_delete — for delete using (auth.uid() = follower_id)
  - policy public.follows · follows_insert — for insert with check (auth.uid() = follower_id)
  - policy public.follows · follows_select — for select using (true)
- Table `grocery_handoffs` (cook.grocery_handoffs) · RLS on — used in `src/app/api/cook-connect/grocery/route.ts`
  - policy cook.grocery_handoffs · grocery_handoffs_own — for all using (owner_id = auth.uid()) with check (owner_id = auth.uid())
- Table `group_members` (cook.group_members) · RLS on — used in `src/lib/cook-connect/groups.ts`
  - policy cook.group_members · group_members_join — for insert with check (user_id = auth.uid())
  - policy cook.group_members · group_members_leave — for delete using (user_id = auth.uid())
  - policy cook.group_members · group_members_read — for select using (true)
- Table `groups` (cook.groups) · RLS on — used in `src/lib/cook-connect/groups.ts`
  - policy cook.groups · groups_delete — for delete using (created_by = auth.uid())
  - policy cook.groups · groups_read — for select using (is_active)
  - policy cook.groups · groups_update — for update using (created_by = auth.uid())
  - policy cook.groups · groups_write — for insert with check (created_by = auth.uid())
- Table `match_players` (cook.match_players) · RLS on — used in `src/lib/cook-connect/hooks/useChess.ts`, `src/lib/cook-connect/hooks/useSpades.ts`, `src/lib/cook-connect/matches.ts` +1 more
  - policy cook.match_players · match_players_delete — for delete using (user_id = auth.uid()::text)
  - policy cook.match_players · match_players_read — for select using (true)
  - policy cook.match_players · match_players_update — for update using (cook.is_seated(match_id))
  - policy cook.match_players · match_players_write — for insert with check ( user_id = auth.uid()::text or (is_bot and cook.is_seated(match_id)) )
- Table `matches` (cook.matches) · RLS on — used in `src/lib/cook-connect/hooks/useChess.ts`, `src/lib/cook-connect/hooks/useSpades.ts`, `src/lib/cook-connect/matches.ts` +1 more
  - policy cook.matches · matches_read — for select using (true)
  - policy cook.matches · matches_update — for update using (created_by = auth.uid() or cook.is_seated(id))
  - policy cook.matches · matches_write — for insert with check (created_by = auth.uid())
- Table `messages` (cook.messages) · RLS on — used in `src/components/cook-connect/views/ExploreView.tsx`, `src/lib/cook-connect/hooks/useMessages.ts`
  - policy cook.messages · messages_delete — for delete using (user_id = auth.uid())
  - policy cook.messages · messages_read — for select using ( (room not like 'dm:%' or room like '%' || auth.uid()::text || '%') and cook.is_group_member(room) )
  - policy cook.messages · messages_write — for insert with check ( user_id = auth.uid() and (room not like 'dm:%' or room like '%' || auth.uid()::text || '%') and cook.is_group_member(room) )
- Table `profiles` (cook.profiles, public.profiles) · RLS on — used in `src/app/api/cook-connect/account/route.ts`, `src/components/cook-connect/CookConnect.tsx`, `src/components/cook-connect/social/OnlineRail.tsx` +6 more
  - policy cook.profiles · profiles_read — for select using (true)
  - policy cook.profiles · profiles_update_own — for update using (id = auth.uid())
  - policy cook.profiles · profiles_write_own — for insert with check (id = auth.uid())
  - policy public.profiles · profiles_select — for select using (true)
  - policy public.profiles · profiles_update — for update using (auth.uid() = user_id)
  - policy public.profiles · profiles_upsert — for insert with check (auth.uid() = user_id)
- Table `recipes` (cook.recipes, public.recipes) · RLS on — used in `src/components/cook-connect/discover/SaveSheet.tsx`, `src/components/cook-connect/views/DiscoverView.tsx`, `src/components/cook-connect/views/RecipeEditorView.tsx` +2 more
  - policy cook.recipes · recipes_delete — for delete using ( exists (select 1 from cook.cookbooks c where c.id = recipes.cookbook_id and c.owner_id = auth.uid()) )
  - policy cook.recipes · recipes_read — for select using ( exists ( select 1 from cook.cookbooks c where c.id = recipes.cookbook_id and ( c.owner_id = auth.uid() or cook.is_staff() or ( recipes.status = 'published' and ( c.privacy = 'public' or exists ( select 1 from cook.cookbook_shares s where s.cookbook_id = c.id and s.shared_with_user_id = auth.uid() and (s.expires_at is null or s.expires_at > now()) ) ) ) ) ) )
  - policy cook.recipes · recipes_staff_update — for update using (cook.is_staff())
  - policy cook.recipes · recipes_update — for update using ( exists (select 1 from cook.cookbooks c where c.id = recipes.cookbook_id and c.owner_id = auth.uid()) )
  - policy cook.recipes · recipes_write — for insert with check ( author_id = auth.uid() and exists (select 1 from cook.cookbooks c where c.id = cookbook_id and c.owner_id = auth.uid()) )
  - policy public.recipes · recipes_delete — for delete using (public.is_cookbook_owner(cookbook_id, auth.uid()))
  - policy public.recipes · recipes_insert — for insert with check (public.is_cookbook_owner(cookbook_id, auth.uid()))
  - policy public.recipes · recipes_select — for select using (public.can_view_cookbook(cookbook_id, auth.uid()))
  - policy public.recipes · recipes_update — for update using (public.is_cookbook_owner(cookbook_id, auth.uid()))
- Table `shopping_list_items` (cook.shopping_list_items) · RLS on — used in `src/app/api/cook-connect/grocery/route.ts`
  - policy cook.shopping_list_items · shopping_list_items_own — for all using (exists (select 1 from cook.shopping_lists l where l.id = list_id and l.owner_id = auth.uid())) with check (exists (select 1 from cook.shopping_lists l where l.id = list_id and l.owner_id = auth.uid()))
- Table `shopping_lists` (cook.shopping_lists) · RLS on — used in `src/app/api/cook-connect/grocery/route.ts`
  - policy cook.shopping_lists · shopping_lists_own — for all using (owner_id = auth.uid()) with check (owner_id = auth.uid())
- Table `spades_games` (cook.spades_games) · RLS on — used in `src/lib/cook-connect/hooks/useSpades.ts`, `src/lib/cook-connect/matches.ts`
  - policy cook.spades_games · spades_read — for select using (true)
  - policy cook.spades_games · spades_update — for update using (cook.is_seated(match_id))
  - policy cook.spades_games · spades_write — for insert with check ( exists (select 1 from cook.matches m where m.id = match_id and m.created_by = auth.uid()) )
- Database function `redeem_cookbook_share` — `src/lib/cook-connect/shares.ts`
- Saved data `cook-connect:fx-level:v1` — `src/lib/cook-connect/hooks/useGameStyle.ts`
- Saved data `cook-connect:personal:v1` — `src/lib/cook-connect/personal.ts`
- Saved data `cook-connect:staples:v1` — `src/components/cook-connect/discover/ShopSheet.tsx`
- Saved data `game-play-design-styling:v1` — `src/lib/cook-connect/hooks/useGameStyle.ts`

### Keys & outside services

- `AI_MODEL` — `src/app/api/cook-connect/recipe/route.ts`
- `NEXT_PUBLIC_SUPABASE_URL` — `src/app/api/cook-connect/account/route.ts`, `src/app/api/cook-connect/grocery/route.ts`
- `NEXT_PUBLIC_TURN_CREDENTIAL` — `src/lib/cook-connect/hooks/useVideoCall.ts`
- `NEXT_PUBLIC_TURN_URL` — `src/lib/cook-connect/hooks/useVideoCall.ts`
- `NEXT_PUBLIC_TURN_USERNAME` — `src/lib/cook-connect/hooks/useVideoCall.ts`
- `SUPABASE_SERVICE_ROLE_KEY` — `src/app/api/cook-connect/account/route.ts`, `src/app/api/cook-connect/grocery/route.ts`
- AI calls through `src/lib/ai/provider.ts` — `src/app/api/cook-connect/recipe/route.ts`

### Tests

- `src/lib/cook-connect/address.test.ts`
- `src/lib/cook-connect/categories.test.ts`
- `src/lib/cook-connect/compose.test.ts`
- `src/lib/cook-connect/discover.test.ts`
- `src/lib/cook-connect/found.test.ts`
- `src/lib/cook-connect/gameStyle.test.ts`
- `src/lib/cook-connect/grocery/ingredients.test.ts`
- `src/lib/cook-connect/grocery/providers.test.ts`
- `src/lib/cook-connect/groups.test.ts`
- `src/lib/cook-connect/handLayout.test.ts`
- `src/lib/cook-connect/journal.test.ts`
- `src/lib/cook-connect/lobby.test.ts`
- `src/lib/cook-connect/rankShift.test.ts`
- `src/lib/cook-connect/renege.test.ts`
- `src/lib/cook-connect/sides.test.ts`
- `src/lib/cook-connect/spades.test.ts`
- `src/lib/cook-connect/stats.test.ts`
- `src/lib/cook-connect/tableTalk.test.ts`
- `src/lib/cook-connect/videoSeats.test.ts`
<!-- code:end -->
