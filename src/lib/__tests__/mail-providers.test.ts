import { describe, expect, it } from "vitest";
import { analyzeBrand } from "@/lib/analyzers/brand";
import { fastLayers } from "@/lib/analyzers/fast";
import { fuse } from "@/lib/analyzers/fusion";
import { analyzeSender } from "@/lib/analyzers/message";
import { parseTarget } from "@/lib/analyzers/url";
import { chooseLinks } from "@/lib/scan-message";
import { parseMessage } from "@/lib/text/parse";

const PROVIDERS = [
  "outlook.de", "outlook.fr", "outlook.es", "outlook.it", "outlook.at", "live.de", "live.fr", "live.nl", "live.co.uk",
  "yahoo.de", "yahoo.fr", "yahoo.it", "yahoo.co.uk", "ymail.com", "mail.com", "email.com",
];
const IMITATION = ["homoglyph", "typosquat", "typosquat_subdomain", "mixed_script", "brand_in_host"];
const link = (host: string) => analyzeBrand(parseTarget(`https://${host}/`)).signals.map((x) => x.id);
const sender = (domain: string, headers = "", text = "Hello") => analyzeSender(parseMessage(`${headers}From: A <a@${domain}>\nTo: b@example.com\nSubject: News\n\n${text}`), text === "Hello" ? [] : ["paypal"])!.signals.map((x) => x.id);

describe("real mail providers", () => {
  it.each(PROVIDERS)("%s imitates nobody, as a link and as a sender", (domain) => {
    expect(link(domain)).toEqual([]);
    expect(fuse(fastLayers(parseTarget(`https://${domain}/`))).verdict).not.toBe("dangerous");
    expect(sender(domain)).toEqual([]);
  });

  it("count as free mailboxes, but keep the hint for another Return-Path", () => {
    expect(sender("outlook.de", "", "PayPal")).toEqual(sender("gmx.de", "", "PayPal"));
    expect(sender("outlook.de", "Return-Path: <a@other.example.net>\n")).toEqual(["sender_return_path_mismatch"]);
  });

  it("earn a link no trust, and their name no trust for a sender", () => {
    for (const domain of PROVIDERS) expect(fastLayers(parseTarget(`https://${domain}/`)).flatMap((l) => l.signals).filter((x) => x.weight < 0 && x.layer === "brand"), domain).toEqual([]);
    const named = (domain: string) => analyzeSender(parseMessage(`From: Outlook <a@${domain}>\nTo: b@example.com\nSubject: News\n\nHello`), [])!.signals.map((x) => x.id);
    expect(named("outlook.de")).toEqual(named("gmx.de"));
    expect(named("outlook.de")).toContain("sender_display_spoof");
  });

  it("a link to one leaves a message complete, and a conspicuous link moves up", () => {
    const quiet = Array.from({ length: 5 }, (_, i) => ({ url: `https://${PROVIDERS[i]}/a` }));
    const picked = chooseLinks([...quiet, { url: "https://www.google.com/a" }]);
    expect(picked.unchecked).toBe(false);
    const odd = { url: "https://paypa1.com/a" };
    expect(chooseLinks([...["outlook.de", "outlook.at", "ymail.com", "email.com"].map((d) => ({ url: `https://${d}/a` })), odd]).chosen).toContain(odd);
  });

  it.each([
    "0utlook.de", "out1ook.de", "outlok.de", "outlook.xyz", "outlook.net", "yah00.de", "yaho.de", "yahoo.xyz", "yahoo-login.de",
    "yahoo.de.login.example.org", "gmai.com", "mail-paypal.com", "paypa1.yahoo.de",
  ])("%s still imitates one", (host) => {
    expect(link(host).some((x) => IMITATION.includes(x)), link(host).join()).toBe(true);
  });
});
