import { redirect } from "next/navigation";
import { Icon } from "@/components/icons";
import { UnlockScreen } from "@/components/UnlockForm";
import { callerIsHubOwner } from "@/lib/hubOwner";

// The gated app's own title, so the lock screen does not inherit another
// app's name from the root layout.
export const metadata = {
  title: "Unlock Jarvis · Ultimate Assistant OS",
  description: "Private second brain.",
};

// Someone signed in to the hub with Google has already proved who they are, so
// this page has nothing to ask them: it sends them straight on. It survives for
// the one case Google cannot cover — a deployment with no Supabase sign-in —
// and for an old link or bookmark, which now simply passes through.
export const dynamic = "force-dynamic";

/** Only ever bounce to a path on this site: `next` comes from the query. */
function safeNext(raw: string | string[] | undefined): string {
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (!value || !value.startsWith("/") || value.startsWith("//")) return "/apps/jarvis";
  return value;
}

export default async function RecallUnlockPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string | string[] }>;
}) {
  if (await callerIsHubOwner()) redirect(safeNext((await searchParams).next));

  return (
    <UnlockScreen
      title="Jarvis"
      subtitle="Your folders, photos, lists and assistant."
      endpoint="/api/recall-unlock"
      defaultNext="/apps/jarvis"
      icon={<Icon.Sparkles width={24} height={24} />}
      footnote="One password for everything Jarvis keeps. Family members sign in to the Lists board separately."
    />
  );
}
