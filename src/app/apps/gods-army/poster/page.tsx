import { redirect } from "next/navigation";

// The poster-body copy became the game itself on 2026-12-16; old links land there.
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(await searchParams)) for (const x of [v].flat()) if (x != null) q.append(k, x);
  const qs = q.toString();
  redirect(`/apps/gods-army${qs ? `?${qs}` : ""}`);
}
