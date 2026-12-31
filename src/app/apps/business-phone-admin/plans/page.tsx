import type { Metadata } from "next";
import { Suspense } from "react";
import { AdminPlans } from "@/components/business-phone/AdminPlans";

export const metadata: Metadata = { title: "Plans and rates" };
export default function Page() { return <Suspense><AdminPlans /></Suspense>; }
