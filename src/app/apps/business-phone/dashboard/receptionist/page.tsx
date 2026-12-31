import type { Metadata } from "next";
import { Suspense } from "react";
import { RileyPage } from "@/components/business-phone/RileyPage";
import { Waiting } from "@/components/business-phone/ui";

export const metadata: Metadata = { title: "AI Receptionist" };
export default function Page() { return <Suspense fallback={<Waiting rows={3} />}><RileyPage /></Suspense>; }
