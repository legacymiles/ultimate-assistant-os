import { redirect } from "next/navigation";

// Create moved into the Studio's AI tab (owner, 29 Dec 2026: "remove the create
// tab page and put those features here in the studio page instead"). Old links —
// ?mode=, ?style=, ?design=, ?edit= — land on the same thing there.
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const q = new URLSearchParams({ tool: "ai" });
  for (const k of ["mode", "style", "design", "edit"]) {
    const v = sp[k];
    if (typeof v === "string" && /^[\w-]{1,80}$/.test(v)) q.set(k, v);
  }
  redirect(`/apps/dtf-studio?${q}`);
}
