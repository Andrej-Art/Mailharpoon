"use client";

import clsx from "clsx";
import { useCallback, useEffect, useRef, useState } from "react";

export interface Slide {
  key: string;
  name: string;
  text: string;
  tech: string[];
  readout: [string, string][];
}

const DURATION = 6000;

/**
 * The eight layers as a slider: tabs on top, one slide per layer, progress bar and arrows below.
 * Plays on its own every six seconds while on screen, pauses under the pointer, and listens to the
 * tabs, the arrow keys and a swipe. With reduced motion it does not play.
 */
export function LayerSlider({ slides, example, labels }: { slides: Slide[]; example: string; labels: { prev: string; next: string } }) {
  const n = slides.length;
  const [cur, setCur] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [round, setRound] = useState(0);
  const ref = useRef<HTMLDivElement>(null);
  const paused = useRef(false);
  const onScreen = useRef(false);
  const still = useRef(false);
  const pad = (i: number) => String(i + 1).padStart(2, "0");

  const show = useCallback(
    (k: number) => {
      setCur(((k % n) + n) % n);
      // A new round restarts the progress bar animation even when the slide is the same.
      setRound((r) => r + 1);
    },
    [n],
  );

  useEffect(() => {
    still.current = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const el = ref.current;
    if (!el || !("IntersectionObserver" in window)) {
      onScreen.current = true;
      setRound((r) => r + 1);
      return;
    }
    const io = new IntersectionObserver(
      ([e]) => {
        onScreen.current = e.isIntersecting;
        setRound((r) => r + 1);
      },
      { threshold: 0.3 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  // Each round: play for six seconds, then move on, unless paused, off screen or motion is reduced.
  useEffect(() => {
    const play = onScreen.current && !paused.current && !still.current;
    setPlaying(play);
    if (!play) return;
    const id = setTimeout(() => show(cur + 1), DURATION);
    return () => clearTimeout(id);
  }, [round, cur, show]);

  const pause = (p: boolean) => {
    paused.current = p;
    setRound((r) => r + 1);
  };

  const x0 = useRef<number | null>(null);

  return (
    <div
      ref={ref}
      className={clsx("slider", playing && "playing")}
      style={{ "--dur": `${DURATION}ms` } as React.CSSProperties}
      onPointerEnter={() => pause(true)}
      onPointerLeave={() => pause(false)}
      onKeyDown={(e) => {
        if (e.key === "ArrowRight") show(cur + 1);
        if (e.key === "ArrowLeft") show(cur - 1);
      }}
    >
      <div className="tabs8" role="tablist">
        {slides.map((sl, i) => (
          <button key={sl.key} type="button" role="tab" id={`layer-tab-${sl.key}`} aria-selected={i === cur} aria-controls={`layer-${sl.key}`} onClick={() => show(i)}>
            <b>{pad(i)}</b>
            <span>{sl.name}</span>
          </button>
        ))}
      </div>
      <div className="track">
        <div
          className="slides"
          style={{ "--i": cur } as React.CSSProperties}
          onPointerDown={(e) => {
            x0.current = e.clientX;
          }}
          onPointerUp={(e) => {
            if (x0.current === null) return;
            const dx = e.clientX - x0.current;
            x0.current = null;
            if (Math.abs(dx) > 40) show(dx < 0 ? cur + 1 : cur - 1);
          }}
        >
          {slides.map((sl, i) => (
            <article key={sl.key} id={`layer-${sl.key}`} role="tabpanel" aria-labelledby={`layer-tab-${sl.key}`} className="slide" aria-hidden={i !== cur} {...(i !== cur ? { inert: true } : {})}>
              <div className="slide-text">
                <span className="num">
                  {pad(i)} / {pad(n - 1)}
                </span>
                <h3>{sl.name}</h3>
                <p>{sl.text}</p>
                <div className="chips">
                  {sl.tech.map((c) => (
                    <span key={c}>{c}</span>
                  ))}
                </div>
              </div>
              <div className="readout panel">
                <div className="head">
                  <span>{example}</span>
                  <span>{pad(i)}</span>
                </div>
                <div className="body">
                  {sl.readout.map(([k, v]) => (
                    <div key={k} className="kv">
                      <i>{k}</i>
                      <b>{v}</b>
                    </div>
                  ))}
                </div>
              </div>
            </article>
          ))}
        </div>
      </div>
      <div className="slider-foot">
        <button type="button" className="arrow" aria-label={labels.prev} onClick={() => show(cur - 1)}>
          ←
        </button>
        <div className="progress" aria-hidden>
          <i key={round} />
        </div>
        <span className="counter" aria-live="polite">
          {pad(cur)} / {pad(n - 1)}
        </span>
        <button type="button" className="arrow" aria-label={labels.next} onClick={() => show(cur + 1)}>
          →
        </button>
      </div>
    </div>
  );
}
