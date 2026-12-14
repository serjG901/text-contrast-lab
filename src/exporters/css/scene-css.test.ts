import { describe, expect, it } from "vitest";

import { opaque, parseHex, srgb } from "../../domain/colors/srgb";

import { defaultTextPaints } from "../../domain/experiment/evaluate";

import { originalModel } from "../../domain/models/weighted-rgb";

import type { Scene } from "../../domain/scene/scene";

import { compileSceneCSS } from "./scene-css";

function scene(): Scene {
  return {
    backdrop: opaque([1, 1, 1]),

    background: {
      notation: "blue at 50%",
      color: srgb([0, 0, 1], 0.5),
    },

    states: {
      hover: {
        kind: "shade",
        amount: -0.2,
      },

      active: {
        kind: "color",
        input: parseHex("#ff000080"),
      },
    },
  };
}

describe("two-layer CSS scene", () => {
  it("identifies the new scene contract", () => {
    const css = compileSceneCSS(
      scene(),
      { kind: "native" },
      "default",
      "recalculate",
    );

    expect(css.version).toBe(2);
    expect("surroundingColor" in css).toBe(false);

    expect(css.backdropColor).toBe("color(srgb 1 1 1 / 1)");
  });

  it("keeps composition in CSS", () => {
    const css = compileSceneCSS(
      scene(),
      { kind: "native" },
      "default",
      "recalculate",
    );

    expect(css.declarations).toContain("color-mix(");
    expect(css.declarations).toContain("calc(0.5 * 100%)");

    expect(css.declarations).not.toContain("color(srgb 0.5 0.5 1 / 1)");
  });

  it("does not apply source alpha twice", () => {
    const css = compileSceneCSS(
      scene(),
      { kind: "native" },
      "default",
      "recalculate",
    );

    expect(css.declarations).toContain(
      "color(srgb 0 0 1 / 1) calc(0.5 * 100%)",
    );

    expect(css.declarations).toContain(
      "color(from color(srgb 0 0 1 / 1) srgb r g b / 0.5)",
    );
  });

  it("selects from default when preserving text", () => {
    const css = compileSceneCSS(
      scene(),
      { kind: "native" },
      "hover",
      "preserve-default",
    );

    expect(css.selectionState).toBe("default");

    expect(css.declarations).toContain(
      "--tcl-visible-bg: var(--tcl-bg-hover);",
    );

    expect(css.declarations).toContain(
      "--tcl-selection-bg: var(--tcl-composite-default);",
    );
  });

  it("selects from the visible state when recalculating", () => {
    const css = compileSceneCSS(
      scene(),
      { kind: "native" },
      "active",
      "recalculate",
    );

    expect(css.selectionState).toBe("active");
  });

  it("preserves independent state alpha", () => {
    const css = compileSceneCSS(
      scene(),
      { kind: "native" },
      "active",
      "recalculate",
    );

    expect(css.declarations).toContain(`/ ${128 / 255})`);
  });

  it("keeps the source RGB at zero alpha", () => {
    const input = scene();

    const css = compileSceneCSS(
      {
        ...input,
        background: {
          notation: "transparent blue",
          color: srgb([0, 0, 1], 0),
        },
      },
      { kind: "native" },
      "default",
      "recalculate",
    );

    expect(css.declarations).toContain("color(srgb 0 0 1 / 1) calc(0 * 100%)");
  });

  it("uses only the supplied backdrop", () => {
    const css = compileSceneCSS(
      {
        ...scene(),
        backdrop: opaque([0.2, 0.3, 0.4]),
      },
      { kind: "native" },
      "default",
      "recalculate",
    );

    expect(css.backdropColor).toBe("color(srgb 0.2 0.3 0.4 / 1)");
  });

  it("checks weighted selection with the CSS composite", () => {
    const css = compileSceneCSS(
      scene(),
      {
        kind: "weighted",
        model: originalModel(),
        paints: defaultTextPaints(),
      },
      "hover",
      "preserve-default",
    );

    expect(css.foregroundColor).toContain("from var(--tcl-selection-bg) srgb");

    const conditions = css.supportsConditions.join("\n");

    expect(conditions).toContain("round(up,");
    expect(conditions).toContain("color-mix(");

    for (const condition of css.supportsConditions) {
      expect(condition).not.toContain("var(");
    }
  });

  it("still checks the branch when both paints are identical", () => {
    const css = compileSceneCSS(
      scene(),
      {
        kind: "weighted",
        model: originalModel(),
        paints: {
          light: opaque([0.5, 0.5, 0.5]),
          dark: opaque([0.5, 0.5, 0.5]),
        },
      },
      "default",
      "recalculate",
    );

    expect(css.supportsConditions.join("\n")).toContain("round(up,");
  });

  it("does not mutate source data", () => {
    const input = scene();
    const before = structuredClone(input);

    compileSceneCSS(input, { kind: "native" }, "hover", "recalculate");

    expect(input).toEqual(before);
  });
});
