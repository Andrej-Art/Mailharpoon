"use client";

import Image from "next/image";
import { useEffect, useRef } from "react";

/**
 * The collage behind the hero: full-bleed plate with scanlines, a pink spot and pings on the bait,
 * the vignette that keeps the field readable, and a slow sweep. On a fine pointer the plate follows
 * the cursor a little; with reduced motion it stands still.
 */
export function HeroStage() {
  const fit = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = fit.current;
    const hero = el?.closest<HTMLElement>(".hero");
    if (!el || !hero) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const fine = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
    if (reduce || !fine) return;
    let raf = 0;
    let px = 0;
    let py = 0;
    const move = (e: PointerEvent) => {
      const r = hero.getBoundingClientRect();
      px = ((e.clientX - r.left) / r.width - 0.5) * 2;
      py = ((e.clientY - r.top) / r.height - 0.5) * 2;
      if (!raf)
        raf = requestAnimationFrame(() => {
          raf = 0;
          el.style.setProperty("--px", px.toFixed(3));
          el.style.setProperty("--py", py.toFixed(3));
        });
    };
    const leave = () => {
      el.style.setProperty("--px", "0");
      el.style.setProperty("--py", "0");
    };
    hero.addEventListener("pointermove", move);
    hero.addEventListener("pointerleave", leave);
    return () => {
      hero.removeEventListener("pointermove", move);
      hero.removeEventListener("pointerleave", leave);
      cancelAnimationFrame(raf);
    };
  }, []);
  return (
    <div className="stage" aria-hidden>
      <div className="stage-fit" ref={fit}>
        <Image src="/collage/stage.png" alt="" width={2016} height={1134} priority sizes="100vw" />
        <i className="spot" />
        <i className="ping" />
        <i className="ping p2" />
      </div>
      <div className="vignette" />
      <div className="sweep" />
    </div>
  );
}
