import type { Metadata } from "next";
import { Suspense } from "react";
import { SettingsPage } from "@/components/business-phone/SettingsPage";
import { Waiting } from "@/components/business-phone/ui";

export const metadata: Metadata = { title: "Business Settings" };
export default function Page() { return <Suspense fallback={<Waiting rows={3} />}><SettingsPage /></Suspense>; }
