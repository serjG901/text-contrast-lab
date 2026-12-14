import { describe, expect, it } from "vitest";

import { paletteExportLabels } from "./palette-export";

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

    Object.assign(result, leaves(child, path));
  }

  return result;
}

describe("palette export labels", () => {
  it("provides matching non-empty messages", () => {
    const ru = leaves(paletteExportLabels("ru"));
    const en = leaves(paletteExportLabels("en"));

    expect(Object.keys(ru).sort()).toEqual(Object.keys(en).sort());

    for (const message of [...Object.values(ru), ...Object.values(en)]) {
      expect(message.trim().length).toBeGreaterThan(0);
    }
  });

  it("preserves counter placeholders", () => {
    for (const language of ["ru", "en"] as const) {
      const labels = paletteExportLabels(language);

      expect(labels.partialRequired).toContain("{count}");

      for (const key of ["from", "to", "total"]) {
        expect(labels.range).toContain(`{${key}}`);
        expect(labels.keys.range).toContain(`{${key}}`);

        expect(labels.artifact.mapping.range).toContain(`{${key}}`);
      }

      expect(labels.keys.range).toContain("{page}");
      expect(labels.keys.range).toContain("{pages}");
    }
  });
});
