import { redirect } from "next/navigation";

// The 24/7 Queue was merged into Self-Improving Apps (Dec 2026) — the same
// command center, as one of its sections. Every link anyone already holds
// lands on it.

export default function Page() {
  redirect("/apps/projects-timeline?section=queue");
}
