// Headless Chromium for the rendered page check. On Vercel the packaged @sparticuz/chromium
// build is used; locally an installed Chrome (or CHROME_PATH). Locally one browser is shared
// by all scans and every scan gets its own isolated context. The serverless build runs
// single-process, where extra contexts crash, so there every scan gets a fresh browser.
import { existsSync } from "node:fs";
import puppeteer, { type Browser, type Page } from "puppeteer-core";

const LOCAL_CANDIDATES: Record<string, string[]> = {
  darwin: ["/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/Applications/Chromium.app/Contents/MacOS/Chromium"],
  linux: ["/usr/bin/google-chrome", "/usr/bin/google-chrome-stable", "/usr/bin/chromium", "/usr/bin/chromium-browser"],
  win32: ["C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe"],
};

const serverless = () => Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME);
const localChrome = () => process.env.CHROME_PATH || LOCAL_CANDIDATES[process.platform]?.find((p) => existsSync(p));

export function renderEnabled(): boolean {
  if (process.env.RENDER_DISABLED === "1") return false;
  return serverless() || Boolean(localChrome());
}

// Network hardening. Every context gets its own vetted proxy (egress-proxy.ts); the browser
// default points at a closed port so nothing can leave unproxied. Chrome may not resolve any
// name itself, which rules out DNS rebinding behind the proxy's back.
const CLOSED_PROXY = "http://127.0.0.1:9";
const HARDENING = [
  "--proxy-bypass-list=<-loopback>",
  "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1",
  "--force-webrtc-ip-handling-policy=disable_non_proxied_udp",
  "--webrtc-ip-handling-policy=disable_non_proxied_udp",
  "--disable-background-networking",
  "--disable-component-update",
  "--disable-default-apps",
  "--disable-extensions",
  "--disable-sync",
  "--no-default-browser-check",
  "--no-first-run",
  "--mute-audio",
  // Google Chrome connects to its search engine ahead of a search (PreconnectToSearch, Prewarm), asks it for every new profile
  // which search functions there are (Aim...) and asks its autofill service about forms on a page.
  // The check needs neither, and nothing about a checked page should go there.
  // It also tries https first and shows a warning of its own instead of a page that only answers over http (Https...).
  // The check has to see the address it was given.
  "--disable-features=AutofillServerCommunication,PreconnectToSearch,Prewarm,AimEnabled,AimServerRequestOnStartupEnabled,AimServerRequestOnIdentityChangeEnabled,HttpsUpgrades,HttpsFirstBalancedMode,HttpsFirstBalancedModeAutoEnable,HttpsFirstModeIncognito,HttpsFirstModeV2ForEngagedSites",
  // Kits hide from automated browsers via navigator.webdriver; the scan should see what a person sees.
  "--disable-blink-features=AutomationControlled",
];

// Lambda defaults that would make the scan browser less like a person's browser.
const DROP = new Set(["--disable-web-security", "--allow-running-insecure-content"]);

/**
 * Batch runs that collect features (never the live service) can set, once and before the first page:
 * - userAgent: the user agent of the whole browser, as a start option, so every request carries it, also those of
 *   workers and subresources (security review of the feature crawl);
 * - noSpeculation: no speculative loading of pages the visitor did not open (prefetch, prerender).
 * Changing them closes a shared browser that is running, so the next page starts one with the new options.
 */
export interface BrowserConfig {
  userAgent?: string;
  noSpeculation?: boolean;
}
let config: BrowserConfig = {};
// One change at a time: a second call waits until the browser of the first is closed, so none is left running.
let configuring: Promise<void> = Promise.resolve();
export function configureBrowser(next: BrowserConfig): Promise<void> {
  if (next.userAgent !== undefined && !/^[\x20-\x7e]{1,256}$/.test(next.userAgent)) throw new Error("user agent: printable ASCII, at most 256 characters");
  configuring = configuring.then(async () => {
    config = { ...next };
    await restartBrowser();
  });
  return configuring;
}
/** The user agent set with configureBrowser, if any; pages use it instead of their default. */
export const configuredUserAgent = (): string | undefined => config.userAgent;
/** Closes the shared local browser; the next page starts a fresh one (batch runs restart it every few pages). */
export async function restartBrowser(): Promise<void> {
  const p = browserP;
  browserP = null;
  await p?.then((b) => b.close()).catch(() => {});
}
/** Browsers this process has started and not yet seen close (for tests: none may be left behind). */
let open = 0;
export const openBrowsers = () => open;
const configArgs = () => [
  ...(config.userAgent ? [`--user-agent=${config.userAgent}`] : []),
  ...(config.noSpeculation ? ["--disable-features=Prerender2,SpeculationRulesPrefetchFuture,NoStatePrefetch", "--dns-prefetch-disable"] : []),
];

let browserP: Promise<Browser> | null = null;
let active = 0;
let idleTimer: ReturnType<typeof setTimeout> | null = null;

async function launch(proxy: string): Promise<Browser> {
  const b = await start(proxy);
  open++;
  b.once("disconnected", () => open--);
  return b;
}

async function start(proxy: string): Promise<Browser> {
  const args = [`--proxy-server=${proxy}`, ...HARDENING, ...configArgs()];
  if (serverless()) {
    const chromium = (await import("@sparticuz/chromium")).default;
    chromium.setGraphicsMode = false;
    return puppeteer.launch({
      args: await puppeteer.defaultArgs({ args: [...chromium.args.filter((a) => !DROP.has(a)), ...args], headless: "shell" }),
      executablePath: await chromium.executablePath(),
      headless: "shell",
    });
  }
  return puppeteer.launch({ executablePath: localChrome(), headless: true, args });
}

export interface Lease {
  /** Opens a page whose traffic goes through the given egress proxy. */
  newPage(): Promise<Page>;
  release(): Promise<void>;
}

/** A browser session for one scan, all traffic through `proxy`. Release it when done. */
export async function acquireBrowser(proxy: string): Promise<Lease> {
  if (serverless()) {
    const browser = await launch(proxy);
    return {
      newPage: () => browser.newPage(),
      release: () => browser.close().catch(() => {}),
    };
  }
  if (idleTimer) clearTimeout(idleTimer);
  active++;
  if (!browserP) {
    // The shared browser's own default points at a closed port, so nothing leaves unproxied.
    const p = launch(CLOSED_PROXY);
    browserP = p;
    // Only this browser's own end clears the slot: an older browser closing late must not drop a newer one.
    p.then((b) => b.on("disconnected", () => browserP === p && (browserP = null))).catch(() => browserP === p && (browserP = null));
  }
  try {
    const browser = await browserP;
    const context = await browser.createBrowserContext({ proxyServer: proxy, proxyBypassList: ["<-loopback>"] });
    return {
      newPage: () => context.newPage(),
      release: async () => {
        await context.close().catch(() => {});
        release();
      },
    };
  } catch (e) {
    release();
    throw e;
  }
}

function release() {
  active = Math.max(0, active - 1);
  if (active === 0) {
    // Free the memory of an idle local browser.
    idleTimer = setTimeout(() => {
      const p = browserP;
      browserP = null;
      p?.then((b) => b.close()).catch(() => {});
    }, 60_000);
    idleTimer.unref?.();
  }
}
