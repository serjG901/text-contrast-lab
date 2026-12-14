import { describe, expect, it } from "vitest";

import { opaque, srgb } from "../../domain/colors/srgb";

import {
  createExperiment,
  defaultBackdrop,
} from "../../domain/experiment/configuration";

import { exportColorFunctions } from "./export-color-functions";

function configuration() {
  return createExperiment(
    {
      label: "Продукты",
      text: "Текстовый образец.",
    },
    defaultBackdrop(false),
  );
}

describe("CSS function export", () => {
  it("generates background and foreground functions for all states", () => {
    const result = exportColorFunctions(configuration(), "current");

    expect(result.css.match(/@function /g)).toHaveLength(6);

    expect(result.css).toContain(
      "@function --tcl-background(--base, --opacity, --surface)",
    );

    expect(result.css).toContain(
      "@function --tcl-text-active(--base, --opacity, --surface)",
    );
  });

  it("keeps source, alpha and backdrop parameterized", () => {
    const result = exportColorFunctions(configuration(), "current");

    expect(result.css).toContain("color(from var(--base) srgb r g b / 1)");

    expect(result.css).toContain("calc(var(--opacity) * 100%)");

    expect(result.css).toContain("color(from var(--surface) srgb r g b / 1)");
  });

  it("exports native selection without weighted parameters", () => {
    const result = exportColorFunctions(configuration(), "native");

    expect(result.css).toContain("contrast-color(var(--tcl-selection-bg))");

    expect(result.css).not.toContain("--tcl-score:");
  });

  it("exports the selected weighted model", () => {
    const result = exportColorFunctions(configuration(), "current");

    expect(result.css).toContain("(r + 1.6 * g + 0.4 * b)");
  });

  it("rejects an absent pinned variant", () => {
    expect(() => exportColorFunctions(configuration(), "pinned")).toThrow(
      "missing-pinned-variant",
    );
  });

  it("uses pinned parameters independently", () => {
    const initial = configuration();

    const result = exportColorFunctions(
      {
        ...initial,

        pinned: {
          ...initial.current,

          model: {
            ...initial.current.model,
            weights: [1, 0, 0],
            threshold: 0.73,
          },
        },
      },
      "pinned",
    );

    expect(result.css).toContain("--tcl-score: calc(r);");

    expect(result.css).toContain("0.73 - (var(--tcl-score))");
  });

  it("preserves the default foreground policy", () => {
    const result = exportColorFunctions(configuration(), "current");

    expect(result.scenarios.hover.selectionState).toBe("default");

    expect(result.scenarios.active.selectionState).toBe("default");
  });

  it("can select from the visible state", () => {
    const initial = configuration();

    const result = exportColorFunctions(
      {
        ...initial,
        textPolicy: "recalculate",
      },
      "current",
    );

    expect(result.scenarios.hover.selectionState).toBe("hover");

    expect(result.scenarios.active.selectionState).toBe("active");
  });

  it("keeps an explicit state color and its alpha", () => {
    const initial = configuration();

    const result = exportColorFunctions(
      {
        ...initial,

        scene: {
          ...initial.scene,

          states: {
            ...initial.scene.states,

            hover: {
              kind: "color",

              input: {
                notation: "red at 25%",
                color: srgb([1, 0, 0], 0.25),
              },
            },
          },
        },
      },
      "current",
    );

    expect(result.scenarios.hover.declarations).toContain(
      "color(srgb 1 0 0 / 1) calc(0.25 * 100%)",
    );
  });

  it("adds pseudo-class usage for button samples", () => {
    const initial = configuration();

    const result = exportColorFunctions(
      {
        ...initial,

        presentation: {
          ...initial.presentation,
          kind: "button",
        },
      },
      "native",
    );

    expect(result.exampleCSS).toContain(".example-component:hover");

    expect(result.exampleCSS).toContain(".example-component:active");
  });

  it("does not insert user text into function definitions", () => {
    const initial = configuration();

    const result = exportColorFunctions(
      {
        ...initial,

        presentation: {
          ...initial.presentation,

          content: {
            label: "*/ example /*",
            text: "</style><script>example</script>",
          },
        },
      },
      "current",
    );

    expect(result.css).not.toContain("*/ example /*");
    expect(result.css).not.toContain("<script>");
  });

  it("does not mutate its input", () => {
    const initial = configuration();
    const before = structuredClone(initial);

    exportColorFunctions(initial, "current");

    expect(initial).toEqual(before);
  });

  it("does not claim browser verification", () => {
    const result = exportColorFunctions(configuration(), "current");

    expect(result.verification).toBe("required");
  });

  it("supports equal configured paints", () => {
    const initial = configuration();

    const result = exportColorFunctions(
      {
        ...initial,

        current: {
          ...initial.current,

          paints: {
            light: opaque([0.5, 0.5, 0.5]),
            dark: opaque([0.5, 0.5, 0.5]),
          },
        },
      },
      "current",
    );

    expect(result.css).toContain("@function --tcl-text(");
    expect(result.scenarios.default.foregroundColor).toContain("0.5");
  });
});
