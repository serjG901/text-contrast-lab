import { describe, expect, it } from "vitest";

import { opaque } from "../../domain/colors/srgb";

import { originalModel } from "../../domain/models/weighted-rgb";

import { defaultTextPaints } from "../../domain/experiment/evaluate";

import { compileWeightedCSS } from "./weighted-css";

describe("weighted CSS compiler", () => {
  it("preserves readable original weights", () => {
    const css = compileWeightedCSS(originalModel(), defaultTextPaints());

    expect(css.variables).toContain(
      "calc((r + 1.6 * g + 0.4 * b) / (1 + 1.6 + 0.4))",
    );

    expect(css.variables).not.toContain("0.3333333333333333");
  });

  it("does not emit pow in linear mode", () => {
    const css = compileWeightedCSS(originalModel(), defaultTextPaints());

    expect(css.variables).not.toContain("pow(");
  });

  it("preserves an enabled exponent", () => {
    const model = originalModel();

    const css = compileWeightedCSS(
      {
        ...model,
        power: {
          enabled: true,
          exponent: 2.4,
        },
      },
      defaultTextPaints(),
    );

    expect(css.variables).toContain("pow(r, 2.4)");
    expect(css.variables).toContain("1.6 * pow(g, 2.4)");
  });

  it("keeps denominator addition explicit", () => {
    const css = compileWeightedCSS(
      {
        ...originalModel(),
        weights: [0.1, 0.2, 0],
      },
      defaultTextPaints(),
    );

    expect(css.variables).toContain("/ (0.1 + 0.2)");
    expect(css.variables).not.toContain("0.30000000000000004");
  });

  it("separates branch and actual paint output", () => {
    const css = compileWeightedCSS(originalModel(), {
      light: opaque([0.94, 0.94, 0.94]),
      dark: opaque([0.08, 0.08, 0.08]),
    });

    expect(css.branchColor).not.toContain("0.94");

    expect(css.foregroundColor).toContain("0.08 + (0.94 - 0.08)");
  });

  it("handles equal channel values without interpolation", () => {
    const css = compileWeightedCSS(originalModel(), {
      light: opaque([0.5, 0.5, 0.5]),
      dark: opaque([0.5, 0.5, 0.5]),
    });

    expect(css.foregroundColor).not.toContain("var(--tcl-light)");
    expect(css.foregroundColor).toContain("0.5");
  });

  it("checks syntax without unresolved custom properties", () => {
    const css = compileWeightedCSS(originalModel(), defaultTextPaints());

    expect(css.supportsCondition).toContain("round(up,");
    expect(css.supportsCondition).toContain("clamp(");
    expect(css.supportsCondition).not.toContain("var(");
  });

  it("rejects invalid models", () => {
    expect(() =>
      compileWeightedCSS(
        {
          ...originalModel(),
          weights: [0, 0, 0],
        },
        defaultTextPaints(),
      ),
    ).toThrow("zero-weights");
  });
});
