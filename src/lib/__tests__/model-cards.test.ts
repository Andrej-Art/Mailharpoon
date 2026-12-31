import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Every model card names the licence of the model and its sources; a new card must not lose them (ml/model_card.py).
describe("model cards", () => {
  const cards = readdirSync("ml").filter((f) => f.endsWith("-card.json"));

  it("covers the five models", () => {
    expect(cards).toHaveLength(5);
  });

  it.each(cards)("%s has license and attribution", (file) => {
    const card = JSON.parse(readFileSync(`ml/${file}`, "utf8"));
    expect(card.license).toMatch(/^CC BY-NC 4\.0 /);
    expect(card.attribution.length).toBeGreaterThan(0);
  });
});
