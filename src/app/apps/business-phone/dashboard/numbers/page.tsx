import type { Metadata } from "next";
import { NumbersPage } from "@/components/business-phone/Numbers";
import { BRAND } from "@/lib/business-phone/brand";

export const metadata: Metadata = { title: `Phone Numbers, ${BRAND}` };
export default function Page() { return <NumbersPage />; }
