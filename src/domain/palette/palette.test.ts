import { describe, expect, it } from "vitest";

import { parseHex, srgb } from "../colors/srgb";

import { createPalette, uniquePaletteInputs } from "./palette";

describe("RGB palette", () => {
  it("generates reproducible inputs", () => {
    const definition = {
      kind: "rgb" as const,
      channelStep: 255,
      alpha: 1,
      references: false,
    };

    const first = createPalette(definition);

    expect(first).toEqual(createPalette(definition));
    expect(first).toHaveLength(8);

    expect(first[0].input.color.channels).toEqual([0, 0, 0]);
    expect(first.at(-1)?.input.color.channels).toEqual([1, 1, 1]);
  });

  it("always includes the upper channel boundary", () => {
    const result = createPalette({
      kind: "rgb",
      channelStep: 200,
      alpha: 1,
      references: false,
    });

    expect(result).toHaveLength(27);

    expect(result.at(-1)?.input.color.channels).toEqual([1, 1, 1]);
  });

  it("preserves generator alpha, including zero", () => {
    const result = createPalette({
      kind: "rgb",
      channelStep: 255,
      alpha: 0,
      references: true,
    });

    expect(result.every((entry) => entry.input.color.alpha === 0)).toBe(true);
  });

  it("rejects excessive combinations before generating them", () => {
    expect(() =>
      createPalette({
        kind: "rgb",
        channelStep: 1,
        alpha: 1,
        references: false,
      }),
    ).toThrow("too-many-colors");
  });
});

describe("HSL palette", () => {
  it("produces primary and secondary colors", () => {
    const result = createPalette({
      kind: "hsl",
      hueStep: 60,
      lightnessStep: 50,
      saturation: 100,
      alpha: 1,
      references: false,
    });

    expect(result.map((entry) => entry.input.color.channels)).toEqual([
      [0, 0, 0],
      [1, 0, 0],
      [1, 1, 0],
      [0, 1, 0],
      [0, 1, 1],
      [0, 0, 1],
      [1, 0, 1],
      [1, 1, 1],
    ]);
  });

  it("does not quantize a generated midpoint to 8-bit HEX", () => {
    const result = createPalette({
      kind: "hsl",
      hueStep: 360,
      lightnessStep: 50,
      saturation: 0,
      alpha: 1,
      references: false,
    });

    expect(result[1].input.color.channels).toEqual([0.5, 0.5, 0.5]);
  });

  it("rejects a zero step", () => {
    expect(() =>
      createPalette({
        kind: "hsl",
        hueStep: 0,
        lightnessStep: 10,
        saturation: 75,
        alpha: 1,
        references: false,
      }),
    ).toThrow("invalid-settings");
  });
});

describe("reference samples", () => {
  it("marks references separately", () => {
    const result = createPalette({
      kind: "rgb",
      channelStep: 255,
      alpha: 0.4,
      references: true,
    });

    const references = result.filter((entry) => entry.role === "reference");

    expect(result).toHaveLength(11);
    expect(references).toHaveLength(3);

    expect(references.every((entry) => entry.input.color.alpha === 0.4)).toBe(
      true,
    );

    expect(uniquePaletteInputs(result)).toHaveLength(8);
  });
});

describe("custom palette", () => {
  it("preserves duplicate roles and individual alpha", () => {
    const result = createPalette({
      kind: "custom",

      colors: [
        {
          id: "primary",
          name: "Primary",
          input: parseHex("#2080df80"),
        },
        {
          id: "accent",
          name: "Accent",
          input: parseHex("#2080df"),
        },
        {
          id: "duplicate-role",
          name: "Another role",
          input: parseHex("#2080df"),
        },
      ],
    });

    expect(result).toHaveLength(3);
    expect(result[0].input.color.alpha).toBe(128 / 255);
    expect(result[1].input.color.alpha).toBe(1);

    expect(uniquePaletteInputs(result)).toHaveLength(2);
  });

  it("rejects duplicate row identities", () => {
    expect(() =>
      createPalette({
        kind: "custom",

        colors: [
          {
            id: "same",
            name: "First",
            input: parseHex("#000"),
          },
          {
            id: "same",
            name: "Second",
            input: parseHex("#fff"),
          },
        ],
      }),
    ).toThrow("duplicate-id");
  });

  it("copies input coordinates", () => {
    const input = {
      notation: "precise",
      color: srgb([0.123456789, 0.4, 0.6], 0.37),
    };

    const result = createPalette({
      kind: "custom",

      colors: [
        {
          id: "one",
          name: "One",
          input,
        },
      ],
    });

    expect(result[0].input).not.toBe(input);

    expect(result[0].input.color.channels).not.toBe(input.color.channels);

    expect(result[0].input.color.channels[0]).toBe(0.123456789);
  });

  it("rejects an empty palette", () => {
    expect(() =>
      createPalette({
        kind: "custom",
        colors: [],
      }),
    ).toThrow("empty-palette");
  });
});
