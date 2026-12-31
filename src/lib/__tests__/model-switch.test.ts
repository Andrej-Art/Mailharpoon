import { afterEach, describe, expect, it, vi } from "vitest";
import { analyzeLexical, type LexicalData } from "@/lib/analyzers/lexical";
import { fastLayers } from "@/lib/analyzers/fast";
import { modelOn, type SwitchedModel } from "@/lib/analyzers/model-switch";
import { analyzePageModel } from "@/lib/analyzers/page-model";
import { PAGE_FEATURE_NAMES } from "@/lib/analyzers/page-features";
import type { PageData } from "@/lib/analyzers/page";
import type { LayerResult } from "@/lib/analyzers/types";
import { parseTarget } from "@/lib/analyzers/url";
import { evaluateChecks } from "@/lib/checks";

afterEach(() => vi.unstubAllEnvs());

const ALL: SwitchedModel[] = ["domain", "platform", "page"];
const DOMAIN = "https://name.example/";
const PLATFORM = "https://some-page-name.pages.dev/";
const lexical = (url: string) => analyzeLexical(parseTarget(url));
const ids = (l: LayerResult) => l.signals.map((s) => s.id);
const page = { layer: "page", status: "ok", ms: 1, signals: [], data: { fetched: true, modelFeatures: PAGE_FEATURE_NAMES.map(() => 0) } as unknown as PageData } as LayerResult<PageData>;
const modelRow = (l: LayerResult) => evaluateChecks([l]).flatMap((g) => g.rows).find((r) => r.id === "model")!.status;

describe("MH_MODELS_OFF", () => {
  it.each([
    [undefined, ALL], ["", ALL], ["  ", ALL], ["page", ["domain", "platform"]], ["domain,platform", ["page"]], ["Domain, PAGE", ["platform"]], ["domain platform page", []],
    // Nobody may believe a model is off while it runs.
    ["pagemodel", []], ["page;domain", []], ["off", []], ["none", []],
  ])("%s leaves on: %s", (off, on) => {
    expect(ALL.filter((m) => modelOn(m, off))).toEqual(on);
  });

  it("changes nothing while it is unset", () => {
    expect(ids(lexical(DOMAIN))).toContain("ml_domain");
    expect(lexical(DOMAIN).data).not.toHaveProperty("modelOff");
    expect(lexical(PLATFORM).data!.modelProbability).toBeTypeOf("number");
    expect(analyzePageModel(page).status).toBe("ok");
  });

  it("domain: the address is checked without it, and the report says it did not run", () => {
    const before = lexical("http://name.example/");
    vi.stubEnv("MH_MODELS_OFF", "domain");
    const after = lexical("http://name.example/");
    expect(ids(after)).toEqual(ids(before).filter((id) => id !== "ml_domain"));
    expect(after.data).toMatchObject({ modelProbability: null, features: null, modelOff: true } satisfies Partial<LexicalData>);
    expect([modelRow(before), modelRow(after)]).toEqual([expect.stringMatching(/risk|trust/), "skipped"]);
    expect(lexical(PLATFORM).data!.modelProbability).toBeTypeOf("number");
    expect(fastLayers(parseTarget(DOMAIN)).flatMap(ids)).not.toContain("ml_domain");
  });

  it("platform: only the platform itself counts, and nothing of the model stays on its signal", () => {
    vi.stubEnv("MH_MODELS_OFF", "platform");
    const l = lexical(PLATFORM);
    expect(ids(l)).toContain("free_hosting");
    expect(ids(l)).not.toContain("ml_platform_label");
    expect(l.signals.find((s) => s.id === "free_hosting")!.params).not.toHaveProperty("p");
    expect(l.data).toMatchObject({ modelProbability: null, modelOff: true });
    expect(modelRow(l)).toBe("skipped");
    expect(ids(lexical(DOMAIN))).toContain("ml_domain");
  });

  it("page: the layer is skipped as switched off, not as failed", () => {
    vi.stubEnv("MH_MODELS_OFF", "page");
    expect(analyzePageModel(page)).toMatchObject({ status: "skipped", signals: [], note: "disabled" });
    expect(ids(lexical(DOMAIN))).toContain("ml_domain");
  });
});
