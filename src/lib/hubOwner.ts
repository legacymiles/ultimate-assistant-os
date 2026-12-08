// ---------------------------------------------------------------------------
// Is the person asking the owner, already signed in with Google?
//
// The hub's front door is Google sign-in: middleware resolves the Supabase
// session and turns anyone who is not on HUB_OWNER_EMAILS away from every
// private route. Jarvis then put a SECOND door in front of that — an app
// password typed into /recall-unlock — so the owner signed in twice to reach
// their own folders, photos and lists.
//
// This is the check that retires that second door. Once Google has proved who
// you are, a password box has nothing left to prove.
//
// Fail-closed in both directions:
//   · Supabase not configured (local demo mode — no sign-in exists at all)
//     → false, so the app password keeps gating the app exactly as before.
//   · HUB_OWNER_EMAILS unset → parseOwnerEmails() returns [] and nobody is the
//     owner, which is the same rule middleware applies.
//
// Node runtime: reads the request cookies through the server Supabase client.
// ---------------------------------------------------------------------------

import { isOwner, parseOwnerEmails } from "@/lib/hubAccess";
import { getSupabaseServerClient } from "@/lib/supabase/server";

export async function callerIsHubOwner(): Promise<boolean> {
  const supabase = await getSupabaseServerClient();
  if (!supabase) return false;
  try {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    return isOwner(user?.email, parseOwnerEmails(process.env.HUB_OWNER_EMAILS));
  } catch {
    // A Supabase outage must not hand the app to whoever is asking.
    return false;
  }
}
