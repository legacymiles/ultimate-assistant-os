"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { BASE, BRAND, to } from "@/lib/business-phone/brand";
import { Mark } from "./icons";

const PAGES: [string, string][] = [["", "Home"], ["lines", "Business Phone Lines"], ["receptionist", "AI Receptionist"], ["features", "Features"], ["pricing", "Pricing"], ["login", "Login"]];

/** Header, menu and footer round every public page. */
export function SiteFrame({ children }: { children: ReactNode }) {
  const path = usePathname(), [off, setOff] = useState(false), [open, setOpen] = useState(false), menu = useRef<HTMLDialogElement>(null);
  useEffect(() => { const f = () => setOff(scrollY > innerHeight * 0.6); f(); addEventListener("scroll", f, { passive: true }); return () => removeEventListener("scroll", f); }, []);
  useEffect(() => setOpen(false), [path]);
  useEffect(() => { const d = menu.current!; if (open && !d.open) d.showModal(); if (!open && d.open) d.close(); }, [open]);
  const cur = (p: string) => (path === to(p) ? "page" : undefined);
  return <>
    <a className="skip" href="#main">Skip to the page</a>
    <header className={`top ${off ? "off" : ""}`}><Link className="brand" href={BASE}><Mark />{BRAND}</Link>
      <nav className="links" aria-label="Main">{PAGES.map(([p, n]) => <Link key={p} href={to(p)} aria-current={cur(p)}>{n}</Link>)}</nav>
      <Link className="btn fill small" href={to("get-started")}>Get Started</Link><button type="button" className="menu-btn" aria-haspopup="dialog" onClick={() => setOpen(true)}>Menu</button></header>
    <main id="main" tabIndex={-1}>{children}</main>
    <footer><div className="in"><div className="fcols"><div><p>Business phone numbers, calling and texting, with an AI receptionist for the calls you can’t take.</p></div>
      <div><h3>Phone service</h3><ul>{PAGES.slice(1, 5).map(([p, n]) => <li key={p}><Link href={to(p)}>{n}</Link></li>)}</ul></div>
      <div><h3>Help</h3><ul><li><Link href={`${BASE}#faq`}>Questions</Link></li><li><Link href={to("dashboard/support")}>Support</Link></li><li><Link href={to("login")}>Login</Link></li><li><Link href={to("get-started")}>Get Started</Link></li></ul></div>
      <div><h3>Legal</h3><ul><li><Link href={to("legal#privacy")}>Privacy</Link></li><li><Link href={to("legal#terms")}>Terms</Link></li><li><Link href={to("legal#texting")}>Texting consent policy</Link></li></ul></div></div>
      <p className="word" aria-hidden="true">{BRAND.split(" ")[0]} <span>{BRAND.split(" ").slice(1).join(" ")}</span></p></div></footer>
    <dialog id="menu" ref={menu} aria-label="Menu" onClose={() => setOpen(false)}><div style={{ display: "flex", justifyContent: "flex-end", marginBottom: 8 }}><button type="button" className="menu-btn" style={{ display: "inline-flex", alignItems: "center" }} onClick={() => setOpen(false)}>Close</button></div>
      <nav onClick={(e) => { if ((e.target as HTMLElement).closest("a")) setOpen(false); }}>{PAGES.map(([p, n]) => <Link key={p} href={to(p)} aria-current={cur(p)}>{n}</Link>)}<Link href={to("get-started")} className="btn fill">Get Started</Link></nav></dialog>
  </>;
}
