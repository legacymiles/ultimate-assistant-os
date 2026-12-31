import type { Metadata } from "next";
import { Suspense } from "react";
import { AdminLogs } from "@/components/business-phone/AdminLogs";

export const metadata: Metadata = { title: "Logs and webhooks" };
export default function Page() { return <Suspense><AdminLogs /></Suspense>; }
