"use client";

import Link from "next/link";
import type { Locale } from "@/i18n";

/** Name of the only cookie the site sets: the language picked with this switch. */
export const LANG_COOKIE = "mh-lang";

/** Language switch. Clicking it stores the choice so the bare domain opens in that language next time. */
export function LangSwitch({ to, href }: { to: Locale; href: string }) {
  return (
    <Link
      href={href}
      hrefLang={to}
      prefetch={false}
      onClick={() => {
        document.cookie = `${LANG_COOKIE}=${to}; path=/; max-age=31536000; samesite=lax; secure`;
      }}
      className="focus-ring grid size-11 place-items-center rounded-[10px] text-ink-muted hover:bg-surface-2 hover:text-ink text-[14px] font-semibold uppercase"
      // The name starts with the visible "DE"/"EN" so voice control users can say what they see.
      aria-label={to === "de" ? "DE – Deutsch" : "EN – English"}
    >
      {to}
    </Link>
  );
}
