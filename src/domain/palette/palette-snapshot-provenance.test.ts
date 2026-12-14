import { describe, expect, it } from "vitest";

import { parseHex } from "../colors/srgb";

import { createExperiment, defaultBackdrop } from "../experiment/configuration";

import { createPalette } from "./palette";

import { createPaletteSnapshot, paletteColorKey } from "./palette-snapshot";

function configuration() {
  return createExperiment(
    {
      label: "Продукты",
      text: "Текстовый образец.",
    },
    defaultBackdrop(false),
  );
}

describe("palette snapshot provenance", () => {
  it("captures an independent token path", () => {
    const sourcePath = ["brand", "accent", "$root"];

    const entries = createPalette({
      kind: "custom",

      colors: [
        {
          id: "local-1",
          name: "Accent",
          input: parseHex("#2080df80"),
          path: sourcePath,
        },
      ],
    });

    const snapshot = createPaletteSnapshot(configuration(), entries);

    expect(snapshot.colors[0].path).toEqual(sourcePath);
    expect(snapshot.colors[0].path).not.toBe(sourcePath);
    expect(snapshot.colors[0].path).not.toBe(entries[0].path);

    sourcePath[0] = "changed";

    expect(snapshot.colors[0].path).toEqual(["brand", "accent", "$root"]);
  });

  it("does not include provenance in the color-calculation key", () => {
    const input = configuration();

    const entries = createPalette({
      kind: "custom",

      colors: [
        {
          id: "local-1",
          name: "Accent",
          input: parseHex("#2080df"),
          path: ["first", "token"],
        },
      ],
    });

    const changed = entries.map((entry) => ({
      ...entry,
      path: ["another", "source", "token"],
    }));

    expect(paletteColorKey(input, changed)).toBe(
      paletteColorKey(input, entries),
    );

    const first = createPaletteSnapshot(input, entries);
    const second = createPaletteSnapshot(input, changed);

    expect(first.colorKey).toBe(second.colorKey);
    expect(first.colors[0].path).not.toEqual(second.colors[0].path);
  });

  it("keeps provenance absent for a manual entry", () => {
    const entries = createPalette({
      kind: "custom",

      colors: [
        {
          id: "manual",
          name: "Manual",
          input: parseHex("#000"),
        },
      ],
    });

    const snapshot = createPaletteSnapshot(configuration(), entries);

    expect(snapshot.colors[0]).not.toHaveProperty("path");
  });

  it("validates provenance when capturing a snapshot", () => {
    const entries = createPalette({
      kind: "custom",

      colors: [
        {
          id: "local-1",
          name: "Accent",
          input: parseHex("#2080df"),
        },
      ],
    });

    const invalid = entries.map((entry) => ({
      ...entry,
      path: ["brand", 42] as unknown as readonly string[],
    }));

    expect(() => createPaletteSnapshot(configuration(), invalid)).toThrow(
      "invalid-entry",
    );
  });
});
