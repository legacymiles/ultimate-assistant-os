// ---------------------------------------------------------------------------
// The onboarding "Keys" step — which keys to ask for, where each one is got,
// and the three ways in.
//
//   Get key    → opens the provider's own key page in a new tab.
//   Paste      → the value goes straight to .env.local on the PC through the
//                local agent (never to a model, never to Supabase), and a
//                ready `NAME=value` line is copied for the host.
//   Jarvis     → hands the super-agent chat the whole job: open the page in
//                the automation browser, make the key, put it where it goes.
//
// Pure, so the step, the checklist and the tests agree.
// ---------------------------------------------------------------------------

import { CAPABILITIES, read, type Capability, type Reading } from "@/lib/armory/catalog";

export interface KeyStep {
  /** What to do, in plain words. */
  text: string;
  /** The exact page for this step, opened by its button. */
  url?: string;
  /** The button's label. Defaults to "Open". */
  cta?: string;
}

export interface KeySource {
  /** Who issues it, as the owner would say it. */
  site: string;
  /** The page where the key is made. */
  url: string;
  /** One line on what to click once there. */
  how: string;
  /** Optional shape check — a prefix the real key always has. */
  prefix?: string;
  /** Free, or what it costs, in a few words. */
  cost?: string;
  /**
   * The whole walk-through, each step with a button to the exact page, for
   * keys that take more than one page to make (Google's take three).
   */
  steps?: KeyStep[];
}

/**
 * The last step for every key on the live site: where it goes on the host.
 *
 * Cloudflare since 2026-11-07. A key pasted into the box below reaches this
 * machine only, so without this step the live site keeps saying the key is
 * missing and the person has no idea why. Anything secret goes in as a Secret
 * rather than a plain variable, which is why the wording says so.
 */
export const HOST_STEP: KeyStep = {
  text:
    "On the live site, add it in Cloudflare: Workers & Pages → your Worker → Settings → " +
    "Variables and Secrets → add it as a Secret, then redeploy.",
  url: "https://dash.cloudflare.com/?to=/:account/workers-and-pages",
  cta: "Open Cloudflare",
};

