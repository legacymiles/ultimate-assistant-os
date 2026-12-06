import { StudioLauncher } from "@/components/reverse-engineer-studio/StudioLauncher";

export const metadata = {
  title: "Reverse Engineer Anything Studio · Ultimate Assistant OS",
  description:
    "Screenshots, screen recordings, web addresses or source ZIPs in; a working app out, launched and tested in a real "
    + "browser. Runs on the owner's PC.",
};

export default function Page() {
  return <StudioLauncher />;
}
