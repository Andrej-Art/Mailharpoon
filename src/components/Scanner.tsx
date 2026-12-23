"use client";

import clsx from "clsx";
import { Loader2, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { Fused } from "@/lib/analyzers/fusion";
import type { LayerResult } from "@/lib/analyzers/types";
import { MESSAGE_LIMIT } from "@/lib/message-limit";
import type { LinkSummary, MessageMeta, Report as ReportT, ScanEvent, ScanTarget } from "@/lib/scan";
import type { Dict, Locale } from "@/i18n";
import { QrInput } from "./QrInput";
import { Report } from "./Report";

const URL_EXAMPLES = [
  "http://paypal.com.account-verify-login.top/signin?session=8f2a",
  "https://www.arnazon-prime-support.com/login",
  "https://de.wikipedia.org/wiki/Phishing",
];

const MESSAGE_EXAMPLES: Record<Locale, string[]> = {
  de: [
    "DHL: Ihr Paket konnte nicht zugestellt werden. Bitte zahlen Sie die offene Zollgebühr von 1,99 EUR innerhalb von 24 Stunden: https://dhl-zustellung-de.info/track",
    "Hallo Mama, das ist meine neue Nummer. Mein Handy ist ins Wasser gefallen. Kannst du mir schnell schreiben? Ich muss heute noch eine Rechnung bezahlen.",
    "Hallo Herr Weber, wie besprochen sende ich Ihnen das Angebot für die Gartenarbeiten bis Ende der Woche. Mit freundlichen Grüßen, Tobias Klein",
  ],
  en: [
    "USPS: Your package could not be delivered. Please pay the outstanding customs fee of $1.99 within 24 hours: https://usps-redelivery-fee.info/track",
    "Hi Mum, this is my new number. My phone fell in the water. Can you message me quickly? I need to pay a bill today.",
    "Hi Mr Weber, as discussed I will send you the quote for the garden work by the end of the week. Kind regards, Tobias Klein",
  ],
};

type Mode = "url" | "message";
type Tab = Mode | "qr";

export interface ScanState {
  phase: "idle" | "scanning" | "done" | "error";
  mode: Mode;
  target?: ScanTarget;
  message?: MessageMeta;
  links: LinkSummary[];
  layers: LayerResult[];
  result?: Fused;
  report?: ReportT;
  error?: string;
}

const initial = (mode: Mode): ScanState => ({ phase: "idle", mode, layers: [], links: [] });

/** The check field in the centre of the hero: tabs, field, examples. The result renders below the hero. */
export function Scanner({ t, locale }: { t: Dict; locale: Locale }) {
  const [mode, setMode] = useState<Tab>("url");
  const [url, setUrl] = useState("");
  const [text, setText] = useState("");
  const [state, setState] = useState<ScanState>(initial("url"));
  const scanMode: Mode = mode === "message" ? "message" : "url";
  const abortRef = useRef<AbortController | null>(null);
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  const [pasted, setPasted] = useState<File | null>(null);

  // A screenshot pasted into the link or message field goes to the image tab.
  const onPasteImage = (e: React.ClipboardEvent) => {
    const file = [...e.clipboardData.files].find((f) => f.type.startsWith("image/"));
    if (!file) return;
    e.preventDefault();
    setMode("qr");
    setPasted(file);
  };

  const scan = useCallback(
    async (m: Mode, raw: string) => {
      const value = raw.trim();
      if (!value) return;
      abortRef.current?.abort();
      const ctrl = new AbortController();
      abortRef.current = ctrl;
      setState({ ...initial(m), phase: "scanning" });
      // Only links are put into the address bar; messages may contain personal data.
      window.history.replaceState(null, "", m === "url" ? `?${new URLSearchParams({ url: value })}#scanner` : `${window.location.pathname}#scanner`);
      setTimeout(() => document.getElementById("report-slot")?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);

      try {
        const res = await fetch("/api/scan", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(m === "url" ? { mode: "url", url: value, locale } : { mode: "message", text: value.slice(0, MESSAGE_LIMIT), ...(value.length > MESSAGE_LIMIT ? { truncated: true } : {}), locale }),
          signal: ctrl.signal,
        });
        if (!res.ok || !res.body) {
          const body = await res.json().catch(() => ({}));
          setState({ ...initial(m), phase: "error", error: body.error === "rate_limited" ? "rate_limited" : "scan_failed" });
          return;
        }
        const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
        let buffer = "";
        for (;;) {
          const { value: chunk, done } = await reader.read();
          if (done) break;
          buffer += chunk;
          const lines = buffer.split("\n");
          buffer = lines.pop() ?? "";
          for (const line of lines) {
            if (!line.trim()) continue;
            const ev = JSON.parse(line) as ScanEvent;
            setState((s): ScanState => {
              switch (ev.type) {
                case "target":
                  return { ...s, target: ev.target };
                case "message":
                  return { ...s, message: ev.message };
                case "link":
                  return { ...s, links: [...s.links, ev.link] };
                case "layer":
                  return { ...s, layers: [...s.layers, ev.layer], result: ev.preliminary };
                case "report":
                  return {
                    phase: "done",
                    mode: m,
                    target: ev.report.target,
                    message: ev.report.message,
                    links: ev.report.links ?? [],
                    layers: ev.report.layers,
                    result: ev.report.result,
                    report: ev.report,
                  };
                case "error":
                  return {
                    ...initial(m),
                    phase: "error",
                    error: ev.code.startsWith("invalid_url") ? "invalid_url" : ev.code === "empty_message" ? "empty_message" : "scan_failed",
                  };
                default:
                  return s;
              }
            });
          }
        }
      } catch (e) {
        if ((e as Error).name !== "AbortError") setState({ ...initial(m), phase: "error", error: "network" });
      }
    },
    [locale],
  );

  useEffect(() => {
    // The report renders full-width below the hero, outside this narrow column.
    setSlot(document.getElementById("report-slot"));
    const params = new URLSearchParams(window.location.search);
    const initialUrl = params.get("url");
    if (initialUrl) {
      setUrl(initialUrl);
      scan("url", initialUrl);
    } else if (params.get("tab") === "message") {
      setMode("message");
    } else if (window.matchMedia("(hover: hover) and (pointer: fine)").matches) {
      // On a desktop the field is ready to paste into; on a phone the keyboard would cover the page.
      document.getElementById("scan-url")?.focus({ preventScroll: true });
    }
    return () => abortRef.current?.abort();
  }, [scan]);

  const tooLong = text.trim().length > MESSAGE_LIMIT;
  const busy = state.phase === "scanning";
  const examples = mode === "url" ? URL_EXAMPLES : mode === "message" ? MESSAGE_EXAMPLES[locale] : [];
  const exampleLabels = mode === "url" ? t.hero.examples : t.hero.messageExamples;

  // A QR code usually holds a link; anything else (text, payment data) is checked as a message.
  const onQr = (content: string) => {
    const looksLikeLink = /^(https?:\/\/|www\.)\S+$/i.test(content.trim());
    if (looksLikeLink) setUrl(content.trim());
    else setText(content);
    scan(looksLikeLink ? "url" : "message", content);
  };

  // Text read out of a screenshot is shown in the message tab and checked like a pasted message.
  const onScreenshotText = (content: string) => {
    setPasted(null);
    setText(content);
    setMode("message");
    scan("message", content);
  };

  const reset = () => {
    setState(initial(scanMode));
    setUrl("");
    setText("");
    window.history.replaceState(null, "", window.location.pathname);
    document.getElementById(mode === "url" ? "scan-url" : "scan-text")?.focus();
  };

  const tabLabel = (m: Tab) => (m === "qr" ? t.hero.tabs.qr : t.hero.tabsShort[m]);

  return (
    <div className="checker big">
      <div role="tablist" aria-label="Mode" className="tabs">
        {(["url", "message", "qr"] as const).map((m) => (
          <button key={m} type="button" role="tab" aria-selected={mode === m} onClick={() => setMode(m)} className="focus-ring">
            {tabLabel(m)}
          </button>
        ))}
      </div>

      {mode === "qr" ? (
        <div className="field stack">
          <QrInput t={t} onDecoded={onQr} onText={onScreenshotText} pasted={pasted} />
        </div>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            scan(scanMode, scanMode === "url" ? url : text);
          }}
          className={clsx("field", mode === "message" && "stack")}
          role="search"
        >
          {mode === "url" ? (
            <>
              <label htmlFor="scan-url" className="sr-only">URL</label>
              <input
                id="scan-url"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder={t.hero.placeholder}
                autoComplete="off"
                autoCapitalize="off"
                spellCheck={false}
                inputMode="url"
                enterKeyHint="go"
                onFocus={keepSubmitVisible}
                onPaste={onPasteImage}
              />
              {url && (
                <button
                  type="button"
                  onClick={() => {
                    setUrl("");
                    document.getElementById("scan-url")?.focus();
                  }}
                  aria-label={t.hero.clear}
                  title={t.hero.clear}
                  className="grid w-10 shrink-0 place-items-center text-ink-faint transition-colors hover:text-ink focus-visible:text-ink"
                >
                  <X className="size-4" aria-hidden />
                </button>
              )}
              <SubmitButton busy={busy} disabled={!url.trim()} t={t} />
            </>
          ) : (
            <>
              <label htmlFor="scan-text" className="sr-only">{t.hero.tabs.message}</label>
              <textarea
                id="scan-text"
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder={t.hero.messagePlaceholder}
                rows={6}
                onFocus={keepSubmitVisible}
                onPaste={onPasteImage}
                spellCheck={false}
                className="block w-full resize-y leading-relaxed max-sm:h-36"
              />
              <div className="flex items-center justify-between gap-3 border-t border-hairline-strong pl-4">
                <span role="status" className={clsx("text-[12px]", tooLong ? "py-2 text-ink" : "font-mono text-ink-faint tabular-nums")}>
                  {tooLong ? t.hero.tooLong.replace("{max}", MESSAGE_LIMIT.toLocaleString(locale)) : `${text.length.toLocaleString(locale)} ${t.hero.chars}`}
                </span>
                <SubmitButton busy={busy} disabled={!text.trim()} t={t} className="min-h-[52px] !border-t-0 !border-l" />
              </div>
            </>
          )}
        </form>
      )}

      {examples.length > 0 && (
        <div className="examples">
          <span className="border-0 p-0 text-ink-muted">{t.hero.try}:</span>
          {examples.map((ex, i) => (
            <button
              key={ex}
              type="button"
              onClick={() => {
                if (scanMode === "url") setUrl(ex);
                else setText(ex);
                scan(scanMode, ex);
              }}
              className="focus-ring"
            >
              {exampleLabels[i]}
            </button>
          ))}
        </div>
      )}
      {mode === "message" && (
        <>
          <p className="small mt-3 mb-0">{t.hero.messagePrivacy}</p>
          {state.phase === "idle" && <p className="small mt-3 mb-0">{t.messageNote}</p>}
        </>
      )}
      {mode === "qr" && <p className="small mt-3 mb-0">{t.hero.qrPrivacy}</p>}

      {state.phase !== "idle" && slot && createPortal(<Report state={state} t={t} locale={locale} onReset={reset} />, slot)}
    </div>
  );
}

