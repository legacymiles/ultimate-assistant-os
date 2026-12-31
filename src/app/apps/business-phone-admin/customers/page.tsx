import type { Metadata } from "next";
import { Suspense } from "react";
import { AdminCustomers } from "@/components/business-phone/AdminCustomers";

export const metadata: Metadata = { title: "Customers" };
export default function Page() { return <Suspense><AdminCustomers /></Suspense>; }
