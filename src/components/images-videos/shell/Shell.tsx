"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, type ReactNode } from "react";
import { useKitchen } from "./Kitchen";
import { Blanks, Empty, HOME, Oops, to } from "./parts";
import { SignIn } from "./SignIn";

export type Cloth = "gingham" | "lime" | "sky" | "red" | "paper" | "wood";
const TABS = [["table", "Sort"], ["find", "Find"], ["drawer", "Drawer"], ["clients", "Clients"], ["storage", "Storage"]] as const;
const UNDER: Record<string, string> = { pile: "table", who: "table", add: "table", album: "drawer", photo: "drawer", room: "clients", upload: "clients", cleanup: "storage", phone: "storage" };

/**
 * The frame and the door. `open` pages (welcome, guest) handle signing in
 * themselves; every other page waits until we know this person has a shoebox.
 */
export function Shell({ cloth = "gingham", open = false, children }: { cloth?: Cloth; open?: boolean; children: ReactNode }) {
  const path = usePathname() ?? HOME;
  const page = path.replace(HOME, "").split("/").filter(Boolean)[0] ?? "table";
  const { me, meError, refreshMe } = useKitchen();
  const router = useRouter();
  const main = useRef<HTMLElement>(null);
  const holder = me?.role === "holder";

  useEffect(() => {
    // Moving to another page puts screen readers and the keyboard at its top.
    if (document.activeElement === document.body) main.current?.focus({ preventScroll: true });
  }, [path]);
  useEffect(() => {
    if (!open && me?.role === "guest") router.replace(to("guest", me.rooms[0]?.id));
  }, [open, me, router]);

  let body: ReactNode = children;
  if (!open && !holder) {
    if (meError && !me) body = <Oops error={meError} retry={() => void refreshMe()} />;
    else if (!me || me.role === "guest") body = <Blanks />;
    else if (me.role === "signed_out") body = <Empty title="Who's at the door?" action={<SignIn next={path + (typeof window === "undefined" ? "" : window.location.search)} />}>Sign in and your photos will be right here.</Empty>;
    else body = <Empty title="Invite only" action={<Link className="btn" href={to("welcome")}>Back to the start</Link>}>This shoebox is private. Ask the person who sent you for a link, and check you signed in with the email they used.</Empty>;
  }

  return (
    <div className={`iv-page ${cloth}`} data-page={page}>
      {me?.sample && <p className="sample">Sample shoebox. These people are made up, and nothing goes to Google.</p>}
      <header className="top">
        <Link className="logo" href={holder && page !== "guest" ? HOME : to("welcome")}>Shoebox</Link>
        {holder && page !== "guest" && page !== "welcome" && (
          <>
            <nav className="tabs" aria-label="Main">
              {TABS.map(([id, label]) => <Link key={id} href={to(id)} aria-current={(UNDER[page] ?? page) === id ? "page" : undefined}>{label}</Link>)}
            </nav>
            <Link className="set" href={to("settings")}>Settings</Link>
          </>
        )}
      </header>
      <main ref={main} tabIndex={-1}>{body}</main>
    </div>
  );
}
