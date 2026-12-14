import { describe, expect, it } from "vitest";

import {
  PALETTE_VIEWPORT_HEIGHT,
  paletteViewportHeightCSS,
  validPaletteViewportHeight,
} from "./viewport-height";

describe("palette viewport height", () => {
  it("uses null for automatic sizing", () => {
    expect(paletteViewportHeightCSS(null)).toBeNull();
  });

  it("accepts both product boundaries", () => {
    expect(validPaletteViewportHeight(PALETTE_VIEWPORT_HEIGHT.minimum)).toBe(
      true,
    );

    expect(validPaletteViewportHeight(PALETTE_VIEWPORT_HEIGHT.maximum)).toBe(
      true,
    );
  });

  it("provides a valid initial manual height", () => {
    expect(validPaletteViewportHeight(PALETTE_VIEWPORT_HEIGHT.initial)).toBe(
      true,
    );
  });

  it("preserves fractional input without rounding", () => {
    expect(paletteViewportHeightCSS(512.55)).toBe("512.55px");
  });

  it.each([
    0,
    199.99,
    2000.01,
    Number.NaN,
    Number.POSITIVE_INFINITY,
    Number.NEGATIVE_INFINITY,
  ])("rejects invalid height %s without clamping", (height) => {
    expect(validPaletteViewportHeight(height)).toBe(false);

    expect(() => paletteViewportHeightCSS(height)).toThrow(
      "invalid-palette-viewport-height",
    );
  });
});
