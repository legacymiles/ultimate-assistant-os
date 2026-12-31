import type { Metadata } from "next";
import { Suspense } from "react";
import { AdminNumbers } from "@/components/business-phone/AdminNumbers";

export const metadata: Metadata = { title: "Numbers and orders" };
export default function Page() { return <Suspense><AdminNumbers /></Suspense>; }
