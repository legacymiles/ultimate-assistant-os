// Row shapes for the `cook` schema. These mirror supabase/migrations/*_cook_connect.sql
// and are the same shapes the local demo backend stores, so every view reads
// one set of types whichever backend is behind it.

export type GameKind = "spades" | "chess";
export type MatchStatus = "pending" | "live" | "done" | "abandoned";
export type SeatResult = "win" | "loss" | "draw";

export interface Profile {
  id: string;
  handle: string;
  display_name: string;
  avatar_url: string | null;
  bio: string | null;
  city: string | null;
  created_at: string;
  favorite_cuisines?: string[];
}

export interface Follow {
  id: string;
  follower_id: string;
  following_id: string;
  created_at: string;
}

export interface Cookbook {
  id: string;
  owner_id: string;
  title: string;
  description: string | null;
  cover_url: string | null;
  privacy: "public" | "private";
  created_at: string;
  updated_at: string;
}

export interface Ingredient {
  name: string;
  amount: string;
  unit: string;
}

export interface Step {
  step: number;
  text: string;
}

export interface Recipe {
  id: string;
  cookbook_id: string;
  author_id: string;
  title: string;
  description: string | null;
  ingredients: Ingredient[];
  instructions: Step[];
  tags: string[];
  image_url: string | null;
  prep_time: number | null;
  cook_time: number | null;
  servings: number;
  position: number;
  created_at: string;
  updated_at: string;
  // Added by the platform upgrade (20261202000000_cook_connect_platform.sql).
  // Optional because rows written before it, and the in-browser demo, lack them.
  cuisine?: string | null;
  course?: Course | null;
  difficulty?: Difficulty | null;
  methods?: string[];
  diets?: string[];
  collections?: string[];
  nutrition?: Nutrition | null;
  equipment?: string[];
  substitutions?: Substitution[];
  notes?: string | null;
  video_url?: string | null;
  source_url?: string | null;
  status?: "published" | "hidden" | "removed";
  is_house?: boolean;
  rating_avg?: number;
  rating_count?: number;
  made_count?: number;
  save_count?: number;
}

export type Course =
  | "breakfast" | "lunch" | "dinner" | "appetizer" | "side" | "dessert" | "snack" | "drink" | "main";
export type Difficulty = "easy" | "medium" | "hard";

export interface Nutrition {
  calories?: number;
  protein_g?: number;
  carbs_g?: number;
  fat_g?: number;
  fiber_g?: number;
  sugar_g?: number;
  sodium_mg?: number;
  /** Per serving unless this says otherwise. */
  basis?: string;
}

export interface Substitution {
  ingredient: string;
  swap: string;
  note?: string;
}

export interface CookbookItem {
  id: string;
  cookbook_id: string;
  recipe_id: string;
  position: number;
  added_at: string;
}

export interface RecipeReview {
  id: string;
  recipe_id: string;
  user_id: string;
  kind: "review" | "tip" | "modification" | "question";
  rating: number | null;
  body: string | null;
  status: "published" | "hidden";
  created_at: string;
  updated_at: string;
}

export interface MadeThis {
  id: string;
  recipe_id: string;
  user_id: string;
  photo_url: string;
  caption: string | null;
  changes: string | null;
  rating: number | null;
  challenge_id: string | null;
  status: "published" | "hidden";
  created_at: string;
}

export interface Challenge {
  id: string;
  title: string;
  blurb: string | null;
  hero_url: string | null;
  recipe_id: string | null;
  starts_at: string;
  ends_at: string | null;
  created_by: string;
  status: "published" | "hidden";
  created_at: string;
}

export type FeatureSlot =
  | "meal_of_day" | "breakfast" | "lunch" | "dinner" | "dessert" | "featured" | "featured_cook";

export interface Feature {
  id: string;
  slot: FeatureSlot;
  recipe_id: string | null;
  profile_id: string | null;
  for_date: string | null;
  position: number;
  note: string | null;
  created_by: string | null;
  created_at: string;
}

export interface Occasion {
  id: string;
  slug: string;
  name: string;
  blurb: string | null;
  hero_url: string | null;
  date_rule: string;
  month: number | null;
  day: number | null;
  accent: string | null;
  position: number;
  is_active: boolean;
  created_at: string;
}

export interface OccasionRecipe {
  occasion_id: string;
  recipe_id: string;
  course: "main" | "side" | "appetizer" | "dessert" | "drink" | "party" | "breakfast";
  tradition: "traditional" | "modern";
  position: number;
  added_by: string | null;
  approved: boolean;
  created_at: string;
}

export interface ShoppingListRecipe {
  recipe_id: string;
  title: string;
  servings: number;
}

