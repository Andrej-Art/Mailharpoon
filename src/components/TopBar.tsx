"use client";

import clsx from "clsx";
import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { Locale } from "@/i18n";
import { LangSwitch } from "./LangSwitch";
import { ThemeToggle } from "./os/ThemeToggle";

export interface NavLink {
  href: string;
  label: string;
  section: string;
}

/**
 * The top bar: brand, the pages, one primary action, language, endorsement. Below 960 px the pages
 * fold into a dropdown behind the "Menu" button, which also holds the language and theme switches.
 */
export function TopBar({
  locale,
  links,
  current,
  contact,
  scan,
  other,
  by,
  beta,
  menu,
  theme,
}: {
  locale: Locale;
  links: NavLink[];
  current?: string;
  contact: NavLink;
  scan: { href: string; label: string };
  other: { locale: Locale; href: string; label: string };
  by: { lead: string; name: string };
  beta: string;
  menu: string;
  theme: { light: string; dark: string };
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  // The dropdown closes with Escape, with a click outside, and when the page gets wide enough for the bar.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    const onClick = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const mq = window.matchMedia("(min-width: 961px)");
    const onWide = () => mq.matches && setOpen(false);
    document.addEventListener("keydown", onKey);
    document.addEventListener("click", onClick);
    mq.addEventListener("change", onWide);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("click", onClick);
      mq.removeEventListener("change", onWide);
    };
  }, [open]);

  const item = (l: NavLink) => (
    <Link key={l.href} href={l.href} aria-current={current === l.section ? "page" : undefined} onClick={() => setOpen(false)}>
      {l.label}
    </Link>
  );

  return (
    <div className="wrap" ref={ref}>
      <Link className="brand" href={`/${locale}`}>
        <Image src="/collage/emblem.png" alt="" width={420} height={420} priority />
        Mailharpoon <span className="tag accent">{beta}</span>
      </Link>
      <nav id="site-nav" className={clsx(open && "open")} aria-label="Navigation">
        {links.map(item)}
        <span className="only-m">{item(contact)}</span>
        <Link className="only-m" href={other.href} hrefLang={other.locale} onClick={() => setOpen(false)}>
          {other.label}
        </Link>
        <span className="only-m only-m-row">
          <ThemeToggle labels={theme} className="iconbtn" />
        </span>
      </nav>
      <div className="tools">
        <Link className="btn" href={scan.href}>
          {scan.label}
        </Link>
        <ThemeToggle labels={theme} className="iconbtn" />
        <LangSwitch to={other.locale} href={other.href} className="lang" />
        <span className="by">
          <Image src="/collage/badge.png" alt="" width={192} height={192} />
          <span>
            {by.lead} <b>{by.name}</b>
          </span>
        </span>
        <button className="menu-btn" type="button" aria-expanded={open} aria-controls="site-nav" aria-label={menu} onClick={() => setOpen((o) => !o)}>
          {menu}
        </button>
      </div>
    </div>
  );
}
