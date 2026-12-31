import type { Metadata } from "next";
import { Suspense } from "react";
import { ContactsPage } from "@/components/business-phone/ContactsPage";
import { Waiting } from "@/components/business-phone/ui";

export const metadata: Metadata = { title: "Contacts" };
export default function Page() { return <Suspense fallback={<Waiting rows={3} />}><ContactsPage /></Suspense>; }
