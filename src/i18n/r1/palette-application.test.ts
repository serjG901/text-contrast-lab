import { describe, expect, it } from "vitest";

import { paletteApplicationLabels } from "./palette-application";

function leaves(value: unknown, prefix = ""): Record<string, string> {
  if (typeof value === "string") {
    return { [prefix]: value };
  }

  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    throw new Error(`Invalid labels at ${prefix}`);
  }

  const result: Record<string, string> = {};

  for (const [key, child] of Object.entries(value)) {
    const path = prefix === "" ? key : `${prefix}.${key}`;

    for (const [leaf, message] of Object.entries(leaves(child, path))) {
      result[leaf] = message;
    }
  }

  return result;
}

describe("palette application labels", () => {
  it("provides matching non-empty labels", () => {
    const ru = leaves(paletteApplicationLabels("ru"));
    const en = leaves(paletteApplicationLabels("en"));

    expect(Object.keys(ru).sort()).toEqual(Object.keys(en).sort());

    for (const message of [...Object.values(ru), ...Object.values(en)]) {
      expect(message.trim().length).toBeGreaterThan(0);
    }
  });

  it("preserves progress and unavailable-result placeholders", () => {
    for (const language of ["ru", "en"] as const) {
      const labels = paletteApplicationLabels(language);

      expect(labels.running).toContain("{completed}");
      expect(labels.running).toContain("{total}");

      expect(labels.completedWithUnavailable).toContain("{count}");
    }
  });

  it("preserves pagination placeholders", () => {
    for (const language of ["ru", "en"] as const) {
      const { range } = paletteApplicationLabels(language).results;

      for (const key of ["from", "to", "filtered", "total", "page", "pages"]) {
        expect(range).toContain(`{${key}}`);
      }
    }
  });

  it("provides separate snapshot-difference messages", () => {
    for (const language of ["ru", "en"] as const) {
      const labels = paletteApplicationLabels(language);

      const messages = [
        labels.sourceChanged,
        labels.colorConditionsChanged,
        labels.presentationChanged,
        labels.invalidCurrentDrafts,
      ];

      expect(new Set(messages).size).toBe(messages.length);
    }
  });

  it("does not define a generic successful-completion message", () => {
    for (const language of ["ru", "en"] as const) {
      expect(paletteApplicationLabels(language)).not.toHaveProperty(
        "completed",
      );
    }
  });
});
