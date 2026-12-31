import type { Metadata } from "next";
import { Suspense } from "react";
import { Calls } from "@/components/business-phone/Calls";
import { BRAND } from "@/lib/business-phone/brand";

export const metadata: Metadata = { title: `Calls, ${BRAND}` };
export default function Page() { return <Suspense><Calls /></Suspense>; }
