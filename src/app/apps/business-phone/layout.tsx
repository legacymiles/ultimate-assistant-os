import type { Metadata, Viewport } from "next";
import { Shell } from "@/components/business-phone/Shell";
import { BRAND } from "@/lib/business-phone/brand";

export const metadata: Metadata = {
  title: { default: `${BRAND}: business phone numbers with an AI receptionist`, template: `%s, ${BRAND}` },
  description: "Business phone numbers with calling, texting and voicemail, and an AI receptionist for the calls you can’t take.",
};
export const viewport: Viewport = { themeColor: "#e3f24f", width: "device-width", initialScale: 1 };

export default function Layout({ children }: { children: React.ReactNode }) { return <Shell>{children}</Shell>; }
