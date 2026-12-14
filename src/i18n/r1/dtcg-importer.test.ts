import { describe, expect, it } from "vitest";

import { enDtcgImporter, ruDtcgImporter } from "./dtcg-importer";

function leafKeys(value: unknown, prefix = ""): string[] {
  if (typeof value === "string") {
    return [prefix];
  }

  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    throw new Error(`Invalid labels at ${prefix}`);
  }

  return Object.entries(value).flatMap(([key, child]) => {
    const path = prefix === "" ? key : `${prefix}.${key}`;
    return leafKeys(child, path);
  });
}

function checkMessages(value: unknown): void {
  if (typeof value === "string") {
    expect(value.trim().length).toBeGreaterThan(0);
    return;
  }

  expect(value).not.toBeNull();
  expect(typeof value).toBe("object");
  expect(Array.isArray(value)).toBe(false);

  for (const child of Object.values(value as Record<string, unknown>)) {
    checkMessages(child);
  }
}

describe("DTCG importer labels", () => {
  it("provides the same nested keys in both languages", () => {
    expect(leafKeys(ruDtcgImporter).sort()).toEqual(
      leafKeys(enDtcgImporter).sort(),
    );
  });

  it("provides non-empty labels and diagnostic messages", () => {
    checkMessages(ruDtcgImporter);
    checkMessages(enDtcgImporter);
  });

  it("preserves pagination and counter placeholders", () => {
    for (const labels of [ruDtcgImporter, enDtcgImporter]) {
      expect(labels.range).toContain("{start}");
      expect(labels.range).toContain("{end}");
      expect(labels.range).toContain("{total}");

      expect(labels.skipped).toContain("{count}");
    }
  });

  it("provides structured owner-error translations", () => {
    for (const labels of [ruDtcgImporter, enDtcgImporter]) {
      expect(Object.keys(labels.ownerErrors).sort()).toEqual([
        "importFailed",
        "invalidImport",
        "tooManyColors",
      ]);
    }
  });

  it("does not refer to an unavailable Apply button in success messages", () => {
    expect(ruDtcgImporter.added).not.toContain("Применить");
    expect(ruDtcgImporter.replaced).not.toContain("Применить");

    expect(enDtcgImporter.added).not.toContain("Apply");
    expect(enDtcgImporter.replaced).not.toContain("Apply");
  });
});
