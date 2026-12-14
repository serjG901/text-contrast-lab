import { describe, expect, it } from "vitest";

import { opaque, srgb } from "../../domain/colors/srgb";

import {
  createExperiment,
  defaultBackdrop,
} from "../../domain/experiment/configuration";

import type { ExperimentConfiguration } from "../../domain/experiment/configuration";

import { compileSceneCSS } from "./scene-css";

import { exportColorClass } from "./export-color-class";

function configuration(): ExperimentConfiguration {
  return createExperiment(
    {
      label: "Продукты",
      text: "Текстовый образец.",
    },
    defaultBackdrop(false),
  );
}

describe("color class export", () => {
  it("exports the real native function", () => {
    const result = exportColorClass(configuration(), {
      source: "native",
      fallback: opaque([0, 0, 0]),
    });

    expect(result.source).toBe("native");

    expect(result.css).toContain("contrast-color(var(--tcl-selection-bg))");

    expect(result.css).not.toContain("--tcl-score:");
  });

  it("exports the current weighted model", () => {
    const result = exportColorClass(configuration(), {
      source: "current",
      fallback: opaque([1, 1, 1]),
    });

    expect(result.css).toContain("--tcl-score:");
    expect(result.css).toContain("--tcl-light:");

    expect(result.css).toContain("(r + 1.6 * g + 0.4 * b)");
  });

  it("rejects an absent pinned variant", () => {
    expect(() =>
      exportColorClass(configuration(), {
        source: "pinned",
        fallback: opaque([1, 1, 1]),
      }),
    ).toThrow("missing-pinned-variant");
  });

  it("selects pinned settings independently of current settings", () => {
    const initial = configuration();

    const source: ExperimentConfiguration = {
      ...initial,

      pinned: {
        ...initial.current,

        model: {
          ...initial.current.model,
          weights: [1, 0, 0],
          threshold: 0.73,
        },
      },
    };

    const result = exportColorClass(source, {
      source: "pinned",
      fallback: opaque([1, 1, 1]),
    });

    expect(result.css).toContain("--tcl-score: calc(r);");

    expect(result.css).toContain("0.73 - (var(--tcl-score))");
  });

  it("uses the common scenario compiler", () => {
    const source = configuration();

    const expected = compileSceneCSS(
      source.scene,
      {
        kind: "weighted",
        model: source.current.model,
        paints: source.current.paints,
      },
      "hover",
      source.textPolicy,
    );

    const result = exportColorClass(source, {
      source: "current",
      fallback: opaque([1, 1, 1]),
    });

    expect(result.scenarios.hover).toEqual(expected);
  });

  it("retains CSS composition for a transparent background", () => {
    const initial = configuration();

    const result = exportColorClass(
      {
        ...initial,

        scene: {
          ...initial.scene,

          background: {
            notation: "blue at 50%",
            color: srgb([0, 0, 1], 0.5),
          },
        },
      },
      {
        source: "native",
        fallback: opaque([0, 0, 0]),
      },
    );

    expect(result.css).toContain("color-mix(");
    expect(result.css).toContain("calc(0.5 * 100%)");

    expect(result.css).not.toContain("color(srgb 0.5 0.5 1 / 1)");
  });

  it("preserves the default selection policy", () => {
    const result = exportColorClass(configuration(), {
      source: "current",
      fallback: opaque([1, 1, 1]),
    });

    expect(result.scenarios.hover.selectionState).toBe("default");

    expect(result.scenarios.active.selectionState).toBe("default");
  });

  it("can recalculate selection for every state", () => {
    const source = configuration();

    const result = exportColorClass(
      {
        ...source,
        textPolicy: "recalculate",
      },
      {
        source: "current",
        fallback: opaque([1, 1, 1]),
      },
    );

    expect(result.scenarios.hover.selectionState).toBe("hover");

    expect(result.scenarios.active.selectionState).toBe("active");
  });

  it("emits native interaction only for button samples", () => {
    const initial = configuration();

    const button = exportColorClass(
      {
        ...initial,

        presentation: {
          ...initial.presentation,
          kind: "button",
        },
      },
      {
        source: "native",
        fallback: opaque([0, 0, 0]),
      },
    );

    const block = exportColorClass(initial, {
      source: "native",
      fallback: opaque([0, 0, 0]),
    });

    expect(button.css).toContain(".tcl-component:not([data-tcl-state]):hover");

    expect(button.css).toContain(".tcl-component:not([data-tcl-state]):active");

    expect(block.css).not.toContain(
      ".tcl-component:not([data-tcl-state]):hover",
    );
  });

  it("provides explicit state selectors for all sample kinds", () => {
    const result = exportColorClass(configuration(), {
      source: "current",
      fallback: opaque([1, 1, 1]),
    });

    expect(result.css).toContain('.tcl-component[data-tcl-state="hover"]');

    expect(result.css).toContain('.tcl-component[data-tcl-state="active"]');
  });

  it("does not insert sample text into CSS", () => {
    const initial = configuration();

    const result = exportColorClass(
      {
        ...initial,

        presentation: {
          ...initial.presentation,

          content: {
            label: "*/ injected text /*",
            text: "</style><script>example</script>",
          },
        },
      },
      {
        source: "current",
        fallback: opaque([1, 1, 1]),
      },
    );

    expect(result.css).not.toContain("injected text");
    expect(result.css).not.toContain("<script>");
  });

  it("does not mutate the source configuration", () => {
    const source = configuration();
    const before = structuredClone(source);

    exportColorClass(source, {
      source: "current",
      fallback: opaque([1, 1, 1]),
    });

    expect(source).toEqual(before);
  });

  it("returns an independent scenario artifact", () => {
    const source = configuration();

    const result = exportColorClass(source, {
      source: "current",
      fallback: opaque([1, 1, 1]),
    });

    expect(result.format).toBe("css-color-class");
    expect(result.scope).toBe("color-scenario");
    expect(result.generatorVersion).toBe(1);
  });
});

describe("class export usage example", () => {
  it.each([
    {
      kind: "block" as const,
      markup: '<div class="tcl-component">Sample text</div>',
    },
    {
      kind: "tag" as const,
      markup: '<span class="tcl-component">Sample</span>',
    },
    {
      kind: "button" as const,
      markup: '<button class="tcl-component" type="button">Sample</button>',
    },
  ])("includes the $kind structure", ({ kind, markup }) => {
    const initial = configuration();

    const result = exportColorClass(
      {
        ...initial,

        presentation: {
          ...initial.presentation,
          kind,
        },
      },
      {
        source: "current",
        fallback: opaque([1, 1, 1]),
      },
    );

    expect(result.css).toContain("HTML usage example:");
    expect(result.css).toContain('<div class="tcl-backdrop">');
    expect(result.css).toContain(markup);
  });
});
