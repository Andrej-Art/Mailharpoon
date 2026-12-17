// The client IP is used to key the rate limiter and the per-person trends counter, so it must
// come from a hop we trust — never from the raw, caller-supplied part of the request.
//
// A caller can put anything in X-Forwarded-For, and the LEFTMOST entry is exactly the part they
// supply. Keying on it lets one actor pose as countless clients: rotate the header to slip past
// the rate limit (F-2), and produce a fresh `who = sha256(day|ip|token)` each time to inflate the
// trends HyperLogLog people-count (F-3). So we derive the IP as follows:
//
//   1. Prefer `x-real-ip`. On Vercel (and most managed proxies) the platform sets this to the real
//      client address and strips any client-supplied copy, so it cannot be forged.
//   2. Otherwise read `x-forwarded-for` from the RIGHT, skipping the known number of trusted
//      proxies in front of the app (`TRUSTED_PROXY_COUNT`, default 1). Each trusted proxy appends
//      the address it received the request from, so the entry N-from-the-right is what our
//      outermost trusted proxy actually observed — not the caller's forged left value. The index
//      is clamped so a short or forged header can never select a left (caller-supplied) entry.
//   3. Fall back to "anon" when nothing trustworthy is present.
//
// This removes the trivial header-spoof bypass but does NOT replace a platform rate-limit / WAF
// rule (e.g. a Vercel Firewall rule in front of /api/scan) — keep that as defense in depth.
const TRUSTED_PROXY_COUNT = Math.max(1, Number(process.env.TRUSTED_PROXY_COUNT ?? 1));

export function clientIp(req: Request): string {
  const realIp = req.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;

  const xff = req.headers.get("x-forwarded-for");
  if (xff) {
    const parts = xff.split(",").map((p) => p.trim()).filter(Boolean);
    if (parts.length) return parts[Math.max(0, parts.length - TRUSTED_PROXY_COUNT)];
  }
  return "anon";
}

/**
 * The address a rate limit counts: an IPv6 address by its /64 network ("2001:db8:1:2::/64"),
 * since one connection usually gets a whole /64 and could otherwise pose as countless clients.
 * IPv4, also written as IPv6 (::ffff:203.0.113.7), counts by the full address.
 */
export function limitKey(ip: string): string {
  const v = ip.trim().replace(/^\[|\]$/g, "").replace(/%.*$/, "").toLowerCase();
  if (!v.includes(":")) return v;
  const halves = v.split("::");
  if (halves.length > 2) return v;
  const part = (s: string) => (s ? s.split(":") : []);
  const head = part(halves[0]);
  const tail = halves.length === 2 ? part(halves[1]) : [];
  // An IPv4 part at the end takes the room of two groups.
  const v4 = tail.at(-1)?.includes(".") ? tail.at(-1)! : head.at(-1)?.includes(".") ? head.at(-1)! : null;
  const width = head.length + tail.length + (v4 ? 1 : 0);
  if (width > 8 || (halves.length === 1 && width !== 8)) return v;
  const groups = [...head, ...Array(halves.length === 2 ? 8 - width : 0).fill("0"), ...tail];
  if (groups.slice(0, 5).every((g) => /^0{1,4}$/.test(g)) && groups[5] === "ffff") {
    if (v4) return v4;
    // The same IPv4 address in hex groups (::ffff:cb00:7107).
    if (groups.slice(6).every((g) => /^[0-9a-f]{1,4}$/.test(g))) {
      const [hi, lo] = groups.slice(6).map((g) => parseInt(g, 16));
      return [hi >> 8, hi & 255, lo >> 8, lo & 255].join(".");
    }
  }
  const net = groups.slice(0, 4);
  if (!net.every((g) => /^[0-9a-f]{1,4}$/.test(g))) return v;
  return `${net.map((g) => g.replace(/^0+(?=.)/, "")).join(":")}::/64`;
}
