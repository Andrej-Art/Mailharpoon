"use client";

import clsx from "clsx";
import { Check } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { Dict } from "@/i18n/en";

type Help = Dict["help"];
// Which emergency steps belong to which situation; -1 is "close the page", only for a plain click.
const PLANS: { steps: number[]; start: number }[] = [
  { steps: [-1, 4], start: 0.7 },
  { steps: [0, 1, 4], start: 0.15 },
  { steps: [2, 4], start: 0.1 },
  { steps: [3, 4], start: 0.35 },
];
const BEAT_MS = 1300;

/**
 * Pick what happened and watch the matching steps get ticked off while the protection meter climbs
 * back to green. Plays on its own while on screen; a tap picks a plan and stops the cycle.
 */
export function RescuePlan({ t, children }: { t: Help; children?: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  const [still, setStill] = useState(false);
  const [scene, setScene] = useState(0);
  const [beat, setBeat] = useState(0);
  const [paused, setPaused] = useState(false);
  const plan = PLANS[scene];
  const last = plan.steps.length;

  useEffect(() => {
    setStill(window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting), { threshold: 0.25 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    if (still) return setBeat(last);
    if (!visible) return;
    if (beat >= last && paused) return;
    const id = setTimeout(() => {
      if (beat < last) setBeat(beat + 1);
      else {
        setScene((scene + 1) % PLANS.length);
        setBeat(0);
      }
    }, beat < last ? BEAT_MS : BEAT_MS * 4);
    return () => clearTimeout(id);
  }, [beat, last, visible, still, paused, scene]);

  const pick = (i: number) => {
    setPaused(true);
    setScene(i);
    setBeat(0);
  };
  const level = plan.start + (1 - plan.start) * (beat / last);
  const step = (k: number) => (k === -1 ? t.plan.closeTab : t.steps[k]);

  return (
    <div ref={ref}>
      {children}
      <div className="choices" role="group" aria-label={t.plan.ask}>
        {t.plan.choices.map((c, i) => (
          <button key={c} type="button" onClick={() => pick(i)} aria-pressed={i === scene} className="focus-ring">
            {c}
          </button>
        ))}
      </div>
      <div className="panel">
        <div className="head">
          <span>{t.plan.status}</span>
          <span>
            {Math.min(beat, last)} / {last}
          </span>
        </div>
        <div className="body">
          <div className="meter">
            <span className="from">{t.plan.from}</span>
            <i style={{ "--w": `${Math.round(level * 100)}%` } as React.CSSProperties} aria-hidden />
            <span className="to">{t.plan.to}</span>
          </div>
          {PLANS.map((p, sIdx) => (
            // Every plan stays in the page, so all steps are readable without the animation; only the chosen one is shown.
            <ol key={sIdx} hidden={sIdx !== scene} className="space-y-3">
              {p.steps.map((k, j) => {
                const [title, body] = step(k);
                const done = sIdx === scene && beat > j;
                return (
                  <li key={k} className={clsx("grid grid-cols-[auto_1fr] gap-3 transition-opacity duration-500", sIdx === scene && beat < j ? "opacity-70" : "opacity-100")}>
                    <span className={clsx("mt-0.5 grid size-6 place-items-center border transition-colors duration-300", done ? "border-safe bg-safe text-canvas" : "border-hairline-strong text-ink-faint")}>
                      {done ? <Check className="size-4" strokeWidth={3} aria-hidden /> : <span className="font-mono text-[12px]">{j + 1}</span>}
                    </span>
                    <div>
                      <p className={clsx("font-display text-[20px] leading-tight", done ? "text-safe" : "text-ink")}>{title}</p>
                      <p className="small mt-1 mb-0">{body}</p>
                    </div>
                  </li>
                );
              })}
            </ol>
          ))}
          <p className={clsx("cursor mt-4 mb-0 text-safe transition-opacity duration-500", beat >= last ? "opacity-100" : "opacity-0")}>{t.plan.done}</p>
        </div>
      </div>
    </div>
  );
}
