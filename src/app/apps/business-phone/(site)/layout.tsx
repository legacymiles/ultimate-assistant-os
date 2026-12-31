import { SiteFrame } from "@/components/business-phone/Site";

export default function Layout({ children }: { children: React.ReactNode }) { return <div className="site"><SiteFrame>{children}</SiteFrame></div>; }
