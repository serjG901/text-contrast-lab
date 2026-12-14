import { describe, expect, it } from "vitest";

import {
  opaque,
  over,
  parseHex,
  requireOpaque,
  shade,
  srgb,
  toCSS,
} from "./srgb";

describe("sRGB input", () => {
  it("reads short HEX with alpha at the end", () => {
    const input = parseHex("#f008");

    expect(input.color.channels).toEqual([1, 0, 0]);
    expect(input.color.alpha).toBe(136 / 255);
  });

  it("retains original notation separately", () => {
    expect(parseHex(" #AbC ").notation).toBe(" #AbC ");
  });

  it("preserves fractional coordinates in CSS", () => {
    const value = 191.04 / 255;

    expect(toCSS(opaque([value, value, value]))).toBe(
      `color(srgb ${value} ${value} ${value} / 1)`,
    );
  });

  it.each(["#12", "#12345", "#ggg", "rgb(0 0 0)"])(
    "rejects unsupported input: %s",
    (value) => {
      expect(() => parseHex(value)).toThrow("invalid-hex");
    },
  );

  it("rejects non-finite and out-of-domain coordinates", () => {
    expect(() => srgb([Number.NaN, 0, 0])).toThrow("invalid-color");
    expect(() => srgb([-0.1, 0, 0])).toThrow("invalid-color");
    expect(() => srgb([1.1, 0, 0])).toThrow("invalid-color");
  });

  it("rejects invalid alpha", () => {
    expect(() => srgb([0, 0, 0], 1.1)).toThrow("invalid-alpha");
  });

  it("requires a truly opaque backdrop", () => {
    expect(() => requireOpaque(srgb([1, 1, 1], 0.5))).toThrow(
      "opaque-required",
    );
  });
});

describe("encoded sRGB composition", () => {
  it("uses backdrop when alpha is zero", () => {
    const backdrop = opaque([0.2, 0.4, 0.6]);

    expect(over(srgb([1, 0, 0], 0), backdrop)).toEqual(backdrop);
  });

  it("uses source when alpha is one", () => {
    expect(over(srgb([0.2, 0.4, 0.6]), opaque([1, 1, 1])).channels).toEqual([
      0.2, 0.4, 0.6,
    ]);
  });

  it("composes without 8-bit quantization", () => {
    expect(over(srgb([0, 0, 0], 0.5), opaque([1, 1, 1])).channels).toEqual([
      0.5, 0.5, 0.5,
    ]);
  });
});

describe("state shading", () => {
  it("preserves alpha", () => {
    expect(shade(srgb([0.2, 0.4, 0.6], 0.3), 0.2).alpha).toBe(0.3);
  });

  it("mixes with white", () => {
    const result = shade(srgb([0, 0.5, 1]), 0.5);

    expect(result.channels).toEqual([0.5, 0.75, 1]);
  });

  it("mixes with black", () => {
    expect(shade(srgb([0, 0.5, 1]), -0.5).channels).toEqual([0, 0.25, 0.5]);
  });

  it("rejects amounts outside the supported range", () => {
    expect(() => shade(srgb([0, 0, 0]), 0.6)).toThrow("invalid-mix");
  });
});
