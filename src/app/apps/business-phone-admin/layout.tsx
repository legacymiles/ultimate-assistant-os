import type { Metadata } from "next";
import { AdminFrame } from "@/components/business-phone/Dash";
import { Shell } from "@/components/business-phone/Shell";
import { BRAND } from "@/lib/business-phone/brand";

export const metadata: Metadata = { title: { default: `Owner’s side, ${BRAND}`, template: `%s, ${BRAND} owner` }, robots: { index: false } };
export default function Layout({ children }: { children: React.ReactNode }) { return <Shell><AdminFrame>{children}</AdminFrame></Shell>; }