/** Where each key is got. Names only; values never live in this file. */
export const KEY_SOURCES: Record<string, KeySource> = {
  OPENROUTER_API_KEY: {
    site: "OpenRouter",
    url: "https://openrouter.ai/settings/keys",
    how: "Create key → copy it. Add a few dollars of credit or answers stop.",
    prefix: "sk-or-",
    cost: "Pay as you go",
    steps: [
      { text: "Sign in to OpenRouter (Google sign-in works).", url: "https://openrouter.ai/sign-in", cta: "Sign in" },
      { text: "Add a few dollars of credit, or answers stop.", url: "https://openrouter.ai/settings/credits", cta: "Add credit" },
      { text: "Create a key named Jarvis and copy it.", url: "https://openrouter.ai/settings/keys", cta: "Create key" },
    ],
  },
  // Plaid is three names rather than one, so each gets its own walk-through:
  // the Bills tab asks for a bank, and "go and read the Plaid docs" is not an
  // answer. Sandbox first on purpose — a test bank that looks real is the kind
  // of thing someone trusts with a rent payment, so the steps say which one
  // the keys are for, and the connect panel says it again on screen.
  PLAID_CLIENT_ID: {
    site: "Plaid",
    url: "https://dashboard.plaid.com/developers/keys",
    how: "Developers → Keys → copy the client_id. The same one for every environment.",
    cost: "Free in Sandbox · Production is paid and needs their approval",
    steps: [
      { text: "Make a Plaid account — it is free and Sandbox works at once.", url: "https://dashboard.plaid.com/signup", cta: "Sign up" },
      { text: "Developers → Keys. Copy the client_id at the top.", url: "https://dashboard.plaid.com/developers/keys", cta: "Open Keys" },
    ],
  },
  PLAID_SECRET: {
    site: "Plaid",
    url: "https://dashboard.plaid.com/developers/keys",
    how: "Developers → Keys → copy the Sandbox secret. A different secret per environment — take the one that matches PLAID_ENV.",
    cost: "Free in Sandbox",
    steps: [
      { text: "Developers → Keys, on the same page as the client_id.", url: "https://dashboard.plaid.com/developers/keys", cta: "Open Keys" },
      { text: "Copy the SANDBOX secret, not Production — it must match PLAID_ENV. In Sandbox you sign in to the test bank with user_good / pass_good.", url: "https://plaid.com/docs/sandbox/test-credentials/", cta: "Test logins" },
    ],
  },
  PLAID_WEBHOOK_URL: {
    site: "Your own site",
    url: "https://dashboard.plaid.com/developers/webhooks",
    how: "Your site's address + /api/finance/webhook/plaid — this is how a new charge reaches Jarvis without the page being open.",
    cost: "Free",
    prefix: "https://",
    steps: [
      { text: "Take your live site's address and add /api/finance/webhook/plaid to the end. Leave this blank and bills only update while the page is open.", url: "https://dash.cloudflare.com/?to=/:account/workers-and-pages", cta: "Find my address" },
    ],
  },
  FINANCE_ENC_KEY: {
    site: "Made on your own machine",
    url: "https://generate-random.org/encryption-key-generator?count=1&bytes=32&cipher=aes-256-cbc&string=&password=",
    how: "Any 32+ random characters. Without it a bank token would have to be stored in the clear, so the bank connection refuses to start.",
    cost: "Free",
    steps: [
      { text: "Generate 32 random bytes, or run: node -e \"console.log(require('crypto').randomBytes(32).toString('hex'))\". Keep it — changing it later locks every bank already connected.", url: "https://generate-random.org/encryption-key-generator?count=1&bytes=32&cipher=aes-256-cbc&string=&password=", cta: "Make one" },
    ],
  },
  AI_GATEWAY_API_KEY: {
    site: "Vercel AI Gateway",
    url: "https://vercel.com/dashboard/ai-gateway",
    how: "AI Gateway → API keys → Create key.",
  },
  COMPOSIO_API_KEY: {
    site: "Composio",
    url: "https://platform.composio.dev",
    how: "Settings → API keys → copy the project key.",
  },
  NEXT_PUBLIC_SUPABASE_URL: {
    site: "Supabase",
    url: "https://supabase.com/dashboard/project/_/settings/api",
    how: "Project settings → API → copy the Project URL.",
    prefix: "https://",
  },
  NEXT_PUBLIC_SUPABASE_ANON_KEY: {
    site: "Supabase",
    url: "https://supabase.com/dashboard/project/_/settings/api",
    how: "Project settings → API → copy the anon public key.",
  },
  SUPABASE_SERVICE_ROLE_KEY: {
    site: "Supabase",
    url: "https://supabase.com/dashboard/project/_/settings/api",
    how: "Project settings → API → reveal and copy the service_role key.",
  },
  FISH_API_KEY: {
    site: "Fish Audio",
    url: "https://fish.audio/app/api-keys",
    how: "API keys → Create → copy.",
  },
  MINIMAX_API_KEY: {
    site: "MiniMax",
    url: "https://www.minimax.io/platform",
    how: "Account → API keys → Create new secret key.",
  },
  TOMTOM_API_KEY: {
    site: "TomTom",
    url: "https://developer.tomtom.com/user/me/apps",
    how: "My apps → copy the key of your default app.",
  },
  RESEND_API_KEY: {
    site: "Resend",
    url: "https://resend.com/api-keys",
    how: "Create API key → Sending access → copy.",
    prefix: "re_",
    cost: "Free: 3,000 emails a month, 100 a day. No card.",
    steps: [
      { text: "Make a Resend account (Google or GitHub signs you straight in).", url: "https://resend.com/signup", cta: "Open Resend" },
      {
        text: "Add bighomieai.com as a sending domain. Resend shows three DNS records; add them to that domain in Cloudflare, then press Verify. Skip this and mail can only reach your OWN address, nobody else's.",
        url: "https://resend.com/domains",
        cta: "Add the domain",
      },
      { text: "API keys → Create API key → Sending access → copy it.", url: "https://resend.com/api-keys", cta: "Create the key" },
    ],
  },
  ARTIFICIAL_ANALYSIS_API_KEY: {
    site: "Artificial Analysis",
    url: "https://artificialanalysis.ai/data-api",
    how: "Sign in → Data API → API keys → create one and copy it.",
    cost: "Free tier: 100 requests a day (the daily score check spends 6)",
    steps: [
      { text: "Open Artificial Analysis's Data API page and sign in (Google works).", url: "https://artificialanalysis.ai/data-api", cta: "Open Data API" },
      { text: "Go to API key management and create a key, then copy it.", url: "https://artificialanalysis.ai/api-key-management-redirect", cta: "Create key" },
    ],
  },
  TICKETMASTER_API_KEY: {
    site: "Ticketmaster",
    url: "https://developer.ticketmaster.com/",
    how: "Sign in → My Apps → copy the Consumer Key.",
  },
  HUD_API_TOKEN: {
    site: "HUD User",
    url: "https://www.huduser.gov/hudapi/public/register",
    how: "Register (free), sign in, then Create New Token and copy it.",
    cost: "Free",
    steps: [
      { text: "Make a free HUD User API account.", url: "https://www.huduser.gov/hudapi/public/register", cta: "Register" },
      { text: "Sign in, press Create New Token, name it Deal Scout, and copy the long token.", url: "https://www.huduser.gov/hudapi/public/login", cta: "Sign in" },
    ],
  },
  GSA_API_KEY: {
    site: "api.data.gov",
    url: "https://api.data.gov/signup/",
    how: "Fill in your name and email; the key arrives on the page and by email.",
    cost: "Free (1,000 calls an hour; without it a shared demo key allows only a few)",
  },
  YOUTUBE_API_KEY: {
    site: "Google Cloud",
    url: "https://console.cloud.google.com/apis/library/youtube.googleapis.com",
    how: "Turn on YouTube Data API v3, then Credentials → Create credentials → API key.",
    prefix: "AIza",
    cost: "Free (10,000 lookups a day)",
    steps: [
      { text: "Sign in to Google Cloud and make a project (any name, e.g. Jarvis). Skip if you have one.", url: "https://console.cloud.google.com/projectcreate", cta: "New project" },
      { text: "Turn on YouTube Data API v3: press Enable.", url: "https://console.cloud.google.com/apis/library/youtube.googleapis.com", cta: "Enable API" },
      { text: "Create credentials → API key, then copy it (it starts with AIza).", url: "https://console.cloud.google.com/apis/credentials", cta: "Create key" },
      { text: "Optional but safer: on that key, Restrict key → YouTube Data API v3 → Save.", url: "https://console.cloud.google.com/apis/credentials", cta: "Restrict" },
    ],
  },
  SMARTCAR_CLIENT_ID: {
    site: "Smartcar",
    url: "https://dashboard.smartcar.com/",
    how: "Sign up → your application → API Credentials → copy the Client ID.",
    cost: "Free to start (a few vehicles); paid plans for more",
    steps: [
      { text: "Sign up for a free Smartcar developer account.", url: "https://dashboard.smartcar.com/signup", cta: "Sign up" },
      { text: "Open your application → Configuration → add the redirect URI https://bighomieai.com/api/find-my-life/car/callback and save.", url: "https://dashboard.smartcar.com/", cta: "Open dashboard" },
      { text: "Go to API Credentials and copy the Client ID.", url: "https://dashboard.smartcar.com/", cta: "API Credentials" },
    ],
  },
  SMARTCAR_CLIENT_SECRET: {
    site: "Smartcar",
    url: "https://dashboard.smartcar.com/",
    how: "Same page as the Client ID → API Credentials → copy (or regenerate) the Client Secret.",
    cost: "Free to start",
    steps: [{ text: "In API Credentials, copy the Client Secret (regenerate it if it's hidden).", url: "https://dashboard.smartcar.com/", cta: "API Credentials" }],
  },
  SMARTCAR_APPLICATION_ID: {
    site: "Smartcar",
    url: "https://dashboard.smartcar.com/",
    how: "Your application → the Application details tab → copy the Application ID.",
    cost: "Free to start",
    steps: [{ text: "Open your application's details tab and copy the Application ID.", url: "https://dashboard.smartcar.com/", cta: "Open dashboard" }],
  },
  ANAM_API_KEY: {
    site: "Anam",
    url: "https://lab.anam.ai/api-keys",
    how: "Sign in to Anam Lab → API keys → create one → copy it.",
    cost: "Free: 30 minutes a month, and it stops rather than charging you",
    steps: [
      { text: "Sign up for Anam Lab - the free plan needs no card.", url: "https://lab.anam.ai/get-started", cta: "Sign up" },
      { text: "Open API keys and create one, then copy it.", url: "https://lab.anam.ai/api-keys", cta: "Open API keys" },
      {
        text: "Optional: pick the face and voice he uses in Anam Lab, and put their ids in ANAM_AVATAR_ID and ANAM_VOICE_ID. Skip this and he uses the first in your gallery.",
        url: "https://lab.anam.ai/build",
        cta: "Open Anam Lab",
      },
    ],
  },
  GOOGLE_SERVICE_ACCOUNT_JSON: {
    site: "Google Cloud",
    url: "https://console.cloud.google.com/iam-admin/serviceaccounts",
    how: "A project with Vertex AI on → a service account with the Vertex AI User role → Keys → Add key → JSON. Paste the whole file.",
    cost: "Billed per minute while a Live session is open - about $0.023 a minute of conversation",
    steps: [
      { text: "Make or pick a Google Cloud project, and note its project id.", url: "https://console.cloud.google.com/projectselector2/home/dashboard", cta: "Open projects" },
      { text: "Attach a billing account to that project. Vertex AI refuses to turn on without one, and this agent really is billed by the minute.", url: "https://console.cloud.google.com/billing/linkedaccount", cta: "Open billing" },
      { text: "Turn the Vertex AI API on for that project.", url: "https://console.cloud.google.com/apis/library/aiplatform.googleapis.com", cta: "Enable Vertex AI" },
      { text: "Make a service account and give it the Vertex AI User role.", url: "https://console.cloud.google.com/iam-admin/serviceaccounts", cta: "Open service accounts" },
      { text: "On that account: Keys → Add key → Create new key → JSON. Keep the file that downloads.", url: "https://console.cloud.google.com/iam-admin/serviceaccounts", cta: "Open service accounts" },
      { text: "Try it now. A built-in face works on any project with billing on — confirmed. Using YOUR OWN PHOTO is the part Google allowlists separately, and it refuses with “not allowlisted for customized avatar feature” until they approve it. The app tells you which one you hit.", url: "https://cloud.google.com/vertex-ai/generative-ai/docs/live-api", cta: "Read the docs" },
    ],
  },
  AUDD_API_TOKEN: {
    site: "AudD",
    url: "https://dashboard.audd.io/",
    how: "Sign up → copy the API token from the dashboard.",
    cost: "A few free lookups a day without it; paid plans for more",
    steps: [
      { text: "Sign up at AudD (email or Google).", url: "https://dashboard.audd.io/", cta: "Sign up" },
      { text: "Copy the API token shown on your dashboard.", url: "https://dashboard.audd.io/", cta: "Open dashboard" },
    ],
  },
  NEXT_PUBLIC_GOOGLE_API_KEY: {
    site: "Google Cloud",
    url: "https://console.cloud.google.com/apis/credentials",
    how: "Create credentials → API key → restrict it to Places.",
  },
};

