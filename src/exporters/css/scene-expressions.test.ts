import { describe, expect, it } from "vitest";

import { opaque, srgb } from "../../domain/colors/srgb";

import type { Scene } from "../../domain/scene/scene";

import { createSceneExpressions } from "./scene-expressions";

import { compileParameterizedSceneCSS } from "./scene-css";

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

        input: {
          notation: "explicit red",
          color: srgb([1, 0, 0], 0.25),
        },
      },
    },
  };
}

const bindings = {
  base: "var(--base)",
  alpha: "var(--opacity)",
  backdrop: "var(--surface)",
};

describe("scene expression bindings", () => {
  it("keeps concrete operations when no bindings are supplied", () => {
    const expressions = createSceneExpressions(scene());

    expect(expressions.paints.default.opaque).toBe("color(srgb 0 0 1 / 1)");

    expect(expressions.paints.default.alpha).toBe("0.5");

    expect(expressions.backdrop).toBe("color(srgb 1 1 1 / 1)");
  });

  it("parameterizes base, alpha and backdrop together", () => {
    const expressions = createSceneExpressions(scene(), bindings);

    expect(expressions.paints.default.opaque).toBe(
      "color(from var(--base) srgb r g b / 1)",
    );

    expect(expressions.paints.default.alpha).toBe("var(--opacity)");

    expect(expressions.backdrop).toBe(
      "color(from var(--surface) srgb r g b / 1)",
    );
  });

  it("derives shading from the parameterized default", () => {
    const expressions = createSceneExpressions(scene(), bindings);

    expect(expressions.paints.hover.opaque).toContain(
      "color(from var(--base) srgb r g b / 1)",
    );

    expect(expressions.paints.hover.opaque).toContain("calc(0.2 * 100%)");

    expect(expressions.paints.hover.alpha).toBe("var(--opacity)");
  });

  it("retains an explicit state color and its alpha", () => {
    const expressions = createSceneExpressions(scene(), bindings);

    expect(expressions.paints.active.opaque).toBe("color(srgb 1 0 0 / 1)");

    expect(expressions.paints.active.alpha).toBe("0.25");
  });

  it("uses alpha as a mix weight rather than applying it twice", () => {
    const expressions = createSceneExpressions(scene(), bindings);

    expect(expressions.composites.default).toContain(
      "calc(var(--opacity) * 100%)",
    );

    expect(expressions.composites.default).toContain(
      "calc((1 - var(--opacity)) * 100%)",
    );

    expect(expressions.paints.default.opaque).toContain("/ 1)");
  });

  it("does not attach misleading support conditions to symbolic code", () => {
    const result = compileParameterizedSceneCSS(
      scene(),
      { kind: "native" },
      "hover",
      "preserve-default",
      bindings,
    );

    expect("supportsConditions" in result).toBe(false);

    expect(result.selectionState).toBe("default");

    expect(result.declarations).toContain(
      "--tcl-selection-bg: var(--tcl-composite-default);",
    );
  });

  it("does not mutate its inputs", () => {
    const input = scene();
    const before = structuredClone(input);

    createSceneExpressions(input, bindings);

    expect(input).toEqual(before);
  });
});
