import { describe, expect, it } from "vitest";
import { isPublicIp } from "@/lib/net/safe-fetch";

describe("isPublicIp", () => {
  it.each(["8.8.8.8", "142.251.153.119", "2606:4700:4700::1111", "::ffff:8.8.8.8", "168.63.129.15", "168.63.129.17"])("allows %s", (ip) => expect(isPublicIp(ip)).toBe(true));
  it.each(["127.0.0.1", "10.1.2.3", "172.16.0.1", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "::1", "fc00::1", "fe80::1", "::ffff:127.0.0.1", "::ffff:169.254.169.254", "168.63.129.16", "::ffff:168.63.129.16", "64:ff9b::168.63.129.16", "not-an-ip"])(
    "blocks %s",
    (ip) => expect(isPublicIp(ip)).toBe(false),
  );
});

describe("isPublicIp: IPv6 forms that carry an IPv4 address", () => {
  it.each(["::ffff:8.8.8.8", "::ffff:808:808", "0:0:0:0:0:ffff:808:808", "64:ff9b::8.8.8.8", "64:ff9b::808:808", "2001:4860:4860::8888"])(
    "judges %s by the IPv4 address it carries (public)",
    (ip) => expect(isPublicIp(ip)).toBe(true),
  );
  it.each([
    "0:0:0:0:0:ffff:a9fe:a9fe",
    "0:0:0:0:0:ffff:169.254.169.254",
    "::ffff:a83f:8110",
    "64:ff9b::a9fe:a9fe",
    "64:ff9b::168.63.129.16",
    "64:ff9b:1::a9fe:a9fe",
    "64:ff9b:1::8.8.8.8",
    "::a9fe:a9fe",
    "::169.254.169.254",
    "::8.8.8.8",
    "2002:a9fe:a9fe::1",
    "2002:808:808::1",
    "2001:0:4136:e378:8000:63bf:3fff:fdd2",
  ])("blocks %s", (ip) => expect(isPublicIp(ip)).toBe(false));

  it("leaves plain IPv4 untouched", () => {
    expect(isPublicIp("8.8.8.8")).toBe(true);
    expect(isPublicIp("168.63.129.16")).toBe(false);
  });
});