/**
 * Which capabilities the step asks about, in the order it asks.
 *
 * Not the whole armory — eighty keys in a welcome flow is a reason to close
 * it. The first is the one everything needs; the rest are the ones that switch
 * on a whole feature the owner will notice.
 */
export const ESSENTIAL = ["openrouter"] as const;
export const SETUP_CAPABILITIES = ["openrouter", "composio", "supabase", "youtube", "tts", "video-h3", "maps", "alerts", "events"];

/**
 * Every capability switched on by a key we can say where to get — what
 * Profile › Connections lists. Onboarding asks only the SETUP_CAPABILITIES.
 */
export function connectionRows(keys: Record<string, boolean>): KeyRow[] {
  const env = { keys, bridge: {}, bridgeUp: false };
  const order = [...SETUP_CAPABILITIES, ...CAPABILITIES.map((c) => c.id).filter((id) => !SETUP_CAPABILITIES.includes(id))];
  return order
    .map((id) => CAPABILITIES.find((c) => c.id === id))
    // Key-based ones, plus the few that work without a key but get better with
    // one (the song finder), so their key has a guide too.
    .filter((c): c is Capability => Boolean(c) && (c!.via === "key" || (c!.optional ?? []).some((k) => KEY_SOURCES[k])))
    .map((capability) => {
      const reading = read(capability, env);
      const firstRoute = capability.anyOf?.[0] ?? capability.needs ?? capability.optional ?? [];
      const ask = (reading.missing.length ? reading.missing : firstRoute).filter((k) => KEY_SOURCES[k]);
      return { capability, reading, essential: (ESSENTIAL as readonly string[]).includes(capability.id), ask };
    })
    .filter((r) => r.ask.length > 0);
}

