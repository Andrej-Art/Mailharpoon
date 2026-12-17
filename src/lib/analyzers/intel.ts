// Threat-intelligence layer: known-bad lists. A confirmed hit overrides everything else.
// Every source is optional; missing API keys simply skip that source.
import { openPhishEnabled } from "@/lib/feeds";
import { quad9Verdict } from "@/lib/net/doh";
import { getJson } from "@/lib/net/safe-fetch";
import { takeWebRiskLookups } from "@/lib/webrisk-budget";
import { signal, type LayerResult, type Signal } from "./types";
import type { ParsedTarget } from "./url";

export interface IntelData {
  sources: { name: string; status: "hit" | "clean" | "skipped" | "error"; detail?: string }[];
}

const OPENPHISH_FEED = "https://raw.githubusercontent.com/openphish/public_feed/refs/heads/main/feed.txt";
let openphish: { at: number; urls: Set<string>; hosts: Set<string> } | null = null;

async function openPhishFeed() {
  if (openphish && Date.now() - openphish.at < 30 * 60_000) return openphish;
  try {
    const res = await fetch(OPENPHISH_FEED, { signal: AbortSignal.timeout(4000), cache: "no-store" });
    if (!res.ok) return openphish;
    const lines = (await res.text()).split("\n").map((l) => l.trim()).filter(Boolean);
    const hosts = new Set<string>();
    for (const l of lines) {
      try {
        hosts.add(new URL(l).hostname.toLowerCase());
      } catch {}
    }
    openphish = { at: Date.now(), urls: new Set(lines.map((l) => l.replace(/\/$/, ""))), hosts };
  } catch {}
  return openphish;
}

async function safeBrowsing(url: string, key: string) {
  const body = {
    client: { clientId: "mailharpoon", clientVersion: "0.1.0-beta" },
    threatInfo: {
      threatTypes: ["MALWARE", "SOCIAL_ENGINEERING", "UNWANTED_SOFTWARE", "POTENTIALLY_HARMFUL_APPLICATION"],
      platformTypes: ["ANY_PLATFORM"],
      threatEntryTypes: ["URL"],
      threatEntries: [{ url }],
    },
  };
  return getJson<{ matches?: { threatType: string }[] }>(
    `https://safebrowsing.googleapis.com/v4/threatMatches:find?key=${encodeURIComponent(key)}`,
    { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) },
    4000,
  );
}

// Google Web Risk, Lookup API: the successor of Safe Browsing whose terms allow commercial use
// (Safe Browsing is for non-commercial use only). Like the Safe Browsing lookup it sends the
// checked URL to Google. The key travels in a header so that it never ends up in a logged URL.
// The extended-coverage list is left out: it trades precision for reach, and a hit here
// overrides every other layer.
const WEB_RISK_THREATS = ["MALWARE", "SOCIAL_ENGINEERING", "UNWANTED_SOFTWARE"];

/** The link as Google gets it: without credentials and fragment, which no list entry depends on. */
function forLookup(url: string) {
  try {
    const u = new URL(url);
    u.username = "";
    u.password = "";
    u.hash = "";
    return u.href;
  } catch {
    return url;
  }
}

/**
 * The list that names the link, "" when it is on none of them, null when it was not checked:
 * refused, timed out, redirected, or an answer that is not Web Risk's. Only the lists asked
 * for count as a match, so nothing else in an answer can override the other layers.
 */
async function webRisk(uri: string, key: string): Promise<string | null> {
  const q = new URLSearchParams({ uri });
  for (const type of WEB_RISK_THREATS) q.append("threatTypes", type);
  const r = await getJson<unknown>(`https://webrisk.googleapis.com/v1/uris:search?${q}`, { headers: { "x-goog-api-key": key }, redirect: "error" }, 4000);
  if (!r || typeof r !== "object" || Array.isArray(r) || "error" in r) return null;
  const types = (r as { threat?: { threatTypes?: unknown } }).threat?.threatTypes;
  return (Array.isArray(types) ? types : []).find((x): x is string => WEB_RISK_THREATS.includes(x)) ?? "";
}

async function urlhaus(url: string, key: string) {
  return getJson<{ query_status: string; threat?: string; url_status?: string }>(
    "https://urlhaus-api.abuse.ch/v1/url/",
    { method: "POST", headers: { "Auth-Key": key }, body: new URLSearchParams({ url }) },
    4000,
  );
}

/**
 * A link and its destination after redirects are looked up separately. Without a hit the list
 * only counts as clean when every lookup answered: "not checked" is never "safe".
 */
const unchecked = (results: unknown[]) => results.some((r) => r === null);

