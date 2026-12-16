// Measures the screenshot path end to end: each test message is rendered as a phone screenshot
// (SMS light, SMS dark, email), dropped into the image tab of a running Mailharpoon in a real browser,
// read there by the in-browser OCR, and the text that lands in the message field is compared with the
// original: characters, links, and the message check's verdict (AI and link fetching off).
// Usage: npm run build && npx next start -p 3005, then
//        npx tsx scripts/eval-ocr.mts [http://localhost:3005] [--verbose] [--de] [--styles sms-light,mail]
// The English rows need MH_TEXT_EVAL_EN, the folder text/eval-en of the private data repository; without it,
// only the German messages are used.
// Needs Playwright with Chromium.
import { readFileSync, rmSync, mkdtempSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { extractUrls } from "../src/lib/text/parse";
import { runMessageScan } from "../src/lib/scan-message";

const base = process.argv.slice(2).find((a) => a.startsWith("http")) ?? "http://localhost:3005";
const verbose = process.argv.includes("--verbose");
// Playwright is a tool of this script, not a dependency of the app; require() also finds a global install.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const { chromium } = createRequire(import.meta.url)("playwright") as any;

type Row = { label: number; text: string; lang: "de" | "en" };
const load = (path: string | URL, lang: "de" | "en") => readFileSync(path, "utf8").trim().split("\n").map((l) => ({ ...JSON.parse(l), lang }) as Row);
const english = process.argv.includes("--de") ? undefined : process.env.MH_TEXT_EVAL_EN;
// All German handcrafted messages; the English sample is pre-tokenised spam, so only every 5th row.
const rows = [
  ...load(new URL("../ml/text-eval/de_handcrafted.jsonl", import.meta.url), "de"),
  ...(english ? load(join(english, "en_sample.jsonl"), "en").filter((_, i) => i % 5 === 0) : []),
];
const stylesArg = process.argv.indexOf("--styles");
const only = stylesArg > 0 ? process.argv[stylesArg + 1].split(",") : null;

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
const linkify = (s: string) => esc(s).replace(/(https?:\/\/[^\s]+|www\.[^\s]+)/g, '<u style="color:#0a84ff">$1</u>');
const STYLES: Record<string, (t: string) => string> = {
  "sms-light": (t) => page(false, `<div style="text-align:center;font-size:13px;color:#8e8e93;margin:10px">+49 1577 3920114<br>Textnachricht · Heute 10:12</div><div style="margin:12px 60px 0 14px;padding:10px 14px;border-radius:18px;background:#e9e9eb;font-size:17px;line-height:1.3">${linkify(t)}</div>`),
  "sms-dark": (t) => page(true, `<div style="text-align:center;font-size:13px;color:#8e8e93;margin:10px">+49 1577 3920114<br>Textnachricht · Heute 10:12</div><div style="margin:12px 60px 0 14px;padding:10px 14px;border-radius:18px;background:#262629;font-size:17px;line-height:1.3">${linkify(t)}</div>`),
  mail: (t) => page(false, `<div style="padding:8px 18px;border-bottom:1px solid #ddd;font-size:15px"><b>Kundenservice</b> &lt;service@kunden-info.net&gt;<br><span style="color:#666">An: mich · 10:12</span></div><div style="padding:14px 18px;font-size:16px;line-height:1.45;font-family:Georgia,serif">${linkify(t)}</div>`),
};
function page(dark: boolean, body: string) {
  return `<html><body style="margin:0;font-family:-apple-system,Helvetica,Arial,sans-serif;background:${dark ? "#000" : "#fff"};color:${dark ? "#fff" : "#000"}"><div style="padding:14px 24px;font-weight:600;font-size:17px;display:flex;justify-content:space-between"><span>9:41</span><span>5G 87 %</span></div>${body}</body></html>`;
}

function similarity(a: string, b: string): number {
  const x = a.replace(/\s+/g, " ").trim(), y = b.replace(/\s+/g, " ").trim();
  if (!x.length) return y.length ? 0 : 1;
  let prev = Array.from({ length: y.length + 1 }, (_, j) => j);
  for (let i = 1; i <= x.length; i++) {
    const cur = [i];
    for (let j = 1; j <= y.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (x[i - 1] === y[j - 1] ? 0 : 1));
    prev = cur;
  }
  return Math.max(0, 1 - prev[y.length] / x.length);
}
const verdictOf = async (text: string, lang: "de" | "en") => {
  try {
    return (await runMessageScan(text, { locale: lang, ai: false, links: false }, () => {})).result;
  } catch {
    return { verdict: "safe", score: 0 };
  }
};

const browser = await chromium.launch();
const shotPage = await browser.newPage({ viewport: { width: 390, height: 700 }, deviceScaleFactor: 3 });
const app = await browser.newPage({ viewport: { width: 1280, height: 900 } });
// Only the text in the message field counts here; the scan itself is replayed below without the network.
await app.route("**/api/scan", (r: { fulfill: (o: object) => void }) => r.fulfill({ status: 200, contentType: "application/x-ndjson", body: "" }));
await app.goto(`${base}/de`, { waitUntil: "networkidle" });
const tmp = mkdtempSync(join(tmpdir(), "ocr-eval-"));

const results: { want: string[]; got: string[]; style: string; label: number; sim: number; urls: number; urlsFound: number; same: boolean; read: boolean; ms: number; orig: string; ocr: string; v0: string; v1: string }[] = [];
for (const [style, render] of Object.entries(STYLES).filter(([k]) => !only || only.includes(k))) {
  for (const [i, r] of rows.entries()) {
    await shotPage.setContent(render(r.text));
    const h = await shotPage.evaluate(() => document.body.scrollHeight);
    const file = join(tmp, `${style}-${i}.png`);
    await shotPage.screenshot({ path: file, clip: { x: 0, y: 0, width: 390, height: Math.min(h + 20, 1400) } });
    await app.getByRole("tab", { name: /Screenshot/ }).first().click();
    // The message field keeps the previous text; the new one is whatever differs from it.
    const before: string = await app.evaluate(() => (window as unknown as { __last?: string }).__last ?? "");
    const t0 = Date.now();
    await app.locator("input[type=file]").setInputFiles(file);
    const ocr: string = await app
      .waitForFunction((prev: string) => {
        const t = document.querySelector<HTMLTextAreaElement>("#scan-text");
        if (t?.value && t.value !== prev) return ((window as unknown as { __last?: string }).__last = t.value);
        return document.querySelector('[role="alert"]') ? "\u0000" : false;
      }, before, { timeout: 60_000 })
      .then((h: { jsonValue: () => Promise<string> }) => h.jsonValue())
      .catch(() => "\u0000");
    const ms = Date.now() - t0;
    const read = ocr !== "\u0000";
    const text = read ? ocr : "";
    const want = extractUrls(r.text);
    const got = new Set(extractUrls(text));
    const [v0, v1] = [await verdictOf(r.text, r.lang), read ? await verdictOf(text, r.lang) : { verdict: "none", score: 0 }];
    results.push({ want, got: [...got], style, label: r.label, sim: similarity(r.text, text), urls: want.length, urlsFound: want.filter((u) => got.has(u)).length, same: v0.verdict === v1.verdict, read, ms, orig: r.text, ocr: text, v0: `${v0.verdict} ${v0.score}`, v1: `${v1.verdict} ${v1.score}` });
    // An error message from the last image would end the next wait at once.
    if (!read) await app.goto(`${base}/de`, { waitUntil: "networkidle" });
  }
}
await browser.close();
rmSync(tmp, { recursive: true, force: true });

const pct = (a: number, b: number) => (b ? `${Math.round((100 * a) / b)}%` : "–");
console.log(`In-browser OCR, ${rows.length} messages per style (${rows.filter((r) => r.lang === "de").length} German, ${rows.filter((r) => r.lang === "en").length} English); verdict = message check without AI and link fetching\n`);
console.log("style       read   characters  links found   same verdict  phishing still ≥ suspicious   median ms");
for (const style of Object.keys(STYLES).filter((k) => !only || only.includes(k))) {
  const s = results.filter((r) => r.style === style);
  const phish = s.filter((r) => r.label === 1 && r.v0.split(" ")[0] !== "safe");
  const kept = phish.filter((r) => r.v1.split(" ")[0] === "suspicious" || r.v1.split(" ")[0] === "dangerous");
  const ms = s.map((r) => r.ms).sort((a, b) => a - b)[Math.floor(s.length / 2)];
  const sim = s.reduce((a, r) => a + r.sim, 0) / s.length;
  const urls = s.reduce((a, r) => a + r.urls, 0), found = s.reduce((a, r) => a + r.urlsFound, 0);
  console.log(`${style.padEnd(11)} ${pct(s.filter((r) => r.read).length, s.length).padStart(4)}   ${(Math.round(sim * 1000) / 10 + "%").padStart(9)}   ${`${found}/${urls}`.padStart(9)}   ${pct(s.filter((r) => r.same).length, s.length).padStart(11)}   ${`${kept.length}/${phish.length}`.padStart(26)}   ${String(ms).padStart(9)}`);
}
if (verbose)
  for (const r of results.filter((r) => !r.same || r.urlsFound < r.urls))
    console.log(`\n[${r.style}] ${r.v0} -> ${r.v1}\n  original: ${r.orig.slice(0, 160)}\n  ocr:      ${r.ocr.replace(/\n/g, " ").slice(0, 160)}${r.urlsFound < r.urls ? `\n  links:    ${r.want.join(" ")} -> ${r.got.join(" ") || "none"}` : ""}`);
