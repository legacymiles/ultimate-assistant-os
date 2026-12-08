import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { Jarvis } from "@/components/jarvis/Jarvis";
import { callerIsHubOwner } from "@/lib/hubOwner";
import { sessionToken, status, tokenMatches } from "@/lib/recall/gateStore";
import { callerIsMember } from "@/lib/recall/lists/session";

export const metadata = {
  title: "Jarvis · Ultimate Assistant OS",
  description:
    "A voice-first personal assistant with a real memory: ask him anything, he answers from what he actually knows and names his sources, and he asks before he acts.",
};

// Jarvis holds what Dashboard held — folders, saved logins, photos, the family
// lists — so it sits behind a door. That door is Google: middleware has already
// resolved the Supabase session and sent anyone who is not the owner away, so
// the owner arrives here proved. The app password is no longer asked of them;
// it stays only as the door for a deployment with no Supabase sign-in at all.
// It lives in a writable store (changeable in-app), which needs the Node
// runtime, so the check runs here rather than in edge middleware.
export const dynamic = "force-dynamic";

export default async function Page() {
  // Family members get the Lists board and nothing else, same as before.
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
  return <Jarvis />;
}