/** The walk-through for one key: its own steps, or one step from url + how. Always ends on the host. */
export function stepsFor(name: string): KeyStep[] {
  const s = KEY_SOURCES[name];
  if (!s) return [];
  const own = s.steps ?? [{ text: s.how, url: s.url, cta: `Open ${s.site}` }];
  return [...own, { text: "Paste it into the box below and press Save." }, HOST_STEP];
}

export interface KeyRow {
  capability: Capability;
  reading: Reading;
  essential: boolean;
  /** The keys to ask for now — the cheapest route still missing, else the first route. */
  ask: string[];
}

export function keyRows(keys: Record<string, boolean>): KeyRow[] {
  const env = { keys, bridge: {}, bridgeUp: false };
  return SETUP_CAPABILITIES.map((id) => CAPABILITIES.find((c) => c.id === id))
    .filter((c): c is Capability => Boolean(c))
    .map((capability) => {
      const reading = read(capability, env);
      const firstRoute = capability.anyOf?.[0] ?? capability.needs ?? [];
      // Only keys we can say where to get. A self-hosted URL is not a sign-up.
      const ask = (reading.missing.length ? reading.missing : firstRoute).filter((k) => KEY_SOURCES[k]);
      return { capability, reading, essential: (ESSENTIAL as readonly string[]).includes(capability.id), ask };
    })
    .filter((r) => r.ask.length > 0 || r.reading.status === "live");
}

