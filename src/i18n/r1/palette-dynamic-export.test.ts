import { describe, expect, it } from "vitest";

import { paletteDynamicExportLabels } from "./palette-dynamic-export";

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

describe("palette dynamic export labels", () => {
  it("provides matching non-empty messages", () => {
    const ru = leaves(paletteDynamicExportLabels("ru"));

    const en = leaves(paletteDynamicExportLabels("en"));

    expect(Object.keys(ru).sort()).toEqual(Object.keys(en).sort());

    for (const message of [...Object.values(ru), ...Object.values(en)]) {
      expect(message.trim().length).toBeGreaterThan(0);
    }
  });

  it("preserves verification counters", () => {
    for (const language of ["ru", "en"] as const) {
      const labels = paletteDynamicExportLabels(language);

      for (const key of ["total", "matches", "differs", "unavailable"]) {
        expect(labels.verificationCompleted).toContain(`{${key}}`);
      }
    }
  });

  it("preserves row-search counters", () => {
    for (const language of ["ru", "en"] as const) {
      const labels = paletteDynamicExportLabels(language);

      for (const key of ["from", "to", "filtered", "total"]) {
        expect(labels.picker.range).toContain(`{${key}}`);
      }
    }
  });

  it("reuses shared source labels", () => {
    const ru = paletteDynamicExportLabels("ru");

    expect(ru.native).toBe("Нативная · contrast-color()");

    expect(ru.fallback.title).toBe("Запасная краска текста");
  });
});
