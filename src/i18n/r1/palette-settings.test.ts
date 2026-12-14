import { describe, expect, it } from "vitest";

import { paletteSettingsLabels } from "./palette-settings";

function checkLabels(value: unknown): void {
  if (typeof value === "string") {
    expect(value.trim().length).toBeGreaterThan(0);
    return;
  }

  expect(value).not.toBeNull();
  expect(typeof value).toBe("object");

  for (const child of Object.values(value as Record<string, unknown>)) {
    checkLabels(child);
  }
}

describe("palette settings labels", () => {
  it("provides non-empty labels in both languages", () => {
    checkLabels(paletteSettingsLabels("ru"));
    checkLabels(paletteSettingsLabels("en"));
  });

  it("provides the same nested keys in both languages", () => {
    function keys(value: Record<string, unknown>, prefix = ""): string[] {
      return Object.entries(value).flatMap(([key, child]) => {
        const path = prefix === "" ? key : `${prefix}.${key}`;

        return typeof child === "string"
          ? [path]
          : keys(child as Record<string, unknown>, path);
      });
    }

    expect(
      keys(
        paletteSettingsLabels("ru") as unknown as Record<string, unknown>,
      ).sort(),
    ).toEqual(
      keys(
        paletteSettingsLabels("en") as unknown as Record<string, unknown>,
      ).sort(),
    );
  });
});
