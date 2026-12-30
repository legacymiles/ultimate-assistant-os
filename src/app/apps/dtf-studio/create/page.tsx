import type { Metadata } from "next";
import CreateApp from "@/components/dtf/create/CreateApp";

export const metadata: Metadata = {
  title: "Create",
  description: "Talk a shirt design through with the shop artist — AI designs, portraits, memes and quotes, or a style read from a design you love. Confirmed before it's drawn, transparent and print-ready.",
};

export default function Page() {
  return <CreateApp />;
}
