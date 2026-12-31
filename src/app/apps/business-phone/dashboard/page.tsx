import type { Metadata } from "next";
import { Overview } from "@/components/business-phone/Overview";
import { BRAND } from "@/lib/business-phone/brand";

export const metadata: Metadata = { title: `Overview, ${BRAND}` };
export default function Page() { return <Overview />; }
