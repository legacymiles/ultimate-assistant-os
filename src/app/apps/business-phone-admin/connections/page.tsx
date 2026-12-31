import type { Metadata } from "next";
import { Suspense } from "react";
import { AdminConnections } from "@/components/business-phone/AdminConnections";

export const metadata: Metadata = { title: "Connections" };
export default function Page() { return <Suspense><AdminConnections /></Suspense>; }
