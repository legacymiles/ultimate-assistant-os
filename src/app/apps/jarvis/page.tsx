import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { njChat, njDisplay, njMono } from "@/lib/fonts";
import { NewJarvis } from "@/components/new-jarvis/NewJarvis";
import { callerIsHubOwner } from "@/lib/hubOwner";
import { sessionToken, status, tokenMatches } from "@/lib/recall/gateStore";
import { callerIsMember } from "@/lib/recall/lists/session";

// JetBrains Mono is the voice of every command, path, ref, count and elapsed
// time; Oxanium, angular and technical, carries the greeting and section names
// so the HUD reads as one instrument. Both are self-hosted — see
// `src/lib/fonts`, which declares every face in the hub from public/fonts so no
// build ever asks Google for one.
const mono = njMono;
const display = njDisplay;

const BLURB = "The assistant console: every request becomes a block with its steps, its results and a way out when one fails.";

export const metadata: Metadata = {
  title: "Jarvis",
  description: BLURB,
  alternates: { canonical: "/apps/jarvis" },
  openGraph: { title: "Jarvis", description: BLURB, url: "/apps/jarvis", type: "website" },
  twitter: { card: "summary_large_image", title: "Jarvis", description: BLURB },
};

/**
 * Behind the hub's door, which is Google.
 *
 * This page mounts the owner's folders, saved logins, photos, calendar, life
 * record and family lists. Middleware has already resolved the Supabase
 * session and sent anyone who is not the owner away, so whoever arrives here
 * is proved — and is no longer asked for the app password on top of it, which
 * only ever stood in front of the owner.
 *
 * The password survives for the one case Google cannot cover: a deployment
 * with no Supabase sign-in at all. It lives in a writable store so it can be
 * changed in-app, which needs the Node runtime — hence a page check rather
 * than edge middleware.
 */
export const dynamic = "force-dynamic";

export default async function Page() {
  // A family member gets the Lists board and nothing else. Without this they
  // reached the full console, with a shell on the owner's PC behind it.
  if (await callerIsMember()) redirect("/apps/dashboard/lists");

  if (!(await callerIsHubOwner())) {
    const gate = await status();
    if (gate.gated) {
      const cookie = (await cookies()).get("recall_auth")?.value ?? "";
      if (!tokenMatches(cookie, await sessionToken())) {
        redirect("/recall-unlock?next=%2Fapps%2Fjarvis");
      }
    }
  }

  return (
    // data-nj-fonts: sheets render at the top of the page (SheetPortal) and borrow these faces.
    <div className={`${mono.variable} ${display.variable} ${njChat.variable}`} data-nj-fonts>
      {/* The console is drawn in the browser, so the HTML that is SERVED had no
          heading at all — nothing for a screen reader landing here before the
          page wakes up, and nothing for a search engine. This is that heading;
          the chat's own visible title takes over once it has drawn. */}
      <h1 className="sr-only">Jarvis</h1>
      <NewJarvis />
    </div>
  );
}
