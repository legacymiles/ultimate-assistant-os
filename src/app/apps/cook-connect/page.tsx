import { CookConnect } from "@/components/cook-connect/CookConnect";
import { ccSans, ccSerif } from "@/lib/fonts";
import "./cook-connect.css";
import "./discover.css";
import "./editorial.css";

export const metadata = {
  title: "Cook Connect · Ultimate Assistant OS",
  description:
    "A cooking social network with a card table in it: publish cookbooks, save the ones worth keeping, "
    + "find and follow other cooks, and play them at spades or chess with chat and video at the table.",
};

export default function Page() {
  return (
    <div className={`${ccSerif.variable} ${ccSans.variable}`}>
      <CookConnect />
    </div>
  );
}
