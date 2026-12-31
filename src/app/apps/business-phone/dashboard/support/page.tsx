import type { Metadata } from "next";
import { Suspense } from "react";
import { SupportPage } from "@/components/business-phone/SupportPage";
import { Waiting } from "@/components/business-phone/ui";

export const metadata: Metadata = { title: "Support" };
export default function Page() { return <Suspense fallback={<Waiting rows={3} />}><SupportPage /></Suspense>; }
