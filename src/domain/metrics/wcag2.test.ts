import { describe, expect, it } from "vitest";

import { opaque } from "../colors/srgb";

import { evaluateWCAG2, relativeLuminance } from "./wcag2";

describe("WCAG 2 contrast", () => {
  it("returns 21 for black and white", () => {
    const result = evaluateWCAG2({
      background: opaque([0, 0, 0]),
      foreground: opaque([1, 1, 1]),
    });

    expect(result.ratio).toBeCloseTo(21, 12);
  });

  it("returns one for equal colors", () => {
    const color = opaque([0.2, 0.4, 0.6]);

    expect(
      evaluateWCAG2({
        background: color,
        foreground: color,
      }).ratio,
    ).toBe(1);
  });

  it("is symmetric when foreground and background are swapped", () => {
    const first = opaque([0.1, 0.5, 0.8]);
    const second = opaque([0.95, 0.95, 0.95]);

    expect(
      evaluateWCAG2({
        background: first,
        foreground: second,
      }).ratio,
    ).toBe(
      evaluateWCAG2({
        background: second,
        foreground: first,
      }).ratio,
    );
  });

  it("calculates the original blue example", () => {
    const background = opaque([32 / 255, 128 / 255, 223 / 255]);

    const white = evaluateWCAG2({
      background,
      foreground: opaque([1, 1, 1]),
    });

    const black = evaluateWCAG2({
      background,
      foreground: opaque([0, 0, 0]),
    });

    expect(white.ratio).toBeCloseTo(4.03, 2);
    expect(black.ratio).toBeCloseTo(5.21, 2);
    expect(black.ratio).toBeGreaterThan(white.ratio);
  });

  it("uses the linear segment for a small channel", () => {
    const value = 0.02;

    expect(relativeLuminance(opaque([value, value, value]))).toBeCloseTo(
      value / 12.92,
      14,
    );
  });

  it("identifies the implementation in the result", () => {
    const result = evaluateWCAG2({
      background: opaque([0, 0, 0]),
      foreground: opaque([1, 1, 1]),
    });

    expect(result.metric).toBe("wcag2");
    expect(result.implementation).toBe("tcl-wcag2");
    expect(result.implementationVersion).toBe(1);
  });
});
