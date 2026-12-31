import { Suspense } from "react";
import { PhotoPage } from "@/components/images-videos/photo/PhotoPage";

export default function Page() {
  return <Suspense><PhotoPage /></Suspense>;
}
