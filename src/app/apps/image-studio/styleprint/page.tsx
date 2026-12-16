import StyleprintApp from "@/components/image-studio/styleprint/StyleprintApp";

const TITLE = "Styleprint · Image Studio";
const DESCRIPTION =
  "Turn any picture into a reusable visual style: fourteen characteristics read out of a reference, usable on any subject.";

export const metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/apps/image-studio/styleprint" },
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    url: "/apps/image-studio/styleprint",
    type: "website",
    images: ["/og/styleprint.png"],
  },
  twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION, images: ["/og/styleprint.png"] },
};

export default function Page() {
  return <StyleprintApp />;
}
