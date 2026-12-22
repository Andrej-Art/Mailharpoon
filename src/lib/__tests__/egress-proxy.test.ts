import http from "node:http";
import net from "node:net";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { startEgressProxy, type EgressProxy } from "@/lib/net/egress-proxy";

// One invented name stands for this machine, which the real function would refuse as not public.
vi.mock("@/lib/net/safe-fetch", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/lib/net/safe-fetch")>();
  return { ...original, resolvePublic: async (h: string) => (h === "here.example" ? { address: "127.0.0.1", family: 4 as const, all: ["127.0.0.1"] } : original.resolvePublic(h)) };
});

let proxy: EgressProxy;
let port: number;
beforeAll(async () => {
  proxy = await startEgressProxy();
  port = Number(new URL(proxy.url).port);
});
afterAll(() => proxy.close());

function connect(target: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const s = net.connect(port, "127.0.0.1", () => s.write(`CONNECT ${target} HTTP/1.1\r\nHost: ${target}\r\n\r\n`));
    s.once("data", (d) => {
      resolve(d.toString().split("\r\n")[0]);
      s.destroy();
    });
    s.on("error", reject);
  });
}

function get(url: string): Promise<number> {
  return new Promise((resolve, reject) => {
    http.get({ host: "127.0.0.1", port, path: url, headers: { host: new URL(url).host } }, (res) => {
      res.resume();
      resolve(res.statusCode ?? 0);
    }).on("error", reject);
  });
}

describe("egress proxy for the headless browser", () => {
  it("refuses tunnels to loopback, link-local and private addresses", async () => {
    for (const t of ["127.0.0.1:443", "[::1]:443", "169.254.169.254:443", "168.63.129.16:443", "10.0.0.1:443", "192.168.1.1:443", "localhost:443"]) {
      expect(await connect(t)).toMatch(/403/);
    }
    expect(proxy.blocked()).toBeGreaterThanOrEqual(7);
  });

  it("refuses plain HTTP to internal hosts and odd ports", async () => {
    expect(await get("http://127.0.0.1/")).toBe(403);
    expect(await get("http://169.254.169.254/latest/meta-data/")).toBe(403);
    expect(await get("http://168.63.129.16/machine/")).toBe(403);
    expect(await connect("example.com:22")).toMatch(/403/);
  });

  it("with allowHost, refuses every host it does not release, before any name is resolved", async () => {
    const asked: string[] = [];
    const gated = await startEgressProxy({ allowHost: (h) => (asked.push(h), false) });
    const gport = Number(new URL(gated.url).port);
    try {
      const line = await new Promise<string>((resolve, reject) => {
        const sock = net.connect(gport, "127.0.0.1", () => sock.write("CONNECT Popup.Example.:443 HTTP/1.1\r\nHost: x\r\n\r\n"));
        sock.once("data", (d) => (resolve(d.toString().split("\r\n")[0]), sock.destroy()));
        sock.on("error", reject);
      });
      expect(line).toMatch(/403/);
      const status = await new Promise<number>((resolve, reject) => {
        http.get({ host: "127.0.0.1", port: gport, path: "http://frame.example/", headers: { host: "frame.example" } }, (res) => {
          res.resume();
          resolve(res.statusCode ?? 0);
        }).on("error", reject);
      });
      expect(status).toBe(403);
      expect(asked).toEqual(["popup.example", "frame.example"]); // lower case, without the trailing dot
      expect(gated.blocked()).toBe(0); // refused before resolving: no address was looked at
    } finally {
      await gated.close();
    }
  });

  it("gives no answer of its own when a website does not answer, and leaves the website's errors alone", async () => {
    const ask = () => new Promise<number | string | undefined>((resolve) => {
      http.get({ host: "127.0.0.1", port, path: "http://here.example:8443/", headers: { host: "here.example" } }, (res) => {
        res.resume();
        resolve(res.statusCode);
      }).on("error", (e: NodeJS.ErrnoException) => resolve(e.code));
    });
    const site = http.createServer((_req, res) => void res.writeHead(502).end());
    const silent = net.createServer((s) => void s.once("data", () => s.destroy()));
    await new Promise<void>((r) => site.listen(8443, "127.0.0.1", r));
    expect(await ask()).toBe(502);
    site.closeAllConnections();
    await new Promise((r) => site.close(r));
    expect(await ask()).toBe("ECONNRESET"); // nobody there
    await new Promise<void>((r) => silent.listen(8443, "127.0.0.1", r));
    expect(await ask()).toBe("ECONNRESET"); // takes the connection and closes it
    await new Promise((r) => silent.close(r));
  });
});
