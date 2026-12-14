import { describe, expect, it } from "vitest";

import { opaque, parseHex } from "../../domain/colors/srgb";

import { createExperiment } from "../../domain/experiment/configuration";

import { evaluateWeightedReference } from "../../domain/experiment/evaluate";

import { createPalette } from "../../domain/palette/palette";

import {
  createPaletteSnapshot,
  sceneForPaletteColor,
} from "../../domain/palette/palette-snapshot";

import type { State } from "../../domain/scene/scene";

import type { CSSStateResult } from "../../browser/color-execution/scene-runtime";

import type { EvaluatedPalette } from "../../browser/palette/evaluate-palette";

import { preparePaletteValues } from "./palette-values";

import type { PaletteValues } from "./palette-values";

import { exportPaletteValuesJSON } from "./export-values-json";

async function prepared(): Promise<PaletteValues> {
  const initial = createExperiment(
    {
      label: "Private sample label",
      text: "Private sample text",
    },
    opaque([1, 1, 1]),
  );

  const configuration = {
    ...initial,

    textPolicy: "preserve-default" as const,

    scene: {
      ...initial.scene,

      states: {
        hover: {
          kind: "shade" as const,
          amount: -0.25,
        },

        active: {
          kind: "color" as const,
          input: parseHex("#ff000040"),
        },
      },
    },
  };

  const colors = createPalette({
    kind: "custom",

    colors: [
      {
        id: "accent",
        name: 'Accent "</style> /*',
        input: parseHex("#2080df80"),
      },
    ],
  });

  const snapshot = createPaletteSnapshot(configuration, colors);

  const reference = evaluateWeightedReference({
    scene: sceneForPaletteColor(snapshot, "accent"),
    model: configuration.current.model,
    paints: configuration.current.paints,
    textPolicy: configuration.textPolicy,
  });

  const stateResult = (state: State): CSSStateResult => ({
    status: "ok",
    source: "css",

    state,
    selectionState: reference.states[state].selectionState,

    branch: reference.states[state].branch,

    background: reference.scene.states[state].composite,
    foreground: reference.states[state].foreground,

    serialized: "fixture",
    observed: {
      background: "fixture",
      branch: "fixture",
      foreground: "fixture",
    },

    metrics: reference.states[state].metrics,
  });

  const evaluation: EvaluatedPalette = {
    version: 1,
    runtime: "tcl-palette-css",
    runtimeVersion: 1,

    snapshot,

    columns: [{ id: "current" }],

    rows: [
      {
        colorId: "accent",

        columns: {
          current: {
            default: stateResult("default"),
            hover: stateResult("hover"),

            active: {
              status: "unsupported",
              state: "active",
              selectionState: "default",
              serialized: [],
            },
          },
        },
      },
    ],

    environment: {
      userAgent: "serialization-test-fixture",
    },
  };

  const result = await preparePaletteValues(evaluation, {
    source: "current",
    includeReferences: false,
  });

  if (result.status !== "ready") {
    throw new Error("Expected prepared fixture");
  }

  return result.values;
}

