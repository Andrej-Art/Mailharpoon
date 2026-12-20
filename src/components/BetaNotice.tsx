/**
 * Visible beta note: the same "Beta" pill as in the header, then one sentence. The word carries the
 * meaning, the pill colour only repeats it (DESIGN.md: never colour alone).
 */
export function BetaNotice({ label, text, className = "" }: { label: string; text: string; className?: string }) {
  return (
    <p className={`flex flex-wrap items-baseline gap-x-2 gap-y-1 text-[15px] leading-snug text-ink-muted ${className}`}>
      <span className="rounded-full bg-accent-soft px-2 text-[14px] leading-6 font-semibold text-accent">{label}</span>
      <span>{text}</span>
    </p>
  );
}