export interface ShoppingList {
  id: string;
  owner_id: string;
  title: string;
  status: "active" | "saved" | "done";
  recipes: ShoppingListRecipe[];
  occasion_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface ShoppingListItem {
  id: string;
  list_id: string;
  name: string;
  key: string;
  quantity: number | null;
  unit: string | null;
  display: string;
  measurements: { quantity: number; unit: string }[];
  recipe_ids: string[];
  recipe_titles: string[];
  manual: boolean;
  checked: boolean;
  position: number;
  created_at: string;
}

export interface Staple {
  user_id: string;
  key: string;
  name: string;
  created_at: string;
}

export interface CookbookSave {
  id: string;
  cookbook_id: string;
  user_id: string;
  created_at: string;
}

export interface Match {
  id: string;
  game: GameKind;
  status: MatchStatus;
  created_by: string;
  /** Null while a table is still filling, or on a draw. */
  winner_id: string | null;
  /** Spades only: 1 or 2. */
  winning_team: number | null;
  is_public: boolean;
  created_at: string;
  updated_at: string;
  finished_at: string | null;
}

export interface MatchPlayer {
  id: string;
  match_id: string;
  /** For a computer seat this is `bot:<seat>` rather than a real user id. */
  user_id: string;
  seat: number;
  team: number | null;
  is_bot: boolean;
  result: SeatResult | null;
}

export interface SpadesGame {
  id: string;
  match_id: string;
  state: unknown;
  team1_score: number;
  team2_score: number;
  team1_bags: number;
  team2_bags: number;
  current_round: number;
  updated_at: string;
}

export interface ChessGame {
  id: string;
  match_id: string;
  white_id: string | null;
  black_id: string | null;
  fen: string;
  pgn: string;
  last_move: { from: string; to: string; san: string } | null;
  draw_offer: string | null;
  /** Set when the opponent is the computer, so we know to move for it. */
  bot_level: "easy" | "medium" | "hard" | null;
  result: string | null;
  end_reason: string | null;
  updated_at: string;
}

export interface Message {
  id: string;
  room: string;
  user_id: string;
  content: string;
  created_at: string;
}

export type ActivityKind =
  | "cookbook_published"
  | "cookbook_saved"
  | "recipe_added"
  | "match_won"
  | "followed"
  | "made_this"
  | "reviewed"
  | "challenge_created"
  | "recipe_saved";

export interface Activity {
  id: string;
  kind: ActivityKind;
  actor_id: string;
  /** The person or thing acted on: a cookbook id, a user id, a match id. */
  subject_id: string | null;
  /** Denormalised so the feed renders in one query. */
  summary: string;
  created_at: string;
}

/** A message decorated with its author for display. */
export interface ChatMessage extends Message {
  display_name: string;
  avatar_url: string | null;
}

/** Chat room keys. Kept in one place so both ends agree. */
export const rooms = {
  lounge: () => "lounge",
  match: (matchId: string) => `match:${matchId}`,
  /** Sorted so both people derive the same key. */
  dm: (a: string, b: string) => `dm:${[a, b].sort().join(":")}`,
  group: (groupId: string) => `group:${groupId}`,
};

export const isDmRoom = (room: string): boolean => room.startsWith("dm:");

export function dmPartner(room: string, me: string): string | null {
  if (!isDmRoom(room)) return null;
  const [a, b] = room.slice(3).split(":");
  return a === me ? b : a;
}

/* ── The food journal ──────────────────────────────────────────── */

export interface FavoriteCity {
  id: string;
  user_id: string;
  name: string;
  country: string | null;
  notes: string | null;
  created_at: string;
}

export interface FavoriteRestaurant {
  id: string;
  user_id: string;
  city_id: string;
  name: string;
  cuisine_type: string | null;
  rating: number | null;
  notes: string | null;
  created_at: string;
}

export interface FavoriteDish {
  id: string;
  user_id: string;
  restaurant_id: string | null;
  name: string;
  rating: number | null;
  notes: string | null;
  created_at: string;
}

/** One row of the per-city restaurant board, aggregated across everyone. */
export interface CityStanding {
  city: string;
  restaurants: RestaurantStanding[];
  fans: number;
}

export interface RestaurantStanding {
  name: string;
  city: string;
  cuisine: string | null;
  /** How many different people have it in their journal. */
  fans: number;
  avgRating: number;
}

/* ── Sharing ───────────────────────────────────────────────────── */

export interface CookbookShare {
  id: string;
  cookbook_id: string;
  shared_by: string;
  shared_with_user_id: string | null;
  shared_with_email: string | null;
  share_link_token: string;
  access_level: "view" | "copy";
  expires_at: string | null;
  created_at: string;
}

/* ── Groups ────────────────────────────────────────────────────── */

export interface Group {
  id: string;
  name: string;
  description: string | null;
  /** 0-359, so a group keeps the same colour everywhere. */
  hue: number;
  created_by: string;
  is_active: boolean;
  created_at: string;
}

export interface GroupMember {
  id: string;
  group_id: string;
  user_id: string;
  joined_at: string;
}

/** A group with the counts the list needs, so a row is one object. */
export interface GroupSummary extends Group {
  members: number;
  joined: boolean;
}

export const isGroupRoom = (room: string): boolean => room.startsWith("group:");
