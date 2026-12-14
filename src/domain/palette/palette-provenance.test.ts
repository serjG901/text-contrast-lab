import { describe, expect, it } from "vitest";

import { parseHex } from "../colors/srgb";

import { copyPalettePath, createPalette, uniquePaletteInputs } from "./palette";

describe("palette token provenance", () => {
  it("preserves and independently copies an imported token path", () => {
    const path = ["brand", "accent", "$root"];

    const result = createPalette({
      kind: "custom",

      colors: [
        {
          id: "local-1",
          name: "Editable label",
          input: parseHex("#2080df80"),
          path,
        },
      ],
    });

    expect(result[0].path).toEqual(["brand", "accent", "$root"]);
    expect(result[0].path).not.toBe(path);

    path[0] = "changed";

    expect(result[0].path).toEqual(["brand", "accent", "$root"]);
  });

  it("does not reconstruct provenance from an editable name", () => {
    const result = createPalette({
      kind: "custom",

      colors: [
        {
          id: "local-1",
          name: "Completely different label",
          input: parseHex("#2080df"),
          path: ["original", "token"],
        },
      ],
    });

    expect(result[0].name).toBe("Completely different label");
    expect(result[0].path).toEqual(["original", "token"]);
  });

  it("does not merge entries with equal paths or equal colors", () => {
    const result = createPalette({
      kind: "custom",

      colors: [
        {
          id: "first-import",
          name: "First",
          input: parseHex("#2080df"),
          path: ["brand", "accent"],
        },
        {
          id: "second-import",
          name: "Second",
          input: parseHex("#2080df"),
          path: ["brand", "accent"],
        },
      ],
    });

    expect(result).toHaveLength(2);

    expect(result[0].path).toEqual(result[1].path);
    expect(result[0].path).not.toBe(result[1].path);

    expect(uniquePaletteInputs(result)).toHaveLength(1);
  });

  it("preserves path segments without trimming or normalization", () => {
    const path = [" spaced ", "my/group~name", "цвет", ""];

    const result = createPalette({
      kind: "custom",

      colors: [
        {
          id: "local-1",
          name: "",
          input: parseHex("#000"),
          path,
        },
      ],
    });

    expect(result[0].path).toEqual(path);
  });

  it("does not add provenance to manually created colors", () => {
    const result = createPalette({
      kind: "custom",

      colors: [
        {
          id: "manual",
          name: "Manual",
          input: parseHex("#000"),
        },
      ],
    });

    expect(result[0]).not.toHaveProperty("path");
    expect(copyPalettePath(undefined)).toBeUndefined();
  });

  it("does not add provenance to generated or reference colors", () => {
    const result = createPalette({
      kind: "rgb",
      channelStep: 255,
      alpha: 1,
      references: true,
    });

    for (const entry of result) {
      expect(entry).not.toHaveProperty("path");
    }
  });

  it("rejects invalid path data at runtime", () => {
    const invalidPaths: unknown[] = [
      null,
      "brand.accent",
      {},
      [42],
      ["brand", null],
      new Array(2),
    ];

    for (const path of invalidPaths) {
      expect(() => copyPalettePath(path as readonly string[])).toThrow(
        "invalid-entry",
      );
    }
  });

  it("rejects invalid provenance before returning a palette", () => {
    expect(() =>
      createPalette({
        kind: "custom",

        colors: [
          {
            id: "valid",
            name: "Valid",
            input: parseHex("#000"),
            path: ["valid"],
          },
          {
            id: "invalid",
            name: "Invalid",
            input: parseHex("#fff"),
            path: ["brand", 42] as unknown as readonly string[],
          },
        ],
      }),
    ).toThrow("invalid-entry");
  });
});
