"use client";

import { useRef, type ReactNode } from "react";

/** The header menu: a native <details> that also closes with Escape and returns focus to its button. */
export function NavMenu({ label, children }: { label: string; children: ReactNode }) {
  const ref = useRef<HTMLDetailsElement>(null);
  return (
    <details
      ref={ref}
      className="group relative"
      onKeyDown={(e) => {
        if (e.key !== "Escape" || !ref.current?.open) return;
        ref.current.open = false;
        ref.current.querySelector("summary")?.focus();
      }}
    >
      <summary className="focus-ring flex min-h-11 cursor-pointer list-none items-center rounded-[10px] border border-control px-3.5 text-ink group-open:bg-surface-2">
        {label}
      </summary>
      {children}
    </details>
  );
}
