import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { ivDisplay, ivText } from "@/lib/fonts";
import { KitchenProvider } from "@/components/images-videos/shell/Kitchen";
import "@/components/images-videos/shell/tokens.css";

export const metadata: Metadata = {
  title: "Shoebox · Images & Videos",
  description: "Your photos and videos, sorted by who's in them and kept safe in your own Google Drive.",
};
export const viewport: Viewport = { themeColor: "#ffb61e" };

export default function Layout({ children }: { children: ReactNode }) {
  return <div className={`iv ${ivDisplay.variable} ${ivText.variable}`}><KitchenProvider>{children}</KitchenProvider></div>;
}