describe("palette values JSON", () => {
  it("creates a versioned fixed-values document", async () => {
    const values = await prepared();

    const artifact = exportPaletteValuesJSON(values, "background-and-text");

    expect(artifact.document.format).toBe("text-contrast-lab/palette-values");

    expect(artifact.document.version).toBe(1);

    expect(artifact.document.interpretation).toBe("fixed-values");

    expect(artifact.document.source).toBe("current");

    expect(JSON.parse(artifact.json)).toEqual(artifact.document);
  });

  it("preserves background alpha without replacing it with a composite", async () => {
    const values = await prepared();

    const { document } = exportPaletteValuesJSON(values, "background-and-text");

    const row = document.rows[0];

    expect(row.original?.color.alpha).toBe(128 / 255);

    expect(row.states.default.background?.alpha).toBe(128 / 255);

    expect(row.states.hover.background?.alpha).toBe(128 / 255);

    expect(row.states.active.background?.alpha).toBe(64 / 255);

    expect(row.states.default.background?.channels).toEqual(
      values.rows[0].original.color.channels,
    );
  });

  it("omits row backgrounds for text-only export but keeps conditions", async () => {
    const values = await prepared();

    const { document } = exportPaletteValuesJSON(values, "text");

    const row = document.rows[0];

    expect(row).not.toHaveProperty("original");

    expect(row.naming.properties).not.toHaveProperty("background");

    expect(row.naming.properties).not.toHaveProperty("backgroundHover");

    for (const state of ["default", "hover", "active"] as const) {
      expect(row.states[state]).not.toHaveProperty("background");

      expect(row.states[state]).not.toHaveProperty("backgroundSource");
    }

    expect(document.conditions.backdrop).toEqual(values.conditions.backdrop);

    expect(document.conditions.stateBackgrounds).toEqual(
      values.conditions.stateBackgrounds,
    );

    expect(document.conditions.textPolicy).toBe("preserve-default");
  });

  it("preserves unavailable states without inventing text colors", async () => {
    const values = await prepared();

    const { document } = exportPaletteValuesJSON(values, "background-and-text");

    expect(document.rows[0].states.active.text).toEqual({
      status: "unsupported",
    });

    expect(document.rows[0].states.active.text).not.toHaveProperty("color");

    expect(document.availability).toEqual({
      completeRows: 0,
      incompleteRows: 1,
      unavailableStates: 1,
    });
  });

  it("preserves correspondence metadata as JSON data", async () => {
    const values = await prepared();

    const row = values.rows[0];

    const withProvenance: PaletteValues = {
      ...values,

      rows: [
        {
          ...row,

          naming: {
            ...row.naming,
            path: ["brand", "", "цвет"],
            exportKey: "project.accent",
          },
        },
      ],
    };

    const artifact = exportPaletteValuesJSON(withProvenance, "text");

    const decoded = JSON.parse(artifact.json);

    expect(decoded.rows[0].path).toEqual(["brand", "", "цвет"]);

    expect(decoded.rows[0].exportKey).toBe("project.accent");

    expect(decoded.rows[0].name).toBe('Accent "</style> /*');
  });

  it("does not include sample content, geometry, typography or metrics", async () => {
    const values = await prepared();

    const artifact = exportPaletteValuesJSON(values, "background-and-text");

    expect(artifact.json).not.toContain("Private sample label");

    expect(artifact.json).not.toContain("Private sample text");

    expect(artifact.document).not.toHaveProperty("configuration");

    expect(artifact.document).not.toHaveProperty("presentation");

    for (const state of Object.values(artifact.document.rows[0].states)) {
      expect(state).not.toHaveProperty("metrics");
      expect(state.text).not.toHaveProperty("observedComposite");
    }
  });

  it("returns independent data without mutating the prepared values", async () => {
    const values = await prepared();
    const before = structuredClone(values);

    const { document } = exportPaletteValuesJSON(values, "background-and-text");

    expect(values).toEqual(before);

    expect(document.conditions).not.toBe(values.conditions);

    expect(document.rows[0].original?.color.channels).not.toBe(
      values.rows[0].original.color.channels,
    );

    const exportedText = document.rows[0].states.default.text;

    const preparedText = values.rows[0].states.default.text;

    if (exportedText.status !== "ok" || preparedText.status !== "ok") {
      throw new Error("Expected successful fixture text");
    }

    expect(exportedText.color.channels).not.toBe(preparedText.color.channels);
  });

  it("produces reproducible output", async () => {
    const values = await prepared();

    expect(exportPaletteValuesJSON(values, "text")).toEqual(
      exportPaletteValuesJSON(structuredClone(values), "text"),
    );
  });

  it("rejects an invalid content mode at runtime", async () => {
    const values = await prepared();

    expect(() => exportPaletteValuesJSON(values, "invalid" as "text")).toThrow(
      "invalid-palette-export-content",
    );
  });
});