/** `caller` names who asked (the rate limiter's key), for the per-caller share of the Web Risk budget. */
export async function analyzeIntel(t: ParsedTarget, extraUrls: string[] = [], caller?: string): Promise<LayerResult<IntelData>> {
  const start = Date.now();
  const s: Signal[] = [];
  const sources: IntelData["sources"] = [];
  const urls = [...new Set([t.href, ...extraUrls])];

  const tasks: Promise<void>[] = [];

  // Switched off (OPENPHISH_ENABLED): not queried and not listed among the sources at all.
  if (openPhishEnabled()) {
    tasks.push(
      openPhishFeed().then((feed) => {
        if (!feed) return void sources.push({ name: "OpenPhish", status: "error" });
        const hit = urls.find((u) => feed.urls.has(u.replace(/\/$/, ""))) ?? (feed.hosts.has(t.hostname) && !t.isPrivateSuffix ? t.hostname : null);
        if (hit) {
          s.push({ ...signal("intel", "openphish_hit", 5), override: "malicious" });
          sources.push({ name: "OpenPhish", status: "hit", detail: hit });
        } else sources.push({ name: "OpenPhish", status: "clean" });
      }),
    );
  }

  // Quad9 aggregates about twenty threat feeds into its filtering resolver. It is a strong
  // signal, but not an automatic verdict, because aggregated blocklists do contain mistakes.
  if (!t.isIp) {
    const hosts = [...new Set([t.hostname, ...extraUrls.map((u) => { try { return new URL(u).hostname; } catch { return ""; } }).filter(Boolean)])];
    tasks.push(
      Promise.all(hosts.map(quad9Verdict)).then((vs) => {
        const blocked = hosts.find((_, i) => vs[i] === "blocked");
        if (blocked) {
          s.push(signal("intel", "quad9_blocked", 3.5, { host: blocked }));
          sources.push({ name: "Quad9", status: "hit", detail: blocked });
        } else sources.push({ name: "Quad9", status: vs.every((v) => v === "unknown") ? "error" : "clean" });
      }),
    );
  }

  // Google's list comes from one of two services. Web Risk wins when its key is set; Safe
  // Browsing stays available for non-commercial installations.
  const webRiskKey = process.env.GOOGLE_WEB_RISK_KEY;
  const gsbKey = process.env.GOOGLE_SAFE_BROWSING_KEY;
  if (webRiskKey) {
    // Lookups are billed, so addresses that are the same once trimmed are asked only once, and
    // only while today's budget lasts (WEBRISK_DAILY_LIMIT). Past it the list is not checked: it
    // reports "error" like a failed lookup, never "skipped" like an installation without a key.
    const lookups = [...new Set(urls.map(forLookup))];
    tasks.push(
      takeWebRiskLookups(lookups.length, { caller }).then(async (allowed) => {
        if (!allowed) return void sources.push({ name: "Google Web Risk", status: "error" });
        const rs = await Promise.all(lookups.map((u) => webRisk(u, webRiskKey)));
        const type = rs.find((r) => r);
        if (type) {
          s.push({ ...signal("intel", "webrisk_hit", 5, { type }), override: "malicious" });
          sources.push({ name: "Google Web Risk", status: "hit", detail: type });
        } else sources.push({ name: "Google Web Risk", status: unchecked(rs) ? "error" : "clean" });
      }),
    );
  } else if (gsbKey) {
    tasks.push(
      Promise.all(urls.map((u) => safeBrowsing(u, gsbKey))).then((rs) => {
        const match = rs.flatMap((r) => r?.matches ?? [])[0];
        if (match) {
          s.push({ ...signal("intel", "gsb_hit", 5, { type: match.threatType }), override: "malicious" });
          sources.push({ name: "Google Safe Browsing", status: "hit", detail: match.threatType });
        } else sources.push({ name: "Google Safe Browsing", status: unchecked(rs) ? "error" : "clean" });
      }),
    );
  } else sources.push({ name: "Google Web Risk", status: "skipped" });

  const uhKey = process.env.URLHAUS_AUTH_KEY;
  if (uhKey) {
    tasks.push(
      Promise.all(urls.map((u) => urlhaus(u, uhKey))).then((rs) => {
        const hit = rs.find((r) => r?.query_status === "ok");
        if (hit) {
          s.push({ ...signal("intel", "urlhaus_hit", 5, { threat: hit.threat ?? "malware" }), override: "malicious" });
          sources.push({ name: "URLhaus", status: "hit", detail: `${hit.threat ?? ""} ${hit.url_status ?? ""}`.trim() });
        } else sources.push({ name: "URLhaus", status: unchecked(rs) ? "error" : "clean" });
      }),
    );
  } else sources.push({ name: "URLhaus", status: "skipped" });

  await Promise.all(tasks);
  return { layer: "intel", status: "ok", ms: Date.now() - start, signals: s, data: { sources } };
}
