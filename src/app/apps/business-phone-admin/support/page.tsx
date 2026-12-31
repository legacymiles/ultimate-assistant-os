import type { Metadata } from "next";
import { Suspense } from "react";
import { AdminSupport } from "@/components/business-phone/AdminSupport";

export const metadata: Metadata = { title: "Support" };
export default function Page() { return <Suspense><AdminSupport /></Suspense>; }
