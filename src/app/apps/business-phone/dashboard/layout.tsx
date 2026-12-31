import type { Metadata } from "next";
import { DashFrame } from "@/components/business-phone/Dash";

export const metadata: Metadata = { robots: { index: false } };
export default function Layout({ children }: { children: React.ReactNode }) { return <DashFrame>{children}</DashFrame>; }
