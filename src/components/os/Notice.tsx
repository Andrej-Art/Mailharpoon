"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { Dict, Locale } from "@/i18n";

const KEY = "mh-notice";

/** One-time privacy note in the style of a text-mode dialog. Nothing to consent to: the only cookie is the language picked with the switch. */
export function Notice({ n, locale }: { n: Dict["notice"]; locale: Locale }) {
  const [open, setOpen] = useState(false);
  // While someone types into a field the soft keyboard takes half the screen; the note steps aside
  // so it never sits on the field. It comes back when the field loses focus.
  const [typing, setTyping] = useState(false);
  // Focus goes to "Verstanden" only when the note first appears, never when it returns after typing.
  const [returned, setReturned] = useState(false);
  useEffect(() => {
    try {
      setOpen(!localStorage.getItem(KEY));
    } catch {}
    const isField = (t: EventTarget | null) => t instanceof HTMLElement && t.matches("input:not([type=checkbox]):not([type=radio]):not([type=file]), textarea, select");
    // Only on touch screens, where a soft keyboard takes the space; desktop behaviour is unchanged.
    const touch = window.matchMedia("(pointer: coarse)").matches;
    const onIn = (e: FocusEvent) => {
      if (!touch || !isField(e.target)) return;
      setTyping(true);
      setReturned(true);
    };
    const onOut = () => setTyping(false);
    document.addEventListener("focusin", onIn);
    document.addEventListener("focusout", onOut);
    return () => {
      document.removeEventListener("focusin", onIn);
      document.removeEventListener("focusout", onOut);
    };
  }, []);
  if (!open || typing) return null;
  const close = () => {
    setOpen(false);
    try {
      localStorage.setItem(KEY, "1");
    } catch {}
  };
  return (
    <div role="dialog" aria-labelledby="notice-title" className="fixed inset-x-3 top-[4.5rem] z-30 animate-rise sm:inset-x-auto sm:top-auto sm:right-5 sm:bottom-5 sm:w-80">
      <div className="tui px-4 py-3.5 text-[13.5px] leading-snug text-ink-muted sm:px-5 sm:py-4 sm:leading-normal">
        <h2 id="notice-title" className="tui-title mb-1 text-ink">
          {n.title}
        </h2>
        <p>{n.body}</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <button onClick={close} className="tui-btn tui-btn-primary" autoFocus={!returned}>
            {n.ok}
          </button>
          <Link href={`/${locale}/ratgeber#faq`} onClick={close} className="tui-btn">
            {n.more}
          </Link>
        </div>
      </div>
    </div>
  );
}
