"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { Dict, Locale } from "@/i18n";
import { fill } from "@/i18n";
import { TOPICS } from "@/lib/contact-topics";

type Status = { kind: "idle" | "sending" | "sent" } | { kind: "error"; code: keyof Dict["contact"]["errors"]; fields: string[] };

export function ContactForm({ t, locale, email }: { t: Dict["contact"]; locale: Locale; email: string }) {
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  const [topic, setTopic] = useState<(typeof TOPICS)[number]>("general");
  const [prefill, setPrefill] = useState("");
  // A link such as /de/kontakt?topic=mcp_access preselects the topic. A request for a larger
  // quota also starts the message, so that it asks for the one thing we need to know.
  useEffect(() => {
    const match = TOPICS.find((k) => k === new URLSearchParams(window.location.search).get("topic"));
    if (match) setTopic(match);
    if (match === "more_quota") setPrefill(t.quotaMessage);
  }, [t.quotaMessage]);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(e.currentTarget));
    setStatus({ kind: "sending" });
    const res = await fetch("/api/contact", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ...data, locale }),
    }).catch(() => null);
    const json = await res?.json().catch(() => null);
    if (res?.ok) return setStatus({ kind: "sent" });
    const code = (json?.error as keyof Dict["contact"]["errors"]) ?? "send_failed";
    setStatus({ kind: "error", code: code in t.errors ? code : "send_failed", fields: json?.fields ?? [] });
  }

  if (status.kind === "sent") return <p className="border border-safe bg-safe-soft p-5 text-ink" role="status">{t.sent}</p>;

  const bad = (name: string) => status.kind === "error" && status.fields.includes(name);
  const showLink = topic === "wrong_rating" || topic === "listed_domain";

  return (
    <>
      <p className="crumb">{t.topic}</p>
      {/* The topic as a row of chips; the chosen one is sent with the form as before. */}
      <div className="choices wrap-choices" role="radiogroup" aria-label={t.topic}>
        {TOPICS.map((k) => (
          <button key={k} type="button" role="radio" aria-checked={topic === k} onClick={() => setTopic(k)} className="focus-ring">
            {t.topics[k]}
          </button>
        ))}
      </div>
      <form onSubmit={submit} className="form" noValidate>
        <input type="hidden" name="topic" value={topic} />
        <label>
          <span>{t.name}</span>
          <input id="c-name" name="name" maxLength={120} autoComplete="name" />
        </label>
        <label>
          <span>{t.email}</span>
          <input id="c-email" name="email" type="email" required maxLength={254} autoComplete="email" aria-invalid={bad("email")} placeholder={t.emailHint} />
        </label>
        {showLink && (
          <label>
            <span>{t.link}</span>
            <input id="c-link" name="link" maxLength={2048} spellCheck={false} placeholder="https://" className="font-mono" />
          </label>
        )}
        <label>
          <span>{t.message}</span>
          <textarea key={prefill} defaultValue={prefill} id="c-message" name="message" required minLength={10} maxLength={5000} rows={6} placeholder={t.messagePlaceholder} aria-invalid={bad("message")} />
        </label>
        {/* Honeypot: invisible to people and screen readers, bots fill it in. */}
        <div aria-hidden className="absolute -left-[9999px] h-px w-px overflow-hidden">
          <label htmlFor="c-website">Website</label>
          <input id="c-website" name="website" tabIndex={-1} autoComplete="off" />
        </div>
        <p className="small mb-0">
          {t.privacy.split("{link}")[0]}
          <Link href={`/${locale}/datenschutz`} className="text-accent underline underline-offset-4">{t.privacyLink}</Link>
          {t.privacy.split("{link}")[1]}
        </p>
        {status.kind === "error" && (
          <p className="border border-danger bg-danger-soft p-4 text-ink" role="alert">{fill(t.errors[status.code], { email })}</p>
        )}
        <button type="submit" disabled={status.kind === "sending"} className="btn">
          {status.kind === "sending" ? t.sending : t.send}
        </button>
      </form>
    </>
  );
}
