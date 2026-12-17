/**
 * Where the persona board is saved.
 *
 * Its own module because both the browser store and the server-side import
 * need it, and the store imports the browser Supabase client — pulling that
 * into a `server-only` module is how a build breaks. One constant, no
 * dependencies, safe to import from either side.
 *
 * The key keeps its Social Personas name on purpose: Content Creator Studio is
 * the same app grown up twice over, and renaming the key would strand every
 * saved persona.
 */
export const BOARD_KEY = "social-personas:v1";
