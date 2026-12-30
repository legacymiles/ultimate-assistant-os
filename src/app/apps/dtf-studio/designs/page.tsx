import type { Metadata } from "next";
import LibraryApp from "@/components/dtf/create/LibraryApp";

export const metadata: Metadata = {
  title: "My designs",
  description: "Every design you've drawn, every version kept — open, rename, duplicate, download or put it on a shirt.",
};

export default function Page() {
  return <LibraryApp />;
}
