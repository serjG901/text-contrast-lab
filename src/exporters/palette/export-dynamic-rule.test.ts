import { describe, expect, it } from "vitest";

import { opaque, parseHex, srgb, toCSS } from "../../domain/colors/srgb";

import { createExperiment } from "../../domain/experiment/configuration";

import type { ExperimentConfiguration } from "../../domain/experiment/configuration";

import { createPalette } from "../../domain/palette/palette";

import { createPaletteSnapshot } from "../../domain/palette/palette-snapshot";

import { foregroundState } from "../../domain/scene/scene";

import type { State } from "../../domain/scene/scene";

import type { CSSStateResult } from "../../browser/color-execution/scene-runtime";

import type { EvaluatedPalette } from "../../browser/palette/evaluate-palette";

import { exportColorClass } from "../css/export-color-class";

import { exportColorFunctions } from "../css/export-color-functions";

import {
  exportPaletteDynamicRule,
  paletteDynamicContext,
} from "./export-dynamic-rule";

function evaluation(): EvaluatedPalette {
  const initial = createExperiment(
    {
      label: "Private diagnostic label",
      text: "Private diagnostic text.",
    },
    opaque([1, 1, 1]),
  );

  const configuration: ExperimentConfiguration = {
    ...initial,

    textPolicy: "recalculate",

    scene: {
      ...initial.scene,

      /*
       * Deliberately unrelated to the selected palette row.
       */
      background: parseHex("#00ff00"),

      backdrop: opaque([0.2, 0.3, 0.4]),

      states: {
        hover: {
          kind: "shade",
          amount: -0.25,
        },

        active: {
          kind: "color",
          input: parseHex("#ff000040"),
        },
      },
    },

    current: {
      ...initial.current,

      model: {
        ...initial.current.model,
        threshold: 0.55,
      },

      paints: {
        light: opaque([0.9, 0.8, 0.7]),
        dark: opaque([0.1, 0.2, 0.3]),
      },
    },

    pinned: {
      ...initial.current,

      model: {
        ...initial.current.model,
        threshold: 0.7,
      },
    },

    presentation: {
      ...initial.presentation,
      kind: "button",
    },
  };

  const precise = srgb([0.123456789, 0.5, 1], 0.37);

  const colors = createPalette({
    kind: "custom",

    colors: [
      {
        id: "first",
        name: "First",
        input: parseHex("#df2080"),
      },

      {
        id: "selected",
        name: 'Selected */ "</style>',
        path: ["brand", "accent"],

        input: {
          notation: toCSS(precise),
          color: precise,
        },
      },
    ],
  });

  const unavailable = (state: State): CSSStateResult => ({
    status: "unsupported",
    state,

    selectionState: foregroundState(state, configuration.textPolicy),

    serialized: [],
  });

  const states = () => ({
    default: unavailable("default"),
    hover: unavailable("hover"),
    active: unavailable("active"),
  });

  return {
    version: 1,
    runtime: "tcl-palette-css",
    runtimeVersion: 1,

    snapshot: createPaletteSnapshot(configuration, colors),

    columns: [{ id: "native" }, { id: "current" }, { id: "pinned" }],

    rows: colors.map((color) => ({
      colorId: color.id,

      columns: {
        native: states(),
        current: states(),
        pinned: states(),
      },
    })),

    environment: {
      userAgent: "dynamic-export-test-fixture",
    },
  };
}

