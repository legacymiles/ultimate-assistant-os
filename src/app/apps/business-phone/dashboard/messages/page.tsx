import type { Metadata } from "next";
import { Suspense } from "react";
import { MessagesPage } from "@/components/business-phone/MessagesPage";
import { Waiting } from "@/components/business-phone/ui";

export const metadata: Metadata = { title: "Messages" };
export default function Page() { return <Suspense fallback={<Waiting rows={3} />}><MessagesPage /></Suspense>; }
