import { describe, expect, it } from "vitest";
import { getDict } from "@/i18n";
import { tlsErrorCode } from "@/lib/analyzers/network";
import { signal } from "@/lib/analyzers/types";
import { signalText } from "@/lib/signal-text";

describe("certificate errors", () => {
  it("are read by their code, as Node hands it over or as an Error", () => {
    expect(tlsErrorCode("DEPTH_ZERO_SELF_SIGNED_CERT")).toBe("DEPTH_ZERO_SELF_SIGNED_CERT");
    expect(tlsErrorCode(Object.assign(new Error("self-signed certificate"), { code: "DEPTH_ZERO_SELF_SIGNED_CERT" }))).toBe("DEPTH_ZERO_SELF_SIGNED_CERT");
    expect(tlsErrorCode(new Error("self-signed certificate"))).toBeNull();
    expect(tlsErrorCode(null)).toBeNull();
    expect(tlsErrorCode("")).toBeNull();
  });

  it("show the code in the answer text", () => {
    const s = signal("network", "tls_untrusted", 1.2, { error: tlsErrorCode(Object.assign(new Error("x"), { code: "CERT_HAS_EXPIRED" }))! });
    expect(signalText(getDict("en"), s)).toBe("The certificate is not trusted (CERT_HAS_EXPIRED).");
  });
});