/**
 * On a phone the soft keyboard covers the lower part of the screen when a field gets focus. The
 * browser scrolls the field into view, but the submit button below it can stay hidden, so this
 * scrolls just far enough to show the button as well.
 */
function keepSubmitVisible(e: React.FocusEvent<HTMLElement>) {
  const button = e.currentTarget.closest("form")?.querySelector<HTMLElement>('button[type="submit"]');
  if (!button || !window.matchMedia("(pointer: coarse)").matches) return;
  const viewport = window.visualViewport;
  const show = () => {
    viewport?.removeEventListener("resize", show);
    window.clearTimeout(timer);
    button.scrollIntoView({ block: "nearest", behavior: "smooth" });
  };
  // Whichever comes first: the keyboard resizing the viewport, or 400 ms. The other is cancelled,
  // so a later resize (turning the phone) does not scroll unexpectedly.
  viewport?.addEventListener("resize", show);
  const timer = window.setTimeout(show, 400);
}

function SubmitButton({ busy, disabled, t, className }: { busy: boolean; disabled: boolean; t: Dict; className?: string }) {
  return (
    <button type="submit" disabled={busy || disabled} className={clsx("btn", className)}>
      {busy && <Loader2 className="size-4 animate-spin" aria-hidden />}
      {busy ? t.hero.scanning : t.hero.button}
    </button>
  );
}
