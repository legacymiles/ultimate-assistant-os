import { redirect } from "next/navigation";
import { Icon } from "@/components/icons";
import { UnlockScreen } from "@/components/UnlockForm";
import { callerIsHubOwner } from "@/lib/hubOwner";

// The gated app's own title, so the lock screen does not inherit another
// app's name from the root layout.
export const metadata = {
  title: "Unlock Self-Improving Apps · Ultimate Assistant OS",
  description: "Private workspace.",
};

// Signed in to the hub with Google? Then you have already proved who you are
// and this screen has nothing to ask. It remains for a deployment with no
// Supabase sign-in, where the password is the only door.
export const dynamic = "force-dynamic";

/** Only ever bounce to a path on this site: `next` comes from the query. */
function safeNext(raw: string | string[] | undefined): string {
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (!value || !value.startsWith("/") || value.startsWith("//")) {
    return "/apps/projects-timeline";
  }
  return value;
}

export default async function TimelineUnlockPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string | string[] }>;
}) {
  if (await callerIsHubOwner()) redirect(safeNext((await searchParams).next));

  return (
    <UnlockScreen
      title="Self-Improving Apps"
      subtitle="This is a private workspace."
      endpoint="/api/timeline-unlock"
      defaultNext="/apps/projects-timeline"
      icon={<Icon.Layers width={24} height={24} />}
    />
  );
}
