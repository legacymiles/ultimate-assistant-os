import type { Metadata } from "next";
import { Suspense } from "react";
import { BillingPage } from "@/components/business-phone/BillingPage";
import { Waiting } from "@/components/business-phone/ui";

export const metadata: Metadata = { title: "Billing" };
export default function Page() { return <Suspense fallback={<Waiting rows={3} />}><BillingPage /></Suspense>; }