/** True once the one key everything needs is set. */
export function thinkingReady(keys: Record<string, boolean>): boolean {
  return Boolean(keys.OPENROUTER_API_KEY || keys.AI_GATEWAY_API_KEY);
}

/** A reason not to save, or "" when the value looks like a key. */
export function checkKey(name: string, raw: string): string {
  const v = raw.trim();
  if (!v) return "Paste the key first.";
  if (/\s/.test(v)) return "That has spaces or line breaks in it — copy just the key.";
  if (v.length < 8) return "That looks too short to be a key.";
  if (/^[A-Z_]+=/.test(v)) return `Paste only the value, not "${v.split("=")[0]}=".`;
  const p = KEY_SOURCES[name]?.prefix;
  if (p && !v.startsWith(p)) return `${KEY_SOURCES[name].site} keys start with "${p}". Check you copied the right one.`;
  return "";
}

/**
 * Set one line of a .env file, keeping every other line exactly as it was.
 *
 * Replaces an existing `NAME=` line (commented-out copies are left alone),
 * otherwise appends. Values with characters a dotenv parser would split on are
 * quoted.
 */
export function upsertEnvLine(text: string, name: string, value: string): string {
  const v = /[\s#"'=]/.test(value) ? `"${value.replace(/"/g, '\\"')}"` : value;
  const line = `${name}=${v}`;
  const eol = text.includes("\r\n") ? "\r\n" : "\n";
  const lines = text.length ? text.split(/\r?\n/) : [];
  const at = lines.findIndex((l) => new RegExp(`^\\s*(export\\s+)?${name}\\s*=`).test(l));
  if (at >= 0) {
    lines[at] = line;
    return lines.join(eol);
  }
  // Append before a trailing blank line so the file still ends in a newline.
  if (lines.length && lines[lines.length - 1] === "") lines.splice(lines.length - 1, 0, line);
  else lines.push(line, "");
  return lines.join(eol);
}

/**
 * The job handed to the super-agent when the owner says "Jarvis, do it".
 *
 * Written as an instruction a model can follow without this conversation:
 * where to go, what to make, where it goes, and when to stop and hand back.
 */
export function agentTaskForKeys(names: string[]): string {
  const lines = names
    .filter((n) => KEY_SOURCES[n])
    .map((n) => `- ${n} from ${KEY_SOURCES[n].site} (${KEY_SOURCES[n].url}) — ${KEY_SOURCES[n].how}`);
  return [
    `Set up my API key${names.length === 1 ? "" : "s"} for Jarvis. Use the browser.`,
    ...lines,
    "For each one: open the page, and if I'm not signed in, stop and tell me to sign in in the browser window — never type a password. Create the key and name it \"Jarvis\".",
    "Then add it to my Cloudflare Worker ultimate-assistant-os under Settings → Variables and Secrets, as a Secret rather than a plain variable, and to .env.local in the repo root on this PC (keep every other line as it is).",
    "Ask me before anything that costs money or can't be undone. When you're done, tell me which keys you added and remind me to redeploy on Cloudflare.",
  ].join("\n");
}
