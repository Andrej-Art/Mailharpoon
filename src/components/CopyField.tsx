"use client";

import { Check, Copy } from "lucide-react";
import { useState } from "react";

/** A read-only value with a button that copies it to the clipboard. */
export function CopyField({ value, label, copied }: { value: string; label: string; copied: string }) {
  const [done, setDone] = useState(false);
  return (
    <div className="field max-sm:stack">
      <input
        readOnly
        value={value}
        aria-label={label}
        onFocus={(e) => e.target.select()}
        className="min-h-12"
      />
      <button
        type="button"
        onClick={async () => {
          await navigator.clipboard?.writeText(value).catch(() => {});
          setDone(true);
          setTimeout(() => setDone(false), 2000);
        }}
        className="btn shrink-0"
      >
        {done ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />}
        {done ? copied : label}
      </button>
    </div>
  );
}