describe("dynamic export from an applied palette", () => {
  it("uses the selected row instead of the manual sample background", () => {
    const input = evaluation();

    const context = paletteDynamicContext(input, "current", "selected");

    expect(context.configuration.scene.background).toEqual(
      input.snapshot.colors[1].input,
    );

    expect(context.configuration.scene.background).not.toEqual(
      input.snapshot.configuration.scene.background,
    );

    expect(context.configuration.scene.background.color.alpha).toBe(0.37);

    expect(context.row).toEqual({
      colorId: "selected",
      ordinal: 2,
      name: 'Selected */ "</style>',
      path: ["brand", "accent"],
    });
  });

  it("preserves applied models, state rules, policy and presentation", () => {
    const input = evaluation();

    const context = paletteDynamicContext(input, "pinned", "selected");

    const applied = input.snapshot.configuration;
    const captured = context.configuration;

    expect(captured.current).toEqual(applied.current);
    expect(captured.pinned).toEqual(applied.pinned);

    expect(captured.scene.backdrop).toEqual(applied.scene.backdrop);

    expect(captured.scene.states).toEqual(applied.scene.states);

    expect(captured.textPolicy).toBe("recalculate");
    expect(captured.presentation).toEqual(applied.presentation);
  });

  it.each(["native", "current", "pinned"] as const)(
    "reuses the class exporter for source %s",
    (source) => {
      const input = evaluation();
      const fallback = opaque([0.8, 0.8, 0.8]);

      const exported = exportPaletteDynamicRule(input, {
        source,
        colorId: "selected",
        format: "css-color-class",
        fallback,
      });

      expect(exported.format).toBe("css-color-class");

      expect(exported.artifact).toEqual(
        exportColorClass(exported.configuration, {
          source,
          fallback,
        }),
      );

      expect(exported.artifact.source).toBe(source);
    },
  );

  it("reuses the function exporter with the same captured configuration", () => {
    const exported = exportPaletteDynamicRule(evaluation(), {
      source: "current",
      colorId: "selected",
      format: "css-color-functions",
    });

    expect(exported.format).toBe("css-color-functions");

    expect(exported.artifact).toEqual(
      exportColorFunctions(exported.configuration, "current"),
    );
  });

  it("uses selected coordinates, alpha and backdrop in the function example", () => {
    const exported = exportPaletteDynamicRule(evaluation(), {
      source: "current",
      colorId: "selected",
      format: "css-color-functions",
    });

    if (exported.format !== "css-color-functions") {
      throw new Error("Expected function export");
    }

    const example = exported.artifact.exampleCSS;

    expect(example).toContain(
      "--example-base: color(srgb 0.123456789 0.5 1 / 1);",
    );

    expect(example).toContain("--example-alpha: 0.37;");

    expect(example).toContain(
      "--example-backdrop: color(srgb 0.2 0.3 0.4 / 1);",
    );

    expect(example).toContain(".example-component:hover");

    expect(example).toContain(".example-component:active");
  });

  it("does not embed row names, token paths or private sample text into CSS", () => {
    const input = evaluation();

    for (const format of ["css-color-class", "css-color-functions"] as const) {
      const exported =
        format === "css-color-class"
          ? exportPaletteDynamicRule(input, {
              source: "current",
              colorId: "selected",
              format,
              fallback: opaque([1, 1, 1]),
            })
          : exportPaletteDynamicRule(input, {
              source: "current",
              colorId: "selected",
              format,
            });

      expect(exported.artifact.css).not.toContain('Selected */ "</style>');

      expect(exported.artifact.css).not.toContain("Private diagnostic label");

      expect(exported.artifact.css).not.toContain("Private diagnostic text.");

      expect(exported.artifact.css).not.toContain('["brand","accent"]');
    }
  });

  it("can generate a rule when batch observations are unavailable", () => {
    const input = evaluation();

    expect(input.rows[1].columns.current?.default.status).toBe("unsupported");

    const exported = exportPaletteDynamicRule(input, {
      source: "current",
      colorId: "selected",
      format: "css-color-functions",
    });

    expect(exported.artifact.css).toContain("@function");

    /*
     * Generation does not change the observation or certify
     * execution of the generated artifact.
     */
    expect(input.rows[1].columns.current?.default.status).toBe("unsupported");

    if (exported.format !== "css-color-functions") {
      throw new Error("Expected function export");
    }

    expect(exported.artifact.verification).toBe("required");
  });

  it("rejects a source absent from applied columns", () => {
    const input = evaluation();

    expect(() =>
      paletteDynamicContext(
        {
          ...input,
          columns: [{ id: "current" }],
        },
        "pinned",
        "selected",
      ),
    ).toThrow("source-unavailable");
  });

  it("rejects pinned without an applied pinned variant", () => {
    const input = evaluation();

    expect(() =>
      paletteDynamicContext(
        {
          ...input,

          snapshot: {
            ...input.snapshot,

            configuration: {
              ...input.snapshot.configuration,
              pinned: null,
            },
          },
        },
        "pinned",
        "selected",
      ),
    ).toThrow("source-unavailable");
  });

  it("rejects duplicate column identities", () => {
    const input = evaluation();

    expect(() =>
      paletteDynamicContext(
        {
          ...input,

          columns: [{ id: "current" }, { id: "current" }],
        },
        "current",
        "selected",
      ),
    ).toThrow("invalid-columns");
  });

  it("rejects an unknown row", () => {
    expect(() =>
      paletteDynamicContext(evaluation(), "current", "missing"),
    ).toThrow("unknown-color");
  });

  it("returns independent row and configuration data", () => {
    const input = evaluation();

    const context = paletteDynamicContext(input, "current", "selected");

    expect(context.configuration).not.toBe(input.snapshot.configuration);

    expect(context.configuration.scene.background.color.channels).not.toBe(
      input.snapshot.colors[1].input.color.channels,
    );

    expect(context.configuration.scene.states).not.toBe(
      input.snapshot.configuration.scene.states,
    );

    expect(context.configuration.current).not.toBe(
      input.snapshot.configuration.current,
    );

    expect(context.row.path).not.toBe(input.snapshot.colors[1].path);
  });

  it("does not mutate applied data", () => {
    const input = evaluation();
    const before = structuredClone(input);

    exportPaletteDynamicRule(input, {
      source: "current",
      colorId: "selected",
      format: "css-color-class",
      fallback: opaque([1, 1, 1]),
    });

    exportPaletteDynamicRule(input, {
      source: "native",
      colorId: "first",
      format: "css-color-functions",
    });

    expect(input).toEqual(before);
  });
});
